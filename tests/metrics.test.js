import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  calculateCoverage,
  calculateHealthScore,
  detectStaleness,
  analyzeQuality,
  trackMetrics,
  calculateSectionCompleteness,
  collectMetrics,
} from "../src/utils/metrics.js";

describe("metrics", () => {
  let tempDir;

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("weights module, API, and page coverage", () => {
    const coverage = calculateCoverage(
      {
        modules: [
          { name: "core", description: "Core", files: ["a.js"] },
          { name: "empty", files: [] },
        ],
        api: [{ method: "GET", path: "/health" }, { path: "/raw" }],
        pages: [{ path: "/", component: "Home" }, { path: "/about" }],
        filesCount: 4,
      },
      {}
    );
    expect(coverage.modules).toBe(50);
    expect(coverage.api).toBe(50);
    expect(coverage.pages).toBe(50);
    expect(coverage.overall).toBe(50);
    expect(coverage.counts.files).toBe(4);
  });

  it("treats missing API and pages as fully covered", () => {
    const coverage = calculateCoverage({ modules: [], api: [], pages: [], filesCount: 0 }, {});
    expect(coverage.api).toBe(100);
    expect(coverage.pages).toBe(100);
    expect(coverage.modules).toBe(0);
  });

  it("scores health from coverage, freshness, quality, and completeness", () => {
    const score = calculateHealthScore({
      coverage: { overall: 80 },
      freshness: { score: 100 },
      quality: { score: 90 },
      sectionCompleteness: { percentage: 50 },
    });
    expect(score).toBe(Math.round(80 * 0.35 + 100 * 0.25 + 90 * 0.25 + 50 * 0.15));
  });

  it("clamps health scores into 0-100", () => {
    expect(calculateHealthScore({
      coverage: { overall: 0 },
      freshness: { score: 0 },
      quality: { score: 0 },
    })).toBe(0);
  });

  it("reports missing docs as stale", async () => {
    const missing = path.join(os.tmpdir(), `repolens-metrics-missing-${Date.now()}`);
    const result = await detectStaleness(missing);
    expect(result.isStale).toBe(true);
    expect(result.score).toBe(0);
  });

  it("reports a docs directory with no markdown as stale", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-empty-"));
    await fs.writeFile(path.join(tempDir, "notes.txt"), "no markdown");
    const result = await detectStaleness(tempDir);
    expect(result.isStale).toBe(true);
    expect(result.files).toEqual([]);
  });

  it("scores freshness from the newest markdown file", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-fresh-"));
    await fs.writeFile(path.join(tempDir, "overview.md"), "# Overview\n");
    const result = await detectStaleness(tempDir, 90);
    expect(result.isStale).toBe(false);
    expect(result.score).toBeGreaterThan(90);
    expect(result.daysSinceUpdate).toBe(0);
  });

  it("treats a markdown mtime slightly ahead of now as zero days old", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-future-"));
    const file = path.join(tempDir, "overview.md");
    await fs.writeFile(file, "# Overview\n");
    const future = new Date(Date.now() + 60_000);
    await fs.utimes(file, future, future);
    const result = await detectStaleness(tempDir, 90);
    expect(result.daysSinceUpdate).toBe(0);
    expect(result.score).toBe(100);
    expect(result.isStale).toBe(false);
  });

  it("flags stale markdown older than the threshold", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-stale-"));
    const file = path.join(tempDir, "old.md");
    await fs.writeFile(file, "# Old\n");
    const past = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);
    await fs.utimes(file, past, past);
    const result = await detectStaleness(tempDir, 90);
    expect(result.isStale).toBe(true);
    expect(result.staleFiles[0].file).toBe("old.md");
  });

  it("lists undocumented modules, APIs, pages, and empty modules", () => {
    const quality = analyzeQuality({
      modules: [
        { name: "undocumented", files: ["a.js"] },
        { name: "empty", files: [] },
      ],
      api: [{ path: "/secret" }],
      pages: [{ path: "/hidden" }],
    }, {});
    expect(quality.issues.map((issue) => issue.type).sort()).toEqual([
      "empty_modules",
      "undocumented_apis",
      "undocumented_modules",
      "undocumented_pages",
    ]);
    expect(quality.score).toBeLessThan(100);
    expect(quality.summary.high).toBe(1);
  });

  it("returns a perfect quality score when everything is documented", () => {
    const quality = analyzeQuality({
      modules: [{ name: "core", description: "Core", files: ["a.js"] }],
      api: [{ method: "GET", path: "/health", handler: "health" }],
      pages: [{ path: "/", description: "Home" }],
    }, {});
    expect(quality.score).toBe(100);
    expect(quality.issues).toEqual([]);
  });

  it("tracks history and reports coverage trends", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-history-"));
    const historyPath = path.join(tempDir, "nested", "metrics-history.json");
    const first = await trackMetrics({
      coverage: { overall: 50, counts: { files: 2, modules: 1 } },
      healthScore: 40,
    }, historyPath);
    expect(first.history).toHaveLength(1);
    expect(first.trends.coverage.direction).toBe("stable");

    const second = await trackMetrics({
      coverage: { overall: 70, counts: { files: 3, modules: 2 } },
      healthScore: 60,
    }, historyPath);
    expect(second.history).toHaveLength(2);
    expect(second.trends.coverage.direction).toBe("up");
    expect(second.trends.healthScore.direction).toBe("up");

    const third = await trackMetrics({
      coverage: { overall: 40, counts: { files: 3, modules: 2 } },
      healthScore: 20,
    }, historyPath);
    expect(third.trends.coverage.direction).toBe("down");
    expect(third.trends.healthScore.direction).toBe("down");
  });

  it("keeps only the last 90 history entries", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-trim-"));
    const historyPath = path.join(tempDir, "metrics-history.json");
    const history = Array.from({ length: 90 }, (_, i) => ({
      timestamp: new Date().toISOString(),
      coverage: 10,
      healthScore: 10,
      filesCount: i,
      modulesCount: 1,
    }));
    await fs.writeFile(historyPath, JSON.stringify(history));
    const result = await trackMetrics({
      coverage: { overall: 12, counts: { files: 1, modules: 1 } },
      healthScore: 12,
    }, historyPath);
    expect(result.history).toHaveLength(90);
  });

  it("counts generated document sections", () => {
    const completeness = calculateSectionCompleteness({
      system_overview: "# Overview",
      module_catalog: "  ",
      extra: "# Extra",
    });
    expect(completeness.generated).toBe(1);
    expect(completeness.missing).toContain("module_catalog");
    expect(completeness.percentage).toBeGreaterThan(0);
  });

  it("collects metrics and writes a snapshot", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-metrics-collect-"));
    const docsPath = path.join(tempDir, "docs");
    await fs.mkdir(docsPath);
    await fs.writeFile(path.join(docsPath, "overview.md"), "# Overview\n");
    const metrics = await collectMetrics(
      {
        modules: [{ name: "core", description: "Core", files: ["a.js"] }],
        api: [],
        pages: [],
        filesCount: 1,
      },
      { system_overview: "# Overview", module_catalog: "# Catalog" },
      docsPath,
      path.join(docsPath, "metrics-history.json")
    );
    expect(metrics.healthScore).toBeGreaterThan(0);
    const snapshot = JSON.parse(await fs.readFile(path.join(docsPath, "metrics.json"), "utf8"));
    expect(snapshot.healthScore).toBe(metrics.healthScore);
  });
});
