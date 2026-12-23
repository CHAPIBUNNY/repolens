// Weekly gap test 2026-12-23: published 1.21.0 on solid, sqlmodel, fzf,
// FluentValidation, and swift-argument-parser.
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo } from "../src/core/scan.js";
import { detectRepoLanguages } from "../src/core/languages.js";
import { isDefaultDevArtifact } from "../src/core/scan-defaults.js";
import { isDevArtifactPath } from "../src/utils/path-roles.js";
import { listScoreFiles, scoreRepository } from "../src/badge.js";
import { answerDeterministic } from "../src/ask/answer.js";
import { loadRepositoryFacts } from "../src/ask/facts.js";
import { describeOnboardingModule } from "../src/ai/generate-sections.js";
import { analyzeCrossRepo } from "../src/cross-repo/analyze.js";
import { generateDeveloperOnboarding } from "../src/ai/generate-sections.js";
import { buildAIContext } from "../src/analyzers/context-builder.js";

const temps = [];

afterEach(async () => {
  while (temps.length) {
    const dir = temps.pop();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function tempRepo() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-gap-1223-"));
  temps.push(dir);
  return dir;
}

async function write(root, rel, text) {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
}

function scanConfig(root, include) {
  return {
    __repoRoot: root,
    scan: { include, ignore: ["**/node_modules/**"] },
    module_roots: ["."],
  };
}

describe("2026-12-23 gap test regressions", () => {
  it("does not treat a fastapi GitHub URL as the FastAPI framework", async () => {
    const root = await tempRepo();
    await write(root, "pyproject.toml", [
      "[project]",
      'name = "sqlmodel"',
      'dependencies = ["SQLAlchemy >=2.0.14", "pydantic>=2.11.0"]',
      "[project.urls]",
      'Homepage = "https://github.com/fastapi/sqlmodel"',
      "",
    ].join("\n"));
    await write(root, "sqlmodel/main.py", "class SQLModel:\n    pass\n");
    const scan = await scanRepo(scanConfig(root, ["**/*.py"]));
    expect(scan.metadata.frameworks).not.toContain("FastAPI");
  });

  it("does not treat a fastapi test dependency as the product framework", async () => {
    const root = await tempRepo();
    await write(root, "pyproject.toml", [
      "[project]",
      'name = "sqlmodel"',
      'dependencies = ["pydantic>=2.11.0"]',
      "[dependency-groups]",
      'tests = ["fastapi >=0.128.0", "pytest >=7.0.1"]',
      "",
    ].join("\n"));
    await write(root, "sqlmodel/main.py", "class SQLModel:\n    pass\n");
    const scan = await scanRepo(scanConfig(root, ["**/*.py"]));
    expect(scan.metadata.frameworks).not.toContain("FastAPI");
    expect(scan.metadata.testFrameworks).toContain("pytest");
  });

  it("still reads FastAPI from a declared dependency", async () => {
    const root = await tempRepo();
    await write(root, "pyproject.toml", [
      "[project]",
      'dependencies = ["fastapi[standard]>=0.1"]',
      "",
    ].join("\n"));
    await write(root, "app/main.py", "def main():\n    return 1\n");
    const scan = await scanRepo(scanConfig(root, ["**/*.py"]));
    expect(scan.metadata.frameworks).toContain("FastAPI");
  });

  it("reads FastAPI from environment markers, direct references, and commented TOML headers", async () => {
    const root = await tempRepo();
    await write(root, "pyproject.toml", [
      "[project] # package metadata",
      'dependencies = ["fastapi; python_version >= \'3.10\'"]',
      "[project.optional-dependencies]",
      'tests = ["flask"]',
      "",
    ].join("\n"));
    await write(root, "app/main.py", "def main():\n    return 1\n");
    const scan = await scanRepo(scanConfig(root, ["**/*.py"]));
    expect(scan.metadata.frameworks).toContain("FastAPI");
    expect(scan.metadata.frameworks).not.toContain("Flask");

    const reqRoot = await tempRepo();
    await write(reqRoot, "requirements.txt", "fastapi @ https://example.com/fastapi.whl\n");
    await write(reqRoot, "app.py", "x = 1\n");
    const reqScan = await scanRepo(scanConfig(reqRoot, ["**/*.py"]));
    expect(reqScan.metadata.frameworks).toContain("FastAPI");
  });

  it("answers Go file imports from the file node's own import list", () => {
    const result = answerDeterministic("what does main.go import", {
      nodes: [
        { key: "main.go", file: "main.go", imports: ["src", "src/protector"], importedBy: [], externalImports: [] },
        {
          key: ".",
          file: ".",
          goPackage: true,
          goImportPath: "github.com/junegunn/fzf",
          imports: ["src", "src/protector"],
          importedBy: [],
          externalImports: [],
        },
        { key: "src", file: "src", goPackage: true, goImportPath: "github.com/junegunn/fzf/src", imports: [], importedBy: ["."], externalImports: [] },
        { key: "src/protector", file: "src/protector", goPackage: true, goImportPath: "github.com/junegunn/fzf/src/protector", imports: [], importedBy: ["."], externalImports: [] },
      ],
      edges: [
        { from: ".", to: "src", fromFile: ".", toFile: "src" },
        { from: ".", to: "src/protector", fromFile: ".", toFile: "src/protector" },
      ],
      modules: [{ key: "fzf", fileCount: 1 }],
      cycles: [],
      hubs: [],
    });
    expect(result.answer).not.toMatch(/no imports/);
    expect(result.answer).toMatch(/main\.go imports github\.com\/junegunn\/fzf\/src/);
    expect(result.answer).toMatch(/src\/protector/);

    const externalOnly = answerDeterministic("what does src/proxy.go import", {
      nodes: [
        { key: "src/proxy.go", file: "src/proxy.go", imports: [], importedBy: [], externalImports: ["github.com/gdamore/tcell/v2"] },
        { key: "src/core.go", file: "src/core.go", imports: ["src/util"], importedBy: [], externalImports: [] },
        {
          key: "src",
          file: "src",
          goPackage: true,
          goImportPath: "github.com/junegunn/fzf/src",
          imports: ["src/util"],
          importedBy: ["."],
          externalImports: [],
        },
      ],
      edges: [{ from: "src", to: "src/util", fromFile: "src", toFile: "src/util" }],
      modules: [{ key: "src", fileCount: 2 }],
      cycles: [],
      hubs: [],
    });
    expect(externalOnly.answer).toMatch(/github.com\/gdamore\/tcell\/v2/);
    expect(externalOnly.answer).not.toMatch(/src\/util/);
    expect(externalOnly.answer).not.toMatch(/no imports/);
  });

  it("skips a top-level tutorial tree in the badge walk and keeps docs_src/tutorial", async () => {
    const root = await tempRepo();
    await write(root, "sqlmodel/main.py", "x = 1\n");
    await write(root, "tutorial/skip.py", "x = 1\n");
    await write(root, "docs_src/tutorial/keep.py", "x = 1\n");
    const walked = await listScoreFiles(root);
    expect(walked.files).toContain("sqlmodel/main.py");
    expect(walked.files).toContain("docs_src/tutorial/keep.py");
    expect(walked.files).not.toContain("tutorial/skip.py");
    expect(isDefaultDevArtifact("tutorial/skip.py")).toBe(true);
    expect(isDefaultDevArtifact("docs_src/tutorial/keep.py")).toBe(false);
    expect(isDevArtifactPath("docs_src/tutorial/keep.py")).toBe(false);

    await write(root, "src/main/java/org/acme/tutorial/App.java", "package org.acme.tutorial;\nclass App {}\n");
    const javaWalk = await listScoreFiles(root);
    expect(javaWalk.files).toContain("src/main/java/org/acme/tutorial/App.java");
  });

  it("does not describe changelog-authors as authentication", () => {
    expect(describeOnboardingModule("Tools/changelog-authors")).not.toMatch(/Authentication/i);
    expect(describeOnboardingModule("src/auth")).toMatch(/Authentication/i);
  });

  it("labels TypeScript when the tree is .ts, and does not list C from CMakeLists alone", async () => {
    const tsRoot = await tempRepo();
    await write(tsRoot, "package.json", '{"name":"solid-js"}\n');
    await write(tsRoot, "tsconfig.json", "{}\n");
    await write(tsRoot, "packages/solid/src/index.ts", "export const n = 1;\n");
    const ts = await detectRepoLanguages(tsRoot);
    expect(ts.languages.map((lang) => lang.label).join(", ")).toMatch(/TypeScript/);
    expect(ts.languages.map((lang) => lang.label)).not.toContain("JavaScript");

    const cmakeRoot = await tempRepo();
    await write(cmakeRoot, "Package.swift", "// swift-tools-version:6.0\n");
    await write(cmakeRoot, "CMakeLists.txt", "cmake_minimum_required(VERSION 3.16)\n");
    await write(cmakeRoot, "Sources/ArgumentParser/Parsable.swift", "public struct Parsable {}\n");
    const cmake = await detectRepoLanguages(cmakeRoot);
    expect(cmake.languages.map((lang) => lang.id)).toEqual(["swift"]);
    expect(cmake.languages.map((lang) => lang.label)).not.toContain("C");

    const mavenRoot = await tempRepo();
    await write(mavenRoot, "pom.xml", "<project></project>\n");
    await write(mavenRoot, "src/main/java/com/acme/App.java", "package com.acme;\nclass App {}\n");
    const maven = await detectRepoLanguages(mavenRoot);
    expect(maven.languages.map((lang) => lang.id)).toContain("java");
  });

  it("mentions type-only cycles even when runtime cycles exist", () => {
    const result = answerDeterministic("what cycles are there?", {
      cycles: [{ path: ["a", "b", "a"], edges: ["a -> b", "b -> a"] }],
      modules: [],
      nodes: [
        { key: "a", file: "a.ts", imports: ["b"], importedBy: ["b"], externalImports: [] },
        { key: "b", file: "b.ts", imports: ["a"], importedBy: ["a"], externalImports: [] },
      ],
      edges: [
        { from: "a", to: "b", fromFile: "a.ts", toFile: "b.ts" },
        { from: "b", to: "a", fromFile: "b.ts", toFile: "a.ts" },
      ],
      softCycles: {
        typeOnly: 23,
        deferred: 0,
        samples: [{ kind: "type-only", path: ["types", "scheduler", "types"] }],
      },
    });
    expect(result.answer).toMatch(/Cycle:/);
    expect(result.answer).toMatch(/23 type-only cycle/);
  });

  it("names an existing shell folder instead of claiming it is missing", () => {
    const result = answerDeterministic("where is shell", {
      nodes: [],
      modules: [],
      layoutDirs: ["shell", "plugin", "man"],
      cycles: [],
      hubs: [],
    });
    expect(result.answer).toMatch(/shell\/ is a repository folder/);
    expect(result.answer).not.toMatch(/No module or file/);
  });

  it("uses the same health inputs as the badge for ask facts", async () => {
    const root = await tempRepo();
    await write(root, "src/index.js", "export function main() { return 1; }\n");
    await write(root, "src/hot.js", "export function hot(x) {\n  if (x) { document.body.innerHTML = x; }\n  return x;\n}\n");
    const facts = await loadRepositoryFacts(root, scanConfig(root, ["**/*.js"]));
    const badge = await scoreRepository(root);
    const askAvg = facts.facts.health.length
      ? Math.round(facts.facts.health.reduce((sum, row) => sum + row.score, 0) / facts.facts.health.length)
      : null;
    expect(badge.health.stats.avgScore).toBe(askAvg);
  });

  it("records Go tests and fzf layout folders on the scan", async () => {
    const root = await tempRepo();
    await write(root, "go.mod", "module github.com/junegunn/fzf\n\ngo 1.23.0\n");
    await write(root, "main.go", "package main\nimport fzf \"github.com/junegunn/fzf/src\"\nfunc main() { fzf.Run() }\n");
    await write(root, "src/core.go", "package fzf\nfunc Run() {}\n");
    await write(root, "src/core_test.go", "package fzf\nfunc TestRun(t *testing.T) {}\n");
    await write(root, "shell/key-bindings.bash", "# bash\n");
    await write(root, "plugin/fzf.vim", "\" vim\n");
    await fs.mkdir(path.join(root, "man"));
    const scan = await scanRepo({
      __repoRoot: root,
      scan: { include: ["**/*.go"], ignore: [] },
      module_roots: ["src"],
    });
    expect(scan.metadata.testFrameworks).toContain("Go test");
    expect(scan.metadata.layoutDirs).toEqual(expect.arrayContaining(["shell", "plugin", "man"]));
    const context = buildAIContext(scan, { project: { name: "fzf" }, module_roots: ["src"], __repoRoot: root });
    expect(context.repoRoots).toEqual(expect.arrayContaining(["src", "shell", "plugin", "man"]));
    const onboarding = await generateDeveloperOnboarding(context, {}, { __repoRoot: root });
    expect(onboarding).toContain("`shell`");
    expect(onboarding).toContain("Go test");
  });

  it("starts sqlmodel onboarding at the library package, not docs_src", async () => {
    const root = await tempRepo();
    await write(root, "pyproject.toml", '[project]\nname = "sqlmodel"\ndependencies = ["pydantic"]\n');
    await write(root, "sqlmodel/main.py", "class SQLModel:\n    pass\n");
    await write(root, "docs_src/advanced/datetime/tutorial001.py", "from sqlmodel import SQLModel\n");
    const scan = await scanRepo({
      __repoRoot: root,
      scan: { include: ["**/*.py"], ignore: [] },
      module_roots: ["sqlmodel", "docs_src"],
    });
    const context = buildAIContext(scan, { project: { name: "sqlmodel" }, module_roots: ["sqlmodel", "docs_src"], __repoRoot: root });
    const onboarding = await generateDeveloperOnboarding(context, {}, { __repoRoot: root });
    expect(onboarding).toMatch(/sqlmodel/);
    const begin = onboarding.split("### Where to Begin")[1] || "";
    expect(begin.indexOf("sqlmodel")).toBeGreaterThanOrEqual(0);
    if (begin.includes("docs_src/advanced")) {
      expect(begin.indexOf("`sqlmodel")).toBeLessThan(begin.indexOf("docs_src/advanced"));
    }
  });

  it("keeps cross-repo health aligned with badge scoring inputs", async () => {
    const a = await tempRepo();
    const b = await tempRepo();
    await write(a, "src/index.js", "export const a = 1;\n");
    await write(b, "src/index.js", "export const b = 1;\n");
    const report = await analyzeCrossRepo([a, b]);
    const badge = await scoreRepository(a);
    expect(report.repositories[0].health.avgScore).toBe(badge.health.stats.avgScore);
  });
});
