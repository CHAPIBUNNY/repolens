import { describe, it, expect, afterEach } from "vitest";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCliArgs } from "../src/cli-args.js";
import { analyzeCrossRepo } from "../src/cross-repo/analyze.js";
import { matchLocalRef, readRepoManifests } from "../src/cross-repo/manifests.js";
import { resolveExistingRepoDir, resolveRepoList } from "../src/cross-repo/paths.js";
import { renderCrossRepoMarkdown } from "../src/cross-repo/render.js";
import { callTool } from "../src/mcp/tools.js";
import { validateConfig } from "../src/core/config-schema.js";

const cliPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.js");
const temps = [];

afterEach(async () => {
  while (temps.length) {
    const dir = temps.pop();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function tempDir(prefix) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

async function writeRepo(root, { name, deps = {}, files = {}, extraPkg = {} } = {}) {
  await fs.mkdir(path.join(root, "src"), { recursive: true });
  await fs.writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ name, version: "1.0.0", dependencies: deps, ...extraPkg }, null, 2),
  );
  const entries = Object.keys(files).length
    ? files
    : { "src/index.js": `export const name = ${JSON.stringify(name)};\n` };
  for (const [rel, content] of Object.entries(entries)) {
    const abs = path.join(root, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content);
  }
}

function runCli(args, cwd) {
  return new Promise((resolve) => {
    execFile(
      "node",
      [cliPath, ...args],
      { cwd, env: { ...process.env, NODE_ENV: "test", REPOLENS_AI_ENABLED: "false" } },
      (error, stdout, stderr) => {
        resolve({
          exitCode: error ? error.code : 0,
          stdout: stdout || "",
          stderr: stderr || "",
        });
      },
    );
  });
}

function baseConfig(extra = {}) {
  return {
    configVersion: 1,
    project: { name: "Fixture" },
    publishers: ["markdown"],
    scan: { include: ["src/**/*.js"], ignore: ["**/node_modules/**"] },
    outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
    ...extra,
  };
}

describe("cross-repo paths", () => {
  it("accepts an existing directory and rejects unsafe input", async () => {
    const root = await tempDir("repolens-cross-path-");
    await fs.mkdir(path.join(root, "api"));
    const resolved = await resolveExistingRepoDir("api", { baseDir: root });
    expect(resolved).toBe(await fs.realpath(path.join(root, "api")));
    await expect(resolveExistingRepoDir("missing", { baseDir: root })).rejects.toThrow(/not an existing directory/);
    await expect(resolveExistingRepoDir("a\0b", { baseDir: root })).rejects.toThrow(/null byte/);
    await expect(resolveExistingRepoDir("api;rm", { baseDir: root })).rejects.toThrow(/unsupported characters/);
    await expect(resolveExistingRepoDir("$(pwd)", { baseDir: root })).rejects.toThrow(/unsupported characters/);
  });

  it("keeps MCP paths inside the workspace, including symlink escapes", async () => {
    const root = await tempDir("repolens-cross-contain-");
    const outside = await tempDir("repolens-cross-outside-");
    await fs.mkdir(path.join(root, "api"));
    await fs.mkdir(path.join(root, "web"));
    await fs.symlink(outside, path.join(root, "escape"));
    await expect(resolveRepoList(["api", "../outside"], { baseDir: root, containRoot: root }))
      .rejects.toThrow(/escapes/);
    await expect(resolveRepoList(["api", "escape"], { baseDir: root, containRoot: root }))
      .rejects.toThrow(/escapes/);
    const ok = await resolveRepoList(["api", "web"], { baseDir: root, containRoot: root });
    expect(ok).toHaveLength(2);
  });

  it("rejects a single path and a duplicate path", async () => {
    const root = await tempDir("repolens-cross-dup-");
    await fs.mkdir(path.join(root, "api"));
    await expect(resolveRepoList(["api"], { baseDir: root })).rejects.toThrow(/at least two/);
    await expect(resolveRepoList(["api", "./api"], { baseDir: root })).rejects.toThrow(/duplicate/);
  });
});

