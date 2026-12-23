import { coverageLine } from "../analyzers/language-coverage.js";
import { replaceLeadingAppGroup, replaceSlashGroups } from "../utils/route-params.js";
import { jvmModuleShortLabel } from "../core/jvm-modules.js";
import { pathHasKeyword, projectHasHttpApiEvidence, stripContainerSegments } from "../analyzers/domain-inference.js";

function sanitizeNodeId(value) {
  return value.replace(/[^a-zA-Z0-9_]/g, "_");
}

function normalizeLabel(value) {
  const withoutSrc = value.replace(/^src\//, "");
  return replaceSlashGroups(replaceLeadingAppGroup(withoutSrc)).replace(/\/+/g, "/");
}

function buildModuleGraph(modules, depGraph, http = false) {
  // Create nodes with module details
  const nodes = modules.map(mod => ({
    id: sanitizeNodeId(mod.key),
    key: mod.key,
    label: normalizeLabel(mod.key),
    // `api/src/main/java/io/acme/api/plugin` shows as `api/plugin`, so the plugin
    // packages of three Maven modules are not all just "plugin".
    shortLabel: jvmModuleShortLabel(mod.key),
    fileCount: mod.fileCount,
    category: categorizeModule(mod.key, http)
  }));

  const relationships = [];

  // Use real import edges from dependency graph when available
  if (depGraph && depGraph.edges && depGraph.edges.length > 0) {
    // Map file-level edges to module-level edges
    const moduleEdges = new Map(); // "sourceModule->targetModule" → count

    for (const edge of depGraph.edges) {
      const sourceModule = findModuleForFile(edge.from, modules);
      const targetModule = findModuleForFile(edge.to, modules);

      if (sourceModule && targetModule && sourceModule !== targetModule) {
        const edgeKey = `${sanitizeNodeId(sourceModule)}:${sanitizeNodeId(targetModule)}`;
        moduleEdges.set(edgeKey, (moduleEdges.get(edgeKey) || 0) + 1);
      }
    }

    for (const [edgeKey, count] of moduleEdges) {
      const [fromId, toId] = edgeKey.split(":");
      const sourceNode = nodes.find(n => n.id === fromId);
      const targetNode = nodes.find(n => n.id === toId);
      if (sourceNode && targetNode) {
        relationships.push({
          from: fromId,
          to: toId,
          type: targetNode.category === "test" ? "tests" : "imports",
          weight: count
        });
      }
    }
  } else {
    // Fallback: infer relationships based on common patterns
    for (const source of nodes) {
      for (const target of nodes) {
        if (source.id === target.id) continue;

        if (source.label === "bin" || source.label.startsWith("bin/")) {
          if (target.label.startsWith("src/")) {
            relationships.push({ from: source.id, to: target.id, type: "uses" });
          }
        }

        if (target.label.startsWith("src/core")) {
          if (source.label.startsWith("src/publishers") || 
              source.label.startsWith("src/renderers") ||
              source.label.startsWith("src/delivery")) {
            relationships.push({ from: source.id, to: target.id, type: "depends-on" });
          }
        }

        if (target.label.startsWith("src/utils")) {
          if (source.label.startsWith("src/") && source.label !== target.label) {
            relationships.push({ from: source.id, to: target.id, type: "uses" });
          }
        }

        if (source.label.startsWith("tests/") || source.label.startsWith("test/")) {
          if (!target.label.startsWith("tests/") && !target.label.startsWith("test/")) {
            relationships.push({ from: source.id, to: target.id, type: "tests" });
          }
        }
      }
    }
  }

  return { nodes, relationships };
}

/**
 * Find which module a file belongs to.
 * Edge keys from the dep graph are extensionless (e.g. "src/core/config")
 * while module keys may include extensions (e.g. "src/core/config.js").
 * We try both direct match and extension-stripped match.
 */
// Module keys are directories (`src/MediatR.Contracts`). Stripping any dot suffix
// treats `.Contracts` as a file extension and assigns `src/MediatR/*.cs` to that module.
const MODULE_KEY_SOURCE_EXT = /\.(js|jsx|ts|tsx|mjs|cjs|py|pyw|go|java|cs|rb|php|kt|kts|rs|swift|vue|svelte)$/i;

function moduleKeyStem(modKey) {
  return MODULE_KEY_SOURCE_EXT.test(modKey) ? modKey.replace(MODULE_KEY_SOURCE_EXT, "") : modKey;
}

function findModuleForFile(fileKey, modules) {
  const normalized = fileKey.replace(/\\/g, "/");
  const flat = modules.find((mod) => mod.flat) || modules.find((mod) => mod.key === "root");
  let bestMatch = null;
  for (const mod of modules) {
    const modKey = mod.key;
    if (flat && modKey === flat.key) continue;
    const stem = moduleKeyStem(modKey);
    // Direct match (with or without a source extension on the module key)
    if (normalized === modKey || normalized === stem) {
      return modKey;
    }
    // Prefix match: file is inside this module
    if (normalized.startsWith(modKey + "/") || normalized.startsWith(stem + "/")) {
      if (!bestMatch || modKey.length > bestMatch.length) {
        bestMatch = modKey;
      }
    }
  }
  if (!bestMatch && flat && !normalized.includes("/")) return flat.key;
  return bestMatch;
}

function categorizeModule(key, http = false) {
  // A JVM package module is categorized by its package, not by `src/main/java`
  // (`main` contains "ai") or the reverse-domain prefix.
  const jvmTyped = jvmModuleShortLabel(key) ? stripContainerSegments(key) || "main" : null;
  if (jvmTyped !== null && /^(test|tests|it|jmh|testFixtures|integrationTest)$/i.test(jvmTyped)) return "test";
  const normalized = (jvmTyped ?? key).toLowerCase();
  if (normalized.includes("test") || normalized.includes("spec")) return "test";
  if (normalized.includes("core") || normalized.includes("kernel")) return "core";
  if (normalized.includes("analyz") || normalized.includes("detect") || normalized.includes("inspect")) return "analyzer";
  if (normalized.includes("render") || normalized.includes("format") || normalized.includes("template")) return "renderer";
  if (normalized.includes("publish") || normalized.includes("output")) return "publisher";
  if (normalized.includes("deliver") || normalized.includes("dispatch")) return "delivery";
  if (normalized.includes("integrat") || normalized.includes("connect") || normalized.includes("adapter")) return "integration";
  if (normalized.includes("util") || normalized.includes("helper") || normalized.includes("lib") || normalized.includes("common")) return "util";
  if (normalized.includes("ai") || normalized.includes("llm") || normalized.includes("prompt")) return "ai";
  if (normalized.includes("doc") || normalized.includes("generate")) return "docs";
  if (normalized.includes("plugin") || normalized.includes("extension")) return "plugin";
  if (normalized.includes("config") || normalized.includes("setting")) return "config";
  if (normalized.includes("cli") || normalized.includes("bin") || normalized.includes("command")) return "cli";
  if (normalized.includes("api") || normalized.includes("endpoint")) {
    if (!http && pathHasKeyword(normalized, "api") && !pathHasKeyword(normalized, "endpoint")) return "public-api";
    return "api";
  }
  if (normalized.includes("component") || normalized.includes("ui")) return "ui";
  if (normalized.includes("page") || normalized.includes("route") || normalized.includes("view")) return "page";
  if (normalized.includes("store") || normalized.includes("state")) return "state";
  if (normalized.includes("middleware")) return "middleware";
  if (normalized.includes("service")) return "service";
  return "other";
}

function generateUnicodeArchitectureDiagram(nodes, relationships) {
  // Group nodes by category
  const categories = {
    cli: { icon: "🎯", label: "CLI Entry", nodes: [] },
    core: { icon: "⚙️", label: "Core Logic", nodes: [] },
    config: { icon: "🔧", label: "Configuration", nodes: [] },
    analyzer: { icon: "🔍", label: "Analysis", nodes: [] },
    ai: { icon: "🤖", label: "AI / ML", nodes: [] },
    docs: { icon: "📝", label: "Documentation", nodes: [] },
    renderer: { icon: "📋", label: "Rendering", nodes: [] },
    publisher: { icon: "📤", label: "Publishing", nodes: [] },
    delivery: { icon: "📬", label: "Delivery", nodes: [] },
    integration: { icon: "🔌", label: "Integration", nodes: [] },
    plugin: { icon: "🧩", label: "Plugins", nodes: [] },
    api: { icon: "🌐", label: "API Layer", nodes: [] },
    "public-api": { icon: "📦", label: "Public API", nodes: [] },
    ui: { icon: "🖼️", label: "UI Components", nodes: [] },
    page: { icon: "📄", label: "Pages / Routes", nodes: [] },
    state: { icon: "💾", label: "State Management", nodes: [] },
    middleware: { icon: "🔀", label: "Middleware", nodes: [] },
    service: { icon: "⚡", label: "Services", nodes: [] },
    util: { icon: "🛠️", label: "Utilities", nodes: [] },
    test: { icon: "✅", label: "Testing", nodes: [] },
    other: { icon: "📦", label: "Other", nodes: [] }
  };

  // Organize nodes by category
  for (const node of nodes) {
    const category = categories[node.category] || categories.other;
    category.nodes.push(node);
  }

  const lines = [];
  lines.push("```");
  lines.push("┌─────────────────────────────────────────────────────────────┐");
  lines.push("│              🏗️  SYSTEM ARCHITECTURE MAP                    │");
  lines.push("└─────────────────────────────────────────────────────────────┘");
  lines.push("");

  // Build dependency map for annotations
  const dependencyMap = new Map();
  for (const rel of relationships) {
    if (!dependencyMap.has(rel.from)) {
      dependencyMap.set(rel.from, []);
    }
    dependencyMap.get(rel.from).push({ to: rel.to, type: rel.type });
  }

  // Render each category with its nodes
  for (const [catKey, category] of Object.entries(categories)) {
    if (category.nodes.length === 0) continue;

    lines.push(`${category.icon}  ${category.label.toUpperCase()}`);
    lines.push("│");

    category.nodes.forEach((node, idx) => {
      const isLast = idx === category.nodes.length - 1;
      const prefix = isLast ? "└──" : "├──";
      const shortLabel = node.shortLabel || node.label.split('/').pop() || node.label;
      const fileInfo = `(${node.fileCount} file${node.fileCount !== 1 ? 's' : ''})`;
      
      lines.push(`${prefix} ${shortLabel} ${fileInfo}`);
      
      // Show dependencies for this node
      const deps = dependencyMap.get(node.id) || [];
      if (deps.length > 0) {
        const connector = isLast ? "    " : "│   ";
        deps.slice(0, 3).forEach((dep, depIdx) => {
          const depNode = nodes.find(n => n.id === dep.to);
          if (depNode) {
            const depLabel = depNode.shortLabel || depNode.label.split('/').pop() || depNode.label;
            const arrow = dep.type === "tests" ? "╌→" : "→";
            lines.push(`${connector}   ${arrow} ${depLabel}`);
          }
        });
        if (deps.length > 3) {
          lines.push(`${connector}   ... +${deps.length - 3} more`);
        }
      }
    });
    
    lines.push("│");
  }

  lines.push("");
  lines.push("Legend:");
  lines.push("  →  imports / depends on");
  lines.push("  ╌→ tests");
  lines.push("```");
  
  return lines.join("\n");
}

export function renderSystemMap(scan, config, depGraph) {
  const modules = (scan.modules || []).slice(0, 30); // Limit for readability
  
  if (modules.length === 0) {
    return [
      "# 🏗️ System Map",
      "",
      "> What is this? This page shows how different parts of your codebase connect and depend on each other.",
      "",
      "No modules detected. Configure `module_roots` in `.repolens.yml` to visualize your architecture.",
      ""
    ].join("\n");
  }

  const http = projectHasHttpApiEvidence({ frameworks: scan.metadata?.frameworks, api: scan.api });
  const { nodes, relationships } = buildModuleGraph(modules, depGraph, http);
  const architectureDiagram = generateUnicodeArchitectureDiagram(nodes, relationships);

  // Demo and publish build the same import graph, so "run full publish" was never the
  // fix. Say why there are no import edges instead.
  const sourceLabel = depGraph && depGraph.edges && depGraph.edges.length > 0
    ? "**Source:** Real import analysis"
    : depGraph?.coverage?.status === "unsupported"
      ? `**Source:** Heuristic inference from folder layout. ${coverageLine(depGraph.coverage, "import analysis")}`
      : "**Source:** Heuristic inference from folder layout. No import edges were found between modules.";

  // Build markdown output
  const lines = [
    "# 🏗️ System Map",
    "",
    "> What is this? This visual diagram shows how different parts of your codebase connect to each other. Arrows indicate dependencies (which modules use which).",
    "",
    `Showing: ${nodes.length} modules and ${relationships.length} relationships`,
    "",
    sourceLabel,
    "",
    "---",
    "",
    "## Architecture Diagram",
    "",
    architectureDiagram,
    ""
  ];

  // Add key connections summary when we have relationships
  if (relationships.length > 0) {
    lines.push("---", "", "## Key Connections", "");

    // weight is a file-edge count. Summing it and calling the total "modules"
    // reported MediatR.Contracts as imported by 178 modules in a 5-module repo.
    const inbound = new Map();
    const outbound = new Map();
    const addCount = (map, id, rel) => {
      const current = map.get(id) || { modules: 0, imports: 0 };
      current.modules += 1;
      current.imports += rel.weight || 1;
      map.set(id, current);
    };
    for (const rel of relationships) {
      addCount(inbound, rel.to, rel);
      addCount(outbound, rel.from, rel);
    }
    const countLabel = (count) => {
      const modules = `${count.modules} module${count.modules === 1 ? "" : "s"}`;
      const imports = `${count.imports} import${count.imports === 1 ? "" : "s"}`;
      return count.imports === count.modules ? modules : `${modules} (${imports})`;
    };

    const topDeps = [...inbound.entries()]
      .sort((a, b) => b[1].imports - a[1].imports || b[1].modules - a[1].modules)
      .slice(0, 5);

    if (topDeps.length > 0) {
      lines.push("**Most depended-on modules** (highest import count):", "");
      lines.push("| Module | Imported by |");
      lines.push("|--------|------------|");
      for (const [nodeId, count] of topDeps) {
        const node = nodes.find(n => n.id === nodeId);
        if (node) {
          lines.push(`| \`${node.label}\` | ${countLabel(count)} |`);
        }
      }
      lines.push("");
    }

    const topConsumers = [...outbound.entries()]
      .sort((a, b) => b[1].imports - a[1].imports || b[1].modules - a[1].modules)
      .slice(0, 5);

    if (topConsumers.length > 0) {
      lines.push("**Most dependent modules** (highest dependency count):", "");
      lines.push("| Module | Depends on |");
      lines.push("|--------|-----------|");
      for (const [nodeId, count] of topConsumers) {
        const node = nodes.find(n => n.id === nodeId);
        if (node) {
          lines.push(`| \`${node.label}\` | ${countLabel(count)} |`);
        }
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}