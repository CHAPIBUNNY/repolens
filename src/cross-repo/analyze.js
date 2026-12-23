import fs from "node:fs/promises";
import path from "node:path";
import { analyzeComplexity, computeCodeHealth } from "../analyzers/complexity-analyzer.js";
import { analyzeJSDoc } from "../analyzers/jsdoc-analyzer.js";
import { analyzeSecurityPatterns } from "../analyzers/security-patterns.js";
import { analyzeDependencyGraph } from "../analyzers/dependency-graph.js";
import { loadConfig } from "../core/config.js";
import { detectRepoLanguages } from "../core/languages.js";
import { scanRepo } from "../core/scan.js";
import { detectProjectName } from "../utils/project-name.js";
import { isInsideRoot } from "../utils/safe-path.js";
import { sanitizeSecrets } from "../utils/secrets.js";
import { matchLocalRef, readRepoManifests } from "./manifests.js";
import { resolveRepoList } from "./paths.js";

export const CROSS_REPO_SCHEMA = "repolens.cross-repo.v1";
export const CROSS_REPO_SCHEMA_VERSION = 1;

function sortedUnique(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
}

function displayPath(root, cwd) {
  const rel = path.relative(cwd, root);
  if (!rel) return ".";
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) return rel.replace(/\\/g, "/");
  return root;
}

async function configForRepo(root) {
  const configPath = path.join(root, ".repolens.yml");
  const contained = await configInsideRepo(root);
  if (!contained) return detectedConfig(root, configPath);
  const cfg = await loadConfig(contained);
  cfg.__repoRoot = root;
  cfg.ai = { ...(cfg.ai || {}), enabled: false, mode: "off" };
  return cfg;
}

async function detectedConfig(root, configPath) {
  const detected = await detectRepoLanguages(root);
  return {
    configVersion: 1,
    project: { name: detectProjectName(root, "repository") },
    publishers: ["markdown"],
    scan: {
      include: detected.include,
      ignore: [
        "**/node_modules/**",
        "**/dist/**",
        "**/build/**",
        "**/.git/**",
        "**/vendor/**",
        "**/target/**",
        "**/__pycache__/**",
        "**/.venv/**",
      ],
    },
    module_roots: detected.moduleRoots,
    outputs: {
      pages: [
        { key: "system_overview", title: "System Overview" },
        { key: "module_catalog", title: "Module Catalog" },
      ],
    },
    ai: { enabled: false, mode: "off" },
    __repoRoot: root,
    __configPath: configPath,
  };
}

function fileForCycleKey(graph, key) {
  const node = (graph?.nodes || []).find((entry) => entry.key === key);
  return node?.file || key;
}

function citedCycles(graph) {
  return (graph?.cycles || [])
    .filter(Array.isArray)
    .map((cycle) => cycle.map((entry) => String(fileForCycleKey(graph, entry))));
}

function cycleCitations(graph) {
  return citedCycles(graph)
    .filter((files) => files.length > 0)
    .map((files) => ({ kind: "cycle", files }));
}

async function fileInsideRepo(root, rel) {
  try {
    const realRoot = await fs.realpath(root);
    const realFile = await fs.realpath(path.join(root, rel));
    return isInsideRoot(realRoot, realFile);
  } catch {
    return false;
  }
}

async function configInsideRepo(root) {
  const configPath = path.join(root, ".repolens.yml");
  try {
    const realRoot = await fs.realpath(root);
    const realConfig = await fs.realpath(configPath);
    if (!isInsideRoot(realRoot, realConfig)) return null;
    return realConfig;
  } catch {
    return null;
  }
}

