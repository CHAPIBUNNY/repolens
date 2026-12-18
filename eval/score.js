// Deterministic doc-quality scorecard.
// Input is a repository tree plus the Markdown RepoLens wrote for it.
// Output is a 0-100 score, per-dimension scores, and concrete findings.
// No network. Two generations are compared only when the caller passes both.

import fs from "node:fs/promises";
import path from "node:path";
import { classifyDocOnlyCandidate } from "../src/analyzers/doc-only.js";
import { isTestPath } from "../src/utils/path-roles.js";
import {
  REQUIRED_DOC_FILES,
  collectCitations,
  headings,
  indexRepo,
  listedCount,
  metricValues,
  normalizeDoc,
  parseCount,
  pathExists,
  plainCell,
  readMarkdownDir,
  section,
  tableAfterHeading,
  tables,
  withoutFences,
} from "./parse-docs.js";

const WEIGHTS = {
  structure: 20,
  citations: 25,
  labels: 20,
  graph: 20,
  signal: 15,
};

const TITLES = {
  structure: "Structural completeness",
  citations: "Citation and path accuracy",
  labels: "Label honesty and accuracy",
  graph: "Graph and consistency fidelity",
  signal: "Determinism and signal-to-noise",
};

const BROKEN_TOKENS = [
  { re: /\[object Object\]/, label: "[object Object]" },
  { re: /\{\{[^}\n]+\}\}/, label: "unresolved template token" },
];

const ONBOARDING_META = new Set([
  "readme.md",
  "changelog.md",
  "contributing.md",
  "license",
  "license.md",
  "license.txt",
  "code_of_conduct.md",
  "security.md",
]);

const JS_EXTENSIONS = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"]);

function finding(dimension, severity, message, evidence = "") {
  return { dimension, severity, message, ...(evidence ? { evidence } : {}) };
}

function dimensionScore(findings) {
  let penalty = 0;
  let warningPenalty = 0;
  for (const item of findings) {
    if (item.severity === "error") penalty += 20;
    else if (item.severity === "warning") warningPenalty += 6;
  }
  return Math.max(0, 100 - penalty - Math.min(warningPenalty, 36));
}

