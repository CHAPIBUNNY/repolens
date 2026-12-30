// Renderers for v0.8.0 Extended Analysis documents:
//   - GraphQL Schema
//   - TypeScript Type Graph
//   - Dependency Graph
//   - Architecture Drift

import { coverageNotice } from "../analyzers/language-coverage.js";

function typeOnlyReasonLabel(reason) {
  if (reason === "inferred") return "inferred";
  if (reason === "jsdoc") return "jsdoc";
  if (reason === "deferred") return "deferred";
  return "syntax";
}

export function renderGraphQLSchema(graphqlResult) {
  if (!graphqlResult?.detected) {
    return [
      "# GraphQL Schema",
      "",
      "> No GraphQL schema was detected in this repository.",
      "",
      "RepoLens scans for `.graphql` and `.gql` schema files, inline SDL via tagged template literals (e.g. `gql\\`...\\``), resolver patterns, and popular GraphQL libraries including Apollo, Yoga, Nexus, Pothos, Mercurius, type-graphql, Relay, and urql.",
      "",
      "If your project uses GraphQL, ensure the relevant source directories are included in your `scan.include` configuration.",
      ""
    ].join("\n");
  }

  const lines = [];
  lines.push("# GraphQL Schema");
  lines.push("");
  lines.push(`> ${graphqlResult.summary}`);
  lines.push("");

  // Libraries
  if (graphqlResult.libraries.length > 0) {
    lines.push("## Libraries and Frameworks");
    lines.push("");
    lines.push("The following GraphQL libraries and frameworks were detected in the project dependencies:");
    lines.push("");
    lines.push("| Library | Status |");
    lines.push("|---------|--------|");
    for (const lib of graphqlResult.libraries) {
      lines.push(`| ${lib} | Detected |`);
    }
    lines.push("");
  }

  // Schema files
  if (graphqlResult.schemaFiles.length > 0) {
    lines.push("## Schema Files");
    lines.push("");
    lines.push(`${graphqlResult.schemaFiles.length} schema file${graphqlResult.schemaFiles.length === 1 ? " was" : "s were"} found containing GraphQL type definitions:`);
    lines.push("");
    for (const file of graphqlResult.schemaFiles) {
      lines.push(`- \`${file}\``);
    }
    lines.push("");
  }

  // Queries
  if (graphqlResult.queries.length > 0) {
    lines.push("## Queries");
    lines.push("");
    lines.push(`The schema defines **${graphqlResult.queries.length}** read operation${graphqlResult.queries.length === 1 ? "" : "s"} for fetching data:`);
    lines.push("");
    lines.push("| Query | Return Type | Source |");
    lines.push("|-------|-------------|--------|");
    for (const q of graphqlResult.queries) {
      lines.push(`| \`${q.name}\` | \`${q.type}\` | \`${q.source}\` |`);
    }
    lines.push("");
  }

  // Mutations
  if (graphqlResult.mutations.length > 0) {
    lines.push("## Mutations");
    lines.push("");
    lines.push(`The schema defines **${graphqlResult.mutations.length}** write operation${graphqlResult.mutations.length === 1 ? "" : "s"} for modifying data:`);
    lines.push("");
    lines.push("| Mutation | Return Type | Source |");
    lines.push("|----------|-------------|--------|");
    for (const m of graphqlResult.mutations) {
      lines.push(`| \`${m.name}\` | \`${m.type}\` | \`${m.source}\` |`);
    }
    lines.push("");
  }

  // Subscriptions
  if (graphqlResult.subscriptions.length > 0) {
    lines.push("## Subscriptions");
    lines.push("");
    lines.push(`**${graphqlResult.subscriptions.length}** real-time subscription${graphqlResult.subscriptions.length === 1 ? "" : "s"} for streaming data:`);
    lines.push("");
    lines.push("| Subscription | Return Type | Source |");
    lines.push("|--------------|-------------|--------|");
    for (const s of graphqlResult.subscriptions) {
      lines.push(`| \`${s.name}\` | \`${s.type}\` | \`${s.source}\` |`);
    }
    lines.push("");
  }

  // Object Types
  if (graphqlResult.types.length > 0) {
    lines.push("## Object Types");
    lines.push("");
    lines.push(`The schema defines **${graphqlResult.types.length}** object type${graphqlResult.types.length === 1 ? "" : "s"}, each representing a structured data entity:`);
    lines.push("");
    for (const t of graphqlResult.types) {
      const impl = t.implements?.length ? ` (implements ${t.implements.join(", ")})` : "";
      lines.push(`### \`${t.name}\`${impl}`);
      lines.push("");
      if (t.fields.length > 0) {
        lines.push("| Field | Type |");
        lines.push("|-------|------|");
        for (const f of t.fields) {
          lines.push(`| \`${f.name}\` | \`${f.type}\` |`);
        }
      }
      lines.push(`\n*Source: \`${t.source}\`*\n`);
    }
  }

  // Enums
  if (graphqlResult.enums.length > 0) {
    lines.push("## Enums");
    lines.push("");
    lines.push("Enumeration types constrain a field to a predefined set of values:");
    lines.push("");
    lines.push("| Enum | Values |");
    lines.push("|------|--------|");
    for (const e of graphqlResult.enums) {
      lines.push(`| \`${e.name}\` | ${e.values.map(v => `\`${v}\``).join(", ")} |`);
    }
    lines.push("");
  }

  // Input Types
  if (graphqlResult.inputs.length > 0) {
    lines.push("## Input Types");
    lines.push("");
    lines.push("Input types define the shape of arguments passed to mutations and queries:");
    lines.push("");
    for (const i of graphqlResult.inputs) {
      lines.push(`### \`${i.name}\``);
      lines.push("");
      if (i.fields.length > 0) {
        lines.push("| Field | Type |");
        lines.push("|-------|------|");
        for (const f of i.fields) {
          lines.push(`| \`${f.name}\` | \`${f.type}\` |`);
        }
      }
      lines.push("");
    }
  }

  // Interfaces
  if (graphqlResult.interfaces.length > 0) {
    lines.push("## Interfaces");
    lines.push("");
    lines.push("Interfaces define shared field contracts that object types must implement:");
    lines.push("");
    for (const iface of graphqlResult.interfaces) {
      lines.push(`### \`${iface.name}\``);
      lines.push("");
      if (iface.fields.length > 0) {
        lines.push("| Field | Type |");
        lines.push("|-------|------|");
        for (const f of iface.fields) {
          lines.push(`| \`${f.name}\` | \`${f.type}\` |`);
        }
      }
      lines.push("");
    }
  }

  // Unions
  if (graphqlResult.unions.length > 0) {
    lines.push("## Union Types");
    lines.push("");
    lines.push("Union types represent values that could be one of several object types:");
    lines.push("");
    lines.push("| Union | Possible Types |");
    lines.push("|-------|---------------|");
    for (const u of graphqlResult.unions) {
      lines.push(`| \`${u.name}\` | ${u.members.map(m => `\`${m}\``).join(", ")} |`);
    }
    lines.push("");
  }

  // Resolver Files
  if (graphqlResult.resolverFiles.length > 0) {
    lines.push("## Resolver Files");
    lines.push("");
    lines.push("These files contain resolver implementations that connect schema operations to data sources:");
    lines.push("");
    for (const file of graphqlResult.resolverFiles) {
      lines.push(`- \`${file}\``);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("*Generated by RepoLens extended analysis. Schema detection is based on static analysis of source files and may not capture runtime-only definitions.*");
  lines.push("");

  return lines.join("\n");
}