describe("cross-repo analysis", () => {
  it("reports shared names, local refs, overlapping deps, and cited metrics", async () => {
    const root = await tempDir("repolens-cross-scan-");
    const api = path.join(root, "api");
    const web = path.join(root, "web");
    const shared = path.join(root, "shared");
    await writeRepo(api, {
      name: "shared-kernel",
      deps: { express: "4.18.0", "web-app": "file:../web" },
      files: {
        "src/a.js": "import { b } from './b.js';\nexport const a = b;\n",
        "src/b.js": "import { a } from './a.js';\nexport const b = a;\n",
      },
    });
    await writeRepo(web, {
      name: "web-app",
      deps: { express: "4.18.0", react: "18.0.0" },
      files: { "src/index.js": "export const web = 1;\n" },
    });
    await writeRepo(shared, {
      name: "shared-kernel",
      deps: { lodash: "4.17.21" },
    });

    const report = await analyzeCrossRepo([api, web, shared], { cwd: root, baseDir: root });
    expect(report.schema).toBe("repolens.cross-repo.v1");
    expect(report.schemaVersion).toBe(1);
    expect(report.repositories).toHaveLength(3);
    expect(report.sharedPackages.some((row) => row.name === "shared-kernel")).toBe(true);
    expect(report.sharedPackages.find((row) => row.name === "shared-kernel").citations.length).toBeGreaterThan(1);
    expect(report.localReferences.some((row) => row.from === "api" && row.to === "web" && row.reason === "local-path")).toBe(true);
    expect(report.overlappingDependencies.some((row) => row.name === "express")).toBe(true);
    expect(report.metrics.repositoryCount).toBe(3);
    expect(report.metrics.files).toBeGreaterThan(0);
    expect(report.metrics.cycles).toBeGreaterThan(0);
    const apiRepo = report.repositories.find((repo) => repo.path === "api");
    expect(apiRepo.cycles.length).toBeGreaterThan(0);
    expect(apiRepo.cycles.flat().some((file) => file.endsWith(".js"))).toBe(true);
    expect(apiRepo.citations.some((cite) => cite.kind === "cycle" || cite.file === "package.json")).toBe(true);

    const markdown = renderCrossRepoMarkdown(report);
    expect(markdown).toContain("Cross-repository architecture");
    expect(markdown).toContain("shared-kernel");
    expect(markdown).toContain("express");
    expect(markdown).not.toMatch(/\u2014/);
  });

  it("does not read a package.json symlink that leaves the repository", async () => {
    const root = await tempDir("repolens-cross-symlink-");
    const outside = await tempDir("repolens-cross-secret-pkg-");
    await fs.writeFile(path.join(outside, "package.json"), JSON.stringify({ name: "leaked-secret-pkg", dependencies: { hidden: "1.0.0" } }));
    await writeRepo(path.join(root, "api"), { name: "api" });
    await fs.rm(path.join(root, "api", "package.json"));
    await fs.symlink(path.join(outside, "package.json"), path.join(root, "api", "package.json"));
    await writeRepo(path.join(root, "web"), { name: "web" });
    const report = await analyzeCrossRepo(["api", "web"], { cwd: root, baseDir: root });
    const json = JSON.stringify(report);
    expect(json).not.toContain("leaked-secret-pkg");
    expect(json).not.toContain("hidden");
  });

  it("resolves a workspace package file: path from that package directory", async () => {
    const root = await tempDir("repolens-cross-ws-");
    const mono = path.join(root, "mono");
    const shared = path.join(root, "shared");
    await fs.mkdir(path.join(mono, "packages", "api", "src"), { recursive: true });
    await fs.writeFile(path.join(mono, "package.json"), JSON.stringify({ name: "mono", private: true, workspaces: ["packages/*"] }));
    await fs.writeFile(path.join(mono, "packages", "api", "package.json"), JSON.stringify({
      name: "api",
      dependencies: { shared: "file:../../../shared" },
    }));
    await fs.writeFile(path.join(mono, "packages", "api", "src", "index.js"), "export const n = 1;\n");
    await writeRepo(shared, { name: "shared" });
    const report = await analyzeCrossRepo([mono, shared], { cwd: root, baseDir: root });
    expect(report.localReferences.some((row) => row.from === "mono" && row.to === "shared" && row.reason === "local-path")).toBe(true);
    expect(matchLocalRef(mono, "../../../shared", [{ root: mono }, { root: shared }], "packages/api/package.json")?.root).toBe(shared);
  });

  it("reads Go replace blocks and Cargo dependency subtables", async () => {
    const root = await tempDir("repolens-cross-lang-");
    const goRepo = path.join(root, "svc");
    const rustRepo = path.join(root, "crate");
    const shared = path.join(root, "shared");
    await fs.mkdir(goRepo, { recursive: true });
    await fs.writeFile(path.join(goRepo, "go.mod"), "module example.com/svc\n\nreplace (\n\texample.com/shared => ../shared\n)\n");
    await fs.mkdir(path.join(goRepo, "src"), { recursive: true });
    await fs.writeFile(path.join(goRepo, "main.go"), "package main\nfunc main() {}\n");
    await fs.mkdir(rustRepo, { recursive: true });
    await fs.writeFile(path.join(rustRepo, "Cargo.toml"), "[package]\nname = \"crate\"\n\n[dependencies.shared]\npath = \"../shared\"\nversion = \"1.0.0\"\n");
    await fs.mkdir(path.join(rustRepo, "src"), { recursive: true });
    await fs.writeFile(path.join(rustRepo, "src", "lib.rs"), "pub fn n() {}\n");
    await writeRepo(shared, { name: "shared" });

    const goManifests = await readRepoManifests(goRepo);
    expect(goManifests.pathRefs.some((ref) => ref.specifier === "../shared")).toBe(true);
    const rustManifests = await readRepoManifests(rustRepo);
    expect(rustManifests.deps.some((dep) => dep.name === "shared" && dep.specifier === "../shared")).toBe(true);
    expect(rustManifests.deps.some((dep) => dep.name === "path" || dep.name === "version")).toBe(false);

    const report = await analyzeCrossRepo([goRepo, rustRepo, shared], { cwd: root, baseDir: root });
    expect(report.localReferences.some((row) => row.from === "svc" && row.to === "shared")).toBe(true);
    expect(report.localReferences.some((row) => row.from === "crate" && row.to === "shared")).toBe(true);
    const rust = report.repositories.find((repo) => repo.path === "crate");
    expect(rust.cycleCount).toBe(0);
    expect(rust.coverage).not.toBe("unsupported");
    const markdown = renderCrossRepoMarkdown(report);
    expect(markdown).toMatch(/### crate \(`crate`\)[\s\S]*?- Cycles: 0\n/);
  });

  it("redacts secrets that appear in a package name or specifier", async () => {
    const root = await tempDir("repolens-cross-secret-");
    const token = "ghp_abcdefghijklmnopqrstuvwxyz1234567890AB";
    await writeRepo(path.join(root, "one"), { name: "one", deps: { leftpad: token } });
    await writeRepo(path.join(root, "two"), { name: "two" });
    const report = await analyzeCrossRepo(["one", "two"], { cwd: root, baseDir: root });
    const json = JSON.stringify(report);
    expect(json).not.toContain(token);
    expect(json).toMatch(/\*\*\*/);
  });
});

describe("cross-repo config", () => {
  it("accepts an optional cross_repo list and rejects injection", () => {
    expect(() => validateConfig(baseConfig({
      cross_repo: { repositories: ["../api", "../web"] },
    }))).not.toThrow();
    expect(() => validateConfig(baseConfig({
      cross_repo: { repositories: ["../api;id"] },
    }))).toThrow(/unsupported characters/);
    expect(() => validateConfig(baseConfig({
      cross_repo: "nope",
    }))).toThrow(/cross_repo must be an object/);
  });
});

describe("cross-repo CLI", () => {
  it("parses paths and keeps other commands strict", () => {
    const parsed = parseCliArgs(["cross-repo", "--json", "../api", "../web"]);
    expect(parsed.command).toBe("cross-repo");
    expect(parsed.paths).toEqual(["../api", "../web"]);
    expect(parsed.flags["--json"]).toBe(true);
    expect(parseCliArgs(["publish", "extra"]).errors[0]).toMatch(/Unexpected argument/);
  });

  it("prints markdown and JSON for two fixture repositories", async () => {
    const root = await tempDir("repolens-cross-cli-");
    await writeRepo(path.join(root, "api"), { name: "api", deps: { express: "4.18.0" } });
    await writeRepo(path.join(root, "web"), { name: "web", deps: { express: "4.18.0" } });

    const markdown = await runCli(["cross-repo", "api", "web"], root);
    expect(markdown.exitCode).toBe(0);
    expect(markdown.stdout).toContain("Cross-repository architecture");
    expect(markdown.stdout).toContain("express");

    const json = await runCli(["cross-repo", "--json", "api", "web"], root);
    expect(json.exitCode).toBe(0);
    const report = JSON.parse(json.stdout);
    expect(report.schema).toBe("repolens.cross-repo.v1");
    expect(report.overlappingDependencies.some((row) => row.name === "express")).toBe(true);
  });

  it("reads cross_repo.repositories from config and writes --out", async () => {
    const root = await tempDir("repolens-cross-cfg-");
    await writeRepo(path.join(root, "api"), { name: "api" });
    await writeRepo(path.join(root, "web"), { name: "web" });
    await fs.writeFile(
      path.join(root, ".repolens.yml"),
      [
        "configVersion: 1",
        "project:",
        "  name: umbrella",
        "publishers:",
        "  - markdown",
        "scan:",
        "  include:",
        "    - \"src/**/*.js\"",
        "  ignore:",
        "    - \"**/node_modules/**\"",
        "outputs:",
        "  pages:",
        "    - key: system_overview",
        "      title: System Overview",
        "cross_repo:",
        "  repositories:",
        "    - api",
        "    - web",
        "",
      ].join("\n"),
    );
    const out = path.join(root, "report.json");
    const result = await runCli(["cross-repo", "--json", "--out", out], root);
    expect(result.exitCode).toBe(0);
    const report = JSON.parse(await fs.readFile(out, "utf8"));
    expect(report.repositories.map((repo) => repo.path).sort()).toEqual(["api", "web"]);
  });

  it("exits 2 for one path, a missing path, and an injection path", async () => {
    const root = await tempDir("repolens-cross-bad-");
    await writeRepo(path.join(root, "api"), { name: "api" });
    const one = await runCli(["cross-repo", "api"], root);
    expect(one.exitCode).toBe(2);
    const missing = await runCli(["cross-repo", "api", "nope"], root);
    expect(missing.exitCode).toBe(2);
    const injected = await runCli(["cross-repo", "api", "web;id"], root);
    expect(injected.exitCode).toBe(2);
  });
});

describe("cross-repo MCP", () => {
  it("returns JSON and rejects a path outside the workspace", async () => {
    const root = await tempDir("repolens-cross-mcp-");
    await writeRepo(path.join(root, "api"), { name: "api", deps: { express: "4.18.0" } });
    await writeRepo(path.join(root, "web"), { name: "web", deps: { express: "4.18.0" } });
    const previous = process.env.REPOLENS_WORKSPACE;
    process.env.REPOLENS_WORKSPACE = root;
    try {
      const ok = await callTool("analyze_cross_repo", { paths: ["api", "web"] });
      expect(ok.isError).toBeUndefined();
      const report = JSON.parse(ok.content[0].text);
      expect(report.schema).toBe("repolens.cross-repo.v1");
      expect(report.overlappingDependencies.some((row) => row.name === "express")).toBe(true);

      const escaped = await callTool("analyze_cross_repo", { paths: ["api", "../outside"] });
      expect(escaped.isError).toBe(true);
      expect(escaped.content[0].text).toMatch(/escapes/);
    } finally {
      if (previous === undefined) delete process.env.REPOLENS_WORKSPACE;
      else process.env.REPOLENS_WORKSPACE = previous;
    }
  });

  it("rejects oversized JSON instead of returning truncated text", async () => {
    const root = await tempDir("repolens-cross-huge-");
    const deps = {};
    for (let i = 0; i < 2500; i += 1) deps[`pkg-${i}-${"n".repeat(20)}`] = "1.0.0";
    await writeRepo(path.join(root, "api"), { name: "api", deps });
    await writeRepo(path.join(root, "web"), { name: "web", deps });
    const previous = process.env.REPOLENS_WORKSPACE;
    process.env.REPOLENS_WORKSPACE = root;
    try {
      const result = await callTool("analyze_cross_repo", { paths: ["api", "web"], format: "json" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/MCP limit/);
      expect(result.content[0].text).not.toMatch(/\[truncated/);
    } finally {
      if (previous === undefined) delete process.env.REPOLENS_WORKSPACE;
      else process.env.REPOLENS_WORKSPACE = previous;
    }
  });
});
