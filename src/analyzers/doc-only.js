// Comment-only and JSDoc-only modules.
//
// A file is a doc-only candidate when, after comments are removed, every
// statement is a type declaration or an import/re-export. Side-effect imports
// (`import './typedefs.js'`) still evaluate the target, so the file is doc-only
// only when each of those targets is doc-only too. isomorphic-git `src/typedefs.js`
// is that shape: `import './typedefs-http.js'` plus `@typedef` / `@callback` comments.
// `export {}` is an empty module marker, not runtime code.

import { stripJsComments } from "../utils/js-lexer.js";

function skipWs(code, i) {
  while (i < code.length && /\s/.test(code[i])) i += 1;
  return i;
}

function isIdentPart(ch) {
  return /[A-Za-z0-9_$]/.test(ch || "");
}

function startsWithWord(code, i, word) {
  if (!code.startsWith(word, i)) return false;
  return !isIdentPart(code[i + word.length]);
}

function isStatementStart(code, i) {
  return ["import", "export", "declare", "interface", "type", "const", "let", "var", "function", "class", "async", "enum", "namespace", "abstract", "module"]
    .some((word) => startsWithWord(code, i, word));
}

function readString(code, i) {
  const quote = code[i];
  if (quote !== "'" && quote !== '"' && quote !== "`") return null;
  let j = i + 1;
  while (j < code.length) {
    if (code[j] === "\\") {
      j += 2;
      continue;
    }
    if (quote === "`" && code[j] === "$" && code[j + 1] === "{") return null;
    if (code[j] === quote) return { value: code.slice(i + 1, j), end: j + 1 };
    j += 1;
  }
  return null;
}

function readBrace(code, i) {
  if (code[i] !== "{") return null;
  let depth = 0;
  let quote = null;
  let j = i;
  while (j < code.length) {
    const ch = code[j];
    if (quote) {
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === quote) quote = null;
      j += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      j += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return { inner: code.slice(i + 1, j), end: j + 1 };
    }
    j += 1;
  }
  return null;
}

// True when every specifier is `type Name` (or `type Name as Local`).
// An empty list is not type-only: `import {} from "./mod.js"` still evaluates the module.
function specifiersAreType(inner) {
  let depth = 0;
  let quote = null;
  let current = "";
  const parts = [];
  const push = () => {
    const text = current.trim();
    if (text) parts.push(text);
    current = "";
  };
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      current += ch;
      if (ch === "\\") {
        current += inner[i + 1] || "";
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth += 1;
    else if (ch === "}" || ch === ")" || ch === "]") depth -= 1;
    if (ch === "," && depth === 0) {
      push();
      continue;
    }
    current += ch;
  }
  push();
  return parts.length > 0 && parts.every((part) => /^type\b/.test(part));
}

function skipStatementTail(code, i) {
  let j = i;
  let depth = 0;
  let quote = null;
  while (j < code.length) {
    const ch = code[j];
    if (quote) {
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === quote) quote = null;
      j += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      j += 1;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") {
      depth += 1;
      j += 1;
      continue;
    }
    if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
      j += 1;
      continue;
    }
    if (depth <= 0 && ch === ";") return j + 1;
    if (depth <= 0 && (ch === "\n" || ch === "\r")) {
      const next = skipWs(code, j + 1);
      if (isStatementStart(code, next)) return next;
    }
    j += 1;
  }
  return code.length;
}

function findWordAtDepth0(code, i, word) {
  let depth = 0;
  let quote = null;
  let j = i;
  while (j < code.length) {
    const ch = code[j];
    if (quote) {
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === quote) quote = null;
      j += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      j += 1;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") {
      depth += 1;
      j += 1;
      continue;
    }
    if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
      j += 1;
      continue;
    }
    if (depth <= 0 && ch === ";") return -1;
    if (depth <= 0 && startsWithWord(code, j, word)) return j;
    j += 1;
  }
  return -1;
}

