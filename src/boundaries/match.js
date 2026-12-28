/**
 * Path matching for declared security boundaries.
 * Patterns are repository-relative globs: `*` stays in one segment, `**` crosses
 * directories. A pattern with no glob matches that path and everything under it.
 */

import { trimTrailingSlashes } from "../utils/path-roles.js";

export function normalizeRepoPath(value) {
  let text = String(value || "").replace(/\\/g, "/");
  if (text.startsWith("./")) text = text.slice(2);
  return trimTrailingSlashes(text);
}

function escapeRegex(text) {
  return text.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
}

export function globToRegExp(pattern) {
  const source = normalizeRepoPath(pattern);
  let out = "^";
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "*" && source[i + 1] === "*") {
      const after = source[i + 2];
      if (after === "/") {
        out += "(?:.*/)?";
        i += 2;
      } else {
        out += ".*";
        i += 1;
      }
      continue;
    }
    if (ch === "*") {
      out += "[^/]*";
      continue;
    }
    if (ch === "?") {
      out += "[^/]";
      continue;
    }
    out += escapeRegex(ch);
  }
  out += "$";
  return new RegExp(out);
}

export function pathMatches(file, pattern) {
  const path = normalizeRepoPath(file);
  const pat = normalizeRepoPath(pattern);
  if (!path || !pat) return false;
  if (!/[*?]/.test(pat)) {
    return path === pat || path.startsWith(`${pat}/`);
  }
  if (pat.endsWith("/**")) {
    const prefix = pat.slice(0, -3);
    if (path === prefix || path.startsWith(`${prefix}/`)) return true;
  }
  return globToRegExp(pat).test(path);
}

export function pathMatchesAny(file, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return false;
  return patterns.some((pattern) => pathMatches(file, pattern));
}

/**
 * Longest matching pattern wins when a file sits in more than one layer.
 * Declaration order breaks a remaining tie.
 */
export function layerForPath(file, layers) {
  let best = null;
  let bestLen = -1;
  for (const layer of layers || []) {
    for (const pattern of layer.paths || []) {
      if (!pathMatches(file, pattern)) continue;
      const len = normalizeRepoPath(pattern).length;
      if (len > bestLen) {
        best = layer;
        bestLen = len;
      }
    }
  }
  return best;
}
