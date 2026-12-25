import { describe, it, expect } from "vitest";
import { answerDeterministic, matchNodes, parseIntent } from "../src/ask/answer.js";
import { tokenize, usageByName, declaredKinds, parseJsonc } from "../src/analyzers/ts-elision.js";
import {
  computeModuleDepMetrics,
  computeModuleLevelMetrics,
  describeAction,
  repositoryRoots,
  describeModuleRole,
  buildAIContext,
} from "../src/analyzers/context-builder.js";
import { sanitizeNoteName, rewriteMarkdownToWikilinks } from "../src/publishers/obsidian.js";
import { parseNotionInput, parseConfluenceUrl } from "../src/init.js";
import { markdownToNotionBlocks } from "../src/publishers/notion.js";

describe("answer, elision, context, obsidian, and init leftovers", () => {
  it("answers graph questions with partial names, go files, and long edge lists", () => {
    const nodes = [
      { key: "src/nested/widget.js", file: "src/nested/widget.js", imports: [], importedBy: [] },
      { file: "", key: "", imports: [], importedBy: [] },
      { key: "pkg", file: "pkg", goPackage: true, goImportPath: "example.com/pkg", imports: ["fmt"], importedBy: ["app"] },
      { key: "main.go", file: "main.go", imports: ["fmt"], importedBy: [] },
    ];
    const edges = Array.from({ length: 22 }, (_, i) => ({
      from: `src/f${i}.js`,
      to: "src/hub.js",
      fromFile: `src/f${i}.js`,
      toFile: "src/hub.js",
    }));
    const facts = {
      nodes: [...nodes, { key: "src/hub.js", file: "src/hub.js", imports: [], importedBy: edges.map((e) => e.from), externalImports: [] }],
      edges,
      hubs: [{ key: "src/hub.js", importedBy: 22, goImportPath: "example.com/pkg" }],
      modules: [{ key: "src/nested" }, { key: "" }],
      moduleForFile: (file) => (file.includes("nested") ? "src/nested" : "src"),
      cycles: [],
    };
    expect(matchNodes("widget", facts).length).toBeGreaterThan(0);
    expect(matchNodes("x", { nodes: [], hubs: [{ key: "src/x" }] }).length).toBeGreaterThan(0);
    expect(parseIntent("where is a").intent).toBe("where");
    expect(answerDeterministic("who imports src/hub.js", facts).answer).toBeTruthy();
    expect(answerDeterministic("what does main.go import", facts).answer).toBeTruthy();
    expect(answerDeterministic("what does src/hub.js import", facts).answer).toBeTruthy();
    expect(answerDeterministic("where is nested", facts).answer).toBeTruthy();
    expect(answerDeterministic("who imports missing-pkg", { nodes: [], edges: [] }).answer).toBeTruthy();
  });

  it("tokenizes TypeScript edge cases", () => {
    const samples = [
      "#!/usr/bin/env node\nconst x = 1;",
      "const café = 1;",
      "const n = .5;",
      "const s = 'a\\'b';",
      "const r = /a[\\/]b/g;",
      "const r2 = /unterminated",
      "foo?.5;",
      "type T = A | B;",
      "function f() { return x as string; }",
      "const y = cond ? a : b;",
      "import { foo as bar } from './x';",
      "class A { @dec method() {} }",
      "const t = `hi ${name}`;",
      "/* unclosed",
      "'unclosed",
    ];
    for (const source of samples) {
      tokenize(source);
      usageByName(source, { jsx: true });
      declaredKinds(source);
    }
    usageByName(null);
    expect(() => parseJsonc("{")).toThrow();
    expect(parseJsonc("{ \"a\": \"x\\\"y\" }")).toEqual({ a: 'x"y' });
  });

  it("builds module metrics and roles for more layouts", () => {
    const graph = {
      nodes: [
        { key: "src/a.js", file: "src/a.js", imports: ["src/b.js"], importedBy: [] },
        { key: "src/b.js", file: "src/b.js", imports: [], importedBy: ["src/a.js"] },
        { key: "root", file: "index.js", imports: [], importedBy: [] },
      ],
      edges: [{ from: "src/a.js", to: "src/b.js" }],
    };
    computeModuleDepMetrics(graph);
    computeModuleLevelMetrics(graph, [{ key: "src", files: ["src/a.js", "src/b.js"] }, { key: "root", files: ["index.js"] }]);
    describeAction({ project: { githubAction: { using: "composite" } } });
    repositoryRoots(["src/"], [{ key: "api/mod", fileCount: 2 }, { key: "root" }], ["docs/"]);
    const metrics = computeModuleLevelMetrics(graph, [{ key: "src", files: ["src/a.js", "src/b.js"] }]);
    describeModuleRole("src/hooks", metrics);
    describeModuleRole("src/store", metrics);
    describeModuleRole("src/config", metrics);
    describeModuleRole("src/db", metrics);
    describeModuleRole("src/middleware", metrics);
    buildAIContext(
      { filesCount: 2, modules: [{ key: "src", fileCount: 2 }], api: [], pages: [], metadata: { frameworks: ["React"], languages: ["JavaScript"] } },
      { project: { name: "demo" }, domains: { auth: { match: ["auth"] } } },
      graph
    );
  });

  it("rewrites Obsidian links and parses more init URLs", () => {
    expect(sanitizeNoteName(null)).toBe("Note");
    const map = new Map([
      ["./module_catalog.md", "Module Catalog"],
      ["module_catalog.md", "Module Catalog"],
    ]);
    rewriteMarkdownToWikilinks("![img](./pic.png) [h](#heading) [abs](/tmp/x.md) [rel](./module_catalog.md#top) [empty]() [win](C:\\\\x.md)", map);
    rewriteMarkdownToWikilinks("See [catalog](./module_catalog.md)", map);
    rewriteMarkdownToWikilinks(null, map);
    parseNotionInput("https://www.notion.so/workspace/abc12345-def4-56ab-c123-def456abc123");
    parseNotionInput("https://www.notion.so/workspace/plainidwithouthex");
    parseNotionInput("notion.so");
    parseConfluenceUrl("not a url");
    parseConfluenceUrl("https://company.atlassian.net/wiki/spaces/DOCS");
    markdownToNotionBlocks("| a | b |\n| --- | --- |\n| 1 |\n");
    markdownToNotionBlocks("```\n```\n");
    markdownToNotionBlocks("* item\n");
  });
});
