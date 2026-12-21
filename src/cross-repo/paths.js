import fs from "node:fs/promises";
import path from "node:path";
import { isInsideRoot } from "../utils/safe-path.js";

const INJECTION = /[;|&`$<>()]/;
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * Reject a repository path that is empty, not a string, or contains
 * characters that can break out of a path (null bytes, control chars,
 * shell metacharacters, command substitution).
 */
export function assertSafeRepoPath(raw, label = "path") {
  if (typeof raw !== "string") {
    throw new Error(`${label} must be a string`);
  }
  const value = raw.trim();
  if (!value) {
    throw new Error(`${label} must be a non-empty path`);
  }
  if (value.includes("\0") || CONTROL.test(value)) {
    throw new Error(`${label} contains a null byte or control character`);
  }
  if (INJECTION.test(value) || value.includes("$(") || value.includes("${")) {
    throw new Error(`${label} contains unsupported characters: ${raw}`);
  }
  return value;
}

/**
 * Resolve a local repository directory.
 * `containRoot` is set for MCP: the resolved path, and the real path after
 * following symlinks, must stay inside that root. CLI paths may name a
 * sibling directory; they still have to exist and be a directory.
 */
export async function resolveExistingRepoDir(raw, { baseDir, containRoot, label = "path" } = {}) {
  const value = assertSafeRepoPath(raw, label);
  const base = path.resolve(baseDir || process.cwd());
  const resolved = path.resolve(base, value);

  if (containRoot) {
    const root = path.resolve(containRoot);
    if (!isInsideRoot(root, resolved)) {
      throw new Error(`${label} escapes the workspace: ${raw}`);
    }
  }

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    throw new Error(`${label} is not an existing directory: ${raw}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`${label} is not a directory: ${raw}`);
  }

  if (containRoot) {
    let real;
    let realRoot;
    try {
      real = await fs.realpath(resolved);
      realRoot = await fs.realpath(path.resolve(containRoot));
    } catch {
      throw new Error(`${label} could not be resolved: ${raw}`);
    }
    if (!isInsideRoot(realRoot, real)) {
      throw new Error(`${label} escapes the workspace: ${raw}`);
    }
    return real;
  }

  try {
    return await fs.realpath(resolved);
  } catch {
    return resolved;
  }
}

/**
 * Resolve every repository path, reject duplicates, and require at least two
 * distinct directories. Caps the list so a config cannot scan an unbounded set.
 */
export async function resolveRepoList(rawPaths, options = {}) {
  const max = options.max == null ? 16 : options.max;
  if (!Array.isArray(rawPaths) || rawPaths.length < 2) {
    throw new Error("cross-repo needs at least two repository paths");
  }
  if (rawPaths.length > max) {
    throw new Error(`cross-repo accepts at most ${max} repository paths`);
  }

  const resolved = [];
  const seen = new Set();
  for (let i = 0; i < rawPaths.length; i += 1) {
    const dir = await resolveExistingRepoDir(rawPaths[i], {
      ...options,
      label: options.labelPrefix ? `${options.labelPrefix}[${i}]` : `paths[${i}]`,
    });
    if (seen.has(dir)) {
      throw new Error(`duplicate repository path: ${rawPaths[i]}`);
    }
    seen.add(dir);
    resolved.push({ input: String(rawPaths[i]).trim(), root: dir });
  }
  return resolved;
}

/**
 * True when `candidate` is `root` or a path inside it, after resolve.
 */
export function pathIsInside(root, candidate) {
  return isInsideRoot(root, candidate);
}
