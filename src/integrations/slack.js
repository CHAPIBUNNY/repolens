/**
 * Slack incoming-webhook notifications.
 * Opt-in: nothing is sent unless SLACK_WEBHOOK_URL is set and slack.enabled
 * is not false. The webhook URL is never logged. Error text is redacted
 * before it reaches the logger.
 */

import { info, warn, error } from "../utils/logger.js";
import { sanitizeSecrets } from "../utils/secrets.js";
import { shouldNotify } from "./discord.js";
import { branchMatches } from "../utils/branch.js";

export const SLACK_EVENT_NAMES = ["publish", "drift", "cycles"];

const SLACK_HOST = "hooks.slack.com";
const REDACTED = "[redacted-webhook]";

/**
 * True when the value is an https Slack incoming webhook.
 * The URL itself is not included in the returned reason.
 */
export function validateSlackWebhookUrl(webhookUrl) {
  if (!webhookUrl || typeof webhookUrl !== "string" || webhookUrl.trim() === "") {
    return { ok: false, reason: "missing" };
  }
  let parsed;
  try {
    parsed = new URL(webhookUrl);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (parsed.protocol !== "https:") return { ok: false, reason: "https" };
  if (parsed.username || parsed.password) return { ok: false, reason: "credentials" };
  if (parsed.hostname !== SLACK_HOST) return { ok: false, reason: "host" };
  if (!parsed.pathname.startsWith("/services/")) return { ok: false, reason: "path" };
  const parts = parsed.pathname.split("/").filter(Boolean);
  // /services/T.../B.../secret
  if (parts.length < 4) return { ok: false, reason: "path" };
  return { ok: true };
}

/**
 * Remove a webhook URL from text that might be logged.
 * Also runs the shared secret sanitizer.
 */
export function redactSlackError(text, webhookUrl) {
  let out = text == null ? "" : String(text);
  if (webhookUrl) {
    out = out.split(webhookUrl).join(REDACTED);
  }
  out = out.replace(/https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g, REDACTED);
  return sanitizeSecrets(out);
}

/**
 * Events to consider. An omitted `events` list means all three.
 * An explicit list is filtered to the known names.
 */
export function resolveSlackEvents(slackConfig = {}) {
  if (slackConfig.events === undefined) return [...SLACK_EVENT_NAMES];
  if (!Array.isArray(slackConfig.events)) return [];
  return slackConfig.events.filter((event) => SLACK_EVENT_NAMES.includes(event));
}

/**
 * Which notifications this publish should send.
 * `never` sends nothing.
 * `publish` uses the same coverage threshold as Discord (`shouldNotify`).
 * `drift` sends for structural drift. Under `significant`, only warning or
 * critical drift counts. Cycle-count changes are the `cycles` event.
 * `cycles` sends when the cycle count rose above the stored baseline.
 */
export function selectSlackNotifications({
  events,
  notifyOn = "significant",
  significantThreshold = 10,
  changePercent,
  drift,
  baselineCycleCount,
  cycleCount,
} = {}) {
  if (notifyOn === "never") return [];
  const selected = new Set(Array.isArray(events) ? events : SLACK_EVENT_NAMES);
  const out = [];

  if (selected.has("publish") && shouldNotify(changePercent, notifyOn, significantThreshold)) {
    out.push("publish");
  }

  const drifts = Array.isArray(drift?.drifts) ? drift.drifts : [];
  const structural = drifts.filter((item) => item.category !== "cycles");
  if (selected.has("drift") && drift?.hasBaseline && structural.length > 0) {
    const notable = structural.some((item) => item.severity === "warning" || item.severity === "critical");
    if (notifyOn === "always" || notable) out.push("drift");
  }

  const base = Number(baselineCycleCount);
  const current = Number(cycleCount);
  if (
    selected.has("cycles")
    && Number.isFinite(base)
    && Number.isFinite(current)
    && current > base
  ) {
    out.push("cycles");
  }

  return out;
}

function clip(value, max) {
  const text = value == null ? "" : String(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function field(name, value) {
  if (value === undefined || value === null || value === "") return null;
  return { type: "mrkdwn", text: `*${name}*\n${clip(value, 200)}` };
}

function sectionFields(pairs) {
  const fields = pairs.map(([name, value]) => field(name, value)).filter(Boolean).slice(0, 10);
  if (fields.length === 0) return null;
  return { type: "section", fields };
}

function header(text) {
  return { type: "header", text: { type: "plain_text", text: clip(text, 150), emoji: true } };
}

function section(mrkdwn) {
  return { type: "section", text: { type: "mrkdwn", text: clip(mrkdwn, 3000) } };
}

function contextLine(text) {
  return { type: "context", elements: [{ type: "mrkdwn", text: clip(text, 300) }] };
}

function commitLabel(commitSha) {
  if (!commitSha) return undefined;
  return `\`${String(commitSha).slice(0, 7)}\``;
}

function driftLines(drift, limit = 8) {
  const items = [];
  for (const entry of drift?.drifts || []) {
    if (entry.category === "cycles") continue;
    const head = `${entry.severity || "info"} · ${entry.category || "change"} ${entry.type || ""}`.trim();
    const detail = Array.isArray(entry.items) ? entry.items.slice(0, 3).join(", ") : "";
    items.push(detail ? `${head}: ${detail}` : head);
    if (items.length >= limit) break;
  }
  return items;
}

/**
 * Slack incoming-webhook body for one event.
 */
export function buildSlackPayload(event, context = {}) {
  const branch = context.branch ? `\`${context.branch}\`` : undefined;
  const commit = commitLabel(context.commitSha);
  const shared = [
    ["Branch", branch],
    ["Commit", commit],
  ];

  if (event === "drift") {
    const lines = driftLines(context.drift);
    const blocks = [
      header("Architecture drift"),
      section(context.drift?.summary || "Architecture drift detected since the last baseline."),
      sectionFields(shared),
    ];
    if (lines.length > 0) {
      blocks.push(section(lines.map((line) => `• ${line}`).join("\n")));
    }
    blocks.push(contextLine("RepoLens · architecture drift"));
    return {
      text: clip(context.drift?.summary || "Architecture drift detected", 300),
      blocks: blocks.filter(Boolean),
    };
  }

  if (event === "cycles") {
    const from = context.baselineCycleCount;
    const to = context.cycleCount;
    const summary = `Circular dependencies increased from ${from} to ${to}.`;
    const cycleList = Array.isArray(context.cycles) ? context.cycles.slice(0, 5) : [];
    const rendered = cycleList.map((cycle) => {
      const path = Array.isArray(cycle) ? cycle : cycle?.path;
      return Array.isArray(path) ? path.join(" → ") : String(cycle);
    }).filter(Boolean);
    const blocks = [
      header("New dependency cycles"),
      section(summary),
      sectionFields(shared),
    ];
    if (rendered.length > 0) {
      blocks.push(section(rendered.map((line) => `• ${line}`).join("\n")));
    }
    blocks.push(contextLine("RepoLens · new cycles"));
    return {
      text: summary,
      blocks: blocks.filter(Boolean),
    };
  }

  const coverage = typeof context.coverage === "number" ? `${context.coverage.toFixed(1)}%` : undefined;
  const files = typeof context.filesScanned === "number" ? context.filesScanned.toLocaleString() : undefined;
  const modules = typeof context.modulesDetected === "number" ? context.modulesDetected.toLocaleString() : undefined;
  const description = context.commitMessage
    ? clip(String(context.commitMessage).split("\n")[0], 200)
    : "Architecture documentation has been regenerated.";
  const blocks = [
    header("Documentation updated"),
    section(description),
    sectionFields([
      ...shared,
      ["Files", files],
      ["Modules", modules],
      ["Coverage", coverage],
      ["Notion", context.notionUrl],
    ]),
    contextLine("RepoLens · publish"),
  ];
  return {
    text: `Documentation updated${context.branch ? ` on ${context.branch}` : ""}`,
    blocks: blocks.filter(Boolean),
  };
}

/**
 * POST one payload. Returns false when the webhook is missing, invalid, or the request fails.
 * Failure is logged without the webhook URL.
 */
export async function sendSlackNotification(webhookUrl, payload) {
  const check = validateSlackWebhookUrl(webhookUrl);
  if (!check.ok) {
    if (check.reason === "missing") {
      warn("Slack webhook URL not configured, skipping notification");
    } else {
      warn("Slack webhook URL is not a valid https incoming webhook, skipping notification");
    }
    return false;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });

    if (!response.ok) {
      const text = await response.text();
      error(`Slack webhook failed (${response.status}): ${redactSlackError(String(text).slice(0, 300), webhookUrl)}`);
      return false;
    }

    info("Slack notification sent");
    return true;
  } catch (err) {
    error(`Slack notification failed: ${redactSlackError(err?.message, webhookUrl)}`);
    return false;
  }
}

/**
 * Send the opt-in Slack notifications for a publish.
 * Stays silent unless SLACK_WEBHOOK_URL is set or slack.enabled is true.
 */
export async function notifySlackOnPublish(cfg, context = {}) {
  const slackConfig = cfg?.slack || {};
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;

  if (slackConfig.enabled === false) return { sent: [] };

  if (!webhookUrl) {
    if (slackConfig.enabled === true) {
      info("Slack webhook not configured. Set SLACK_WEBHOOK_URL to enable notifications. The URL is not logged.");
    }
    return { sent: [] };
  }

  const currentBranch = context.branch || "unknown";
  const allowedBranches = slackConfig.branches || [currentBranch];
  const branchAllowed = allowedBranches.some((pattern) => branchMatches(pattern, currentBranch));
  if (!branchAllowed) {
    info("Skipping Slack notification: branch is not in slack.branches");
    return { sent: [] };
  }

  const events = selectSlackNotifications({
    events: resolveSlackEvents(slackConfig),
    notifyOn: slackConfig.notifyOn || "significant",
    significantThreshold: slackConfig.significantThreshold ?? 10,
    changePercent: context.changePercent,
    drift: context.drift,
    baselineCycleCount: context.baselineCycleCount,
    cycleCount: context.cycleCount,
  });

  const sent = [];
  for (const event of events) {
    const ok = await sendSlackNotification(webhookUrl, buildSlackPayload(event, context));
    if (ok) sent.push(event);
  }
  if (events.length === 0 && (slackConfig.notifyOn || "significant") === "significant") {
    info("Skipping Slack notification: below the significant-change threshold and no drift or new cycles");
  }
  return { sent };
}
