// Build structured AI context from deterministic scan results

import { groupModulesByDomain, moduleEvidence, pathHasKeyword, stripContainerSegments, hasContainerSegment, projectHasHttpApiEvidence } from "./domain-inference.js";
import { isDevArtifactPath, isTestPath, isToolingPath, trimTrailingSlashes } from "../utils/path-roles.js";

/**
 * Compute per-module dependency metrics from the dep graph.
 * Returns a Map<normalizedKey, { fanIn, fanOut, isHub, isOrphan, isLeaf, isOrchestrator }>.
 */
export function computeModuleDepMetrics(depGraph) {
  const metrics = new Map();
  if (!depGraph?.nodes) return metrics;

  const hubThreshold = Math.max(3, Math.floor(depGraph.nodes.length * 0.05));

  for (const node of depGraph.nodes) {
    const fanIn = node.importedBy.length;
    const fanOut = node.imports.length;
    metrics.set(node.key, {
      fanIn,
      fanOut,
      isHub: fanIn >= hubThreshold,
      isOrphan: fanIn === 0 && fanOut === 0,
      isLeaf: fanOut === 0 && fanIn > 0,
      isOrchestrator: fanOut >= 5 && fanIn < fanOut,
    });
  }
  return metrics;
}

/**
 * Find the module a file belongs to: the module with the longest key that is a path
 * prefix of the file. Files at the repository root belong to the flat module
 * (the directory name, or the legacy key `root`).
 */
function flatModuleKey(modules) {
  const marked = modules.find((mod) => mod.flat);
  if (marked) return marked.key;
  return modules.some((mod) => mod.key === "root") ? "root" : null;
}

function buildModuleLookup(modules) {
  const keys = modules.map((m) => m.key).sort((x, y) => y.length - x.length);
  const flatKey = flatModuleKey(modules);
  const cache = new Map();
  return (file) => {
    const norm = String(file || "").replace(/\\/g, "/");
    if (cache.has(norm)) return cache.get(norm);
    let found = null;
    for (const key of keys) {
      if (key === flatKey) continue;
      if (norm === key || norm.startsWith(`${key}/`)) { found = key; break; }
    }
    if (!found && !norm.includes("/") && flatKey) found = flatKey;
    cache.set(norm, found);
    return found;
  };
}

/**
 * Build a module-level dep metrics map from file-level edges.
 * moduleKey → { fanIn, fanOut, internalEdges, isHub, isOrphan, isLeaf, isOrchestrator }
 * fanIn and fanOut count distinct other modules, not file-to-file edges, so a folder
 * of 77 test files that imports one helper 77 times still has a fan-out of 1.
 */
export function computeModuleLevelMetrics(depGraph, modules) {
  if (!depGraph?.nodes || depGraph.nodes.length === 0 || !modules) return new Map();

  const moduleOf = buildModuleLookup(modules);
  const fileToModule = new Map();
  for (const node of depGraph.nodes) {
    fileToModule.set(node.key, moduleOf(node.file || node.key));
  }

  const importedFrom = new Map(); // module -> Set of modules it imports
  const importersOf = new Map();  // module -> Set of modules importing it
  const productImportersOf = new Map(); // same, excluding test modules
  const fileCounts = new Map();
  const internalEdges = new Map(); // module -> imports between its own files
  for (const node of depGraph.nodes) {
    const from = fileToModule.get(node.key);
    if (!from) continue;
    fileCounts.set(from, (fileCounts.get(from) || 0) + 1);
    for (const target of node.imports) {
      const to = fileToModule.get(target);
      if (!to) continue;
      if (to === from) {
        internalEdges.set(from, (internalEdges.get(from) || 0) + 1);
        continue;
      }
      if (!importedFrom.has(from)) importedFrom.set(from, new Set());
      if (!importersOf.has(to)) importersOf.set(to, new Set());
      importedFrom.get(from).add(to);
      importersOf.get(to).add(from);
      // Colocated tests (`src/a/helper.test.js`) sit in a product module.
      // The file path decides, not only the module key.
      const fromFile = node.file || node.key;
      if (!isTestPath(fromFile) && !isTestPath(from)) {
        if (!productImportersOf.has(to)) productImportersOf.set(to, new Set());
        productImportersOf.get(to).add(from);
      }
    }
  }

  const moduleLevelMap = new Map();
  const hubThreshold = Math.max(3, Math.floor(modules.length * 0.15));
  for (const mod of modules) {
    if (!fileCounts.has(mod.key)) continue;
    const fanIn = importersOf.get(mod.key)?.size || 0;
    const productFanIn = productImportersOf.get(mod.key)?.size || 0;
    const testFanIn = Math.max(0, fanIn - productFanIn);
    const fanOut = importedFrom.get(mod.key)?.size || 0;
    // A library imported only by its own tests is not shared infrastructure.
    // Test modules still count every importer, including other tests.
    const countedFanIn = isTestPath(mod.key) ? fanIn : productFanIn;
    const testOnly = !isTestPath(mod.key) && productFanIn === 0 && testFanIn > 0 && fanOut === 0;
    moduleLevelMap.set(mod.key, {
      fanIn,
      productFanIn,
      testFanIn,
      fanOut,
      internalEdges: internalEdges.get(mod.key) || 0,
      isHub: countedFanIn >= hubThreshold,
      isOrphan: !testOnly && countedFanIn === 0 && fanOut === 0,
      isLeaf: fanOut === 0 && countedFanIn > 0,
      isOrchestrator: fanOut >= 5 && countedFanIn < fanOut,
      testOnly,
    });
  }

  return moduleLevelMap;
}