function graphMode(markdown) {
  if (!markdown) return "missing";
  if (/not supported/i.test(markdown) && !/^## Overview\s*$/m.test(markdown)) return "unsupported";
  if (/No source files were found to analyze/i.test(markdown)) return "empty";
  return "analyzed";
}

function claimText(documents) {
  const exec = documents["00-executive-summary.md"] || "";
  const overview = documents["01-system-overview.md"] || "";
  const what = metricValues(exec, "What")[0] || "";
  const iface = metricValues(overview, "Interface Type")[0] || "";
  const leadEnd = exec.search(/\n##\s+/);
  const lead = exec.slice(0, leadEnd === -1 ? Math.min(exec.length, 1600) : leadEnd);
  return { what, iface, lead, primary: `${what}\n${iface}` };
}

function contradicts(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

const CLI_LABEL = /command-line tool|Command-Line Tool/i;
const LIBRARY_LABEL = /\blibrary\b/i;
const API_LABEL = /\bAPI service\b|\bAPI endpoint/i;
const WEB_LABEL = /\bweb application\b|\bfull-stack application\b/i;

function checkStructure(documents, expectations) {
  const findings = [];
  const present = new Set(Object.keys(documents));

  for (const file of REQUIRED_DOC_FILES) {
    if (!present.has(file)) {
      findings.push(finding("structure", "error", `Required document ${file} is missing.`, file));
    }
  }
  for (const file of expectations.requireFiles || []) {
    if (!present.has(file)) {
      findings.push(finding("structure", "error", `Expected document ${file} was not generated.`, file));
    }
  }

  for (const [file, markdown] of Object.entries(documents)) {
    const text = String(markdown || "");
    if (!text.trim()) {
      findings.push(finding("structure", "error", `${file} is empty.`, file));
      continue;
    }
    if (!/^#\s+\S/m.test(text)) {
      findings.push(finding("structure", "error", `${file} has no level-1 heading.`, file));
    }
    const fences = text.match(/```/g);
    if (fences && fences.length % 2 !== 0) {
      findings.push(finding("structure", "error", `${file} has an unclosed code fence.`, file));
    }
    const prose = withoutFences(text);
    for (const token of BROKEN_TOKENS) {
      if (token.re.test(prose)) {
        findings.push(finding("structure", "error", `${file} contains ${token.label}.`, file));
      }
    }
    // A template hole is a table cell that is only "undefined" or "NaN".
    // Prose and JSDoc may mention the value undefined on purpose.
    for (const table of tables(prose)) {
      for (const row of table.rows) {
        if (row.some((cell) => /^(undefined|NaN)$/i.test(plainCell(cell)))) {
          findings.push(finding("structure", "error", `${file} has a table cell that is undefined or NaN.`, `${file}:${table.line}`));
          break;
        }
      }
    }
    for (const table of tables(text)) {
      if (table.rows.length === 0) {
        findings.push(finding(
          "structure",
          "warning",
          `${file} has an empty table at line ${table.line}.`,
          `${file}:${table.line}`,
        ));
      }
    }
  }

  const catalog = documents["04-module-catalog.md"] || "";
  if (catalog && !/^#\s+Module Catalog\s*$/m.test(catalog)) {
    findings.push(finding("structure", "error", "Module catalog is missing its title heading.", "04-module-catalog.md"));
  }
  const graph = documents["13-dependency-graph.md"] || "";
  if (graph && !/^#\s+Dependency Graph\s*$/m.test(graph)) {
    findings.push(finding("structure", "error", "Dependency graph is missing its title heading.", "13-dependency-graph.md"));
  }
  const health = documents["16-code-health.md"] || "";
  if (health && !/^#\s+Code Health Report\s*$/m.test(health)) {
    findings.push(finding("structure", "error", "Code health report is missing its title heading.", "16-code-health.md"));
  }
  const overview = documents["01-system-overview.md"] || "";
  if (overview && !/^#\s+System Overview\s*$/m.test(overview)) {
    findings.push(finding("structure", "error", "System overview is missing its title heading.", "01-system-overview.md"));
  }

  return findings;
}

function checkCitations(documents, index) {
  const findings = [];
  const missing = [];
  for (const citation of collectCitations(documents, index)) {
    if (pathExists(index, citation.token)) continue;
    const base = citation.token.split("/").pop();
    if (base && !citation.token.includes("/") && (index.basenames.get(base) || []).length > 0) continue;
    missing.push(citation);
  }
  const unique = [];
  const seen = new Set();
  for (const citation of missing) {
    if (seen.has(citation.token)) continue;
    seen.add(citation.token);
    unique.push(citation);
  }
  for (const citation of unique.slice(0, 12)) {
    // Build outputs are often named before they exist (`dist/index.js` in an action comment).
    // A missing source path is still an error.
    const buildOutput = /^(dist|build|coverage|out)\//.test(citation.token);
    const onboardingMeta = !citation.token.includes("/") && ONBOARDING_META.has(citation.token.toLowerCase());
    findings.push(finding(
      "citations",
      buildOutput || onboardingMeta ? "warning" : "error",
      `Cited path \`${citation.token}\` does not exist in the repository.`,
      `${citation.file}:${citation.line}`,
    ));
  }
  if (unique.length > 12) {
    findings.push(finding(
      "citations",
      "error",
      `${unique.length - 12} more cited paths do not exist.`,
    ));
  }
  return findings;
}

function checkLabels(documents, expectations) {
  const findings = [];
  const claims = claimText(documents);
  const kind = expectations.kind || "";
  const primary = claims.primary;

  if (kind === "library") {
    if (!LIBRARY_LABEL.test(`${claims.what}\n${claims.lead}`)) {
      findings.push(finding("labels", "error", "Expected a library, but the executive summary does not call it a library."));
    }
    if (contradicts(primary, [CLI_LABEL, API_LABEL, WEB_LABEL])) {
      findings.push(finding("labels", "error", "A library is labelled as a CLI, HTTP API, or web app.", primary.replace(/\s+/g, " ").slice(0, 180)));
    }
  } else if (kind === "cli") {
    if (!CLI_LABEL.test(`${claims.what}\n${claims.lead}\n${claims.iface}`)) {
      findings.push(finding("labels", "error", "Expected a command-line tool, but the summary does not say so."));
    }
    if (contradicts(primary, [API_LABEL, WEB_LABEL]) || /\bis an? [^|\n]{0,40}\blibrary\b/i.test(claims.what)) {
      findings.push(finding("labels", "error", "A command-line tool is labelled as a library, API, or web app.", claims.what));
    }
  } else if (kind === "api") {
    if (!/\bAPI\b/.test(`${claims.what}\n${claims.lead}`)) {
      findings.push(finding("labels", "error", "Expected an API service, but the summary does not say API."));
    }
    if (contradicts(primary, [CLI_LABEL, LIBRARY_LABEL])) {
      findings.push(finding("labels", "error", "An API service is labelled as a library or command-line tool.", primary.replace(/\s+/g, " ").slice(0, 180)));
    }
  } else if (kind === "web") {
    if (!WEB_LABEL.test(`${claims.what}\n${claims.lead}`)) {
      findings.push(finding("labels", "error", "Expected a web application, but the summary does not say so."));
    }
    if (contradicts(primary, [CLI_LABEL])) {
      findings.push(finding("labels", "error", "A web application is labelled as a command-line tool.", claims.what));
    }
  }

  if (expectations.monorepo) {
    const blob = Object.values(documents).join("\n");
    if (!/\bmonorepo\b/i.test(blob)) {
      findings.push(finding("labels", "error", "Expected a monorepo, but no document says monorepo."));
    }
  }
  for (const banned of expectations.forbid || []) {
    if (banned === "cli" && CLI_LABEL.test(primary)) {
      findings.push(finding("labels", "error", "The product is labelled as a command-line tool.", claims.what || claims.iface));
    }
    if (banned === "library" && LIBRARY_LABEL.test(claims.what)) {
      findings.push(finding("labels", "error", "The product is labelled as a library.", claims.what));
    }
  }

  if (expectations.language) {
    const blob = [
      documents["01-system-overview.md"],
      documents["00-executive-summary.md"],
      documents["13-dependency-graph.md"],
      documents["16-code-health.md"],
    ].filter(Boolean).join("\n");
    const escaped = expectations.language.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(escaped, "i").test(blob)) {
      findings.push(finding("labels", "error", `Expected language ${expectations.language} is not stated in the overview, summary, graph, or health pages.`));
    }
  }

  if (expectations.honesty === "partial") {
    const graph = documents["13-dependency-graph.md"] || "";
    const health = documents["16-code-health.md"] || "";
    const exec = documents["00-executive-summary.md"] || "";
    const disclosed = /not analyzed|not supported|partial coverage|import-graph health is not available/i
      .test(`${graph}\n${health}\n${exec}`);
    if (!disclosed) {
      findings.push(finding(
        "labels",
        "error",
        "This repository is not fully analyzed, but the graph, health, and summary pages do not say what was left out.",
      ));
    }
  } else if (expectations.honesty === "unsupported") {
    const graph = documents["13-dependency-graph.md"] || "";
    const health = documents["16-code-health.md"] || "";
    const exec = documents["00-executive-summary.md"] || "";
    if (!/not supported/i.test(graph)) {
      findings.push(finding("labels", "error", "Unsupported language: dependency graph does not say the language is not supported yet.", "13-dependency-graph.md"));
    }
    if (!/not supported/i.test(health)) {
      findings.push(finding("labels", "error", "Unsupported language: code health does not say the language is not supported yet.", "16-code-health.md"));
    }
    if (/cycle-free/i.test(exec) || /\|\s*Circular Dependencies\s*\|\s*0\s*\|/i.test(exec)) {
      findings.push(finding("labels", "error", "Unsupported language: the summary claims the graph is cycle-free.", "00-executive-summary.md"));
    }
    if (/Overall Health:[^\n]*\d+\s*\/\s*100/.test(exec) && !/not available|not supported/i.test(exec)) {
      findings.push(finding("labels", "error", "Unsupported language: the summary prints a health score without saying the graph is unavailable.", "00-executive-summary.md"));
    }
  } else if (expectations.honesty === "supported") {
    const graph = documents["13-dependency-graph.md"] || "";
    if (graphMode(graph) === "unsupported") {
      findings.push(finding("labels", "error", "A supported language was reported as not supported.", "13-dependency-graph.md"));
    }
  }

  const catalog = documents["04-module-catalog.md"] || "";
  const inventory = tableAfterHeading(catalog, "Module Inventory");
  if (inventory) {
    const generic = inventory.rows.filter((row) => /^Application module\b/.test(plainCell(row[2] || "")));
    const productRows = inventory.rows.filter((row) => !/^\*Showing the top/.test(plainCell(row[0] || "")));
    for (const row of generic.slice(0, 6)) {
      findings.push(finding(
        "labels",
        "warning",
        `Generic role "Application module" on \`${plainCell(row[0])}\`.`,
        "04-module-catalog.md",
      ));
    }
    if (generic.length > 6) {
      findings.push(finding("labels", "warning", `${generic.length - 6} more modules use the generic "Application module" role.`, "04-module-catalog.md"));
    }
    if (expectations.honesty !== "unsupported" && productRows.length >= 3 && generic.length / productRows.length >= 0.8) {
      findings.push(finding(
        "labels",
        "error",
        `${generic.length} of ${productRows.length} catalog rows use the generic "Application module" role.`,
        "04-module-catalog.md",
      ));
    }
  }

  return findings;
}

async function checkHubQuality(documents, repoRoot, index) {
  const findings = [];
  const graph = documents["13-dependency-graph.md"] || "";
  const table = tableAfterHeading(graph, "Hub Modules");
  if (!table) return findings;
  for (const row of table.rows) {
    const key = plainCell(row[0]);
    if (!key) continue;
    if (isTestPath(key)) {
      findings.push(finding("labels", "error", `Test file \`${key}\` is listed as a hub.`, "13-dependency-graph.md"));
      continue;
    }
    if (await isDocOnlyHub(repoRoot, key, index)) {
      findings.push(finding("labels", "error", `JSDoc or typedef file \`${key}\` is listed as a runtime hub.`, "13-dependency-graph.md"));
    }
  }
  return findings;
}

async function isDocOnlyHub(repoRoot, rel, index, depth = 0) {
  if (!repoRoot || depth > 3) return false;
  const ext = path.posix.extname(rel).toLowerCase();
  if (!JS_EXTENSIONS.has(ext)) return false;
  let source = "";
  try {
    source = await fs.readFile(path.join(repoRoot, rel), "utf8");
  } catch {
    return false;
  }
  let classified;
  try {
    classified = classifyDocOnlyCandidate(source);
  } catch {
    return false;
  }
  if (!classified?.candidate) return false;
  if (!classified.runtimeSpecifiers || classified.runtimeSpecifiers.length === 0) return true;
  for (const spec of classified.runtimeSpecifiers) {
    if (!String(spec).startsWith(".")) return false;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
    const candidates = [resolved, `${resolved}.js`, `${resolved}.ts`, `${resolved}.tsx`, `${resolved}/index.js`];
    const hit = candidates.find((item) => index.files.has(item));
    if (!hit || !(await isDocOnlyHub(repoRoot, hit, index, depth + 1))) return false;
  }
  return true;
}

function overviewNumber(markdown, label) {
  const values = metricValues(markdown, label);
  if (values.length === 0) return null;
  return parseCount(values[0]);
}

function checkGraph(documents, ask) {
  const findings = [];
  const graph = documents["13-dependency-graph.md"] || "";
  const mode = graphMode(graph);
  const overview = documents["01-system-overview.md"] || "";
  const exec = documents["00-executive-summary.md"] || "";
  const flows = documents["07-data-flows.md"] || "";
  const health = documents["16-code-health.md"] || "";
  const catalog = documents["04-module-catalog.md"] || "";

  const moduleNumbers = [];
  const catalogTotal = /\*\*Total modules:\*\*\s*(\d+)/.exec(catalog);
  if (catalogTotal) moduleNumbers.push({ file: "04-module-catalog.md", value: Number(catalogTotal[1]) });
  const overviewModules = overviewNumber(overview, "Module Count");
  if (overviewModules != null) moduleNumbers.push({ file: "01-system-overview.md", value: overviewModules });
  const scale = /(\d+)\s+modules across\s+(\d+)\s+files/i.exec(exec);
  if (scale) moduleNumbers.push({ file: "00-executive-summary.md", value: Number(scale[1]) });
  if (moduleNumbers.length >= 2) {
    const first = moduleNumbers[0].value;
    for (const item of moduleNumbers.slice(1)) {
      if (item.value !== first) {
        findings.push(finding(
          "graph",
          "error",
          `Module count ${item.value} in ${item.file} does not match ${first} in ${moduleNumbers[0].file}.`,
          item.file,
        ));
      }
    }
  }
  const fileNumbers = [];
  const overviewFiles = overviewNumber(overview, "Total Files");
  if (overviewFiles != null) fileNumbers.push({ file: "01-system-overview.md", value: overviewFiles });
  if (scale) fileNumbers.push({ file: "00-executive-summary.md", value: Number(scale[2]) });
  if (fileNumbers.length === 2 && fileNumbers[0].value !== fileNumbers[1].value) {
    findings.push(finding(
      "graph",
      "error",
      `File count ${fileNumbers[1].value} does not match ${fileNumbers[0].value}.`,
      fileNumbers[1].file,
    ));
  }

  if (mode === "analyzed") {
    const loadTime = overviewNumber(graph, "Circular dependencies");
    const typeOnly = overviewNumber(graph, "Type-only cycles (not runtime, not counted)") || 0;
    const deferred = overviewNumber(graph, "Deferred import cycles (not load-time, not counted)") || 0;
    if (loadTime == null) {
      findings.push(finding("graph", "error", "Dependency graph overview has no circular-dependency count.", "13-dependency-graph.md"));
    } else {
      const listed = listedCount(graph, "Circular Dependencies", /and (\d+) more cycles\*/i);
      if (loadTime === 0 && listed != null) {
        findings.push(finding("graph", "error", "Overview says 0 load-time cycles but a circular-dependency section is present.", "13-dependency-graph.md"));
      }
      if (loadTime > 0 && listed == null) {
        findings.push(finding("graph", "error", `Overview says ${loadTime} load-time cycles but the circular-dependency section is missing.`, "13-dependency-graph.md"));
      }
      if (loadTime > 0 && listed != null && listed !== loadTime) {
        findings.push(finding("graph", "error", `Circular-dependency section lists ${listed} cycles but the overview says ${loadTime}.`, "13-dependency-graph.md"));
      }
      for (const [file, markdown] of [["01-system-overview.md", overview], ["00-executive-summary.md", exec]]) {
        const stated = overviewNumber(markdown, "Circular Dependencies");
        if (stated != null && stated !== loadTime) {
          findings.push(finding("graph", "error", `${file} says ${stated} circular dependencies but the graph says ${loadTime} load-time cycles.`, file));
        }
      }
    }

    const typeListed = listedCount(graph, "Type-only cycles", /and (\d+) more type-only cycles/i);
    if (typeOnly === 0 && typeListed != null) {
      findings.push(finding("graph", "error", "A type-only cycle section is present but the overview count is 0.", "13-dependency-graph.md"));
    }
    if (typeOnly > 0 && typeListed == null) {
      findings.push(finding("graph", "error", `Overview says ${typeOnly} type-only cycles but the section is missing.`, "13-dependency-graph.md"));
    }
    if (typeOnly > 0 && typeListed != null && typeListed !== typeOnly) {
      findings.push(finding("graph", "error", `Type-only section lists ${typeListed} but the overview says ${typeOnly}.`, "13-dependency-graph.md"));
    }

    const deferredListed = listedCount(graph, "Deferred import cycles", /and (\d+) more deferred cycles/i);
    if (deferred === 0 && deferredListed != null) {
      findings.push(finding("graph", "error", "A deferred-cycle section is present but the overview count is 0.", "13-dependency-graph.md"));
    }
    if (deferred > 0 && deferredListed == null) {
      findings.push(finding("graph", "error", `Overview says ${deferred} deferred cycles but the section is missing.`, "13-dependency-graph.md"));
    }
    if (deferred > 0 && deferredListed != null && deferredListed !== deferred) {
      findings.push(finding("graph", "error", `Deferred section lists ${deferredListed} but the overview says ${deferred}.`, "13-dependency-graph.md"));
    }

    const hubTable = tableAfterHeading(graph, "Hub Modules");
    const hubCount = hubTable ? hubTable.rows.filter((row) => plainCell(row[0])).length : 0;
    const flowHubs = overviewNumber(flows, "Hub Modules");
    if (flowHubs != null && flowHubs !== hubCount) {
      findings.push(finding("graph", "error", `Data flows says ${flowHubs} hub modules but the graph table has ${hubCount}.`, "07-data-flows.md"));
    }

    const analyzed = overviewNumber(health, "Files analyzed");
    const grades = tables(section(health, "Grade Distribution"))[0];
    if (analyzed != null && grades) {
      let sum = 0;
      let saw = 0;
      for (const row of grades.rows) {
        const letter = plainCell(row[0]).match(/\b([ABCDF])\b/);
        const count = parseCount(row[1]);
        if (!letter || count == null) continue;
        sum += count;
        saw += 1;
      }
      if (saw >= 5 && sum !== analyzed) {
        findings.push(finding("graph", "error", `Grade counts sum to ${sum} but code health says ${analyzed} files analyzed.`, "16-code-health.md"));
      }
    }

    if (ask) checkAsk(findings, { loadTime: loadTime || 0, typeOnly, deferred, hubTable, mode }, ask);
  } else if (mode === "unsupported") {
    if (ask) checkAsk(findings, { loadTime: 0, typeOnly: 0, deferred: 0, hubTable: null, mode }, ask);
  }

  return findings;
}

function answerText(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  return String(value.answer || "");
}

function parseAskCycles(text) {
  const typeMatch = /(\d+)\s+type-only cycle/i.exec(text);
  const deferredMatch = /(\d+)\s+deferred cycle/i.exec(text);
  return {
    unsupported: /not supported/i.test(text),
    deniesClaim: /not a claim/i.test(text),
    bareNone: /lists no cycles/i.test(text),
    noLoad: /no load-time cycles/i.test(text),
    typeOnly: typeMatch ? Number(typeMatch[1]) : 0,
    deferred: deferredMatch ? Number(deferredMatch[1]) : 0,
    mentionsTypeOnly: /type-only/i.test(text),
    mentionsDeferred: /deferred/i.test(text),
    listed: (text.match(/Cycle:/g) || []).length,
  };
}

function parseAskHubs(text) {
  const marker = "by importer count, are ";
  const start = text.indexOf(marker);
  if (start === -1) {
    return {
      none: /lists no hubs/i.test(text),
      unsupported: /not supported/i.test(text),
      hubs: [],
    };
  }
  let rest = text.slice(start + marker.length);
  const limit = /^(.*)\.\s+\d+ of \d+/s.exec(rest);
  rest = limit ? limit[1] : rest.replace(/\.\s*$/, "");
  const hubs = [];
  const re = /(.+?) \((\d+)\)(?:, |$)/g;
  let match;
  while ((match = re.exec(rest)) !== null) {
    hubs.push({ key: match[1].trim(), importedBy: Number(match[2]) });
  }
  return { none: false, unsupported: false, hubs };
}

function checkAsk(findings, graph, ask) {
  const cycles = parseAskCycles(answerText(ask.cycles));
  const hubs = parseAskHubs(answerText(ask.hubs));
  if (graph.mode === "unsupported") {
    if (!cycles.unsupported || !cycles.deniesClaim) {
      findings.push(finding("graph", "error", "ask cycle answer does not say the language is unsupported, or it could be read as a claim of no cycles."));
    }
    if (!hubs.unsupported && !hubs.none) {
      findings.push(finding("graph", "error", "ask hub answer does not say the language is unsupported."));
    }
    if (cycles.bareNone && !cycles.deniesClaim) {
      findings.push(finding("graph", "error", "ask says there are no cycles on an unsupported language."));
    }
    return;
  }

  if (cycles.unsupported) {
    findings.push(finding("graph", "error", "ask says import analysis is unsupported, but the graph page has an overview."));
    return;
  }
  if (graph.loadTime > 0 && (cycles.bareNone || cycles.noLoad) && cycles.listed === 0) {
    findings.push(finding("graph", "error", `Graph lists ${graph.loadTime} load-time cycles but ask says there are none.`));
  }
  if (graph.loadTime === 0 && graph.typeOnly === 0 && graph.deferred === 0) {
    if (!cycles.bareNone && !cycles.noLoad && cycles.listed > 0) {
      findings.push(finding("graph", "error", "Graph lists no cycles but ask describes a cycle."));
    }
  }
  if (graph.typeOnly > 0) {
    if (!cycles.mentionsTypeOnly || cycles.bareNone) {
      findings.push(finding("graph", "error", `Graph has ${graph.typeOnly} type-only cycles but ask does not name them separately from load-time cycles.`));
    } else if (cycles.typeOnly !== graph.typeOnly) {
      findings.push(finding("graph", "error", `ask says ${cycles.typeOnly} type-only cycles but the graph says ${graph.typeOnly}.`));
    }
  }
  if (graph.deferred > 0) {
    if (!cycles.mentionsDeferred || cycles.bareNone) {
      findings.push(finding("graph", "error", `Graph has ${graph.deferred} deferred cycles but ask does not name them separately from load-time cycles.`));
    } else if (cycles.deferred !== graph.deferred) {
      findings.push(finding("graph", "error", `ask says ${cycles.deferred} deferred cycles but the graph says ${graph.deferred}.`));
    }
  }
  if (graph.loadTime === 0 && (graph.typeOnly > 0 || graph.deferred > 0) && !cycles.noLoad) {
    findings.push(finding("graph", "error", "ask does not say there are no load-time cycles while type-only or deferred cycles exist."));
  }

  const docHubs = (graph.hubTable?.rows || []).map((row) => plainCell(row[0])).filter(Boolean);
  if (hubs.unsupported) {
    findings.push(finding("graph", "error", "ask says hubs are unsupported, but the graph page lists the import graph."));
  } else if (docHubs.length === 0 && !hubs.none && hubs.hubs.length > 0) {
    findings.push(finding("graph", "error", "ask names hubs but the dependency graph has no hub table."));
  } else if (docHubs.length > 0 && hubs.none) {
    findings.push(finding("graph", "error", "ask says there are no hubs but the dependency graph lists hubs."));
  } else if (hubs.hubs.length > 0) {
    const expected = docHubs.slice(0, hubs.hubs.length);
    for (let i = 0; i < hubs.hubs.length; i++) {
      if (hubs.hubs[i].key !== expected[i]) {
        findings.push(finding(
          "graph",
          "error",
          `ask hub \`${hubs.hubs[i].key}\` does not match graph hub \`${expected[i] || "(none)"}\` at position ${i + 1}.`,
        ));
        break;
      }
    }
  }
}

function checkSignal(documents, previousDocuments) {
  const findings = [];
  for (const [file, markdown] of Object.entries(documents)) {
    const seenHeads = new Map();
    for (const heading of headings(markdown)) {
      // Level 3 and below repeat once per domain or flow. That is the page template.
      // A repeated level-1 or level-2 heading is the same section twice.
      if (heading.level > 2) continue;
      const key = `${heading.level}:${heading.text}`;
      seenHeads.set(key, (seenHeads.get(key) || 0) + 1);
    }
    for (const [key, count] of seenHeads) {
      if (count > 1) {
        findings.push(finding("signal", "warning", `${file} repeats heading "${key.slice(2)}" ${count} times.`, file));
      }
    }
    const duplicateRows = [];
    for (const table of tables(markdown)) {
      const seen = new Map();
      for (const row of table.rows) {
        const key = row.map(plainCell).join(" | ");
        if (!key.trim()) continue;
        seen.set(key, (seen.get(key) || 0) + 1);
      }
      for (const [key, count] of seen) {
        if (count > 1) duplicateRows.push({ key, count, line: table.line });
      }
    }
    for (const row of duplicateRows.slice(0, 4)) {
      findings.push(finding("signal", "warning", `${file} has a duplicate table row (${row.count} times): ${row.key.slice(0, 120)}`, `${file}:${row.line}`));
    }
    if (duplicateRows.length > 4) {
      findings.push(finding("signal", "warning", `${file} has ${duplicateRows.length - 4} more duplicate table rows.`, file));
    }
  }

  if (previousDocuments) {
    const currentKeys = Object.keys(documents).sort();
    const previousKeys = Object.keys(previousDocuments).sort();
    if (currentKeys.join("\n") !== previousKeys.join("\n")) {
      findings.push(finding("signal", "error", "A second generation wrote a different set of files."));
    }
    for (const file of currentKeys) {
      if (!(file in previousDocuments)) continue;
      if (normalizeDoc(documents[file]) !== normalizeDoc(previousDocuments[file])) {
        findings.push(finding("signal", "error", `${file} is not byte-for-byte stable across two generations.`, file));
      }
    }
  }
  return findings;
}

function roundScore(dimensions) {
  let weighted = 0;
  let weight = 0;
  for (const dimension of dimensions) {
    weighted += dimension.score * dimension.weight;
    weight += dimension.weight;
  }
  if (!weight) return 0;
  return Math.round(weighted / weight);
}

export async function evaluateDocumentation({
  id = "repo",
  repoRoot = "",
  documents,
  docsDir = "",
  previousDocuments = null,
  ask = null,
  expectations = {},
  threshold,
  index = null,
} = {}) {
  const docs = documents || (docsDir ? await readMarkdownDir(docsDir) : {});
  const tree = index || await indexRepo(repoRoot);
  const limit = Number.isFinite(threshold)
    ? threshold
    : (Number.isFinite(expectations.minScore) ? expectations.minScore : 70);

  const grouped = {
    structure: checkStructure(docs, expectations),
    citations: checkCitations(docs, tree),
    labels: [
      ...checkLabels(docs, expectations),
      ...(await checkHubQuality(docs, repoRoot, tree)),
    ],
    graph: checkGraph(docs, ask),
    signal: checkSignal(docs, previousDocuments),
  };

  const dimensions = Object.keys(WEIGHTS).map((key) => ({
    id: key,
    title: TITLES[key],
    weight: WEIGHTS[key],
    score: dimensionScore(grouped[key]),
    findings: grouped[key],
  }));
  const findings = dimensions.flatMap((dimension) => dimension.findings);
  const overall = roundScore(dimensions);
  const errors = findings.filter((item) => item.severity === "error").length;
  return {
    id: expectations.id || id,
    repoRoot,
    overall,
    threshold: limit,
    passed: overall >= limit && errors === 0,
    errors,
    warnings: findings.filter((item) => item.severity === "warning").length,
    dimensions: dimensions.map(({ id: dimensionId, title, weight, score, findings: dimensionFindings }) => ({
      id: dimensionId,
      title,
      weight,
      score,
      findings: dimensionFindings,
    })),
    findings,
  };
}

export function applyBaseline(card, baseline) {
  if (!baseline || !baseline.repos) return card;
  const tolerance = Number.isFinite(baseline.tolerance) ? baseline.tolerance : 5;
  const previous = baseline.repos[card.id]?.overall;
  if (typeof previous !== "number") return card;
  const delta = card.overall - previous;
  if (delta >= -tolerance) {
    return { ...card, baseline: { previous, delta, tolerance } };
  }
  const regression = finding(
    "signal",
    "error",
    `Overall score ${card.overall} dropped ${Math.abs(delta)} points from the baseline ${previous} (tolerance ${tolerance}).`,
  );
  const findings = [...card.findings, regression];
  const dimensions = card.dimensions.map((dimension) => {
    if (dimension.id !== "signal") return dimension;
    const nextFindings = [...dimension.findings, regression];
    return { ...dimension, findings: nextFindings, score: dimensionScore(nextFindings) };
  });
  return {
    ...card,
    dimensions,
    findings,
    errors: findings.filter((item) => item.severity === "error").length,
    warnings: findings.filter((item) => item.severity === "warning").length,
    overall: roundScore(dimensions),
    passed: false,
    baseline: { previous, delta, tolerance },
  };
}

export function renderScorecard(cards) {
  const lines = [
    "# Doc quality scorecard",
    "",
    "| Repo | Overall | Status | Structure | Citations | Labels | Graph | Signal | Errors |",
    "|------|---------|--------|-----------|-----------|--------|-------|--------|--------|",
  ];
  for (const card of cards) {
    const score = Object.fromEntries(card.dimensions.map((dimension) => [dimension.id, dimension.score]));
    lines.push(`| ${card.id} | ${card.overall} | ${card.passed ? "pass" : "fail"} | ${score.structure ?? ""} | ${score.citations ?? ""} | ${score.labels ?? ""} | ${score.graph ?? ""} | ${score.signal ?? ""} | ${card.errors} |`);
  }
  lines.push("");
  const threshold = cards.map((card) => `${card.id} ${card.threshold}`).join(", ");
  if (threshold) lines.push(`Pass threshold: ${threshold}. A card fails when the overall score is below its threshold or any error finding is present.`);
  lines.push("");
  for (const card of cards) {
    lines.push(`## ${card.id}`);
    lines.push("");
    if (card.baseline) {
      lines.push(`Baseline ${card.baseline.previous}, delta ${card.baseline.delta}.`);
      lines.push("");
    }
    if (card.findings.length === 0) {
      lines.push("No findings.");
      lines.push("");
      continue;
    }
    for (const item of card.findings) {
      const where = item.evidence ? ` (${item.evidence})` : "";
      lines.push(`- ${item.severity} [${item.dimension}] ${item.message}${where}`);
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function scorecardDocument(cards) {
  return {
    version: 1,
    repos: cards.map((card) => ({
      id: card.id,
      overall: card.overall,
      passed: card.passed,
      threshold: card.threshold,
      errors: card.errors,
      warnings: card.warnings,
      dimensions: card.dimensions.map(({ id, title, weight, score }) => ({ id, title, weight, score })),
      findings: card.findings,
      ...(card.baseline ? { baseline: card.baseline } : {}),
    })),
  };
}
