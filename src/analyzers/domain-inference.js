import { describeFixtureScripts } from "../utils/fixture-dirs.js";
import { isTestPath } from "../utils/path-roles.js";
// Domain inference - map folder/file names to business domains
import { splitJvmSourcePath } from "../core/jvm-modules.js";

const DEFAULT_DOMAIN_HINTS = [
  { 
    match: ["auth", "login", "signup", "session", "user", "account", "oauth", "sso"], 
    domain: "Authentication & Identity",
    description: "User authentication, authorization, and identity management"
  },
  { 
    match: ["dashboard", "analytics", "chart", "report", "metric", "stat", "insight"], 
    domain: "Analytics & Reporting",
    description: "Data visualization, reporting, and analytics dashboards"
  },
  { 
    match: ["article", "newsletter", "news", "research", "content", "blog", "post", "cms"], 
    domain: "Content Management",
    description: "Content publishing, management, and delivery"
  },
  { 
    match: ["search", "query", "index", "catalog", "browse"], 
    domain: "Search & Discovery",
    description: "Search functionality, filtering, and content discovery"
  },
  { 
    match: ["alert", "notification", "email", "sms", "webhook", "push", "message"], 
    domain: "Notifications",
    description: "User notifications and messaging system"
  },
  { 
    match: ["payment", "subscription", "billing", "stripe", "checkout", "invoice"], 
    domain: "Payments & Billing",
    description: "Payment processing and subscription management"
  },
  { 
    match: ["api", "endpoint", "handler", "controller", "middleware"], 
    domain: "API Layer",
    description: "Backend API endpoints and request handling"
  },
  { 
    match: ["component", "ui", "button", "form", "modal", "dialog", "layout", "widget"], 
    domain: "UI Components",
    description: "Reusable user interface components"
  },
  { 
    match: ["hook", "hooks", "use"], 
    domain: "React Hooks",
    description: "Custom React hooks for state and behavior"
  },
  { 
    match: ["store", "state", "redux", "zustand", "context", "atom"], 
    domain: "State Management",
    description: "Application state management"
  },
  { 
    match: ["lib", "util", "helper", "common", "shared", "tool"], 
    domain: "Shared Utilities",
    description: "Common utilities and helper functions"
  },
  { 
    match: ["data", "database", "db", "prisma", "sql", "model", "schema", "migration", "seed"], 
    domain: "Data Layer",
    description: "Database access, models, and data persistence"
  },
  {
    match: ["config", "setting", "env"],
    domain: "Configuration",
    description: "Application configuration and environment settings"
  },
  {
    match: ["test", "spec", "fixture", "mock", "stub", "e2e", "cypress", "playwright"],
    domain: "Testing",
    description: "Test suites, fixtures, and testing utilities"
  },
  {
    match: ["job", "queue", "worker", "cron", "task", "scheduler", "background"],
    domain: "Background Jobs",
    description: "Background processing, job queues, and scheduled tasks"
  },
  {
    match: ["core", "kernel", "foundation", "engine"],
    domain: "Core Engine",
    description: "Core business logic and foundational modules"
  },
  {
    match: ["render", "template", "format", "output"],
    domain: "Rendering & Output",
    description: "Content rendering, formatting, and output generation"
  },
  {
    match: ["publish", "deploy", "release", "distribute"],
    domain: "Publishing & Delivery",
    description: "Content and artifact publishing, deployment, and distribution"
  },
  {
    match: ["analyz", "inspect", "detect", "lint", "scan"],
    domain: "Analysis & Detection",
    description: "Code analysis, pattern detection, and static inspection"
  },
  {
    match: ["plugin", "extension", "addon", "module"],
    domain: "Plugin System",
    description: "Extensibility framework, plugins, and add-ons"
  },
  {
    match: ["deliver", "dispatch", "send", "transport"],
    domain: "Delivery",
    description: "Content delivery and distribution channels"
  },
  {
    match: ["doc", "generate", "markdown", "readme"],
    domain: "Documentation",
    description: "Documentation generation and management"
  },
  {
    match: ["integrat", "connect", "adapter", "bridge", "gateway"],
    domain: "Integrations",
    description: "Third-party service integrations and adapters"
  },
  {
    match: ["cli", "command", "bin", "terminal", "shell", "prompt"],
    domain: "CLI & Commands",
    description: "Command-line interface and terminal commands"
  },
  {
    match: ["ai", "ml", "llm", "gpt", "openai", "anthropic", "gemini"],
    domain: "AI & Machine Learning",
    description: "AI/ML integration, LLM providers, and intelligent features"
  },
  {
    match: ["service", "provider", "client", "sdk"],
    domain: "Services",
    description: "Service layer, providers, and external client SDKs"
  }
];

