// Markdown helpers for the doc-quality evaluator.
// The checks follow the numbered files written by writeDocumentSet.

import fs from "node:fs/promises";
import path from "node:path";

export const REQUIRED_DOC_FILES = [
  "00-executive-summary.md",
  "01-system-overview.md",
  "02-business-domains.md",
  "03-architecture-overview.md",
  "04-module-catalog.md",
  "07-data-flows.md",
  "08-change-impact.md",
  "09-system-map.md",
  "10-developer-onboarding.md",
  "12-type-graph.md",
  "13-dependency-graph.md",
  "14-architecture-drift.md",
  "15-security-hotspots.md",
  "16-code-health.md",
];

export const OPTIONAL_DOC_FILES = [
  "05-route-map.md",
  "06-api-surface.md",
  "11-graphql-schema.md",
];

const SOURCE_EXTENSIONS = new Set([
  ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".pyw",
  ".go", ".java", ".cs", ".rb", ".php", ".rs", ".kt", ".kts",
  ".scala", ".swift", ".c", ".h", ".cc", ".cpp", ".hpp",
  ".md", ".yml", ".yaml", ".json", ".toml", ".xml",
]);

// Instructional tokens the generators mention even when the file is not part of the scan.
const INSTRUCTIONAL = new Set([
  ".repolens.yml",
  "action.yml",
  "package.json",
  "scan.include",
  "module_roots",
  "GITHUB_TOKEN",
]);

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "coverage", ".repolens",
  "vendor", "target", "__pycache__", ".venv", ".cache",
]);

export function splitRow(line) {
  const trimmed = String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isSeparator(line) {
  if (!String(line || "").trim().startsWith("|")) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, "")));
}

export function tables(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const found = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i].trim().startsWith("|") || !isSeparator(lines[i + 1])) continue;
    const header = splitRow(lines[i]);
    const rows = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().startsWith("|")) {
      if (!isSeparator(lines[j])) rows.push(splitRow(lines[j]));
      j += 1;
    }
    found.push({ header, rows, line: i + 1 });
    i = j - 1;
  }
  return found;
}