/**
 * Is this project a command-line tool? Package metadata decides when it is known
 * (a library with a build helper in `bin/` is a library). Otherwise a CLI pattern does.
 */
export function isCliProject(context) {
  const kind = context?.project?.kind;
  if (kind === "cli") return true;
  if (kind === "library" || kind === "action") return false;
  return (context?.patterns || []).some((p) => String(p).toLowerCase().startsWith("cli tool"));
}

/** A GitHub Action: used from workflows (`uses:`), not imported or run from a terminal. */
export function isActionProject(context) {
  return context?.project?.kind === "action";
}

/** "GitHub Action (node24, runs `dist/index.js`)" for the overview tables. */
export function describeAction(context) {
  const action = context?.project?.githubAction;
  if (!action) return "GitHub Action";
  const runs = action.using?.startsWith("node") && action.main ? `, runs \`${action.main}\`` : "";
  return `GitHub Action (${action.using}${runs})`;
}

export function isLibraryProject(context) {
  return context?.project?.kind === "library";
}

/**
 * Top-level folders for the onboarding "Repository Structure" table: the configured
 * module roots, plus top-level folders whose modules no root covers (a Maven module
 * `api/` when module_roots lists only `ui`). Configured order first, then the added
 * folders, largest first.
 */
export function repositoryRoots(moduleRoots = [], modules = [], layoutDirs = []) {
  const roots = (moduleRoots || []).map((root) => String(root).replace(/\\/g, "/")).map(trimTrailingSlashes).filter(Boolean);
  const extras = (layoutDirs || []).map((dir) => String(dir).replace(/\\/g, "/")).map(trimTrailingSlashes).filter(Boolean);
  if (!Array.isArray(modules) || modules.length === 0) {
    return [...roots, ...extras.filter((dir) => !roots.includes(dir))];
  }
  const covers = (root, key) => root === "." || key === root || key.startsWith(`${root}/`);
  const extra = new Map();
  for (const mod of modules) {
    const key = String(mod.key || "");
    // Files at the repository root (the flat module) are not a folder.
    if (!key || mod.flat || key === "root") continue;
    if (roots.some((root) => covers(root, key))) continue;
    const top = key.split("/")[0];
    extra.set(top, (extra.get(top) || 0) + (mod.fileCount || 0));
  }
  const added = [...extra.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([top]) => top);
  return [...roots, ...added.filter((top) => !roots.includes(top)), ...extras.filter((dir) => !roots.includes(dir) && !added.includes(dir))];
}

