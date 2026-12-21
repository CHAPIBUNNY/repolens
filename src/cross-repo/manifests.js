import fs from "node:fs/promises";
import path from "node:path";
import { detectMonorepo } from "../analyzers/monorepo-detector.js";
import { isInsideRoot } from "../utils/safe-path.js";

const MAX_MANIFEST = 512 * 1024;

async function readText(file) {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > MAX_MANIFEST) return null;
    return await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
}

function addName(list, name, file, kind) {
  const value = typeof name === "string" ? name.trim() : "";
  if (!value || value.length > 214) return;
  if (/[\r\n\0]/.test(value)) return;
  list.push({ name: value, file, kind });
}

function addDep(list, name, specifier, file, field) {
  const value = typeof name === "string" ? name.trim() : "";
  if (!value || value.length > 214) return;
  list.push({
    name: value,
    specifier: specifier == null ? "" : String(specifier),
    file,
    field,
  });
}

function collectNpmDeps(pkg, file, deps) {
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    const block = pkg?.[field];
    if (!block || typeof block !== "object" || Array.isArray(block)) continue;
    for (const [name, specifier] of Object.entries(block)) {
      addDep(deps, name, specifier, file, field);
    }
  }
}

function parseTomlName(text, table) {
  const header = new RegExp(`^\\[${table}\\]\\s*$`, "m");
  const match = header.exec(text);
  if (!match) return null;
  const rest = text.slice(match.index + match[0].length);
  const next = rest.search(/^\s*\[/m);
  const body = next === -1 ? rest : rest.slice(0, next);
  const name = body.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
  return name ? name[1] : null;
}

function parseGoModule(text) {
  const match = String(text || "").match(/^\s*module\s+(\S+)/m);
  return match ? match[1] : null;
}

function parseGoReplaces(text, file, refs) {
  const lines = String(text || "").split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*replace\s+(\S+)(?:\s+\S+)?\s+=>\s+(\S+)/);
    if (!match) continue;
    const target = match[2];
    if (target.startsWith(".") || target.startsWith("/") || /^[A-Za-z]:[\\/]/.test(target)) {
      refs.push({ name: match[1], specifier: target, file, field: "replace" });
    }
  }
}

function parseCargoPathDeps(text, file, deps) {
  const lines = String(text || "").split(/\r?\n/);
  let inDeps = false;
  for (const line of lines) {
    if (/^\s*\[/.test(line)) {
      inDeps = /^\s*\[(?:dev-|build-)?dependencies(?:\.[^\]]+)?\]\s*$/.test(line)
        || /^\s*\[workspace\.dependencies\]\s*$/.test(line);
      continue;
    }
    if (!inDeps) continue;
    const named = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*\{([^}]*)\}/);
    if (named) {
      const pathMatch = named[2].match(/\bpath\s*=\s*["']([^"']+)["']/);
      addDep(deps, named[1], pathMatch ? pathMatch[1] : "", file, "dependencies");
      continue;
    }
    const simple = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*["']([^"']+)["']/);
    if (simple) addDep(deps, simple[1], simple[2], file, "dependencies");
  }
}

function parsePythonPathDeps(text, file, deps) {
  const poetry = /\[tool\.poetry\.dependencies\]([\s\S]*?)(?=\n\[|$)/.exec(text);
  if (poetry) {
    for (const line of poetry[1].split(/\r?\n/)) {
      const named = line.match(/^\s*([A-Za-z0-9_.-]+)\s*=\s*\{([^}]*)\}/);
      if (!named) continue;
      const pathMatch = named[2].match(/\bpath\s*=\s*["']([^"']+)["']/);
      addDep(deps, named[1], pathMatch ? pathMatch[1] : "", file, "tool.poetry.dependencies");
    }
  }
}

function localSpecifier(specifier) {
  const value = String(specifier || "").trim();
  if (!value) return null;
  if (value.startsWith("file:") || value.startsWith("link:") || value.startsWith("workspace:")) {
    return value.replace(/^(file:|link:|workspace:)/, "") || ".";
  }
  if (value.startsWith(".") || value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value)) {
    return value;
  }
  return null;
}

/**
 * Package names and declared dependencies from manifests in one repository.
 * Source files are not read. Missing or invalid manifests are skipped.
 */
export async function readRepoManifests(repoRoot) {
  const names = [];
  const deps = [];
  const pathRefs = [];

  const pkgRaw = await readText(path.join(repoRoot, "package.json"));
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw);
      addName(names, pkg.name, "package.json", "npm");
      collectNpmDeps(pkg, "package.json", deps);
    } catch {
      // invalid package.json
    }
  }

  try {
    const monorepo = await detectMonorepo(repoRoot, { quiet: true });
    for (const member of monorepo.packages || []) {
      const rel = String(member.path || "").replace(/\\/g, "/");
      if (!rel || rel.split("/").includes("..")) continue;
      const file = path.posix.join(rel, "package.json");
      const raw = await readText(path.join(repoRoot, rel, "package.json"));
      if (!raw) continue;
      try {
        const pkg = JSON.parse(raw);
        addName(names, pkg.name || member.name, file, "npm-workspace");
        collectNpmDeps(pkg, file, deps);
      } catch {
        // invalid workspace package.json
      }
    }
  } catch {
    // workspace detection is optional
  }

  const pyproject = await readText(path.join(repoRoot, "pyproject.toml"));
  if (pyproject) {
    addName(names, parseTomlName(pyproject, "project") || parseTomlName(pyproject, "tool.poetry"), "pyproject.toml", "python");
    parsePythonPathDeps(pyproject, "pyproject.toml", deps);
  }

  const gomod = await readText(path.join(repoRoot, "go.mod"));
  if (gomod) {
    addName(names, parseGoModule(gomod), "go.mod", "go");
    parseGoReplaces(gomod, "go.mod", pathRefs);
  }

  const cargo = await readText(path.join(repoRoot, "Cargo.toml"));
  if (cargo) {
    addName(names, parseTomlName(cargo, "package"), "Cargo.toml", "cargo");
    parseCargoPathDeps(cargo, "Cargo.toml", deps);
  }

  const composerRaw = await readText(path.join(repoRoot, "composer.json"));
  if (composerRaw) {
    try {
      const composer = JSON.parse(composerRaw);
      addName(names, composer.name, "composer.json", "composer");
      for (const field of ["require", "require-dev"]) {
        const block = composer[field];
        if (!block || typeof block !== "object") continue;
        for (const [name, specifier] of Object.entries(block)) {
          addDep(deps, name, specifier, "composer.json", field);
        }
      }
    } catch {
      // invalid composer.json
    }
  }

  for (const dep of deps) {
    const local = localSpecifier(dep.specifier);
    if (!local) continue;
    pathRefs.push({ ...dep, specifier: local });
  }

  return { names, deps, pathRefs };
}

/**
 * Resolve a local specifier from `fromRoot` and return the matching scanned
 * repository, if the resolved path sits inside one of them.
 */
export function matchLocalRef(fromRoot, specifier, repositories) {
  const local = localSpecifier(specifier) || String(specifier || "");
  if (!local || local.includes("\0")) return null;
  const resolved = path.resolve(fromRoot, local);
  for (const repo of repositories) {
    if (repo.root === fromRoot) continue;
    if (isInsideRoot(repo.root, resolved)) return repo;
  }
  return null;
}
