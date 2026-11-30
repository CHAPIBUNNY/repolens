import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../core/config.js";
import { detectRepoLanguages } from "../core/languages.js";
import { detectProjectName } from "../utils/project-name.js";
import { formatError } from "../utils/errors.js";
import {
  initTelemetry,
  setContext,
  trackUsage,
  closeTelemetry,
  captureError,
} from "../utils/telemetry.js";
import { loadRepositoryFacts } from "./facts.js";
import { answerQuestion, askTelemetryPayload, formatAskText, toAskContract } from "./answer.js";

async function findConfig(startDir) {
  let currentDir = path.resolve(startDir);
  const root = path.parse(currentDir).root;
  while (currentDir !== root) {
    const configPath = path.join(currentDir, ".repolens.yml");
    try {
      await fs.access(configPath);
      return configPath;
    } catch {
      currentDir = path.dirname(currentDir);
    }
  }
  const rootConfigPath = path.join(root, ".repolens.yml");
  try {
    await fs.access(rootConfigPath);
    return rootConfigPath;
  } catch {
    throw new Error(formatError("CONFIG_NOT_FOUND"));
  }
}

async function configFor(target, configPath) {
  if (configPath) return loadConfig(configPath);
  try {
    return await loadConfig(await findConfig(target));
  } catch {
    const detected = await detectRepoLanguages(target);
    return {
      configVersion: 1,
      project: { name: detectProjectName(target) },
      publishers: ["markdown"],
      scan: {
        include: detected.include,
        ignore: ["**/node_modules/**", "**/dist/**", "**/build/**", "**/.git/**", "**/vendor/**", "**/target/**", "**/__pycache__/**", "**/.venv/**"],
      },
      module_roots: detected.moduleRoots,
      outputs: {
        pages: [
          { key: "system_overview", title: "System Overview" },
          { key: "module_catalog", title: "Module Catalog" },
        ],
      },
      ai: { enabled: false, mode: "off" },
      __repoRoot: target,
      __configPath: path.join(target, ".repolens.yml"),
    };
  }
}

export function askMode({ ai = false, deterministic = false, config = null, env = process.env } = {}) {
  if (deterministic || !ai) return "deterministic";
  const enabled = env.REPOLENS_AI_ENABLED === "true" || config?.ai?.enabled === true;
  if (!enabled) return "deterministic";
  const provider = env.REPOLENS_AI_PROVIDER || env.REPOLENS_AI_PRESET || config?.ai?.provider || "openai_compatible";
  const hasKey = Boolean(env.REPOLENS_AI_API_KEY) || (provider === "github" && Boolean(env.GITHUB_TOKEN));
  return hasKey ? "ai" : "deterministic";
}

/**
 * Answer one question from the dependency graph.
 * Returns a process exit code. JSON is the VS Code contract.
 */
export async function runAskCli({
  target = process.cwd(),
  configPath,
  question,
  json = false,
  ai = false,
  deterministic = false,
  env = process.env,
  stdout = console.log,
  stderr = console.error,
  generateText,
} = {}) {
  const previousLog = process.env.REPOLENS_LOG_STDERR;
  process.env.REPOLENS_LOG_STDERR = "1";
  const asked = String(question || "").trim();
  try {
    if (!asked) {
      stderr("ask requires a question. Example: repolens ask \"what depends on src/lib.js\"");
      return 2;
    }
    let cfg;
    try {
      cfg = await configFor(target, configPath);
    } catch (error) {
      stderr(error.message || String(error));
      return 2;
    }
    cfg.__repoRoot = target;
    const loaded = await loadRepositoryFacts(target, cfg);
    if ((loaded.scan?.filesCount || 0) === 0) {
      stderr("WARNING: 0 files scanned.");
      stderr("ask did not answer from an empty graph.");
      return 2;
    }
    const mode = askMode({ ai, deterministic, config: cfg, env });
    if (ai && mode !== "ai") {
      stderr("AI was requested but it is not enabled with a provider key. Answered from the graph without a model.");
    }
    const result = await answerQuestion(asked, loaded.facts, {
      mode,
      generateText,
      config: cfg,
    });
    if (result.fellBack) {
      stderr("The model did not return a grounded answer. Answered from the graph without a model.");
    }
    const contract = toAskContract(result);
    if (json) stdout(JSON.stringify(contract));
    else stdout(formatAskText(contract));

    await initTelemetry();
    const metrics = askTelemetryPayload(contract);
    setContext("cli", {
      command: "ask",
      mode: metrics.mode,
      json: Boolean(json),
      nodeVersion: process.version,
      platform: process.platform,
    });
    trackUsage("ask", "success", {
      aiEnabled: metrics.aiEnabled,
      citationCount: metrics.citationCount,
      fileCount: loaded.scan.filesCount || 0,
      moduleCount: loaded.scan.modules?.length || 0,
    });
    await closeTelemetry();
    return 0;
  } catch (error) {
    captureError(error, { command: "ask" });
    stderr(error.message || String(error));
    try { await closeTelemetry(); } catch { /* telemetry must not hide the failure */ }
    return 1;
  } finally {
    if (previousLog === undefined) delete process.env.REPOLENS_LOG_STDERR;
    else process.env.REPOLENS_LOG_STDERR = previousLog;
  }
}