export function buildAIContext(scanResult, config, depGraph = null) {
  const { filesCount, modules, api, pages, metadata } = scanResult;
  
  // Get domain hints from config if available
  const customHints = config.domains 
    ? Object.entries(config.domains).map(([key, domain]) => ({
        match: domain.match || [],
        domain: key,
        description: domain.description || key
      }))
    : [];
  
  // Group modules by business domain
  const httpSignals = { frameworks: metadata?.frameworks, api };
  const projectHttp = projectHasHttpApiEvidence(httpSignals);
  const domainGroups = groupModulesByDomain(modules, customHints, depGraph, httpSignals);
  
  // Compute module-level dependency metrics
  const moduleMetrics = computeModuleLevelMetrics(depGraph, modules);
  
  // Identify top modules with enriched types. Product source outranks a docs
  // site and a large test tree, which used to take the "high priority" slots
  // only because they had more files.
  const topModules = [...modules]
    .sort((a, b) => onboardingRank(a) - onboardingRank(b) || b.fileCount - a.fileCount || String(a.key).localeCompare(String(b.key)))
    .slice(0, 15)
    .map(m => ({
      key: m.key,
      fileCount: m.fileCount,
      docsSite: Boolean(m.docsSite),
      type: m.fixture ? "test"
        : (m.goPackage && (m.flat || m.goLibrary || m.goMain) ? (m.goMain ? "cli" : "library") : inferModuleType(m.flat ? "" : m.key, withProjectHttp(moduleEvidence(m.key, depGraph), projectHttp))),
      depRole: describeModuleRole(m, moduleMetrics),
    }));
  
  // Categorize routes
  const pageRoutes = pages?.slice(0, 50).map(p => ({
    path: p.path,
    file: p.file,
    type: "page"
  })) || [];
  
  const apiRoutes = api?.slice(0, 50).map(a => ({
    path: a.path,
    file: a.file,
    methods: a.methods,
    type: "api"
  })) || [];
  
  // Build technology profile
  const techStack = {
    frameworks: metadata?.frameworks || [],
    languages: metadata?.languages ? [...metadata.languages] : [],
    buildTools: metadata?.buildTools || [],
    testFrameworks: metadata?.testFrameworks || [],
    setup: metadata?.setup || { install: [], test: [], manifests: [] },
  };
  
  // Identify key architectural patterns (verified against dep graph when available)
  const patterns = inferArchitecturalPatterns(modules, depGraph, metadata?.projectKind, {
    lsp: metadata?.lsp || null,
    frameworks: metadata?.frameworks || [],
    languages: metadata?.languages ? [...metadata.languages] : [],
    apiRoutes: api || [],
  });
  
  // Build compact context object
  return {
    project: {
      name: config.project.name,
      kind: metadata?.projectKind || "unknown",
      goMainFiles: metadata?.goMainFiles || [],
      ...(metadata?.lsp ? { lsp: metadata.lsp } : {}),
      ...(metadata?.githubAction ? { githubAction: metadata.githubAction } : {}),
      filesScanned: filesCount,
      modulesDetected: modules.length,
      pagesDetected: pages?.length || 0,
      apiRoutesDetected: api?.length || 0
    },
    
    domains: domainGroups.map(d => ({
      name: d.name,
      description: d.description,
      moduleCount: d.modules.length,
      fileCount: d.totalFiles,
      topModules: d.modules.slice(0, 5).map(m => m.key)
    })),
    
    topModules,
    
    routes: {
      pages: pageRoutes,
      apis: apiRoutes
    },
    
    techStack,
    
    patterns,

    findings: inferFindings(depGraph),
    
    repoRoots: repositoryRoots(config.module_roots || [], modules, metadata?.layoutDirs || []),

    // Monorepo workspace metadata (if detected)
    monorepo: scanResult.monorepo?.isMonorepo ? {
      tool: scanResult.monorepo.tool,
      packageCount: scanResult.monorepo.packages.length,
      packages: scanResult.monorepo.packages.slice(0, 20).map(p => ({
        name: p.name,
        path: p.path,
      })),
    } : undefined,
  };
}

