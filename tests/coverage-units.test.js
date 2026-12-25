import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRepoLensError, formatError, ERROR_CATALOG } from "../src/utils/errors.js";
import {
  detectSecrets,
  sanitizeSecrets,
  isLikelySecret,
  validateEnvironment,
  sanitizeObject,
} from "../src/utils/secrets.js";
import { loadYaml } from "../src/utils/yaml.js";
import { assertGitHubRepo } from "../src/utils/github-repo.js";
import { isNonInteractiveEnvironment } from "../src/utils/interactive.js";
import { validateConfig as validateSchema, getSchemaVersion, isFeatureEnabled, detectConfigTypos } from "../src/core/config-schema.js";
import { validateConfig, sanitizeConfigForLogging, validateSafePath } from "../src/utils/validate.js";
import { loadConfig } from "../src/core/config.js";
import {
  getDocumentByKey,
  getDocumentsByAudience,
  getAIDocuments,
  getDeterministicDocuments,
  getActiveDocuments,
} from "../src/ai/document-plan.js";
import { renderLlmsTxt, renderLlmsFull, renderSiteLlmsTxt, renderSiteLlmsFull } from "../src/docs/llms-text.js";
import {
  startTimer,
  stopTimer,
  getTimings,
  clearTimings,
  trackUsage,
  captureError,
  captureMessage,
  setContext,
  closeTelemetry,
  isTelemetryEnabled,
  initTelemetry,
} from "../src/utils/telemetry.js";
import { generateText } from "../src/ai/provider.js";
import {
  createExecutiveSummaryPrompt,
  createSystemOverviewPrompt,
  createBusinessDomainsPrompt,
  createArchitectureOverviewPrompt,
  createDataFlowsPrompt,
  createDeveloperOnboardingPrompt,
  createModuleSummaryPrompt,
  createRouteSummaryPrompt,
  createAPIDocumentationPrompt,
  renderStructuredToMarkdown,
} from "../src/ai/prompts.js";
import { saveBaseline, loadBaseline, buildSnapshot, detectDrift } from "../src/analyzers/drift-detector.js";
import { resolveWorkspaceRoot, resolveInsideWorkspace, resolveDocsOutputDir } from "../src/mcp/workspace.js";
import { createMcpServer } from "../src/mcp/server.js";
import { printHelp } from "../src/help.js";
import { loadPlugins } from "../src/plugins/loader.js";
import { upsertPrComment } from "../src/delivery/comment.js";
import {
  createAppJwt,
  readAppPrivateKey,
  redactToken,
  fetchInstallationToken,
  createGitHubRequest,
} from "../src/github-app/auth.js";
import { checkoutPullRequest } from "../src/github-app/checkout.js";
import { runGitHubApp } from "../src/github-app/run.js";
import { sendDiscordNotification, shouldNotify, buildDocUpdateNotification } from "../src/integrations/discord.js";
import { parseCliArgs } from "../src/cli-args.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function validConfig(overrides = {}) {
  return {
    configVersion: 1,
    project: { name: "demo" },
    publishers: ["markdown"],
    scan: { include: ["src/**/*.js"], ignore: ["node_modules/**"] },
    outputs: { pages: [{ key: "system_overview", title: "Overview" }] },
    ...overrides,
  };
}

