// CLI for `npm run eval:docs`.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURE_SPECS, REPOLENS_EXPECTATIONS, materializeFixtures } from "./fixtures.js";
import { scoreRepository } from "./repository.js";
import { renderScorecard, scorecardDocument } from "./score.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const HELP = `Usage: npm run eval:docs -- [options]

Generate deterministic RepoLens docs and score them. No network and no AI.

Options:
  --repo <path>     Score this repository instead of RepoLens plus the fixtures
  --out <dir>       Write scorecard.md and scorecard.json (default: eval/out)
  --threshold <n>   Override the pass threshold (0-100)
  --only <id>       Fixture id: ${FIXTURE_SPECS.map((spec) => spec.id).join(", ")}, or repolens
  --no-ask          Do not compare ask output
  --once            Generate docs once (skip the determinism comparison)
  --help            Show this help
`;

function parseArgs(argv) {
  const opts = {
    out: path.join(repoRoot, "eval", "out"),
    ask: true,
    determinism: true,
    only: "",
    repo: "",
    threshold: undefined,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--no-ask") opts.ask = false;
    else if (arg === "--once") opts.determinism = false;
    else if (arg === "--repo") opts.repo = argv[++i] || "";
    else if (arg === "--out") opts.out = argv[++i] || opts.out;
    else if (arg === "--only") opts.only = argv[++i] || "";
    else if (arg === "--threshold") opts.threshold = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

async function writeScorecard(outDir, cards) {
  await fs.mkdir(outDir, { recursive: true });
  const markdown = renderScorecard(cards);
  const json = {
    ...scorecardDocument(cards),
    generatedAt: new Date().toISOString(),
  };
  await fs.writeFile(path.join(outDir, "scorecard.md"), markdown);
  await fs.writeFile(path.join(outDir, "scorecard.json"), `${JSON.stringify(json, null, 2)}\n`);
  return markdown;
}

export async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  const scoreOpts = {
    ask: opts.ask,
    determinism: opts.determinism,
    threshold: Number.isFinite(opts.threshold) ? opts.threshold : undefined,
  };
  const cards = [];
  if (opts.repo) {
    cards.push(await scoreRepository(path.resolve(opts.repo), {
      ...scoreOpts,
      expectations: { id: path.basename(path.resolve(opts.repo)), minScore: opts.threshold ?? 70 },
    }));
  } else {
    const fixtureParent = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-doc-eval-"));
    try {
      const fixtures = await materializeFixtures(fixtureParent);
      const selected = [];
      if (!opts.only || opts.only === "repolens") {
        selected.push({ repoRoot, expectations: REPOLENS_EXPECTATIONS });
      }
      for (const fixture of fixtures) {
        if (opts.only && opts.only !== fixture.id) continue;
        selected.push({ repoRoot: fixture.repoRoot, expectations: fixture.expectations });
      }
      if (selected.length === 0) throw new Error(`Unknown --only id: ${opts.only}`);
      for (const target of selected) {
        cards.push(await scoreRepository(target.repoRoot, { ...scoreOpts, expectations: target.expectations }));
      }
    } finally {
      await fs.rm(fixtureParent, { recursive: true, force: true });
    }
  }
  const markdown = await writeScorecard(path.resolve(opts.out), cards);
  console.log(markdown);
  return cards.every((card) => card.passed) ? 0 : 1;
}