function inferModuleType(modulePath, evidence = {}) {
  // `src` and `lib` only say where code lives. `lib/ogg` is typed by `ogg`, and a bare
  // `lib` is the project's source, not a "shared library" layer.
  const typedPath = stripContainerSegments(modulePath);
  const fromContainer = hasContainerSegment(modulePath);
  const has = (keyword) => pathHasKeyword(typedPath, keyword);
  // Page, route, and view describe a folder of pages. A build script called
  // `build-pages.js` is not one.
  const isFile = /\.[a-z0-9]+$/i.test(String(modulePath).split("/").pop() || "");
  const hasDirectory = (keyword) => pathHasKeyword(directoryPath(typedPath), keyword);

  if (has("test") || has("spec")) return "test";
  // `api` is a public library surface unless this project actually serves HTTP,
  // or the same path also names routes or endpoints (`src/api/routes`).
  if (has("api") && !evidence.http && !has("route") && !has("endpoint")) return "public-api";
  if (has("api") || has("endpoint")) return "api";
  if (has("component") || has("widget")) return "ui";
  if (has("lib") || has("util") || has("helper") || has("common") || has("shared")) return "library";
  if (has("hook") && evidence.react) return "hooks";
  if (has("store") || has("state") || has("redux") || has("zustand")) return "state";
  if (isFile ? (hasDirectory("page") || hasDirectory("route") || hasDirectory("view")) : (has("page") || has("route") || has("view"))) return "route";
  if (has("config") || has("setting") || has("env")) return "config";
  if (has("core") || has("kernel") || has("foundation")) return "core";
  if (has("render") || has("template") || has("format")) return "renderer";
  if (has("publish") || has("output") || has("export")) return "publisher";
  if (has("analyz") || has("inspect") || has("detect")) return "analyzer";
  if (has("plugin") || has("extension") || has("addon")) return "plugin";
  if (has("deliver") || has("dispatch") || has("send")) return "delivery";
  if (has("doc") || has("generate")) return "documentation";
  if (has("integrat") || has("connect") || has("adapter")) return "integration";
  if (has("cli") || has("command") || has("bin")) return "cli";
  if (has("ai") || has("llm") || has("openai") || has("prompt")) return "ai";
  if (has("auth") || has("login") || has("session")) return "auth";
  if (has("data") || has("db") || has("schema")) return "data";
  if (has("middleware")) return "middleware";
  if (has("service")) return "service";
  if (has("app")) return "app";

  return fromContainer ? "source" : "other";
}

const isTestEvidence = isTestPath;

const API_DIRECTORY_SEGMENTS = new Set([
  "api", "apis", "route", "routes",
  "endpoint", "endpoints",
]);
// GUI, CLI, and Go libraries use these names without exposing HTTP.
// They count only when the project is a web stack (lazygit's
// `pkg/gui/controllers`, grpc-go's `internal/xds/httpfilter/router`).
const HANDLER_DIRECTORY_SEGMENTS = new Set([
  "controller", "controllers", "handler", "handlers",
  "router", "routers",
]);

function projectLooksWeb(signals = {}) {
  const frameworks = signals.frameworks || [];
  if (frameworks.some((name) => /next|express|hono|fastify|koa|nest|gin|echo|fiber|asp\.net|spring|actix|django|fastapi|flask/i.test(String(name)))) {
    return true;
  }
  const languages = (signals.languages || []).map((name) => String(name).toLowerCase());
  return languages.some((name) => name === "javascript" || name === "typescript" || name === "node.js");
}

function hasApiDirectory(modulePath, includeHandlers, httpEvidence = false) {
  return directoryPath(modulePath)
    .split("/")
    .some((segment) => {
      const name = segment.toLowerCase();
      if (name === "api" || name === "apis") return httpEvidence;
      if (API_DIRECTORY_SEGMENTS.has(name)) return true;
      return includeHandlers && HANDLER_DIRECTORY_SEGMENTS.has(name);
    });
}

function withProjectHttp(evidence, projectHttp) {
  return { ...evidence, http: Boolean(evidence?.http || projectHttp) };
}

function directoryPath(modulePath) {
  const parts = String(modulePath || "").replace(/\\/g, "/").split("/");
  const last = parts[parts.length - 1] || "";
  if (/\.[a-z0-9]+$/i.test(last)) parts.pop();
  return parts.join("/");
}

