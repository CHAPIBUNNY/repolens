import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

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

async function makeRepo(prefix) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  await fs.mkdir(path.join(dir, "src"));
  await fs.writeFile(path.join(dir, "src", "app.js"), "export const n = 1;\n");
  await fs.writeFile(
    path.join(dir, ".repolens.yml"),
    `configVersion: 1
project:
  name: "cli-run"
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
`
  );
  return dir;
}

describe("runCli in process", () => {
  let tempDir;

  beforeEach(() => {
    process.env.CI = "true";
    process.env.GITHUB_TOKEN = "";
    process.env.REPOLENS_AI_API_KEY = "";
    process.env.REPOLENS_AI_ENABLED = "";
  });

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("prints help and version without exiting", async () => {
    expect(await invoke(["--help"])).toBe(0);
    expect(await invoke(["help", "publish"])).toBe(0);
    expect(await invoke(["help", "not-a-command"])).toBe(0);
    expect(await invoke(["--version"])).toBe(0);
    expect(await invoke([])).toBe(0);
  });

  it("exits 2 for unknown flags and missing flag values", async () => {
    expect(await invoke(["publish", "--not-a-flag"])).toBe(2);
    expect(await invoke(["publish", "--config"])).toBe(2);
  });

  it("exits 2 when --target is not a directory", async () => {
    const missing = path.join(os.tmpdir(), `repolens-cli-missing-${Date.now()}`);
    expect(await invoke(["init", "--quick", "--target", missing])).toBe(2);
  });

  it("runs init, doctor, demo, migrate, and uninstall", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-init-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    expect(await invoke(["init", "--quick", "--target", tempDir])).toBe(0);
    expect(await invoke(["doctor", "--target", tempDir])).toBe(0);
    expect(await invoke(["demo", "--target", tempDir], { cwd: tempDir })).toBe(0);
    expect(await invoke(["migrate", "--target", tempDir, "--dry-run"])).toBe(0);
    expect(await invoke(["uninstall", "--target", tempDir, "--force"])).toBe(0);
  }, 20000);

  it("publishes markdown from a discovered config", async () => {
    tempDir = await makeRepo("repolens-cli-publish-");
    expect(await invoke(["publish"], { cwd: tempDir })).toBe(0);
    const overview = await fs.readFile(path.join(tempDir, ".repolens", "01-system-overview.md"), "utf8");
    expect(overview.length).toBeGreaterThan(10);
  }, 20000);

  it("exits 2 when publish cannot find a config", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-noconfig-"));
    expect(await invoke(["publish"], { cwd: tempDir })).toBe(2);
  });

  it("exits 2 when publish --strict is missing credentials", async () => {
    tempDir = await makeRepo("repolens-cli-strict-");
    await fs.writeFile(
      path.join(tempDir, ".repolens.yml"),
      `configVersion: 1
project:
  name: "cli-run"
publishers:
  - markdown
  - notion
scan:
  include:
    - "src/**/*.js"
`
    );
    expect(await invoke(["publish", "--strict"], {
      cwd: tempDir,
      env: { NOTION_TOKEN: "", NOTION_PARENT_PAGE_ID: "" },
    })).toBe(2);
  });

  it("exits 2 when demo scans no files", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-empty-"));
    expect(await invoke(["demo", "--target", tempDir], { cwd: tempDir })).toBe(2);
  });

  it("exits 2 when watch has nothing to scan", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-watch-"));
    await fs.writeFile(
      path.join(tempDir, ".repolens.yml"),
      `configVersion: 1
project:
  name: "empty-watch"
publishers:
  - markdown
scan:
  include:
    - "src/**/*.js"
  ignore:
    - "node_modules/**"
module_roots:
  - missing-root
outputs:
  pages:
    - key: system_overview
      title: System Overview
`
    );
    expect(await invoke(["watch", "--config", path.join(tempDir, ".repolens.yml")], { cwd: tempDir })).toBe(2);
  });

  it("runs badge, ask, comment, cross-repo, app, mcp, and feedback", async () => {
    tempDir = await makeRepo("repolens-cli-commands-");
    expect(await invoke(["badge", "--target", tempDir, "--format", "json"])).toBe(0);
    expect(await invoke(["ask", "--target", tempDir, "what is this repo"])).toBe(0);
    expect(await invoke(["comment", "--target", tempDir, "--deterministic"])).toBeGreaterThanOrEqual(0);
    expect(await invoke(["cross-repo", tempDir], { cwd: tempDir })).toBe(2);
    expect(await invoke(["app", "--manifest"])).toBe(0);
    expect(await invoke(["app"], {
      env: {
        REPOLENS_APP_ID: "",
        REPOLENS_WEBHOOK_SECRET: "",
        REPOLENS_APP_PRIVATE_KEY: "",
        REPOLENS_APP_PRIVATE_KEY_PATH: "",
      },
    })).toBe(2);
    expect(await invoke(["mcp"])).toBe(0);
    expect(await invoke(["feedback"])).toBe(2);
  }, 20000);

  it("exits 1 for an unknown command", async () => {
    expect(await invoke(["not-a-command"])).toBe(1);
  });
});
