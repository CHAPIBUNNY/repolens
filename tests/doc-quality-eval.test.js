import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURE_SPECS, materializeFixtures } from "../eval/fixtures.js";
import { applyBaseline, evaluateDocumentation, renderScorecard } from "../eval/score.js";
import { scoreRepository } from "../eval/repository.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function tree() {
  return {
    files: new Set(["src/core/index.js", "src/util/text.js"]),
    dirs: new Set(["src", "src/core", "src/util"]),
    basenames: new Map([
      ["index.js", ["src/core/index.js"]],
      ["text.js", ["src/util/text.js"]],
    ]),
  };
}

function stub(title, body = "Generated from the repository scan.") {
  return `# ${title}\n\n${body}\n`;
}

function validDocuments(overrides = {}) {
  return {
    "00-executive-summary.md": `# Executive Summary

## At a Glance

| Aspect | Summary |
|--------|---------|
| **What** | sample-lib is a stable library |
| **Built With** | JavaScript |
| **Scale** | 2 modules across 3 files |
| **Maturity** | Stable (4/6 indicators) |

## Codebase Health

**Overall Health: 90/100**

| Metric | Value | Status |
|--------|-------|--------|
| Circular Dependencies | cycle-free | None |
`,
    "01-system-overview.md": `# System Overview

| Dimension | Details |
|-----------|---------|
| **Total Files** | 3 |
| **Module Count** | 2 |
| **Interface Type** | Library (imported API) |

| Layer | Technologies | Purpose |
|-------|-------------|----------|
| **Language** | JavaScript | Primary development language |

| Metric | Value | Status |
|--------|-------|--------|
| Circular Dependencies | 0 | Clean |
`,
    "02-business-domains.md": stub("Business Domains"),
    "03-architecture-overview.md": stub("Architecture Overview"),
    "04-module-catalog.md": `# Module Catalog

**Total modules:** 2

## Module Inventory

| Module | Files | Role |
|--------|-------|------|
| \`src/core\` | 2 | Core business logic and shared foundations |
| \`src/util\` | 1 | Shared utilities and helper functions |
`,
    "07-data-flows.md": `# Data Flows

| Metric | Value | Insight |
|--------|-------|---------|
| Hub Modules | 1 | Central integration points |
`,
    "08-change-impact.md": stub("Architecture Diff", "No changes detected."),
    "09-system-map.md": stub("System Map"),
    "10-developer-onboarding.md": stub("Developer Onboarding"),
    "12-type-graph.md": stub("TypeScript Type Graph", "No TypeScript type declarations were detected."),
    "13-dependency-graph.md": `# Dependency Graph

## Overview

| Metric | Value |
|--------|-------|
| Source files | 3 |
| Import edges | 1 |
| Circular dependencies | 0 |
| Orphan files (no imports or importers) | 1 |

## Hub Modules

| Module | Imported By |
|--------|-------------|
| \`src/util/text.js\` | 1 files |
`,
    "14-architecture-drift.md": stub("Architecture Drift Report", "No baseline found."),
    "15-security-hotspots.md": stub("Security Hotspots", "No security anti-patterns were detected."),
    "16-code-health.md": `# Code Health Report

## Overview

| Metric | Value |
|--------|-------|
| Files analyzed | 3 |
| Average health score | 90/100 |

## Grade Distribution

| Grade | Count | Meaning |
|-------|-------|---------|
| A | 3 | Healthy |
| B | 0 | Acceptable |
| C | 0 | Needs attention |
| D | 0 | At risk |
| F | 0 | Critical |
`,
    ...overrides,
  };
}

const libraryExpectations = {
  id: "sample",
  kind: "library",
  language: "JavaScript",
  honesty: "supported",
  minScore: 70,
};

function errors(card) {
  return card.findings.filter((item) => item.severity === "error");
}

