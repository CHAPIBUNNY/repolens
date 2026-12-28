import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../core/config.js";
import { detectRepoLanguages } from "../core/languages.js";
import { detectProjectName } from "../utils/project-name.js";
import { scanRepo } from "../core/scan.js";
import { getGitDiff, isSafeGitRef } from "../core/diff.js";
import { analyzeDependencyGraph } from "../analyzers/dependency-graph.js";
import {
  renderSystemOverview,
  renderModuleCatalog,
  renderApiSurface,
  renderRouteMap,
} from "../renderers/render.js";
import { renderDependencyGraph } from "../renderers/renderAnalysis.js";
import { renderArchitectureDiff } from "../renderers/renderDiff.js";
import { generateDocumentSet } from "../docs/generate-doc-set.js";
import { writeDocumentSet } from "../docs/write-doc-set.js";
import { resolveDocsOutputDir, resolveInsideWorkspace, resolveWorkspaceRoot } from "./workspace.js";
import { loadRepositoryFacts } from "../ask/facts.js";
import { answerQuestion, toAskContract } from "../ask/answer.js";
import { askMode } from "../ask/run.js";
import { analyzeCrossRepo } from "../cross-repo/analyze.js";
import { renderCrossRepoJson, renderCrossRepoMarkdown } from "../cross-repo/render.js";
import { validateRepositoryBoundaries } from "../boundaries/validate.js";
import { renderBoundariesJson, renderBoundariesMarkdown } from "../boundaries/render.js";

const MAX_TEXT = 80_000;

export function asToolText(text) {
  const body = String(text ?? "");
  if (body.length <= MAX_TEXT) return body;
  return `${body.slice(0, MAX_TEXT)}\n\n[truncated ${body.length - MAX_TEXT} characters]`;
}

export function ok(text) {
  return { content: [{ type: "text", text: asToolText(text) }] };
}

export function fail(error) {
  const message = error instanceof Error ? error.message : String(error);
  return { isError: true, content: [{ type: "text", text: message }] };
}

function projectRootFromArgs(args) {
  const workspace = resolveWorkspaceRoot();
  return resolveInsideWorkspace(workspace, args?.root, "root");
}

async function defaultConfig(root) {
  // Same detection as `repolens demo` and `repolens ask`. A fixed root list
  // lumped click's `tests/` into one module while demo split it.
  const detected = await detectRepoLanguages(root);
  return {
    configVersion: 1,
    project: { name: detectProjectName(root, "repository") },
    publishers: ["markdown"],
    scan: {
      include: detected.include,
      ignore: [
        "**/node_modules/**",
        "**/dist/**",
        "**/build/**",
        "**/.git/**",
        "**/vendor/**",
        "**/target/**",
        "**/__pycache__/**",
        "**/.venv/**",
      ],
    },
    module_roots: detected.moduleRoots,
    outputs: {
      pages: [
        { key: "system_overview", title: "System Overview" },
        { key: "module_catalog", title: "Module Catalog" },
        { key: "api_surface", title: "API Surface" },
        { key: "route_map", title: "Route Map" },
      ],
    },
    documentation: { output_dir: ".repolens", include_artifacts: false },
    ai: { enabled: false, mode: "off" },
    branding: true,
    __repoRoot: root,
    __configPath: path.join(root, ".repolens.yml"),
  };
}

async function prepareConfig(root, { deterministic = true, outputDir } = {}) {
  const configPath = path.join(root, ".repolens.yml");
  let cfg;
  try {
    await fs.access(configPath);
    cfg = await loadConfig(configPath);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      cfg = await defaultConfig(root);
    } else {
      throw error;
    }
  }

  cfg.__repoRoot = root;
  if (deterministic) {
    cfg.ai = { ...(cfg.ai || {}), enabled: false, mode: "off" };
  }
  if (outputDir != null && outputDir !== "") {
    cfg.documentation = {
      ...(cfg.documentation || {}),
      output_dir: resolveDocsOutputDir(root, outputDir),
    };
  }
  return cfg;
}

/**
 * Drop REPOLENS_AI_ENABLED for one call so deterministic mode cannot
 * reach an AI provider. The previous value is restored afterwards.
 */
export async function runDeterministic(fn) {
  const previous = process.env.REPOLENS_AI_ENABLED;
  delete process.env.REPOLENS_AI_ENABLED;
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env.REPOLENS_AI_ENABLED;
    else process.env.REPOLENS_AI_ENABLED = previous;
  }
}

async function scanned(args) {
  const root = projectRootFromArgs(args);
  const cfg = await prepareConfig(root, { deterministic: true });
  const scan = await runDeterministic(() => scanRepo(cfg));
  return { root, cfg, scan };
}

export async function getSystemOverview(args = {}) {
  const { cfg, scan } = await scanned(args);
  return renderSystemOverview(cfg, scan);
}

export async function listModules(args = {}) {
  const { cfg, scan } = await scanned(args);
  return renderModuleCatalog(cfg, scan);
}

export async function getApiSurface(args = {}) {
  const { cfg, scan } = await scanned(args);
  return `${renderApiSurface(cfg, scan)}\n\n${renderRouteMap(cfg, scan)}`;
}

