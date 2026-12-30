// Weekly gap test 2026-12-30: published 1.22.0 on starlight, starlette,
// ollama, eShop, and okhttp.
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { detectRepoLanguages } from "../src/core/languages.js";
import { answerDeterministic } from "../src/ask/answer.js";
import { describeOnboardingModule } from "../src/ai/generate-sections.js";
import { inferDomain, moduleEvidence, routesParsedForFiles } from "../src/analyzers/domain-inference.js";
import { renderCodeHealth } from "../src/renderers/renderAnalysis.js";
import { renderApiSurface, renderModuleCatalog } from "../src/renderers/render.js";
import { generateExecutiveSummary } from "../src/ai/generate-sections.js";

const temps = [];

afterEach(async () => {
  while (temps.length) {
    const dir = temps.pop();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function tempRepo() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-gap-1230-"));
  temps.push(dir);
  return dir;
}

async function write(root, rel, text) {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
}

const partialKotlin = {
  status: "partial",
  analyzedBase: 3,
  totalBase: 342,
  productBased: true,
  share: 3 / 342,
  badgeShare: 3 / 342,
  unanalyzedLanguages: [{ label: "Kotlin", files: 339 }],
};

describe("2026-12-30 gap test regressions", () => {
  it("names the Kotlin gap on ask cycle, hub, orphan, and risk answers", () => {
    const facts = {
      cycles: [],
      hubs: [],
      orphans: [{ key: "Sample.java", file: "Sample.java", module: "samples" }],
      health: [],
      modules: [],
      nodes: [],
      edges: [],
      coverage: partialKotlin,
      softCycles: { typeOnly: 0, deferred: 0, samples: [] },
    };
    const cycles = answerDeterministic("what cycles are there?", facts);
    expect(cycles.answer).toMatch(/lists no cycles/);
    expect(cycles.answer).toMatch(/Kotlin/);
    expect(cycles.answer).toMatch(/not a claim about unanalyzed files/);

    const hubs = answerDeterministic("what are the hubs?", facts);
    expect(hubs.answer).toMatch(/lists no hubs/);
    expect(hubs.answer).toMatch(/Kotlin/);

    const orphans = answerDeterministic("which files are orphans?", facts);
    expect(orphans.answer).toMatch(/Sample\.java/);
    expect(orphans.answer).toMatch(/Kotlin/);

    const risk = answerDeterministic("which modules are riskiest?", facts);
    expect(risk.answer).toMatch(/cannot rank risk/);
    expect(risk.answer).toMatch(/Kotlin/);

    const ranked = answerDeterministic("which modules are riskiest?", {
      ...facts,
      health: [{ file: "Sample.java", score: 70, grade: "B" }],
    });
    expect(ranked.answer).toMatch(/Sample\.java has health score 70/);
    expect(ranked.answer).toMatch(/Kotlin/);
  });

  it("does not treat .API as a file extension or match hook and entity inside other words", () => {
    expect(describeOnboardingModule("src/Identity.API")).toBe("API module");
    expect(describeOnboardingModule("src/Identity.API")).not.toMatch(/Data models/);
    expect(describeOnboardingModule("src/Webhooks.API")).toBe("API module");
    expect(describeOnboardingModule("src/Webhooks.API")).not.toMatch(/hooks/i);
    expect(describeOnboardingModule("src/hooks")).toBe("Custom hooks and shared state logic");
    expect(describeOnboardingModule("src/models")).toBe("Data models and schemas");
    expect(describeOnboardingModule("src/api")).toBe("Public library API");
  });

  it("does not claim a C# API module has no HTTP routes", () => {
    const evidence = moduleEvidence("src/Identity.API", {
      nodes: [
        { key: "src/Identity.API/Program.cs", file: "src/Identity.API/Program.cs", externalImports: ["Microsoft.AspNetCore.Builder"] },
      ],
    });
    expect(evidence.routesParsed).toBe(false);
    const domain = inferDomain("src/Identity.API", [], evidence);
    expect(domain.description).toMatch(/not a claim that the module has no HTTP routes/);
    expect(domain.description).not.toMatch(/no HTTP routes detected/);

    const catalog = renderModuleCatalog(
      { project: { name: "eshop" } },
      {
        modules: [{ key: "src/Identity.API", fileCount: 3 }],
        _files: ["src/Identity.API/Program.cs", "src/Identity.API/wwwroot/js/site.js"],
        metadata: { frameworks: [] },
        api: [],
      },
      {},
      {
        nodes: [
          { key: "src/Identity.API/Program.cs", file: "src/Identity.API/Program.cs", imports: [], importedBy: [], externalImports: ["Microsoft.AspNetCore.Builder"] },
        ],
      },
    );
    expect(catalog).toMatch(/API module/);
    expect(catalog).not.toMatch(/Public library API/);
  });

  it("labels a Kotlin tree as Kotlin on the scan line", async () => {
    const root = await tempRepo();
    await write(root, "settings.gradle.kts", "rootProject.name = \"okhttp\"\n");
    await write(root, "src/main/kotlin/OkHttp.kt", "package okhttp3\nclass OkHttp\n");
    await write(root, "src/main/java/Get.java", "package okhttp3.recipes;\nclass Get {}\n");
    const detected = await detectRepoLanguages(root);
    const labels = detected.languages.map((lang) => lang.label).join(", ");
    expect(labels).toMatch(/Kotlin/);
    expect(detected.languages.map((lang) => lang.label)).not.toEqual(["Java"]);

    const javaRoot = await tempRepo();
    await write(javaRoot, "build.gradle.kts", "plugins { java }\n");
    await write(javaRoot, "src/main/java/com/acme/App.java", "package com.acme;\nclass App {}\n");
    const javaDetected = await detectRepoLanguages(javaRoot);
    expect(javaDetected.languages.map((lang) => lang.label).join(", ")).toBe("Java");
    expect(javaDetected.languages.map((lang) => lang.label).join(", ")).not.toMatch(/Kotlin/);
  });

  it("does not treat a JS helper beside Kotlin or Rust as parsed HTTP routes", () => {
    expect(routesParsedForFiles(["src/api/routes.ts"])).toBe(true);
    expect(routesParsedForFiles(["src/api/Helper.kt", "src/api/routes.ts"])).toBe(false);
    expect(routesParsedForFiles(["src/api/lib.rs", "web/app.js"])).toBe(false);
  });

  it("does not tell a partial Kotlin repo to fix scan.include on an empty health page", () => {
    const md = renderCodeHealth({
      modules: [],
      coverage: partialKotlin,
      summary: "No source files analyzed.",
      stats: { totalFiles: 0, avgScore: null, avgComplexity: 0, gradeDistribution: { A: 0, B: 0, C: 0, D: 0, F: 0 } },
      hotspots: [],
      topComplexFunctions: [],
    });
    expect(md).toMatch(/Partial coverage/);
    expect(md).toMatch(/Kotlin/);
    expect(md).not.toMatch(/scan\.include/);
  });

  it("does not print a repository health score when analyzed files are below the badge share", async () => {
    const md = await generateExecutiveSummary(
      {
        project: { name: "okhttp", modulesDetected: 1, filesScanned: 11, pagesDetected: 0, apiRoutesDetected: 0 },
        techStack: { languages: ["Kotlin", "Java"], frameworks: [], buildTools: [], testFrameworks: ["JUnit"] },
        modules: [{ key: "okhttp", fileCount: 10 }],
        domains: [],
        patterns: [],
        topModules: [],
      },
      {
        depGraph: {
          stats: { totalFiles: 11, totalEdges: 3, externalDeps: 8, cycles: 0, orphanFiles: 6, hubs: [] },
          coverage: partialKotlin,
        },
        flows: [],
      },
      { ai: { enabled: false } },
    );
    expect(md).toMatch(/Overall Health: not scored/);
    expect(md).not.toMatch(/Overall Health: .*80\/100/);
  });

  it("says unparsed languages are not a claim that a C# app has no routes", () => {
    const md = renderApiSurface(
      { project: { name: "eshop" } },
      { api: [], pages: [], externalApis: [], metadata: {} },
    );
    expect(md).toMatch(/C# routes are not parsed/);
    expect(md).toMatch(/not a claim that those projects have none/);
  });
});
