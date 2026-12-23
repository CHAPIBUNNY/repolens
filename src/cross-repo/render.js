import { sanitizeSecrets } from "../utils/secrets.js";

function lineList(items, empty) {
  if (!items || items.length === 0) return empty;
  return items.map((item) => `- ${item}`).join("\n");
}

/**
 * Markdown summary of a cross-repo report. Every relationship names the
 * manifest or graph file that produced it.
 */
export function renderCrossRepoMarkdown(report) {
  const repos = report.repositories || [];
  const lines = [
    "# Cross-repository architecture",
    "",
    `Schema: \`${report.schema}\` (version ${report.schemaVersion}).`,
    "Relationships below come from parsed manifests and the per-repository scan. No model was called.",
    "",
    "## Repositories",
    "",
  ];

  for (const repo of repos) {
    lines.push(`### ${repo.name} (\`${repo.path}\`)`);
    lines.push("");
    lines.push(`- Files: ${repo.files}`);
    lines.push(`- Modules: ${repo.moduleCount}`);
    if (repo.cycleCount == null || repo.coverage === "unsupported") {
      lines.push("- Cycles: not analyzed (import graph is not built for this language)");
    } else if (repo.coverage === "partial") {
      lines.push(`- Cycles: ${repo.cycleCount} (partial language coverage)`);
    } else {
      lines.push(`- Cycles: ${repo.cycleCount}`);
    }
    const score = repo.health?.avgScore;
    lines.push(`- Code health: ${score == null ? "not scored" : `${score}/100`} (${repo.health?.filesAnalyzed || 0} files)`);
    if (repo.languages?.length) lines.push(`- Languages: ${repo.languages.join(", ")}`);
    if (repo.frameworks?.length) lines.push(`- Frameworks: ${repo.frameworks.join(", ")}`);
    if (repo.packageNames?.length) {
      lines.push(`- Package names: ${repo.packageNames.map((item) => `\`${item.name}\` (${item.file})`).join(", ")}`);
    }
    if (repo.cycles?.length) {
      lines.push("- Cycle citations:");
      for (const cycle of repo.cycles.slice(0, 8)) {
        lines.push(`  - ${cycle.map((file) => `\`${file}\``).join(" -> ")}`);
      }
    }
    if (repo.health?.hotspotFiles?.length) {
      lines.push(`- Health citations: ${repo.health.hotspotFiles.map((file) => `\`${file}\``).join(", ")}`);
    }
    lines.push("");
  }

  lines.push("## Shared package names");
  lines.push("");
  lines.push(lineList(
    (report.sharedPackages || []).map((row) => {
      const cites = (row.citations || []).map((cite) => `${cite.repo}:\`${cite.file}\``).join(", ");
      return `\`${row.name}\` in ${row.repositories.join(", ")} (${cites})`;
    }),
    "No package name is declared by more than one scanned repository.",
  ));
  lines.push("");

  lines.push("## Local references between scanned repositories");
  lines.push("");
  lines.push(lineList(
    (report.localReferences || []).map((row) => (
      `${row.from} -> ${row.to}: \`${row.name}\` via ${row.reason} in \`${row.file}\`${row.specifier ? ` (${row.specifier})` : ""}`
    )),
    "No scanned repository declares a dependency or local path that points at another scanned repository.",
  ));
  lines.push("");

  lines.push("## Overlapping dependencies");
  lines.push("");
  lines.push(lineList(
    (report.overlappingDependencies || []).map((row) => `\`${row.name}\` in ${row.repositories.join(", ")}`),
    "No dependency name appears in more than one scanned repository.",
  ));
  lines.push("");

  lines.push("## Overlapping tech stack");
  lines.push("");
  const langs = report.overlappingTech?.languages || [];
  const frames = report.overlappingTech?.frameworks || [];
  lines.push("Languages:");
  lines.push(lineList(langs.map((row) => `${row.name} in ${row.repositories.join(", ")}`), "No language is shared."));
  lines.push("");
  lines.push("Frameworks:");
  lines.push(lineList(frames.map((row) => `${row.name} in ${row.repositories.join(", ")}`), "No framework is shared."));
  lines.push("");

  lines.push("## Aggregated metrics");
  lines.push("");
  const metrics = report.metrics || {};
  lines.push(`- Repositories: ${metrics.repositoryCount || 0}`);
  lines.push(`- Files: ${metrics.files || 0}`);
  lines.push(`- Modules: ${metrics.modules || 0}`);
  lines.push(`- Cycles: ${metrics.cycles || 0}`);
  if (metrics.cyclesUnanalyzed?.length) {
    lines.push(`- Cycles not analyzed: ${metrics.cyclesUnanalyzed.join(", ")}`);
  }
  for (const row of metrics.health || []) {
    const score = row.avgScore == null ? "not scored" : `${row.avgScore}/100`;
    const cites = (row.hotspotFiles || []).map((file) => `\`${file}\``).join(", ");
    lines.push(`- ${row.repo}: health ${score}${cites ? `; hotspots ${cites}` : ""}`);
  }
  lines.push("");

  return sanitizeSecrets(lines.join("\n"));
}

export function renderCrossRepoJson(report) {
  return sanitizeSecrets(`${JSON.stringify(report, null, 2)}\n`);
}
