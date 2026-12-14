import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createHmac } from "node:crypto";

const logs = [];
vi.mock("../src/utils/logger.js", () => ({
  info: (msg) => logs.push(["info", String(msg)]),
  warn: (msg) => logs.push(["warn", String(msg)]),
  error: (msg) => logs.push(["error", String(msg)]),
  log: () => {},
  verbose: () => {},
}));

const URL_A = "https://hooks.example.com/repolens/notasecret";
const URL_B = "https://ops.example.com/hook/anothersecret";
const SECRET = "outbound-secret-value-0123456789";

function loggedText() {
  return logs.map((entry) => entry.join(" ")).join("\n");
}

function baseConfig() {
  return {
    configVersion: 1,
    project: { name: "Demo" },
    publishers: ["markdown"],
    scan: { include: ["src/**/*.js"], ignore: ["**/node_modules/**"] },
    outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
  };
}

describe("custom webhooks", () => {
  beforeEach(() => {
    logs.length = 0;
    delete process.env.REPOLENS_WEBHOOK_URL;
    delete process.env.REPOLENS_WEBHOOK_URLS;
    delete process.env.REPOLENS_OUTBOUND_WEBHOOK_SECRET;
  });

  afterEach(() => {
    delete process.env.REPOLENS_WEBHOOK_URL;
    delete process.env.REPOLENS_WEBHOOK_URLS;
    delete process.env.REPOLENS_OUTBOUND_WEBHOOK_SECRET;
    vi.restoreAllMocks();
  });

  it("accepts https URLs and rejects http, credentials, and blanks", async () => {
    const { validateWebhookUrl, collectWebhookUrls } = await import("../src/integrations/webhooks.js");
    expect(validateWebhookUrl(URL_A).ok).toBe(true);
    expect(validateWebhookUrl("http://hooks.example.com/repolens").ok).toBe(false);
    expect(validateWebhookUrl("https://user:pw@hooks.example.com/repolens").reason).toBe("credentials");
    expect(validateWebhookUrl("not a url").reason).toBe("invalid");
    expect(validateWebhookUrl("").reason).toBe("missing");
    expect(validateWebhookUrl(null).reason).toBe("missing");

    const urls = collectWebhookUrls({
      REPOLENS_WEBHOOK_URL: ` ${URL_A} `,
      REPOLENS_WEBHOOK_URLS: `${URL_A}, ${URL_B}, ,`,
    });
    expect(urls).toEqual([URL_A, URL_B]);
  });

  it("redacts the URL and the HMAC secret from error text", async () => {
    const { redactWebhookError } = await import("../src/integrations/webhooks.js");
    const raw = `request to ${URL_A} failed signature ${SECRET} via https://other.example/leak`;
    const redacted = redactWebhookError(raw, { urls: [URL_A], secret: SECRET });
    expect(redacted).not.toContain(URL_A);
    expect(redacted).not.toContain("notasecret");
    expect(redacted).not.toContain(SECRET);
    expect(redacted).not.toContain("https://other.example");
    expect(redacted).toContain("[redacted-webhook]");
    expect(redacted).toContain("[redacted-secret]");
  });

  it("builds a versioned payload that does not contain the URL or secret", async () => {
    const { buildWebhookPayload, WEBHOOK_SCHEMA, WEBHOOK_SCHEMA_VERSION } = await import("../src/integrations/webhooks.js");
    const sentAt = "2026-12-14T00:00:00.000Z";
    const publish = buildWebhookPayload("publish", {
      sentAt,
      project: "Demo",
      branch: "main",
      commitSha: "abc1234ffff",
      commitMessage: "refresh docs\nmore",
      filesScanned: 12,
      modulesDetected: 3,
      coverage: 80.14,
      changePercent: 2.26,
      notionUrl: "https://notion.example/page",
    });
    expect(publish.schema).toBe(WEBHOOK_SCHEMA);
    expect(publish.schemaVersion).toBe(WEBHOOK_SCHEMA_VERSION);
    expect(publish.event).toBe("publish");
    expect(publish.sentAt).toBe(sentAt);
    expect(publish.commit.subject).toBe("refresh docs");
    expect(publish.publish.coverage).toBe(80.1);
    expect(publish.publish.changePercent).toBe(2.3);
    const encoded = JSON.stringify(publish);
    expect(encoded).not.toContain(URL_A);
    expect(encoded).not.toContain(SECRET);

    const drift = buildWebhookPayload("drift", {
      sentAt,
      drift: {
        summary: "modules removed",
        drifts: [
          { category: "modules", type: "removed", severity: "warning", items: ["src/old"] },
          { category: "cycles", type: "increased", severity: "warning", items: ["1 to 2"] },
        ],
      },
    });
    expect(drift.drift.items).toHaveLength(1);
    expect(drift.drift.items[0].category).toBe("modules");
    expect(drift.publish).toBeUndefined();

    const cycles = buildWebhookPayload("cycles", {
      sentAt,
      baselineCycleCount: 1,
      cycleCount: 2,
      cycles: [["src/a.js", "src/b.js", "src/a.js"]],
    });
    expect(cycles.cycles.paths).toEqual([["src/a.js", "src/b.js", "src/a.js"]]);
    expect(cycles.cycles.baseline).toBe(1);
    expect(cycles.cycles.current).toBe(2);
  });

  it("signs the raw body and retries only retryable failures", async () => {
    const { postWebhook, signWebhookBody, WEBHOOK_SIGNATURE_HEADER } = await import("../src/integrations/webhooks.js");
    const body = JSON.stringify({ schemaVersion: 1, event: "publish" });
    const expected = `sha256=${createHmac("sha256", SECRET).update(body, "utf8").digest("hex")}`;
    expect(signWebhookBody(SECRET, body)).toBe(expected);

    const calls = [];
    let remaining = 2;
    const fetchImpl = vi.fn(async (url, options) => {
      calls.push({ url, options });
      if (remaining > 0) {
        remaining -= 1;
        return { ok: false, status: 503, text: async () => `down ${url} ${SECRET}` };
      }
      return { ok: true, status: 200, text: async () => "ok" };
    });

    expect(await postWebhook(URL_A, body, {
      secret: SECRET,
      timeoutMs: 1000,
      retries: 2,
      event: "publish",
      fetchImpl,
      sleep: async () => {},
    })).toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls[0].options.method).toBe("POST");
    expect(calls[0].options.redirect).toBe("error");
    expect(calls[0].options.headers[WEBHOOK_SIGNATURE_HEADER]).toBe(expected);
    expect(calls[0].options.headers["X-Repolens-Schema-Version"]).toBe("1");
    expect(calls[0].options.headers["X-Repolens-Event"]).toBe("publish");
    expect(calls[0].options.signal).toBeInstanceOf(AbortSignal);
    expect(loggedText()).not.toContain(URL_A);
    expect(loggedText()).not.toContain(SECRET);
    expect(loggedText()).not.toContain("notasecret");

    logs.length = 0;
    const once = vi.fn(async () => ({ ok: false, status: 400, text: async () => `bad ${URL_A}` }));
    expect(await postWebhook(URL_A, body, {
      secret: SECRET,
      retries: 2,
      fetchImpl: once,
      sleep: async () => {},
    })).toBe(false);
    expect(once).toHaveBeenCalledTimes(1);
    expect(loggedText()).toContain("400");
    expect(loggedText()).not.toContain("notasecret");

    logs.length = 0;
    const unsigned = vi.fn(async (_url, options) => {
      expect(options.headers[WEBHOOK_SIGNATURE_HEADER]).toBeUndefined();
      return { ok: true, status: 204, text: async () => "" };
    });
    expect(await postWebhook(URL_A, body, { fetchImpl: unsigned, sleep: async () => {}, retries: 0 })).toBe(true);

    logs.length = 0;
    const boom = vi.fn(async () => {
      throw new Error(`connect failed for ${URL_A} secret ${SECRET}`);
    });
    expect(await postWebhook(URL_A, body, {
      secret: SECRET,
      retries: 1,
      fetchImpl: boom,
      sleep: async () => {},
    })).toBe(false);
    expect(boom).toHaveBeenCalledTimes(2);
    expect(loggedText()).not.toContain(URL_A);
    expect(loggedText()).not.toContain(SECRET);
    expect(loggedText()).toContain("[redacted-webhook]");
    expect(loggedText()).toContain("[redacted-secret]");
  });

  it("does not call the network unless a URL is set and an event matches", async () => {
    const { notifyWebhooksOnPublish } = await import("../src/integrations/webhooks.js");
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, text: async () => "ok" }));
    const sleep = async () => {};
    const context = { branch: "main", changePercent: 50, project: "Demo", sentAt: "2026-12-14T00:00:00.000Z" };

    expect(await notifyWebhooksOnPublish(
      { webhooks: { enabled: true } },
      context,
      { fetchImpl, sleep, env: {} },
    )).toEqual({ sent: [], deliveries: 0, failed: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();

    const skipped = await notifyWebhooksOnPublish(
      { webhooks: { enabled: false } },
      context,
      { fetchImpl, sleep, env: { REPOLENS_WEBHOOK_URL: URL_A } },
    );
    expect(skipped.sent).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();

    const wrongBranch = await notifyWebhooksOnPublish(
      { webhooks: { branches: ["release/*"], notifyOn: "always", events: ["publish"] } },
      context,
      { fetchImpl, sleep, env: { REPOLENS_WEBHOOK_URL: URL_A } },
    );
    expect(wrongBranch.sent).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();

    const below = await notifyWebhooksOnPublish(
      { webhooks: { notifyOn: "significant", events: ["publish"], significantThreshold: 10 } },
      { ...context, changePercent: 1 },
      { fetchImpl, sleep, env: { REPOLENS_WEBHOOK_URL: URL_A } },
    );
    expect(below.sent).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts each selected event to every valid URL and keeps going when one fails", async () => {
    const { notifyWebhooksOnPublish } = await import("../src/integrations/webhooks.js");
    const fetchImpl = vi.fn(async (url) => {
      if (url === URL_B) return { ok: false, status: 404, text: async () => `missing ${url}` };
      return { ok: true, status: 200, text: async () => "ok" };
    });

    const result = await notifyWebhooksOnPublish(
      { webhooks: { notifyOn: "always", events: ["publish"], retries: 0, timeoutMs: 1000 } },
      {
        branch: "main",
        changePercent: 1,
        project: "Demo",
        filesScanned: 4,
        modulesDetected: 2,
        sentAt: "2026-12-14T00:00:00.000Z",
      },
      {
        fetchImpl,
        sleep: async () => {},
        env: {
          REPOLENS_WEBHOOK_URLS: `${URL_A},${URL_B}`,
          REPOLENS_OUTBOUND_WEBHOOK_SECRET: SECRET,
        },
      },
    );

    expect(result.sent).toEqual(["publish"]);
    expect(result.deliveries).toBe(1);
    expect(result.failed).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const bodies = fetchImpl.mock.calls.map((call) => JSON.parse(call[1].body));
    expect(bodies.every((body) => body.schema === "repolens.webhook.v1" && body.event === "publish")).toBe(true);
    expect(loggedText()).not.toContain(URL_A);
    expect(loggedText()).not.toContain(URL_B);
    expect(loggedText()).not.toContain(SECRET);

    const httpUrl = "http://insecure.example/hook";
    fetchImpl.mockClear();
    logs.length = 0;
    const mixed = await notifyWebhooksOnPublish(
      { webhooks: { notifyOn: "always", events: ["publish"], retries: 0 } },
      { branch: "main", changePercent: 20, sentAt: "2026-12-14T00:00:00.000Z" },
      { fetchImpl, sleep: async () => {}, env: { REPOLENS_WEBHOOK_URLS: `${URL_A},${httpUrl}` } },
    );
    expect(mixed.deliveries).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(loggedText()).not.toContain(httpUrl);
    expect(loggedText()).toContain("not a valid https URL");
  });

  it("reports doctor status without printing the URL or secret", async () => {
    const { webhookDoctorLine } = await import("../src/integrations/webhooks.js");
    expect(webhookDoctorLine({}, {})).toBeNull();
    expect(webhookDoctorLine({ webhooks: { enabled: false } }, { REPOLENS_WEBHOOK_URL: URL_A }).message)
      .toContain("disabled");
    const missing = webhookDoctorLine({ webhooks: { enabled: true } }, {});
    expect(missing.level).toBe("warn");
    expect(missing.message).toContain("REPOLENS_WEBHOOK_URL");
    expect(missing.message).not.toContain(URL_A);

    const ok = webhookDoctorLine({}, {
      REPOLENS_WEBHOOK_URL: URL_A,
      REPOLENS_OUTBOUND_WEBHOOK_SECRET: SECRET,
    });
    expect(ok).toEqual({ level: "ok", message: "1 custom webhook URL set (signed)." });
    expect(JSON.stringify(ok)).not.toContain(SECRET);
    expect(JSON.stringify(ok)).not.toContain("notasecret");

    const bad = webhookDoctorLine({}, { REPOLENS_WEBHOOK_URL: "http://insecure.example/hook" });
    expect(bad.level).toBe("warn");
    expect(bad.message).not.toContain("insecure.example");
  });

  it("accepts webhook config and rejects a URL, a secret, and a bad limit", async () => {
    const { validateConfig } = await import("../src/core/config-schema.js");
    expect(validateConfig({
      ...baseConfig(),
      webhooks: {
        enabled: true,
        notifyOn: "significant",
        significantThreshold: 10,
        branches: ["main"],
        events: ["publish", "drift", "cycles"],
        timeoutMs: 10000,
        retries: 2,
      },
    })).toBe(true);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { events: ["pager"] } })).toThrow(/webhooks\.events/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { notifyOn: "sometimes" } })).toThrow(/webhooks\.notifyOn/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { timeoutMs: 500 } })).toThrow(/webhooks\.timeoutMs/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { timeoutMs: 30001 } })).toThrow(/webhooks\.timeoutMs/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { retries: 4 } })).toThrow(/webhooks\.retries/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { retries: -1 } })).toThrow(/webhooks\.retries/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { url: URL_A } })).toThrow(/REPOLENS_WEBHOOK_URL/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: { secret: SECRET } })).toThrow(/REPOLENS_OUTBOUND_WEBHOOK_SECRET/);
    expect(() => validateConfig({ ...baseConfig(), webhooks: [] })).toThrow(/webhooks must be an object/);
  });
});
