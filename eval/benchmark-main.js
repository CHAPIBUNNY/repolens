// CLI for `npm run eval:docs:benchmark`.

import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scoreRepository } from "./repository.js";
import { applyBaseline, renderScorecard, scorecardDocument } from "./score.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(repoRoot, "eval", "manifest.json");
const defaultBaselinePath = path.join(repoRoot, "eval", "baseline.json");

const HELP = `Usage: npm run eval:docs:benchmark -- [options]

Shallow-clone the pinned repositories in eval/manifest.json, generate docs, and score them.
Exits non-zero when a score is below minScore, an error finding is present, or the score
drops further than the tolerance in eval/baseline.json when that file exists.

Options:
  --out <dir>         Write scorecard.md and scorecard.json (default: eval/out)
  --only <id>         Score one manifest id
  --baseline <file>   Baseline JSON (default: eval/baseline.json when it exists)
  --write-baseline    Overwrite the baseline with this run's scores
  --keep              Leave the clones on disk
  --help              Show this help
`;

function parseArgs(argv) {
  const opts = {
    out: path.join(repoRoot, "eval", "out"),
    only: "",
    baseline: defaultBaselinePath,
    writeBaseline: false,
    keep: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--write-baseline") opts.writeBaseline = true;
    else if (arg === "--keep") opts.keep = true;
    else if (arg === "--out") opts.out = argv[++i] || opts.out;
    else if (arg === "--only") opts.only = argv[++i] || "";
    else if (arg === "--baseline") opts.baseline = argv[++i] || "";
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function git(args, cwd) {
  try {
    execFileSync("git", args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 180000,
    });
  } catch (error) {
    const stderr = error.stderr?.toString?.() || error.message;
    throw new Error(`git ${args.join(" ")} failed: ${stderr.trim()}`);
  }
}

export async function clonePinned(spec, dest) {
  await fs.rm(dest, { recursive: true, force: true });
  await fs.mkdir(dest, { recursive: true });
  git(["init"], dest);
  git(["remote", "add", "origin", `https://github.com/${spec.owner}/${spec.repo}.git`], dest);
  git(["fetch", "--depth", "1", "origin", spec.sha], dest);
  git(["checkout", "--detach", "FETCH_HEAD"], dest);
}

async function readJsonIfPresent(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const specs = (manifest.repos || []).filter((spec) => !opts.only || spec.id === opts.only);
  if (specs.length === 0) throw new Error(`Unknown --only id: ${opts.only}`);
  const baseline = opts.baseline ? await readJsonIfPresent(path.resolve(opts.baseline)) : null;
  const work = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-doc-benchmark-"));
  const cards = [];
  try {
    for (const spec of specs) {
      const dest = path.join(work, spec.id);
      process.stderr.write(`Cloning ${spec.owner}/${spec.repo} @ ${spec.sha.slice(0, 12)}\n`);
      await clonePinned(spec, dest);
      const card = await scoreRepository(dest, {
        expectations: {
          id: spec.id,
          kind: spec.kind,
          language: spec.language,
          honesty: spec.honesty,
          monorepo: spec.monorepo,
          forbid: spec.forbid,
          requireFiles: spec.requireFiles,
          minScore: spec.minScore,
        },
      });
      cards.push(applyBaseline(card, baseline || { tolerance: manifest.tolerance, repos: {} }));
    }
  } finally {
    if (!opts.keep) await fs.rm(work, { recursive: true, force: true });
  }

  if (opts.writeBaseline) {
    const next = {
      version: 1,
      tolerance: manifest.tolerance ?? 5,
      repos: Object.fromEntries(cards.map((card) => [card.id, { overall: card.overall }])),
    };
    await fs.writeFile(defaultBaselinePath, `${JSON.stringify(next, null, 2)}\n`);
  }

  const outDir = path.resolve(opts.out);
  await fs.mkdir(outDir, { recursive: true });
  let markdown = renderScorecard(cards);
  if (!baseline) {
    markdown += "\nNo baseline file was loaded, so this run did not compare against previous scores.\n";
  }
  await fs.writeFile(path.join(outDir, "scorecard.md"), markdown);
  await fs.writeFile(path.join(outDir, "scorecard.json"), `${JSON.stringify({
    ...scorecardDocument(cards),
    generatedAt: new Date().toISOString(),
    manifest: specs.map((spec) => ({ id: spec.id, sha: spec.sha })),
  }, null, 2)}\n`);
  console.log(markdown);
  return cards.every((card) => card.passed) ? 0 : 1;
}
