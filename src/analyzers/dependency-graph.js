// Dependency graph analysis with cycle detection.
// JavaScript, TypeScript, Python, Go, Java, and C# imports become edges.
// A Go import names a package. The edge is that package, once, not one edge per
// file in the package and not an edge between files of the same package.
// JS/TS path aliases (tsconfig `paths`/`baseUrl`, Vite `resolve.alias`) resolve to
// local files (path-aliases.js).
// Java and C# edges come from type names (java-csharp.js). Their cycles are reported
// between packages / namespaces, not between classes of one package.
// Comments and strings are ignored. Type-only TypeScript imports are not runtime edges:
// `import type` / `export type` / all-`type` specifier lists (syntax), and imports the
// TypeScript compiler removes because every binding is used only as a type or names
// an interface or type alias (inferred, see ts-elision.js).
// A side-effect import of a comment-only or JSDoc-only file is also type-only
// (reason `jsdoc`, see doc-only.js). That file is not a runtime architecture hub.
// Cycle priority is in cycle-priority.js: mutual recursion, type-only cycles, and
// Python deferred-import cycles are not "Priority: High refactor". Large
// multi-module runtime cycles stay high.

import fs from "node:fs/promises";
import path from "node:path";
import { info, warn } from "../utils/logger.js";
import {
  extractJsImports,
  externalPackageName,
  extractPythonImports,
  extractGoImports,
  extractRustImports,
  indexPythonModules,
  resolvePythonImport,
  goPackageDir,
  isGoStdlib,
  parseGoModule,
} from "./import-parsers.js";
import { isNonProductPath, isTestPath } from "../utils/path-roles.js";
import {
  isJavaFile,
  isCSharpFile,
  isJavaMetadataFile,
  isGeneratedCSharpFile,
  parseJavaFile,
  parseCSharpFile,
  buildJavaIndex,
  buildCSharpIndex,
  resolveJavaFile,
  resolveCSharpFile,
  packageLabelOf,
} from "./java-csharp.js";
import { computeLanguageCoverage, coverageLine } from "./language-coverage.js";
import { excludeDocsSiteFiles } from "../core/docs-site.js";
import { listWorkspacePackages } from "./workspace-packages.js";
import { usageByName, declaredKinds, createElisionSettings, isTypeScriptFile } from "./ts-elision.js";
import { classifyDocOnlyCandidate } from "./doc-only.js";
import { createAliasResolver } from "./path-aliases.js";
import {
  classifyRuntimeCycles,
  priorityLine,
  lowCycleLabel,
  deferredReport,
  priorityCounts,
  typeOnlyReport,
} from "./cycle-priority.js";

const JS_EXTENSIONS = new Set([".js", ".ts", ".jsx", ".tsx", ".mjs", ".cjs"]);
const PY_EXTENSIONS = new Set([".py", ".pyw"]);
const GO_EXTENSIONS = new Set([".go"]);
const RUST_EXTENSIONS = new Set([".rs"]);

