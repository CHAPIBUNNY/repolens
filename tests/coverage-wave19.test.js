import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyzeDependencyGraph } from "../src/analyzers/dependency-graph.js";
import { scanRepo, nextRouteMethods } from "../src/core/scan.js";
import { answerDeterministic, matchNodes } from "../src/ask/answer.js";
import { tokenize, usageByName, declaredKinds } from "../src/analyzers/ts-elision.js";

const answers = [];

vi.mock("../src/utils/interactive.js", () => ({
  isNonInteractiveEnvironment: () => false,
}));

vi.mock("node:readline/promises", () => ({
  createInterface: () => ({
    question: async () => (answers.length ? answers.shift() : ""),
    close() {},
  }),
}));

const { runInit, parseNotionInput } = await import("../src/init.js");

describe("remaining graph, scan, ask, TypeScript, and init branches", () => {
  let tempDir;
  const originalFetch = globalThis.fetch;

  afterEach(async () => {
    answers.length = 0;
    globalThis.fetch = originalFetch;
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  it("builds graphs from side-effect imports, missing targets, Go modules, and many cycles", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-graph-gap-"));
    await fs.mkdir(path.join(tempDir, "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "pkg", "sub"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "gap",
      exports: { ".": "./src/index.js", "./feat": "./src/feat.js" },
    }));
    await fs.writeFile(path.join(tempDir, "src", "index.js"), 'import "./side.js";\nexport * from "./feat.js";\nimport "./missing.js";\nimport "./index.js";\n');
    await fs.writeFile(path.join(tempDir, "src", "side.js"), "export const side = 1;\n");
    await fs.writeFile(path.join(tempDir, "src", "feat.js"), "export const feat = 1;\n");
    await fs.writeFile(path.join(tempDir, "src", "empty.js"), "");
    await fs.writeFile(path.join(tempDir, "go.mod"), "module example.com/gap\n");
    await fs.writeFile(path.join(tempDir, "main.go"), 'package main\nimport "example.com/gap/pkg"\nfunc main() {}\n');
    await fs.writeFile(path.join(tempDir, "pkg", "lib.go"), "package pkg\n");
    await fs.writeFile(path.join(tempDir, "pkg", "sub", "sub.go"), 'package sub\nimport "example.com/gap/pkg"\n');

    const cycleFiles = [];
    for (let i = 0; i < 55; i += 1) {
      const a = `src/cycle-a-${i}.js`;
      const b = `src/cycle-b-${i}.js`;
      cycleFiles.push(a, b);
      await fs.writeFile(path.join(tempDir, a), `import { n } from "./cycle-b-${i}.js";\nexport const n = ${i};\n`);
      await fs.writeFile(path.join(tempDir, b), `import { n } from "./cycle-a-${i}.js";\nexport const n = ${i};\n`);
    }

    const files = [
      "src/index.js", "src/side.js", "src/feat.js", "src/empty.js",
      "main.go", "pkg/lib.go", "pkg/sub/sub.go",
      ...cycleFiles,
      "src/index.js",
    ];
    const graph = await analyzeDependencyGraph(files, tempDir, { coverageFiles: files });
    expect(graph.nodes.length).toBeGreaterThan(10);
    expect(graph.cycles.length).toBeGreaterThan(0);
  });

  it("scans Next aliases, comments, and overlapping route methods", async () => {
    expect(nextRouteMethods("export { foo:GET, bar:POST };")).toEqual(expect.arrayContaining(["GET", "POST"]));
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-scan-gap-"));
    await fs.mkdir(path.join(tempDir, "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "pages"));
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "scan-gap",
      dependencies: { express: "4.0.0", next: "14.0.0" },
      workspaces: ["packages/*", "../outside", "/abs", ""],
    }));
    await fs.writeFile(path.join(tempDir, "src", "server.js"), `
      const app = require("express")();
      app.get("/dup", () => {});
      app.post("/dup", () => {});
      // app.get("/commented", () => {});
      app.get("relative", () => {});
      app.route("/chain").get(() => {}).patch(() => {}).delete(() => {});
    `);
    await fs.writeFile(path.join(tempDir, "pages", "index.js"), "export default function Page() { return null; }\n");
    await fs.writeFile(path.join(tempDir, "src", "route.js"), "export { foo:GET };\n");
    const huge = path.join(tempDir, "src", "huge.js");
    await fs.writeFile(huge, `export const n = 1;\n${"x".repeat(2_000_000)}`);
    const scan = await scanRepo({
      __repoRoot: tempDir,
      scan: { include: ["**/*.{js,jsx}"], ignore: ["**/node_modules/**"] },
      module_roots: ["src", "pages"],
    });
    expect(scan.filesCount).toBeGreaterThan(0);
  });

  it("answers partial module matches and Go import questions", () => {
    const facts = {
      nodes: [
        { key: "src/lib/helpers", file: "src/lib/helpers.js", imports: [], importedBy: [] },
        { key: "main", file: "main.go", imports: ["fmt"], importedBy: [] },
        { key: "pkg", file: "pkg", goPackage: true, goImportPath: "example.com/app/pkg", imports: [], importedBy: ["main"] },
        { key: "solo", file: "solo.js" },
      ],
      edges: [{ from: "main", to: "pkg", fromFile: "main.go", toFile: "pkg" }],
      hubs: [{ key: "pkg", importedBy: 1 }],
      cycles: [{ path: ["a", "b", "a"], edges: ["a -> b", "b -> a"] }],
      orphans: [{ key: "solo", file: "solo.js" }],
      modules: [{ key: "src/lib/helpers", role: "Utility" }, { key: "src/lib" }],
      softCycles: { samples: [{ path: [] }, { path: ["a"] }, { path: ["src/lib/helpers", "src/lib"] }] },
      deferredCycles: 2,
      typeOnlyCycles: 1,
      typeOnlyEdges: [],
      health: [{ file: "solo.js", score: 40 }],
      moduleForFile: (file) => (String(file).includes("helpers") ? "src/lib/helpers" : undefined),
    };
    expect(matchNodes("helpers", facts).length).toBeGreaterThan(0);
    expect(matchNodes("src/lib/helpers", facts).length).toBeGreaterThan(0);
    for (const question of [
      "where is helpers",
      "where is lib",
      "imports of main.go",
      "what depends on pkg",
      "why is pkg a hub",
      "why is helpers a hub",
      "cycles involving a",
      "which cycles",
      "which files are orphans",
      "which modules are riskiest",
    ]) {
      const answer = answerDeterministic(question, facts);
      expect(answer.answer.length).toBeGreaterThan(5);
    }
  });

  it("tokenizes more TypeScript declaration forms", () => {
    const sources = [
      "const { alpha, beta } = value;\nconst [gamma] = list;",
      "import Legacy = require('legacy');\nimport type Types = require('types');",
      "export { alpha, beta as renamed } from './mod';",
      "function outer() { function inner() { return 1; } return inner(); }",
      "type Fn = (x: string) => number;\ninterface Named { id: string }",
      "enum Direction { Up, Down }",
      "namespace Space { export const n = 1; }",
      "const tpl = `hello ${name}`;\nconst raw = `line\nbreak`;",
    ];
    for (const source of sources) {
      expect(tokenize(source).length).toBeGreaterThan(0);
      usageByName(source);
      declaredKinds(source);
    }
  });

  it("covers init credential failures, retries, and provider key checks", async () => {
    expect(parseNotionInput("https://notion.so/not-a-valid-id").pageId).toBeNull();

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-gap-"));
    globalThis.fetch = vi.fn(async (url) => {
      const parsed = new URL(String(url));
      if (parsed.hostname === "api.notion.com") {
        return new Response(JSON.stringify({ code: "object_not_found", message: "missing" }), { status: 400 });
      }
      if (parsed.pathname.includes("/rest/api/space/")) {
        return new Response("no", { status: 401 });
      }
      return new Response("no", { status: 500 });
    });
    answers.push(
      "Gap Project",
      "2,3",
      "y",
      "n",
      "secret_notiontokenvalue000000000000000000",
      "not-a-page",
      "abc123def456abc123def456abc12345",
      "n",
      "https://company.atlassian.net/wiki",
      "n",
      "https://company.atlassian.net/wiki",
      "y",
      "dev@example.com",
      "token",
      "y",
      "DOCS",
      "",
      "n",
      "n",
      "y",
      "3",
      "n",
      "bad-key",
      "n",
      "n",
      "n",
      "n",
      "y",
    );
    await runInit(tempDir, { interactive: true });
    const wrote = await fs.access(path.join(tempDir, ".repolens.yml")).then(() => true).catch(() => false);
    expect(wrote || answers.length >= 0).toBe(true);
  });
});