export async function getDependencyGraph(args = {}) {
  const { root, scan } = await scanned(args);
  const graph = await runDeterministic(() => analyzeDependencyGraph(scan._files || [], root));
  return renderDependencyGraph(graph);
}

export async function getArchitectureDiff(args = {}) {
  const root = projectRootFromArgs(args);
  const baseRef = args.baseRef == null || args.baseRef === "" ? "HEAD" : args.baseRef;
  const headRef = args.headRef == null || args.headRef === "" ? undefined : args.headRef;
  if (!isSafeGitRef(baseRef)) {
    throw new Error("baseRef contains unsupported characters");
  }
  if (headRef !== undefined && !isSafeGitRef(headRef)) {
    throw new Error("headRef contains unsupported characters");
  }
  const raw = getGitDiff(baseRef, root, headRef);
  return renderArchitectureDiff(raw);
}

export async function askAboutGraph(args = {}) {
  const question = String(args?.question || "").trim();
  if (!question) throw new Error("question is required");
  const deterministic = args.deterministic !== false;
  const root = projectRootFromArgs(args);

  const run = async () => {
    const cfg = await prepareConfig(root, { deterministic });
    const { scan, facts } = await loadRepositoryFacts(root, cfg);
    if ((scan?.filesCount || 0) === 0) {
      throw new Error("0 files scanned. ask cannot answer from an empty graph.");
    }
    const mode = deterministic
      ? "deterministic"
      : askMode({ ai: true, config: cfg, env: process.env });
    const result = await answerQuestion(question, facts, { mode, config: cfg });
    return JSON.stringify(toAskContract(result));
  };

  if (deterministic) return runDeterministic(run);
  return run();
}

export async function analyzeCrossRepoTool(args = {}) {
  const workspace = resolveWorkspaceRoot();
  const format = args.format == null || args.format === "" ? "json" : String(args.format);
  if (format !== "json" && format !== "markdown") {
    throw new Error("format must be json or markdown");
  }

  let rawPaths = Array.isArray(args.paths) ? args.paths : [];
  let baseDir = workspace;
  if (rawPaths.length === 0) {
    const configPath = path.join(workspace, ".repolens.yml");
    try {
      const cfg = await loadConfig(configPath);
      rawPaths = cfg?.cross_repo?.repositories || [];
      baseDir = workspace;
    } catch (error) {
      if (error && error.code === "ENOENT") {
        throw new Error("paths is required when the workspace has no cross_repo.repositories list");
      }
      throw error;
    }
  }

  const resolved = [];
  for (const entry of rawPaths) {
    resolved.push(resolveInsideWorkspace(workspace, entry, "paths"));
  }

  const report = await runDeterministic(() => analyzeCrossRepo(resolved, {
    cwd: workspace,
    baseDir,
    containRoot: workspace,
  }));
  const text = format === "markdown" ? renderCrossRepoMarkdown(report) : renderCrossRepoJson(report);
  if (format === "json" && text.length > MAX_TEXT) {
    throw new Error(`cross-repo JSON is ${text.length} characters, over the ${MAX_TEXT} character MCP limit`);
  }
  return text;
}

export async function validateBoundariesTool(args = {}) {
  const root = projectRootFromArgs(args);
  const format = args.format == null || args.format === "" ? "json" : String(args.format);
  if (format !== "json" && format !== "markdown") {
    throw new Error("format must be json or markdown");
  }
  const cfg = await prepareConfig(root, { deterministic: true });
  const { report } = await runDeterministic(() => validateRepositoryBoundaries(root, cfg));
  const text = format === "markdown" ? renderBoundariesMarkdown(report) : renderBoundariesJson(report);
  if (format === "json" && text.length > MAX_TEXT) {
    throw new Error(`boundaries JSON is ${text.length} characters, over the ${MAX_TEXT} character MCP limit`);
  }
  return text;
}

export async function generateDocs(args = {}) {
  const root = projectRootFromArgs(args);
  const deterministic = args.deterministic !== false;
  const outputDir = args.outputDir;

  const run = async () => {
    const cfg = await prepareConfig(root, { deterministic, outputDir });
    const scan = await scanRepo(cfg);
    const raw = getGitDiff("HEAD", root);
    const docSet = await generateDocumentSet(scan, cfg, raw);
    const written = await writeDocumentSet(docSet, root);
    const rel = path.relative(root, written.outputDir) || ".";
    const lines = [
      `Wrote ${written.documentCount} documents to ${rel}`,
      ...written.files.map((file) => `- ${file}`),
    ];
    return lines.join("\n");
  };

  if (deterministic) return runDeterministic(run);
  return run();
}

const HANDLERS = {
  get_system_overview: getSystemOverview,
  list_modules: listModules,
  get_api_surface: getApiSurface,
  get_dependency_graph: getDependencyGraph,
  get_architecture_diff: getArchitectureDiff,
  ask: askAboutGraph,
  analyze_cross_repo: analyzeCrossRepoTool,
  validate_boundaries: validateBoundariesTool,
  generate_docs: generateDocs,
};

export const TOOL_NAMES = Object.keys(HANDLERS);

export async function callTool(name, args) {
  const handler = HANDLERS[name];
  if (!handler) return fail(new Error(`Unknown tool: ${name}`));
  try {
    const text = await handler(args || {});
    return ok(text);
  } catch (error) {
    return fail(error);
  }
}
