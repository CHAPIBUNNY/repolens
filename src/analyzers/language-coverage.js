// Which scanned source files the import graph and code health can read.
// RepoLens detects and scans many languages. Import graphs cover JavaScript/TypeScript,
// Python, Go, Rust, Java, and C#. Code health scores JavaScript/TypeScript, Python, Go,
// Java, and C#. A Kotlin or Rust repository must not get "no circular dependencies" or
// "health 100/100" from one incidental docs script.

import path from "node:path";
import { LANGUAGE_PROFILES } from "../core/languages.js";
import { isNonProductPath } from "../utils/path-roles.js";

export const ANALYZED_LANGUAGES_TEXT = "JavaScript/TypeScript, Python, Go, Rust, Java, and C#";
export const ANALYZED_LANGUAGES_OR_TEXT = "JavaScript/TypeScript, Python, Go, Rust, Java, or C#";
// Import graphs include Rust. Code health still scores the languages with a complexity reader.
export const HEALTH_LANGUAGES_TEXT = "JavaScript/TypeScript, Python, Go, Java, and C#";

const ANALYZED_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", ".pyw", ".go", ".rs", ".java", ".cs"]);
const HEALTH_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", ".pyw", ".go", ".java", ".cs"]);

// A code-health badge is one number for the whole repository. Below this share of
// product source files in analyzed languages, `repolens badge` refuses to print it.
// The docs still show the partial graph and scores with a coverage note.
export const BADGE_MIN_SHARE = 0.1;

// Vendored or third-party trees are not the repository's own code, in any language.
export const VENDORED_DIRECTORIES = new Set([
  "vendor", "vendored", "third_party", "third-party", "thirdparty", "3rdparty",
  "deps", "external", "extern", "node_modules", "bower_components",
]);

const LABEL_BY_EXTENSION = new Map();
LABEL_BY_EXTENSION.set(".vue", "Vue");
LABEL_BY_EXTENSION.set(".svelte", "Svelte");
const COMPANION_LABELS_LIST = ["Vue", "Svelte"];
// Java is analyzed; the other JVM languages in the Java profile are not.
LABEL_BY_EXTENSION.set(".kt", "Kotlin");
LABEL_BY_EXTENSION.set(".kts", "Kotlin");
LABEL_BY_EXTENSION.set(".scala", "Scala");
for (const profile of LANGUAGE_PROFILES) {
  const label = profile.id === "cpp" ? "C/C++" : profile.label;
  for (const ext of profile.extensions) {
    if (!LABEL_BY_EXTENSION.has(ext)) LABEL_BY_EXTENSION.set(ext, label);
  }
}

function isDeclarationFile(file) {
  return /\.d\.[cm]?ts$/.test(file);
}

