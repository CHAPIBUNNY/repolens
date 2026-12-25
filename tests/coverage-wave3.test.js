import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo } from "../src/core/scan.js";
import { validateConfig, sanitizeConfigForLogging, validateSafePath } from "../src/utils/validate.js";
import { answerDeterministic, matchNodes } from "../src/ask/answer.js";
import { publishDocs } from "../src/publishers/index.js";
import { PluginManager } from "../src/plugins/manager.js";

vi.mock("../src/mcp/server.js", () => ({
  startMcpServer: vi.fn(async () => {}),
  createMcpServer: vi.fn(),
}));

const { runCli } = await import("../src/cli.js");

async function invoke(args, { cwd, env } = {}) {
  const previousArgv = process.argv;
  const previousCwd = process.cwd();
  const previousExit = process.exit;
  const previousEnv = { ...process.env };
  let firstExit = null;
  process.argv = [previousArgv[0], "src/cli.js", ...args];
  if (cwd) process.chdir(cwd);
  if (env) {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  process.exit = (code = 0) => {
    if (firstExit === null) firstExit = code;
    const error = new Error("process.exit");
    error.isExit = true;
    throw error;
  };
  try {
    await runCli();
  } catch (error) {
    if (!error?.isExit) throw error;
  } finally {
    process.argv = previousArgv;
    process.exit = previousExit;
    process.chdir(previousCwd);
    for (const key of Object.keys(process.env)) {
      if (!(key in previousEnv)) delete process.env[key];
    }
    Object.assign(process.env, previousEnv);
  }
  return firstExit ?? 0;
}

describe("CLI remaining command paths", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("fails doctor, migrate, and publish on broken setup", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-fail-"));
    expect(await invoke(["doctor", "--target", tempDir])).toBe(2);
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), "configVersion: 1\nproject:\n  name: x\npublishers:\n  - markdown\nscan:\n  include:\n    - 'src/**/*.js'\n  ignore: []\noutputs:\n  pages:\n    - key: system_overview\n      title: Overview\n");
    expect(await invoke(["publish", "--config", path.join(tempDir, ".repolens.yml")], { cwd: tempDir })).toBe(2);
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), ":\n  bad");
    expect(await invoke(["publish", "--config", path.join(tempDir, ".repolens.yml")], { cwd: tempDir })).toBe(2);
  });

  it("runs demo with an existing config and uninstall without --force", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-demo-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), `configVersion: 1
project:
  name: demo
publishers:
  - markdown
scan:
  include:
    - "src/**/*.js"
  ignore:
    - "node_modules/**"
module_roots:
  - src
outputs:
  pages:
    - key: system_overview
      title: System Overview
`);
    expect(await invoke(["demo", "--target", tempDir, "--config", path.join(tempDir, ".repolens.yml")], { cwd: tempDir })).toBe(0);
    expect(await invoke(["uninstall", "--target", tempDir], { env: { NODE_ENV: "test", CI: "true" } })).toBe(0);
  }, 20000);

  it("covers watch config discovery failure", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-watch-missing-"));
    expect(await invoke(["watch"], { cwd: tempDir })).toBe(2);
  });
});

describe("scan, validate, and ask leftovers", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("scans a repo with several frameworks and JVM manifests", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-scan-fw-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "fw",
      dependencies: {
        next: "1", react: "1", vue: "1", "@angular/core": "1", express: "1", fastify: "1",
        "@nestjs/core": "1", svelte: "1", "solid-js": "1", hono: "1", koa: "1", "@hapi/hapi": "1", electron: "1",
        vitest: "1", jest: "1", mocha: "1", playwright: "1", cypress: "1", ava: "1",
        vite: "1", webpack: "1", rollup: "1", esbuild: "1", turbo: "1", tsup: "1", "@swc/core": "1", parcel: "1",
      },
    }));
    await fs.writeFile(path.join(tempDir, "pom.xml"), "<project><artifactId>junit-jupiter</artifactId></project>");
    const scan = await scanRepo({
      __repoRoot: tempDir,
      scan: { include: ["**/*.{js,xml}"], ignore: ["node_modules/**"] },
      module_roots: ["src"],
    });
    expect(scan.filesCount).toBeGreaterThan(0);
    expect(scan.metadata.frameworks.length).toBeGreaterThan(3);
  });

  it("covers remaining security validation branches", () => {
    const result = validateConfig({
      configVersion: 1,
      publishers: { notion: "bad", markdown: true },
      scan: { include: ["src/**"], ignore: ["node_modules/**"], root: "src" },
      notion: { workspaceId: 12, branches: ["feat/../x"] },
      confluence: { branches: "main" },
      github_wiki: { branches: [1] },
      slack: { webhook: "https://hooks.slack.com/services/T/B/X" },
      discord: { webhook: "not-a-url" },
      ai: { apiKey: "sk-abcdefghijklmnopqrstuvwxyz" },
    });
    expect(result.valid).toBe(false);
    expect(sanitizeConfigForLogging({ notion: { workspaceId: "abcdefghij", token: "secret" }, ai: { apiKey: "x" } }).notion.token).toBeUndefined();
    expect(validateSafePath(12).valid).toBe(false);
    expect(validateSafePath("/etc/passwd").valid).toBe(false);
    expect(validateSafePath("ok\0bad").valid).toBe(false);
    expect(validateConfig({ configVersion: 1, publishers: ["markdown"] }).warnings.length).toBeGreaterThan(0);
  });

  it("answers ask questions for missing nodes, hubs, and go files", () => {
    const facts = {
      nodes: [
        { key: "pkg", file: "pkg", goPackage: true, imports: ["fmt"], importedBy: [] },
        { key: "pkg/main.go", file: "pkg/main.go", imports: ["fmt"], importedBy: [] },
        { key: "src/hub.js", file: "src/hub.js", imports: [], importedBy: ["src/a.js"] },
      ],
      edges: [{ from: "src/a.js", to: "src/hub.js", fromFile: "src/a.js", toFile: "src/hub.js" }],
      hubs: [{ key: "src/hub.js", importedBy: 1 }],
      cycles: [],
      typeOnlyCycles: [{ path: ["src/t.ts", "src/u.ts"] }],
      deferredCycles: [{ path: ["src/d.py", "src/e.py"] }],
      coverage: { status: "unsupported" },
    };
    expect(matchNodes("main.go", facts).length).toBeGreaterThan(0);
    expect(answerDeterministic("what does pkg/main.go import", facts).answer).toBeTruthy();
    expect(answerDeterministic("why is src/hub.js a hub", facts).answer).toBeTruthy();
    expect(answerDeterministic("what cycles are there", facts).answer).toBeTruthy();
    expect(answerDeterministic("who imports missing.js", facts).answer).toBeTruthy();
  });
});

