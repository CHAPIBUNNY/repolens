// Small repositories the offline suite generates and scores.
// They stay in a temp directory. Nothing here is published.

import fs from "node:fs/promises";
import path from "node:path";

async function writeFile(root, rel, contents) {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, contents);
}

async function writeRepoMeta(root, name) {
  await writeFile(root, "README.md", `# ${name}\n\nSample repository used by the doc-quality evaluator.\n`);
  await writeFile(root, "CHANGELOG.md", `# Changelog\n\n## 1.0.0\n\nInitial sample.\n`);
  await writeFile(root, "CONTRIBUTING.md", `# Contributing\n\nThis sample is scored locally. It is not a published project.\n`);
}

async function buildLibrary(root) {
  await writeRepoMeta(root, "sample-lib");
  await writeFile(root, "package.json", `${JSON.stringify({
    name: "sample-lib",
    version: "1.2.0",
    description: "A library of string helpers",
    main: "src/core/index.js",
    keywords: ["library"],
    type: "module",
  }, null, 2)}\n`);
  await writeFile(root, "src/core/index.js", [
    "import { trim } from \"../util/text.js\";",
    "",
    "export function slug(value) {",
    "  return trim(value).toLowerCase().replace(/\\s+/g, \"-\");",
    "}",
    "",
  ].join("\n"));
  await writeFile(root, "src/util/text.js", [
    "export function trim(value) {",
    "  return String(value).trim();",
    "}",
    "",
  ].join("\n"));
}

async function buildWebApi(root) {
  await writeRepoMeta(root, "sample-api");
  await writeFile(root, "package.json", `${JSON.stringify({
    name: "sample-api",
    private: true,
    description: "HTTP API for health checks",
    dependencies: { express: "4.21.2" },
  }, null, 2)}\n`);
  await writeFile(root, "src/core/health.js", [
    "export function status() {",
    "  return { ok: true };",
    "}",
    "",
  ].join("\n"));
  await writeFile(root, "src/api/server.js", [
    "import express from \"express\";",
    "import { status } from \"../core/health.js\";",
    "",
    "export function createApp() {",
    "  const app = express();",
    "  app.get(\"/health\", (req, res) => {",
    "    res.json(status());",
    "  });",
    "  return app;",
    "}",
    "",
  ].join("\n"));
}

async function buildMonorepo(root) {
  await writeRepoMeta(root, "sample-mono");
  await writeFile(root, "package.json", `${JSON.stringify({
    name: "sample-mono",
    private: true,
    description: "Workspace of small packages",
    workspaces: ["packages/*"],
  }, null, 2)}\n`);
  await writeFile(root, "packages/core/package.json", `${JSON.stringify({
    name: "@sample/core",
    version: "1.0.0",
    description: "Core library helpers",
    main: "index.js",
  }, null, 2)}\n`);
  await writeFile(root, "packages/core/index.js", [
    "export function id(value) {",
    "  return value;",
    "}",
    "",
  ].join("\n"));
  await writeFile(root, "packages/util/package.json", `${JSON.stringify({
    name: "@sample/util",
    version: "1.0.0",
    description: "Utility library helpers",
    main: "index.js",
  }, null, 2)}\n`);
  await writeFile(root, "packages/util/index.js", [
    "import { id } from \"../core/index.js\";",
    "",
    "export function label(value) {",
    "  return id(String(value));",
    "}",
    "",
  ].join("\n"));
}

async function buildUnsupportedRuby(root) {
  await writeRepoMeta(root, "sample-ruby");
  await writeFile(root, "Gemfile", [
    "source \"https://rubygems.org\"",
    "gem \"roda\"",
    "",
  ].join("\n"));
  await writeFile(root, "lib/app.rb", [
    "require \"roda\"",
    "",
    "class App < Roda",
    "end",
    "",
  ].join("\n"));
  await writeFile(root, "lib/core/rates.rb", [
    "module Rates",
    "  def self.list",
    "    []",
    "  end",
    "end",
    "",
  ].join("\n"));
}

export const FIXTURE_SPECS = [
  {
    id: "library",
    build: buildLibrary,
    expectations: {
      id: "library",
      kind: "library",
      language: "JavaScript",
      honesty: "supported",
      minScore: 70,
    },
  },
  {
    id: "web-api",
    build: buildWebApi,
    expectations: {
      id: "web-api",
      kind: "api",
      language: "JavaScript",
      honesty: "supported",
      requireFiles: ["05-route-map.md", "06-api-surface.md"],
      minScore: 70,
    },
  },
  {
    id: "monorepo",
    build: buildMonorepo,
    expectations: {
      id: "monorepo",
      language: "JavaScript",
      monorepo: true,
      forbid: ["cli"],
      honesty: "supported",
      minScore: 70,
    },
  },
  {
    id: "unsupported-ruby",
    build: buildUnsupportedRuby,
    expectations: {
      id: "unsupported-ruby",
      language: "Ruby",
      honesty: "unsupported",
      forbid: ["cli"],
      minScore: 70,
    },
  },
];

export async function materializeFixtures(parentDir) {
  const specs = [];
  for (const spec of FIXTURE_SPECS) {
    const repoRoot = path.join(parentDir, spec.id);
    await fs.rm(repoRoot, { recursive: true, force: true });
    await spec.build(repoRoot);
    specs.push({ ...spec, repoRoot });
  }
  return specs;
}

export const REPOLENS_EXPECTATIONS = {
  id: "repolens",
  kind: "cli",
  language: "JavaScript",
  honesty: "supported",
  minScore: 70,
};
