import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo, nextRouteMethods } from "../src/core/scan.js";
import { analyzeDependencyGraph } from "../src/analyzers/dependency-graph.js";
import {
  extractJsImports,
  extractPythonImports,
  extractGoImports,
  pythonModuleName,
  resolvePythonImport,
  indexPythonModules,
  goPackageDir,
} from "../src/analyzers/import-parsers.js";
import { tokenize, usageByName, declaredKinds, parseJsonc } from "../src/analyzers/ts-elision.js";
import { classifyDocOnlyCandidate } from "../src/analyzers/doc-only.js";
import {
  stripCLike,
  parseJavaFile,
  parseCSharpFile,
  parseJavaBuildGroups,
  parseMsBuildProject,
  isJavaFile,
  isCSharpFile,
  isJavaMetadataFile,
  isGeneratedCSharpFile,
  isJavaStdlib,
  isCSharpStdlib,
} from "../src/analyzers/java-csharp.js";

describe("scan routes, graphs, parsers, and JVM helpers", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  it("extracts overlapping Express, React, Vue, and Next route methods", async () => {
    expect(nextRouteMethods('export { GET: handler, POST };\nexport { foo as PUT };')).toEqual(
      expect.arrayContaining(["POST", "PUT"])
    );
    expect(nextRouteMethods("export async function GET() {}\nexport const PATCH = async () => {};")).toEqual(
      expect.arrayContaining(["GET", "PATCH"])
    );

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-routes-"));
    await fs.mkdir(path.join(tempDir, "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "pages", "api"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "app", "users"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "routes",
      dependencies: { express: "4.0.0", "react-router": "6.0.0", "vue-router": "4.0.0", next: "14.0.0" },
    }));
    await fs.writeFile(path.join(tempDir, "src", "server.js"), `
      const app = require("express")();
      app.get("/health", () => {});
      app.post("/health", () => {});
      app.get("/health", () => {});
      // app.get("/commented", () => {});
      app.get("not-a-path", () => {});
      app.route("/items").get(() => {}).post(() => {}).put(() => {}).patch(() => {}).delete(() => {});
      app.route("/items").put(() => {});
    `);
    await fs.writeFile(path.join(tempDir, "src", "react-router.jsx"), `
      import { Route } from "react-router";
      // <Route path="/skip" />
      /* path: "/blocked" */
      const routes = [{ path: "/from-object" }, { path: "..." }, { path: "*" }];
      export default function App() { return <Route path="/home" />; }
    `);
    await fs.writeFile(path.join(tempDir, "src", "vue-router.js"), `
      import { createRouter } from "vue-router";
      // path: "/skip"
      * path: "/star"
      /* path: "/block" */
      export default createRouter({ routes: [{ path: "/about" }, { path: "/about" }, { path: "" }] });
    `);
    await fs.writeFile(path.join(tempDir, "pages", "index.js"), "export default function Page() { return null; }\n");
    await fs.writeFile(path.join(tempDir, "pages", "about.js"), "export default function About() { return null; }\n");
    await fs.writeFile(path.join(tempDir, "pages", "api", "ping.js"), "export default function handler() {}\n");
    await fs.writeFile(path.join(tempDir, "app", "users", "page.tsx"), "export default function Users() { return null; }\n");
    await fs.writeFile(path.join(tempDir, "app", "users", "route.ts"), "export const GET = async () => {};\nexport { POST };\n");
    await fs.writeFile(path.join(tempDir, "src", "types.test.ts"), "export type T = string;\n");

    const scan = await scanRepo({
      __repoRoot: tempDir,
      scan: { include: ["**/*.{js,jsx,ts,tsx}"], ignore: ["**/node_modules/**"] },
      module_roots: ["src", "pages", "app"],
    });
    expect(scan.filesCount).toBeGreaterThan(3);
    expect((scan.routes?.apis || []).length + (scan.api || []).length).toBeGreaterThan(0);
  });

  it("resolves workspace exports, empty files, type-only merges, and long cycles", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-graph-more-"));
    await fs.mkdir(path.join(tempDir, "packages", "str", "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "packages", "arr", "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "packages", "cond", "src"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "src"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "root",
      workspaces: ["packages/*"],
    }));
    await fs.writeFile(path.join(tempDir, "packages", "str", "package.json"), JSON.stringify({
      name: "@demo/str",
      exports: "./src/index.js",
    }));
    await fs.writeFile(path.join(tempDir, "packages", "str", "src", "index.js"), "export const s = 1;\n");
    await fs.writeFile(path.join(tempDir, "packages", "arr", "package.json"), JSON.stringify({
      name: "@demo/arr",
      exports: { ".": ["./missing.js", "./src/index.js"] },
    }));
    await fs.writeFile(path.join(tempDir, "packages", "arr", "src", "index.js"), "export const a = 1;\n");
    await fs.writeFile(path.join(tempDir, "packages", "cond", "package.json"), JSON.stringify({
      name: "@demo/cond",
      exports: { ".": { import: "./src/index.js", require: "./src/index.js" } },
      main: "./dist/index.js",
    }));
    await fs.writeFile(path.join(tempDir, "packages", "cond", "src", "index.js"), "export const c = 1;\n");

    await fs.writeFile(path.join(tempDir, "src", "empty.js"), "");
    await fs.writeFile(path.join(tempDir, "src", "self.js"), 'import "./self.js";\nexport const n = 1;\n');
    await fs.writeFile(path.join(tempDir, "src", "types.ts"), "export type T = string;\nexport const value = 1;\n");
    await fs.writeFile(path.join(tempDir, "src", "use-types.ts"), 'import type { T } from "./types";\nimport { value } from "./types";\nexport const n: T = String(value);\n');
    await fs.writeFile(path.join(tempDir, "src", "use-str.js"), 'import { s } from "@demo/str";\nimport { a } from "@demo/arr";\nimport { c } from "@demo/cond";\nexport const n = s + a + c;\n');

    const cycleFiles = [];
    for (let i = 0; i < 24; i += 1) {
      const next = (i + 1) % 24;
      const name = `src/c${i}.js`;
      cycleFiles.push(name);
      await fs.writeFile(path.join(tempDir, name), `import { n } from "./c${next}.js";\nexport const n = ${i};\n`);
    }

    const files = [
      "packages/str/src/index.js",
      "packages/arr/src/index.js",
      "packages/cond/src/index.js",
      "src/empty.js",
      "src/self.js",
      "src/types.ts",
      "src/use-types.ts",
      "src/use-str.js",
      ...cycleFiles,
    ];
    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.nodes.length).toBeGreaterThan(5);

    await fs.writeFile(path.join(tempDir, "main.go"), "package main\nimport \"fmt\"\nfunc main() { fmt.Println(1) }\n");
    const goGraph = await analyzeDependencyGraph(["main.go"], tempDir);
    expect(goGraph.nodes.length).toBeGreaterThan(0);
  });

  it("parses malformed and commented import syntax", () => {
    extractJsImports('import { foo as } from "./x.js";\nimport {\n');
    extractJsImports('export { foo as } from "./x.js";\nexport * from');
    extractJsImports('const x = require("./unterminated');
    extractJsImports('import type { A as } from "./t";\nimport foo, { bar, bar } from "./m";');
    extractPythonImports("from . import *\nfrom ..pkg import (\n  a as b,\n)\nimport os.path as osp\n");
    extractPythonImports("from pkg import (\n");
    extractGoImports('package main\n// import "skip"\n/* import "block" */\nimport (\n  "fmt"\n  alias `example.com/raw`\n  _ "embed"\n)\nimport "unterminated\n');
    extractGoImports('package main\nimport "fmt\\n"\n');
    expect(pythonModuleName("__init__.py")).toBe("");
    const index = indexPythonModules(["os.py", "json.py", "loose.py", "dup.py", "pkg/dup.py"]);
    expect(resolvePythonImport("app.py", { module: "loose", level: 0 }, index).kind).toBeTruthy();
    expect(resolvePythonImport("app.py", { module: "os", level: 0 }, index).kind).toBeTruthy();
    expect(resolvePythonImport("pkg/mod.py", { module: "", level: 1 }, index).kind).toBeTruthy();
    expect(goPackageDir("fmt", "", ".")).toBeNull();
  });

  it("tokenizes destructuring, import assignments, and JSONC comments", () => {
    const sources = [
      "const { a, b: c } = obj;\nlet [d, e] = arr;",
      "import Foo = require('foo');\nimport type Bar = require('bar');",
      "export { a, b as c } from './m';",
      "function* gen() { yield 1; }",
      "const s = 'a\\'b';\nconst t = `x\\${y}`;",
      "const r = /foo\\/bar/;",
      "type Pair<T> = { a: T };\ninterface Box { n: number }",
      "const view = <Foo bar={1} />;",
      "enum E { A = 1 }",
      "namespace N { export const x = 1; }",
    ];
    for (const source of sources) {
      expect(tokenize(source).length).toBeGreaterThan(0);
      usageByName(source, { jsx: true });
      declaredKinds(source);
    }
    expect(parseJsonc("{\n  \"a\": 1 // trailing\n}")).toBeTruthy();
    expect(parseJsonc("/* head */ { \"a\": [1, 2] }")).toBeTruthy();
    classifyDocOnlyCandidate("declare const X: string;\ninterface A { n: number }\ntype B = string;\n");
    classifyDocOnlyCandidate("import { type A, b } from './m';\nexport { type A };\n");
    classifyDocOnlyCandidate("export * from './m';\n");
    classifyDocOnlyCandidate("import './side.js';\nconst x = 1;\n");
  });

  it("parses Java and C# declarations, comments, and manifests", () => {
    expect(isJavaFile("App.java")).toBe(true);
    expect(isCSharpFile("App.cs")).toBe(true);
    expect(isJavaMetadataFile("package-info.java")).toBe(true);
    expect(isGeneratedCSharpFile("obj/Debug/App.g.cs")).toBe(true);
    expect(isJavaStdlib("java.util.List")).toBe(true);
    expect(isCSharpStdlib("System.Collections.Generic")).toBe(true);
    stripCLike("class A { /* c */ char x = '\\''; String s = \"hi\"; }\n", "java");
    stripCLike("#if DEBUG\nclass A { char x = '\\''; }\n#endif\n", "csharp");
    parseJavaFile("package com.acme;\nimport java.util.List;\nimport static java.lang.Math.max;\npublic class App {}\n");
    parseCSharpFile("using System;\nusing Alias = System.Text;\nnamespace Acme { public class App {} }\n");
    parseCSharpFile("global using System.Linq;\nfile class Hidden {}\n");
    parseJavaBuildGroups("<project><groupId>com.acme</groupId></project>");
    parseMsBuildProject('<Project><ItemGroup><PackageReference Include="Newtonsoft.Json" /></ItemGroup></Project>');
  });
});