async function readFileSafe(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

function isGoTestFile(file) {
  return String(file).replace(/\\/g, "/").endsWith("_test.go");
}

function isRelativeImport(specifier) {
  return specifier.startsWith("./") || specifier.startsWith("../");
}

function preferTypeReason(current, next) {
  const rank = { jsdoc: 3, syntax: 2, inferred: 1 };
  const nextRank = rank[next] || 0;
  const currentRank = rank[current] || 0;
  if (!current || nextRank >= currentRank) return next || "syntax";
  return current;
}

function resolveImportPath(importerFile, specifier) {
  // Only resolve relative imports — skip node_modules / bare specifiers
  if (!isRelativeImport(specifier)) return null;

  const importerDir = path.dirname(importerFile);
  let resolved = path.posix.join(importerDir, specifier);

  // Normalize path separators
  resolved = resolved.replace(/\\/g, "/");

  // Strip known extensions for dedup — we normalize to extensionless keys
  resolved = resolved.replace(/\.(js|ts|jsx|tsx|mjs|cjs)$/, "");

  // Strip /index suffix
  resolved = resolved.replace(/\/index$/, "");

  return resolved;
}

// `@/x` and `~/x` are never npm packages (an npm scope needs a name); they are
// project aliases even when no tsconfig or bundler config declaring them was found.
function isUnresolvedLocalAlias(specifier) {
  return /^[@~]\//.test(String(specifier || ""));
}

function normalizeFileKey(file) {
  // Normalize a source file to a key that can match resolved imports
  let key = file.replace(/\\/g, "/");
  key = key.replace(/\.(js|ts|jsx|tsx|mjs|cjs)$/, "");
  key = key.replace(/\/index$/, "");
  return key;
}

// Source-tree candidates for `pkg` or `pkg/subpath` inside a workspace package.
// `exports`/`main` usually point at build output (dist/, lib/, build/), so those
// paths are mapped back to src/ as well as tried as written.
function workspaceCandidates(pkg, subpath) {
  const base = pkg.dir ? `${pkg.dir}/` : "";
  const out = [];
  const push = (rel) => {
    if (typeof rel !== "string" || !rel) return;
    let clean = rel.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
    // exports/main targets must stay inside the package: no absolute paths, no `..`,
    // no wildcards or URLs.
    if (clean.startsWith("/") || /^[A-Za-z]:/.test(clean) || clean.includes("*") || clean.includes(":")) return;
    if (clean.split("/").includes("..")) return;
    clean = clean.replace(/\.d\.[cm]?ts$/, "").replace(/\.(js|ts|jsx|tsx|mjs|cjs)$/, "");
    if (!clean || clean === ".") {
      out.push(pkg.dir || ".");
      return;
    }
    out.push(`${base}${clean}`);
    const mapped = clean.replace(/^(dist|lib|build|out|esm|cjs)(\/(esm|cjs|es|src))?\//, "src/");
    if (mapped !== clean) out.push(`${base}${mapped}`);
  };
  const manifest = pkg.manifest || {};
  const exportKey = subpath ? `./${subpath}` : ".";
  const exportsField = manifest.exports;
  let target = null;
  if (typeof exportsField === "string" && !subpath) target = exportsField;
  else if (exportsField && typeof exportsField === "object") {
    const entry = exportKey in exportsField ? exportsField[exportKey] : (!subpath && !Object.keys(exportsField).some((k) => k.startsWith(".")) ? exportsField : undefined);
    target = pickExportTarget(entry);
  }
  if (target) push(target);
  if (subpath) {
    push(`src/${subpath}`);
    push(subpath);
    push(`lib/${subpath}`);
  } else {
    for (const field of ["source", "module", "main"]) {
      if (typeof manifest[field] === "string") push(manifest[field]);
    }
    push("src/index");
    push("index");
    push("lib/index");
  }
  return out;
}

function pickExportTarget(entry) {
  if (typeof entry === "string") return entry;
  if (Array.isArray(entry)) {
    for (const item of entry) {
      const found = pickExportTarget(item);
      if (found) return found;
    }
    return null;
  }
  if (entry && typeof entry === "object") {
    for (const condition of ["source", "development", "import", "module", "default", "require", "node", "types"]) {
      if (condition in entry) {
        const found = pickExportTarget(entry[condition]);
        if (found) return found;
      }
    }
    for (const value of Object.values(entry)) {
      const found = pickExportTarget(value);
      if (found) return found;
    }
  }
  return null;
}

function emptyResult() {
  return {
    nodes: [],
    edges: [],
    cycles: [],
    cycleReports: [],
    typeOnlyReports: [],
    typeOnlyEdges: [],
    deferredReports: [],
    deferredEdges: [],
    externalDeps: [],
    externalRuntime: [],
    externalDev: [],
    stats: null,
    summary: null,
  };
}

/** How many times imported bindings are called. `foo(`, `foo.bar(`, `ns?.method(`. */
export function countBindingCalls(source, names) {
  if (!names || names.length === 0) return 0;
  const stripped = String(source)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
  let total = 0;
  for (const name of names) {
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const direct = stripped.match(new RegExp(`\\b${escaped}\\s*(?:\\?\\.\\s*)?\\(`, "g"));
    const member = stripped.match(new RegExp(`\\b${escaped}\\s*(?:\\?\\.|\\.)\\s*[A-Za-z_$][\\w$]*\\s*\\(`, "g"));
    total += (direct ? direct.length : 0) + (member ? member.length : 0);
  }
  return total;
}

async function loadGoModule(repoRoot) {
  const text = await readFileSafe(path.join(repoRoot, "go.mod"));
  return parseGoModule(text);
}

function goPackageImportPath(file, modulePath) {
  const norm = String(file || "").replace(/\\/g, "/");
  if (!norm.endsWith(".go")) return null;
  const dir = path.posix.dirname(norm);
  const rel = dir === "." ? "" : dir;
  if (modulePath) return rel ? `${modulePath}/${rel}` : modulePath;
  return rel || ".";
}

// Hubs describe the product. Test helpers, examples, and build scripts are neither hubs
// nor reasons for a product file to count as one.
function aggregateHubs(nodes, fileKeyToFile, modulePath, hubThreshold) {
  const groups = new Map();
  for (const node of nodes) {
    if (node.goPackage) {
      const key = node.goImportPath || node.label;
      if (!key) continue;
      const importers = new Set();
      for (const importer of node.importedBy || []) {
        const importerFile = fileKeyToFile.get(importer) || importer;
        if (isNonProductPath(importerFile)) continue;
        importers.add(importer);
      }
      if (importers.size > 0) groups.set(key, importers);
      continue;
    }
    // Go file nodes are not hubs. The package node above counts importers once.
    if (String(node.file || node.key).endsWith(".go")) continue;
    if (isNonProductPath(node.file || node.key)) continue;
    const pkg = goPackageImportPath(node.file, modulePath);
    const key = pkg || node.key;
    if (!groups.has(key)) groups.set(key, new Set());
    const importers = groups.get(key);
    for (const importer of node.importedBy || []) {
      const importerFile = fileKeyToFile.get(importer) || importer;
      if (isNonProductPath(importerFile)) continue;
      if (pkg && goPackageImportPath(importerFile, modulePath) === pkg) continue;
      importers.add(importer);
    }
  }
  return [...groups.entries()]
    .map(([key, importers]) => ({ key, importedBy: importers.size }))
    .filter((hub) => hub.importedBy >= hubThreshold)
    .sort((a, b) => b.importedBy - a.importedBy || String(a.key).localeCompare(String(b.key)))
    .slice(0, 10);
}

function rustDirOf(posixPath) {
  const dir = path.posix.dirname(posixPath);
  return dir === "." ? "" : dir;
}

function rustChild(dir, name) {
  return dir ? `${dir}/${name}` : name;
}

function rustParent(dir) {
  return dir ? rustDirOf(dir) : "";
}

// Directory whose child modules live beside this file: foo.rs has children in foo/,
// while mod.rs, lib.rs and main.rs keep them in their own directory.
function rustModuleDir(posixFile) {
  const dir = rustDirOf(posixFile);
  const base = path.posix.basename(posixFile, ".rs");
  return ["mod", "lib", "main"].includes(base) ? dir : rustChild(dir, base);
}

// The directory holding the crate root (lib.rs or main.rs) that owns this file.
function rustCrateRoot(posixFile, fileSet) {
  let dir = rustDirOf(posixFile);
  for (;;) {
    if (fileSet.has(rustChild(dir, "lib.rs")) || fileSet.has(rustChild(dir, "main.rs"))) return dir;
    if (!dir) return rustDirOf(posixFile);
    dir = rustParent(dir);
  }
}

// Walks a Rust path from a module directory. Each segment that names a module file
// (foo.rs or foo/mod.rs) moves into it; the walk stops at the first item, so
// `crate::a::B` resolves to a.rs. Returns the deepest module file, or null.
function resolveRustPath(startDir, segs, fileSet) {
  let dir = startDir;
  let found = null;
  for (const seg of segs) {
    if (!seg || seg === "self") continue;
    if (seg === "super") {
      dir = rustParent(dir);
      continue;
    }
    if (seg === "*") break;
    const asFile = `${rustChild(dir, seg)}.rs`;
    if (fileSet.has(asFile)) {
      found = asFile;
      dir = rustChild(dir, seg);
      continue;
    }
    const asMod = `${rustChild(dir, seg)}/mod.rs`;
    if (fileSet.has(asMod)) {
      found = asMod;
      dir = rustChild(dir, seg);
      continue;
    }
    break;
  }
  return found;
}

// Workspace member crates: package name (with - as _) → directory of its src/.
// A `use other_crate::...` naming one of these is an internal edge.
// Default scan globs leave .toml out of `files`, so manifests are also found on disk.
const CARGO_SKIP_DIRS = new Set(["node_modules", "target", "vendor"]);
async function findCargoManifests(repoRoot, dir = "") {
  const found = [];
  let entries = [];
  try {
    entries = await fs.readdir(path.join(repoRoot, dir), { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || CARGO_SKIP_DIRS.has(entry.name)) continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      found.push(...await findCargoManifests(repoRoot, rel));
    } else if (entry.name === "Cargo.toml") {
      found.push(rel);
    }
  }
  return found;
}

async function loadRustWorkspaceCrates(files, repoRoot) {
  const crates = new Map();
  const manifests = new Set(
    [...files].map((file) => String(file).replace(/\\/g, "/")).filter((posix) => path.posix.basename(posix) === "Cargo.toml"),
  );
  for (const posix of await findCargoManifests(repoRoot)) manifests.add(posix);
  for (const posix of manifests) {
    const file = posix;
    const text = await readFileSafe(path.join(repoRoot, file));
    const match = /^\[package\][^[]*?^\s*name\s*=\s*"([^"]+)"/m.exec(text);
    if (!match) continue;
    const dir = rustDirOf(posix);
    crates.set(match[1].replace(/-/g, "_"), rustChild(dir, "src"));
  }
  return crates;
}

function aggregateHubPackages(nodes, fileKeyToFile, workspacePackages) {
  if (!workspacePackages || workspacePackages.size < 2) return [];
  const packagesByDepth = [...workspacePackages.values()]
    .sort((a, b) => b.dir.length - a.dir.length || a.name.localeCompare(b.name));
  const packageForFile = (file) => {
    const norm = String(file || "").replace(/\\/g, "/");
    for (const pkg of packagesByDepth) {
      if (norm === pkg.dir || norm.startsWith(`${pkg.dir}/`)) return pkg;
    }
    return null;
  };
  const importersByPackage = new Map();
  for (const node of nodes) {
    if (node.goPackage) continue;
    const targetFile = node.file || node.key;
    if (isNonProductPath(targetFile)) continue;
    const targetPkg = packageForFile(targetFile);
    if (!targetPkg) continue;
    for (const importer of node.importedBy || []) {
      const importerFile = fileKeyToFile.get(importer) || importer;
      if (isNonProductPath(importerFile)) continue;
      const importerPkg = packageForFile(importerFile);
      if (!importerPkg || importerPkg.name === targetPkg.name) continue;
      let importers = importersByPackage.get(targetPkg.name);
      if (!importers) {
        importers = new Set();
        importersByPackage.set(targetPkg.name, importers);
      }
      importers.add(importerPkg.name);
    }
  }
  return [...importersByPackage.entries()]
    .map(([name, importers]) => ({
      name,
      dir: workspacePackages.get(name).dir,
      importedBy: importers.size,
    }))
    .sort((a, b) => b.importedBy - a.importedBy || a.name.localeCompare(b.name))
    .slice(0, 10);
}

function goDirOf(file) {
  const dir = path.posix.dirname(String(file || "").replace(/\\/g, "/"));
  return dir === "." ? "" : dir;
}

/** Graph key for a Go package directory. The root package is `.`, not its first file. */
function goEdgeKey(dir) {
  return dir ? dir : ".";
}

export async function analyzeDependencyGraph(files, repoRoot, { coverageFiles = files } = {}) {
  const result = emptyResult();
  const scoped = await excludeDocsSiteFiles(files, repoRoot);
  const coverageScoped = coverageFiles === files
    ? scoped
    : await excludeDocsSiteFiles(coverageFiles || files, repoRoot);
  files = scoped.files;
  const coverage = computeLanguageCoverage(coverageScoped.files);
  result.coverage = coverage;
  if (coverage.status === "unsupported") {
    info(`Dependency graph: not built — ${coverageLine(coverage, "import analysis")}`);
    return result;
  }

  const jsFiles = files.filter((file) => JS_EXTENSIONS.has(path.extname(file)));
  const pyFiles = files.filter((file) => PY_EXTENSIONS.has(path.extname(file)));
  const goFiles = files.filter((file) => GO_EXTENSIONS.has(path.extname(file)) && !isGoTestFile(file));
  // Sorted: the scan's file order varies between runs, and candidate ties and package
  // cycle search must not.
  const javaFiles = files.filter((file) => isJavaFile(file) && !isJavaMetadataFile(file)).sort();
  const csFiles = files.filter((file) => isCSharpFile(file) && !isGeneratedCSharpFile(file)).sort();
  const rustFiles = files.filter((file) => RUST_EXTENSIONS.has(path.extname(file))).sort();
  const codeFiles = [...jsFiles, ...pyFiles, ...goFiles, ...rustFiles, ...javaFiles, ...csFiles];

  if (codeFiles.length === 0) return result;

  const adjacency = new Map();
  const fileKeyToFile = new Map();
  const allFileKeys = new Set();
  const externalSet = new Set();
  const externalByKey = new Map();

  function register(file) {
    const key = normalizeFileKey(file);
    allFileKeys.add(key);
    if (!fileKeyToFile.has(key)) fileKeyToFile.set(key, file);
    if (!adjacency.has(key)) adjacency.set(key, new Set());
    if (!externalByKey.has(key)) externalByKey.set(key, new Set());
    return key;
  }

  function addExternal(fromKey, name) {
    if (!name) return;
    externalSet.add(name);
    externalByKey.get(fromKey).add(name);
  }

  function addEdge(fromKey, toKey) {
    if (!toKey || toKey === fromKey || !allFileKeys.has(toKey)) return;
    adjacency.get(fromKey).add(toKey);
  }

  for (const file of codeFiles) register(file);

  // A package importing its own name (examples, docs, tests written like user code)
  // is not a dependency. Resolve the nearest package.json for each file.
  const packageByDir = new Map();
  async function ownPackage(file) {
    let dir = path.posix.dirname(String(file).replace(/\\/g, "/"));
    const visited = [];
    for (;;) {
      if (packageByDir.has(dir)) {
        const cached = packageByDir.get(dir);
        for (const d of visited) packageByDir.set(d, cached);
        return cached;
      }
      visited.push(dir);
      const raw = await readFileSafe(path.join(repoRoot, dir, "package.json"));
      if (raw) {
        let found = null;
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed?.name === "string" && parsed.name) found = { name: parsed.name, manifest: parsed };
        } catch {
          // invalid package.json: keep walking up
        }
        if (found) {
          for (const d of visited) packageByDir.set(d, found);
          return found;
        }
      }
      if (dir === "." || dir === "" || dir === path.posix.dirname(dir)) break;
      dir = path.posix.dirname(dir);
    }
    for (const d of visited) packageByDir.set(d, null);
    return null;
  }

  // Declared workspace members only (package.json workspaces, pnpm-workspace.yaml,
  // lerna.json). In a monorepo, `@scope/pkg` naming a member is an internal edge.
  const workspacePackages = new Map();
  if (jsFiles.length > 0) {
    const { packages } = await listWorkspacePackages(repoRoot);
    for (const pkg of packages) workspacePackages.set(pkg.name, pkg);
  }

  function resolveWorkspaceImport(specifier, importer) {
    const name = externalPackageName(specifier);
    if (!name) return null;
    const pkg = workspacePackages.get(name);
    if (!pkg) return null;
    // `"name": "npm:other@1"` (or a registry version of a same-named package installed
    // under an alias) means the importer uses the registry package, not the member.
    const manifest = importer?.manifest || {};
    for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      const spec = manifest[field]?.[name];
      if (typeof spec === "string" && spec.startsWith("npm:")) return null;
    }
    const subpath = specifier.slice(name.length).replace(/^\/+/, "");
    for (const candidate of workspaceCandidates(pkg, subpath)) {
      const key = normalizeFileKey(candidate);
      if (allFileKeys.has(key)) return { name, key };
    }
    return { name, key: null };
  }

  const pyIndex = indexPythonModules(pyFiles);
  const goModulePath = goFiles.length > 0 ? await loadGoModule(repoRoot) : null;

  // Runtime edges carry call counts. Type-only edges stay off the runtime graph
  // and are classified on their own so they are never "Priority: High refactor".
  const edgeRecords = new Map();

  function rememberEdge(fromKey, toKey, fromFile, typeOnly, calls, reason = null, deferred = false) {
    if (!toKey || toKey === fromKey || !allFileKeys.has(toKey)) return;
    const id = `${fromKey}->${toKey}`;
    let record = edgeRecords.get(id);
    if (!record) {
      record = {
        from: fromKey,
        to: toKey,
        fromFile,
        toFile: fileKeyToFile.get(toKey) || toKey,
        typeOnly: true,
        deferred: false,
        typeOnlyReason: null,
        calls: 0,
      };
      edgeRecords.set(id, record);
    }
    const soft = Boolean(typeOnly) || Boolean(deferred);
    if (!soft) {
      record.typeOnly = false;
      record.deferred = false;
      record.typeOnlyReason = null;
      record.calls += calls;
      return;
    }
    // Runtime wins over deferred, deferred wins over type-only.
    if (!record.typeOnly && !record.deferred) return;
    if (deferred) {
      record.typeOnly = false;
      record.deferred = true;
      record.typeOnlyReason = "deferred";
      return;
    }
    if (record.deferred) return;
    // jsdoc (comment-only target) wins over syntax, which wins over inferred.
    record.typeOnlyReason = preferTypeReason(record.typeOnlyReason, reason || "syntax");
  }

  // TypeScript import elision. Contents and declared kinds are cached per file.
  const elisionFor = createElisionSettings(repoRoot);
  const contentByKey = new Map();
  const kindsByKey = new Map();
  async function contentOf(key) {
    if (!contentByKey.has(key)) {
      const file = fileKeyToFile.get(key);
      contentByKey.set(key, file ? await readFileSafe(path.join(repoRoot, file)) : "");
    }
    return contentByKey.get(key);
  }
  async function kindsOf(key) {
    if (!kindsByKey.has(key)) {
      const file = fileKeyToFile.get(key);
      kindsByKey.set(key, file && isTypeScriptFile(file) ? declaredKinds(await contentOf(key)) : null);
    }
    return kindsByKey.get(key);
  }

  // True when the compiler drops this import or re-export from the JavaScript output.
  async function elidedByCompiler(imported, toKey, file, content, state) {
    // A declaration file (`.d.ts`) never runs: none of its imports load a module.
    if (/\.d\.[cm]?ts$/.test(file)) return true;
    if (!isTypeScriptFile(file)) return false;
    if (imported.kind !== "import" && imported.kind !== "reexport") return false;
    const bindings = imported.bindings || [];
    if (bindings.length === 0) return false;
    if (!state.settings) state.settings = await elisionFor(file);
    if (!state.settings.elide) return false;
    // `emitDecoratorMetadata` turns annotations on decorated members into runtime
    // references (`design:paramtypes`); isolated transpilers (swc, esbuild) keep
    // even interface imports there. A decorated file under it keeps every import.
    if (!state.usage) state.usage = usageByName(content, { jsx: /\.[jt]sx$/.test(file) });
    if (state.settings.decoratorMetadata && state.usage.decorators) return false;
    const kinds = await kindsOf(toKey);
    const declaredType = (name) => Boolean(kinds) && name !== "default" && name !== "*" && kinds.types.has(name);
    if (imported.kind === "reexport") return bindings.every((item) => declaredType(item.imported));
    // Usage-based inference: .ts/.mts/.cts only. In .tsx, JSX text can look like code
    // (`list as they're posted`), so only interface / type alias names count there.
    // When part of the tsconfig `extends` chain is not in the checkout, only
    // interface / type alias names count (`inferUsage: false`).
    // A file the tokenizer misread (`malformed`) gets the same treatment.
    const useInference = !/\.tsx$/.test(file) && state.settings.inferUsage !== false && !state.usage.malformed;
    return bindings.every((item) => {
      if (declaredType(item.imported)) return true;
      if (!useInference || !item.local) return false;
      const use = state.usage.uses.get(item.local);
      return !use || use.value === 0;
    });
  }

  // Comment-only / JSDoc-only files, including a file whose only runtime
  // statement is a side-effect import of another such file.
  const docOnlyKeys = new Set();
  if (jsFiles.length > 0) {
    const docInfo = new Map();
    for (const file of jsFiles) {
      const key = normalizeFileKey(file);
      const classified = classifyDocOnlyCandidate(await contentOf(key));
      if (!classified.candidate) {
        docInfo.set(key, { candidate: false, deps: [] });
        continue;
      }
      const deps = [];
      let blocked = false;
      for (const specifier of classified.runtimeSpecifiers) {
        if (!isRelativeImport(specifier)) {
          blocked = true;
          break;
        }
        const toKey = resolveImportPath(file, specifier);
        if (!toKey || !allFileKeys.has(toKey) || toKey === key) {
          blocked = true;
          break;
        }
        deps.push(toKey);
      }
      docInfo.set(key, { candidate: !blocked, deps: blocked ? [] : deps });
    }
    const docMemo = new Map();
    const visitDocOnly = (key, stack) => {
      if (docMemo.has(key)) return docMemo.get(key);
      const row = docInfo.get(key);
      if (!row?.candidate) {
        docMemo.set(key, false);
        return false;
      }
      // A loop of imports is a runtime cycle. Doc-only files have to bottom
      // out in a file with no runtime import (comments or type declarations only).
      if (stack.has(key)) return false;
      stack.add(key);
      for (const dep of row.deps) {
        if (!visitDocOnly(dep, stack)) {
          stack.delete(key);
          docMemo.set(key, false);
          return false;
        }
      }
      stack.delete(key);
      docMemo.set(key, true);
      return true;
    };
    for (const key of docInfo.keys()) {
      if (visitDocOnly(key, new Set())) docOnlyKeys.add(key);
    }
  }

  const resolveAlias = createAliasResolver(repoRoot);
  for (const file of jsFiles) {
    const content = await readFileSafe(path.join(repoRoot, file));
    if (!content) continue;
    const fromKey = normalizeFileKey(file);
    const importer = await ownPackage(file);
    const selfName = importer ? importer.name : null;
    const grouped = new Map();
    const state = { settings: null, usage: null };
    for (const imported of extractJsImports(content)) {
      let toKey = null;
      // tsconfig `paths` / `baseUrl` and Vite `resolve.alias`: `@/components/Button`
      // is a file in this repository, not an npm package.
      const aliased = isRelativeImport(imported.specifier) ? null : await resolveAlias(file, imported.specifier);
      const aliasKey = aliased ? aliased.candidates.map(normalizeFileKey).find((key) => allFileKeys.has(key)) : null;
      if (aliasKey) {
        toKey = aliasKey;
      } else if (aliased?.matched || isUnresolvedLocalAlias(imported.specifier)) {
        // An alias to a file that is not scanned (styles, images, generated code).
        continue;
      } else if (!isRelativeImport(imported.specifier)) {
        const name = externalPackageName(imported.specifier);
        if (name && name === selfName) continue;
        const workspace = resolveWorkspaceImport(imported.specifier, importer);
        if (workspace) {
          // Another package in this repository is internal: an edge when it resolves
          // to a scanned file, and never an external dependency either way.
          if (!workspace.key) continue;
          toKey = workspace.key;
        } else {
          if (imported.typeOnly) continue;
          addExternal(fromKey, name);
          continue;
        }
      } else {
        toKey = resolveImportPath(file, imported.specifier);
      }
      if (!toKey) continue;
      let typeOnly = imported.typeOnly;
      let reason = typeOnly ? "syntax" : null;
      if (!typeOnly && allFileKeys.has(toKey) && toKey !== fromKey && await elidedByCompiler(imported, toKey, file, content, state)) {
        typeOnly = true;
        reason = "inferred";
      }
      if (!typeOnly && (docOnlyKeys.has(toKey) || docOnlyKeys.has(fromKey))) {
        // emitDecoratorMetadata keeps a value import of a types-only file in a
        // decorated TypeScript module. A side-effect import of a JSDoc file does not.
        const decoratedKeep = isTypeScriptFile(file)
          && imported.kind !== "side-effect"
          && state.settings?.decoratorMetadata
          && state.usage?.decorators;
        if (!decoratedKeep) {
          typeOnly = true;
          reason = "jsdoc";
        }
      }
      const id = `${fromKey}->${toKey}`;
      let slot = grouped.get(id);
      if (!slot) {
        slot = { toKey, typeOnly: true, reason: null, names: new Set() };
        grouped.set(id, slot);
      }
      if (!typeOnly) {
        slot.typeOnly = false;
        for (const binding of imported.names || []) slot.names.add(binding);
      } else if (slot.typeOnly) {
        slot.reason = preferTypeReason(slot.reason, reason || "syntax");
      }
    }
    for (const slot of grouped.values()) {
      const calls = slot.typeOnly ? 0 : countBindingCalls(content, [...slot.names]);
      rememberEdge(fromKey, slot.toKey, file, slot.typeOnly, calls, slot.reason);
    }
  }

  for (const file of pyFiles) {
    const content = await readFileSafe(path.join(repoRoot, file));
    if (!content) continue;
    const fromKey = normalizeFileKey(file);
    for (const imported of extractPythonImports(content)) {
      const resolved = resolvePythonImport(file, imported, pyIndex);
      if (resolved.kind === "internal") {
        const typeOnly = Boolean(imported.typeOnly);
        const deferred = Boolean(imported.deferred) && !typeOnly;
        const reason = typeOnly ? "syntax" : deferred ? "deferred" : null;
        rememberEdge(fromKey, normalizeFileKey(resolved.file), file, typeOnly || deferred, 0, reason, deferred);
      } else if (resolved.kind === "external" && !imported.typeOnly) {
        // Deferred external imports still run, so they count as dependencies.
        addExternal(fromKey, resolved.name);
      }
    }
  }

  for (const record of edgeRecords.values()) {
    if (!record.typeOnly && !record.deferred) addEdge(record.from, record.to);
  }

  // Package directory → packages it imports, and the files that import each package.
  // One import of a 36-file package is one edge, not 36, and not an edge to the
  // alphabetically first file.
  const goPkgImports = new Map();
  const goPkgImporters = new Map();
  const goFileImports = new Map();
  const goDirs = new Set();
  for (const file of goFiles) {
    const fromDir = goDirOf(file);
    goDirs.add(fromDir);
    const content = await readFileSafe(path.join(repoRoot, file));
    if (!content) continue;
    const fromKey = normalizeFileKey(file);
    for (const importPath of extractGoImports(content)) {
      const dir = goPackageDir(importPath, goModulePath, "");
      if (dir !== null) {
        if (dir === fromDir) continue;
        const edgeKey = goEdgeKey(dir);
        if (!goFileImports.has(fromKey)) goFileImports.set(fromKey, new Set());
        goFileImports.get(fromKey).add(edgeKey);
        if (!goPkgImports.has(fromDir)) goPkgImports.set(fromDir, new Set());
        goPkgImports.get(fromDir).add(dir);
        if (!goPkgImporters.has(dir)) goPkgImporters.set(dir, new Set());
        goPkgImporters.get(dir).add(fromKey);
        continue;
      }
      if (!isGoStdlib(importPath)) addExternal(fromKey, importPath);
    }
  }
  const goPkgAdj = new Map();
  for (const dir of goDirs) goPkgAdj.set(goEdgeKey(dir), new Set());
  for (const [fromDir, tos] of goPkgImports) {
    const fromEdge = goEdgeKey(fromDir);
    if (!goPkgAdj.has(fromEdge)) goPkgAdj.set(fromEdge, new Set());
    for (const toDir of tos) {
      const toEdge = goEdgeKey(toDir);
      if (toEdge === fromEdge) continue;
      goPkgAdj.get(fromEdge).add(toEdge);
      if (!goPkgAdj.has(toEdge)) goPkgAdj.set(toEdge, new Set());
    }
  }

  // Rust: `mod name;` and `use crate::` / `super::` / `self::` / member-crate paths become
  // file edges. Standard and external crates are not in the repository, so they add no edge.
  const rustFileSet = new Set(rustFiles.map((file) => String(file).replace(/\\/g, "/")));
  const rustCrates = await loadRustWorkspaceCrates(files, repoRoot);
  for (const file of rustFiles) {
    const posixFile = String(file).replace(/\\/g, "/");
    const content = await readFileSafe(path.join(repoRoot, file));
    if (!content) continue;
    const fromKey = normalizeFileKey(file);
    const ownModDir = rustModuleDir(posixFile);
    const { modules, uses } = extractRustImports(content);
    for (const name of modules) {
      const target = resolveRustPath(ownModDir, [name], rustFileSet);
      if (target && target !== posixFile) addEdge(fromKey, normalizeFileKey(target));
    }
    for (const usePath of uses) {
      const segs = usePath.split("::").filter(Boolean);
      let start;
      if (segs[0] === "crate") {
        start = rustCrateRoot(posixFile, rustFileSet);
        segs.shift();
      } else if (segs[0] === "self" || segs[0] === "super") {
        start = ownModDir;
      } else if (rustCrates.has(segs[0])) {
        start = rustCrates.get(segs[0]);
        segs.shift();
      } else {
        continue;
      }
      const target = resolveRustPath(start, segs, rustFileSet);
      if (target && target !== posixFile) addEdge(fromKey, normalizeFileKey(target));
    }
  }

  // Java and C#: type-name resolution. Each file also records its package / namespace
  // (plus source root or project, so `src/test` and `src/main` stay apart) for cycles.
  const packageOfKey = new Map();
  let docOnlyImports = 0;
  async function addTypeLanguage(langFiles, lang) {
    if (langFiles.length === 0) return;
    const entries = [];
    for (const file of langFiles) {
      const content = await readFileSafe(path.join(repoRoot, file));
      const facts = lang === "java" ? parseJavaFile(content) : parseCSharpFile(content);
      entries.push({ file, facts });
    }
    const index = lang === "java" ? await buildJavaIndex(entries, repoRoot) : await buildCSharpIndex(entries, repoRoot);
    const resolve = lang === "java" ? resolveJavaFile : resolveCSharpFile;
    for (const { file, facts } of entries) {
      const fromKey = normalizeFileKey(file);
      const { targets, externals, docOnly } = resolve(file, facts, index, { isTestPath });
      docOnlyImports += docOnly ? docOnly.length : 0;
      for (const target of targets) addEdge(fromKey, normalizeFileKey(target));
      for (const name of externals) addExternal(fromKey, name);
      const label = packageLabelOf(file, facts, lang);
      const scope = lang === "java" ? index.rootOf.get(file) : (index.projectOf.get(file) ?? "");
      packageOfKey.set(fromKey, { id: `${lang}:${scope}:${label}`, label, scope });
    }
  }
  await addTypeLanguage(javaFiles, "java");
  await addTypeLanguage(csFiles, "csharp");

  // Build nodes and edges
  const importedByMap = new Map();
  for (const key of allFileKeys) {
    importedByMap.set(key, []);
  }

  for (const [fromKey, deps] of adjacency) {
    for (const toKey of deps) {
      result.edges.push({ from: fromKey, to: toKey });
      if (importedByMap.has(toKey)) {
        importedByMap.get(toKey).push(fromKey);
      }
    }
  }

  for (const key of allFileKeys) {
    const packages = goFileImports.get(key);
    result.nodes.push({
      key,
      file: fileKeyToFile.get(key) || key,
      imports: packages && packages.size > 0 ? [...packages].sort() : [...(adjacency.get(key) || [])],
      importedBy: importedByMap.get(key) || [],
      externalImports: [...(externalByKey.get(key) || [])].sort(),
    });
  }

  let goPackageEdgeCount = 0;
  for (const [fromEdge, tos] of goPkgAdj) {
    for (const toEdge of [...tos].sort()) {
      result.edges.push({ from: fromEdge, to: toEdge });
      goPackageEdgeCount += 1;
    }
  }
  for (const dir of [...goDirs].sort()) {
    const key = goEdgeKey(dir);
    const importPath = goModulePath
      ? (dir ? `${goModulePath}/${dir}` : goModulePath)
      : (dir || ".");
    result.nodes.push({
      key,
      file: key,
      goPackage: true,
      goImportPath: importPath,
      label: importPath,
      imports: [...(goPkgImports.get(dir) || [])].map((to) => goEdgeKey(to)).sort(),
      importedBy: [...(goPkgImporters.get(dir) || [])].sort(),
      externalImports: [],
    });
  }

  result.externalDeps = [...externalSet].sort();

  // Detect cycles using iterative DFS (Tarjan-lite / coloring). Java and C# files are
  // left out of the file-level search: classes of one package referring to each other is
  // normal there. Their cycles are found between packages / namespaces below.
  const fileAdjacency = new Map();
  for (const [from, deps] of adjacency) {
    if (packageOfKey.has(from)) continue;
    fileAdjacency.set(from, new Set([...deps].filter((to) => !packageOfKey.has(to))));
  }
  result.cycles = detectCycles(fileAdjacency);

  const fileForKey = (key) => fileKeyToFile.get(key) || key;
  const runtimeEdgeList = [...edgeRecords.values()].filter((edge) => !edge.typeOnly && !edge.deferred);
  result.cycleReports = classifyRuntimeCycles(result.cycles, runtimeEdgeList, fileForKey);

  const packageCycles = detectPackageCycles(adjacency, packageOfKey);
  result.packageCycles = packageCycles.length;
  result.packagesInCycles = packageCycles.reduce((sum, cycle) => sum + (cycle.members?.length || 0), 0);
  for (const cycle of packageCycles) {
    result.cycles.push(cycle.path);
    result.cycleReports.push(classifyPackageCycle(cycle));
  }

  // Non-runtime cycles: cycles of runtime + type-only + deferred edges that need
  // at least one soft edge. Type-only and deferred cycles are reported separately
  // and never as runtime cycles.
  const combinedAdj = new Map();
  for (const [from, deps] of fileAdjacency) combinedAdj.set(from, new Set(deps));
  const softEdgeById = new Map();
  for (const edge of edgeRecords.values()) {
    if (!edge.typeOnly && !edge.deferred) continue;
    softEdgeById.set(`${edge.from}->${edge.to}`, edge);
    if (!combinedAdj.has(edge.from)) combinedAdj.set(edge.from, new Set());
    if (!combinedAdj.has(edge.to)) combinedAdj.set(edge.to, new Set());
    combinedAdj.get(edge.from).add(edge.to);
  }
  const typeOnlyReports = [];
  const deferredReports = [];
  if (softEdgeById.size > 0) {
    for (const cyclePath of detectCycles(combinedAdj)) {
      const links = [];
      for (let i = 0; i + 1 < cyclePath.length; i += 1) {
        const from = cyclePath[i];
        const to = cyclePath[i + 1];
        if (adjacency.get(from)?.has(to)) continue;
        const edge = softEdgeById.get(`${from}->${to}`);
        if (edge) {
          const reason = edge.deferred ? "deferred" : (edge.typeOnlyReason || "syntax");
          links.push({ from, to, reason });
        }
      }
      if (links.length === 0) continue;
      if (links.some((link) => link.reason === "deferred")) {
        deferredReports.push({ ...deferredReport(cyclePath), deferredLinks: links });
      } else {
        typeOnlyReports.push({ ...typeOnlyReport(cyclePath), typeOnlyLinks: links });
      }
    }
  }
  result.typeOnlyReports = typeOnlyReports;
  result.deferredReports = deferredReports;
  result.typeOnlyEdges = [...softEdgeById.values()].filter((edge) => edge.typeOnly && !edge.deferred).map((edge) => ({
    from: edge.from,
    to: edge.to,
    reason: edge.typeOnlyReason || "syntax",
  }));
  result.deferredEdges = [...softEdgeById.values()].filter((edge) => edge.deferred).map((edge) => ({
    from: edge.from,
    to: edge.to,
    reason: "deferred",
  }));

  if (goPkgAdj.size > 0) {
    const goCycles = detectCycles(goPkgAdj);
    result.cycles.push(...goCycles);
    result.cycleReports.push(...classifyRuntimeCycles(goCycles, [], (key) => key));
  }

  const priorities = priorityCounts(result.cycleReports);

  // Stats
  const totalImports = result.edges.length;
  // A file connected only by type-only or deferred imports is not dead code.
  const softConnected = new Set();
  for (const edge of [...result.typeOnlyEdges, ...result.deferredEdges]) {
    softConnected.add(edge.from);
    softConnected.add(edge.to);
  }
  const goConnected = new Set();
  for (const [fromDir, tos] of goPkgImports) {
    if (tos.size > 0) goConnected.add(fromDir);
    for (const to of tos) goConnected.add(to);
  }
  // The module root package is the public API (or `package main`). Nothing inside
  // the repo has to import it for those files to count as the product.
  if (goModulePath && goDirs.has("")) goConnected.add("");
  const orphans = result.nodes.filter((n) => {
    if (n.goPackage) return false;
    if (String(n.file || "").endsWith(".go")) return !goConnected.has(goDirOf(n.file));
    return n.imports.length === 0 && n.importedBy.length === 0 && !softConnected.has(n.key);
  });
  const sourceNodeCount = result.nodes.filter((n) => !n.goPackage && !isNonProductPath(n.file || n.key)).length;
  const hubThreshold = Math.max(5, Math.round(sourceNodeCount * 0.07));
  const hubs = aggregateHubs(result.nodes, fileKeyToFile, goModulePath, hubThreshold);
  const hubPackages = aggregateHubPackages(result.nodes, fileKeyToFile, workspacePackages);
  result.orphanFiles = orphans.map((node) => ({ key: node.key, file: node.file || node.key }));

  // Runtime vs development packages, from the nearest package.json.
  const { runtime: externalRuntime, dev: externalDev } = await splitExternalDeps(result, repoRoot);
  result.externalRuntime = externalRuntime;
  result.externalDev = externalDev;

  result.stats = {
    totalFiles: codeFiles.length,
    sourceFiles: codeFiles.filter((file) => !isNonProductPath(file)).length,
    totalEdges: totalImports,
    goPackageEdges: goPackageEdgeCount,
    goPackages: goDirs.size,
    externalDeps: result.externalDeps.length,
    externalRuntime: externalRuntime.length,
    externalDev: externalDev.length,
    cycles: result.cycles.length,
    packageCycles: result.packageCycles,
    packagesInCycles: result.packagesInCycles || 0,
    docOnlyImports,
    highCycles: priorities.high,
    highCycleWeight: priorities.highWeight,
    mediumCycleWeight: priorities.mediumWeight,
    mediumCycles: priorities.medium,
    lowCycles: priorities.low,
    lowCycleLabel: lowCycleLabel(result.cycleReports),
    typeOnlyCycles: result.typeOnlyReports.length,
    typeOnlyEdges: result.typeOnlyEdges.length,
    inferredTypeOnlyEdges: result.typeOnlyEdges.filter((edge) => edge.reason === "inferred").length,
    deferredCycles: result.deferredReports.length,
    deferredEdges: result.deferredEdges.length,
    orphanFiles: orphans.length,
    hubs,
    hubPackages,
  };

  result.summary = buildSummary(result);

  const softNotes = [];
  if (result.typeOnlyReports.length > 0) softNotes.push(`${result.typeOnlyReports.length} type-only cycle(s)`);
  if (result.deferredReports.length > 0) softNotes.push(`${result.deferredReports.length} deferred cycle(s)`);
  const typeOnlyNote = softNotes.length > 0 ? ` (${softNotes.join(", ")} not counted)` : "";
  if (result.cycles.length > 0) {
    warn(`Dependency graph: ${result.cycles.length} circular dependency cycle(s) detected${typeOnlyNote}`);
  } else {
    info(`Dependency graph: ${totalImports} edges across ${codeFiles.length} files, no cycles${typeOnlyNote}`);
  }

  return result;
}

