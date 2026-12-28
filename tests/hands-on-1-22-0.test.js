import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo } from "../src/core/scan.js";
import { detectRepoLanguages } from "../src/core/languages.js";
import { generateDocumentSet } from "../src/docs/generate-doc-set.js";

const temps = [];

afterEach(async () => {
  while (temps.length) {
    await fs.rm(temps.pop(), { recursive: true, force: true });
  }
});

async function tempRepo(prefix) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

describe("hands-on 1.22.0 accuracy", () => {
  it("does not treat a test-only Express devDependency as the product framework", async () => {
    const dir = await tempRepo("repolens-ky-express-");
    await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({
      name: "ky",
      type: "module",
      exports: "./source/index.ts",
      devDependencies: { express: "^5.0.0", ava: "^6.0.0", typescript: "^5.0.0" },
    }));
    await fs.mkdir(path.join(dir, "source"));
    await fs.writeFile(path.join(dir, "source", "index.ts"), "export const ky = 1;\n");
    const scan = await scanRepo({
      __repoRoot: dir,
      scan: { include: ["**/*.{ts,js}"], ignore: [] },
      module_roots: ["source"],
      project: { name: "ky" },
    });
    expect(scan.metadata.frameworks || []).not.toContain("Express");
    expect(scan.metadata.testFrameworks || []).toContain("Ava");
  });

  it("keeps a runtime Express dependency as a framework", async () => {
    const dir = await tempRepo("repolens-express-runtime-");
    await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({
      name: "api",
      dependencies: { express: "^5.0.0" },
    }));
    await fs.mkdir(path.join(dir, "src"));
    await fs.writeFile(path.join(dir, "src", "index.js"), "export const n = 1;\n");
    const scan = await scanRepo({
      __repoRoot: dir,
      scan: { include: ["**/*.js"], ignore: [] },
      module_roots: ["src"],
      project: { name: "api" },
    });
    expect(scan.metadata.frameworks || []).toContain("Express");
  });

  it("adds the repository root as a module root when Go sources sit beside doc/", async () => {
    const dir = await tempRepo("repolens-cobra-root-");
    await fs.writeFile(path.join(dir, "go.mod"), "module example.com/cobra\n\ngo 1.22\n");
    await fs.writeFile(path.join(dir, "command.go"), "package cobra\n");
    await fs.mkdir(path.join(dir, "doc"));
    await fs.writeFile(path.join(dir, "doc", "md_docs.go"), "package doc\n");
    const detected = await detectRepoLanguages(dir);
    expect(detected.moduleRoots).toContain(".");
    expect(detected.moduleRoots).toContain("doc");
  });

  it("describes a test layer as tests, not supporting application functionality", async () => {
    const dir = await tempRepo("repolens-click-layer-");
    await fs.writeFile(path.join(dir, "pyproject.toml"), "[project]\nname = 'click'\n");
    await fs.mkdir(path.join(dir, "src", "click"), { recursive: true });
    await fs.writeFile(path.join(dir, "src", "click", "core.py"), "VALUE = 1\n");
    await fs.mkdir(path.join(dir, "tests"));
    await fs.writeFile(path.join(dir, "tests", "test_core.py"), "def test_ok():\n    assert True\n");
    const cfg = {
      __repoRoot: dir,
      configVersion: 1,
      project: { name: "click" },
      publishers: ["markdown"],
      scan: { include: ["**/*.py"], ignore: [] },
      module_roots: ["src", "tests"],
      outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
      documentation: { output_dir: ".repolens", include_artifacts: false, sections: ["system_overview"] },
      ai: { enabled: false, mode: "off" },
    };
    const scan = await scanRepo(cfg);
    const docs = await generateDocumentSet(scan, cfg, null);
    const overview = docs.documents.find((doc) => doc.key === "system_overview");
    expect(overview.content).toContain("Automated tests and fixtures");
    expect(overview.content).not.toMatch(/\| \*\*test\*\* \|.*Supporting application functionality/);
  });

  it("does not call a test module an orchestrator", async () => {
    const { describeModuleDepRole, computeModuleLevelMetrics } = await import("../src/analyzers/context-builder.js");
    const metrics = new Map([["test", {
      fanIn: 0,
      fanOut: 5,
      productFanIn: 0,
      isHub: false,
      isOrphan: false,
      isLeaf: false,
      isOrchestrator: true,
      internalEdges: 0,
    }]]);
    expect(describeModuleDepRole("test", metrics)).toBe(null);
    expect(describeModuleDepRole("src/app", metrics)).toBe(null);
    const product = new Map([["src/app", {
      fanIn: 0,
      fanOut: 5,
      productFanIn: 0,
      isHub: false,
      isOrphan: false,
      isLeaf: false,
      isOrchestrator: true,
      internalEdges: 0,
    }]]);
    expect(describeModuleDepRole("src/app", product)).toMatch(/Orchestrator/);
    void computeModuleLevelMetrics;
  });
});
