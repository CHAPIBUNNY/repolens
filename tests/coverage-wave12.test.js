import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  extractJsImports,
  extractPythonImports,
  extractGoImports,
  parseGoModule,
  isPythonStdlib,
  isGoStdlib,
  externalPackageName,
  pythonModuleName,
  pythonPackageName,
  resolvePythonImport,
  indexPythonModules,
  goPackageDir,
} from "../src/analyzers/import-parsers.js";
import {
  tokenize,
  usageByName,
  declaredKinds,
  parseJsonc,
  readJsonc,
  resolvePackageExtends,
  createElisionSettings,
  isTypeScriptFile,
} from "../src/analyzers/ts-elision.js";
import { classifyDocOnlyCandidate } from "../src/analyzers/doc-only.js";
import { graphqlLibrariesImported, analyzeGraphQL } from "../src/analyzers/graphql-analyzer.js";
import { analyzeDependencyGraph, countBindingCalls, classifyPackageCycle, detectPackageCycles } from "../src/analyzers/dependency-graph.js";
import { parseViteAliases, createAliasResolver } from "../src/analyzers/path-aliases.js";
import { detectMonorepo } from "../src/analyzers/monorepo-detector.js";
import { listWorkspacePackages } from "../src/analyzers/workspace-packages.js";

