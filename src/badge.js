import fs from "node:fs/promises";
import path from "node:path";
import { analyzeComplexity, computeCodeHealth } from "./analyzers/complexity-analyzer.js";
import { analyzeDependencyGraph } from "./analyzers/dependency-graph.js";
import { ANALYZED_LANGUAGES_OR_TEXT, HEALTH_LANGUAGES_TEXT, badgeCoverageOk, coverageLine } from "./analyzers/language-coverage.js";
import { analyzeJSDoc } from "./analyzers/jsdoc-analyzer.js";
import { analyzeSecurityPatterns } from "./analyzers/security-patterns.js";
import { GALLERY_URL, REPO_URL } from "./delivery/comment-constants.js";
import { jvmPackageStart } from "./utils/path-roles.js";

const SOURCE_EXT = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".pyw", ".go", ".java", ".cs"]);
const OTHER_SOURCE_EXT = new Set([
  ".rs", ".kt", ".kts", ".scala", ".rb", ".php", ".swift",
  ".c", ".cc", ".cpp", ".h", ".hpp", ".vue", ".svelte",
]);
const MAX_SOURCE_FILES = 20000;
const SKIP_DIR = new Set([
  "node_modules", ".git", "dist", "build", "vendor", "target", "coverage",
  ".repolens", "__pycache__", ".cache", "obj",
  "__snapshots__", "samples", "sample", "examples", "example",
  "tutorial", "tutorials",
  "fixtures", "fixture", "__fixtures__", "e2e-fixtures", "e2e-fixture", "generated",
]);

const COLOR_HEX = {
  brightgreen: "#4c1",
  green: "#97ca00",
  yellow: "#dfb317",
  orange: "#fe7d37",
  red: "#e05d44",
  lightgrey: "#9f9f9f",
};

export function healthColor(score) {
  if (score == null || Number.isNaN(Number(score))) return "lightgrey";
  const value = Number(score);
  if (value >= 80) return "brightgreen";
  if (value >= 60) return "green";
  if (value >= 40) return "yellow";
  if (value >= 20) return "orange";
  return "red";
}

export function shieldsEndpoint({ score, label = "code health" } = {}) {
  const message = score == null || Number.isNaN(Number(score)) ? "n/a" : String(Math.round(Number(score)));
  return {
    schemaVersion: 1,
    label,
    message,
    color: healthColor(score),
  };
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Flat square SVG badge. No rounded corners.
 * The shields.io endpoint JSON is the portable form; this SVG is a direct embed.
 */
export function badgeSvg({ label = "code health", message = "n/a", color = "lightgrey" } = {}) {
  const labelText = String(label).slice(0, 40);
  const valueText = String(message).slice(0, 24);
  const char = 7;
  const pad = 8;
  const labelWidth = pad * 2 + labelText.length * char;
  const valueWidth = pad * 2 + Math.max(valueText.length, 1) * char;
  const height = 20;
  const fill = COLOR_HEX[color] || COLOR_HEX.lightgrey;
  const width = labelWidth + valueWidth;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img" aria-label="${escapeXml(labelText)}: ${escapeXml(valueText)}">`,
    `  <title>${escapeXml(labelText)}: ${escapeXml(valueText)}</title>`,
    `  <rect width="${labelWidth}" height="${height}" fill="#1565C0"/>`,
    `  <rect x="${labelWidth}" width="${valueWidth}" height="${height}" fill="${fill}"/>`,
    `  <g fill="#ffffff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">`,
    `    <text x="${labelWidth / 2}" y="14">${escapeXml(labelText)}</text>`,
    `    <text x="${labelWidth + valueWidth / 2}" y="14">${escapeXml(valueText)}</text>`,
    `  </g>`,
    `</svg>`,
    ``,
  ].join("\n");
}