describe("doc quality evaluator", () => {
  it("scores a consistent library document set as a pass", async () => {
    const card = await evaluateDocumentation({
      repoRoot: root,
      documents: validDocuments(),
      index: tree(),
      expectations: libraryExpectations,
    });
    expect(errors(card)).toEqual([]);
    expect(card.passed).toBe(true);
    expect(card.overall).toBeGreaterThanOrEqual(90);
    const markdown = renderScorecard([card]);
    expect(markdown).toContain("| sample |");
    expect(markdown).toContain("| pass |");
  });

  it("fails closed on a missing file, a broken token, and an empty table", async () => {
    const documents = validDocuments();
    delete documents["16-code-health.md"];
    documents["00-executive-summary.md"] += "\nThe score is [object Object].\n";
    documents["02-business-domains.md"] += "\n| Domain | Files |\n|--------|-------|\n";
    const card = await evaluateDocumentation({
      documents,
      index: tree(),
      expectations: libraryExpectations,
    });
    const messages = errors(card).map((item) => item.message).join("\n");
    expect(messages).toMatch(/16-code-health.md is missing/);
    expect(messages).toMatch(/\[object Object\]/);
    expect(card.findings.some((item) => item.severity === "warning" && /empty table/.test(item.message))).toBe(true);
    expect(card.passed).toBe(false);
  });

  it("rejects a cited path that is not in the repository", async () => {
    const documents = validDocuments({
      "09-system-map.md": "# System Map\n\nSee `src/missing.js` for the entry point.\n",
    });
    const card = await evaluateDocumentation({
      documents,
      index: tree(),
      expectations: libraryExpectations,
    });
    expect(errors(card).some((item) => item.message.includes("src/missing.js"))).toBe(true);
    expect(card.passed).toBe(false);
  });

  it("rejects a library that is labelled as a command-line tool", async () => {
    const documents = validDocuments();
    documents["00-executive-summary.md"] = documents["00-executive-summary.md"]
      .replace("sample-lib is a stable library", "sample-lib is a stable command-line tool");
    documents["01-system-overview.md"] = documents["01-system-overview.md"]
      .replace("Library (imported API)", "Command-Line Tool");
    const card = await evaluateDocumentation({
      documents,
      index: tree(),
      expectations: libraryExpectations,
    });
    expect(errors(card).some((item) => item.dimension === "labels")).toBe(true);
    expect(card.passed).toBe(false);
  });

  it("requires an unsupported language to say it is not supported yet", async () => {
    const dishonest = await evaluateDocumentation({
      documents: validDocuments(),
      index: tree(),
      expectations: { ...libraryExpectations, honesty: "unsupported", language: "Ruby" },
    });
    expect(errors(dishonest).some((item) => /not supported yet/.test(item.message))).toBe(true);

    const documents = validDocuments();
    documents["00-executive-summary.md"] = `# Executive Summary

Ruby is the product language.

Import-graph health is not available: Ruby (2 product files) is not supported for import analysis yet.

| Aspect | Summary |
|--------|---------|
| **What** | sample-ruby is a stable software system |
| **Scale** | 2 modules across 3 files |
`;
    documents["01-system-overview.md"] = `# System Overview

| Dimension | Details |
|-----------|---------|
| **Total Files** | 3 |
| **Module Count** | 2 |

| Layer | Technologies | Purpose |
|-------|-------------|----------|
| **Language** | Ruby | Primary development language |
`;
    documents["13-dependency-graph.md"] = "# Dependency Graph\n\n> Ruby (2 product files) is not supported for import analysis yet.\n";
    documents["16-code-health.md"] = "# Code Health Report\n\n> Ruby (2 product files) is not supported for code health yet.\n";
    const ask = {
      cycles: { answer: "Ruby (2 product files) is not supported for import analysis yet. No import graph was built, so this is not a claim that the repository has no cycles, hubs, or orphan files." },
      hubs: { answer: "Ruby (2 product files) is not supported for import analysis yet. No import graph was built, so this is not a claim that the repository has no cycles, hubs, or orphan files." },
    };
    const honest = await evaluateDocumentation({
      documents,
      index: tree(),
      ask,
      expectations: { id: "ruby", language: "Ruby", honesty: "unsupported", minScore: 70 },
    });
    expect(errors(honest).map((item) => item.message)).toEqual([]);
    expect(honest.passed).toBe(true);
  });

  it("flags load-time, type-only, and deferred counts that disagree", async () => {
    const documents = validDocuments();
    documents["13-dependency-graph.md"] = `# Dependency Graph

## Overview

| Metric | Value |
|--------|-------|
| Circular dependencies | 2 |
| Type-only cycles (not runtime, not counted) | 1 |
| Deferred import cycles (not load-time, not counted) | 1 |

## Circular Dependencies

1. \`src/core/index.js\` -> \`src/util/text.js\`

## Type-only cycles

1. \`src/core/index.js\` -> \`src/util/text.js\`

## Deferred import cycles

1. \`src/core/index.js\` -> \`src/util/text.js\`

## Hub Modules

| Module | Imported By |
|--------|-------------|
| \`src/util/text.js\` | 1 files |
`;
    const card = await evaluateDocumentation({
      documents,
      index: tree(),
      ask: {
        cycles: { answer: "The dependency graph lists no cycles." },
        hubs: { answer: "The graph's hubs, by importer count, are src/util/text.js (1)." },
      },
      expectations: libraryExpectations,
    });
    const messages = errors(card).map((item) => item.message).join("\n");
    expect(messages).toMatch(/lists 1 cycles but the overview says 2/);
    expect(messages).toMatch(/type-only/);
    expect(messages).toMatch(/deferred/);
    expect(messages).toMatch(/system overview|executive summary|Circular Dependencies/i);
  });

  it("rejects a test file and a JSDoc typedef file as hubs", async () => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-eval-hub-"));
    try {
      const typedef = "src/types/typedefs.js";
      await fs.mkdir(path.join(temp, "src/types"), { recursive: true });
      await fs.writeFile(path.join(temp, typedef), "/**\n * @typedef {Object} Item\n * @property {string} name\n */\n");
      const index = tree();
      index.files.add("src/foo.test.js");
      index.files.add(typedef);
      index.dirs.add("src/types");
      const documents = validDocuments();
      documents["13-dependency-graph.md"] = documents["13-dependency-graph.md"].replace(
        "| `src/util/text.js` | 1 files |",
        "| `src/foo.test.js` | 2 files |\n| `src/types/typedefs.js` | 2 files |",
      );
      documents["07-data-flows.md"] = documents["07-data-flows.md"].replace("| Hub Modules | 1 |", "| Hub Modules | 2 |");
      const card = await evaluateDocumentation({
        repoRoot: temp,
        documents,
        index,
        expectations: libraryExpectations,
      });
      const messages = errors(card).map((item) => item.message).join("\n");
      expect(messages).toMatch(/Test file `src\/foo\.test\.js`/);
      expect(messages).toMatch(/typedef file `src\/types\/typedefs\.js`/);
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  });

  it("fails when a second generation is not byte-for-byte identical", async () => {
    const documents = validDocuments();
    const previous = validDocuments();
    previous["08-change-impact.md"] = stub("Architecture Diff", "One module was added.");
    const card = await evaluateDocumentation({
      documents,
      previousDocuments: previous,
      index: tree(),
      expectations: libraryExpectations,
    });
    expect(errors(card).some((item) => /08-change-impact.md is not byte-for-byte stable/.test(item.message))).toBe(true);
    expect(card.passed).toBe(false);
  });

  it("warns on a duplicate heading and fails a score that drops past the baseline", async () => {
    const documents = validDocuments();
    documents["02-business-domains.md"] += "\n## Notes\n\nOne.\n\n## Notes\n\nTwo.\n";
    const card = await evaluateDocumentation({
      documents,
      index: tree(),
      expectations: libraryExpectations,
    });
    expect(card.findings.some((item) => item.severity === "warning" && /repeats heading/.test(item.message))).toBe(true);
    expect(card.passed).toBe(true);
    const regressed = applyBaseline(card, {
      tolerance: 5,
      repos: { sample: { overall: card.overall + 12 } },
    });
    expect(regressed.passed).toBe(false);
    expect(regressed.findings.some((item) => /dropped 12 points/.test(item.message))).toBe(true);
  });

  it("keeps the harness out of the published package", async () => {
    const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
    expect(pkg.files).not.toContain("eval");
    expect(pkg.files.join("\n")).not.toMatch(/^eval/m);
    expect(pkg.scripts["eval:docs"]).toBe("node eval/run.js");
    expect(pkg.scripts["eval:docs:benchmark"]).toBe("node eval/benchmark.js");
    const manifest = JSON.parse(await fs.readFile(path.join(root, "eval/manifest.json"), "utf8"));
    const ids = manifest.repos.map((spec) => spec.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const spec of manifest.repos) {
      expect(spec.sha).toMatch(/^[0-9a-f]{40}$/);
      expect(spec.owner).toBeTruthy();
      expect(spec.repo).toBeTruthy();
      expect(spec.minScore).toBeGreaterThan(0);
    }
    expect(ids).toEqual(expect.arrayContaining([
      "isomorphic-git",
      "attrs",
      "tanstack-query",
      "gin",
      "gson",
      "rack",
    ]));
  });

  it("prints help without generating docs", () => {
    const result = spawnSync(process.execPath, ["eval/run.js", "--help"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/npm run eval:docs/);
    expect(result.stdout).toMatch(/No network/);
  });
});

describe("generated docs for fixtures and RepoLens", () => {
  it("scores the library, API, monorepo, and unsupported fixtures", async () => {
    const parent = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-eval-fixtures-"));
    try {
      const fixtures = await materializeFixtures(parent);
      expect(fixtures.map((fixture) => fixture.id)).toEqual(FIXTURE_SPECS.map((spec) => spec.id));
      for (const fixture of fixtures) {
        const card = await scoreRepository(fixture.repoRoot, { expectations: fixture.expectations });
        const messages = card.findings.map((item) => `${item.severity} ${item.message}`).join("\n");
        expect(messages, fixture.id).not.toMatch(/^error /m);
        expect(card.passed, `${fixture.id}\n${messages}`).toBe(true);
        expect(card.overall, fixture.id).toBeGreaterThanOrEqual(fixture.expectations.minScore);
        expect(card.dimensions.find((dimension) => dimension.id === "signal").score, fixture.id).toBe(100);
      }
    } finally {
      await fs.rm(parent, { recursive: true, force: true });
    }
  }, 120000);

  it("scores this repository twice and stays within the threshold", async () => {
    const card = await scoreRepository(root, {
      expectations: {
        id: "repolens",
        kind: "cli",
        language: "JavaScript",
        honesty: "supported",
        minScore: 70,
      },
    });
    const messages = card.findings.map((item) => `${item.severity} ${item.message}`).join("\n");
    expect(card.passed, messages).toBe(true);
    expect(card.overall).toBeGreaterThanOrEqual(70);
    expect(card.dimensions.find((dimension) => dimension.id === "signal").score).toBe(100);
  }, 120000);
});
