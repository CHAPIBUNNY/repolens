import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  generateExecutiveSummary,
  generateSystemOverview,
  generateBusinessDomains,
  generateArchitectureOverview,
  generateDataFlows,
  generateDeveloperOnboarding,
  describeOnboardingModule,
} from "../src/ai/generate-sections.js";
import {
  extractJsImports,
  extractPythonImports,
  extractGoImports,
  parseGoModule,
  isPythonStdlib,
  isGoStdlib,
  externalPackageName,
} from "../src/analyzers/import-parsers.js";
import { tokenize, usageByName, declaredKinds, parseJsonc, isTypeScriptFile } from "../src/analyzers/ts-elision.js";
import { nextRouteMethods, isExpressPath, scanRepo } from "../src/core/scan.js";
import { countBindingCalls } from "../src/analyzers/dependency-graph.js";

function contextFor(extra = {}) {
  return {
    project: {
      name: extra.name || "demo",
      filesScanned: extra.filesScanned ?? 40,
      modulesDetected: extra.modulesDetected ?? 8,
      apiRoutesDetected: extra.apiRoutesDetected ?? 2,
      pagesDetected: extra.pagesDetected ?? 2,
      kind: extra.kind,
      lsp: extra.lsp,
      goMainFiles: extra.goMainFiles,
    },
    techStack: {
      frameworks: extra.frameworks || ["Express"],
      languages: extra.languages || ["JavaScript"],
      buildTools: extra.buildTools || ["Vite"],
      testFrameworks: extra.testFrameworks || ["Vitest"],
    },
    domains: extra.domains || [{ name: "Core", moduleCount: 1, fileCount: 4 }],
    topModules: extra.topModules || [{ key: "src/core", type: extra.moduleType || "core", fileCount: extra.fileCount || 4 }],
    patterns: extra.patterns || ["Layered architecture"],
    monorepo: extra.monorepo,
    routes: extra.routes || {
      pages: [{ path: extra.page || "/dashboard", file: "app/dashboard/page.tsx" }],
      apis: [{ methods: extra.methods || ["GET"], path: extra.api || "/health", file: "src/api.js" }],
    },
    repoRoots: extra.repoRoots || ["src", "lib", "app", "core", "tests", "docs"],
    languages: extra.languages || ["JavaScript"],
    externalApis: extra.externalApis || [],
  };
}