async function scanOne(entry, cwd) {
  const cfg = await configForRepo(entry.root);
  const scan = await scanRepo(cfg);
  const files = scan._files || [];
  const graph = files.length
    ? await analyzeDependencyGraph(files, entry.root)
    : { cycles: [], externalDeps: [], stats: null, coverage: null };
  let health = { stats: { avgScore: null, totalFiles: 0 }, modules: [], hotspots: [] };
  if (files.length) {
    try {
      const complexity = await analyzeComplexity(files, entry.root);
      let jsdoc = null;
      let security = null;
      try { jsdoc = await analyzeJSDoc(files, entry.root); } catch { jsdoc = null; }
      try { security = await analyzeSecurityPatterns(files, entry.root); } catch { security = null; }
      health = computeCodeHealth(complexity, graph, jsdoc, security);
    } catch {
      health = { stats: { avgScore: null, totalFiles: 0 }, modules: [], hotspots: [] };
    }
  }
  const manifests = await readRepoManifests(entry.root);
  const packageJsonContained = await fileInsideRepo(entry.root, "package.json");
  const languages = sortedUnique([
    ...((scan.metadata?.languages && [...scan.metadata.languages]) || []),
  ]);
  const frameworks = packageJsonContained ? sortedUnique(scan.metadata?.frameworks || []) : [];
  const modules = (scan.modules || []).map((mod) => ({
    key: mod.key,
    fileCount: mod.fileCount || 0,
  })).sort((a, b) => String(a.key).localeCompare(String(b.key)));

  const hotspotFiles = (health.hotspots || [])
    .map((row) => row.file || row.module)
    .filter(Boolean)
    .slice(0, 8);

  return {
    id: displayPath(entry.root, cwd),
    path: displayPath(entry.root, cwd),
    root: entry.root,
    name: packageJsonContained
      ? (cfg.project?.name || detectProjectName(entry.root, "repository"))
      : (path.basename(entry.root) || "repository"),
    files: scan.filesCount || 0,
    modules,
    moduleCount: modules.length,
    languages,
    frameworks,
    packageNames: manifests.names,
    declaredDependencies: manifests.deps,
    pathRefs: manifests.pathRefs,
    externalDeps: sortedUnique(graph.externalDeps || []),
    cycles: citedCycles(graph),
    cycleCount: graph.coverage?.status === "unsupported" ? null : (graph.cycles || []).length,
    health: {
      avgScore: health.stats?.avgScore ?? null,
      filesAnalyzed: health.stats?.totalFiles || 0,
      hotspotFiles,
    },
    coverage: graph.coverage?.status || null,
    citations: [
      ...manifests.names.map((item) => ({ kind: "package", file: item.file, name: item.name })),
      ...cycleCitations(graph).map((item) => ({ ...item, repo: displayPath(entry.root, cwd) })),
      ...hotspotFiles.map((file) => ({ kind: "health", file })),
    ],
  };
}

function sharedPackageNames(repos) {
  const byName = new Map();
  for (const repo of repos) {
    for (const item of repo.packageNames) {
      const key = item.name;
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push({
        repo: repo.id,
        file: item.file,
        kind: item.kind,
        name: item.name,
      });
    }
  }
  const shared = [];
  for (const [name, hits] of [...byName.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const repos = sortedUnique(hits.map((hit) => hit.repo));
    if (repos.length < 2) continue;
    shared.push({ name, repositories: repos, citations: hits });
  }
  return shared;
}

function localReferences(repos) {
  const nameIndex = new Map();
  for (const repo of repos) {
    for (const item of repo.packageNames) {
      if (!nameIndex.has(item.name)) nameIndex.set(item.name, []);
      nameIndex.get(item.name).push(repo);
    }
  }

  const refs = [];
  const seen = new Set();
  const push = (row) => {
    const key = `${row.from}|${row.to}|${row.name}|${row.file}|${row.reason}`;
    if (seen.has(key)) return;
    seen.add(key);
    refs.push(row);
  };

  for (const repo of repos) {
    for (const dep of repo.declaredDependencies) {
      const owners = (nameIndex.get(dep.name) || []).filter((owner) => owner.root !== repo.root);
      for (const owner of owners) {
        push({
          from: repo.id,
          to: owner.id,
          name: dep.name,
          specifier: dep.specifier,
          file: dep.file,
          field: dep.field,
          reason: "declared-dependency",
        });
      }
    }
    for (const ref of repo.pathRefs) {
      const target = matchLocalRef(repo.root, ref.specifier, repos, ref.file);
      if (!target) continue;
      push({
        from: repo.id,
        to: target.id,
        name: ref.name,
        specifier: ref.specifier,
        file: ref.file,
        field: ref.field,
        reason: "local-path",
      });
    }
  }

  refs.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.name.localeCompare(b.name));
  return refs;
}

