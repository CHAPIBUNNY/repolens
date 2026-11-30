import { generateText } from "../ai/provider.js";
import { COMMENT_FOOTER } from "../delivery/comment-constants.js";

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function edgePairs(path) {
  if (!Array.isArray(path) || path.length < 2) return [];
  const edges = [];
  for (let i = 0; i + 1 < path.length; i += 1) {
    edges.push(`${path[i]} -> ${path[i + 1]}`);
  }
  return edges;
}

/**
 * New cycles, new hubs, and coupling edges from an architecture diff.
 * Only graph edges already on the report are included.
 */
export function collectCommentFacts(report) {
  const baseGraph = report?.baseScore?.depGraph;
  const headGraph = report?.headScore?.depGraph;
  if (!report?.baseScore?.ok || !report?.headScore?.ok || !headGraph) return null;

  const baseCycles = new Set((baseGraph?.cycles || []).map((cycle) => JSON.stringify(cycle)));
  const newCycles = (headGraph.cycles || [])
    .filter((cycle) => Array.isArray(cycle) && !baseCycles.has(JSON.stringify(cycle)))
    .slice(0, 6)
    .map((path) => ({ path, edges: edgePairs(path) }));

  const baseHubs = new Set((baseGraph?.stats?.hubs || []).map((hub) => hub.key));
  const newHubs = (headGraph.stats?.hubs || [])
    .filter((hub) => hub && !baseHubs.has(hub.key))
    .slice(0, 6)
    .map((hub) => ({
      key: hub.key,
      importedBy: hub.importedBy,
      edges: (headGraph.edges || [])
        .filter((edge) => edge.to === hub.key || edge.from === hub.key)
        .slice(0, 8)
        .map((edge) => `${edge.from} -> ${edge.to}`),
    }));

  const added = (report.deps?.addedEdges || []).slice(0, 12);
  const removed = (report.deps?.removedEdges || []).slice(0, 12);
  const allowed = new Set([
    ...newCycles.flatMap((cycle) => cycle.edges),
    ...newHubs.flatMap((hub) => hub.edges),
    ...added,
    ...removed,
  ]);
  if (allowed.size === 0) return null;
  return {
    newCycles,
    newHubs,
    coupling: { added, removed },
    allowed: [...allowed],
  };
}

export function commentAiRequested({ env = process.env, ai = false, deterministic = false } = {}) {
  if (deterministic) return false;
  const opted = Boolean(ai) || env.REPOLENS_COMMENT_AI === "true";
  if (!opted) return false;
  if (env.REPOLENS_AI_ENABLED !== "true") return false;
  if (env.REPOLENS_AI_API_KEY) return true;
  const provider = env.REPOLENS_AI_PROVIDER || env.REPOLENS_AI_PRESET || "";
  return (provider === "github") && Boolean(env.GITHUB_TOKEN);
}

function groundedSentence(text, edges) {
  return splitSentences(text).filter((sentence) => edges.some((edge) => sentence.includes(edge))).join(" ");
}

/**
 * Keep a model line only when every cited edge is in the diff facts
 * and the prose names at least one of those edges.
 */
export function groundCommentLines(model, facts) {
  const allowed = new Set(facts?.allowed || []);
  const lines = Array.isArray(model?.lines) ? model.lines : [];
  const kept = [];
  for (const line of lines) {
    const edges = (Array.isArray(line?.edges) ? line.edges : []).map(String).filter((edge) => allowed.has(edge));
    if (!edges.length) continue;
    if ((line.edges || []).some((edge) => !allowed.has(String(edge)))) continue;
    const why = groundedSentence(line.why, edges);
    const fix = groundedSentence(line.fix, edges);
    if (!why) continue;
    const kind = line.kind === "hub" || line.kind === "coupling" || line.kind === "cycle" ? line.kind : "coupling";
    kept.push({ kind, edges, why, fix });
  }
  return kept;
}

function plain(text) {
  return String(text || "").replace(/[`\r\n]/g, " ").replace(/\s+/g, " ").trim();
}

export function renderWhySection(lines) {
  if (!lines?.length) return "";
  const labels = { cycle: "New cycle", hub: "New hub", coupling: "Coupling change" };
  const bullets = lines.map((line) => {
    const cited = line.edges.map((edge) => `\`${plain(edge)}\``).join(", ");
    const fix = line.fix ? ` Suggested fix: ${plain(line.fix)}` : "";
    return `- ${labels[line.kind] || "Change"} (${cited}): ${plain(line.why)}${fix}`;
  });
  return ["### Why it matters", "", ...bullets, ""].join("\n");
}

export function insertBeforeFooter(body, section) {
  if (!section) return body;
  const index = body.lastIndexOf(COMMENT_FOOTER);
  const next = index === -1
    ? `${body}\n${section}`
    : `${body.slice(0, index)}${section}\n${body.slice(index)}`;
  if (next.length <= 60000) return next;
  return body;
}

function parseModel(result) {
  if (result?.parsed && typeof result.parsed === "object") return result.parsed;
  try {
    return JSON.parse(result?.text || "");
  } catch {
    return null;
  }
}

export async function explainArchitectureChanges(report, { generateText: generate = generateText } = {}) {
  const facts = collectCommentFacts(report);
  if (!facts) return "";
  const system = [
    "You explain an architecture diff using only the edges in the user message.",
    "Do not invent files or edges. Do not quote source code.",
    "Return JSON {\"lines\":[{\"kind\":\"cycle\"|\"hub\"|\"coupling\",\"edges\":[\"from -> to\"],\"why\":\"one sentence that includes an edge string\",\"fix\":\"one sentence that includes an edge string\"}]}.",
    "Every edge must be copied from allowed. Omit a finding you cannot tie to one of those edges.",
  ].join(" ");
  const user = JSON.stringify({
    newCycles: facts.newCycles,
    newHubs: facts.newHubs,
    coupling: facts.coupling,
    allowed: facts.allowed,
  });
  const result = await generate({
    system,
    user,
    temperature: 0,
    maxTokens: 900,
    jsonMode: true,
    jsonSchema: { required: ["lines"] },
  });
  if (!result?.success) return "";
  const grounded = groundCommentLines(parseModel(result), facts);
  return renderWhySection(grounded);
}

export async function maybeAppendWhyItMatters(body, report, options = {}) {
  if (!commentAiRequested(options)) return body;
  try {
    const section = await explainArchitectureChanges(report, options);
    return insertBeforeFooter(body, section);
  } catch (error) {
    console.error(`Architecture comment kept the deterministic diff: ${error.message || error}`);
    return body;
  }
}
