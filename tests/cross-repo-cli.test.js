import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runCrossRepoCli } from "../src/cross-repo/run.js";

async function writeRepo(dir, name) {
  await fs.mkdir(path.join(dir, "src"), { recursive: true });
  await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ name, version: "1.0.0" }));
  await fs.writeFile(path.join(dir, "src", "index.js"), `export const name = ${JSON.stringify(name)};\n`);
}

describe("runCrossRepoCli", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("prints markdown for two repositories", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cross-cli-"));
    const api = path.join(tempDir, "api");
    const web = path.join(tempDir, "web");
    await writeRepo(api, "api");
    await writeRepo(web, "web");
    let stdout = "";
    const code = await runCrossRepoCli({
      paths: [api, web],
      cwd: tempDir,
      stdout: (chunk) => { stdout += chunk; },
      stderr: () => {},
    });
    expect(code).toBe(0);
    expect(stdout).toContain("api");
    expect(stdout).toContain("web");
  });

  it("writes JSON to --out", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cross-cli-json-"));
    const api = path.join(tempDir, "api");
    const web = path.join(tempDir, "web");
    await writeRepo(api, "api");
    await writeRepo(web, "web");
    const out = path.join(tempDir, "reports", "cross.json");
    const code = await runCrossRepoCli({
      paths: [api, web],
      json: true,
      out,
      cwd: tempDir,
      stdout: () => {},
      stderr: () => {},
    });
    expect(code).toBe(0);
    const report = JSON.parse(await fs.readFile(out, "utf8"));
    expect(report.schema).toBe("repolens.cross-repo.v1");
  });

  it("reads repositories from config when no paths are given", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cross-cli-cfg-"));
    await writeRepo(path.join(tempDir, "api"), "api");
    await writeRepo(path.join(tempDir, "web"), "web");
    await fs.writeFile(
      path.join(tempDir, ".repolens.yml"),
      `configVersion: 1
project:
  name: "cross"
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
      title: System Overview
cross_repo:
  repositories:
    - api
    - web
`
    );
    let stdout = "";
    const code = await runCrossRepoCli({
      cwd: tempDir,
      stdout: (chunk) => { stdout += chunk; },
      stderr: () => {},
    });
    expect(code).toBe(0);
    expect(stdout.length).toBeGreaterThan(10);
  });

  it("returns 2 when config or paths are missing", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cross-cli-missing-"));
    const errors = [];
    expect(await runCrossRepoCli({
      cwd: tempDir,
      stdout: () => {},
      stderr: (message) => errors.push(String(message)),
    })).toBe(2);

    await fs.writeFile(
      path.join(tempDir, ".repolens.yml"),
      `configVersion: 1
project:
  name: "cross"
publishers:
  - markdown
`
    );
    expect(await runCrossRepoCli({
      cwd: tempDir,
      stdout: () => {},
      stderr: (message) => errors.push(String(message)),
    })).toBe(2);

    expect(await runCrossRepoCli({
      paths: ["only-one"],
      cwd: tempDir,
      stdout: () => {},
      stderr: (message) => errors.push(String(message)),
    })).toBe(2);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("returns 2 for an unsafe --out path", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cross-cli-out-"));
    const api = path.join(tempDir, "api");
    const web = path.join(tempDir, "web");
    await writeRepo(api, "api");
    await writeRepo(web, "web");
    const errors = [];
    const code = await runCrossRepoCli({
      paths: [api, web],
      out: "reports/",
      cwd: tempDir,
      stdout: () => {},
      stderr: (message) => errors.push(String(message)),
    });
    expect(code).toBe(2);
    expect(errors.join("\n")).toContain("--out must be a file path");
  });
});