function onboardingRank(mod) {
  if (mod?.docsSite) return 2;
  if (mod?.fixture || isTestPath(mod?.key || "")) return 2;
  if (/^docs_src(\/|$)/.test(mod?.key || "")) return 1;
  return 0;
}

function inferArchitecturalPatterns(modules, depGraph = null, projectKind = null, signals = {}) {
  const patterns = [];
  // Tutorials, examples, and tests are not evidence that the product is a CLI.
  const production = modules.filter((module) => !isTestEvidence(module.key)
    && !isToolingPath(module.key)
    && !isDevArtifactPath(module.key));
  const tests = modules.filter((module) => isTestEvidence(module.key));
  const keys = production.map(m => m.key.toLowerCase());

  // `lib` and `src` only say where code lives, so they never count as evidence for a pattern.
  const has = (keyword) => keys.some((key) => (
    keyword.includes("/") ? key.includes(keyword) : pathHasKeyword(stripContainerSegments(key), keyword)
  ));
  const matchingKeys = (keywords, source = production) => {
    const found = [];
    for (const keyword of keywords) {
      for (const module of source) {
        const key = module.key;
        const matched = keyword.includes("/")
          ? key.toLowerCase().includes(keyword)
          : pathHasKeyword(stripContainerSegments(key), keyword);
        if (matched && !found.includes(key)) found.push(key);
      }
    }
    return found;
  };
  const cite = (label, keywords, extra = "", source = production) => {
    const found = matchingKeys(keywords, source);
    if (found.length === 0 && !extra) return;
    const sample = found.slice(0, 3).map((key) => `\`${key}\``).join(", ");
    const more = found.length > 3 ? ` (+${found.length - 3} more)` : "";
    const where = sample ? `${sample}${more}` : "";
    const detail = [where, extra].filter(Boolean).join("; ");
    patterns.push(detail ? `${label} — ${detail}` : label);
  };
  const externalNames = depGraph?.externalDeps || [];
  const importsReact = externalNames.some((name) => name === "react" || name === "react-dom" || name.startsWith("react/"));
  const importsAi = externalNames.some((name) => /(^|\/)(openai|anthropic|langchain|ollama)(\/|$)/i.test(name) || name.startsWith("@anthropic-ai/") || name.startsWith("@ai-sdk/"));

  // Compute module-level metrics for verification
  const moduleMetrics = depGraph ? computeModuleLevelMetrics(depGraph, modules) : new Map();
  
  // Verify pattern: a module matching `keyword` has high fan-in (truly central)
  const verifyHub = (keyword) => {
    for (const [mKey, m] of moduleMetrics) {
      if (isTestEvidence(mKey)) continue;
      if (mKey.toLowerCase().includes(keyword) && m.fanIn >= 3) return true;
    }
    return false;
  };

  // Verify pattern: modules matching keyword have mostly outbound deps (orchestrators)
  const verifyOrchestrator = (keyword) => {
    for (const [mKey, m] of moduleMetrics) {
      if (isTestEvidence(mKey)) continue;
      if (mKey.toLowerCase().includes(keyword) && m.fanOut >= 3) return true;
    }
    return false;
  };
  
  // Web framework patterns. Each line names the modules (or imports) that triggered it.
  // A directory named `app` is not the Next.js App Router unless Next.js is detected.
  const isNext = (signals.frameworks || []).some((name) => /next/i.test(String(name)));
  if (isNext && has("app/")) cite("Next.js App Router", ["app/"]);
  if (isNext && has("pages/")) cite("Next.js Pages Router", ["pages/"]);
  if (has("component") && has("lib")) cite("Layered component architecture", ["component", "lib"]);
  if (has("hook") && importsReact) cite("React hooks pattern", ["hook"], "imports react");
  if (has("store") || has("state") || has("redux") || has("zustand")) {
    cite("Centralized state management", ["store", "state", "redux", "zustand"]);
  }

  const includeHandlers = projectLooksWeb(signals);
  // `api/` is an HTTP route pattern only with a web framework or a detected HTTP route.
  // A JavaScript `src/router` still counts, because `router` is a handler directory on a web stack.
  const httpEvidence = projectHasHttpApiEvidence({ frameworks: signals.frameworks, api: signals.apiRoutes });
  const hasApiRouteEvidence = () => production.some((module) => hasApiDirectory(module.key, includeHandlers, httpEvidence));
  if (hasApiRouteEvidence()) {
    const found = production
      .filter((module) => hasApiDirectory(module.key, includeHandlers, httpEvidence))
      .map((module) => module.key);
    const sample = found.slice(0, 3).map((key) => `\`${key}\``).join(", ");
    const more = found.length > 3 ? ` (+${found.length - 3} more)` : "";
    patterns.push(`API route pattern — ${sample}${more}`);
  }

  // A directory named core/ or kernel/ is evidence. A file called core.ts is not:
  // it is as likely a cross-platform entry point as a kernel.
  const coreDirs = production
    .filter((module) => directoryPath(module.key).split("/").some((segment) => ["core", "kernel"].includes(segment.toLowerCase())))
    .map((module) => module.key);
  if (coreDirs.length > 0) {
    const note = moduleMetrics.size > 0 && verifyHub("core")
      ? "high fan-in"
      : "";
    const sample = coreDirs.slice(0, 3).map((key) => `\`${key}\``).join(", ");
    const more = coreDirs.length > 3 ? ` (+${coreDirs.length - 3} more)` : "";
    patterns.push(`Core/kernel architecture — ${[`${sample}${more}`, note].filter(Boolean).join("; ")}`);
  }

  if (has("plugin") || has("extension")) {
    const verified = moduleMetrics.size > 0 && (verifyHub("plugin") || verifyOrchestrator("plugin") || verifyHub("loader"));
    cite("Plugin system", ["plugin", "extension"], verified ? "loader or registry fan-in" : "");
  }

  if (has("middleware")) cite("Middleware pipeline", ["middleware"]);

  if (has("render") || has("template")) {
    const note = moduleMetrics.size > 0 && verifyOrchestrator("render") ? "multi-output fan-out" : "";
    cite("Renderer pipeline", ["render", "template"], note);
  }

  if (has("publish") || has("output")) {
    const note = moduleMetrics.size > 0 && verifyOrchestrator("publish") ? "multiple publish targets" : "";
    cite("Multi-output publishing", ["publish", "output"], note);
  }

  if (has("analyz") || has("detect") || has("inspect")) cite("Analysis pipeline", ["analyz", "detect", "inspect"]);
  // A library's `bin/` folder is build tooling. A `bin/` directory on its own is not
  // a command-line product: Ruby apps keep helper scripts there. Only a project
  // already classified as a CLI (package.json bin, or a Go command) gets this pattern.
  if (projectKind === "cli" && (has("cli") || has("command") || has("bin"))) cite("CLI tool architecture", ["cli", "command", "bin"]);

  if (has("util") || has("helper") || has("lib")) {
    const verified = moduleMetrics.size > 0 && verifyHub("util") || verifyHub("helper") || verifyHub("lib");
    cite("Shared utility layer", ["util", "helper", "lib"], verified ? "high fan-in" : "");
  }

  if (has("integrat") || has("adapter") || has("connect")) cite("Integration adapters", ["integrat", "adapter", "connect"]);
  if (has("ai") || has("llm") || has("openai") || has("anthropic") || importsAi) {
    const aiPackages = externalNames.filter((name) => /(^|\/)(openai|anthropic|langchain|ollama)(\/|$)/i.test(name) || name.startsWith("@anthropic-ai/") || name.startsWith("@ai-sdk/"));
    cite("AI/LLM integration", ["ai", "llm", "openai", "anthropic"], aiPackages.length ? `imports ${aiPackages.slice(0, 3).join(", ")}` : "");
  }
  if (has("deliver") || has("dispatch")) cite("Delivery pipeline", ["deliver", "dispatch"]);
  if (tests.length) cite("Dedicated test infrastructure", ["test", "spec"], "", tests);

  if (signals.lsp) {
    const where = (signals.lsp.evidence || []).slice(0, 3).map((item) => `\`${item}\``).join(", ");
    patterns.push(where ? `Language server (LSP) — ${where}` : "Language server (LSP)");
  }

  // Structural patterns from dep graph (not keyword-based)
  if (depGraph?.stats) {
    // Only a fully analyzed codebase can be called acyclic.
    if (depGraph.stats.cycles === 0 && depGraph.stats.totalEdges > 10 && depGraph.coverage?.status !== "partial") {
      patterns.push("Acyclic dependency graph — clean layering");
    }
  }

  return patterns;
}

