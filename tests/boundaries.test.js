import { describe, it, expect, afterEach } from "vitest";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCliArgs } from "../src/cli-args.js";
import { globToRegExp, layerForPath, normalizeRepoPath, pathMatches, pathMatchesAny } from "../src/boundaries/match.js";
import { boundariesConfigured, validateBoundaries, validateRepositoryBoundaries } from "../src/boundaries/validate.js";
import { renderBoundariesCommentSection, renderBoundariesJson, renderBoundariesMarkdown, renderBoundariesSection } from "../src/boundaries/render.js";
import { runBoundariesCli } from "../src/boundaries/run.js";
import { callTool } from "../src/mcp/tools.js";
import { validateConfig } from "../src/core/config-schema.js";
import { generateDocumentSet } from "../src/docs/generate-doc-set.js";
import { scanRepo } from "../src/core/scan.js";
import { renderArchitectureComment } from "../src/delivery/architecture-comment.js";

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
    scan: { include: ["**/*.{js,py,go}"], ignore: ["**/node_modules/**"] },
    outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
    module_roots: ["src"],
    documentation: { output_dir: ".repolens", include_artifacts: false },
    ai: { enabled: false, mode: "off" },
    ...extra,
  };
}

async function writeJsFixture(root, { violate = true } = {}) {
  await fs.mkdir(path.join(root, "src/ui"), { recursive: true });
  await fs.mkdir(path.join(root, "src/core"), { recursive: true });
  await fs.mkdir(path.join(root, "src/data"), { recursive: true });
  await fs.mkdir(path.join(root, "src/crypto"), { recursive: true });
  await fs.mkdir(path.join(root, "src/auth"), { recursive: true });
  await fs.writeFile(path.join(root, "src/core/util.js"), "export const n = 1;\n");
  await fs.writeFile(path.join(root, "src/data/db.js"), "export const db = 1;\n");
  await fs.writeFile(path.join(root, "src/crypto/secret.js"), "export const key = 1;\n");
  await fs.writeFile(
    path.join(root, "src/ui/app.js"),
    violate
      ? "import { db } from '../data/db.js';\nimport { n } from '../core/util.js';\nexport const app = db + n;\n"
      : "import { n } from '../core/util.js';\nexport const app = n;\n",
  );
  await fs.writeFile(
    path.join(root, "src/auth/login.js"),
    "import { key } from '../crypto/secret.js';\nexport const login = key;\n",
  );
  await fs.writeFile(
    path.join(root, "src/ui/leak.js"),
    violate
      ? "import { key } from '../crypto/secret.js';\nexport const leak = key;\n"
      : "export const leak = 0;\n",
  );
}

function layerConfig() {
  return {
    layers: [
      { name: "ui", paths: ["src/ui/**"], may_import: ["core", "ui"], may_not_import: ["data"] },
      { name: "core", paths: ["src/core/**"], may_not_import: ["ui"] },
      { name: "data", paths: ["src/data/**"] },
    ],
    sensitive: [
      { name: "crypto", paths: ["src/crypto/**"], allowed_importers: ["src/auth/**"] },
    ],
  };
}