function readSpecifier(code, i) {
  const at = skipWs(code, i);
  const str = readString(code, at);
  if (!str) return null;
  return str;
}

function parseImport(code, i) {
  let j = skipWs(code, i + "import".length);
  let typeOnly = false;
  if (startsWithWord(code, j, "type")) {
    typeOnly = true;
    j = skipWs(code, j + "type".length);
  }
  const runtime = [];
  if (code[j] === "{") {
    const brace = readBrace(code, j);
    if (!brace) return null;
    const allType = typeOnly || specifiersAreType(brace.inner);
    const empty = brace.inner.trim() === "";
    // A value binding (`import { join }`) is runtime code, not a typedef file.
    // An empty import list still evaluates the module, like a side-effect import.
    if (!allType && !empty) return null;
    j = skipWs(code, brace.end);
    if (!startsWithWord(code, j, "from")) return null;
    const str = readSpecifier(code, j + "from".length);
    if (!str) return null;
    if (!allType) runtime.push(str.value);
    return { end: skipStatementTail(code, str.end), runtime };
  }
  if (code[j] === "'" || code[j] === '"' || code[j] === "`") {
    const str = readString(code, j);
    if (!str) return null;
    if (!typeOnly) runtime.push(str.value);
    return { end: skipStatementTail(code, str.end), runtime };
  }
  const fromAt = findWordAtDepth0(code, j, "from");
  if (fromAt < 0) return null;
  const str = readSpecifier(code, fromAt + "from".length);
  if (!str) return null;
  // `import Name from` and `import * as ns from` bind a runtime value.
  if (!typeOnly) return null;
  return { end: skipStatementTail(code, str.end), runtime: [] };
}

function parseExport(code, i) {
  let j = skipWs(code, i + "export".length);
  if (startsWithWord(code, j, "type") || startsWithWord(code, j, "interface") || startsWithWord(code, j, "declare")) {
    return { end: skipStatementTail(code, j), runtime: [] };
  }
  if (code[j] === "{") {
    const brace = readBrace(code, j);
    if (!brace) return null;
    const allType = specifiersAreType(brace.inner);
    const empty = brace.inner.trim() === "";
    j = skipWs(code, brace.end);
    if (startsWithWord(code, j, "from")) {
      const str = readSpecifier(code, j + "from".length);
      if (!str) return null;
      // `export { Foo } from` re-exports a value. Type-only lists do not.
      if (!allType) return null;
      return { end: skipStatementTail(code, str.end), runtime: [] };
    }
    if (!empty && !allType) return null;
    if (code[j] === ";") j += 1;
    return { end: j, runtime: [] };
  }
  if (code[j] === "*") {
    // `export * from` re-exports runtime values.
    return null;
  }
  return null;
}

/**
 * @returns {{ candidate: boolean, runtimeSpecifiers: string[] }}
 * `candidate` is false when the file has executable runtime code.
 * `runtimeSpecifiers` are modules that must themselves be doc-only
 * (side-effect imports, value imports, and value re-exports).
 */
export function classifyDocOnlyCandidate(source) {
  const code = stripJsComments(source);
  const runtimeSpecifiers = [];
  let i = 0;
  while (i < code.length) {
    i = skipWs(code, i);
    if (i >= code.length) break;
    let parsed = null;
    if (startsWithWord(code, i, "import")) parsed = parseImport(code, i);
    else if (startsWithWord(code, i, "export")) parsed = parseExport(code, i);
    else if (startsWithWord(code, i, "declare") || startsWithWord(code, i, "interface") || startsWithWord(code, i, "type")) {
      parsed = { end: skipStatementTail(code, i), runtime: [] };
    } else {
      return { candidate: false, runtimeSpecifiers: [] };
    }
    if (!parsed || parsed.end <= i) return { candidate: false, runtimeSpecifiers: [] };
    runtimeSpecifiers.push(...parsed.runtime);
    i = parsed.end;
  }
  return { candidate: true, runtimeSpecifiers };
}
