import { sanitizeSecrets } from "../utils/secrets.js";

function redact(text) {
  return sanitizeSecrets(String(text ?? ""));
}

export function renderBoundariesJson(report) {
  const body = {
    schema: report.schema,
    schemaVersion: report.schemaVersion,
    configured: Boolean(report.configured),
    checkedEdges: report.checkedEdges || 0,
    violationCount: report.violationCount || 0,
    violations: (report.violations || []).map((item) => ({
      rule: item.rule,
      kind: item.kind,
      edgeKind: item.edgeKind,
      source: item.source,
      target: item.target,
      fromLayer: item.fromLayer,
      toLayer: item.toLayer,
      message: item.message,
    })),
    layers: report.layers || [],
    sensitive: report.sensitive || [],
    coverage: report.coverage || null,
    filesScanned: report.filesScanned,
  };
  return redact(`${JSON.stringify(body, null, 2)}\n`);
}

export function renderBoundariesMarkdown(report) {
  if (!report?.configured) {
    return "No security boundaries configured.\n";
  }
  const lines = [
    "# Security boundaries",
    "",
    `Checked ${report.checkedEdges} import edge${report.checkedEdges === 1 ? "" : "s"} against declared layers and sensitive paths. No model was called.`,
    "",
  ];
  if (report.coverage?.status === "partial" || report.coverage?.status === "unsupported") {
    lines.push("The import graph does not cover every language in this repository. Unanalyzed files are not checked.");
    lines.push("");
  }
  if (!report.violationCount) {
    lines.push("No boundary violations.");
    lines.push("");
    return redact(lines.join("\n"));
  }
  lines.push(`## Violations (${report.violationCount})`);
  lines.push("");
  for (const item of report.violations) {
    lines.push(`- \`${item.source}\` imports \`${item.target}\` (rule \`${item.rule}\`)`);
  }
  lines.push("");
  return redact(lines.join("\n"));
}

export function renderBoundariesSection(report) {
  if (!report?.configured) return "";
  const lines = [
    "## Security boundaries",
    "",
    "Declared import boundaries checked against the dependency graph. Each line cites the source file, the imported target, and the rule name.",
    "",
  ];
  if (!report.violationCount) {
    lines.push("No boundary violations.");
    lines.push("");
    return lines.join("\n");
  }
  lines.push(`${report.violationCount} violation${report.violationCount === 1 ? "" : "s"}:`);
  lines.push("");
  for (const item of report.violations.slice(0, 40)) {
    lines.push(`- \`${item.source}\` imports \`${item.target}\` (rule \`${item.rule}\`)`);
  }
  if (report.violations.length > 40) {
    lines.push(`- ${report.violations.length - 40} more`);
  }
  lines.push("");
  return lines.join("\n");
}

export function renderBoundariesCommentSection(report) {
  if (!report?.configured) return [];
  const lines = ["### Security boundaries", ""];
  if (!report.violationCount) {
    lines.push("No boundary violations on head.");
    lines.push("");
    return lines;
  }
  lines.push(`${report.violationCount} violation${report.violationCount === 1 ? "" : "s"} on head:`);
  lines.push("");
  for (const item of report.violations.slice(0, 20)) {
    lines.push(`- \`${String(item.source).replace(/`/g, "")}\` imports \`${String(item.target).replace(/`/g, "")}\` (rule \`${item.rule}\`)`);
  }
  if (report.violations.length > 20) {
    lines.push(`- ${report.violations.length - 20} more`);
  }
  lines.push("");
  return lines;
}