describe("generate-sections helper branches", () => {
  it("covers domain, page, API, framework, pattern, and language copy", async () => {
    const domains = [
      "auth", "payment", "analytics", "content", "search", "notify", "public api", "api",
      "ui", "hooks", "utils", "database", "config", "tests", "jobs", "users", "orders",
      "media", "cache", "security", "ml", "plugins", "render", "publish", "sync", "misc",
    ].map((name) => ({ name, moduleCount: 1, fileCount: 2 }));
    const pages = ["index", "login", "register", "dashboard", "settings", "profile", "admin", "search", "about", "contact", "help", "blog", "cart", "order", "product", "404", "other"];
    const apis = ["/auth/login", "/user", "/admin", "/search", "/upload", "/payment", "/webhook", "/health", "/config", "/metrics", "/notify", "/export", "/import", "/other"];
    const frameworks = ["Next.js", "React", "Vue", "Express", "Fastify", "NestJS", "Angular", "Svelte", "UnknownFW"];
    const patterns = [
      "Next.js App Router", "Next.js Pages Router", "Layered components", "React hooks",
      "Centralized state", "API routes", "Core/kernel", "Plugin system", "Middleware pipeline",
      "Renderer pipeline", "Multi-output publishing", "Analysis pipeline", "CLI tool architecture",
      "Shared utility", "Integration adapters", "AI/LLM", "Delivery pipeline", "Dedicated tests",
      "Language server", "Acyclic dependency", "Monorepo layout", "Microservice mesh", "MVC app",
      "SPA frontend", "API-first design", "Layered architecture", "Modular packages", "Custom pattern",
    ];
    const languages = [
      ["TypeScript"], ["JavaScript"], ["Python"], ["Go"], ["Rust"], ["Java"], ["C#"], ["Kotlin"], ["Ruby"],
    ];
    const moduleTypes = ["api", "public-api", "ui", "library", "hooks", "state", "route", "app", "source", "other", "custom"];

    for (const domain of domains) {
      const context = contextFor({ domains: [domain, ...domains.slice(0, 6)] });
      expect(await generateBusinessDomains(context, {}, {})).toContain(domain.name);
    }
    for (const page of pages) {
      const context = contextFor({ page: `/${page}`, pagesDetected: 1 });
      expect(await generateSystemOverview(context, {}, {})).toContain("#");
    }
    for (const api of apis) {
      const context = contextFor({ api, apiRoutesDetected: 1 });
      expect(await generateArchitectureOverview(context, {}, {})).toContain("#");
    }
    for (const framework of frameworks) {
      const context = contextFor({ frameworks: [framework] });
      expect(await generateDeveloperOnboarding(context, {}, {})).toContain("#");
      expect(await generateSystemOverview(context, {}, {})).toContain("#");
    }
    for (const pattern of patterns) {
      const context = contextFor({ patterns: [pattern] });
      expect(await generateArchitectureOverview(context, {}, {})).toContain("#");
    }
    for (const language of languages) {
      const context = contextFor({ languages: language, goMainFiles: language[0] === "Go" ? ["cmd/app/main.go"] : [] });
      expect(await generateDeveloperOnboarding(context, {}, {})).toContain("#");
    }
    for (const moduleType of moduleTypes) {
      const context = contextFor({ moduleType, fileCount: moduleType === "api" ? 25 : 4 });
      expect(await generateDeveloperOnboarding(context, {}, {})).toContain("#");
    }

    for (const filesScanned of [5, 40, 120, 600]) {
      const context = contextFor({ filesScanned, modulesDetected: filesScanned > 100 ? 110 : 8 });
      expect(await generateSystemOverview(context, {}, {})).toContain("#");
    }

    const graph = {
      stats: {
        totalFiles: 20,
        sourceFiles: 18,
        totalEdges: 10,
        cycles: 0,
        orphanFiles: 0,
        externalDeps: 3,
        externalRuntime: 1,
        externalDev: 2,
        hubs: [],
      },
      nodes: [
        { key: "src/hub.js", imports: ["src/a.js"], importedBy: ["src/b.js", "src/c.js", "src/d.js"] },
        { key: "src/a.js", imports: [], importedBy: ["src/hub.js"] },
      ],
    };
    const flows = [
      { name: "import", description: "load data", steps: ["import", "validate", "transform", "save", "send", "render", "auth", "cache", "log", "other"], modules: ["src/a"] },
    ];
    expect(await generateDataFlows([], contextFor(), { depGraph: graph }, {})).toContain("#");
    expect(await generateDataFlows(flows, contextFor(), { depGraph: graph }, {})).toContain("#");
    expect(await generateExecutiveSummary(contextFor({ kind: "cli", lsp: true }), { depGraph: { stats: { ...graph.stats, cycles: 3, orphanFiles: 4 } } }, {})).toContain("#");
    expect(describeOnboardingModule("src/api", { http: true, library: false })).toBeTruthy();
    expect(describeOnboardingModule("pkg/core", { library: true })).toBeTruthy();
  });
});