describe("publishDocs remote publisher branches", () => {
  let tempDir;
  let previousCwd;
  const previous = {};

  beforeEach(async () => {
    previousCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-publish-remote-"));
    process.chdir(tempDir);
    for (const key of ["NOTION_TOKEN", "NOTION_PARENT_PAGE_ID", "GITHUB_REF_NAME"]) {
      previous[key] = process.env[key];
    }
    process.env.GITHUB_REF_NAME = "feature/x";
  });

  afterEach(async () => {
    process.chdir(previousCwd);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("skips Notion when the branch is not allowed and records plugin publisher failure", async () => {
    process.env.NOTION_TOKEN = "secret_testtokenvalue000000000000000000";
    process.env.NOTION_PARENT_PAGE_ID = "parentpageidparentpageidparent12";
    const pluginManager = new PluginManager([{
      name: "broken",
      publishers: { broken: { publish: async () => { throw new Error("plugin down"); } } },
      renderers: {},
      hooks: {},
    }]);
    await expect(publishDocs(
      {
        publishers: ["markdown", "notion", "broken"],
        notion: { branches: ["main"] },
        __repoRoot: tempDir,
      },
      { system_overview: "# Overview\n" },
      { filesCount: 1, modules: [] },
      pluginManager
    )).resolves.toBeUndefined();
  });
});

describe("telemetry with Sentry enabled", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@sentry/node");
    delete process.env.REPOLENS_TELEMETRY_ENABLED;
  });

  it("initializes Sentry and records usage metrics", async () => {
    vi.resetModules();
    vi.doMock("@sentry/node", () => ({
      init: vi.fn(),
      captureException: vi.fn(),
      captureMessage: vi.fn(),
      setContext: vi.fn(),
      close: vi.fn(async () => {}),
      flush: vi.fn(async () => {}),
      captureFeedback: vi.fn(),
      metrics: {
        distribution: vi.fn(),
        increment: vi.fn(),
        gauge: vi.fn(),
      },
    }));
    process.env.REPOLENS_TELEMETRY_ENABLED = "true";
    const telemetry = await import("../src/utils/telemetry.js");
    await telemetry.initTelemetry();
    expect(telemetry.isTelemetryEnabled()).toBe(true);
    telemetry.captureError(new Error("boom"), { command: "publish" });
    telemetry.captureMessage("hello", "info", { command: "publish" });
    telemetry.setContext("cli", { command: "publish" });
    const key = telemetry.startTimer("scan", { files: 1 });
    telemetry.stopTimer(key);
    telemetry.trackUsage("publish", "success", { fileCount: 1, moduleCount: 1, aiEnabled: true, publishers: ["markdown"], duration: 10 });
    telemetry.trackUsage("publish", "failure");
    telemetry.trackScan({ filesCount: 2, modules: [{}], api: [{}], pages: [{}] });
    telemetry.trackDocumentGeneration(3, true);
    telemetry.trackPublishing(["markdown"], "success");
    telemetry.trackMigration(1, 2);
    expect(await telemetry.sendFeedback("Ada", "ada@example.com", "great")).toBe(true);
    await telemetry.closeTelemetry();
  });
});

describe("AI structured generation path", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.REPOLENS_AI_ENABLED;
    delete process.env.REPOLENS_AI_API_KEY;
    delete process.env.REPOLENS_AI_PRESET;
  });

  it("uses structured AI output and falls back when the model fails", async () => {
    const { generateExecutiveSummary } = await import("../src/ai/generate-sections.js");
    const context = {
      project: { name: "demo", filesScanned: 4, modulesDetected: 1, apiRoutesDetected: 0, pagesDetected: 0 },
      techStack: { frameworks: [], languages: ["JavaScript"], buildTools: [], testFrameworks: [] },
      domains: [{ name: "Core", moduleCount: 1, fileCount: 4 }],
      topModules: [{ key: "src", type: "core", fileCount: 4 }],
      patterns: [],
      routes: { pages: [], apis: [] },
      repoRoots: ["src"],
    };
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_API_KEY = "test-key";
    process.env.REPOLENS_AI_PRESET = "openai";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        whatItDoes: "Does work",
        whoItServes: "teams",
        coreCapabilities: ["scan"],
        mainAreas: ["src"],
        risks: ["none"],
      }) } }],
    }), { status: 200 }));
    const structured = await generateExecutiveSummary(context, {}, { ai: { enabled: true } });
    expect(structured).toContain("Does work");

    vi.stubGlobal("fetch", async () => new Response("nope", { status: 500 }));
    const fallback = await generateExecutiveSummary(context, {}, { ai: { enabled: true } });
    expect(fallback).toContain("Executive Summary");
  });
});