/**
 * Split external packages into runtime dependencies and development tooling.
 * A package declared in `devDependencies` is development tooling. One declared in
 * `dependencies`, `optionalDependencies`, or `peerDependencies` is runtime. An undeclared
 * package is runtime when a product file (not a test, example, or build script) imports it,
 * and development tooling when only tests or examples import it. Python, Go, Java, and C#
 * have no package.json, so that import split is the whole decision.
 */
async function splitExternalDeps(result, repoRoot) {
  const raw = await readFileSafe(path.join(repoRoot, "package.json"));
  let pkg = null;
  try { pkg = raw ? JSON.parse(raw) : null; } catch { pkg = null; }

  const declaredRuntime = new Set(pkg ? [
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.optionalDependencies || {}),
    ...Object.keys(pkg.peerDependencies || {}),
  ] : []);
  const declaredDev = new Set(pkg ? Object.keys(pkg.devDependencies || {}) : []);

  const productImports = new Set();
  for (const node of result.nodes) {
    if (isNonProductPath(node.file || node.key) || isBuildScript(node.file || node.key)) continue;
    for (const name of node.externalImports || []) productImports.add(name);
  }

  const runtime = [];
  const dev = [];
  for (const name of result.externalDeps) {
    if (declaredRuntime.has(name)) runtime.push(name);
    else if (declaredDev.has(name)) dev.push(name);
    else if (productImports.has(name)) runtime.push(name);
    else dev.push(name);
  }
  return { runtime, dev };
}

