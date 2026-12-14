/**
 * Generic JSON webhook notifications.
 * Opt-in: nothing is sent unless REPOLENS_WEBHOOK_URL or REPOLENS_WEBHOOK_URLS
 * is set and webhooks.enabled is not false. URLs and the HMAC secret are
 * never logged. Error text is redacted before it reaches the logger.
 *
 * REPOLENS_WEBHOOK_SECRET is the GitHub App inbound secret (repolens app).
 * Outbound signatures use REPOLENS_OUTBOUND_WEBHOOK_SECRET instead.
 */

import { createHmac } from "node:crypto";
import { info, warn, error } from "../utils/logger.js";
import { sanitizeSecrets } from "../utils/secrets.js";
import { branchMatches } from "../utils/branch.js";
import { resolveSlackEvents, selectSlackNotifications } from "./slack.js";

export const WEBHOOK_SCHEMA = "repolens.webhook.v1";
export const WEBHOOK_SCHEMA_VERSION = 1;
export const WEBHOOK_SIGNATURE_HEADER = "X-Repolens-Signature-256";
export const WEBHOOK_SCHEMA_HEADER = "X-Repolens-Schema-Version";
export const WEBHOOK_EVENT_HEADER = "X-Repolens-Event";

export const WEBHOOK_DEFAULT_TIMEOUT_MS = 10_000;
export const WEBHOOK_MIN_TIMEOUT_MS = 1_000;
export const WEBHOOK_MAX_TIMEOUT_MS = 30_000;
export const WEBHOOK_DEFAULT_RETRIES = 2;
export const WEBHOOK_MAX_RETRIES = 3;

const REDACTED_URL = "[redacted-webhook]";
const REDACTED_SECRET = "[redacted-secret]";
const RETRY_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function resolveWebhookEvents(webhookConfig = {}) {
  return resolveSlackEvents(webhookConfig);
}

export function selectWebhookNotifications(args) {
  return selectSlackNotifications(args);
}

export function clampWebhookTimeout(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return WEBHOOK_DEFAULT_TIMEOUT_MS;
  return Math.min(WEBHOOK_MAX_TIMEOUT_MS, Math.max(WEBHOOK_MIN_TIMEOUT_MS, Math.floor(n)));
}

export function clampWebhookRetries(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return WEBHOOK_DEFAULT_RETRIES;
  return Math.min(WEBHOOK_MAX_RETRIES, Math.max(0, Math.floor(n)));
}

/**
 * True when the value is an https URL with no embedded credentials.
 * The URL itself is not included in the returned reason.
 */