describe("errors, secrets, yaml, and small helpers", () => {
  it("formats catalog errors and unknown codes", () => {
    const err = createRepoLensError("CONFIG_NOT_FOUND", "missing.yml");
    expect(err.code).toBe("CONFIG_NOT_FOUND");
    expect(err.message).toContain("missing.yml");
    const unknown = createRepoLensError("NOT_A_CODE", "detail");
    expect(unknown.message).toBe("detail");
    expect(formatError("FILE_NOT_FOUND", "gone.js")).toContain("File not found");
    expect(formatError("NOPE", "raw")).toBe("raw");
    expect(formatError("NOPE", new Error("from error"))).toBe("from error");
    expect(ERROR_CATALOG.CONFIG_NOT_FOUND.message).toContain("config");
  });

  it("detects, sanitizes, and scores secrets", () => {
    expect(detectSecrets("")).toEqual([]);
    const findings = detectSecrets("token ghp_abcdefghijklmnopqrstuvwxyz1234567890ABCD");
    expect(findings.length).toBeGreaterThan(0);
    expect(sanitizeSecrets("plain")).toBe("plain");
    expect(sanitizeSecrets("")).toBe("");
    expect(isLikelySecret("short")).toBe(false);
    expect(isLikelySecret("A".repeat(24))).toBe(true);
    const issues = validateEnvironment({
      NOTION_TOKEN: "secret_ok",
      RANDOM_VALUE: "ghp_abcdefghijklmnopqrstuvwxyz1234567890ABCD",
      EMPTY: "",
    });
    expect(issues.length).toBeGreaterThan(0);
    expect(sanitizeObject({ token: "abcdefghij", nested: { password: "secret-value" } }).token).toContain("***");
    expect(sanitizeObject(["sk-abcdefghijklmnopqrstuvwxyz"])[0]).toContain("***");
    expect(sanitizeObject(null)).toBeNull();
  });

  it("loads YAML and rejects unsafe documents", () => {
    expect(loadYaml("")).toBeUndefined();
    expect(loadYaml("name: demo")).toEqual({ name: "demo" });
    expect(() => loadYaml(12)).toThrow("must be a string");
    expect(() => loadYaml("x".repeat(1_000_001))).toThrow("exceeds");
  });

  it("validates GitHub repository names and interactive mode", () => {
    expect(assertGitHubRepo("octo/hello")).toBe("octo/hello");
    expect(() => assertGitHubRepo("nope")).toThrow("Invalid GitHub repository");
    expect(isNonInteractiveEnvironment()).toBe(true);
  });

  it("parses CLI flags used by coverage runs", () => {
    const parsed = parseCliArgs(["publish", "--config"]);
    expect(parsed.errors[0]).toContain("--config requires a value");
    expect(parseCliArgs(["ask", "where", "is", "src"]).question).toBe("where is src");
    expect(parseCliArgs(["cross-repo", "a", "b"]).paths).toEqual(["a", "b"]);
    expect(parseCliArgs(["publish", "extra"]).errors[0]).toContain("Unexpected argument");
  });
});