describe("import parsers and type elision leftovers", () => {
  it("parses many JavaScript import shapes", () => {
    const sources = [
      'import foo from "pkg";',
      'import { a, b as c } from "pkg";',
      'import * as ns from "pkg";',
      'import "side-effect";',
      'export { a } from "./a.js";',
      'export * from "./b.js";',
      'export * as ns from "./c.js";',
      'const x = require("pkg");',
      'const y = await import("pkg");',
      'import type { T } from "./t";',
      'import { type T, value } from "./t";',
      '// import hidden from "nope";\nimport real from "yes";',
      '/* import hidden from "nope"; */ import real from "yes";',
      'import(`dyn`)',
      'from "not-an-import"',
    ];
    for (const source of sources) {
      expect(Array.isArray(extractJsImports(source))).toBe(true);
    }
    expect(externalPackageName("@scope/pkg/sub")).toBe("@scope/pkg");
    expect(externalPackageName("lodash/fp")).toBe("lodash");
    expect(externalPackageName("./local")).toBeNull();
  });

  it("parses Python and Go imports", () => {
    const python = `
import os, sys
import typing as t
from typing import TYPE_CHECKING
from . import local
from ..pkg import thing as t2
if TYPE_CHECKING:
    from .types import User
def f():
    import json
if __name__ == "__main__":
    import pathlib
`;
    expect(extractPythonImports(python).length).toBeGreaterThan(3);
    expect(isPythonStdlib("os")).toBe(true);
    expect(isPythonStdlib("requests")).toBe(false);

    const go = `
package main
import "fmt"
import (
  "os"
  alias "example.com/mod/pkg"
  _ "example.com/blank"
  . "example.com/dot"
)
`;
    expect(extractGoImports(go)).toContain("fmt");
    expect(parseGoModule("module example.com/mod\nrequire example.com/dep v1.0.0\n")).toBeTruthy();
    expect(isGoStdlib("fmt")).toBe(true);
    expect(isGoStdlib("example.com/mod")).toBe(false);
  });

  it("tokenizes TypeScript and parses JSONC", () => {
    const samples = [
      "const x: string = 'a';",
      "type T = { a: number };",
      "interface I { a: string }",
      "enum E { A }",
      "class C<T> implements I {}",
      "function f<T>(x: T): T { return x; }",
      "const y = x as string;",
      "import type { A } from './a';",
      "export type { A };",
      "`tpl ${x}`",
      "/regex/.test('a')",
    ];
    for (const source of samples) {
      expect(tokenize(source).length).toBeGreaterThan(0);
      usageByName(source, { jsx: source.includes("<") });
      declaredKinds(source);
    }
    expect(parseJsonc('{ "a": 1, // c\n "b": [1,], }')).toEqual({ a: 1, b: [1] });
    expect(isTypeScriptFile("a.ts")).toBe(true);
    expect(isTypeScriptFile("a.js")).toBe(false);
    expect(countBindingCalls("foo(); foo.bar();", ["foo"])).toBeGreaterThan(0);
    expect(countBindingCalls("x", [])).toBe(0);
  });
});

describe("scan route helpers and extra repo shapes", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("detects Next route methods and Express paths", () => {
    expect(nextRouteMethods("export async function GET() {}")).toContain("GET");
    expect(nextRouteMethods("export const POST = handler;")).toContain("POST");
    expect(nextRouteMethods("export { GET, POST };")).toEqual(expect.arrayContaining(["GET", "POST"]));
    expect(nextRouteMethods("export { handler as PUT };")).toContain("PUT");
    expect(isExpressPath("/ok")).toBe(true);
    expect(isExpressPath("*")).toBe(true);
    expect(isExpressPath("")).toBe(false);
    expect(isExpressPath("${x}")).toBe(false);
    expect(isExpressPath("no-slash")).toBe(false);
  });

  it("scans Express, Next, Python, and Go trees", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-scan-shapes-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.mkdir(path.join(tempDir, "app", "api", "health"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "src", "server.js"), "const app = require('express')();\napp.get('/health', () => {});\napp.route('/items');\n");
    await fs.writeFile(path.join(tempDir, "app", "api", "health", "route.ts"), "export async function GET() { return Response.json({ ok: true }); }\n");
    await fs.writeFile(path.join(tempDir, "main.py"), "from fastapi import FastAPI\napp = FastAPI()\n");
    await fs.writeFile(path.join(tempDir, "go.mod"), "module example.com/demo\n");
    await fs.mkdir(path.join(tempDir, "cmd"));
    await fs.writeFile(path.join(tempDir, "cmd", "main.go"), "package main\nimport \"fmt\"\nfunc main() { fmt.Println(1) }\n");
    const scan = await scanRepo({
      __repoRoot: tempDir,
      scan: { include: ["**/*.{js,ts,py,go}"], ignore: ["node_modules/**"] },
      module_roots: ["src", "app", "cmd"],
    });
    expect(scan.filesCount).toBeGreaterThan(2);
  });
});