/**
 * Warnings about the code that are not architectural patterns, for example
 * circular dependencies. Docs list these as findings, never as a pattern.
 */
export function inferFindings(depGraph = null) {
  const findings = [];
  const cycles = depGraph?.stats?.cycles;
  if (cycles > 0) {
    findings.push(`⚠️ ${cycles} circular dependency cycle${cycles === 1 ? "" : "s"} detected`);
  }
  return findings;
}

/**
 * Generate a dependency-aware role description for a module.
 */
/**
 * Role shown on a module. A Go library package at the repository root is the
 * package callers import. Tutorials importing it do not make it a leaf, and it
 * is not "files that happen to sit at the root".
 */
export function describeModuleRole(module, moduleMetrics) {
  const role = describeModuleDepRole(module?.key, moduleMetrics);
  if (module?.goPackage && module.flat && !module.goMain) {
    if (!role || /^(Leaf module|Isolated )/.test(role)) {
      return "Public library package (the package other code imports)";
    }
  }
  return role;
}

function describeModuleDepRole(moduleKey, moduleMetrics) {
  const m = moduleMetrics.get(moduleKey);
  if (!m) return null;
  if (m.testOnly) return null;

  const inbound = isTestPath(moduleKey || "") ? m.fanIn : (m.productFanIn ?? m.fanIn);
  // A module whose files import each other but nothing in other modules is
  // self-contained, not isolated: a Maven module or app folder with 5,000 internal edges.
  if (m.isOrphan && m.internalEdges > 0) return `Self-contained (${m.internalEdges} import${m.internalEdges === 1 ? "" : "s"} between its own files, none across modules)`;
  if (m.isOrphan) return "Isolated (no imports or importers)";
  if (m.isHub && inbound >= 15) return `Critical shared infrastructure (imported by ${inbound} modules)`;
  if (m.isHub) return `Shared infrastructure (imported by ${inbound} modules)`;
  if (m.isOrchestrator && !isTestPath(moduleKey || "")) return `Orchestrator (coordinates ${m.fanOut} modules)`;
  if (m.isLeaf) return `Leaf module (consumed only, ${inbound} importer${inbound === 1 ? "" : "s"})`;
  if (inbound > 0 && m.fanOut > 0) return `Connector (${inbound} in, ${m.fanOut} out)`;
  return null;
}