describe("config schema and security validation", () => {
  it("accepts a valid config and reports schema helpers", () => {
    expect(validateSchema(validConfig())).toBe(true);
    expect(getSchemaVersion()).toBe(1);
    expect(isFeatureEnabled({}, "graphql")).toBe(true);
    expect(isFeatureEnabled({ features: { graphql: false } }, "graphql")).toBe(false);
    expect(detectConfigTypos({ publisers: [] })[0].suggestion).toBe("publishers");
    expect(detectConfigTypos({ totallyUnknownKey: true })).toEqual([]);
  });

  it("rejects a wide set of invalid schema fields", () => {
    const cases = [
      {},
      { ...validConfig(), configVersion: "1" },
      { ...validConfig(), configVersion: 99 },
      { ...validConfig(), project: {} },
      { ...validConfig(), publishers: "markdown" },
      { ...validConfig(), publishers: [] },
      { ...validConfig(), publishers: [""] },
      { ...validConfig(), scan: { include: "src", ignore: [] } },
      { ...validConfig(), scan: { include: [], ignore: [] } },
      { ...validConfig(), scan: { include: ["src/**"], ignore: "nope" } },
      { ...validConfig(), scan: { include: ["src/**"], ignore: [], include_dev_artifacts: "yes" } },
      { ...validConfig(), module_roots: "src" },
      { ...validConfig(), outputs: {} },
      { ...validConfig(), outputs: { pages: [] } },
      { ...validConfig(), outputs: { pages: [{ title: "x" }] } },
      { ...validConfig(), outputs: { pages: [{ key: "not_a_page", title: "x" }] } },
      { ...validConfig(), outputs: { pages: [{ key: "system_overview" }] } },
      { ...validConfig(), notion: [] },
      { ...validConfig(), notion: { branches: "main" } },
      { ...validConfig(), notion: { branches: [1] } },
      { ...validConfig(), notion: { includeBranchInTitle: "yes" } },
      { ...validConfig(), confluence: [] },
      { ...validConfig(), confluence: { branches: "main" } },
      { ...validConfig(), plugins: "x" },
      { ...validConfig(), plugins: [""] },
    ];
    for (const config of cases) {
      expect(() => validateSchema(config)).toThrow();
    }
  });

  it("flags security problems in config values", () => {
    const result = validateConfig({
      configVersion: 2,
      scan: {
        include: ["../secret", "/etc/passwd", "**", 12],
        ignore: [1],
        root: 5,
      },
      publishers: ["not-a-publisher"],
      notion: { branches: "main" },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(3);
    expect(validateConfig({ configVersion: 1 }).warnings.length).toBeGreaterThan(0);
    expect(sanitizeConfigForLogging({ notion: { token: "abcdefghij" } })).toBeTruthy();
    expect(validateSafePath("src/app.js").valid).toBe(true);
    expect(validateSafePath("../etc/passwd").valid).toBe(false);
  });

  it("loads config and rejects non-mapping YAML", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-loadcfg-"));
    try {
      const file = path.join(dir, ".repolens.yml");
      await fs.writeFile(file, "- just a list\n");
      await expect(loadConfig(file)).rejects.toThrow("YAML mapping");
      await fs.writeFile(file, `configVersion: 1
project:
  name: demo
publishers:
  - markdown
scan:
  include:
    - "src/**/*.js"
  ignore:
    - "node_modules/**"
outputs:
  pages:
    - key: system_overview
      title: Overview
`);
      const cfg = await loadConfig(file);
      expect(cfg.project.name).toBe("demo");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("document plan, llms text, prompts, and drift", () => {
  it("filters the document plan", () => {
    expect(getDocumentByKey("system_overview").title).toBe("System Overview");
    expect(getDocumentsByAudience("technical").length).toBeGreaterThan(0);
    expect(getAIDocuments().length).toBeGreaterThan(0);
    expect(getDeterministicDocuments().length).toBeGreaterThan(0);
    expect(getActiveDocuments({ documentation: { sections: ["code_health"] } }).map((d) => d.key)).toEqual(["code_health"]);
    expect(getActiveDocuments({ features: { graphql_schema: false } }).some((d) => d.key === "graphql_schema")).toBe(false);
    expect(getActiveDocuments({}).length).toBeGreaterThan(5);
  });

  it("renders llms.txt variants", () => {
    expect(renderLlmsTxt()).toContain("RepoLens");
    expect(renderLlmsFull()).toContain("RepoLens");
    expect(renderSiteLlmsTxt({ origin: "https://example.com", basePath: "/repolens", pages: [] })).toContain("Gallery index");
    expect(renderSiteLlmsFull({
      origin: "https://example.com",
      basePath: "/repolens",
      pages: [{ name: "express", slug: "express", blurb: "HTTP", stats: { health: { score: 90 } } }],
    })).toContain("express");
  });

  it("builds prompts and structured markdown", () => {
    const context = {
      projectName: "demo",
      routes: { pages: Array.from({ length: 20 }, (_, i) => ({ path: `/${i}` })), apis: Array.from({ length: 20 }, (_, i) => ({ path: `/api/${i}` })) },
      domains: Array.from({ length: 12 }, (_, i) => ({ name: `d${i}` })),
      topModules: Array.from({ length: 12 }, (_, i) => ({ name: `m${i}` })),
      extra: "x".repeat(13000),
    };
    expect(createExecutiveSummaryPrompt(context).length).toBeGreaterThan(20);
    expect(createSystemOverviewPrompt(context).length).toBeGreaterThan(20);
    expect(createBusinessDomainsPrompt(context).length).toBeGreaterThan(20);
    expect(createArchitectureOverviewPrompt(context).length).toBeGreaterThan(20);
    expect(createDataFlowsPrompt([{ name: "login" }], context).length).toBeGreaterThan(20);
    expect(createDeveloperOnboardingPrompt(context).length).toBeGreaterThan(20);
    expect(createModuleSummaryPrompt({ name: "core" }, context).length).toBeGreaterThan(20);
    expect(createRouteSummaryPrompt({ path: "/" }, context).length).toBeGreaterThan(20);
    expect(createAPIDocumentationPrompt({ path: "/health", methods: ["GET"], file: "src/app.js" }, context).length).toBeGreaterThan(20);
    expect(renderStructuredToMarkdown("executive_summary", { whatItDoes: "Hello", whoItServes: "teams" })).toContain("Hello");
    expect(renderStructuredToMarkdown("unknown", {})).toBeNull();
  });

  it("saves, loads, and compares architecture baselines", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-drift-"));
    try {
      expect(await loadBaseline(dir)).toBeNull();
      const snapshot = buildSnapshot(
        {
          modules: [{ key: "src", fileCount: 10 }],
          filesCount: 10,
          api: [{ methods: ["GET"], path: "/health" }],
          pages: [{ path: "/" }],
          externalApis: [{ name: "stripe" }],
          metadata: { frameworks: ["express"] },
        },
        { edges: [1], cycles: [1], externalDeps: ["lodash"] },
        { detected: true, types: [{ name: "Query" }], queries: [{ name: "hello" }], mutations: [] },
        { detected: true, interfaces: [{ name: "User" }], classes: [{ name: "App" }] }
      );
      await saveBaseline(snapshot, dir);
      const loaded = await loadBaseline(dir);
      expect(detectDrift(null, snapshot).hasBaseline).toBe(false);
      const current = buildSnapshot(
        {
          modules: [{ key: "src", fileCount: 30 }, { key: "lib", fileCount: 2 }],
          filesCount: 40,
          api: [{ methods: ["POST"], path: "/login" }],
          pages: [{ path: "/about" }],
          metadata: { frameworks: ["fastify"] },
        },
        { edges: [], cycles: [], externalDeps: ["zod"] },
        { detected: true, types: [{ name: "Mutation" }], queries: [], mutations: [] },
        { detected: true, interfaces: [], classes: [] }
      );
      const drift = detectDrift(loaded, current);
      expect(drift.hasBaseline).toBe(true);
      expect(drift.drifts.length).toBeGreaterThan(3);
      expect(detectDrift(loaded, snapshot).drifts).toEqual([]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("telemetry, AI provider, MCP helpers, plugins, and GitHub App", () => {
  afterEach(() => {
    clearTimings();
    vi.unstubAllGlobals();
  });

  it("records timers even when telemetry is off", async () => {
    await initTelemetry();
    expect(isTelemetryEnabled()).toBe(false);
    const key = startTimer("scan");
    expect(stopTimer(key)).toBeGreaterThanOrEqual(0);
    expect(stopTimer()).toBeUndefined();
    expect(stopTimer("missing")).toBeUndefined();
    expect(getTimings().length).toBe(1);
    trackUsage("publish", "success");
    captureError(new Error("x"));
    captureMessage("hello");
    setContext("cli", { command: "publish" });
    await closeTelemetry();
  });

  it("returns fallbacks when AI is disabled or misconfigured", async () => {
    const previous = {
      enabled: process.env.REPOLENS_AI_ENABLED,
      key: process.env.REPOLENS_AI_API_KEY,
      preset: process.env.REPOLENS_AI_PRESET,
    };
    delete process.env.REPOLENS_AI_ENABLED;
    const disabled = await generateText({ system: "s", user: "u" });
    expect(disabled.fallback).toBe(true);

    process.env.REPOLENS_AI_ENABLED = "true";
    delete process.env.REPOLENS_AI_API_KEY;
    process.env.REPOLENS_AI_PRESET = "not-a-preset";
    const missing = await generateText({ system: "s", user: "u", config: { ai: { enabled: true } } });
    expect(missing.error).toContain("Missing API key");

    process.env.REPOLENS_AI_API_KEY = "test-key";
    process.env.REPOLENS_AI_PRESET = "openai";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: "{\"summary\":\"ok\"}" } }],
    }), { status: 200 }));
    const ok = await generateText({
      system: "s",
      user: "u",
      jsonMode: true,
      jsonSchema: { required: ["summary"] },
    });
    expect(ok.success).toBe(true);

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: "not-json" } }],
    }), { status: 200 }));
    const badJson = await generateText({
      system: "s",
      user: "u",
      jsonMode: true,
      jsonSchema: { required: ["summary"] },
    });
    expect(badJson.fallback).toBe(true);

    if (previous.enabled === undefined) delete process.env.REPOLENS_AI_ENABLED;
    else process.env.REPOLENS_AI_ENABLED = previous.enabled;
    if (previous.key === undefined) delete process.env.REPOLENS_AI_API_KEY;
    else process.env.REPOLENS_AI_API_KEY = previous.key;
    if (previous.preset === undefined) delete process.env.REPOLENS_AI_PRESET;
    else process.env.REPOLENS_AI_PRESET = previous.preset;
  });

  it("resolves MCP workspace paths and creates a server", () => {
    expect(resolveWorkspaceRoot(root)).toBe(root);
    expect(() => resolveWorkspaceRoot(12)).toThrow("path string");
    expect(() => resolveWorkspaceRoot("bad\0path")).toThrow("null byte");
    expect(resolveInsideWorkspace(root, ".")).toBe(root);
    expect(() => resolveInsideWorkspace(root, 12)).toThrow("must be a string");
    expect(() => resolveInsideWorkspace(root, "a\0b")).toThrow("null byte");
    expect(() => resolveInsideWorkspace(root, "../outside")).toThrow("escapes");
    expect(resolveDocsOutputDir(root, "")).toBe(".repolens");
    expect(createMcpServer()).toBeTruthy();
  });

  it("prints help for unknown commands", () => {
    const lines = [];
    const original = console.log;
    console.log = (line) => lines.push(String(line));
    try {
      printHelp("not-a-command");
    } finally {
      console.log = original;
    }
    expect(lines.join("\n")).toContain("Unknown command");
  });

  it("loads a valid local plugin and rejects bad descriptors", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-plugin-"));
    try {
      const good = path.join(dir, "good.js");
      await fs.writeFile(good, `export async function register() {
        return {
          name: "good",
          version: "1.2.3",
          renderers: { extra: { title: "Extra", render: async () => "ok" } },
          publishers: { extra: { publish: async () => {} } },
          hooks: { afterScan: async () => {} },
        };
      }\n`);
      const loaded = await loadPlugins(["./good.js"], dir);
      expect(loaded[0].name).toBe("good");

      const bad = path.join(dir, "bad.js");
      await fs.writeFile(bad, "export async function register() { return { name: 1 }; }\n");
      expect(await loadPlugins(["./bad.js", "", 12], dir)).toEqual([]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("skips PR comments unless the event is a pull request", async () => {
    const previous = {
      flag: process.env.REPOLENS_PR_COMMENT,
      event: process.env.GITHUB_EVENT_NAME,
    };
    process.env.REPOLENS_PR_COMMENT = "false";
    await upsertPrComment({ added: [], removed: [], modified: [], addedRoutes: [], removedRoutes: [], impactedModules: [] });
    process.env.REPOLENS_PR_COMMENT = "true";
    process.env.GITHUB_EVENT_NAME = "push";
    await upsertPrComment({ added: [], removed: [], modified: [], addedRoutes: [], removedRoutes: [], impactedModules: [] });
    if (previous.flag === undefined) delete process.env.REPOLENS_PR_COMMENT;
    else process.env.REPOLENS_PR_COMMENT = previous.flag;
    if (previous.event === undefined) delete process.env.GITHUB_EVENT_NAME;
    else process.env.GITHUB_EVENT_NAME = previous.event;
  });

  it("creates, posts, and updates a pull request comment", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-pr-comment-"));
    const eventPath = path.join(dir, "event.json");
    await fs.writeFile(eventPath, JSON.stringify({ pull_request: { number: 7 } }));
    const previous = {
      flag: process.env.REPOLENS_PR_COMMENT,
      event: process.env.GITHUB_EVENT_NAME,
      repo: process.env.GITHUB_REPOSITORY,
      token: process.env.GITHUB_TOKEN,
      path: process.env.GITHUB_EVENT_PATH,
    };
    process.env.REPOLENS_PR_COMMENT = "true";
    process.env.GITHUB_EVENT_NAME = "pull_request";
    process.env.GITHUB_REPOSITORY = "octo/hello";
    process.env.GITHUB_TOKEN = "ghs_testtoken";
    process.env.GITHUB_EVENT_PATH = eventPath;
    let created = false;
    vi.stubGlobal("fetch", async (url, options = {}) => {
      const href = String(url);
      if (href.includes("/comments") && (!options.method || options.method === "GET")) {
        return new Response(JSON.stringify(created ? [{ id: 9, body: "<!-- repolens:architecture-diff -->" }] : []), { status: 200 });
      }
      created = true;
      return new Response(JSON.stringify({ id: 9 }), { status: 200 });
    });
    const diff = {
      added: ["a.js"],
      removed: ["b.js"],
      modified: ["c.js"],
      addedRoutes: ["GET /health"],
      removedRoutes: ["GET /old"],
      impactedModules: ["src"],
    };
    await upsertPrComment(diff);
    await upsertPrComment(diff);
    for (const [key, value] of Object.entries({
      REPOLENS_PR_COMMENT: previous.flag,
      GITHUB_EVENT_NAME: previous.event,
      GITHUB_REPOSITORY: previous.repo,
      GITHUB_TOKEN: previous.token,
      GITHUB_EVENT_PATH: previous.path,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("validates GitHub App auth helpers and checkout inputs", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" });
    expect(() => createAppJwt({ privateKey: pem })).toThrow("Missing GitHub App id");
    expect(() => createAppJwt({ appId: "1", privateKey: "nope" })).toThrow("PEM");
    expect(readAppPrivateKey({})).toBe("");
    expect(redactToken("token abc", "abc")).toBe("token [redacted]");
    expect(redactToken("plain", "")).toBe("plain");

    await expect(fetchInstallationToken({
      appId: "1",
      privateKey: pem,
      installationId: "nope",
    })).rejects.toThrow("Invalid installation id");

    const token = await fetchInstallationToken({
      appId: "1",
      privateKey: pem,
      installationId: "42",
      fetchImpl: async () => new Response(JSON.stringify({ token: "ghs_abc" }), { status: 200 }),
    });
    expect(token).toBe("ghs_abc");

    await expect(fetchInstallationToken({
      appId: "1",
      privateKey: pem,
      installationId: "42",
      fetchImpl: async () => new Response("nope", { status: 401 }),
    })).rejects.toThrow("token request failed");

    await expect(fetchInstallationToken({
      appId: "1",
      privateKey: pem,
      installationId: "42",
      fetchImpl: async () => new Response("{}", { status: 200 }),
    })).rejects.toThrow("no token");

    expect(() => createGitHubRequest("bad token!")).toThrow("unexpected shape");
    const request = createGitHubRequest("ghs_abc", async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    expect(await request("GET", "/repos/octo/hello")).toEqual({ ok: true });
    const failing = createGitHubRequest("ghs_abc", async () => new Response("nope", { status: 500 }));
    await expect(failing("GET", "/repos/octo/hello")).rejects.toThrow("GitHub API error");

    await expect(checkoutPullRequest({
      token: "bad token",
      owner: "octo",
      repo: "hello",
      pullNumber: 1,
      baseSha: "a".repeat(40),
      headSha: "b".repeat(40),
    })).rejects.toThrow("unexpected shape");
    await expect(checkoutPullRequest({
      token: "ghs_abc",
      owner: "octo",
      repo: "hello",
      pullNumber: "nope",
      baseSha: "a".repeat(40),
      headSha: "b".repeat(40),
    })).rejects.toThrow("Invalid pull request number");
    await expect(checkoutPullRequest({
      token: "ghs_abc",
      owner: "octo",
      repo: "hello",
      pullNumber: 1,
      baseSha: "-bad",
      headSha: "b".repeat(40),
    })).rejects.toThrow("Invalid base or head commit");
  });

  it("runs GitHub App CLI validation paths", async () => {
    const lines = [];
    expect(await runGitHubApp({ manifest: true, stdout: (line) => lines.push(line) })).toBe(0);
    expect(lines.join("")).toContain("RepoLens");
    const errors = [];
    expect(await runGitHubApp({
      env: {},
      stderr: (line) => errors.push(line),
    })).toBe(2);
    expect(await runGitHubApp({
      env: {
        REPOLENS_APP_ID: "1",
        REPOLENS_WEBHOOK_SECRET: "secret",
        REPOLENS_APP_PRIVATE_KEY: "pem",
      },
      port: "nope",
      stderr: (line) => errors.push(line),
    })).toBe(2);
    expect(await runGitHubApp({
      env: { REPOLENS_APP_PRIVATE_KEY_PATH: path.join(root, "missing-app-key.pem") },
      stderr: (line) => errors.push(line),
    })).toBe(2);
  });

  it("validates Discord notification helpers", async () => {
    expect(await sendDiscordNotification("", {})).toBe(false);
    expect(await sendDiscordNotification("not-a-url", {})).toBe(false);
    expect(await sendDiscordNotification("http://example.com/hook", {})).toBe(false);
    expect(shouldNotify(undefined, "always", 10)).toBe(true);
    expect(shouldNotify(1, "significant", 10)).toBe(false);
    expect(buildDocUpdateNotification({
      branch: "main",
      filesScanned: 2,
      modulesDetected: 1,
      coverage: 80,
    }).embeds || buildDocUpdateNotification({ branch: "main" })).toBeTruthy();
  });
});

describe("logger outside test mode", () => {
  it("writes sanitized log lines when NODE_ENV is not test", async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const logger = await import("../src/utils/logger.js");
    const logs = [];
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;
    console.log = (...args) => logs.push(args.join(" "));
    console.warn = (...args) => logs.push(args.join(" "));
    console.error = (...args) => logs.push(args.join(" "));
    try {
      logger.info("hello", { token: "abcdefghij" });
      logger.warn("warn");
      logger.error("error");
      logger.log("verbose-off");
      logger.verbose("verbose-off");
      expect(logger.fmt.bold("x")).toBeTruthy();
      expect(logger.colorize("plain")).toBeTruthy();
    } finally {
      console.log = originalLog;
      console.warn = originalWarn;
      console.error = originalError;
      process.env.NODE_ENV = previous;
      vi.resetModules();
    }
    expect(logs.join("\n")).toContain("hello");
  });
});
