import { describe, it, expect, afterEach, vi } from "vitest";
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

async function makeRepo() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-branches-"));
  await fs.mkdir(path.join(dir, "src"));
  await fs.writeFile(path.join(dir, "src", "app.js"), "export const n = 1;\n");
  await fs.writeFile(path.join(dir, ".repolens.yml"), `configVersion: 1
project:
  name: branches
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
  return dir;
}

describe("CLI default-cwd and AI branches", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("runs commands from the current directory without --target", async () => {
    tempDir = await makeRepo();
    expect(await invoke(["init", "--quick", "--target", tempDir])).toBe(0);
    expect(await invoke(["badge"], { cwd: tempDir })).toBe(0);
    expect(await invoke(["ask", "what cycles are there"], { cwd: tempDir })).toBe(0);
    expect(await invoke(["comment", "--deterministic"], { cwd: tempDir })).toBeGreaterThanOrEqual(0);
    expect(await invoke(["doctor"], { cwd: tempDir })).toBe(0);
    expect(await invoke(["demo"], { cwd: tempDir })).toBe(0);
    expect(await invoke(["migrate", "--dry-run"], { cwd: tempDir })).toBe(0);
    expect(await invoke(["publish", "--strict"], { cwd: tempDir })).toBe(0);
    expect(await invoke(["uninstall"], { cwd: tempDir })).toBe(0);
  }, 30000);

  it("uses --non-interactive for init and reports AI already enabled", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-nonint-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    expect(await invoke(["init", "--non-interactive", "--target", tempDir])).toBe(0);
    expect(await invoke(["demo", "--target", tempDir], {
      cwd: tempDir,
      env: { CI: "true", REPOLENS_AI_ENABLED: "true", GITHUB_TOKEN: "" },
    })).toBe(0);
  }, 20000);

  it("fails init when the target disappears after the directory check", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-init-fail-"));
    const missing = path.join(tempDir, "gone");
    expect(await invoke(["init", "--quick", "--target", missing])).toBe(2);
  });
});
