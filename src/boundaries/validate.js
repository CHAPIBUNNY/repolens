/**
 * Security boundary validation against the existing dependency graph.
 * Deterministic. No model is called. Edges are import facts, not runtime calls.
 */

import { layerForPath, pathMatchesAny } from "./match.js";

export const BOUNDARIES_SCHEMA = "repolens.boundaries.v1";

export function boundariesConfigured(config) {
  const boundaries = config?.boundaries;
  if (!boundaries || typeof boundaries !== "object" || Array.isArray(boundaries)) return false;
  const layers = Array.isArray(boundaries.layers) ? boundaries.layers : [];
  const sensitive = Array.isArray(boundaries.sensitive) ? boundaries.sensitive : [];
  return layers.length > 0 || sensitive.length > 0;
}

function nodeIndex(graph) {
  const byKey = new Map();
  for (const node of graph?.nodes || []) {
    if (node?.key) byKey.set(node.key, node);
  }
  return byKey;
}

function citePath(node, fallback) {
  const file = node?.file || node?.key || fallback || "";
  return String(file).replace(/\\/g, "/");
}

function collectEdges(graph) {
  const edges = [];
  const seen = new Set();
  const push = (edge, kind) => {
    if (!edge?.from || !edge?.to) return;
    const id = `${edge.from} -> ${edge.to} (${kind})`;
    if (seen.has(id)) return;
    seen.add(id);
    edges.push({ from: edge.from, to: edge.to, kind });
  };
  for (const edge of graph?.edges || []) push(edge, "runtime");
  for (const edge of graph?.typeOnlyEdges || []) push(edge, "type-only");
  for (const edge of graph?.deferredEdges || []) push(edge, "deferred");
  return edges;
}

function emptyReport(configured) {
  return {
    schema: BOUNDARIES_SCHEMA,
    schemaVersion: 1,
    configured,
    checkedEdges: 0,
    violationCount: 0,
    violations: [],
    layers: [],
    sensitive: [],
    coverage: null,
  };
}

function layerSummary(layers) {
  return (layers || []).map((layer) => ({
    name: layer.name,
    paths: [...(layer.paths || [])],
    may_import: layer.may_import ? [...layer.may_import] : undefined,
    may_not_import: layer.may_not_import ? [...layer.may_not_import] : undefined,
  }));
}

function sensitiveSummary(sensitive) {
  return (sensitive || []).map((entry) => ({
    name: entry.name,
    paths: [...(entry.paths || [])],
    allowed_importers: [...(entry.allowed_importers || [])],
  }));
}

function pushViolation(violations, item) {
  violations.push(item);
}

/**
 * Validate declared boundaries against a dependency graph.
 * When boundaries are not configured, the report is quiet: configured false,
 * no violations, and callers should not print a warning.
 */
export function validateBoundaries(graph, config) {
  if (!boundariesConfigured(config)) return emptyReport(false);

  const layers = Array.isArray(config.boundaries.layers) ? config.boundaries.layers : [];
  const sensitive = Array.isArray(config.boundaries.sensitive) ? config.boundaries.sensitive : [];
  const layerNames = new Set(layers.map((layer) => layer.name));
  const byKey = nodeIndex(graph);
  const edges = collectEdges(graph);
  const violations = [];

  for (const edge of edges) {
    const fromNode = byKey.get(edge.from);
    const toNode = byKey.get(edge.to);
    const source = citePath(fromNode, edge.from);
    const target = citePath(toNode, edge.to);
    const fromLayer = layerForPath(source, layers) || layerForPath(edge.from, layers);
    const toLayer = layerForPath(target, layers) || layerForPath(edge.to, layers);

    if (fromLayer && toLayer && fromLayer.name !== toLayer.name) {
      if (Array.isArray(fromLayer.may_import) && !fromLayer.may_import.includes(toLayer.name)) {
        pushViolation(violations, {
          rule: `layer:${fromLayer.name}:may_import`,
          kind: "layer",
          edgeKind: edge.kind,
          source,
          target,
          fromLayer: fromLayer.name,
          toLayer: toLayer.name,
          message: `${source} imports ${target}, but layer ${fromLayer.name} may only import ${fromLayer.may_import.join(", ") || "(none)"}`,
        });
      }
      if (Array.isArray(fromLayer.may_not_import) && fromLayer.may_not_import.includes(toLayer.name)) {
        pushViolation(violations, {
          rule: `layer:${fromLayer.name}:may_not_import:${toLayer.name}`,
          kind: "layer",
          edgeKind: edge.kind,
          source,
          target,
          fromLayer: fromLayer.name,
          toLayer: toLayer.name,
          message: `${source} imports ${target}, which layer ${fromLayer.name} may not import`,
        });
      }
    }

    for (const group of sensitive) {
      const targetSensitive = pathMatchesAny(target, group.paths) || pathMatchesAny(edge.to, group.paths);
      if (!targetSensitive) continue;
      const importerAllowed = pathMatchesAny(source, group.allowed_importers)
        || pathMatchesAny(edge.from, group.allowed_importers)
        || pathMatchesAny(source, group.paths)
        || pathMatchesAny(edge.from, group.paths);
      if (importerAllowed) continue;
      pushViolation(violations, {
        rule: `sensitive:${group.name}`,
        kind: "sensitive",
        edgeKind: edge.kind,
        source,
        target,
        message: `${source} imports sensitive path ${target} (rule ${group.name})`,
      });
    }
  }

  violations.sort((a, b) =>
    a.rule.localeCompare(b.rule)
    || a.source.localeCompare(b.source)
    || a.target.localeCompare(b.target)
  );

  return {
    schema: BOUNDARIES_SCHEMA,
    schemaVersion: 1,
    configured: true,
    checkedEdges: edges.length,
    violationCount: violations.length,
    violations,
    layers: layerSummary(layers),
    sensitive: sensitiveSummary(sensitive),
    coverage: graph?.coverage || null,
    unknownLayerRefs: unknownLayerRefs(layers, layerNames),
  };
}

function unknownLayerRefs(layers, layerNames) {
  const unknown = [];
  for (const layer of layers || []) {
    for (const field of ["may_import", "may_not_import"]) {
      for (const name of layer[field] || []) {
        if (!layerNames.has(name)) unknown.push({ layer: layer.name, field, name });
      }
    }
  }
  return unknown;
}

export async function validateRepositoryBoundaries(root, config) {
  const { scanRepo } = await import("../core/scan.js");
  const { analyzeDependencyGraph } = await import("../analyzers/dependency-graph.js");
  const scan = await scanRepo(config);
  if ((scan?.filesCount || 0) === 0) {
    const error = new Error("0 files scanned. boundaries cannot check an empty graph.");
    error.code = "BOUNDARIES_EMPTY";
    throw error;
  }
  const graph = await analyzeDependencyGraph(scan._files || [], root);
  const report = validateBoundaries(graph, config);
  report.filesScanned = scan.filesCount;
  return { scan, graph, report };
}
