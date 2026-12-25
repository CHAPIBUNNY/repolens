import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyzeDependencyGraph } from "../src/analyzers/dependency-graph.js";
import { scanRepo } from "../src/core/scan.js";

describe("dependency graph and scan fixtures", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("analyzes JS, TS, Python, Go, and workspace imports", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-graph-rich-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.mkdir(path.join(tempDir, "packages", "core"), { recursive: true });
    await fs.mkdir(path.join(tempDir, "pkg"));
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "root",
      workspaces: ["packages/*"],
      dependencies: { lodash: "4.0.0" },
    }));
    await fs.writeFile(path.join(tempDir, "packages", "core", "package.json"), JSON.stringify({
      name: "@demo/core",
      main: "index.js",
      exports: { ".": "./index.js", "./util": "./util.js" },
    }));
    await fs.writeFile(path.join(tempDir, "packages", "core", "index.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, "packages", "core", "util.js"), "export const u = 2;\n");
    await fs.writeFile(path.join(tempDir, "src", "a.js"), 'import core from "@demo/core";\nimport util from "@demo/core/util";\nimport lodash from "lodash";\nimport { b } from "./b.js";\nexport const a = b + core + util + lodash;\n');
    await fs.writeFile(path.join(tempDir, "src", "b.js"), 'import { a } from "./a.js";\nexport const b = 1;\n');
    await fs.writeFile(path.join(tempDir, "src", "types.ts"), 'import type { User } from "./user";\nexport type Id = string;\n');
    await fs.writeFile(path.join(tempDir, "src", "user.ts"), "export interface User { id: string }\n");
    await fs.writeFile(path.join(tempDir, "pkg", "__init__.py"), "");
    await fs.writeFile(path.join(tempDir, "pkg", "mod.py"), "from . import util\nimport os\n");
    await fs.writeFile(path.join(tempDir, "pkg", "util.py"), "VALUE = 1\n");
    await fs.writeFile(path.join(tempDir, "go.mod"), "module example.com/demo\n");
    await fs.writeFile(path.join(tempDir, "main.go"), 'package main\nimport "example.com/demo/pkg"\nfunc main() {}\n');
    await fs.mkdir(path.join(tempDir, "pkggo"));
    await fs.writeFile(path.join(tempDir, "pkggo", "lib.go"), "package pkggo\n");

    const files = [
      "src/a.js", "src/b.js", "src/types.ts", "src/user.ts",
      "packages/core/index.js", "packages/core/util.js",
      "pkg/__init__.py", "pkg/mod.py", "pkg/util.py",
      "main.go", "pkggo/lib.go",
    ];
    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.nodes.length).toBeGreaterThan(3);
    expect(graph.edges.length).toBeGreaterThan(0);
  });

  it("scans a TypeScript-only package with no source files", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-scan-ts-"));
    await fs.writeFile(path.join(tempDir, "package.json"), JSON.stringify({
      name: "types-only",
      dependencies: { typescript: "5.0.0" },
    }));
    const scan = await scanRepo({
      __repoRoot: tempDir,
      scan: { include: ["src/**/*.ts"], ignore: [] },
      module_roots: ["src"],
    });
    expect(scan.filesCount).toBe(0);
  });
});