// Build scripts and metadata, not source: Gradle Kotlin DSL, Java package/module
// descriptors, and generated C# (obj/, *.g.cs, *.Designer.cs).
function isBuildOrMetadataFile(file) {
  return /\.gradle\.kts$/.test(file)
    || /(^|\/)(package|module)-info\.java$/.test(file)
    || (/\.cs$/.test(file) && /(^|\/)(obj|bin)\//.test(file))
    || /\.(g|g\.i|designer|generated)\.cs$/i.test(file);
}

export function isVendoredPath(file) {
  const parts = String(file || "").replace(/\\/g, "/").toLowerCase().split("/");
  parts.pop();
  return parts.some((segment) => VENDORED_DIRECTORIES.has(segment));
}

/**
 * Product source = not a test, docs, tooling, example, or vendored path.
 *
 * - "none": no source files in any known language
 * - "full": every product source file is in an analyzed language
 * - "partial": analyzed-language product code exists next to other languages; analysis
 *   runs and every page says what it did not cover
 * - "unsupported": no analyzed-language product code at all (only a docs script, a test
 *   helper, or vendored files); graph and health are not built
 *
 * @param {string[]} files - scanned file paths
 * @param {{ health?: boolean }} [options] - health: true uses the code-health language set, which excludes Rust
 */
export function computeLanguageCoverage(files, { health = false } = {}) {
  const analyzedExtensions = health ? HEALTH_EXTENSIONS : ANALYZED_EXTENSIONS;
  let analyzedFiles = 0;
  let analyzedProductFiles = 0;
  let unanalyzedFiles = 0;
  let unanalyzedProductFiles = 0;
  let vendoredFiles = 0;
  let vendoredAnalyzedFiles = 0;
  const byLabelProduct = new Map();
  const byLabelAll = new Map();

  for (const raw of files || []) {
    const file = String(raw).replace(/\\/g, "/");
    if (isDeclarationFile(file) || isBuildOrMetadataFile(file)) continue;
    const ext = path.posix.extname(file).toLowerCase();
    const analyzed = analyzedExtensions.has(ext);
    const label = analyzed ? null : LABEL_BY_EXTENSION.get(ext);
    if (!analyzed && !label) continue;
    if (isVendoredPath(file)) {
      vendoredFiles += 1;
      if (analyzed) vendoredAnalyzedFiles += 1;
      continue;
    }
    const product = !isNonProductPath(file);
    if (analyzed) {
      analyzedFiles += 1;
      if (product) analyzedProductFiles += 1;
      continue;
    }
    unanalyzedFiles += 1;
    byLabelAll.set(label, (byLabelAll.get(label) || 0) + 1);
    if (product) {
      unanalyzedProductFiles += 1;
      byLabelProduct.set(label, (byLabelProduct.get(label) || 0) + 1);
    }
  }

  // Product files decide everything; a tree with no product files at all (only tests,
  // docs, or tooling) falls back to every non-vendored file.
  const useProduct = analyzedProductFiles + unanalyzedProductFiles > 0;
  const analyzedBase = useProduct ? analyzedProductFiles : analyzedFiles;
  const unanalyzedBase = useProduct ? unanalyzedProductFiles : unanalyzedFiles;
  const byLabel = useProduct ? byLabelProduct : byLabelAll;
  const totalBase = analyzedBase + unanalyzedBase;
  const share = totalBase > 0 ? analyzedBase / totalBase : null;
  // Vue and Svelte components sit next to analyzed JavaScript/TypeScript. They are not
  // analyzed, but they do not count against the badge share: a component library with
  // two .ts files and forty .vue files keeps its (partial) score.
  const companionBase = COMPANION_LABELS_LIST.reduce((sum, label) => sum + (byLabel.get(label) || 0), 0);
  const badgeShare = totalBase - companionBase > 0 ? analyzedBase / (totalBase - companionBase) : null;

  const unanalyzedLanguages = [...byLabel.entries()]
    .map(([label, count]) => ({ label, files: count }))
    .sort((a, b) => b.files - a.files || a.label.localeCompare(b.label));

  let status;
  if (totalBase === 0) status = "none";
  else if (unanalyzedBase === 0) status = "full";
  else if (analyzedBase === 0) status = "unsupported";
  else status = "partial";

  return {
    status,
    analyzedFiles,
    analyzedProductFiles,
    unanalyzedFiles,
    unanalyzedProductFiles,
    vendoredFiles,
    vendoredAnalyzedFiles,
    productBased: useProduct,
    analyzedBase,
    totalBase,
    unanalyzedLanguages,
    share,
    companionBase,
    badgeShare,
  };
}

/** Whether one code-health number may stand for the repository. */
export function badgeCoverageOk(coverage) {
  if (!coverage) return true;
  if (coverage.status === "full" || coverage.status === "none") return true;
  if (coverage.status === "unsupported") return false;
  const share = coverage.badgeShare ?? coverage.share ?? 0;
  return share >= BADGE_MIN_SHARE;
}

/**
 * Short qualifier for claims made from the graph ("no circular dependencies"), or "".
 * Partial: " (analyzed files only: 50 of 650 product source files; C/C++ not analyzed)".
 */
export function coverageScope(coverage) {
  if (!coverage || coverage.status !== "partial") return "";
  return ` (analyzed files only: ${coverage.analyzedBase} of ${coverage.totalBase} ${coverage.productBased ? "product " : ""}source files; ${unanalyzedLanguageNames(coverage)} not analyzed)`;
}

/** "Kotlin (780 files)" / "Rust (247 files) and C/C++ (3 files)". */
export function describeUnanalyzedLanguages(coverage, limit = 3) {
  const list = (coverage?.unanalyzedLanguages || []).slice(0, limit)
    .map(({ label, files }) => `${label} (${files} ${coverage?.productBased ? "product " : ""}file${files === 1 ? "" : "s"})`);
  if (list.length === 0) return "";
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** Short language names only: "Kotlin", "Kotlin and Scala". */
export function unanalyzedLanguageNames(coverage, limit = 3) {
  const list = (coverage?.unanalyzedLanguages || []).slice(0, limit).map(({ label }) => label);
  if (list.length <= 1) return list[0] || "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * Files an analyzer should read. When the analyzed languages are only incidental
 * (status "unsupported"), none: the graph or score would describe a docs script,
 * not the repository.
 */
export function filesForAnalysis(files, coverage = computeLanguageCoverage(files)) {
  if (coverage.status === "unsupported") return [];
  return files;
}

function verbFor(coverage) {
  return (coverage?.unanalyzedLanguages || []).length > 1 ? "are" : "is";
}

/**
 * Markdown lines that say what a page did not analyze.
 * `what` is "import analysis" or "code health".
 * Returns [] for full coverage or when there is nothing to say.
 */
function languagesFor(what) {
  return what === "code health" ? HEALTH_LANGUAGES_TEXT : ANALYZED_LANGUAGES_TEXT;
}

export function coverageNotice(coverage, what) {
  if (!coverage) return [];
  const langs = describeUnanalyzedLanguages(coverage);
  const covered = languagesFor(what);
  if (coverage.status === "unsupported") {
    const n = (coverage.analyzedFiles || 0) + (coverage.vendoredAnalyzedFiles || 0);
    const incidental = n > 0
      ? ` ${n === 1 ? "One file" : `${n} files`} in a supported language ${n === 1 ? "was" : "were"} found only in docs, tests, tooling, examples, or vendored directories, so ${n === 1 ? "it was" : "they were"} not ${what === "code health" ? "scored" : "graphed"} as if ${n === 1 ? "it were" : "they were"} the codebase.`
      : "";
    return [
      `> ${langs} ${verbFor(coverage)} not supported for ${what} yet. RepoLens ${what === "code health" ? "scores" : "builds import graphs for"} ${covered} only.`,
      "",
      `Modules and file structure for this repository are still documented in the other pages. This is a language limitation, not a problem with your \`scan.include\` patterns.${incidental}`,
      "",
    ];
  }
  if (coverage.status === "partial") {
    const pct = coverage.share != null ? Math.round(coverage.share * 100) : null;
    return [
      `> **Partial coverage:** ${what} covers ${coverage.analyzedBase} of ${coverage.totalBase} ${coverage.productBased ? "product " : ""}source files${pct != null ? ` (${pct}%)` : ""}, the ${covered} ones. ${langs} ${verbFor(coverage)} not analyzed, so results below say nothing about ${coverage.unanalyzedLanguages.length > 1 ? "those languages" : "that language"}.`,
      "",
    ];
  }
  return [];
}

/** One plain-text line for logs and the badge CLI. */
export function coverageLine(coverage, what) {
  if (!coverage || (coverage.status !== "unsupported" && coverage.status !== "partial")) return "";
  const langs = describeUnanalyzedLanguages(coverage);
  if (coverage.status === "unsupported") {
    return `${langs} ${verbFor(coverage)} not supported for ${what} yet (${languagesFor(what)} only).`;
  }
  return `${what} covers ${languagesFor(what)} only; ${langs} ${verbFor(coverage)} not analyzed.`;
}
