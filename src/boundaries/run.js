import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../core/config.js";
import { detectRepoLanguages } from "../core/languages.js";
import { detectProjectName } from "../utils/project-name.js";
import { formatError } from "../utils/errors.js";
import { validateRepositoryBoundaries } from "./validate.js";
import { renderBoundariesJson, renderBoundariesMarkdown } from "./render.js";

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
    return null;
  }
}

async function configFor(target, configPath) {
  if (configPath) return loadConfig(path.resolve(configPath));
  const found = await findConfig(target);
  if (found) return loadConfig(found);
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

function assertSafeOutPath(raw) {
  const value = String(raw || "");
  if (!value || value.includes("\0") || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error("--out contains a null byte or control character");
  }
  if (/[;|&`$<>()]/.test(value) || value.includes("$(") || value.includes("${")) {
    throw new Error("--out contains unsupported characters");
  }
  if (value.endsWith("/") || value.endsWith("\\")) {
    throw new Error("--out must be a file path");
  }
  return value;
}

/**
 * Run `repolens boundaries`. Returns a process exit code.
 * Markdown is the default. `--json` prints schema repolens.boundaries.v1.
 * `--fail` exits 2 when any violation is present.
 */
export async function runBoundariesCli({
  target = process.cwd(),
  configPath,
  json = false,
  out,
  fail = false,
  stdout = process.stdout.write.bind(process.stdout),
  stderr = console.error,
} = {}) {
  const previousLog = process.env.REPOLENS_LOG_STDERR;
  process.env.REPOLENS_LOG_STDERR = "1";
  try {
    let cfg;
    try {
      cfg = await configFor(target, configPath);
    } catch (error) {
      stderr(error.message || String(error));
      return 2;
    }
    const root = cfg.__repoRoot || target;
    let report;
    try {
      ({ report } = await validateRepositoryBoundaries(root, cfg));
    } catch (error) {
      stderr(error.message || String(error));
      if (error.code === "BOUNDARIES_EMPTY") return 2;
      return 1;
    }

    const body = json ? renderBoundariesJson(report) : renderBoundariesMarkdown(report);
    if (out) {
      let dest;
      try {
        dest = path.resolve(assertSafeOutPath(out));
      } catch (error) {
        stderr(error.message || String(error));
        return 2;
      }
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, body, "utf8");
    } else {
      stdout(body.endsWith("\n") ? body : `${body}\n`);
    }

    if (fail && report.configured && report.violationCount > 0) return 2;
    return 0;
  } catch (error) {
    stderr(error.message || formatError("FILE_NOT_FOUND"));
    return 1;
  } finally {
    if (previousLog === undefined) delete process.env.REPOLENS_LOG_STDERR;
    else process.env.REPOLENS_LOG_STDERR = previousLog;
  }
}
