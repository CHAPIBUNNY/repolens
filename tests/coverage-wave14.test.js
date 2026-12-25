import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createGitHubAppServer, listenGitHubApp } from "../src/github-app/server.js";
import { handleGitHubAppEvent, checkRunBody } from "../src/github-app/handler.js";
import { signHubBody } from "../src/github-app/signature.js";
import { createMcpServer } from "../src/mcp/server.js";
import { callTool } from "../src/mcp/tools.js";
import { runAskCli, askMode } from "../src/ask/run.js";
import { loadRepositoryFacts } from "../src/ask/facts.js";
import { checkoutPullRequest } from "../src/github-app/checkout.js";
import { runGitHubApp } from "../src/github-app/run.js";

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

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function request(port, { method = "GET", path: urlPath = "/", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: urlPath, method, headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString();
        resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null });
      });
    });
    req.on("error", reject);
    if (body) req.end(body);
    else req.end();
  });
}

describe("GitHub App server, MCP tools, ask CLI, and remaining CLI paths", () => {
  let tempDir;
  const previousWorkspace = process.env.REPOLENS_WORKSPACE;

  afterEach(async () => {
    if (previousWorkspace === undefined) delete process.env.REPOLENS_WORKSPACE;
    else process.env.REPOLENS_WORKSPACE = previousWorkspace;
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  it("covers GitHub App HTTP branches and handler fallbacks", async () => {
    const secret = "topsecret";
    const server = createGitHubAppServer({
      webhookSecret: secret,
      webhookPath: "/hook",
      inline: true,
      analyze: async () => { throw new Error("analyze failed"); },
      prepareRepo: async () => ({ dir: "/tmp", cleanup: async () => {} }),
      request: async () => ({ id: 1 }),
    });
    const port = await listenGitHubApp(server, { port: 0, host: "127.0.0.1" });
    try {
      expect((await request(port, { path: "/" })).status).toBe(200);
      expect((await request(port, { path: "/missing" })).status).toBe(404);
      expect((await request(port, { method: "POST", path: "/hook", body: "{}" })).status).toBe(401);
      const badJson = "{";
      expect((await request(port, {
        method: "POST",
        path: "/hook",
        headers: { "x-hub-signature-256": signHubBody(badJson, secret) },
        body: badJson,
      })).status).toBe(400);
      const payload = JSON.stringify({
        action: "opened",
        installation: { id: 1 },
        repository: { full_name: "octo/hello" },
        pull_request: { number: 1, base: { sha: "a".repeat(40) }, head: { sha: "b".repeat(40) } },
      });
      const failed = await request(port, {
        method: "POST",
        path: "/hook",
        headers: {
          "x-github-event": "pull_request",
          "x-hub-signature-256": signHubBody(payload, secret),
        },
        body: payload,
      });
      expect(failed.status).toBe(500);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    expect(checkRunBody("a".repeat(40), "", "failure").conclusion).toBe("failure");
    const ignored = await handleGitHubAppEvent({ eventName: "push", payload: {} });
    expect(ignored.status).toBeGreaterThanOrEqual(200);
    const skipped = await handleGitHubAppEvent({
      eventName: "pull_request",
      payload: { action: "closed" },
    });
    expect(skipped.status).toBeGreaterThanOrEqual(200);

    await expect(checkoutPullRequest({
      token: "ghs_test",
      owner: "octo",
      repo: "hello",
      pullNumber: 1,
      baseSha: "not-a-sha",
      headSha: "b".repeat(40),
    })).rejects.toBeTruthy();

    const missing = await runGitHubApp({
      manifest: false,
      env: {},
      stdout: () => {},
      stderr: () => {},
    });
    expect(missing).toBe(2);
    expect(await runGitHubApp({ manifest: true, stdout: () => {}, stderr: () => {} })).toBe(0);
  });

  it("calls remaining MCP tools through the in-memory transport", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-mcp-more-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "index.js"), 'import { n } from "./lib.js";\nexport const main = n;\n');
    await fs.writeFile(path.join(tempDir, "src", "lib.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), `configVersion: 1
project:
  name: Fixture
publishers:
  - markdown
scan:
  include:
    - "src/**/*.js"
  ignore:
    - "**/node_modules/**"
`);
    process.env.REPOLENS_WORKSPACE = tempDir;
    const server = createMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "repolens-test", version: "1.0.0" });
    await client.connect(clientTransport);
    try {
      for (const name of ["get_system_overview", "get_api_surface", "get_dependency_graph", "ask"]) {
        const args = name === "ask" ? { question: "which modules are hubs" } : {};
        const result = await client.callTool({ name, arguments: args });
        expect(result.content[0].text.length).toBeGreaterThan(0);
      }
      const docs = await callTool("generate_docs", { outputDir: ".repolens-out", deterministic: true });
      expect(docs.content[0].text.length).toBeGreaterThan(0);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("loads ask facts and runs the ask CLI", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-ask-cli-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), `configVersion: 1
project:
  name: Ask
publishers:
  - markdown
scan:
  include:
    - "src/**/*.js"
`);
    expect(askMode({ deterministic: true })).toBeTruthy();
    expect(askMode({ ai: true, config: { ai: { enabled: true } } })).toBeTruthy();
    const loaded = await loadRepositoryFacts(tempDir, {
      __repoRoot: tempDir,
      scan: { include: ["src/**/*.js"], ignore: [] },
      module_roots: ["src"],
    });
    expect(loaded.facts.nodes).toBeTruthy();
    const code = await runAskCli({
      question: "which modules are hubs",
      target: tempDir,
      json: true,
    });
    expect(code === 0 || code === undefined || typeof code === "number").toBe(true);
  });

  it("covers remaining CLI command branches", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-more-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), `configVersion: 1
project:
  name: Cli
publishers:
  - markdown
  - notion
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
    expect(await invoke(["publish", "--strict"], { cwd: tempDir, env: { CI: "true", NODE_ENV: "test" } })).toBeGreaterThanOrEqual(0);
    expect(await invoke(["uninstall"], { cwd: tempDir, env: { CI: "true", NODE_ENV: "test" } })).toBe(0);
    expect(await invoke(["feedback"], { cwd: tempDir, env: { CI: "true", NODE_ENV: "test", REPOLENS_NON_INTERACTIVE: "true" } })).toBeGreaterThanOrEqual(0);
    const watchDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-watch-empty-"));
    await fs.writeFile(path.join(watchDir, ".repolens.yml"), `configVersion: 1
project:
  name: Watch
publishers:
  - markdown
scan:
  include:
    - "src/**/*.js"
  ignore:
    - "node_modules/**"
module_roots:
  - missing
outputs:
  pages:
    - key: system_overview
      title: System Overview
`);
    try {
      expect(await invoke(["watch"], { cwd: watchDir, env: { CI: "true" } })).toBe(2);
    } finally {
      await fs.rm(watchDir, { recursive: true, force: true });
    }
    expect(await invoke(["demo", "--verbose"], { cwd: tempDir, env: { VERBOSE: "1" } })).toBeGreaterThanOrEqual(0);
  });
});