export { describeModuleDepRole };

export function buildModuleContext(modules, config, depGraph = null, scanResult = null) {
  const customHints = config.domains 
    ? Object.entries(config.domains).map(([key, domain]) => ({
        match: domain.match || [],
        domain: key,
        description: domain.description || key
      }))
    : [];
  
  const httpSignals = { frameworks: scanResult?.metadata?.frameworks, api: scanResult?.api };
  const projectHttp = projectHasHttpApiEvidence(httpSignals);
  const domainGroups = groupModulesByDomain(modules, customHints, depGraph, httpSignals);
  const moduleMetrics = computeModuleLevelMetrics(depGraph, modules);
  
  return modules.map(module => {
    const domain = domainGroups.find(d => 
      d.modules.some(m => m.key === module.key)
    );
    
    return {
      key: module.key,
      fileCount: module.fileCount,
      type: module.fixture ? "test"
        : (module.goPackage && (module.flat || module.goLibrary || module.goMain) ? (module.goMain ? "cli" : "library") : inferModuleType(module.flat ? "" : module.key, withProjectHttp(moduleEvidence(module.key, depGraph), projectHttp))),
      depRole: describeModuleRole(module, moduleMetrics),
      domain: domain?.name || "Other",
      domainDescription: domain?.description || "Uncategorized"
    };
  });
}