export function headings(markdown) {
  const found = [];
  const re = /^(#{1,6})\s+(.+)$/gm;
  let match;
  while ((match = re.exec(String(markdown || ""))) !== null) {
    found.push({ level: match[1].length, text: match[2].trim() });
  }
  return found;
}

export function section(markdown, heading) {
  const lines = String(markdown || "").split(/\r?\n/);
  const target = heading.trim().toLowerCase();
  for (let i = 0; i < lines.length; i++) {
    const match = /^(#{1,6})\s+(.+)$/.exec(lines[i]);
    if (!match || match[2].trim().toLowerCase() !== target) continue;
    const level = match[1].length;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) {
      const next = /^(#{1,6})\s+/.exec(lines[j]);
      if (next && next[1].length <= level) {
        end = j;
        break;
      }
    }
    return lines.slice(i + 1, end).join("\n");
  }
  return "";
}

export function plainCell(value) {
  return String(value || "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export function metricValues(markdown, label) {
  const wanted = plainCell(label).toLowerCase();
  const found = [];
  for (const table of tables(markdown)) {
    for (const row of table.rows) {
      if (row.length > 1 && plainCell(row[0]).toLowerCase() === wanted) {
        found.push(plainCell(row[1]));
      }
    }
  }
  return found;
}

export function parseCount(value) {
  const text = plainCell(value).toLowerCase();
  if (!text) return null;
  if (text.includes("cycle-free") || text === "none" || text === "no") return 0;
  const match = text.match(/-?\d+/);
  return match ? Number(match[0]) : null;
}

export function backtickTokens(text) {
  const tokens = [];
  const re = /`([^`\n]+)`/g;
  let match;
  while ((match = re.exec(String(text || ""))) !== null) {
    tokens.push(match[1].trim());
  }
  return tokens;
}

export function withoutFences(markdown) {
  return String(markdown || "").replace(/```[\s\S]*?```/g, "");
}

export function normalizeDoc(text) {
  return String(text || "").replace(
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g,
    "<timestamp>",
  );
}

export async function readMarkdownDir(dir) {
  const documents = {};
  let names = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return documents;
  }
  for (const name of names) {
    if (!name.endsWith(".md")) continue;
    documents[name] = await fs.readFile(path.join(dir, name), "utf8");
  }
  return documents;
}

export async function indexRepo(repoRoot) {
  const files = new Set();
  const dirs = new Set();
  const basenames = new Map();

  async function walk(rel) {
    const abs = rel ? path.join(repoRoot, rel) : repoRoot;
    let entries = [];
    try {
      entries = await fs.readdir(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs.add(child);
        await walk(child);
      } else if (entry.isFile()) {
        files.add(child);
        const list = basenames.get(entry.name) || [];
        list.push(child);
        basenames.set(entry.name, list);
      }
    }
  }

  if (repoRoot) await walk("");
  return { files, dirs, basenames };
}

function existsExact(index, norm) {
  if (index.files.has(norm) || index.dirs.has(norm)) return true;
  const prefix = `${norm}/`;
  for (const file of index.files) {
    if (file.startsWith(prefix)) return true;
  }
  for (const dir of index.dirs) {
    if (dir.startsWith(prefix)) return true;
  }
  return false;
}

const IMPLICIT_EXTENSIONS = [
  ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".go", ".java", ".cs", ".rb", ".rs",
];

export function pathExists(index, token) {
  const norm = String(token || "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!norm || norm === ".." || norm.startsWith("../")) return false;
  if (existsExact(index, norm)) return true;
  // Import specifiers often omit the extension (`src/cli` is `src/cli.js`).
  if (path.posix.extname(norm)) return false;
  for (const suffix of IMPLICIT_EXTENSIONS) {
    if (existsExact(index, norm + suffix)) return true;
  }
  for (const suffix of ["/index.js", "/index.ts", "/index.tsx", "/index.py", "/index.go"]) {
    if (existsExact(index, norm + suffix)) return true;
  }
  return false;
}

function looksLikeModulePath(token) {
  const parts = token.split("/");
  return parts.some((part, index) => {
    if (!part.includes(".")) return false;
    if (index === parts.length - 1) {
      const stem = part.slice(0, part.lastIndexOf("."));
      return stem.includes(".");
    }
    return true;
  });
}

/**
 * True when a backtick token should be checked against the repository tree.
 * Package import paths (github.com/..., scoped npm names) are not file citations.
 */
export function isPathCitation(token, index, { inTable = false } = {}) {
  if (!token || token.length > 200 || /\s/.test(token)) return false;
  if (/[*$`{}()<>|?#]/.test(token) || token.includes("://") || /^https?:/i.test(token)) return false;
  const norm = token.replace(/\\/g, "/").replace(/^\.\//, "");
  if (INSTRUCTIONAL.has(norm)) return false;
  if (norm.startsWith("../") || norm === "..") return true;
  if (looksLikeModulePath(norm)) return false;
  const ext = path.posix.extname(norm).toLowerCase();
  const hasSlash = norm.includes("/");
  const hasSourceExt = SOURCE_EXTENSIONS.has(ext);
  if (!hasSlash && !hasSourceExt) return false;
  if (!hasSlash) return inTable;
  const first = norm.split("/")[0];
  if (index.dirs.has(first) || index.files.has(first)) return true;
  return hasSourceExt;
}

export function collectCitations(documents, index) {
  const citations = [];
  const seen = new Set();
  for (const [file, markdown] of Object.entries(documents)) {
    const lines = String(markdown || "").split(/\r?\n/);
    let inTable = false;
    let skipLevel = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const heading = /^(#{1,6})\s+(.+)$/.exec(line);
      if (heading) {
        const level = heading[1].length;
        if (skipLevel && level <= skipLevel) skipLevel = 0;
        // Package names in this section (`zone.js`) are not repository paths.
        if (!skipLevel && heading[2].trim().toLowerCase() === "external dependencies") skipLevel = level;
      }
      if (skipLevel) continue;
      if (line.trim().startsWith("|")) inTable = true;
      else if (line.trim() === "") inTable = false;
      for (const token of backtickTokens(line)) {
        if (!isPathCitation(token, index, { inTable })) continue;
        const norm = token.replace(/\\/g, "/").replace(/^\.\//, "");
        const key = `${file}:${norm}`;
        if (seen.has(key)) continue;
        seen.add(key);
        citations.push({ file, line: i + 1, token: norm });
      }
    }
  }
  return citations;
}

export function tableAfterHeading(markdown, heading) {
  return tables(section(markdown, heading))[0] || null;
}

export function listedCount(markdown, heading, morePattern) {
  const body = section(markdown, heading);
  if (!body.trim()) return null;
  const listed = (body.match(/^\d+\.\s/gm) || []).length;
  const more = morePattern.exec(body);
  return listed + (more ? Number(more[1]) : 0);
}