export function badgeMarkdown({
  endpointUrl,
  linkUrl = REPO_URL,
  label = "code health",
  name,
} = {}) {
  const alt = name ? `${name} ${label}` : label;
  const href = linkUrl || REPO_URL;
  if (!endpointUrl) {
    return `[![${alt}](https://img.shields.io/endpoint?url=BADGE_JSON_URL&style=flat-square)](${href})`;
  }
  const src = `https://img.shields.io/endpoint?url=${encodeURIComponent(endpointUrl)}&style=flat-square`;
  return `[![${alt}](${src})](${href})`;
}

export function compactHealth(health) {
  const files = health?.stats?.totalFiles || 0;
  const coverage = health?.coverage
    ? {
      status: health.coverage.status || null,
      analyzedBase: health.coverage.analyzedBase || 0,
      totalBase: health.coverage.totalBase || 0,
    }
    : null;
  if (!files) {
    return {
      score: null,
      files: 0,
      summary: health?.summary || "No source files analyzed.",
      coverage,
      grades: health?.stats?.gradeDistribution || null,
      hotspots: [],
    };
  }
  return {
    score: health.stats.avgScore,
    files,
    summary: health.summary,
    coverage,
    grades: health.stats.gradeDistribution,
    hotspots: (health.hotspots || []).slice(0, 12).map((item) => ({
      file: item.file,
      score: item.score,
      grade: item.grade,
    })),
  };
}

/**
 * Walk the tree once. Up to `maxFiles` scored files are analyzed, but every source file
 * (scored languages and others alike) is counted up to `maxSourceFiles`, with the same
 * skip rules, so the language-coverage decision never compares a capped sample of one
 * language against an uncapped count of another. `coverageTruncated` is true when that
 * shared limit was hit, and the ratio is then an estimate.
 */
export async function listScoreFiles(root, { maxFiles = 2500, maxSourceFiles = MAX_SOURCE_FILES } = {}) {
  const scored = [];
  const others = [];
  const stack = [root];
  let coverageTruncated = false;
  walk: while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIR.has(entry.name)) {
          const relDir = path.relative(root, full).replace(/\\/g, "/");
          const underDocsSrc = relDir === "docs_src" || relDir.startsWith("docs_src/") || relDir.includes("/docs_src/");
          const tutorialDir = entry.name === "tutorial" || entry.name === "tutorials";
          const inJvmPackage = jvmPackageStart(relDir.split("/")) !== -1;
          if (inJvmPackage) {
            stack.push(full);
            continue;
          }
          if (!(tutorialDir && underDocsSrc)) continue;
        }
        stack.push(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (entry.name.endsWith(".snap")) continue;
      const ext = path.extname(entry.name);
      const isScored = SOURCE_EXT.has(ext);
      if (!isScored && !OTHER_SOURCE_EXT.has(ext.toLowerCase())) continue;
      if (scored.length + others.length >= maxSourceFiles) {
        coverageTruncated = true;
        break walk;
      }
      const rel = path.relative(root, full).replace(/\\/g, "/");
      (isScored ? scored : others).push(rel);
    }
  }
  const capped = scored.length > maxFiles || coverageTruncated;
  const files = scored.slice(0, maxFiles).sort();
  return {
    files,
    capped,
    others: others.sort(),
    coverageFiles: [...scored, ...others],
    coverageTruncated,
  };
}

export async function scoreRepository(root, { files, maxFiles = 2500 } = {}) {
  let list = files;
  let capped = false;
  let coverageFiles = files;
  let coverageTruncated = false;
  if (!list) {
    const walked = await listScoreFiles(root, { maxFiles });
    list = walked.files;
    capped = walked.capped;
    coverageFiles = walked.coverageFiles;
    coverageTruncated = walked.coverageTruncated;
  }
  // Coverage is judged on every counted source file; only `list` is analyzed.
  const complexity = await analyzeComplexity(list, root, { coverageFiles });
  const depGraph = await analyzeDependencyGraph(list, root, { coverageFiles });
  const jsdoc = await analyzeJSDoc(list, root);
  const security = await analyzeSecurityPatterns(list, root);
  const health = computeCodeHealth(complexity, depGraph, jsdoc, security);
  return { health, depGraph, files: list, capped, coverageTruncated };
}

