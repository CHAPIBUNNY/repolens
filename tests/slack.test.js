import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const logs = [];
vi.mock("../src/utils/logger.js", () => ({
  info: (msg) => logs.push(["info", String(msg)]),
  warn: (msg) => logs.push(["warn", String(msg)]),
  error: (msg) => logs.push(["error", String(msg)]),
  log: () => {},
  verbose: () => {},
}));

const WEBHOOK = "https://hooks.slack.com/services/T1/B1/notasecret";

function loggedText() {
  return logs.map((entry) => entry.join(" ")).join("\n");
}

describe("slack notifications", () => {
  beforeEach(() => {
    logs.length = 0;
    delete process.env.SLACK_WEBHOOK_URL;
  });

  afterEach(() => {
    delete process.env.SLACK_WEBHOOK_URL;
    vi.restoreAllMocks();
  });

  it("accepts an https Slack incoming webhook and rejects other URLs", async () => {
    const { validateSlackWebhookUrl } = await import("../src/integrations/slack.js");
    expect(validateSlackWebhookUrl(WEBHOOK).ok).toBe(true);
    expect(validateSlackWebhookUrl("http://hooks.slack.com/services/T1/B1/notasecret").ok).toBe(false);
    expect(validateSlackWebhookUrl("https://example.com/services/T1/B1/notasecret").ok).toBe(false);
    expect(validateSlackWebhookUrl("https://hooks.slack.com/services/short").ok).toBe(false);
    expect(validateSlackWebhookUrl("").ok).toBe(false);
    expect(validateSlackWebhookUrl(null).reason).toBe("missing");
  });

  it("redacts the webhook URL from error text", async () => {
    const { redactSlackError } = await import("../src/integrations/slack.js");
    const { sanitizeSecrets } = await import("../src/utils/secrets.js");
    const raw = `request to ${WEBHOOK} failed`;
    const redacted = redactSlackError(raw, WEBHOOK);
    expect(redacted).not.toContain(WEBHOOK);
    expect(redacted).not.toContain("notasecret");
    expect(redacted).toContain("[redacted-webhook]");
    expect(sanitizeSecrets(raw)).not.toContain("notasecret");
  });

  it("selects publish, drift, and new cycles from the policy", async () => {
    const { selectSlackNotifications, resolveSlackEvents } = await import("../src/integrations/slack.js");
    expect(resolveSlackEvents({})).toEqual(["publish", "drift", "cycles"]);
    expect(resolveSlackEvents({ events: ["cycles", "nope"] })).toEqual(["cycles"]);
    expect(resolveSlackEvents({ events: [] })).toEqual([]);

    const drift = {
      hasBaseline: true,
      drifts: [
        { category: "modules", type: "removed", severity: "warning", items: ["src/old"] },
        { category: "cycles", type: "increased", severity: "warning", items: ["1 → 2"] },
      ],
      summary: "2 drift(s) detected",
    };

    expect(selectSlackNotifications({
      events: ["publish", "drift", "cycles"],
      notifyOn: "significant",
      changePercent: 2,
      drift,
      baselineCycleCount: 1,
      cycleCount: 2,
    })).toEqual(["drift", "cycles"]);

    expect(selectSlackNotifications({
      events: ["publish"],
      notifyOn: "always",
      changePercent: 0,
      drift,
      baselineCycleCount: 1,
      cycleCount: 2,
    })).toEqual(["publish"]);

    expect(selectSlackNotifications({
      events: ["publish", "drift", "cycles"],
      notifyOn: "never",
      changePercent: 100,
      drift,
      baselineCycleCount: 0,
      cycleCount: 4,
    })).toEqual([]);

    expect(selectSlackNotifications({
      events: ["drift"],
      notifyOn: "significant",
      drift: { hasBaseline: true, drifts: [{ category: "pages", type: "added", severity: "info", items: ["/x"] }] },
    })).toEqual([]);
  });

  it("builds a publish payload that does not contain the webhook", async () => {
    const { buildSlackPayload } = await import("../src/integrations/slack.js");
    const payload = buildSlackPayload("publish", {
      branch: "main",
      commitSha: "abc1234ffff",
      filesScanned: 12,
      modulesDetected: 3,
      coverage: 80,
      commitMessage: "refresh docs",
    });
    const encoded = JSON.stringify(payload);
    expect(payload.text).toContain("Documentation updated");
    expect(encoded).toContain("main");
    expect(encoded).toContain("abc1234");
    expect(encoded).not.toContain("hooks.slack.com");

    const cycles = buildSlackPayload("cycles", {
      branch: "main",
      baselineCycleCount: 1,
      cycleCount: 2,
      cycles: [["src/a.js", "src/b.js", "src/a.js"]],
    });
    expect(JSON.stringify(cycles)).toContain("src/a.js");
    expect(cycles.text).toContain("1");
    expect(cycles.text).toContain("2");
  });

  it("posts JSON with mocked fetch and redacts the URL when the request fails", async () => {
    const { sendSlackNotification } = await import("../src/integrations/slack.js");
    const original = globalThis.fetch;
    const calls = [];
    globalThis.fetch = vi.fn(async (url, options) => {
      calls.push({ url, options });
      return { ok: true, status: 200, text: async () => "ok" };
    });

    try {
      const payload = { text: "Documentation updated", blocks: [] };
      expect(await sendSlackNotification(WEBHOOK, payload)).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe(WEBHOOK);
      expect(calls[0].options.method).toBe("POST");
      expect(calls[0].options.redirect).toBe("error");
      expect(JSON.parse(calls[0].options.body).text).toBe("Documentation updated");
      expect(loggedText()).not.toContain(WEBHOOK);
      expect(loggedText()).not.toContain("notasecret");

      logs.length = 0;
      globalThis.fetch = vi.fn(async () => {
        throw new Error(`connect failed for ${WEBHOOK}`);
      });
      expect(await sendSlackNotification(WEBHOOK, payload)).toBe(false);
      expect(loggedText()).not.toContain(WEBHOOK);
      expect(loggedText()).not.toContain("notasecret");
      expect(loggedText()).toContain("[redacted-webhook]");

      logs.length = 0;
      globalThis.fetch = vi.fn(async () => ({
        ok: false,
        status: 403,
        text: async () => `invalid ${WEBHOOK}`,
      }));
      expect(await sendSlackNotification(WEBHOOK, payload)).toBe(false);
      expect(loggedText()).toContain("403");
      expect(loggedText()).not.toContain("notasecret");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("does not call the network unless the webhook is set and an event matches", async () => {
    const { notifySlackOnPublish } = await import("../src/integrations/slack.js");
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, text: async () => "ok" }));

    try {
      expect(await notifySlackOnPublish({ slack: { enabled: true } }, { branch: "main", changePercent: 50 })).toEqual({ sent: [] });
      expect(globalThis.fetch).not.toHaveBeenCalled();

      process.env.SLACK_WEBHOOK_URL = WEBHOOK;
      const skipped = await notifySlackOnPublish(
        { slack: { enabled: false } },
        { branch: "main", changePercent: 50 },
      );
      expect(skipped.sent).toEqual([]);
      expect(globalThis.fetch).not.toHaveBeenCalled();

      const wrongBranch = await notifySlackOnPublish(
        { slack: { branches: ["release/*"], notifyOn: "always", events: ["publish"] } },
        { branch: "main", changePercent: 50 },
      );
      expect(wrongBranch.sent).toEqual([]);
      expect(globalThis.fetch).not.toHaveBeenCalled();

      const sent = await notifySlackOnPublish(
        { slack: { notifyOn: "always", events: ["publish", "drift", "cycles"] } },
        {
          branch: "main",
          changePercent: 1,
          filesScanned: 4,
          modulesDetected: 2,
          drift: {
            hasBaseline: true,
            baselineCycleCount: 0,
            cycleCount: 1,
            summary: "modules removed",
            drifts: [{ category: "modules", type: "removed", severity: "warning", items: ["src/old"] }],
          },
          baselineCycleCount: 0,
          cycleCount: 1,
          cycles: [["src/a.js", "src/b.js"]],
        },
      );
      expect(sent.sent).toEqual(["publish", "drift", "cycles"]);
      expect(globalThis.fetch).toHaveBeenCalledTimes(3);
      const bodies = globalThis.fetch.mock.calls.map((call) => JSON.parse(call[1].body).text);
      expect(bodies.some((text) => text.includes("Documentation updated"))).toBe(true);
      expect(bodies.some((text) => text.includes("modules removed"))).toBe(true);
      expect(bodies.some((text) => text.includes("Circular dependencies"))).toBe(true);
      expect(loggedText()).not.toContain("notasecret");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("accepts slack config and rejects a bad events list", async () => {
    const { validateConfig } = await import("../src/core/config-schema.js");
    const base = {
      configVersion: 1,
      project: { name: "Demo" },
      publishers: ["markdown"],
      scan: { include: ["src/**/*.js"], ignore: ["**/node_modules/**"] },
      outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
    };
    expect(validateConfig({
      ...base,
      slack: {
        enabled: true,
        notifyOn: "significant",
        significantThreshold: 10,
        branches: ["main"],
        events: ["publish", "drift", "cycles"],
      },
    })).toBe(true);
    expect(() => validateConfig({ ...base, slack: { events: ["pager"] } })).toThrow(/slack\.events/);
    expect(() => validateConfig({ ...base, slack: { notifyOn: "sometimes" } })).toThrow(/slack\.notifyOn/);
    expect(() => validateConfig({ ...base, slack: [] })).toThrow(/slack must be an object/);
  });
});