function isBuildScript(file) {
  const base = String(file || "").replace(/\\/g, "/").split("/").pop() || "";
  return /^build([-_.]|$)/i.test(base) || /\.config\.[cm]?[jt]s$/i.test(base);
}

/**
 * Package-level (Java) and namespace-level (C#) cycles, one entry per strongly connected
 * group of packages (every package in the group reaches every other). Listing each
 * elementary loop gave 50 overlapping variants of one knot (terrakube); a group is
 * reported once with its members, its shortest loop (`path`), and the two-way pairs in
 * it. A node is one package in one source root or project. When two nodes share a name,
 * the source root or project is added: `com.example (core/src/main/java)`.
 * `links` count the class-level imports behind each step of `path`.
 */
export function detectPackageCycles(adjacency, packageOfKey) {
  if (!packageOfKey || packageOfKey.size === 0) return [];
  const pkgAdj = new Map();
  const linkCount = new Map();
  const labels = new Map();
  const labelUse = new Map();
  for (const info of packageOfKey.values()) {
    if (labels.has(info.id)) continue;
    labels.set(info.id, info);
    labelUse.set(info.label, (labelUse.get(info.label) || 0) + 1);
    pkgAdj.set(info.id, new Set());
  }
  for (const [from, deps] of adjacency) {
    const a = packageOfKey.get(from);
    if (!a) continue;
    for (const to of deps) {
      const b = packageOfKey.get(to);
      if (!b || b.id === a.id) continue;
      pkgAdj.get(a.id).add(b.id);
      const id = `${a.id}->${b.id}`;
      linkCount.set(id, (linkCount.get(id) || 0) + 1);
    }
  }
  // A package name shared by a test source root and a product root (`src/test/java` and
  // `src/main/java`) keeps the bare name for the single product node.
  const productUse = new Map();
  for (const info of labels.values()) {
    if (!isNonProductPath(`${info.scope}/x`)) productUse.set(info.label, (productUse.get(info.label) || 0) + 1);
  }
  const display = (id) => {
    const info = labels.get(id);
    if (labelUse.get(info.label) <= 1 || !info.scope) return info.label;
    if (productUse.get(info.label) === 1 && !isNonProductPath(`${info.scope}/x`)) return info.label;
    return `${info.label} (${info.scope})`;
  };
  const nameOf = (id) => labels.get(id).label;
  const sortedAdj = new Map();
  for (const id of [...pkgAdj.keys()].sort()) sortedAdj.set(id, [...pkgAdj.get(id)].sort());

  const groups = stronglyConnectedComponents(sortedAdj).filter((group) => group.length >= 2);
  const out = groups.map((members) => {
    const memberSet = new Set(members);
    const ids = shortestCycleWithin(memberSet, sortedAdj);
    const links = [];
    for (let i = 0; i + 1 < ids.length; i += 1) links.push(linkCount.get(`${ids[i]}->${ids[i + 1]}`) || 0);
    const pairs = [];
    for (const a of members) {
      for (const b of sortedAdj.get(a)) {
        if (a < b && memberSet.has(b) && sortedAdj.get(b).includes(a)) {
          pairs.push({ a: display(a), b: display(b), ab: linkCount.get(`${a}->${b}`) || 0, ba: linkCount.get(`${b}->${a}`) || 0 });
        }
      }
    }
    pairs.sort((x, y) => (y.ab + y.ba) - (x.ab + x.ba) || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
    const lang = members[0].split(":")[0];
    return {
      path: ids.map(display),
      lang,
      links,
      members: members.map(display).sort(),
      pairs,
      shape: groupShape(members, sortedAdj, nameOf),
    };
  });
  const rank = { high: 0, medium: 1, low: 2 };
  out.sort((x, y) => rank[x.shape.priority] - rank[y.shape.priority]
    || y.members.length - x.members.length
    || x.members[0].localeCompare(y.members[0]));
  return out;
}

/** Tarjan's strongly connected components, iterative. Members of each group are sorted. */
function stronglyConnectedComponents(adj) {
  let counter = 0;
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const groups = [];
  for (const start of adj.keys()) {
    if (index.has(start)) continue;
    const work = [{ node: start, next: 0 }];
    index.set(start, counter);
    low.set(start, counter);
    counter += 1;
    stack.push(start);
    onStack.add(start);
    while (work.length > 0) {
      const frame = work[work.length - 1];
      const neighbors = adj.get(frame.node) || [];
      if (frame.next < neighbors.length) {
        const next = neighbors[frame.next++];
        if (!adj.has(next)) continue;
        if (!index.has(next)) {
          index.set(next, counter);
          low.set(next, counter);
          counter += 1;
          stack.push(next);
          onStack.add(next);
          work.push({ node: next, next: 0 });
        } else if (onStack.has(next)) {
          low.set(frame.node, Math.min(low.get(frame.node), index.get(next)));
        }
        continue;
      }
      work.pop();
      if (work.length > 0) {
        const parent = work[work.length - 1].node;
        low.set(parent, Math.min(low.get(parent), low.get(frame.node)));
      }
      if (low.get(frame.node) === index.get(frame.node)) {
        const group = [];
        let member;
        do {
          member = stack.pop();
          onStack.delete(member);
          group.push(member);
        } while (member !== frame.node);
        groups.push(group.sort());
      }
    }
  }
  return groups;
}

/** The shortest loop inside a group (breadth-first from each member, first in sort order wins ties). */
function shortestCycleWithin(memberSet, adj) {
  let best = null;
  for (const start of [...memberSet].sort()) {
    const prev = new Map([[start, null]]);
    const queue = [start];
    let found = null;
    for (let head = 0; head < queue.length && !found; head += 1) {
      const node = queue[head];
      for (const next of adj.get(node) || []) {
        if (!memberSet.has(next)) continue;
        if (next === start) {
          found = node;
          break;
        }
        if (!prev.has(next)) {
          prev.set(next, node);
          queue.push(next);
        }
      }
    }
    if (!found) continue;
    const path = [];
    for (let node = found; node !== null; node = prev.get(node)) path.push(node);
    path.reverse();
    path.push(start);
    if (!best || path.length < best.length) best = path;
    if (best.length === 3) break;
  }
  return best || [...memberSet];
}

const containsPackage = (parent, child) => parent === child || child.startsWith(`${parent}.`);

/**
 * Shape of a strongly connected group, for its priority:
 * - two packages, one inside the other: parent/child (Low)
 * - a parent package plus sub-packages that only loop through the parent, each one
 *   directly with it and no imports between the sub-packages: parent/child pairs (Low)
 * - a loop through a parent package that contains every member: Medium, unless the
 *   sub-packages also form a large loop without the parent (then that decides)
 * - three or more otherwise unrelated packages: High
 * - two sibling packages: Medium
 */
function groupShape(members, adj, nameOf) {
  const names = [...new Set(members.map(nameOf))];
  const parent = names.find((candidate) => names.every((child) => containsPackage(candidate, child)));
  if (parent && names.length <= 2) return { priority: "low", kind: "package-parent-child", parent, size: members.length };
  if (parent) {
    const rest = members.filter((id) => nameOf(id) !== parent);
    const restSet = new Set(rest);
    const restAdj = new Map(rest.map((id) => [id, (adj.get(id) || []).filter((to) => restSet.has(to))]));
    const restEdges = [...restAdj.values()].some((list) => list.length > 0);
    if (!restEdges) return { priority: "low", kind: "package-parent-star", parent, size: members.length, pairs: rest.length };
    const inner = stronglyConnectedComponents(restAdj).filter((group) => group.length >= 2);
    for (const group of inner) {
      const shape = groupShape(group, adj, nameOf);
      if (shape.priority === "high") return { ...shape, size: members.length, through: parent };
    }
    return { priority: "medium", kind: "package-parent", parent, size: members.length };
  }
  if (names.length >= 3) return { priority: "high", kind: "multi-package", size: members.length };
  return { priority: "medium", kind: "package", size: members.length };
}

/**
 * Priority for a package / namespace cycle or strongly connected group.
 * - Parent/child: two packages, one inside the other (`com.example` ↔
 *   `com.example.internal`, `Polly` ↔ `Polly.Retry`). API ↔ implementation packages and
 *   .NET extension methods in the root namespace look like this. Priority: Low; verify.
 * - Parent/child pairs: a parent package with several sub-packages, each looping only
 *   with the parent. Priority: Low; verify.
 * - Through a parent: three or more packages, one of which contains all the others
 *   (`gson` → `gson.internal` → `gson.reflect` → `gson`). Priority: Medium; review.
 * - Three or more packages otherwise: a large multi-package cycle. Priority: High refactor.
 * - Two sibling packages: a small cycle. Priority: Medium; review.
 */
export function classifyPackageCycle(cycle) {
  const nodes = cycle.path.length > 1 && cycle.path[0] === cycle.path[cycle.path.length - 1] ? cycle.path.slice(0, -1) : cycle.path;
  const memberList = Array.isArray(cycle.members) && cycle.members.length > 0 ? cycle.members : nodes;
  const names = [...new Set(memberList.map((node) => String(node).replace(/ \(.*\)$/, "")))];
  const unit = cycle.lang === "csharp" ? "namespace" : "package";
  const language = cycle.lang === "csharp" ? "C#" : "Java";
  const base = { path: cycle.path, links: cycle.links, lang: cycle.lang };
  if (Array.isArray(cycle.members) && cycle.members.length > 0) {
    base.members = cycle.members;
    base.pairs = cycle.pairs || [];
  }
  const shape = cycle.shape || (() => {
    const parent = names.find((candidate) => names.every((child) => containsPackage(candidate, child)));
    if (parent && names.length === 2) return { priority: "low", kind: "package-parent-child", parent };
    if (parent) return { priority: "medium", kind: "package-parent", parent };
    if (new Set(memberList).size >= 3) return { priority: "high", kind: "multi-package" };
    return { priority: "medium", kind: "package" };
  })();
  if (shape.kind === "package-parent-child") {
    const label = `parent/child ${unit} cycle, common in ${language}; verify`;
    return { ...base, priority: "low", kind: "package-parent-child", label, priorityLine: priorityLine("low", label) };
  }
  if (shape.kind === "package-parent-star") {
    const label = `parent/child ${unit} pairs around \`${shape.parent}\` (${shape.pairs} sub-${unit}s, no loop between them), common in ${language}; verify`;
    return { ...base, priority: "low", kind: "package-parent-star", label, priorityLine: priorityLine("low", label) };
  }
  if (shape.kind === "package-parent") {
    const label = `cycle through parent ${unit} \`${shape.parent}\`; review`;
    return { ...base, priority: "medium", kind: "package-parent", label, priorityLine: priorityLine("medium", label) };
  }
  if (shape.kind === "multi-package") {
    return { ...base, priority: "high", kind: "multi-package", label: `large multi-${unit} cycle`, priorityLine: priorityLine("high") };
  }
  const label = `small ${unit} cycle; review`;
  return { ...base, priority: "medium", kind: "package", label, priorityLine: priorityLine("medium", label) };
}

/**
 * Detect all cycles in a directed graph using DFS with 3-color marking.
 * Returns an array of cycle paths (each path ends where it started).
 */
function detectCycles(adjacency) {
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map();
  const parent = new Map();
  const cycles = [];

  for (const node of adjacency.keys()) {
    color.set(node, WHITE);
  }

  for (const startNode of adjacency.keys()) {
    if (color.get(startNode) !== WHITE) continue;

    // Iterative DFS
    const stack = [{ node: startNode, neighbors: [...(adjacency.get(startNode) || [])], idx: 0 }];
    color.set(startNode, GRAY);
    parent.set(startNode, null);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];

      if (frame.idx >= frame.neighbors.length) {
        // All neighbors processed — mark black and backtrack
        color.set(frame.node, BLACK);
        stack.pop();
        continue;
      }

      const neighbor = frame.neighbors[frame.idx++];

      if (color.get(neighbor) === GRAY) {
        // Back edge → cycle found. Reconstruct the cycle path.
        const cyclePath = [neighbor];
        for (let i = stack.length - 1; i >= 0; i--) {
          cyclePath.push(stack[i].node);
          if (stack[i].node === neighbor) break;
        }
        cyclePath.reverse();
        // Only keep reasonably short cycles to avoid noise
        if (cyclePath.length <= 20) {
          cycles.push(cyclePath);
        }
        // Cap cycles to prevent runaway in huge graphs
        if (cycles.length >= 50) return cycles;
      } else if (color.get(neighbor) === WHITE) {
        color.set(neighbor, GRAY);
        parent.set(neighbor, frame.node);
        stack.push({ node: neighbor, neighbors: [...(adjacency.get(neighbor) || [])], idx: 0 });
      }
    }
  }

  return cycles;
}

function buildSummary(result) {
  const parts = [
    `${result.stats.totalFiles} files`,
    `${result.stats.totalEdges} imports`,
    `${result.stats.externalDeps} external packages`,
  ];
  if (result.stats.cycles > 0) {
    parts.push(`⚠️ ${result.stats.cycles} circular dependency cycle(s)`);
  } else {
    parts.push(result.coverage?.status === "partial"
      ? "✓ no circular dependencies among analyzed files"
      : "✓ no circular dependencies");
  }
  if (result.stats.typeOnlyCycles > 0) {
    parts.push(`${result.stats.typeOnlyCycles} type-only cycle(s), not runtime`);
  }
  if (result.stats.deferredCycles > 0) {
    parts.push(`${result.stats.deferredCycles} deferred cycle(s), not load-time`);
  }
  if (result.coverage?.status === "partial") {
    parts.push(`partial coverage: ${result.coverage.analyzedBase} of ${result.coverage.totalBase} source files`);
  }
  if (result.stats.orphanFiles > 0) {
    parts.push(`${result.stats.orphanFiles} orphan file(s)`);
  }
  return parts.join(" · ");
}
