// Weekly gap test 2026-12-16: published 1.20.0 on query, attrs, caddy, photon, frankfurter.
import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo } from "../src/core/scan.js";
import { answerDeterministic } from "../src/ask/answer.js";
import { buildAIContext, isCliProject } from "../src/analyzers/context-builder.js";
import { analyzeSecurityPatterns } from "../src/analyzers/security-patterns.js";
import { renderModuleCatalog } from "../src/renderers/render.js";
import { renderSecurityHotspots, renderTypeGraph } from "../src/renderers/renderAnalysis.js";

async function tempRepo() {
  return fs.mkdtemp(path.join(os.tmpdir(), "repolens-gap-1216-"));
}

async function write(root, rel, text) {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
}

describe("2026-12-16 gap test regressions", () => {
  it("names type-only and deferred cycles instead of claiming there are none", () => {
    const typeOnly = answerDeterministic("what cycles are there?", {
      cycles: [],
      modules: [],
      nodes: [],
      edges: [],
      softCycles: {
        typeOnly: 39,
        deferred: 0,
        samples: [{ kind: "type-only", path: ["packages/query-core/src/utils", "packages/query-core/src/mutation", "packages/query-core/src/utils"] }],
      },
    });
    expect(typeOnly.answer).not.toBe("The dependency graph lists no cycles.");
    expect(typeOnly.answer).toMatch(/no load-time cycles/);
    expect(typeOnly.answer).toMatch(/39 type-only cycle/);
    expect(typeOnly.answer).toMatch(/packages\/query-core\/src\/utils/);
    expect(typeOnly.citations.some((item) => item.file === "packages/query-core/src/utils")).toBe(true);

    const deferred = answerDeterministic("what cycles are there?", {
      cycles: [],
      modules: [{ key: "src/attr", fileCount: 2 }],
      nodes: [],
      edges: [],
      softCycles: {
        typeOnly: 0,
        deferred: 1,
        samples: [{ kind: "deferred", path: ["src/attr/setters.py", "src/attr/_make.py", "src/attr/setters.py"] }],
      },
    });
    expect(deferred.answer).toMatch(/1 deferred cycle/);
    expect(deferred.answer).toMatch(/src\/attr\/setters.py/);

    const none = answerDeterministic("what cycles are there?", {
      cycles: [],
      modules: [],
      nodes: [],
      edges: [],
      softCycles: { typeOnly: 0, deferred: 0, samples: [] },
    });
    expect(none.answer).toBe("The dependency graph lists no cycles.");
  });

  it("cites a src/ package when the module key is src/attr", () => {
    const answer = answerDeterministic("where is src", {
      cycles: [],
      modules: [
        { key: "src/attr", fileCount: 13 },
        { key: "src/attrs", fileCount: 6 },
        { key: "tests", fileCount: 31 },
      ],
      nodes: [
        { key: "src/attr/_make.py", file: "src/attr/_make.py", imports: [], importedBy: [], externalImports: [] },
      ],
      edges: [],
      moduleForFile: (file) => (String(file).startsWith("src/attr/") || file === "src/attr" ? "src/attr" : undefined),
    });
    expect(answer.answer).toMatch(/src\/attr/);
    expect(answer.answer).not.toMatch(/No module or file/);
  });

  it("does not call a bin/ helper directory a command-line product", () => {
    const scan = {
      filesCount: 3,
      modules: [
        { key: "bin", fileCount: 1 },
        { key: "lib", fileCount: 44 },
      ],
      api: [],
      pages: [],
      metadata: { languages: new Set(["Ruby"]) },
    };
    const context = buildAIContext(scan, { project: { name: "frankfurter" } }, {
      nodes: [], edges: [], cycles: [], externalDeps: [], stats: { cycles: 0, totalEdges: 0 },
    });
    expect(isCliProject(context)).toBe(false);
    expect(context.patterns.some((pattern) => pattern.startsWith("CLI tool architecture"))).toBe(false);

    const cli = buildAIContext(
      {
        ...scan,
        metadata: { projectKind: "cli", languages: new Set(["JavaScript"]) },
        modules: [{ key: "bin", fileCount: 2 }],
      },
      { project: { name: "tool" } },
      { nodes: [], edges: [], cycles: [], externalDeps: [], stats: { cycles: 0, totalEdges: 12 } },
    );
    expect(isCliProject(cli)).toBe(true);
    expect(cli.patterns.some((pattern) => pattern.startsWith("CLI tool architecture"))).toBe(true);
  });

  it("does not tell a non-TypeScript repo to fix scan.include", () => {
    const page = renderTypeGraph({ detected: false, interfaces: [], typeAliases: [], classes: [], enums: [] });
    expect(page).toMatch(/No TypeScript files were in this scan/);
    expect(page).toMatch(/not a `scan\.include` mistake/);
    expect(page).not.toMatch(/Ensure your TypeScript source directories/);
  });

  it("says a JavaScript security scan does not cover Java", async () => {
    const root = await tempRepo();
    try {
      await write(root, "website/app.js", "export const ready = true;\n");
      await write(root, "src/main/java/App.java", "package app;\npublic class App {}\n");
      await write(root, "website/import.py", "import os\n");
      const result = await analyzeSecurityPatterns(
        ["website/app.js", "src/main/java/App.java", "website/import.py"],
        root,
      );
      expect(result.filesScanned).toBe(1);
      expect(result.detected).toBe(false);
      expect(result.otherLanguages).toEqual(expect.arrayContaining(["Java", "Python"]));
      const page = renderSecurityHotspots(result);
      expect(page).toMatch(/1 scanned JavaScript\/TypeScript source file/);
      expect(page).toMatch(/No security result is implied for Java and Python/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("keeps a Go package labeled as Go when testdata sits under it", async () => {
    const root = await tempRepo();
    try {
      await write(root, "go.mod", "module example.com/caddy\n\ngo 1.22\n");
      await write(root, "cmd/caddy/main.go", "package main\nfunc main() {}\n");
      await write(root, "modules/caddyhttp/app.go", "package caddyhttp\nfunc New() {}\n");
      await write(root, "modules/caddyhttp/routes.go", "package caddyhttp\nfunc Routes() {}\n");
      await write(root, "modules/caddyhttp/server.go", "package caddyhttp\nfunc Serve() {}\n");
      await write(root, "modules/caddyhttp/fileserver/testdata/index.php", "<?php echo 1;\n");
      const scan = await scanRepo({
        __repoRoot: root,
        configVersion: 1,
        project: { name: "caddy" },
        publishers: ["markdown"],
        scan: { include: ["**/*.go", "**/*.php"], ignore: ["**/.git/**"] },
        module_roots: ["modules", "cmd"],
      });
      const http = scan.modules.find((mod) => mod.key === "modules/caddyhttp");
      expect(http).toBeTruthy();
      expect(http.goPackage).toBe(true);
      expect(http.goMain).not.toBe(true);
      const catalog = renderModuleCatalog({ project: { name: "caddy" } }, scan);
      expect(catalog).toMatch(/`modules\/caddyhttp` \| \d+ \| Go library package/);
      expect(catalog).not.toMatch(/`modules\/caddyhttp` \| \d+ \| Application module/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not list a couple of website scripts as peer languages of a Java app", async () => {
    const root = await tempRepo();
    try {
      for (let i = 0; i < 40; i += 1) {
        await write(root, `src/main/java/app/C${i}.java`, `package app;\npublic class C${i} {}\n`);
      }
      await write(root, "website/import.py", "import os\n");
      await write(root, "website/import_bano.py", "import os\n");
      await write(root, "website/app.js", "export const ready = true;\n");
      const scan = await scanRepo({
        __repoRoot: root,
        configVersion: 1,
        project: { name: "photon" },
        publishers: ["markdown"],
        scan: { include: ["**/*.java", "**/*.py", "**/*.js"], ignore: ["**/.git/**"] },
        module_roots: ["src", "website"],
      });
      const languages = [...scan.metadata.languages];
      expect(languages).toContain("Java");
      expect(languages).not.toContain("Python");
      expect(languages).not.toContain("JavaScript");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
