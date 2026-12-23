// Score one repository: generate docs twice, ask the graph, write a scorecard.
// Used by the offline CLI and by tests. AI stays off.

import path from "node:path";
import { collectAsk, generateRepoDocs } from "./generate.js";
import { evaluateDocumentation } from "./score.js";

export async function scoreRepository(repoRoot, options = {}) {
  const expectations = options.expectations || {};
  const root = path.resolve(repoRoot);
  const first = await generateRepoDocs(root);
  let previousDocuments = null;
  let documents = first.documents;
  if (options.determinism !== false) {
    const second = await generateRepoDocs(root);
    previousDocuments = first.documents;
    documents = second.documents;
  }
  const ask = options.ask === false ? null : await collectAsk(root);
  const threshold = Number.isFinite(options.threshold)
    ? options.threshold
    : expectations.minScore;
  return evaluateDocumentation({
    id: expectations.id || path.basename(root),
    repoRoot: root,
    documents,
    docsDir: first.docsDir,
    previousDocuments,
    ask,
    expectations,
    threshold,
  });
}