export function validateWebhookUrl(webhookUrl) {
  if (!webhookUrl || typeof webhookUrl !== "string" || webhookUrl.trim() === "") {
    return { ok: false, reason: "missing" };
  }
  let parsed;
  try {
    parsed = new URL(webhookUrl.trim());
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (parsed.protocol !== "https:") return { ok: false, reason: "https" };
  if (parsed.username || parsed.password) return { ok: false, reason: "credentials" };
  if (!parsed.hostname) return { ok: false, reason: "host" };
  return { ok: true };
}

/**
 * URLs from REPOLENS_WEBHOOK_URL and comma-separated REPOLENS_WEBHOOK_URLS.
 * Duplicates and blanks are dropped. The values are not logged.
 */
export function collectWebhookUrls(env = process.env) {
  const raw = [];
  if (env?.REPOLENS_WEBHOOK_URL) raw.push(env.REPOLENS_WEBHOOK_URL);
  if (env?.REPOLENS_WEBHOOK_URLS) {
    for (const part of String(env.REPOLENS_WEBHOOK_URLS).split(",")) raw.push(part);
  }
  const urls = [];
  const seen = new Set();
  for (const item of raw) {
    const url = String(item).trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

export function summarizeWebhookUrls(urls) {
  const valid = [];
  let invalid = 0;
  for (const url of urls || []) {
    if (validateWebhookUrl(url).ok) valid.push(String(url).trim());
    else invalid += 1;
  }
  return { valid, invalid };
}

function splitReplace(text, needle, replacement) {
  if (!needle) return text;
  return String(text).split(needle).join(replacement);
}

/**
 * Remove webhook URLs and the HMAC secret from text that might be logged.
 * Any other https URL in that text is removed too, so a redirect target
 * is not written out. Also runs the shared secret sanitizer.
 */
export function redactWebhookError(text, { urls = [], secret } = {}) {
  let out = text == null ? "" : String(text);
  const list = Array.isArray(urls) ? urls : [urls];
  for (const url of list) {
    if (url && String(url).length >= 8) out = splitReplace(out, String(url), REDACTED_URL);
  }
  if (secret && String(secret).length >= 8) out = splitReplace(out, String(secret), REDACTED_SECRET);
  out = out.replace(/https:\/\/[^\s"'<>]+/g, REDACTED_URL);
  return sanitizeSecrets(out);
}

export function signWebhookBody(secret, body) {
  const hex = createHmac("sha256", String(secret)).update(String(body), "utf8").digest("hex");
  return `sha256=${hex}`;
}

function clip(value, max) {
  const text = value == null ? "" : String(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function commitSubject(message) {
  if (!message) return null;
  const line = String(message).split("\n")[0].trim();
  return line ? clip(line, 200) : null;
}

function cyclePaths(cycles, limit = 20) {
  const out = [];
  for (const cycle of cycles || []) {
    const parts = Array.isArray(cycle) ? cycle : cycle?.path;
    if (!Array.isArray(parts) || parts.length === 0) continue;
    out.push(parts.map((part) => clip(part, 200)));
    if (out.length >= limit) break;
  }
  return out;
}

function driftItems(drift, limit = 20) {
  const items = [];
  for (const entry of drift?.drifts || []) {
    if (entry.category === "cycles") continue;
    items.push({
      severity: entry.severity || "info",
      category: entry.category || "change",
      type: entry.type || "",
      items: Array.isArray(entry.items) ? entry.items.slice(0, 5).map((item) => clip(item, 200)) : [],
    });
    if (items.length >= limit) break;
  }
  return items;
}

/**
 * Versioned JSON body. schemaVersion 1. Receivers should verify
 * X-Repolens-Signature-256 against these exact bytes, not a re-serialized object.
 * The body never includes the webhook URL or the HMAC secret.
 */
export function buildWebhookPayload(event, context = {}) {
  const payload = {
    schema: WEBHOOK_SCHEMA,
    schemaVersion: WEBHOOK_SCHEMA_VERSION,
    event,
    sentAt: context.sentAt || new Date().toISOString(),
    project: context.project ? clip(context.project, 200) : null,
    branch: context.branch ? clip(context.branch, 200) : null,
    commit: {
      sha: context.commitSha ? String(context.commitSha) : null,
      subject: commitSubject(context.commitMessage),
    },
  };

  if (event === "drift") {
    payload.drift = {
      summary: clip(context.drift?.summary || "Architecture drift detected since the last baseline.", 1000),
      items: driftItems(context.drift),
    };
    return payload;
  }

  if (event === "cycles") {
    payload.cycles = {
      baseline: Number.isFinite(Number(context.baselineCycleCount)) ? Number(context.baselineCycleCount) : null,
      current: Number.isFinite(Number(context.cycleCount)) ? Number(context.cycleCount) : null,
      paths: cyclePaths(context.cycles),
    };
    return payload;
  }

  payload.publish = {
    filesScanned: typeof context.filesScanned === "number" ? context.filesScanned : null,
    modulesDetected: typeof context.modulesDetected === "number" ? context.modulesDetected : null,
    coverage: typeof context.coverage === "number" ? Number(context.coverage.toFixed(1)) : null,
    changePercent: typeof context.changePercent === "number" ? Number(context.changePercent.toFixed(1)) : null,
    notionUrl: context.notionUrl ? String(context.notionUrl) : null,
  };
  return payload;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * POST one JSON body. Retries network errors, timeouts, and 408/429/5xx.
 * Other 4xx responses are not retried. Redirects are not followed.
 * Returns false when the URL is missing, invalid, or every attempt fails.
 */
export async function postWebhook(webhookUrl, body, options = {}) {
  const check = validateWebhookUrl(webhookUrl);
  if (!check.ok) {
    if (check.reason === "missing") {
      warn("Custom webhook URL not configured, skipping notification");
    } else {
      warn("Custom webhook URL is not a valid https URL, skipping notification. The value was not printed.");
    }
    return false;
  }

  const timeoutMs = clampWebhookTimeout(options.timeoutMs);
  const retries = clampWebhookRetries(options.retries);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const sleep = options.sleep || defaultSleep;
  const secret = options.secret ? String(options.secret) : "";
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "repolens-webhook",
    [WEBHOOK_SCHEMA_HEADER]: String(WEBHOOK_SCHEMA_VERSION),
  };
  if (options.event) headers[WEBHOOK_EVENT_HEADER] = String(options.event);
  if (secret) headers[WEBHOOK_SIGNATURE_HEADER] = signWebhookBody(secret, body);

  const attempts = retries + 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetchImpl(webhookUrl, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
      });
      if (response.ok) return true;
      const retryable = RETRY_STATUSES.has(response.status);
      if (!retryable || attempt === attempts) {
        const text = typeof response.text === "function" ? await response.text() : "";
        error(`Custom webhook failed (${response.status}): ${redactWebhookError(String(text).slice(0, 300), { urls: [webhookUrl], secret })}`);
        return false;
      }
    } catch (err) {
      if (attempt === attempts) {
        error(`Custom webhook failed: ${redactWebhookError(err?.message, { urls: [webhookUrl], secret })}`);
        return false;
      }
    }
    await sleep(Math.min(2000, 250 * 2 ** (attempt - 1)));
  }
  return false;
}

/**
 * One doctor line. Null when webhooks are not configured.
 * The message never includes a URL or the secret.
 */
export function webhookDoctorLine(cfg, env = process.env) {
  const hookConfig = cfg?.webhooks;
  const urls = collectWebhookUrls(env);
  const secret = env?.REPOLENS_OUTBOUND_WEBHOOK_SECRET;
  const mentioned = Boolean(hookConfig) || urls.length > 0 || (secret != null && String(secret).trim() !== "");
  if (!mentioned) return null;
  if (hookConfig?.enabled === false) {
    return { level: "ok", message: "Custom webhooks disabled (webhooks.enabled: false)" };
  }
  if (urls.length === 0) {
    return { level: "warn", message: "REPOLENS_WEBHOOK_URL is not set. Custom webhooks stay off." };
  }
  const { valid, invalid } = summarizeWebhookUrls(urls);
  if (valid.length === 0) {
    return { level: "warn", message: "Custom webhook URL is not a valid https URL. The value was not printed." };
  }
  const signed = secret != null && String(secret).trim() !== "";
  const invalidNote = invalid > 0
    ? ` ${invalid} other URL${invalid === 1 ? " was" : "s were"} skipped (not https, value not printed).`
    : "";
  return {
    level: invalid > 0 ? "warn" : "ok",
    message: `${valid.length} custom webhook URL${valid.length === 1 ? "" : "s"} set (${signed ? "signed" : "unsigned"}).${invalidNote}`,
  };
}

/**
 * Send the opt-in custom webhooks for a publish.
 * Stays silent unless a URL is set or webhooks.enabled is true.
 */
export async function notifyWebhooksOnPublish(cfg, context = {}, deps = {}) {
  const hookConfig = cfg?.webhooks || {};
  const env = deps.env || process.env;
  if (hookConfig.enabled === false) return { sent: [], deliveries: 0, failed: 0 };

  const urls = collectWebhookUrls(env);
  if (urls.length === 0) {
    if (hookConfig.enabled === true) {
      info("Custom webhooks are not configured. Set REPOLENS_WEBHOOK_URL or REPOLENS_WEBHOOK_URLS. The URL is not logged.");
    }
    return { sent: [], deliveries: 0, failed: 0 };
  }

  const { valid, invalid } = summarizeWebhookUrls(urls);
  if (invalid > 0) {
    warn(`${invalid} custom webhook URL${invalid === 1 ? " is" : "s are"} not a valid https URL. The value was not printed.`);
  }
  if (valid.length === 0) return { sent: [], deliveries: 0, failed: 0 };

  const currentBranch = context.branch || "unknown";
  const allowedBranches = hookConfig.branches || [currentBranch];
  const branchAllowed = allowedBranches.some((pattern) => branchMatches(pattern, currentBranch));
  if (!branchAllowed) {
    info("Skipping custom webhooks: branch is not in webhooks.branches");
    return { sent: [], deliveries: 0, failed: 0 };
  }

  const events = selectWebhookNotifications({
    events: resolveWebhookEvents(hookConfig),
    notifyOn: hookConfig.notifyOn || "significant",
    significantThreshold: hookConfig.significantThreshold ?? 10,
    changePercent: context.changePercent,
    drift: context.drift,
    baselineCycleCount: context.baselineCycleCount,
    cycleCount: context.cycleCount,
  });

  if (events.length === 0) {
    if ((hookConfig.notifyOn || "significant") === "significant") {
      info("Skipping custom webhooks: below the significant-change threshold and no drift or new cycles");
    }
    return { sent: [], deliveries: 0, failed: 0 };
  }

  const timeoutMs = hookConfig.timeoutMs ?? WEBHOOK_DEFAULT_TIMEOUT_MS;
  const retries = hookConfig.retries ?? WEBHOOK_DEFAULT_RETRIES;
  const secret = String(env.REPOLENS_OUTBOUND_WEBHOOK_SECRET || "").trim();
  const sent = [];
  let deliveries = 0;
  let failed = 0;

  for (const event of events) {
    const body = JSON.stringify(buildWebhookPayload(event, context));
    let any = false;
    for (const url of valid) {
      const ok = await postWebhook(url, body, {
        secret,
        timeoutMs,
        retries,
        event,
        fetchImpl: deps.fetchImpl,
        sleep: deps.sleep,
      });
      if (ok) {
        deliveries += 1;
        any = true;
      } else {
        failed += 1;
      }
    }
    if (any) sent.push(event);
  }

  if (deliveries > 0) {
    info(`Custom webhook notification sent (${deliveries} ${deliveries === 1 ? "delivery" : "deliveries"})`);
  }
  return { sent, deliveries, failed };
}