const REACT_HOOK_KEYWORDS = new Set(["hook", "hooks", "use"]);

// Web frameworks. A JavaScript library is not one of these just because it is JavaScript.
const WEB_FRAMEWORK = /next|express|hono|fastify|koa|nest|gin|echo|fiber|asp\.net|spring|actix|django|fastapi|flask|hapi/i;

const HTTP_IMPORT = /^(express|fastify|koa|hono|@hapi\/hapi|fastapi|flask|django)$/;

export function importLooksLikeHttp(name) {
  const text = String(name || "");
  if (HTTP_IMPORT.test(text)) return true;
  if (text.startsWith("@nestjs/")) return true;
  if (text === "next" || text.startsWith("next/")) return true;
  return false;
}

export function frameworksLookLikeWeb(frameworks) {
  return (frameworks || []).some((name) => WEB_FRAMEWORK.test(String(name)));
}

/**
 * Project-level HTTP evidence: a detected web framework, or at least one
 * detected HTTP route. A folder named `api` is not evidence by itself.
 */
export function projectHasHttpApiEvidence(source = {}) {
  const frameworks = source.techStack?.frameworks || source.frameworks || source.metadata?.frameworks || [];
  const routes = source.routes?.apis || source.api || source.apiRoutes || [];
  if (frameworksLookLikeWeb(frameworks)) return true;
  return Array.isArray(routes) && routes.length > 0;
}