describe("boundary path matching", () => {
  it("matches globs, prefixes, and picks the longest layer", () => {
    expect(pathMatches("src/ui/app.js", "src/ui/**")).toBe(true);
    expect(pathMatches("src/ui/app.js", "src/ui")).toBe(true);
    expect(pathMatches("src/core/util.js", "src/ui/**")).toBe(false);
    expect(pathMatches("src/a.js", "src/*.js")).toBe(true);
    expect(pathMatches("src/nested/a.js", "src/*.js")).toBe(false);
    expect(globToRegExp("src/**/*.js").test("src/ui/app.js")).toBe(true);
    const layer = layerForPath("src/ui/app.js", [
      { name: "src", paths: ["src/**"] },
      { name: "ui", paths: ["src/ui/**"] },
    ]);
    expect(layer.name).toBe("ui");
    expect(pathMatches("", "src/**")).toBe(false);
    expect(pathMatches("src/ui", "src/ui/**")).toBe(true);
    expect(pathMatches("src/ui/app.js", "src/u?/app.js")).toBe(true);
    expect(pathMatchesAny("src/ui/app.js", ["src/core/**", "src/ui/**"])).toBe(true);
    expect(pathMatchesAny("src/ui/app.js", [])).toBe(false);
    expect(layerForPath("other.js", [{ name: "ui", paths: ["src/ui/**"] }])).toBe(null);
  });

  it("strips trailing slashes in linear time", () => {
    expect(normalizeRepoPath("./src/ui///")).toBe("src/ui");
    expect(normalizeRepoPath("src\\ui\\")).toBe("src/ui");
    const started = Date.now();
    expect(normalizeRepoPath(`${"/".repeat(100000)}x`)).toBe(`${"/".repeat(100000)}x`);
    expect(normalizeRepoPath(`src/${"/".repeat(100000)}`)).toBe("src");
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("validateBoundaries", () => {
  it("is quiet when boundaries are not configured", () => {
    expect(boundariesConfigured({})).toBe(false);
    expect(boundariesConfigured({ boundaries: {} })).toBe(false);
    const report = validateBoundaries({ nodes: [], edges: [] }, {});
    expect(report.configured).toBe(false);
    expect(report.violations).toEqual([]);
    expect(renderBoundariesMarkdown(report)).toBe("No security boundaries configured.\n");
    expect(renderBoundariesSection(report)).toBe("");
    expect(renderBoundariesCommentSection(report)).toEqual([]);
    expect(renderBoundariesCommentSection({ configured: true, violationCount: 0, violations: [] }).join("\n")).toContain("No boundary violations");
    const many = {
      configured: true,
      violationCount: 21,
      violations: Array.from({ length: 21 }, (_, i) => ({
        source: `src/a${i}.js`,
        target: "src/b.js",
        rule: "sensitive:crypto",
      })),
    };
    expect(renderBoundariesCommentSection(many).join("\n")).toContain("1 more");
    expect(renderBoundariesMarkdown({
      configured: true,
      checkedEdges: 1,
      violationCount: 0,
      violations: [],
      coverage: { status: "partial" },
    })).toContain("does not cover every language");
  });

  it("reports layer and sensitive violations with file citations", async () => {
    const root = await tempDir("repolens-bound-js-");
    await writeJsFixture(root, { violate: true });
    const cfg = baseConfig({ boundaries: layerConfig() });
    cfg.__repoRoot = root;
    const { report } = await validateRepositoryBoundaries(root, cfg);
    expect(report.configured).toBe(true);
    expect(report.schema).toBe("repolens.boundaries.v1");
    const rules = report.violations.map((item) => item.rule);
    expect(rules).toContain("layer:ui:may_import");
    expect(rules).toContain("layer:ui:may_not_import:data");
    expect(rules).toContain("sensitive:crypto");
    const leak = report.violations.find((item) => item.rule === "sensitive:crypto");
    expect(leak.source).toMatch(/src\/ui\/leak\.js/);
    expect(leak.target).toMatch(/src\/crypto\/secret\.js/);
    const md = renderBoundariesMarkdown(report);
    expect(md).toContain("src/ui/app.js");
    expect(md).toContain("layer:ui:may_not_import:data");
    const json = JSON.parse(renderBoundariesJson(report));
    expect(json.schema).toBe("repolens.boundaries.v1");
    expect(json.violationCount).toBeGreaterThan(0);
  });

  it("accepts allowed imports", async () => {
    const root = await tempDir("repolens-bound-ok-");
    await writeJsFixture(root, { violate: false });
    const cfg = baseConfig({ boundaries: layerConfig() });
    cfg.__repoRoot = root;
    const { report } = await validateRepositoryBoundaries(root, cfg);
    expect(report.violationCount).toBe(0);
    expect(renderBoundariesMarkdown(report)).toContain("No boundary violations.");
    expect(renderBoundariesSection(report)).toContain("No boundary violations.");
  });

  it("checks Python and Go graphs", async () => {
    const py = await tempDir("repolens-bound-py-");
    await fs.mkdir(path.join(py, "pkg/web"), { recursive: true });
    await fs.mkdir(path.join(py, "pkg/crypto"), { recursive: true });
    await fs.writeFile(path.join(py, "pkg/__init__.py"), "");
    await fs.writeFile(path.join(py, "pkg/crypto/__init__.py"), "KEY = 1\n");
    await fs.writeFile(path.join(py, "pkg/web/app.py"), "from pkg.crypto import KEY\n");
    const pyCfg = baseConfig({
      scan: { include: ["**/*.py"], ignore: [] },
      module_roots: ["pkg"],
      boundaries: {
        sensitive: [{ name: "crypto", paths: ["pkg/crypto/**"], allowed_importers: ["pkg/auth/**"] }],
      },
    });
    pyCfg.__repoRoot = py;
    const pyReport = (await validateRepositoryBoundaries(py, pyCfg)).report;
    expect(pyReport.violations.some((item) => item.rule === "sensitive:crypto")).toBe(true);

    const go = await tempDir("repolens-bound-go-");
    await fs.writeFile(path.join(go, "go.mod"), "module example.com/bound\n\ngo 1.22\n");
    await fs.mkdir(path.join(go, "ui"), { recursive: true });
    await fs.mkdir(path.join(go, "internal/secret"), { recursive: true });
    await fs.writeFile(path.join(go, "internal/secret/secret.go"), "package secret\nconst Key = 1\n");
    await fs.writeFile(path.join(go, "ui/ui.go"), "package ui\nimport \"example.com/bound/internal/secret\"\nvar N = secret.Key\n");
    const goCfg = baseConfig({
      scan: { include: ["**/*.go"], ignore: [] },
      module_roots: ["."],
      boundaries: {
        sensitive: [{ name: "secret", paths: ["internal/secret/**"], allowed_importers: ["auth/**"] }],
      },
    });
    goCfg.__repoRoot = go;
    const goReport = (await validateRepositoryBoundaries(go, goCfg)).report;
    expect(goReport.configured).toBe(true);
    expect(goReport.violations.some((item) => item.rule === "sensitive:secret")).toBe(true);
    expect(goReport.violations[0].source).toBeTruthy();
    expect(goReport.violations[0].target).toBeTruthy();
  });

  it("includes type-only and deferred edges", () => {
    const graph = {
      nodes: [
        { key: "src/ui/app", file: "src/ui/app.ts" },
        { key: "src/data/db", file: "src/data/db.ts" },
        { key: "src/crypto/secret", file: "src/crypto/secret.py" },
        { key: "src/web/view", file: "src/web/view.py" },
      ],
      edges: [],
      typeOnlyEdges: [{ from: "src/ui/app", to: "src/data/db" }],
      deferredEdges: [{ from: "src/web/view", to: "src/crypto/secret" }],
    };
    const report = validateBoundaries(graph, {
      boundaries: {
        layers: [
          { name: "ui", paths: ["src/ui/**"], may_not_import: ["data"] },
          { name: "data", paths: ["src/data/**"] },
        ],
        sensitive: [{ name: "crypto", paths: ["src/crypto/**"], allowed_importers: ["src/auth/**"] }],
      },
    });
    expect(report.violations.some((item) => item.edgeKind === "type-only")).toBe(true);
    expect(report.violations.some((item) => item.edgeKind === "deferred")).toBe(true);
  });

  it("throws when the scan matches 0 files", async () => {
    const root = await tempDir("repolens-bound-empty-");
    const cfg = baseConfig({ scan: { include: ["missing/**/*.js"], ignore: [] } });
    cfg.__repoRoot = root;
    await expect(validateRepositoryBoundaries(root, cfg)).rejects.toMatchObject({ code: "BOUNDARIES_EMPTY" });
  });
});

describe("boundaries config", () => {
  it("accepts a valid block and rejects injection", () => {
    expect(() => validateConfig(baseConfig({ boundaries: layerConfig() }))).not.toThrow();
    expect(() => validateConfig(baseConfig({ boundaries: "nope" }))).toThrow(/boundaries must be an object/);
    expect(() => validateConfig(baseConfig({
      boundaries: { layers: [{ name: "ui", paths: ["src/ui;id"] }] },
    }))).toThrow(/unsupported characters/);
    expect(() => validateConfig(baseConfig({
      boundaries: { layers: [{ name: "ui", paths: ["../secret"] }] },
    }))).toThrow(/\.\./);
    expect(() => validateConfig(baseConfig({
      boundaries: { sensitive: [{ name: "crypto", paths: ["src/crypto/**"], allowed_importers: [] }] },
    }))).toThrow(/allowed_importers/);
    expect(() => validateConfig(baseConfig({
      boundaries: { layers: [{ name: "ui", paths: ["/abs"] }] },
    }))).toThrow(/repository-relative/);
    expect(() => validateConfig(baseConfig({
      boundaries: { layers: "nope" },
    }))).toThrow(/layers must be an array/);
  });
});

describe("boundaries CLI and MCP", () => {
  it("parses flags and stays quiet with no config", async () => {
    const parsed = parseCliArgs(["boundaries", "--json", "--fail", "--target", "/tmp"]);
    expect(parsed.command).toBe("boundaries");
    expect(parsed.flags["--json"]).toBe(true);
    expect(parsed.flags["--fail"]).toBe(true);
    expect(parsed.errors).toEqual([]);

    const root = await tempDir("repolens-bound-cli-");
    await writeJsFixture(root, { violate: true });
    const quiet = await runCli(["boundaries", "--target", root], root);
    expect(quiet.exitCode).toBe(0);
    expect(quiet.stdout).toContain("No security boundaries configured.");
    expect(quiet.stdout).not.toMatch(/violation/i);
  });

  it("prints JSON, writes --out, and exits 2 with --fail", async () => {
    const root = await tempDir("repolens-bound-fail-");
    await writeJsFixture(root, { violate: true });
    const cfg = baseConfig({ boundaries: layerConfig() });
    await fs.writeFile(path.join(root, ".repolens.yml"), [
      "configVersion: 1",
      "project:",
      "  name: Fixture",
      "publishers: [markdown]",
      "scan:",
      "  include: ['**/*.js']",
      "  ignore: []",
      "module_roots: [src]",
      "outputs:",
      "  pages:",
      "    - key: system_overview",
      "      title: System Overview",
      "boundaries:",
      "  layers:",
      "    - name: ui",
      "      paths: ['src/ui/**']",
      "      may_import: [core, ui]",
      "      may_not_import: [data]",
      "    - name: core",
      "      paths: ['src/core/**']",
      "    - name: data",
      "      paths: ['src/data/**']",
      "  sensitive:",
      "    - name: crypto",
      "      paths: ['src/crypto/**']",
      "      allowed_importers: ['src/auth/**']",
      "",
    ].join("\n"));

    const json = await runCli(["boundaries", "--json", "--target", root], root);
    expect(json.exitCode).toBe(0);
    const body = JSON.parse(json.stdout);
    expect(body.schema).toBe("repolens.boundaries.v1");
    expect(body.violationCount).toBeGreaterThan(0);

    const failed = await runCli(["boundaries", "--fail", "--target", root], root);
    expect(failed.exitCode).toBe(2);

    const outFile = path.join(root, "out", "boundaries.json");
    const written = await runCli(["boundaries", "--json", "--out", outFile, "--target", root], root);
    expect(written.exitCode).toBe(0);
    const saved = JSON.parse(await fs.readFile(outFile, "utf8"));
    expect(saved.schema).toBe("repolens.boundaries.v1");

    const help = await runCli(["boundaries", "--help"], root);
    expect(help.stdout).toContain("repolens.boundaries.v1");
    expect(help.stdout).toContain("--fail");

    const badOut = await runCli(["boundaries", "--out", "bad;out.json", "--target", root], root);
    expect(badOut.exitCode).toBe(2);

    const empty = await tempDir("repolens-bound-empty-cli-");
    await fs.writeFile(path.join(empty, ".repolens.yml"), [
      "configVersion: 1",
      "project:",
      "  name: Empty",
      "publishers: [markdown]",
      "scan:",
      "  include: ['missing/**/*.js']",
      "  ignore: []",
      "outputs:",
      "  pages:",
      "    - key: system_overview",
      "      title: System Overview",
      "",
    ].join("\n"));
    const emptyRun = await runCli(["boundaries", "--target", empty], empty);
    expect(emptyRun.exitCode).toBe(2);

    const chunks = [];
    const code = await runBoundariesCli({
      target: root,
      json: true,
      stdout: (text) => chunks.push(text),
      stderr: () => {},
    });
    expect(code).toBe(0);
    expect(chunks.join("")).toContain("repolens.boundaries.v1");

    const mdChunks = [];
    const mdCode = await runBoundariesCli({
      target: root,
      stdout: (text) => mdChunks.push(text),
      stderr: () => {},
    });
    expect(mdCode).toBe(0);
    expect(mdChunks.join("")).toContain("Security boundaries");

    const failCode = await runBoundariesCli({
      target: root,
      fail: true,
      stdout: () => {},
      stderr: () => {},
    });
    expect(failCode).toBe(2);

    const errors = [];
    const unsafeOut = await runBoundariesCli({
      target: root,
      out: "nope/",
      stdout: () => {},
      stderr: (text) => errors.push(String(text)),
    });
    expect(unsafeOut).toBe(2);

    const missingCfg = await runBoundariesCli({
      target: root,
      configPath: path.join(root, "missing.yml"),
      stdout: () => {},
      stderr: () => {},
    });
    expect(missingCfg).toBe(2);

    const directOut = path.join(root, "direct-out.json");
    const directCode = await runBoundariesCli({
      target: root,
      json: true,
      out: directOut,
      stdout: () => {},
      stderr: () => {},
    });
    expect(directCode).toBe(0);
    expect(JSON.parse(await fs.readFile(directOut, "utf8")).schema).toBe("repolens.boundaries.v1");

    const emptyRunDir = await tempDir("repolens-bound-empty-run-");
    await fs.writeFile(path.join(emptyRunDir, ".repolens.yml"), [
      "configVersion: 1",
      "project:",
      "  name: Empty",
      "publishers: [markdown]",
      "scan:",
      "  include: ['missing/**/*.js']",
      "  ignore: []",
      "outputs:",
      "  pages:",
      "    - key: system_overview",
      "      title: System Overview",
      "",
    ].join("\n"));
    const emptyCode = await runBoundariesCli({
      target: emptyRunDir,
      stdout: () => {},
      stderr: () => {},
    });
    expect(emptyCode).toBe(2);
    void cfg;
  });

  it("keeps the MCP tool inside the workspace", async () => {
    const root = await tempDir("repolens-bound-mcp-");
    await writeJsFixture(root, { violate: true });
    await fs.writeFile(path.join(root, ".repolens.yml"), [
      "configVersion: 1",
      "project:",
      "  name: Fixture",
      "publishers: [markdown]",
      "scan:",
      "  include: ['**/*.js']",
      "  ignore: []",
      "module_roots: [src]",
      "outputs:",
      "  pages:",
      "    - key: system_overview",
      "      title: System Overview",
      "boundaries:",
      "  sensitive:",
      "    - name: crypto",
      "      paths: ['src/crypto/**']",
      "      allowed_importers: ['src/auth/**']",
      "",
    ].join("\n"));
    const previous = process.env.REPOLENS_WORKSPACE;
    process.env.REPOLENS_WORKSPACE = root;
    try {
      const ok = await callTool("validate_boundaries", { format: "json" });
      expect(ok.isError).toBeUndefined();
      const body = JSON.parse(ok.content[0].text);
      expect(body.schema).toBe("repolens.boundaries.v1");
      expect(body.violations.some((item) => item.rule === "sensitive:crypto")).toBe(true);
      const escaped = await callTool("validate_boundaries", { root: "../outside" });
      expect(escaped.isError).toBe(true);
      const md = await callTool("validate_boundaries", { format: "markdown" });
      expect(md.content[0].text).toContain("Security boundaries");
      const badFormat = await callTool("validate_boundaries", { format: "xml" });
      expect(badFormat.isError).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.REPOLENS_WORKSPACE;
      else process.env.REPOLENS_WORKSPACE = previous;
    }
  });
});

describe("boundaries in docs and comments", () => {
  it("appends a section to security hotspots only when configured", async () => {
    const root = await tempDir("repolens-bound-docs-");
    await writeJsFixture(root, { violate: true });
    const cfg = baseConfig({
      boundaries: layerConfig(),
      documentation: { output_dir: ".repolens", include_artifacts: false, sections: ["security_hotspots"] },
    });
    cfg.__repoRoot = root;
    const scan = await scanRepo(cfg);
    const docs = await generateDocumentSet(scan, cfg, null);
    const page = docs.documents.find((doc) => doc.key === "security_hotspots");
    expect(page.content).toContain("## Security boundaries");
    expect(page.content).toContain("sensitive:crypto");

    const quietCfg = baseConfig({
      documentation: { output_dir: ".repolens", include_artifacts: false, sections: ["security_hotspots"] },
    });
    quietCfg.__repoRoot = root;
    const quietScan = await scanRepo(quietCfg);
    const quietDocs = await generateDocumentSet(quietScan, quietCfg, null);
    const quietPage = quietDocs.documents.find((doc) => doc.key === "security_hotspots");
    expect(quietPage.content).not.toContain("## Security boundaries");
  });

  it("adds a comment section only when the report is configured", () => {
    const quiet = renderArchitectureComment({
      base: "aaa",
      head: "bbb",
      diffData: { added: [], removed: [], modified: [], impactedModules: [] },
      deps: { addedDeps: [], removedDeps: [], addedEdges: [], removedEdges: [], addedEdgeCount: 0, removedEdgeCount: 0 },
      baseScore: { ok: false },
      headScore: { ok: false },
      hotspots: [],
      boundaries: { configured: false, violations: [] },
    });
    expect(quiet).not.toContain("### Security boundaries");

    const loud = renderArchitectureComment({
      base: "aaa",
      head: "bbb",
      diffData: { added: [], removed: [], modified: [], impactedModules: [] },
      deps: { addedDeps: [], removedDeps: [], addedEdges: [], removedEdges: [], addedEdgeCount: 0, removedEdgeCount: 0 },
      baseScore: { ok: false },
      headScore: { ok: false },
      hotspots: [],
      boundaries: {
        configured: true,
        violationCount: 1,
        violations: [{ source: "src/ui/app.js", target: "src/data/db.js", rule: "layer:ui:may_not_import:data" }],
      },
    });
    expect(loud).toContain("### Security boundaries");
    expect(loud).toContain("src/ui/app.js");
    expect(loud).toContain("layer:ui:may_not_import:data");
  });
});
