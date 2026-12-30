import { generateText } from "../ai/provider.js";
import { coverageLine } from "../analyzers/language-coverage.js";
import { factsForModel } from "./facts.js";

const REFUSAL = "This question cannot be answered from the dependency graph.";
const HINT = "Ask what depends on a file or module, what it imports, why it is a hub, which cycles involve it, which modules are riskiest, where a file is, or which files are orphans.";

function normalizeQuestion(question) {
  return String(question || "")
    .slice(0, 2000)
    .toLowerCase()
    .replace(/[?!.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanSubject(subject) {
  return String(subject || "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^(the|a|an)\s+/, "")
    .replace(/^(module|file|package|directory)\s+/, "")
    .trim();
}

/**
 * Pattern-match a question onto a graph intent. Unknown questions stay unanswered.
 */
export function parseIntent(question) {
  const q = normalizeQuestion(question);
  if (!q) return { intent: "unknown", subject: "" };

  const prefixed = [
    ["what depends on ", "dependents"],
    ["who depends on ", "dependents"],
    ["what imports ", "dependents"],
    ["who imports ", "dependents"],
    ["dependents of ", "dependents"],
    ["importers of ", "dependents"],
    ["imports of ", "imports"],
    ["dependencies of ", "imports"],
    ["cycles involving ", "cycles"],
    ["cycles with ", "cycles"],
    ["cycles in ", "cycles"],
    ["cycles for ", "cycles"],
    ["circular dependencies involving ", "cycles"],
    ["where is ", "where"],
    ["where are ", "where"],
  ];
  for (const [prefix, intent] of prefixed) {
    if (q.startsWith(prefix)) {
      return { intent, subject: cleanSubject(q.slice(prefix.length)) };
    }
  }

  if (q.startsWith("what does ") && q.endsWith(" import")) {
    return { intent: "imports", subject: cleanSubject(q.slice("what does ".length, -" import".length)) };
  }
  if (q.startsWith("what does ") && q.endsWith(" depend on")) {
    return { intent: "imports", subject: cleanSubject(q.slice("what does ".length, -" depend on".length)) };
  }
  if (q.startsWith("why is ") && (q.endsWith(" a hub") || q.endsWith(" hub"))) {
    const cut = q.endsWith(" a hub") ? " a hub" : " hub";
    return { intent: "hub", subject: cleanSubject(q.slice("why is ".length, -cut.length)) };
  }
  if (q.startsWith("is ") && (q.endsWith(" a hub") || q.endsWith(" hub"))) {
    const cut = q.endsWith(" a hub") ? " a hub" : " hub";
    return { intent: "hub", subject: cleanSubject(q.slice("is ".length, -cut.length)) };
  }

  if (
    q === "which modules are riskiest"
    || q === "which modules are the riskiest"
    || q === "what are the riskiest modules"
    || q === "riskiest modules"
    || q === "which files are riskiest"
  ) {
    return { intent: "risk", subject: "" };
  }
  if (
    q === "which files are orphans"
    || q === "orphan files"
    || q === "which files are orphaned"
    || q === "what are the orphans"
    || q === "orphans"
  ) {
    return { intent: "orphans", subject: "" };
  }
  if (CYCLE_QUESTIONS.has(q)) {
    return { intent: "cycles", subject: "" };
  }
  if (HUB_QUESTIONS.has(q)) {
    return { intent: "hubs", subject: "" };
  }
  return { intent: "unknown", subject: "" };
}

const CYCLE_QUESTIONS = new Set([
  "what cycles",
  "which cycles",
  "cycles",
  "circular dependencies",
  "circular dependency",
  "dependency cycles",
  "what cycles are there",
  "which cycles are there",
  "what are the cycles",
  "what are the circular dependencies",
  "are there any cycles",
  "are there cycles",
  "are there any circular dependencies",
  "list cycles",
  "list the cycles",
  "show cycles",
]);

const HUB_QUESTIONS = new Set([
  "what are the hubs",
  "which are the hubs",
  "what hubs",
  "which hubs",
  "hubs",
  "list hubs",
  "list the hubs",
  "what are the hub files",
  "which files are hubs",
]);

function normToken(value) {
  return String(value || "")
    .replace(/\\/g, "/")
    .replace(/\.(js|jsx|ts|tsx|mjs|cjs|py|pyw|go|java|cs)$/i, "")
    .toLowerCase();
}

function nameCandidates(node) {
  const file = String(node.file || "");
  const base = file.split("/").pop() || "";
  return [node.key, node.file, base, node.goImportPath].filter(Boolean);
}

export function matchNodes(subject, facts) {
  const wanted = normToken(cleanSubject(subject));
  if (!wanted) return [];
  const exact = [];
  const partial = [];
  for (const node of facts.nodes || []) {
    const names = nameCandidates(node).map(normToken);
    if (names.some((name) => name === wanted)) exact.push(node);
    else if (names.some((name) => name.endsWith(`/${wanted}`))) partial.push(node);
  }
  const hubs = (facts.hubs || []).filter((hub) => normToken(hub.key) === wanted || normToken(hub.key).endsWith(`/${wanted}`));
  if (exact.length) return exact;
  if (partial.length) return partial.slice(0, 12);
  if (hubs.length) {
    return hubs.map((hub) => ({ key: hub.key, file: hub.key, imports: [], importedBy: [], externalImports: [] }));
  }
  return [];
}

function cite(facts, file, edge) {
  const citation = { file: String(file || "") };
  const moduleName = facts.moduleForFile ? facts.moduleForFile(citation.file) : undefined;
  if (moduleName) citation.module = moduleName;
  if (edge) citation.edge = edge;
  return citation;
}

function dedupeCitations(citations) {
  const seen = new Set();
  const out = [];
  for (const citation of citations) {
    if (!citation?.file) continue;
    const id = `${citation.file}|${citation.module || ""}|${citation.edge || ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(citation);
  }
  return out;
}

function edgeLabel(edge) {
  return `${edge.from} -> ${edge.to}`;
}

function incoming(facts, node) {
  return (facts.edges || []).filter((edge) => edge.to === node.key || edge.toFile === node.file);
}

function outgoing(facts, node) {
  return (facts.edges || []).filter((edge) => edge.from === node.key || edge.fromFile === node.file);
}

function goPackageNodeForFile(facts, node) {
  const file = String(node?.file || node?.key || "").replace(/\\/g, "/");
  if (!file.endsWith(".go") || node?.goPackage) return null;
  const slash = file.lastIndexOf("/");
  const dir = slash === -1 ? "." : file.slice(0, slash);
  return (facts.nodes || []).find((entry) => entry.goPackage && (entry.key === dir || entry.file === dir)) || null;
}

function goFileImportTargets(facts, node) {
  const file = String(node?.file || node?.key || "").replace(/\\/g, "/");
  if (!file.endsWith(".go") || node?.goPackage) return [];
  return [...(node.imports || [])];
}

function graphNodeForEdges(facts, node) {
  if (outgoing(facts, node).length || incoming(facts, node).length) return node;
  return goPackageNodeForFile(facts, node) || node;
}

function unanswered(question) {
  return {
    question,
    answer: `${REFUSAL} ${HINT}`,
    citations: [],
    mode: "deterministic",
    unanswered: true,
  };
}

function unsupportedNote(facts) {
  if (facts?.coverage?.status !== "unsupported") return "";
  const line = coverageLine(facts.coverage, "import analysis");
  if (!line) return "";
  return `${line} No import graph was built, so this is not a claim that the repository has no cycles, hubs, or orphan files.`;
}

function partialNote(facts) {
  if (facts?.coverage?.status !== "partial") return "";
  const line = coverageLine(facts.coverage, "import analysis");
  if (!line) return "";
  return ` ${line} This is not a claim about unanalyzed files.`;
}

function scannedModuleHits(subject, facts) {
  const wanted = normToken(cleanSubject(subject));
  if (!wanted) return [];
  const exact = [];
  const partial = [];
  for (const mod of facts.modules || []) {
    const key = normToken(mod.key || "");
    if (!key) continue;
    if (key === wanted) exact.push(mod);
    else if (key.endsWith(`/${wanted}`)) partial.push(mod);
  }
  if (exact.length) return exact;
  return partial.slice(0, 12);
}

function layoutDirAnswer(question, subject, facts) {
  const wanted = normToken(cleanSubject(subject));
  const hit = (facts.layoutDirs || []).find((dir) => normToken(dir) === wanted);
  if (!hit) return null;
  return {
    question,
    answer: `${hit}/ is a repository folder. It is not an import-graph module, so this is not a claim that the folder is missing.`,
    citations: [{ file: hit }],
    mode: "deterministic",
    unanswered: false,
  };
}

function noMatch(question, subject, facts) {
  const gap = unsupportedNote(facts);
  if (gap) {
    const mods = scannedModuleHits(subject, facts);
    if (mods.length) {
      const names = mods.map((mod) => `\`${mod.key}\``).join(", ");
      return {
        question,
        answer: `${gap} Scanned module ${names} matches "${subject}".`,
        citations: mods.map((mod) => ({ file: mod.key, module: mod.key })),
        mode: "deterministic",
        unanswered: false,
      };
    }
    return {
      question,
      answer: `${gap} No scanned module name matches "${subject}".`,
      citations: [],
      mode: "deterministic",
      unanswered: false,
    };
  }
  return {
    question,
    answer: `No module or file in the dependency graph matches "${subject}".`,
    citations: [],
    mode: "deterministic",
    unanswered: false,
  };
}

/**
 * Module keys for `where is` only. Import and dependent questions must not
 * treat `src/attr` as a file node: that node has no edges, so the answer
 * would claim the package has no imports.
 * Unsupported languages stay on noMatch, which also states the language gap.
 */
function moduleLocationHits(subject, facts) {
  if (facts?.coverage?.status === "unsupported") return [];
  const wanted = normToken(cleanSubject(subject));
  if (!wanted || wanted.length < 2) return [];
  const hits = [];
  for (const mod of facts.modules || []) {
    const key = normToken(mod.key || "");
    if (!key) continue;
    if (key === wanted || key.endsWith(`/${wanted}`) || key.startsWith(`${wanted}/`)) {
      hits.push({ key: mod.key, file: mod.key, imports: [], importedBy: [], externalImports: [] });
    }
  }
  return hits.slice(0, 12);
}

function limitNote(shown, total) {
  if (total <= shown) return "";
  return ` ${shown} of ${total} matching graph facts are listed.`;
}

export function answerDeterministic(question, facts) {
  const asked = String(question || "").trim();
  const { intent, subject } = parseIntent(asked);
  if (intent === "unknown") return unanswered(asked);

  if (intent === "dependents" || intent === "imports" || intent === "hub" || intent === "where" || (intent === "cycles" && subject)) {
    let nodes = matchNodes(subject, facts);
    if (!nodes.length && intent === "where") nodes = moduleLocationHits(subject, facts);
    if (!nodes.length && intent === "dependents") {
      const users = (facts.nodes || []).filter((node) => (node.externalImports || [])
        .some((name) => normToken(name) === normToken(subject)));
      if (users.length) {
        const shown = users.slice(0, 25);
        return {
          question: asked,
          answer: `${shown.map((node) => `${node.file} imports the external package ${subject}.`).join(" ")}${limitNote(shown.length, users.length)}`,
          citations: dedupeCitations(shown.map((node) => cite(facts, node.file))),
          mode: "deterministic",
          unanswered: false,
        };
      }
    }
    if (!nodes.length && intent === "where") {
      const layout = layoutDirAnswer(asked, subject, facts);
      if (layout) return layout;
    }
    if (!nodes.length) return noMatch(asked, subject, facts);

    if (intent === "where") {
      const citations = dedupeCitations(nodes.slice(0, 25).map((node) => cite(facts, node.file)));
      const lines = nodes.slice(0, 25).map((node) => {
        const moduleName = facts.moduleForFile ? facts.moduleForFile(node.file) : undefined;
        const role = (facts.modules || []).find((mod) => mod.key === moduleName)?.role;
        return moduleName
          ? `${node.file} is in module ${moduleName}${role ? ` (${role})` : ""}.`
          : `${node.file} is in the dependency graph.`;
      });
      return {
        question: asked,
        answer: `${lines.join(" ")}${limitNote(lines.length, nodes.length)}`,
        citations,
        mode: "deterministic",
        unanswered: false,
      };
    }

    if (intent === "dependents") {
      const citations = [];
      const lines = [];
      for (const raw of nodes) {
        const node = graphNodeForEdges(facts, raw);
        const edges = incoming(facts, node);
        const externalUsers = (facts.nodes || []).filter((other) => (other.externalImports || []).includes(subject) || (other.externalImports || []).some((name) => normToken(name) === normToken(subject)));
        if (!edges.length && !externalUsers.length) {
          lines.push(`Nothing in the dependency graph imports ${node.file}.`);
          citations.push(cite(facts, node.file));
          continue;
        }
        for (const edge of edges.slice(0, 20)) {
          const label = edgeLabel(edge);
          lines.push(`${edge.fromFile} depends on ${edge.toFile} (${label}).`);
          citations.push(cite(facts, edge.fromFile, label));
        }
        if (edges.length > 20) lines.push(limitNote(20, edges.length).trim());
      }
      return {
        question: asked,
        answer: lines.join(" ") || `Nothing in the dependency graph imports ${subject}.`,
        citations: dedupeCitations(citations).slice(0, 40),
        mode: "deterministic",
        unanswered: false,
      };
    }

    if (intent === "imports") {
      const citations = [];
      const lines = [];
      for (const raw of nodes) {
        const edges = outgoing(facts, raw);
        const labelFile = raw.file || raw.key;
        const goTargets = edges.length ? [] : goFileImportTargets(facts, raw);
        if (!edges.length && !goTargets.length && !(raw.externalImports || []).length) {
          lines.push(`${labelFile} has no imports in the dependency graph.`);
          citations.push(cite(facts, labelFile));
          continue;
        }
        for (const edge of edges.slice(0, 20)) {
          const label = edgeLabel(edge);
          lines.push(`${labelFile} imports ${edge.toFile} (${label}).`);
          citations.push(cite(facts, labelFile, label));
        }
        for (const target of goTargets.slice(0, 20)) {
          const pkg = (facts.nodes || []).find((entry) => entry.goPackage && (entry.key === target || entry.file === target));
          const toFile = pkg?.goImportPath || pkg?.file || target;
          const label = `${raw.key || labelFile} -> ${target}`;
          lines.push(`${labelFile} imports ${toFile} (${label}).`);
          citations.push(cite(facts, labelFile, label));
        }
        for (const name of (raw.externalImports || []).slice(0, 15)) {
          lines.push(`${labelFile} imports the external package ${name}.`);
          citations.push(cite(facts, labelFile));
        }
      }
      return {
        question: asked,
        answer: lines.join(" "),
        citations: dedupeCitations(citations).slice(0, 40),
        mode: "deterministic",
        unanswered: false,
      };
    }

    if (intent === "hub") {
      const citations = [];
      const lines = [];
      for (const node of nodes) {
        const hub = (facts.hubs || []).find((item) => item.key === node.key || item.key === node.goImportPath || item.key === node.file);
        const edges = incoming(facts, node).slice(0, 8);
        if (hub) {
          const sample = edges[0] ? ` including ${edges[0].fromFile} (${edgeLabel(edges[0])})` : "";
          lines.push(`${node.file} is a hub: ${hub.importedBy} files import it${sample}.`);
        } else {
          const soft = (facts.typeOnlyEdges || []).filter((edge) => edge.to === node.key || edge.to === node.file);
          if (soft.length) {
            lines.push(`${node.file} is not a runtime hub. ${soft.length} type-only import${soft.length === 1 ? "" : "s"} point at it (comments, JSDoc, or types only), so it is not an architecture hub.`);
          } else {
            lines.push(`${node.file} is not a hub in this graph. ${edges.length} listed import${edges.length === 1 ? "" : "s"} point at it.`);
          }
        }
        if (!edges.length) citations.push(cite(facts, node.file));
        for (const edge of edges) citations.push(cite(facts, edge.fromFile, edgeLabel(edge)));
      }
      return {
        question: asked,
        answer: lines.join(" "),
        citations: dedupeCitations(citations).slice(0, 40),
        mode: "deterministic",
        unanswered: false,
      };
    }

    if (intent === "cycles") {
      const keys = new Set(nodes.flatMap((node) => [node.key, node.file, node.goImportPath].filter(Boolean)));
      const cycles = (facts.cycles || []).filter((cycle) => cycle.path.some((step) => keys.has(step)));
      return cycleAnswer(asked, cycles, facts, subject);
    }
  }

  if (intent === "cycles") return cycleAnswer(asked, facts.cycles || [], facts, "");

  if (intent === "hubs") {
    const hubs = facts.hubs || [];
    if (!hubs.length) {
      const gap = unsupportedNote(facts);
      return {
        question: asked,
        answer: gap || `The dependency graph lists no hubs.${partialNote(facts)}`,
        citations: [],
        mode: "deterministic",
        unanswered: false,
      };
    }
    const shown = hubs.slice(0, 10);
    return {
      question: asked,
      answer: `The graph's hubs, by importer count, are ${shown.map((hub) => `${hub.key} (${hub.importedBy})`).join(", ")}.${limitNote(shown.length, hubs.length)}${partialNote(facts)}`,
      citations: dedupeCitations(shown.map((hub) => cite(facts, hub.key))),
      mode: "deterministic",
      unanswered: false,
    };
  }

  if (intent === "orphans") {
    const orphans = facts.orphans || [];
    if (!orphans.length) {
      const gap = unsupportedNote(facts);
      return {
        question: asked,
        answer: gap || `The dependency graph lists no orphan files.${partialNote(facts)}`,
        citations: [],
        mode: "deterministic",
        unanswered: false,
      };
    }
    const shown = orphans.slice(0, 25);
    return {
      question: asked,
      answer: `${shown.map((node) => `${node.file} has no imports and no importers.`).join(" ")}${limitNote(shown.length, orphans.length)}${partialNote(facts)}`,
      citations: dedupeCitations(shown.map((node) => cite(facts, node.file))),
      mode: "deterministic",
      unanswered: false,
    };
  }

  if (intent === "risk") {
    const rows = facts.health || [];
    if (!rows.length) {
      const gap = unsupportedNote(facts);
      const hubs = facts.hubs || [];
      if (gap) {
        return {
          question: asked,
          answer: gap,
          citations: [],
          mode: "deterministic",
          unanswered: false,
        };
      }
      if (!hubs.length) {
        return {
          question: asked,
          answer: `The dependency graph has no health scores and no hubs, so it cannot rank risk.${partialNote(facts)}`,
          citations: [],
          mode: "deterministic",
          unanswered: false,
        };
      }
      return {
        question: asked,
        answer: `Health scores were not computed. The graph's hubs, by importer count, are ${hubs.map((hub) => `${hub.key} (${hub.importedBy})`).join(", ")}.${partialNote(facts)}`,
        citations: dedupeCitations(hubs.slice(0, 10).map((hub) => cite(facts, hub.key))),
        mode: "deterministic",
        unanswered: false,
      };
    }
    const shown = rows.slice(0, 8);
    return {
      question: asked,
      answer: `${shown.map((row) => `${row.file} has health score ${row.score} (grade ${row.grade}).`).join(" ")} Lowest scores are listed first.${limitNote(shown.length, rows.length)}${partialNote(facts)}`,
      citations: dedupeCitations(shown.map((row) => cite(facts, row.file))),
      mode: "deterministic",
      unanswered: false,
    };
  }

  return unanswered(asked);
}

function softCycleSentence(facts) {
  const soft = facts?.softCycles;
  const typeOnly = soft?.typeOnly || 0;
  const deferred = soft?.deferred || 0;
  if (!typeOnly && !deferred) return "";
  const bits = [];
  if (typeOnly) bits.push(`${typeOnly} type-only cycle(s), not runtime`);
  if (deferred) bits.push(`${deferred} deferred cycle(s), not load-time`);
  const samples = (soft.samples || []).slice(0, 2).map((item) => {
    const steps = (item.path || []).filter(Boolean);
    if (steps.length < 2) return "";
    return `${item.kind}: ${steps.join(" -> ")}`;
  }).filter(Boolean);
  const listed = samples.length ? ` Examples: ${samples.join("; ")}.` : "";
  return `The dependency graph lists no load-time cycles. It also has ${bits.join(" and ")}. Those are not counted as circular dependencies.${listed}`;
}

function citationFileForCycleKey(facts, step) {
  const raw = String(step || "");
  if (!raw) return "";
  for (const node of facts.nodes || []) {
    if (node.key === raw || node.file === raw) return node.file || raw;
  }
  const wanted = normToken(raw);
  for (const node of facts.nodes || []) {
    if (nameCandidates(node).some((name) => normToken(name) === wanted)) return node.file || raw;
  }
  if (raw.includes("/") || raw.includes(".")) return raw;
  return "";
}

function cycleAnswer(question, cycles, facts, subject) {
  const list = cycles || [];
  if (!list.length) {
    const gap = unsupportedNote(facts);
    const soft = softCycleSentence(facts);
    const nodes = subject ? matchNodes(subject, facts) : [];
    const softCitations = [];
    if (!gap && !subject && soft) {
      for (const item of (facts.softCycles?.samples || []).slice(0, 2)) {
        for (const step of item.path || []) {
          const file = citationFileForCycleKey(facts, step);
          if (file) softCitations.push(cite(facts, file));
        }
      }
    }
    return {
      question,
      answer: gap
        ? gap
        : subject
          ? `No cycle in the dependency graph includes ${subject}.${partialNote(facts)}`
          : `${soft || "The dependency graph lists no cycles."}${partialNote(facts)}`,
      citations: gap ? [] : dedupeCitations([
        ...nodes.slice(0, 5).map((node) => cite(facts, node.file)),
        ...softCitations,
      ]),
      mode: "deterministic",
      unanswered: false,
    };
  }
  const shown = list.slice(0, 8);
  const citations = [];
  const lines = [];
  for (const cycle of shown) {
    lines.push(`Cycle: ${cycle.edges.join(", ")}.`);
    for (const label of cycle.edges) {
      const edge = (facts.edges || []).find((item) => edgeLabel(item) === label);
      citations.push(cite(facts, edge?.fromFile || label.split(" -> ")[0], label));
    }
  }
  const extra = [];
  const typeOnly = facts?.softCycles?.typeOnly || 0;
  const deferred = facts?.softCycles?.deferred || 0;
  if (typeOnly) extra.push(`${typeOnly} type-only cycle(s), not runtime`);
  if (deferred) extra.push(`${deferred} deferred cycle(s), not load-time`);
  const softNote = extra.length
    ? ` The graph also has ${extra.join(" and ")}. Those are not counted as circular dependencies.`
    : "";
  return {
    question,
    answer: `${lines.join(" ")}${limitNote(shown.length, list.length)}${softNote}${partialNote(facts)}`,
    citations: dedupeCitations(citations).slice(0, 40),
    mode: "deterministic",
    unanswered: false,
  };
}

export function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function fileSet(facts) {
  const files = new Set();
  for (const node of facts.nodes || []) {
    if (node.file) files.add(node.file);
    if (node.key) files.add(node.key);
  }
  for (const row of facts.health || []) {
    if (row.file) files.add(row.file);
  }
  for (const node of facts.orphans || []) {
    if (node.file) files.add(node.file);
  }
  return files;
}

function edgeSet(facts) {
  return new Set((facts.edges || []).map(edgeLabel));
}

function moduleSet(facts) {
  return new Set((facts.modules || []).map((mod) => mod.key).filter(Boolean));
}

/**
 * Drop citations that are not in the graph, then drop sentences that cite nothing kept.
 */
export function validateGroundedAnswer(raw, facts) {
  const files = fileSet(facts);
  const edges = edgeSet(facts);
  const modules = moduleSet(facts);
  const kept = [];
  const dropped = [];
  for (const citation of Array.isArray(raw?.citations) ? raw.citations : []) {
    const file = citation?.file != null ? String(citation.file) : "";
    const edge = citation?.edge != null && citation.edge !== "" ? String(citation.edge) : "";
    const moduleName = citation?.module != null && citation.module !== "" ? String(citation.module) : "";
    const fileOk = file && files.has(file);
    const edgeOk = !edge || edges.has(edge);
    const moduleOk = !moduleName || modules.has(moduleName);
    if (!fileOk || !edgeOk || !moduleOk) {
      dropped.push(citation);
      continue;
    }
    const next = { file };
    if (moduleName) next.module = moduleName;
    if (edge) next.edge = edge;
    kept.push(next);
  }
  const citations = dedupeCitations(kept);
  const sentences = splitSentences(raw?.answer);
  const accepted = [];
  let removed = 0;
  for (const sentence of sentences) {
    const refusal = /cannot be answered from the dependency graph/i.test(sentence);
    const cites = citations.some((citation) => sentence.includes(citation.file)
      || (citation.edge && sentence.includes(citation.edge))
      || (citation.module && sentence.includes(citation.module)));
    if (refusal || cites) accepted.push(sentence);
    else removed += 1;
  }
  let answer = accepted.join(" ");
  if (!answer) answer = REFUSAL;
  else if (removed > 0) answer = `${answer} Unverified sentences were removed.`;
  return {
    answer,
    citations: answer === REFUSAL ? [] : citations,
    droppedCitations: dropped.length,
    removedSentences: removed,
  };
}

const ASK_SCHEMA = { required: ["answer", "citations"] };

export async function answerWithModel(question, facts, generate = generateText, config = null) {
  const payload = factsForModel(facts);
  const system = [
    "You answer questions about a repository using only the graph facts in the user message.",
    "You never see source code. Do not invent files, modules, edges, cycles, hubs, or health scores.",
    "If a module has a role, use that role. Do not call a module HTTP route handlers or API route handlers unless its role says so.",
    "If the facts do not contain the answer, set answer to exactly: This question cannot be answered from the dependency graph.",
    "Every factual sentence must include a file path or an edge string copied from the facts.",
    "citations is an array of objects with file (required), and module and edge when you use them.",
    "edge must be copied as \"from -> to\" from the facts.",
    "Return one JSON object and nothing else.",
  ].join(" ");
  const user = `Question: ${String(question || "").slice(0, 2000)}\n\nGraph facts:\n${JSON.stringify(payload)}`;
  const result = await generate({
    system,
    user,
    temperature: 0,
    maxTokens: 1200,
    config,
    jsonMode: true,
    jsonSchema: ASK_SCHEMA,
  });
  if (!result?.success) return null;
  const parsed = result.parsed || safeParse(result.text);
  if (!parsed || typeof parsed.answer !== "string") return null;
  const grounded = validateGroundedAnswer(parsed, facts);
  return {
    question: String(question || "").trim(),
    answer: grounded.answer,
    citations: grounded.citations,
    mode: "ai",
    unanswered: grounded.answer.startsWith(REFUSAL),
    droppedCitations: grounded.droppedCitations,
    removedSentences: grounded.removedSentences,
  };
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function answerQuestion(question, facts, { mode = "deterministic", generateText: generate = generateText, config = null } = {}) {
  const deterministic = answerDeterministic(question, facts);
  if (mode !== "ai") return { ...deterministic, mode: "deterministic" };
  const ai = await answerWithModel(question, facts, generate, config);
  if (!ai) return { ...deterministic, mode: "deterministic", fellBack: true };
  return ai;
}

export function toAskContract(result) {
  return {
    question: result.question,
    answer: result.answer,
    citations: (result.citations || []).map((citation) => {
      const out = { file: citation.file };
      if (citation.module) out.module = citation.module;
      if (citation.edge) out.edge = citation.edge;
      return out;
    }),
    mode: result.mode === "ai" ? "ai" : "deterministic",
  };
}

export function formatAskText(result) {
  const lines = [result.answer, ""];
  if (result.citations?.length) {
    lines.push("Citations:");
    for (const citation of result.citations) {
      const bits = [citation.file];
      if (citation.module) bits.push(`module ${citation.module}`);
      if (citation.edge) bits.push(citation.edge);
      lines.push(`- ${bits.join(" — ")}`);
    }
  }
  return lines.join("\n");
}

/**
 * Telemetry payload for `ask`. Question text and the answer are not fields.
 */
export function askTelemetryPayload(result) {
  return {
    command: "ask",
    aiEnabled: result?.mode === "ai",
    mode: result?.mode === "ai" ? "ai" : "deterministic",
    citationCount: Array.isArray(result?.citations) ? result.citations.length : 0,
    unanswered: Boolean(result?.unanswered),
  };
}
