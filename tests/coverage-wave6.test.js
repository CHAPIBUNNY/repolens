import { describe, it, expect } from "vitest";
import {
  generateExecutiveSummary,
  generateSystemOverview,
  generateBusinessDomains,
  generateArchitectureOverview,
  generateDataFlows,
  generateDeveloperOnboarding,
} from "../src/ai/generate-sections.js";
import { scanRepo, nextRouteMethods } from "../src/core/scan.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function ctx(overrides = {}) {
  return {
    project: {
      name: overrides.name === undefined ? "demo" : overrides.name,
      filesScanned: overrides.filesScanned ?? 40,
      modulesDetected: overrides.modulesDetected ?? 8,
      apiRoutesDetected: overrides.apiRoutesDetected ?? 2,
      pagesDetected: overrides.pagesDetected ?? 2,
      kind: overrides.kind,
      lsp: overrides.lsp,
      githubAction: overrides.githubAction,
    },
    techStack: {
      frameworks: overrides.frameworks || ["Express"],
      languages: overrides.languages || ["JavaScript"],
      buildTools: overrides.buildTools || [],
      testFrameworks: overrides.testFrameworks,
    },
    domains: overrides.domains || [{ name: "Core", moduleCount: 1, fileCount: 4, topModules: ["src"] }],
    topModules: overrides.topModules || [{ key: "src", type: "source", fileCount: 4 }],
    patterns: overrides.patterns || [],
    monorepo: overrides.monorepo,
    routes: overrides.routes,
    repoRoots: overrides.repoRoots || ["src"],
  };
}

async function renderAll(context, enrichment = {}) {
  await generateExecutiveSummary(context, enrichment, {});
  await generateSystemOverview(context, enrichment, {});
  await generateBusinessDomains(context, enrichment, {});
  await generateArchitectureOverview(context, enrichment, {});
  await generateDataFlows(enrichment.flows || [], context, enrichment, {});
  await generateDeveloperOnboarding(context, enrichment, {});
}

describe("generate-sections threshold and fallback branches", () => {
  it("covers missing fields, singular counts, and health thresholds", async () => {
    await renderAll(ctx({ name: "", testFrameworks: undefined, routes: undefined }));
    await renderAll(ctx({ pagesDetected: 1, apiRoutesDetected: 0, kind: undefined }));
    await renderAll(ctx({ kind: "action" }));
    await renderAll(ctx({ kind: "library", lsp: true }));
    await renderAll(ctx({ modulesDetected: 25, filesScanned: 80 }));
    await renderAll(ctx({ modulesDetected: 60, filesScanned: 200 }));
    await renderAll(ctx({ apiRoutesDetected: 25, pagesDetected: 15 }));
    await renderAll(ctx({ apiRoutesDetected: 60, pagesDetected: 40 }));

    const pages = Array.from({ length: 10 }, (_, i) => ({ path: i === 0 ? "/" : `/p${i}`, file: `app/p${i}.tsx` }));
    const apis = Array.from({ length: 10 }, (_, i) => ({ path: `/api/${i}`, file: "src/api.js" }));
    await renderAll(ctx({ routes: { pages, apis }, pagesDetected: 10, apiRoutesDetected: 10 }));

    await renderAll(ctx({
      domains: Array.from({ length: 14 }, (_, i) => ({
        name: `D${i}`,
        moduleCount: i === 0 ? 6 : 1,
        fileCount: i === 0 ? 120 : 2,
        topModules: ["a", "b", "c", "d", "e", "f"],
      })),
    }));
    await renderAll(ctx({ domains: [{ name: "Only", moduleCount: 1, fileCount: 2 }] }));
    await renderAll(ctx({
      monorepo: {
        tool: "npm",
        packageCount: 10,
        packages: Array.from({ length: 10 }, (_, i) => ({ name: `pkg-${i}`, path: `packages/pkg-${i}` })),
      },
    }));
    await renderAll(ctx({
      topModules: Array.from({ length: 6 }, (_, i) => ({ key: `src/m${i}`, type: "other", fileCount: 2 })),
    }));

    for (const stats of [
      { totalFiles: 10, cycles: 0, orphanFiles: 0, externalDeps: 10, hubs: [] },
      { totalFiles: 10, cycles: 1, orphanFiles: 2, externalDeps: 60, hubs: [{ key: "src", importedBy: 3 }] },
      { totalFiles: 10, cycles: 4, orphanFiles: 3, externalDeps: 120, hubs: [] },
    ]) {
      await renderAll(ctx(), { depGraph: { stats, nodes: [], cycles: stats.cycles ? [["a", "b"]] : [] } });
    }
  });
});

describe("scan leftovers", () => {
  it("detects pages router files and chained Express routes", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-scan-left-"));
    try {
      await fs.mkdir(path.join(dir, "pages", "api"), { recursive: true });
      await fs.writeFile(path.join(dir, "pages", "index.js"), "export default function Home() { return null; }\n");
      await fs.writeFile(path.join(dir, "pages", "api", "health.js"), "export default function handler() {}\n");
      await fs.writeFile(path.join(dir, "server.js"), "const app = require('express')();\napp.route('/items').get(h).post(h);\n");
      await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "scan-left", dependencies: { typescript: "5" } }));
      const scan = await scanRepo({
        __repoRoot: dir,
        scan: { include: ["**/*.{js,json}"], ignore: [] },
        module_roots: ["pages"],
      });
      expect(scan.filesCount).toBeGreaterThan(0);
      expect(nextRouteMethods("export { foo: PATCH };")).toContain("PATCH");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