export function renderTypeGraph(tsResult) {
  if (!tsResult?.detected) {
    return [
      "# TypeScript Type Graph",
      "",
      "> No TypeScript files were in this scan, so there is no type graph.",
      "",
      "RepoLens reads `.ts` and `.tsx` files when they are part of the scanned tree. A repository written in another language does not get a type graph. That is not a `scan.include` mistake.",
      ""
    ].join("\n");
  }

  const lines = [];
  lines.push("# TypeScript Type Graph");
  lines.push("");
  lines.push(`> ${tsResult.summary}`);
  lines.push("");
  lines.push("This document maps the type system of the project, showing how interfaces, classes, and type aliases relate to one another. Understanding these relationships helps navigate the codebase and identify coupling between modules.");
  lines.push("");

  // Interfaces
  if (tsResult.interfaces.length > 0) {
    lines.push("## Interfaces");
    lines.push("");
    lines.push(`**${tsResult.interfaces.length}** interface${tsResult.interfaces.length === 1 ? "" : "s"} define the data contracts used across the application:`);
    lines.push("");
    lines.push("| Interface | Extends | Source |");
    lines.push("|-----------|---------|--------|");
    for (const iface of tsResult.interfaces) {
      const ext = iface.extends.length > 0 ? iface.extends.join(", ") : "—";
      lines.push(`| \`${iface.name}\` | ${ext} | \`${iface.source}\` |`);
    }
    lines.push("");
  }

  // Classes
  if (tsResult.classes.length > 0) {
    lines.push("## Classes");
    lines.push("");
    lines.push(`**${tsResult.classes.length}** class${tsResult.classes.length === 1 ? "" : "es"} provide concrete implementations:`);
    lines.push("");
    lines.push("| Class | Extends | Implements | Source |");
    lines.push("|-------|---------|------------|--------|");
    for (const cls of tsResult.classes) {
      const ext = cls.extends || "—";
      const impl = cls.implements.length > 0 ? cls.implements.join(", ") : "—";
      lines.push(`| \`${cls.name}\` | ${ext} | ${impl} | \`${cls.source}\` |`);
    }
    lines.push("");
  }

  // Type Aliases
  if (tsResult.typeAliases.length > 0) {
    lines.push("## Type Aliases");
    lines.push("");
    lines.push(`**${tsResult.typeAliases.length}** type alias${tsResult.typeAliases.length === 1 ? "" : "es"} define computed or composite types:`);
    lines.push("");
    lines.push("| Type | References | Source |");
    lines.push("|------|------------|--------|");
    for (const t of tsResult.typeAliases) {
      const refs = t.refs.length > 0 ? t.refs.join(", ") : "—";
      lines.push(`| \`${t.name}\` | ${refs} | \`${t.source}\` |`);
    }
    lines.push("");
  }

  // Enums
  if (tsResult.enums.length > 0) {
    lines.push("## Enums");
    lines.push("");
    lines.push(`**${tsResult.enums.length}** enum${tsResult.enums.length === 1 ? "" : "s"} define named constant sets:`);
    lines.push("");
    lines.push("| Enum | Source |");
    lines.push("|------|--------|");
    for (const e of tsResult.enums) {
      lines.push(`| \`${e.name}\` | \`${e.source}\` |`);
    }
    lines.push("");
  }

  // Relationship Graph (Unicode)
  if (tsResult.relationships.length > 0) {
    lines.push("## Type Relationships");
    lines.push("");
    lines.push("The following diagram shows inheritance, implementation, and reference relationships between types:");
    lines.push("");
    lines.push("```");
    const byFrom = new Map();
    for (const rel of tsResult.relationships) {
      if (!byFrom.has(rel.from)) byFrom.set(rel.from, []);
      byFrom.get(rel.from).push(rel);
    }
    for (const [from, rels] of byFrom) {
      lines.push(`${from}`);
      for (let i = 0; i < rels.length; i++) {
        const connector = i === rels.length - 1 ? "└──" : "├──";
        const arrow = rels[i].type === "extends" ? "extends" :
                      rels[i].type === "implements" ? "implements" :
                      rels[i].type === "references" ? "uses" : rels[i].type;
        lines.push(`  ${connector} ${arrow} → ${rels[i].to}`);
      }
    }
    lines.push("```");
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("*Generated by RepoLens static analysis. Type detection uses regex-based parsing and may not capture all advanced TypeScript patterns.*");
  lines.push("");

  return lines.join("\n");
}

export function renderDependencyGraph(depResult) {
  const coverageLines = coverageNotice(depResult?.coverage, "import analysis");
  if (!depResult?.nodes?.length && depResult?.coverage?.status === "unsupported") {
    return ["# Dependency Graph", "", ...coverageLines].join("\n");
  }
  if (!depResult?.nodes?.length) {
    return [
      "# Dependency Graph",
      "",
      "> No source files were found to analyze for import dependencies.",
      "",
      "Ensure your `scan.include` patterns cover the relevant source directories.",
      ""
    ].join("\n");
  }

  const lines = [];
  lines.push("# Dependency Graph");
  lines.push("");
  lines.push(`> ${depResult.summary}`);
  lines.push("");
  lines.push(...coverageLines);
  lines.push("This document maps every import relationship in the codebase, identifies the most-connected modules, and flags circular dependencies that may complicate refactoring or increase build times.");
  lines.push("");

  // Stats overview
  const s = depResult.stats;
  lines.push("## Overview");
  lines.push("");
  lines.push(`| Metric | Value |`);
  lines.push(`|--------|-------|`);
  lines.push(`| Source files | ${s.totalFiles} |`);
  const edgeValue = s.goPackageEdges > 0 && s.goPackageEdges === s.totalEdges
    ? `${s.totalEdges} (one per Go package import, not per file)`
    : (s.goPackageEdges > 0 ? `${s.totalEdges} (includes ${s.goPackageEdges} Go package imports)` : `${s.totalEdges}`);
  lines.push(`| Import edges | ${edgeValue} |`);
  if (Array.isArray(depResult.externalDev) && depResult.externalDev.length > 0) {
    lines.push(`| External packages | ${s.externalDeps} (${depResult.externalRuntime.length} runtime, ${depResult.externalDev.length} dev/test tooling) |`);
  } else {
    lines.push(`| External packages | ${s.externalDeps} |`);
  }
  lines.push(`| Circular dependencies | ${s.cycles} |`);
  if (s.typeOnlyCycles > 0) lines.push(`| Type-only cycles (not runtime, not counted) | ${s.typeOnlyCycles} |`);
  if (s.typeOnlyEdges > 0) lines.push(`| Type-only imports (not import edges) | ${s.typeOnlyEdges} |`);
  if (s.deferredCycles > 0) lines.push(`| Deferred import cycles (not load-time, not counted) | ${s.deferredCycles} |`);
  if (s.deferredEdges > 0) lines.push(`| Deferred imports (not import edges) | ${s.deferredEdges} |`);
  if (s.docOnlyImports > 0) lines.push(`| Java imports used only in Javadoc or unused (not import edges) | ${s.docOnlyImports} |`);
  lines.push(`| Orphan files (no imports or importers) | ${s.orphanFiles} |`);
  lines.push("");

  // Hub modules (most imported)
  if (s.hubs.length > 0) {
    lines.push("## Hub Modules");
    lines.push("");
    lines.push("These are the most-imported product modules (tests, examples, and build scripts are not counted). Changes to hub modules have the widest blast radius and should be reviewed carefully:");
    lines.push("");
    lines.push("| Module | Imported By |");
    lines.push("|--------|-------------|");
    for (const hub of s.hubs) {
      lines.push(`| \`${hub.key}\` | ${hub.importedBy} files |`);
    }
    lines.push("");
  }

  // Hub workspace packages (most imported by other declared workspace packages)
  const hubPackages = Array.isArray(s.hubPackages) ? s.hubPackages : [];
  if (hubPackages.length > 0) {
    lines.push("## Hub Packages");
    lines.push("");
    lines.push("Declared workspace packages most imported by other workspace packages (product files only; tests, examples, and build scripts are not counted):");
    lines.push("");
    lines.push("| Package | Imported By |");
    lines.push("|---------|-------------|");
    for (const pkg of hubPackages) {
      const unit = pkg.importedBy === 1 ? "package" : "packages";
      lines.push(`| \`${pkg.name}\` | ${pkg.importedBy} ${unit} |`);
    }
    lines.push("");
  }

  // Circular dependencies. Priority comes from the cycle heuristic in cycle-priority.js.
  if (depResult.cycles.length > 0) {
    const reports = Array.isArray(depResult.cycleReports) ? depResult.cycleReports : [];
    lines.push("## Circular Dependencies");
    lines.push("");
    lines.push(`**${depResult.cycles.length}** circular dependency chain${depResult.cycles.length === 1 ? " was" : "s were"} detected. A large cycle across three or more folders is a high-priority refactor. A two-folder recursive-descent pair (many imports and calls both ways) is mutual recursion, probably intentional; verify. A cycle that exists only through type-only or deferred (function-local) imports is not a runtime cycle.`);
    lines.push("");
    if (s.packageCycles > 0) {
      lines.push("Java and C# cycles are listed between packages / namespaces, not classes: classes of one package referring to each other is normal and not counted. Packages that all reach each other are one entry (a strongly connected group), listed with its shortest loop and its two-way pairs, so one knot is not repeated as many overlapping loops. A package and one of its own sub-packages depending on each other (API and implementation, or .NET extension methods in the root namespace) is Priority: Low; verify. A longer loop through a parent package is Medium. Three or more otherwise unrelated packages in one loop is a high-priority refactor.");
      lines.push("");
    }
    const limit = Math.min(depResult.cycles.length, 20);
    for (let i = 0; i < limit; i++) {
      const cycle = depResult.cycles[i];
      const report = reports[i];
      const pathText = Array.isArray(cycle) ? cycle.join("` → `") : String(cycle);
      const members = Array.isArray(report?.members) ? report.members : [];
      const loopSize = Array.isArray(cycle) && cycle.length > 1 && cycle[0] === cycle[cycle.length - 1] ? cycle.length - 1 : (Array.isArray(cycle) ? cycle.length : 0);
      if (members.length > loopSize) {
        const unit = report?.lang === "csharp" ? "namespaces" : "packages";
        const shown = members.slice(0, 15).map((member) => `\`${member}\``).join(", ");
        const more = members.length > 15 ? `, +${members.length - 15} more` : "";
        lines.push(`${i + 1}. **${members.length} ${unit} in one cycle group:** ${shown}${more}`);
        if (report?.priorityLine) lines.push(`   ${report.priorityLine}`);
        lines.push(`   Shortest loop: \`${pathText}\``);
        const pairs = Array.isArray(report?.pairs) ? report.pairs : [];
        if (pairs.length > 0) {
          const pairText = pairs.slice(0, 8).map((pair) => `\`${pair.a}\` ↔ \`${pair.b}\` (${pair.ab}/${pair.ba})`).join(", ");
          const pairMore = pairs.length > 8 ? `, +${pairs.length - 8} more` : "";
          lines.push(`   Two-way pairs (imports each way): ${pairText}${pairMore}`);
        }
      } else {
        lines.push(`${i + 1}. \`${pathText}\``);
        if (report?.priorityLine) lines.push(`   ${report.priorityLine}`);
      }
    }
    if (depResult.cycles.length > 20) {
      lines.push(`\n*...and ${depResult.cycles.length - 20} more cycles*`);
    }
    lines.push("");
  }

  if (Array.isArray(depResult.typeOnlyReports) && depResult.typeOnlyReports.length > 0) {
    const reports = depResult.typeOnlyReports;
    lines.push("## Type-only cycles");
    lines.push("");
    lines.push(`**${reports.length}** cycle${reports.length === 1 ? " closes" : "s close"} only through type-only imports. The compiler removes those imports, so there is no runtime cycle. They are not counted as circular dependencies and do not lower the health score. Priority: Low — type-only imports; verify.`);
    lines.push("");
    lines.push("A type-only import is `import type`, `export type`, or an import list whose names are all marked `type` (*syntax*), a Python import under `if TYPE_CHECKING:` (*syntax*), or in TypeScript files an import whose names are interfaces or type aliases, or are used only in type positions (*inferred*). Inference is off under `verbatimModuleSyntax`, `preserveValueImports`, `importsNotUsedAsValues: \"preserve\"`, or `erasableSyntaxOnly`, which keep the import at runtime.");
    lines.push("A side-effect import of a file that contains only comments or JSDoc declarations (`@typedef`, `@callback`), including a file that only imports another such file, is type-only (jsdoc). That file is not a runtime architecture hub and is not flagged to consider splitting.");
    lines.push("");
    const limit = Math.min(reports.length, 20);
    for (let i = 0; i < limit; i++) {
      const report = reports[i];
      const pathText = Array.isArray(report.path) ? report.path.join("` → `") : String(report.path);
      lines.push(`${i + 1}. \`${pathText}\``);
      const links = Array.isArray(report.typeOnlyLinks) ? report.typeOnlyLinks : [];
      if (links.length > 0) {
        const text = links.map((link) => `\`${link.from}\` → \`${link.to}\` (${typeOnlyReasonLabel(link.reason)})`).join("; ");
        lines.push(`   Type-only link${links.length === 1 ? "" : "s"}: ${text}`);
      }
    }
    if (reports.length > 20) {
      lines.push(`\n*...and ${reports.length - 20} more type-only cycles*`);
    }
    lines.push("");
  }

  if (Array.isArray(depResult.deferredReports) && depResult.deferredReports.length > 0) {
    const reports = depResult.deferredReports;
    lines.push("## Deferred import cycles");
    lines.push("");
    lines.push(`**${reports.length}** cycle${reports.length === 1 ? " closes" : "s close"} only through deferred (function-local) imports. Those imports run when the function runs, not at module import time, so they are not load-time cycles. They are not counted as circular dependencies and do not lower the health score. Priority: Low — deferred imports; verify.`);
    lines.push("");
    const limit = Math.min(reports.length, 20);
    for (let i = 0; i < limit; i++) {
      const report = reports[i];
      const pathText = Array.isArray(report.path) ? report.path.join("` → `") : String(report.path);
      lines.push(`${i + 1}. \`${pathText}\``);
      const links = Array.isArray(report.deferredLinks) ? report.deferredLinks : [];
      if (links.length > 0) {
        const text = links.map((link) => `\`${link.from}\` → \`${link.to}\` (${link.reason === "deferred" ? "deferred" : link.reason === "inferred" ? "inferred" : "syntax"})`).join("; ");
        lines.push(`   Deferred link${links.length === 1 ? "" : "s"}: ${text}`);
      }
    }
    if (reports.length > 20) {
      lines.push(`\n*...and ${reports.length - 20} more deferred cycles*`);
    }
    lines.push("");
  }

  // External dependencies
  if (depResult.externalDeps.length > 0) {
    lines.push("## External Dependencies");
    lines.push("");
    lines.push(`The codebase imports **${depResult.externalDeps.length}** external package${depResult.externalDeps.length === 1 ? "" : "s"}. These are third-party modules (not the language standard library):`);
    lines.push("");
    const split = Array.isArray(depResult.externalDev) && depResult.externalDev.length > 0;
    if (split) {
      const renderTable = (title, names) => {
        if (names.length === 0) return;
        lines.push(`### ${title}`);
        lines.push("");
        lines.push("| Package |");
        lines.push("|---------|");
        for (const dep of [...names].sort()) lines.push(`| \`${dep}\` |`);
        lines.push("");
      };
      renderTable(`Runtime (${depResult.externalRuntime.length})`, depResult.externalRuntime);
      renderTable(`Development and test tooling (${depResult.externalDev.length})`, depResult.externalDev);
    } else {
      // Render as a compact table for cleaner output
      const sorted = [...depResult.externalDeps].sort();
      lines.push("| Package |");
      lines.push("|---------|");
      for (const dep of sorted) {
        lines.push(`| \`${dep}\` |`);
      }
      lines.push("");
    }
  }

  lines.push("---");
  lines.push("");
  lines.push("*Generated by RepoLens import analysis. Dependency detection covers JavaScript and TypeScript (ES modules, dynamic import, CommonJS, re-exports; comments, strings, and Node.js built-ins are skipped; type-only imports, including TypeScript imports whose names are used only as types, are not import edges), Python (`import` / `from ... import`, including relative imports; `TYPE_CHECKING` blocks, function-local imports, and imports under if __name__ == '__main__' are not runtime edges; `from pkg import submodule` resolves to the submodule when it exists), Go (`go.mod` module paths, hubs grouped by package), Java (`import`, static and on-demand imports, same-package types, Maven/Gradle source roots; imports used only in Javadoc are not edges), and C# (`using`, `global using`, `using static`, aliases, enclosing namespaces, `.csproj` project references). Java and C# edges come from the type names a file uses; cycles are reported between packages / namespaces. Go `*_test.go` files are not part of the graph.*");
  lines.push("");

  return lines.join("\n");
}

export function renderArchitectureDrift(driftResult) {
  const lines = [];
  lines.push("# Architecture Drift Report");
  lines.push("");

  if (!driftResult.hasBaseline) {
    lines.push(`> ${driftResult.summary}`);
    lines.push("");
    lines.push("A baseline snapshot of the current architecture has been saved. On subsequent runs, this report will track structural changes across the following dimensions:");
    lines.push("");
    lines.push("| Dimension | What is Tracked |");
    lines.push("|-----------|----------------|");
    lines.push("| Modules | New, removed, or significantly resized modules |");
    lines.push("| API Endpoints | Added or removed backend routes |");
    lines.push("| Dependencies | Changes to external package imports |");
    lines.push("| Frameworks | Technology stack additions or removals |");
    lines.push("| Circular Dependencies | Increases in dependency cycles |");
    lines.push("| GraphQL Schema | Type additions or removals |");
    lines.push("| Codebase Scale | Overall file count changes |");
    lines.push("");
    return lines.join("\n");
  }

  lines.push(`> Compared against baseline from **${driftResult.baselineTimestamp}**`);
  lines.push("");
  lines.push(`**${driftResult.summary}**`);
  lines.push("");

  if (driftResult.drifts.length === 0) {
    lines.push("No architecture drift detected. The codebase structure matches the stored baseline across all tracked dimensions.");
    lines.push("");
    return lines.join("\n");
  }

  // Group drifts by severity
  const critical = driftResult.drifts.filter(d => d.severity === "critical");
  const warnings = driftResult.drifts.filter(d => d.severity === "warning");
  const infos = driftResult.drifts.filter(d => d.severity === "info");

  if (critical.length > 0) {
    lines.push("## Critical Changes");
    lines.push("");
    lines.push("These changes may indicate significant architectural shifts that warrant team discussion:");
    lines.push("");
    for (const drift of critical) {
      lines.push(`### ${formatCategoryLabel(drift.category)} — ${drift.type}`);
      lines.push("");
      for (const item of drift.items) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
  }

  if (warnings.length > 0) {
    lines.push("## Warnings");
    lines.push("");
    lines.push("These changes are notable and should be reviewed to ensure they are intentional:");
    lines.push("");
    for (const drift of warnings) {
      lines.push(`### ${formatCategoryLabel(drift.category)} — ${drift.type}`);
      lines.push("");
      for (const item of drift.items) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
  }

  if (infos.length > 0) {
    lines.push("## Informational");
    lines.push("");
    lines.push("Routine changes that reflect normal development activity:");
    lines.push("");
    for (const drift of infos) {
      lines.push(`### ${formatCategoryLabel(drift.category)} — ${drift.type}`);
      lines.push("");
      for (const item of drift.items) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
  }

  lines.push("---");
  lines.push("");
  lines.push("*Generated by RepoLens drift detection. The baseline is updated automatically after each publish.*");
  lines.push("");

  return lines.join("\n");
}

export function renderCodeHealth(healthResult) {
  const coverageLines = coverageNotice(healthResult?.coverage, "code health");
  if (!healthResult?.modules?.length && (healthResult?.coverage?.status === "unsupported" || healthResult?.coverage?.status === "partial")) {
    return ["# Code Health Report", "", ...coverageLines].join("\n");
  }
  if (!healthResult?.modules?.length && /^Not scored:/.test(healthResult?.summary || "")) {
    return [
      "# Code Health Report",
      "",
      `> ${healthResult.summary}`,
      "",
      "Modules and file structure for this repository are still documented in the other pages. This is a language limitation, not a problem with your `scan.include` patterns.",
      "",
    ].join("\n");
  }
  if (!healthResult?.modules?.length) {
    return [
      "# Code Health Report",
      "",
      "> No source files were available for health analysis.",
      "",
      "RepoLens computes a health score (0-100) per module by synthesizing cyclomatic complexity, coupling (fan-in x fan-out), documentation coverage, and security findings. Ensure your `scan.include` patterns cover the relevant source directories.",
      ""
    ].join("\n");
  }

  const lines = [];
  const { stats, hotspots, topComplexFunctions, modules } = healthResult;

  lines.push("# Code Health Report");
  lines.push("");
  lines.push(`> ${healthResult.summary}`);
  lines.push("");
  lines.push(...coverageLines);
  lines.push("This report synthesizes complexity, coupling, documentation, and security signals into a single health score per module. Lower scores indicate higher risk and maintenance burden.");
  lines.push("");

  // Overall stats
  lines.push("## Overview");
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("|--------|-------|");
  lines.push(`| Files analyzed | ${stats.totalFiles} |`);
  lines.push(`| Average health score | ${stats.avgScore}/100 |`);
  lines.push(`| Average complexity | ${stats.avgComplexity} |`);
  lines.push(`| Hotspots (score < 60) | ${hotspots.length} |`);
  lines.push("");

  // Grade distribution
  lines.push("## Grade Distribution");
  lines.push("");
  lines.push("| Grade | Count | Meaning |");
  lines.push("|-------|-------|---------|");
  lines.push(`| 🟢 A (80–100) | ${stats.gradeDistribution.A} | Healthy — low complexity, well-documented |`);
  lines.push(`| 🔵 B (60–79) | ${stats.gradeDistribution.B} | Acceptable — minor improvements possible |`);
  lines.push(`| 🟡 C (40–59) | ${stats.gradeDistribution.C} | Needs attention — elevated complexity or coupling |`);
  lines.push(`| 🟠 D (20–39) | ${stats.gradeDistribution.D} | At risk — multiple quality signals degraded |`);
  lines.push(`| 🔴 F (0–19) | ${stats.gradeDistribution.F} | Critical — immediate refactoring recommended |`);
  lines.push("");

  // Hotspots (worst modules)
  if (hotspots.length > 0) {
    lines.push("## Hotspots — Priority Refactoring Targets");
    lines.push("");
    lines.push("These modules have the lowest health scores and should be prioritized for improvement:");
    lines.push("");
    lines.push("| Module | Score | Grade | Complexity | Coupling | Doc% | Security |");
    lines.push("|--------|-------|-------|------------|----------|------|----------|");
    for (const m of hotspots) {
      const gradeIcon = m.grade === "C" ? "🟡" : m.grade === "D" ? "🟠" : "🔴";
      const docCol = m.docCoverage !== null ? `${m.docCoverage}%` : "—";
      const secCol = m.securityFindings > 0 ? `${m.securityFindings} (${m.highSecurityFindings} high)` : "—";
      lines.push(`| \`${m.file}\` | ${m.score} | ${gradeIcon} ${m.grade} | ${m.complexity} | ${m.fanIn}↓ ${m.fanOut}↑ | ${docCol} | ${secCol} |`);
    }
    lines.push("");
  }

  // Most complex functions
  if (topComplexFunctions.length > 0) {
    lines.push("## Most Complex Functions");
    lines.push("");
    lines.push("These functions have the highest cyclomatic complexity and are the most likely sources of bugs:");
    lines.push("");
    lines.push("| Function | File | Line | Complexity |");
    lines.push("|----------|------|------|------------|");
    for (const fn of topComplexFunctions) {
      lines.push(`| \`${fn.name}()\` | \`${fn.file}\` | ${fn.line} | ${fn.complexity} |`);
    }
    lines.push("");
  }

  // Full module listing (top 50, sorted by score)
  const displayModules = modules.slice(0, 50);
  lines.push("## All Modules by Health Score");
  lines.push("");
  if (modules.length > 50) {
    lines.push(`*Showing 50 of ${modules.length} modules (sorted worst-first)*`);
    lines.push("");
  }
  lines.push("| Module | Score | Grade | Lines | Complexity | Fan-In | Fan-Out |");
  lines.push("|--------|-------|-------|-------|------------|--------|---------|");
  for (const m of displayModules) {
    const gradeIcon = m.grade === "A" ? "🟢" : m.grade === "B" ? "🔵" : m.grade === "C" ? "🟡" : m.grade === "D" ? "🟠" : "🔴";
    lines.push(`| \`${m.file}\` | ${m.score} | ${gradeIcon} ${m.grade} | ${m.lines} | ${m.complexity} | ${m.fanIn} | ${m.fanOut} |`);
  }
  lines.push("");

  // Scoring methodology
  lines.push("## Scoring Methodology");
  lines.push("");
  lines.push("The health score (0–100) is computed from four dimensions:");
  lines.push("");
  lines.push("| Factor | Weight | How It's Measured |");
  lines.push("|--------|--------|-------------------|");
  lines.push("| Complexity | –1/pt above 10, –2/pt above 30 | Cyclomatic complexity for JavaScript/TypeScript, Python, Go, Java, and C# (regex, not AST) |");
  lines.push("| Function complexity | –2/pt above 8 per function | Highest complexity function in the file |");
  lines.push("| Coupling | –1/5 units above 20 | Fan-in × Fan-out (import connections) |");
  lines.push("| Documentation | –10 if <50%, –5 if <80% | JSDoc/TSDoc coverage of exports |");
  lines.push("| Security | –10/high, –5/medium finding | Security anti-pattern findings in file |");
  lines.push("");

  lines.push("---");
  lines.push("");
  lines.push("*Generated by RepoLens code health analysis. Complexity covers JavaScript/TypeScript, Python, Go, Java, and C#. It is regex-based and may differ from AST-based tools. Scores are relative indicators, not absolute quality measures.*");
  lines.push("");

  return lines.join("\n");
}

function otherLanguageSecurityNote(secResult) {
  const langs = secResult?.otherLanguages || [];
  if (!langs.length) return "";
  const list = langs.length === 1
    ? langs[0]
    : `${langs.slice(0, -1).join(", ")} and ${langs[langs.length - 1]}`;
  return `No security result is implied for ${list}. This scan reads JavaScript and TypeScript only.`;
}

export function renderSecurityHotspots(secResult) {
  if (secResult && !secResult.detected && secResult.filesScanned === 0 && secResult.docsSitesSkipped?.length) {
    const sites = secResult.docsSitesSkipped.map((root) => `\`${root}/\``).join(", ");
    return [
      "# Security Hotspots",
      "",
      `> Not scanned: JavaScript and TypeScript under the documentation site (${sites}) is not product source, and this repository has no other JavaScript or TypeScript product files.`,
      "",
      "No security result is implied for the other languages in this repository.",
      "",
    ].join("\n");
  }
  if (secResult && !secResult.detected && secResult.filesScanned === 0) {
    // Nothing was scanned (no JavaScript/TypeScript product files): "no anti-patterns
    // detected" would read as a clean bill for a Python, Java, C#, or Rust codebase.
    return [
      "# Security Hotspots",
      "",
      "> Not scanned: the security pattern scan reads JavaScript and TypeScript source files only, and this repository has none outside tests, configs, and build output.",
      "",
      "No security result is implied for the other languages in this repository.",
      ""
    ].join("\n");
  }
  if (!secResult?.detected) {
    const scanned = secResult?.filesScanned > 0
      ? `in the ${secResult.filesScanned} scanned JavaScript/TypeScript source file${secResult.filesScanned === 1 ? "" : "s"}`
      : "in the scanned source files";
    const other = otherLanguageSecurityNote(secResult);
    return [
      "# Security Hotspots",
      "",
      `> No security anti-patterns were detected ${scanned}.`,
      "",
      "RepoLens scans JavaScript and TypeScript source files for common security risks including code injection (`eval`), XSS (`innerHTML`), SQL injection, command injection, prototype pollution, hardcoded credentials, and insecure randomness.",
      "",
      "Test files, configs, and build outputs are excluded from analysis to reduce false positives.",
      "",
      ...(other ? [other, ""] : []),
    ].join("\n");
  }

  const lines = [];
  lines.push("# Security Hotspots");
  lines.push("");
  lines.push(`> ${secResult.summary}`);
  lines.push("");
  lines.push("This report identifies code patterns that are commonly associated with security vulnerabilities. Each finding includes the relevant CWE classification and a recommended remediation.");
  lines.push("");

  // Severity summary
  lines.push("## Severity Overview");
  lines.push("");
  lines.push("| Severity | Count |");
  lines.push("|----------|-------|");
  if (secResult.bySeverity.high > 0) lines.push(`| 🔴 High | ${secResult.bySeverity.high} |`);
  if (secResult.bySeverity.medium > 0) lines.push(`| 🟡 Medium | ${secResult.bySeverity.medium} |`);
  if (secResult.bySeverity.low > 0) lines.push(`| 🔵 Low | ${secResult.bySeverity.low} |`);
  lines.push("");
  lines.push(`**${secResult.filesScanned}** source files scanned · **${secResult.filesWithFindingsCount || secResult.filesWithFindings?.length || 0}** files with findings`);
  const otherNote = otherLanguageSecurityNote(secResult);
  if (otherNote) {
    lines.push("");
    lines.push(otherNote);
  }
  lines.push("");

  // Findings by category
  const categories = Object.keys(secResult.byCategory);
  for (const category of categories) {
    const findings = secResult.byCategory[category];
    lines.push(`## ${category}`);
    lines.push("");
    // Use description from first finding as category overview
    lines.push(`> ${findings[0].description}`);
    lines.push("");
    lines.push("| File | Line | Pattern | Severity | CWE |");
    lines.push("|------|------|---------|----------|-----|");
    for (const f of findings) {
      const sev = f.severity === "high" ? "🔴 High" : f.severity === "medium" ? "🟡 Medium" : "🔵 Low";
      lines.push(`| \`${f.file}\` | ${f.line} | ${f.name} | ${sev} | ${f.cwe} |`);
    }
    lines.push("");
  }

  // Affected files list
  if (secResult.filesWithFindings?.length > 0) {
    lines.push("## Affected Files");
    lines.push("");
    for (const file of secResult.filesWithFindings) {
      lines.push(`- \`${file}\``);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("*Generated by RepoLens security pattern analysis. Detection is regex-based and may produce false positives. Findings should be triaged by a security-aware engineer.*");
  lines.push("");

  return lines.join("\n");
}

function formatCategoryLabel(category) {
  const labels = {
    modules: "Modules",
    api: "API Endpoints",
    pages: "Pages",
    dependencies: "Dependencies",
    frameworks: "Frameworks",
    cycles: "Circular Dependencies",
    graphql: "GraphQL Schema",
    scale: "Codebase Scale",
  };
  return labels[category] || category;
}
