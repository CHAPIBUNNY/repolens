// Generate a deterministic RepoLens document set for the evaluator.
// AI is forced off so scoring does not call a network provider.

import fs from "node:fs/promises";
import path from "node:path";
import { answerQuestion } from "../src/ask/answer.js";
import { loadRepositoryFacts } from "../src/ask/facts.js";
import { loadConfig } from "../src/core/config.js";
import { detectRepoLanguages } from "../src/core/languages.js";
import { scanRepo } from "../src/core/scan.js";
import { generateDocumentSet } from "../src/docs/generate-doc-set.js";
import { writeDocumentSet } from "../src/docs/write-doc-set.js";
import { detectProjectName } from "../src/utils/project-name.js";
import { readMarkdownDir } from "./parse-docs.js";

const OUTPUT_REL = ".repolens/eval-run";

export async function loadEvalConfig(repoRoot) {
  const root = path.resolve(repoRoot);
  const configPath = path.join(root, ".repolens.yml");
  let cfg;
  try {
    await fs.access(configPath);
    cfg = await loadConfig(configPath);
  } catch {
    const detected = await detectRepoLanguages(root);
    cfg = {
      configVersion: 1,
      project: { name: detectProjectName(root) },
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
          "**/.repolens/**",
        ],
      },
      module_roots: detected.moduleRoots,
      __configPath: configPath,
    };
  }
  cfg.ai = { ...(cfg.ai || {}), enabled: false, mode: "off" };
  cfg.__repoRoot = root;
  cfg.documentation = {
    ...(cfg.documentation || {}),
    output_dir: OUTPUT_REL,
    include_artifacts: false,
  };
  return cfg;
}

async function withDeterministicAi(fn) {
  const previous = process.env.REPOLENS_AI_ENABLED;
  delete process.env.REPOLENS_AI_ENABLED;
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env.REPOLENS_AI_ENABLED;
    else process.env.REPOLENS_AI_ENABLED = previous;
  }
}

async function clearDriftBaseline(repoRoot) {
  await fs.rm(path.join(repoRoot, ".repolens", "architecture-baseline.json"), { force: true });
}

export async function generateRepoDocs(repoRoot) {
  const root = path.resolve(repoRoot);
  const cfg = await loadEvalConfig(root);
  const docsDir = path.join(root, OUTPUT_REL);
  await fs.rm(docsDir, { recursive: true, force: true });
  await clearDriftBaseline(root);
  const docSet = await withDeterministicAi(async () => {
    const scan = await scanRepo(cfg);
    return generateDocumentSet(scan, cfg, null);
  });
  await writeDocumentSet(docSet, root);
  const documents = await readMarkdownDir(docsDir);
  return { docsDir, documents };
}

export async function collectAsk(repoRoot) {
  const root = path.resolve(repoRoot);
  const cfg = await loadEvalConfig(root);
  return withDeterministicAi(async () => {
    const loaded = await loadRepositoryFacts(root, cfg);
    const cycles = await answerQuestion("what cycles are there?", loaded.facts);
    const hubs = await answerQuestion("what are the hubs?", loaded.facts);
    return { cycles, hubs };
  });
}