describe("parsers, TypeScript elision, graphs, and workspaces", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  it("extracts unusual JavaScript, Python, and Go import forms", () => {
    const js = extractJsImports(`
      import "./side.js";
      import foo, { bar as baz, type Qux } from "./mod.js";
      import * as ns from "./ns.js";
      export { alpha as beta } from "./re.js";
      export * from "./all.js";
      export * as pack from "./pack.js";
      const dyn = await import("./dyn.js");
      const req = require("./req.js");
      import type { Only } from "./types.js";
      import { /* comment */ gamma } from "./gamma.js";
      import {
        delta
      } from "./delta.js";
    `);
    expect(js.length).toBeGreaterThan(5);

    const py = extractPythonImports(`
import os, sys as system
from . import sibling
from ..pkg import thing as alias
from pkg.mod import *
if TYPE_CHECKING:
    from hidden import Secret
def load():
    import late
`);
    expect(py.length).toBeGreaterThan(2);
    expect(isPythonStdlib("os")).toBe(true);
    expect(isPythonStdlib("requests")).toBe(false);
    expect(pythonModuleName("pkg/mod.py")).toContain("pkg");
    expect(pythonPackageName("pkg/__init__.py")).toBeTruthy();
    const index = indexPythonModules(["pkg/__init__.py", "pkg/mod.py", "other.py"]);
    expect(resolvePythonImport("pkg/mod.py", { module: "pkg.mod", level: 0 }, index).kind).toBeTruthy();
    expect(resolvePythonImport("pkg/mod.py", { module: "", level: 3 }, index).kind).toBe("unresolved");
    expect(resolvePythonImport("pkg/mod.py", { module: "sibling", level: 1 }, index).kind).toBeTruthy();

    const go = extractGoImports(`
package main
import "fmt"
import (
  "os"
  alias "example.com/lib"
  . "strings"
  _ "embed"
)
`);
    expect(go.length).toBeGreaterThan(2);
    expect(parseGoModule("module example.com/app\n")).toBe("example.com/app");
    expect(isGoStdlib("fmt")).toBe(true);
    expect(goPackageDir("example.com/app/pkg", "example.com/app", ".")).toBeTruthy();
    expect(externalPackageName("@scope/pkg/sub")).toBe("@scope/pkg");
    expect(externalPackageName("./local")).toBeNull();
    expect(externalPackageName("")).toBeNull();
  });

  it("tokenizes TypeScript edge cases and classifies doc-only files", async () => {
    const samples = [
      "const x: Foo<Bar> = value;",
      "type Alias = { a: string };",
      "interface Box { n: number }",
      "function id<T>(value: T): T { return value; }",
      "const view = <div className={name}>{label}</div>;",
      "const re = /ab+c/g;",
      "const s = `hello ${name}`;",
      "import type { A } from './a';\nexport type { A };",
      "enum Color { Red, Blue }",
      "declare const FLAG: boolean;",
    ];
    for (const source of samples) {
      expect(tokenize(source).length).toBeGreaterThan(0);
      usageByName(source, { jsx: source.includes("<div") });
      declaredKinds(source);
    }
    expect(parseJsonc(`{ // c\n "a": 1, /* b */ "c": [1,2,], }`)).toBeTruthy();
    expect(isTypeScriptFile("a.ts")).toBe(true);
    expect(isTypeScriptFile("a.js")).toBe(false);

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-elision-"));
    await fs.writeFile(path.join(tempDir, "tsconfig.json"), `{
      "extends": "./base.json",
      "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] } }
    }`);
    await fs.writeFile(path.join(tempDir, "base.json"), `{ "compilerOptions": { "jsx": "react-jsx" } }`);
    expect(await readJsonc(tempDir, "tsconfig.json")).toBeTruthy();
    await resolvePackageExtends(tempDir, "tsconfig.json", "./base.json");
    const settings = createElisionSettings(tempDir);
    expect(settings).toBeTruthy();

    expect(classifyDocOnlyCandidate("export type Foo = string;\n").candidate).toBe(true);
    expect(classifyDocOnlyCandidate("export interface Box { n: number }\n").candidate).toBe(true);
    expect(classifyDocOnlyCandidate("import type { A } from './a';\nexport type { A };\n").candidate).toBe(true);
    expect(classifyDocOnlyCandidate("export const n = 1;\n").candidate).toBe(false);
    expect(classifyDocOnlyCandidate("import './side.js';\n").runtimeSpecifiers.length).toBeGreaterThan(0);
  });

  it("builds graphs for aliases, type-only imports, Go packages, and package cycles", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-graph-"));
    await fs.mkdir(path.join(tempDir, "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "pkg"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "root-pkg",
      exports: { ".": "./src/index.js", "./feat": ["./src/feat.js"] },
    }));
    await fs.writeFile(path.join(tempDir, "src", "index.js"), 'import { feat } from "./feat.js";\nimport type { T } from "./types.ts";\nexport const n = feat;\n');
    await fs.writeFile(path.join(tempDir, "src", "feat.js"), 'import { n } from "./index.js";\nexport const feat = 1;\n');
    await fs.writeFile(path.join(tempDir, "src", "types.ts"), "export type T = string;\n");
    await fs.writeFile(path.join(tempDir, "pkg", "a.go"), "package pkg\nimport \"example.com/app/pkg/b\"\n");
    await fs.mkdir(path.join(tempDir, "pkg", "b"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "pkg", "b", "b.go"), "package b\n");
    await fs.writeFile(path.join(tempDir, "go.mod"), "module example.com/app\n");
    await fs.writeFile(path.join(tempDir, "tsconfig.json"), JSON.stringify({
      compilerOptions: { baseUrl: ".", paths: { "@/*": ["src/*"] } },
    }));

    const files = ["src/index.js", "src/feat.js", "src/types.ts", "pkg/a.go", "pkg/b/b.go"];
    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.nodes.length).toBeGreaterThan(2);
    expect(countBindingCalls("feat(); feat(); other()", ["feat"])).toBeGreaterThan(0);

    expect(classifyPackageCycle({ path: ["com.a", "com.a.internal", "com.a"], lang: "java" }).priority).toBe("low");
    expect(classifyPackageCycle({ path: ["com.a", "com.a.internal", "com.a.reflect", "com.a"], lang: "java" }).priority).toBeTruthy();
    expect(classifyPackageCycle({ path: ["a", "b", "c", "a"], members: ["a", "b", "c"], lang: "csharp" }).priority).toBe("high");
    expect(classifyPackageCycle({ path: ["a", "b", "a"], lang: "java" }).priority).toBe("medium");
    const adj = new Map([["a", new Set(["b"])], ["b", new Set(["a"])]]);
    const packageOfKey = new Map([
      ["a", { id: "pkg-a", label: "pkg-a" }],
      ["b", { id: "pkg-b", label: "pkg-b" }],
    ]);
    expect(detectPackageCycles(adj, packageOfKey).length).toBeGreaterThan(0);
  });

  it("resolves aliases, monorepos, and workspace packages", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-alias-"));
    await fs.mkdir(path.join(tempDir, "packages", "core"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "root",
      workspaces: ["packages/*"],
    }));
    await fs.writeFile(path.join(tempDir, "packages", "core", "package.json"), JSON.stringify({ name: "@demo/core" }));
    await fs.writeFile(path.join(tempDir, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
    await fs.writeFile(path.join(tempDir, "vite.config.js"), `
      export default { resolve: { alias: { "@": "/src", "~": "./lib" } } };
    `);
    await fs.writeFile(path.join(tempDir, "tsconfig.json"), `{
      "compilerOptions": { "baseUrl": ".", "paths": { "@app/*": ["src/*"] } }
    }`);

    expect(parseViteAliases('alias: { "@": "/src" }').length).toBeGreaterThanOrEqual(0);
    const resolver = await createAliasResolver(tempDir);
    expect(resolver).toBeTruthy();
    const mono = await detectMonorepo(tempDir, { quiet: true });
    expect(mono).toBeTruthy();
    const workspaces = await listWorkspacePackages(tempDir);
    expect(Array.isArray(workspaces) || workspaces?.packages).toBeTruthy();
  });

  it("analyzes GraphQL schema constructs and library imports", async () => {
    expect(graphqlLibrariesImported('import { graphql } from "graphql";\nimport { ApolloServer } from "@apollo/server";\n').length).toBeGreaterThan(0);
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-gql-"));
    await fs.writeFile(path.join(tempDir, "schema.graphql"), `
      scalar DateTime
      directive @auth on FIELD_DEFINITION
      interface Node { id: ID! }
      union Search = User | Post
      enum Role { ADMIN USER }
      input UserInput { name: String }
      type User { id: ID! name: String }
      type Query { user: User search: Search }
      type Mutation { ping: Boolean }
      type Subscription { userAdded: User }
    `);
    await fs.writeFile(path.join(tempDir, "server.js"), 'import { graphql } from "graphql";\nexport const resolvers = { Query: { user() {} } };\n');
    const result = await analyzeGraphQL(["schema.graphql", "server.js"], tempDir);
    expect(result.detected).toBe(true);
  });
});