function overlappingBy(repos, pick) {
  const map = new Map();
  for (const repo of repos) {
    for (const value of pick(repo)) {
      if (!map.has(value)) map.set(value, []);
      map.get(value).push(repo.id);
    }
  }
  const rows = [];
  for (const [name, ids] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const repositories = sortedUnique(ids);
    if (repositories.length < 2) continue;
    rows.push({ name, repositories });
  }
  return rows;
}

function sanitizeValue(value) {
  if (typeof value === "string") return sanitizeSecrets(value);
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = sanitizeValue(item);
    return out;
  }
  return value;
}

function publicRepo(repo) {
  return {
    id: repo.id,
    path: repo.path,
    name: repo.name,
    files: repo.files,
    moduleCount: repo.moduleCount,
    modules: repo.modules,
    languages: repo.languages,
    frameworks: repo.frameworks,
    packageNames: repo.packageNames,
    declaredDependencies: repo.declaredDependencies.map((dep) => ({
      name: dep.name,
      specifier: dep.specifier,
      file: dep.file,
      field: dep.field,
    })),
    externalDeps: repo.externalDeps,
    cycleCount: repo.cycleCount,
    cycles: repo.cycles,
    health: repo.health,
    coverage: repo.coverage,
    citations: repo.citations,
  };
}

/**
 * Scan local repositories and report relationships that the manifests and
 * graphs actually contain. No model is called.
 */
export async function analyzeCrossRepo(rawPaths, options = {}) {
  const cwd = options.cwd || process.cwd();
  const resolved = await resolveRepoList(rawPaths, {
    baseDir: options.baseDir || cwd,
    containRoot: options.containRoot,
    max: options.max,
  });

  const repos = [];
  for (const entry of resolved) {
    repos.push(await scanOne(entry, cwd));
  }

  const totalFiles = repos.reduce((sum, repo) => sum + repo.files, 0);
  if (totalFiles === 0) {
    const err = new Error("0 files scanned across the listed repositories");
    err.code = "CROSS_REPO_EMPTY";
    throw err;
  }

  const report = {
    schema: CROSS_REPO_SCHEMA,
    schemaVersion: CROSS_REPO_SCHEMA_VERSION,
    repositories: repos.map(publicRepo),
    sharedPackages: sharedPackageNames(repos),
    localReferences: localReferences(repos),
    overlappingDependencies: overlappingBy(repos, (repo) => [
      ...repo.externalDeps,
      ...repo.declaredDependencies.map((dep) => dep.name),
    ]),
    overlappingTech: {
      languages: overlappingBy(repos, (repo) => repo.languages),
      frameworks: overlappingBy(repos, (repo) => repo.frameworks),
    },
    metrics: {
      repositoryCount: repos.length,
      files: totalFiles,
      modules: repos.reduce((sum, repo) => sum + repo.moduleCount, 0),
      cycles: repos.reduce((sum, repo) => sum + (typeof repo.cycleCount === "number" ? repo.cycleCount : 0), 0),
      cyclesUnanalyzed: repos.filter((repo) => repo.cycleCount == null).map((repo) => repo.id),
      health: repos.map((repo) => ({
        repo: repo.id,
        avgScore: repo.health.avgScore,
        filesAnalyzed: repo.health.filesAnalyzed,
        hotspotFiles: repo.health.hotspotFiles,
      })),
    },
  };

  return sanitizeValue(report);
}
