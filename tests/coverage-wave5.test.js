import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  extractJsImports,
  extractPythonImports,
  extractGoImports,
  parseGoModule,
  externalPackageName,
  resolvePythonImport,
  indexPythonModules,
  pythonModuleName,
} from "../src/analyzers/import-parsers.js";
import { scanRepo, nextRouteMethods } from "../src/core/scan.js";
import { answerDeterministic, parseIntent, matchNodes } from "../src/ask/answer.js";
import { sanitizeNoteName, rewriteMarkdownToWikilinks } from "../src/publishers/obsidian.js";
import { runPullRequestComment } from "../src/delivery/architecture-comment.js";
import { analyzeDependencyGraph, countBindingCalls } from "../src/analyzers/dependency-graph.js";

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

describe("parser and scan edge cases", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("handles malformed and escaped import syntax", () => {
    const sources = [
      'import "unterminated',
      "import 'line\nbreak'",
      'import foo from "pkg\\nname";',
      'import { } from "pkg";',
      'import { a as } from "pkg";',
      "require()",
      'require("pkg"',
      'require(pkg)',
      "import()",
      'import("pkg"',
      "export {",
      'export { a from "pkg"',
      "/* unclosed",
      "// comment only",
      'import foo from 123;',
    ];
    for (const source of sources) extractJsImports(source);
    expect(externalPackageName(null)).toBeNull();
    expect(externalPackageName("")).toBeNull();
    expect(externalPackageName("https://example.com/x")).toBeNull();
    expect(externalPackageName("#internal")).toBeNull();
    expect(externalPackageName("@/alias")).toBeNull();
    expect(externalPackageName("node:fs")).toBeNull();
    expect(externalPackageName("@theme/foo")).toBeNull();
    expect(externalPackageName(".")).toBeNull();

    extractPythonImports("");
    extractPythonImports("from . import *");
    extractPythonImports("from pkg import (\n  a,\n  b as c,\n)");
    extractPythonImports("import os \\\n, sys");
    extractPythonImports('"""\nimport hidden\n"""\nimport visible');
    extractPythonImports("if typing.TYPE_CHECKING:\n    from x import y");
    const index = indexPythonModules(["pkg/__init__.py", "pkg/mod.py", "pkg/sub/mod.py"]);
    expect(pythonModuleName("pkg/mod.py")).toBeTruthy();
    resolvePythonImport("pkg/mod.py", ".sub.mod", index);
    resolvePythonImport("pkg/mod.py", "os", index);

    extractGoImports("package main\nimport (\n");
    extractGoImports("package main\nimport \"fmt\" // comment");
    extractGoImports("package main\n/* import \"nope\" */\nimport \"os\"");
    expect(parseGoModule("")).toBeNull();
    expect(countBindingCalls("not-a-name(); foo?.(); foo?.bar();", ["foo", "??"])).toBeGreaterThan(0);
    expect(nextRouteMethods("")).toEqual([]);
    expect(nextRouteMethods("export { foo: GET };")).toContain("GET");
  });

  it("detects Python, Go, and Rust frameworks from manifests", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-scan-manifests-"));
    await fs.writeFile(path.join(tempDir, "app.py"), "print(1)\n");
    await fs.writeFile(path.join(tempDir, "requirements.txt"), "django==4.2\nflask==3\nfastapi==0.1\npytest==8\n");
    await fs.writeFile(path.join(tempDir, "pyproject.toml"), "[tool.poetry]\n[tool.poetry.dependencies]\ndjango = \"^4\"\n");
    await fs.writeFile(path.join(tempDir, "go.mod"), "module example.com/x\nrequire github.com/gin-gonic/gin v1.9.0\nrequire github.com/labstack/echo/v4 v4.0.0\nrequire github.com/gofiber/fiber/v2 v2.0.0\n");
    await fs.writeFile(path.join(tempDir, "main.go"), "package main\nfunc main() {}\n");
    await fs.writeFile(path.join(tempDir, "Cargo.toml"), "[dependencies]\nactix-web = \"4\"\nrocket = \"0.5\"\ntokio = \"1\"\n");
    await fs.writeFile(path.join(tempDir, "main.rs"), "fn main() {}\n");
    const scan = await scanRepo({
      __repoRoot: tempDir,
      scan: { include: ["**/*.{py,go,rs,toml,txt}"], ignore: [] },
      module_roots: ["."],
    });
    expect(scan.metadata.frameworks.join(" ")).toMatch(/Django|Flask|FastAPI|Gin|Echo|Fiber|Actix|Rocket|Tokio/);
  });
});

