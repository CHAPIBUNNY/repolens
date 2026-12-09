// Go packages are directories. A module is that directory, not the first folder
// under a module root: `internal/adapter/sqlite` and `internal/adapter/lsp` are
// different packages, and lumping them hid the LSP adapter.

import path from "node:path";

function norm(file) {
  return String(file || "").replace(/\\/g, "/");
}

/**
 * A `package main` file that is the program, not a maintainer tool.
 * `cmd/` and `internal/cmd/` are commands. Any other `internal/` main
 * (zap's `internal/readme/readme.go`, which generates the README) is not.
 */
export function isGoProgramEntry(file) {
  const parts = norm(file).split("/");
  const internalAt = parts.indexOf("internal");
  if (internalAt === -1) return true;
  return parts[internalAt + 1] === "cmd";
}

/** Directory of a non-test `.go` file, `""` at the repo root, or null. */
export function goModuleDir(file) {
  const normalized = norm(file);
  if (!normalized.endsWith(".go") || normalized.endsWith("_test.go")) return null;
  const dir = path.posix.dirname(normalized);
  return dir === "." ? "" : dir;
}

function isIdentStart(ch) {
  return ch === "_" || (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z");
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function isSpace(ch) {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f" || ch === "\v";
}

/**
 * First `package` clause. Line comments, block comments, and string or raw-string
 * literals are skipped, so an indented `package main` example inside a doc comment
 * (gin's doc.go) is not the clause. `""` when the file has none.
 * Both scan call sites (`scan.js`) pass the whole file; this is the only reader.
 */
export function goPackageName(source) {
  const text = String(source || "").replace(/^\uFEFF/, "");
  const n = text.length;
  let i = 0;

  function skipSpaceAndComments(from) {
    let k = from;
    while (k < n) {
      const ch = text[k];
      if (isSpace(ch)) {
        k += 1;
        continue;
      }
      if (ch === "/" && text[k + 1] === "/") {
        k += 2;
        while (k < n && text[k] !== "\n") k += 1;
        continue;
      }
      if (ch === "/" && text[k + 1] === "*") {
        const end = text.indexOf("*/", k + 2);
        if (end === -1) return -1;
        k = end + 2;
        continue;
      }
      break;
    }
    return k;
  }

  function skipString(from) {
    const quote = text[from];
    if (quote === "`") {
      const end = text.indexOf("`", from + 1);
      if (end === -1) return -1;
      return end + 1;
    }
    if (quote !== '"' && quote !== "'") return from;
    let k = from + 1;
    while (k < n) {
      if (text[k] === "\\") {
        k += 2;
        continue;
      }
      if (text[k] === "\n") return k;
      if (text[k] === quote) return k + 1;
      k += 1;
    }
    return -1;
  }

  while (i < n) {
    i = skipSpaceAndComments(i);
    if (i < 0 || i >= n) return "";
    const ch = text[i];
    if (ch === "`" || ch === '"' || ch === "'") {
      const next = skipString(i);
      if (next < 0 || next === i) return "";
      i = next;
      continue;
    }
    if (!isIdentStart(ch)) return "";
    let j = i + 1;
    while (j < n && isIdentPart(text[j])) j += 1;
    if (text.slice(i, j) !== "package") return "";
    const nameAt = skipSpaceAndComments(j);
    if (nameAt < 0 || nameAt >= n || !isIdentStart(text[nameAt])) return "";
    let end = nameAt + 1;
    while (end < n && isIdentPart(text[end])) end += 1;
    return text.slice(nameAt, end);
  }
  return "";
}

/**
 * Evidence that this product file is part of a language server: an `lsp` package
 * directory, an `lsp` command under cmd/cli/commands, or a glsp / LSP 3.16 import.
 * @returns {string[]} short paths to cite
 */
export function lspEvidenceIn(file, source) {
  const normalized = norm(file);
  const parts = normalized.split("/");
  const dirs = parts.slice(0, -1);
  const base = parts[parts.length - 1] || "";
  const evidence = [];
  if (dirs.includes("lsp")) evidence.push(dirs.join("/") || ".");
  const commandDir = dirs.some((segment) => segment === "cmd" || segment === "cli" || segment === "commands");
  if (commandDir && (base === "lsp.go" || dirs.includes("lsp"))) evidence.push(normalized);
  const text = String(source || "");
  if (/protocol_3_16/.test(text) || /\/glsp(?:\/|"|')/.test(text) || /github\.com\/tliron\/glsp/.test(text)) {
    evidence.push(normalized);
  }
  return [...new Set(evidence)];
}
