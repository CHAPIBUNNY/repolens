// Review follow-ups on 1.20.1: module fallback, security languages, cycle citations.
import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { answerDeterministic } from "../src/ask/answer.js";
import { analyzeSecurityPatterns } from "../src/analyzers/security-patterns.js";
import { renderSecurityHotspots } from "../src/renderers/renderAnalysis.js";

const attrGraph = {
  modules: [
    { key: "src/attr", fileCount: 1 },
    { key: "src/shared", fileCount: 1 },
    { key: "src/attrs", fileCount: 1 },
  ],
  nodes: [
    {
      key: "src/attr/a.py",
      file: "src/attr/a.py",
      imports: ["src/shared/b.py"],
      importedBy: [],
      externalImports: [],
    },
    {
      key: "src/shared/b.py",
      file: "src/shared/b.py",
      imports: [],
      importedBy: ["src/attr/a.py"],
      externalImports: [],
    },
  ],
  edges: [{
    from: "src/attr/a.py",
    to: "src/shared/b.py",
    fromFile: "src/attr/a.py",
    toFile: "src/shared/b.py",
  }],
  cycles: [],
  hubs: [],
  orphans: [],
  health: [],
  externalDeps: [],
  moduleForFile: (file) => {
    const text = String(file);
    if (text === "src/attr" || text.startsWith("src/attr/")) return "src/attr";
    if (text === "src/attrs" || text.startsWith("src/attrs/")) return "src/attrs";
    if (text === "src/shared" || text.startsWith("src/shared/")) return "src/shared";
    return undefined;
  },
};

describe("1.20.2 review fixes", () => {
  it("does not treat a module key as a file with no imports", () => {
    const imports = answerDeterministic("what does src/attr import", attrGraph);
    expect(imports.answer).not.toMatch(/has no imports/);
    expect(imports.answer).toMatch(/No module or file/);

    const dependents = answerDeterministic("who imports src/shared", attrGraph);
    expect(dependents.answer).not.toMatch(/Nothing in the dependency graph imports/);
    expect(dependents.answer).toMatch(/No module or file/);

    const fileImports = answerDeterministic("what does src/attr/a.py import", attrGraph);
    expect(fileImports.answer).toMatch(/src\/shared\/b.py/);
  });

  it("still cites src/attr and src/attrs for where is src", () => {
    const where = answerDeterministic("where is src", attrGraph);
    expect(where.answer).toMatch(/src\/attr/);
    expect(where.answer).toMatch(/src\/attrs/);
    expect(where.answer).not.toMatch(/No module or file/);
  });

  it("cites root type-only cycle files with their extension", () => {
    const answer = answerDeterministic("what cycles are there?", {
      cycles: [],
      modules: [],
      nodes: [
        { key: "a", file: "a.ts", imports: [], importedBy: [], externalImports: [] },
        { key: "b", file: "b.ts", imports: [], importedBy: [], externalImports: [] },
      ],
      edges: [],
      softCycles: {
        typeOnly: 1,
        deferred: 0,
        samples: [{ kind: "type-only", path: ["a", "b", "a"] }],
      },
      moduleForFile: () => undefined,
    });
    expect(answer.answer).toMatch(/type-only/);
    expect(answer.citations.map((item) => item.file).sort()).toEqual(["a.ts", "b.ts"]);
  });

  it("names C++ and Swift when one JavaScript file is scanned", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-sec-1202-"));
    try {
      await fs.mkdir(path.join(root, "src"), { recursive: true });
      await fs.writeFile(path.join(root, "src", "lib.cpp"), "int add(int a, int b) { return a + b; }\n");
      await fs.writeFile(path.join(root, "src", "Main.swift"), "print(1)\n");
      await fs.writeFile(path.join(root, "src", "App.scala"), "object App\n");
      await fs.writeFile(path.join(root, "build.gradle.kts"), "plugins { }\n");
      await fs.writeFile(path.join(root, "src", "app.js"), "export const ready = true;\n");
      const result = await analyzeSecurityPatterns(
        ["src/lib.cpp", "src/Main.swift", "src/App.scala", "build.gradle.kts", "src/app.js"],
        root,
      );
      expect(result.filesScanned).toBe(1);
      expect(result.detected).toBe(false);
      expect(result.otherLanguages).toEqual(expect.arrayContaining(["C++", "Swift", "Scala", "Kotlin"]));
      const page = renderSecurityHotspots(result);
      expect(page).toMatch(/1 scanned JavaScript\/TypeScript source file/);
      expect(page).toMatch(/No security result is implied for/);
      expect(page).toMatch(/C\+\+/);
      expect(page).toMatch(/Swift/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