describe("ask, obsidian, comment, and graph leftovers", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("answers edge-case ask questions", () => {
    const facts = {
      nodes: [
        { key: "src/a.js", file: "src/a.js", imports: [], importedBy: [], externalImports: ["lodash"] },
        { key: "src/nested/a.js", file: "src/nested/a.js", imports: ["lodash"], importedBy: [], externalImports: ["lodash"] },
        { key: "pkg", file: "pkg", goPackage: true, imports: ["fmt"], importedBy: ["other"] },
        { key: "main.go", file: "main.go", imports: ["fmt"], importedBy: [] },
      ],
      edges: [],
      hubs: [{ key: "src/hub.js" }],
      modules: [{ key: "src", role: "source" }],
      moduleForFile: () => "src",
      cycles: [],
      typeOnlyCycles: [],
      deferredCycles: [],
    };
    expect(parseIntent("why is src/hub.js hub").intent).toBe("hub");
    expect(parseIntent("is src/hub.js a hub").intent).toBe("hub");
    expect(matchNodes("a", facts).length).toBeGreaterThan(0);
    expect(matchNodes("src/hub.js", facts).length).toBeGreaterThan(0);
    expect(answerDeterministic("who imports lodash", facts).answer).toContain("lodash");
    expect(answerDeterministic("what does src/a.js import", facts).answer).toBeTruthy();
    expect(answerDeterministic("where is src", facts).answer).toBeTruthy();
    expect(answerDeterministic("what does main.go import", facts).answer).toBeTruthy();
    expect(answerDeterministic("", facts).unanswered).toBe(true);
  });

  it("sanitizes Obsidian note names and rewrites links", () => {
    expect(sanitizeNoteName("")).toBe("Note");
    expect(sanitizeNoteName("a/b:c")).toBeTruthy();
    expect(sanitizeNoteName("..")).toBe("Note");
    const rewritten = rewriteMarkdownToWikilinks("See [catalog](./module_catalog.md) and [ext](https://example.com).", new Map([
      ["./module_catalog.md", "Module Catalog"],
    ]));
    expect(rewritten).toContain("[[");
  });

  it("validates architecture comment inputs", async () => {
    const errors = [];
    const original = console.error;
    console.error = (message) => errors.push(String(message));
    try {
      expect(await runPullRequestComment({ env: { GITHUB_EVENT_NAME: "push" }, stdout: () => {} })).toBe(0);
      expect(await runPullRequestComment({ env: {}, stdout: () => {} })).toBe(2);
      expect(await runPullRequestComment({ base: "-bad", head: "abc", env: {}, stdout: () => {} })).toBe(2);
    } finally {
      console.error = original;
    }
    expect(errors.length).toBeGreaterThan(0);
  });

  it("builds a dependency graph for a tiny JS repo", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-graph-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "a.js"), 'import { b } from "./b.js";\nexport const a = b;\n');
    await fs.writeFile(path.join(tempDir, "src", "b.js"), "export const b = 1;\n");
    const graph = await analyzeDependencyGraph(["src/a.js", "src/b.js"], tempDir);
    expect(graph.nodes.length).toBe(2);
  });
});

describe("CLI AI prompt and remaining flags", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("prompts for GitHub Models when a token is present", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-ai-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    expect(await invoke(["demo", "--target", tempDir], {
      cwd: tempDir,
      env: {
        CI: "true",
        GITHUB_TOKEN: "ghp_testtokenvalue0000000000000000000000",
        REPOLENS_AI_ENABLED: "",
        REPOLENS_AI_API_KEY: "",
      },
    })).toBe(0);
  }, 20000);

  it("runs badge formats and ask json", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-badge-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    expect(await invoke(["badge", "--target", tempDir, "--format", "svg"])).toBe(0);
    expect(await invoke(["badge", "--target", tempDir, "--format", "markdown"])).toBe(0);
    expect(await invoke(["badge", "--target", tempDir, "--format", "nope"])).toBe(2);
    expect(await invoke(["ask", "--target", tempDir, "--json", "what cycles are there"])).toBe(0);
    expect(await invoke(["ask", "--target", tempDir])).toBe(2);
  }, 20000);
});
