import { analyzeComplexity, computeCodeHealth } from "../analyzers/complexity-analyzer.js";
import { coverageLine } from "../analyzers/language-coverage.js";
import { analyzeDependencyGraph } from "../analyzers/dependency-graph.js";
import { analyzeJSDoc } from "../analyzers/jsdoc-analyzer.js";
import { analyzeSecurityPatterns } from "../analyzers/security-patterns.js";
import { importLooksLikeHttp, projectHasHttpApiEvidence } from "../analyzers/domain-inference.js";
import { describeOnboardingModule } from "../ai/generate-sections.js";
import { scanRepo } from "../core/scan.js";

function moduleForFile(file, modules) {
  const norm = String(file || "").replace(/\\/g, "/");
  let best = "";
  for (const mod of modules) {
    const key = String(mod.key || "");
    if (!key) continue;
    if (norm === key || norm.startsWith(`${key}/`)) {
      if (key.length > best.length) best = key;
    }
  }
  if (best) return best;
  if (!norm.includes("/")) {
    const flat = modules.find((mod) => mod.flat);
    if (flat?.key) return flat.key;
  }
  return undefined;
}

/**
 * Graph facts for grounded answers. File contents are not included.
 */
export function buildAskFacts(scan, graph, health) {
  const projectHttp = projectHasHttpApiEvidence({
    frameworks: scan?.metadata?.frameworks,
    api: scan?.api,
  });
  const moduleImportsHttp = (mod) => {
    const key = String(mod.key || "");
    return (graph?.nodes || []).some((node) => {
      const file = String(node.file || node.key || "").replace(/\\/g, "/");
      const inModule = file === key || file.startsWith(`${key}/`) || node.key === key;
      return inModule && (node.externalImports || []).some((name) => importLooksLikeHttp(name));
    });
  };
  const modules = (scan?.modules || []).map((mod) => ({
    key: mod.key,
    fileCount: mod.fileCount || 0,
    flat: Boolean(mod.flat),
    goPackage: Boolean(mod.goPackage),
    goMain: Boolean(mod.goMain),
    role: describeOnboardingModule(mod.key, { http: projectHttp || moduleImportsHttp(mod) }),
  }));
  const nodes = (graph?.nodes || []).map((node) => ({
    key: node.key,
    file: node.file || node.key,
    goPackage: Boolean(node.goPackage),
    goImportPath: node.goImportPath || null,
    imports: [...(node.imports || [])],
    importedBy: [...(node.importedBy || [])],
    externalImports: [...(node.externalImports || [])],
  }));
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const edges = (graph?.edges || []).map((edge) => ({
    from: edge.from,
    to: edge.to,
    fromFile: byKey.get(edge.from)?.file || edge.from,
    toFile: byKey.get(edge.to)?.file || edge.to,
  }));
  const cycles = (graph?.cycles || []).filter(Array.isArray).map((path) => ({
    path,
    edges: path.slice(0, -1).map((from, index) => `${from} -> ${path[index + 1]}`),
  }));
  const softSamples = [];
  for (const report of (graph?.typeOnlyReports || []).slice(0, 3)) {
    if (Array.isArray(report?.path)) softSamples.push({ kind: "type-only", path: report.path });
  }
  for (const report of (graph?.deferredReports || []).slice(0, 3)) {
    if (Array.isArray(report?.path)) softSamples.push({ kind: "deferred", path: report.path });
  }
  const healthRows = (health?.modules || [])
    .filter((row) => row && row.file)
    .map((row) => ({
      file: row.file,
      score: row.score,
      grade: row.grade,
      module: moduleForFile(row.file, modules),
    }))
    .sort((a, b) => a.score - b.score || String(a.file).localeCompare(String(b.file)));

  return {
    modules,
    nodes,
    edges,
    cycles,
    softCycles: {
      typeOnly: graph?.stats?.typeOnlyCycles || 0,
      deferred: graph?.stats?.deferredCycles || 0,
      samples: softSamples.slice(0, 4),
    },
    hubs: (graph?.stats?.hubs || []).map((hub) => ({
      key: hub.key,
      importedBy: hub.importedBy,
    })),
    hubPackages: (graph?.stats?.hubPackages || []).map((pkg) => ({
      name: pkg.name,
      dir: pkg.dir,
      importedBy: pkg.importedBy,
    })),
    typeOnlyEdges: (graph?.typeOnlyEdges || []).map((edge) => ({
      from: edge.from,
      to: edge.to,
      reason: edge.reason || "syntax",
    })),
    orphans: (graph?.orphanFiles || []).map((node) => ({
      key: node.key,
      file: node.file || node.key,
      module: moduleForFile(node.file || node.key, modules),
    })),
    health: healthRows,
    externalDeps: [...(graph?.externalDeps || [])],
    coverage: graph?.coverage || null,
    layoutDirs: [...(scan?.metadata?.layoutDirs || [])],
    moduleForFile: (file) => moduleForFile(file, modules),
  };
}

export async function loadRepositoryFacts(root, cfg) {
  const scan = await scanRepo(cfg);
  const files = scan._files || [];
  const graph = await analyzeDependencyGraph(files, root);
  let health = null;
  try {
    const complexity = await analyzeComplexity(files, root);
    let jsdoc = null;
    let security = null;
    try { jsdoc = await analyzeJSDoc(files, root); } catch { jsdoc = null; }
    try { security = await analyzeSecurityPatterns(files, root); } catch { security = null; }
    health = computeCodeHealth(complexity, graph, jsdoc, security);
  } catch {
    health = null;
  }
  return { scan, graph, facts: buildAskFacts(scan, graph, health) };
}

/** Facts sent to a model. Counts are capped. Source text is not present. */
export function factsForModel(facts) {
  return {
    modules: (facts.modules || []).slice(0, 40).map((mod) => ({
      key: mod.key,
      fileCount: mod.fileCount,
      goPackage: mod.goPackage,
      goMain: mod.goMain,
      role: mod.role,
    })),
    edges: (facts.edges || []).slice(0, 250).map((edge) => ({
      from: edge.from,
      to: edge.to,
      fromFile: edge.fromFile,
      toFile: edge.toFile,
    })),
    cycles: (facts.cycles || []).slice(0, 15).map((cycle) => ({
      path: cycle.path,
      edges: cycle.edges,
    })),
    typeOnlyCycles: facts.softCycles?.typeOnly || 0,
    deferredCycles: facts.softCycles?.deferred || 0,
    hubs: (facts.hubs || []).slice(0, 10),
    hubPackages: (facts.hubPackages || []).slice(0, 10),
    orphans: (facts.orphans || []).slice(0, 30).map((node) => ({
      file: node.file,
      module: node.module,
    })),
    health: (facts.health || []).slice(0, 15).map((row) => ({
      file: row.file,
      score: row.score,
      grade: row.grade,
      module: row.module,
    })),
    externalDeps: (facts.externalDeps || []).slice(0, 40),
    coverage: facts.coverage?.status
      ? { status: facts.coverage.status, summary: coverageLine(facts.coverage, "import analysis") }
      : null,
  };
}
