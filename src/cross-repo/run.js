import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../core/config.js";
import { formatError } from "../utils/errors.js";
import { analyzeCrossRepo } from "./analyze.js";
import { assertSafeRepoPath } from "./paths.js";
import { renderCrossRepoJson, renderCrossRepoMarkdown } from "./render.js";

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

async function pathsFromConfig(configPath) {
  const cfg = await loadConfig(configPath);
  const list = cfg?.cross_repo?.repositories;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("cross_repo.repositories is missing or empty in .repolens.yml");
  }
  return {
    paths: list,
    baseDir: path.dirname(path.resolve(configPath)),
  };
}

function assertSafeOutPath(raw) {
  const value = assertSafeRepoPath(raw, "--out");
  if (value.endsWith("/") || value.endsWith("\\")) {
    throw new Error("--out must be a file path");
  }
  return value;
}

/**
 * Run `repolens cross-repo`. Returns a process exit code.
 * Markdown is the default. `--json` prints schema repolens.cross-repo.v1.
 */
export async function runCrossRepoCli({
  paths = [],
  configPath,
  json = false,
  out,
  cwd = process.cwd(),
  stdout = process.stdout.write.bind(process.stdout),
  stderr = console.error,
} = {}) {
  const previousLog = process.env.REPOLENS_LOG_STDERR;
  process.env.REPOLENS_LOG_STDERR = "1";
  try {
    let rawPaths = Array.isArray(paths) ? paths.filter(Boolean) : [];
    let baseDir = cwd;

    if (rawPaths.length === 0) {
      const resolvedConfig = configPath
        ? path.resolve(cwd, configPath)
        : await findConfig(cwd);
      if (!resolvedConfig) {
        stderr(formatError("CONFIG_NOT_FOUND"));
        stderr("Pass repository paths, or set cross_repo.repositories in .repolens.yml.");
        return 2;
      }
      try {
        const fromConfig = await pathsFromConfig(resolvedConfig);
        rawPaths = fromConfig.paths;
        baseDir = fromConfig.baseDir;
      } catch (error) {
        stderr(error.message || String(error));
        return 2;
      }
    } else if (rawPaths.length < 2) {
      stderr("cross-repo needs at least two repository paths.");
      stderr("Example: repolens cross-repo ../api ../web");
      return 2;
    }

    let report;
    try {
      report = await analyzeCrossRepo(rawPaths, { cwd, baseDir });
    } catch (error) {
      stderr(error.message || String(error));
      if (error.code === "CROSS_REPO_EMPTY") return 2;
      if (/needs at least two|at most|not an existing|not a directory|escapes|null byte|unsupported characters|duplicate|must be/i.test(error.message || "")) {
        return 2;
      }
      return 1;
    }

    const body = json ? renderCrossRepoJson(report) : renderCrossRepoMarkdown(report);
    if (out) {
      let target;
      try {
        target = path.resolve(cwd, assertSafeOutPath(out));
      } catch (error) {
        stderr(error.message || String(error));
        return 2;
      }
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, body, "utf8");
    } else {
      stdout(body.endsWith("\n") ? body : `${body}\n`);
    }
    return 0;
  } catch (error) {
    stderr(error.message || String(error));
    return 1;
  } finally {
    if (previousLog === undefined) delete process.env.REPOLENS_LOG_STDERR;
    else process.env.REPOLENS_LOG_STDERR = previousLog;
  }
}