function resolveOutPaths(outPath) {
  const target = outPath || "repolens-badge.json";
  if (target.endsWith("/") || target.endsWith(path.sep)) {
    return {
      jsonPath: path.join(target, "repolens-badge.json"),
      svgPath: path.join(target, "repolens-badge.svg"),
    };
  }
  if (target.endsWith(".svg")) {
    return {
      jsonPath: target.replace(/\.svg$/, ".json"),
      svgPath: target,
    };
  }
  if (target.endsWith(".json")) {
    return {
      jsonPath: target,
      svgPath: target.replace(/\.json$/, ".svg"),
    };
  }
  return {
    jsonPath: path.join(target, "repolens-badge.json"),
    svgPath: path.join(target, "repolens-badge.svg"),
  };
}

/**
 * Print or write the code-health badge.
 * Returns a process exit code. JSON goes to stdout unless --out is set.
 */
export async function runBadgeCli({
  target = process.cwd(),
  format = "json",
  out,
  url = "",
  link = "",
  label = "code health",
  name,
} = {}) {
  process.env.REPOLENS_LOG_STDERR = "1";
  const allowed = new Set(["json", "svg", "markdown", "all"]);
  if (!allowed.has(format)) {
    console.error("format must be json, svg, markdown, or all");
    return 2;
  }
  let scored;
  try {
    scored = await scoreRepository(target);
  } catch (error) {
    console.error(error.message || String(error));
    return 1;
  }
  const total = scored.health?.stats?.totalFiles || 0;
  const coverage = scored.health?.coverage;
  if (scored.coverageTruncated) {
    console.error(`Note: language coverage was estimated from the first ${MAX_SOURCE_FILES} source files.`);
  }
  if (coverage && !badgeCoverageOk(coverage)) {
    if (coverage.status === "unsupported") {
      console.error(`Not scored: ${coverageLine(coverage, "code health")}`);
    } else {
      const pct = Math.round((coverage.share || 0) * 100);
      console.error(`Not scored: only ${coverage.analyzedBase} of ${coverage.totalBase} product source files (${pct}%) are ${ANALYZED_LANGUAGES_OR_TEXT}; ${coverageLine(coverage, "code health")}`);
    }
    console.error("No badge was printed: one score would not stand for this repository.");
    return 2;
  }
  if (coverage?.status === "partial") {
    console.error(`Partial coverage: ${coverageLine(coverage, "code health")}`);
  }
  if (!total) {
    console.error("No source files analyzed.");
    console.error(`Code health covers ${HEALTH_LANGUAGES_TEXT}. Empty documentation was not scored.`);
    return 2;
  }
  const endpoint = shieldsEndpoint({ score: scored.health.stats.avgScore, label });
  const markdown = badgeMarkdown({
    endpointUrl: url || "",
    linkUrl: link || GALLERY_URL,
    label,
    name,
  });
  const svg = badgeSvg(endpoint);
  const json = `${JSON.stringify(endpoint, null, 2)}\n`;

  if (format === "markdown") {
    console.log(markdown);
    return 0;
  }
  if (format === "json" && !out) {
    process.stdout.write(json);
    return 0;
  }
  if (format === "svg" && !out) {
    process.stdout.write(svg);
    return 0;
  }

  const paths = resolveOutPaths(out || "repolens-badge.json");
  await fs.mkdir(path.dirname(path.resolve(paths.jsonPath)), { recursive: true });
  if (format === "json" || format === "all") {
    await fs.writeFile(paths.jsonPath, json);
  }
  if (format === "svg" || format === "all") {
    await fs.writeFile(paths.svgPath, svg);
  }
  if (format === "all" || format === "json" || format === "svg") {
    console.error(`Wrote ${format === "svg" ? paths.svgPath : paths.jsonPath}${format === "all" ? ` and ${paths.svgPath}` : ""}`);
  }
  if (format === "all") {
    console.log(markdown);
    if (!url) {
      console.error("Pass --url (or the badge-url action input) with the public HTTPS URL of the JSON file before embedding the snippet. shields.io fetches that URL.");
    }
  }
  return 0;
}