export function pathTokens(modulePath) {
  return String(modulePath).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** Match a path token, not a substring (`ai` does not match `_main` or `email`). */
export function pathHasKeyword(modulePath, keyword) {
  const needle = String(keyword).toLowerCase();
  if (!needle) return false;
  return pathTokens(modulePath).some((token) => {
    if (token === needle || token === `${needle}s`) return true;
    if (needle.length >= 5 && token.startsWith(needle)) return true;
    return false;
  });
}

export function moduleEvidence(moduleKey, depGraph) {
  const key = String(moduleKey).replace(/\\/g, "/");
  const nodes = (depGraph?.nodes || []).filter((node) => {
    const file = String(node.file || node.key || "").replace(/\\/g, "/");
    return file === key || file.startsWith(`${key}/`) || node.key === key;
  });
  const imports = new Set(nodes.flatMap((node) => node.externalImports || []));
  const react = [...imports].some((name) => name === "react" || name === "react-dom" || name.startsWith("react/"));
  const ai = [...imports].some((name) => /(^|\/)(openai|anthropic|langchain|ollama)(\/|$)/i.test(name) || name.startsWith("@anthropic-ai/") || name.startsWith("@ai-sdk/"));
  const http = [...imports].some((name) => importLooksLikeHttp(name));
  const files = nodes.map((node) => String(node.file || node.key || ""));
  return { react, ai, http, routesParsed: routesParsedForFiles(files) };
}

const ROUTE_PARSED_EXT = /\.(?:[cm]?[jt]sx?)$/i;
// Languages whose HTTP routes are not parsed. A JS helper beside those files
// must not make the module look like a JavaScript API with no routes.
const ROUTE_UNPARSED_EXT = /\.(?:cs|java|kt|kts|scala|go|py|pyw|rs|rb|php|swift|c|h|cc|cpp|hpp)$/i;

/** True only when the module has JavaScript/TypeScript source and no unparsed language. */
export function routesParsedForFiles(files) {
  const list = (files || []).map((file) => String(file || ""));
  if (!list.some((file) => ROUTE_PARSED_EXT.test(file))) return false;
  return !list.some((file) => ROUTE_UNPARSED_EXT.test(file) && !/\.gradle\.kts$/i.test(file));
}

function domainEvidenceText(hint, modulePath, keyword, evidence) {
  const isDefault = DEFAULT_DOMAIN_HINTS.includes(hint);
  if (!isDefault && hint.description) return hint.description;
  const bits = [`path \`${modulePath}\` matches \`${keyword}\``];
  if (REACT_HOOK_KEYWORDS.has(keyword) && evidence.react) bits.push("imports react");
  if (hint.domain === "AI & Machine Learning" && evidence.ai) bits.push("imports an AI SDK");
  return bits.join("; ");
}

// Entry and barrel file names say nothing about what a module does. `lib/index.ts`
// is not "Search & Discovery" because it is called index.
const ENTRY_FILE_STEMS = new Set(["index", "main", "mod", "__init__", "__main__"]);

/** Drop a trailing entry/barrel file name (`lib/index.ts` → `lib`). Directories named `index` stay. */
export function stripEntryFileName(modulePath) {
  const parts = String(modulePath).replace(/\\/g, "/").split("/");
  const last = parts[parts.length - 1] || "";
  const dot = last.lastIndexOf(".");
  if (dot > 0 && ENTRY_FILE_STEMS.has(last.slice(0, dot).toLowerCase())) {
    parts.pop();
    return parts.join("/");
  }
  return parts.join("/");
}

// Folder names that only say "code lives here". `lib/ogg` is about ogg, not about being a lib.
export const GENERIC_CONTAINER_SEGMENTS = new Set(["src", "lib", "libs", "source", "sources", "packages", "pkg", "internal"]);

/**
 * Drop generic container folders (`src`, `lib`, ...) from a path so they do not pick a
 * domain on their own. Returns "" when nothing else is left (`lib`, `src/lib`).
 */
export function stripContainerSegments(modulePath) {
  const normalized = String(modulePath).replace(/\\/g, "/");
  // A JVM package module (`api/src/main/java/io/acme/api/repository`) is typed by its
  // package (`repository`), not by the Maven module or reverse-domain prefix, which
  // would make every package of an `api` service an "API" module. A whole source set
  // (`api/src/test/java`) is typed by the set name (`test`).
  const jvm = splitJvmSourcePath(normalized);
  if (jvm) {
    const packageSegments = jvm.rel.split("/").filter(Boolean);
    if (packageSegments.length > 0) return packageSegments[packageSegments.length - 1];
    return jvm.set === "main" ? "" : jvm.set;
  }
  return normalized
    .split("/")
    .filter((segment) => segment && !GENERIC_CONTAINER_SEGMENTS.has(segment.toLowerCase()))
    .join("/");
}

/** True when the path has a generic container folder (`lib/ogg`, `src`). */
export function hasContainerSegment(modulePath) {
  return String(modulePath).replace(/\\/g, "/").split("/").some((segment) => GENERIC_CONTAINER_SEGMENTS.has(segment.toLowerCase()));
}

/** A user hint that matches this path, or null. Built-in domain guesses are not included. */
export function matchingCustomHint(modulePath, customHints = [], evidence = {}) {
  for (const hint of customHints) {
    for (const keyword of hint.match || []) {
      if (REACT_HOOK_KEYWORDS.has(keyword) && !evidence.react) continue;
      if (pathHasKeyword(modulePath, keyword)) {
        return {
          domain: hint.domain,
          description: domainEvidenceText(hint, modulePath, keyword, evidence),
          confidence: "pattern_match",
          matchedKeyword: keyword,
        };
      }
    }
  }
  return null;
}

export function inferDomain(modulePath, customHints = [], evidence = {}) {
  const customSet = new Set(customHints);
  const hints = [...customHints, ...DEFAULT_DOMAIN_HINTS];
  const entryStripped = stripEntryFileName(modulePath);
  const defaultPath = stripContainerSegments(entryStripped);

  for (const hint of hints) {
    // User-defined hints see the full path. Built-in guesses ignore entry file names.
    const searchPath = customSet.has(hint) ? modulePath : defaultPath;
    for (const keyword of hint.match) {
      if (REACT_HOOK_KEYWORDS.has(keyword) && !evidence.react) continue;
      if (pathHasKeyword(searchPath, keyword)) {
        // `src/api` in a library is the public JS API. HTTP route wording needs
        // a web framework, a detected HTTP route, or an HTTP import in the module.
        if (hint.domain === "API Layer" && keyword === "api" && !evidence.http) {
          const unparsed = evidence.routesParsed === false;
          return {
            domain: "Public API",
            description: unparsed
              ? `path \`${modulePath}\` matches \`api\`. HTTP routes are parsed for JavaScript and TypeScript, so this is not a claim that the module has no HTTP routes`
              : `path \`${modulePath}\` is the public library API (no HTTP routes detected)`,
            confidence: "pattern_match",
            matchedKeyword: keyword,
          };
        }
        return {
          domain: hint.domain,
          description: domainEvidenceText(hint, modulePath, keyword, evidence),
          confidence: "pattern_match",
          matchedKeyword: keyword
        };
      }
    }
  }
  
  // A source folder with no keyword of its own is core code, not "uncategorized".
  if (hasContainerSegment(entryStripped)) {
    return {
      domain: "Core Source",
      description: "The project's own source code, grouped by folder",
      confidence: "none",
      matchedKeyword: null
    };
  }

  return {
    domain: "Other",
    description: "Uncategorized module",
    confidence: "none",
    matchedKeyword: null
  };
}

// A test module (`__tests__/report`) is Testing even when a later folder name matches a
// business keyword ("report" → Analytics & Reporting). User-defined hints still win.
function testModuleInference(key, customHints = []) {
  if (!isTestPath(key)) return null;
  const inferred = inferDomain(key, customHints);
  if (inferred.domain === "Testing") return inferred;
  if (customHints.some((hint) => hint.domain === inferred.domain)) return null;
  return {
    domain: "Testing",
    description: `path \`${key}\` is a test directory`,
    confidence: "test_path",
    matchedKeyword: null,
  };
}

export function groupModulesByDomain(modules, customHints = [], depGraph = null, signals = {}) {
  const domainGroups = {};
  const projectHttp = projectHasHttpApiEvidence(signals);
  
  for (const module of modules) {
    // A fixture project built by an npm `*-fixture` script is test input: `reports/dotnet`
    // in dorny/test-reporter is not an "Analytics & Reporting" domain.
    // Files at the repository root are keyed by the project name (`test-reporter`); the
    // name is not a domain keyword.
    const evidence = moduleEvidence(module.key, depGraph);
    evidence.http = Boolean(evidence.http || projectHttp);
    // Configured domains win. The Go package label is only the fallback.
    const custom = matchingCustomHint(module.flat ? "" : module.key, customHints, evidence);
    const goFallback = module.goPackage && (module.flat || module.goLibrary || module.goMain)
      ? (module.goMain
        ? { domain: "CLI & Commands", description: "Go command (package main)", confidence: "go_package", matchedKeyword: null }
        : { domain: "Core Source", description: module.flat
          ? "The Go module's root package, which other code imports"
          : "A Go library package other code imports", confidence: "go_package", matchedKeyword: null })
      : null;
    const inference = custom || goFallback || (module.flat
      ? { ...inferDomain("", customHints), description: "Files at the repository root" }
      : module.fixture
      ? { domain: "Testing", description: `test fixture project built by ${describeFixtureScripts(module.fixture)}`, confidence: "fixture_script", matchedKeyword: null }
      : testModuleInference(module.key, customHints) || inferDomain(module.key, customHints, evidence));
    const domainName = inference.domain;
    
    if (!domainGroups[domainName]) {
      domainGroups[domainName] = {
        name: domainName,
        description: inference.description,
        modules: [],
        totalFiles: 0
      };
    }
    
    domainGroups[domainName].modules.push({
      ...module,
      inference
    });
    domainGroups[domainName].totalFiles += module.fileCount;
  }
  
  // Sort domains by total files (most important first)
  const sortedDomains = Object.values(domainGroups)
    .sort((a, b) => b.totalFiles - a.totalFiles);
  
  return sortedDomains;
}

export function inferRouteDomain(routePath, customHints = []) {
  return inferDomain(routePath, customHints);
}

export function inferApiDomain(apiPath, customHints = []) {
  return inferDomain(apiPath, customHints);
}
