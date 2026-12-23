// Honesty fixes in 1.20.3, observed on isomorphic-git/isomorphic-git.
// JSDoc-only typedef files are not runtime hubs, and src/api is not an HTTP
// route module unless the project actually serves HTTP.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyzeDependencyGraph } from "../src/analyzers/dependency-graph.js";
import { classifyDocOnlyCandidate } from "../src/analyzers/doc-only.js";
import { buildAIContext } from "../src/analyzers/context-builder.js";
import { scanRepo } from "../src/core/scan.js";
import { renderModuleCatalog } from "../src/renderers/render.js";
import { renderSystemMap } from "../src/renderers/renderMap.js";
import {
  describeOnboardingModule,
  generateArchitectureOverview,
  generateDeveloperOnboarding,
  generateExecutiveSummary,
} from "../src/ai/generate-sections.js";
import { answerDeterministic } from "../src/ask/answer.js";
import { buildAskFacts } from "../src/ask/facts.js";

let tempDir;

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-1203-"));
});

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

async function write(rel, content) {
  const file = path.join(tempDir, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
  return rel;
}

const HTTP_LABEL = /API route handlers|HTTP route handlers|API layer and route handlers|Handles HTTP requests/;

describe("JSDoc-only typedef files are not architecture hubs", () => {
  it("classifies comment-only files and side-effect imports of them as doc-only candidates", () => {
    const httpOnly = `/**\n * @typedef {Object} GitProgressEvent\n * @property {string} phase\n */\n`;
    const chained = `import './typedefs-http.js'\n\n/**\n * @typedef {Object} CommitObject\n * @property {string} message\n * @callback WalkerMap\n */\n`;
    const emptyExport = `/**\n * @callback WalkerMap\n * @param {string} filename\n */\nexport {}\n`;
    const runtime = `/**\n * @typedef {string} Name\n */\nexport function join(a, b) { return a + b; }\n`;
    expect(classifyDocOnlyCandidate(httpOnly)).toEqual({ candidate: true, runtimeSpecifiers: [] });
    expect(classifyDocOnlyCandidate(chained)).toEqual({ candidate: true, runtimeSpecifiers: ["./typedefs-http.js"] });
    expect(classifyDocOnlyCandidate(emptyExport)).toEqual({ candidate: true, runtimeSpecifiers: [] });
    expect(classifyDocOnlyCandidate(runtime).candidate).toBe(false);
    expect(classifyDocOnlyCandidate(`import { join } from './utils/join.js'\n`).candidate).toBe(false);
  });

  it("keeps real runtime hubs and does not flag a JSDoc typedef file for splitting", async () => {
    const files = [];
    files.push(await write("src/typedefs-http.js", `/**\n * @typedef {Object} GitProgressEvent\n * @property {string} phase\n * @callback ProgressCallback\n */\n`));
    files.push(await write("src/typedefs.js", `import './typedefs-http.js'\n\n/**\n * @typedef {Object} CommitObject\n * @property {string} message\n * @callback MessageCallback\n */\n`));
    files.push(await write("src/empty-typedefs.js", `/**\n * @typedef {Object} Stat\n * @property {number} size\n */\nexport {}\n`));
    files.push(await write("src/utils/join.js", `/**\n * @param {string[]} parts\n */\nexport function join(...parts) { return parts.join("/"); }\n`));
    files.push(await write("src/utils/assertParameter.js", `export function assertParameter(name, value) { if (value == null) throw new Error(name); }\n`));
    files.push(await write("src/models/FileSystem.js", `export class FileSystem { read() { return null; } }\n`));
    files.push(await write("src/barrel.js", `import { join } from "./utils/join.js";\n/** @typedef {string} Name */\nexport const barrel = join("a");\n`));
    for (const name of ["clone", "commit", "fetch", "push", "pull", "checkout"]) {
      files.push(await write(
        `src/api/${name}.js`,
        `import '../typedefs.js'\nimport '../empty-typedefs.js'\nimport { join } from '../utils/join.js'\nimport { assertParameter } from '../utils/assertParameter.js'\nimport { FileSystem } from '../models/FileSystem.js'\nexport async function ${name}() { assertParameter("fs", FileSystem); return join("git", "${name}"); }\n`,
      ));
    }
    for (let i = 0; i < 12; i += 1) {
      files.push(await write(`src/commands/c${i}.js`, `import '../typedefs.js'\nexport const id = ${i};\n`));
    }
    files.push(await write("src/use-barrel.js", `import { barrel } from "./barrel.js";\nexport const value = barrel;\n`));

    const graph = await analyzeDependencyGraph(files, tempDir);
    const hubKeys = graph.stats.hubs.map((hub) => hub.key);
    expect(hubKeys).toEqual(expect.arrayContaining([
      "src/utils/join",
      "src/utils/assertParameter",
      "src/models/FileSystem",
    ]));
    expect(hubKeys.some((key) => key.includes("typedefs"))).toBe(false);
    expect(graph.nodes.find((node) => node.key === "src/typedefs").importedBy).toEqual([]);
    expect(graph.nodes.find((node) => node.key === "src/utils/join").importedBy.length).toBeGreaterThanOrEqual(6);
    expect(graph.typeOnlyEdges.some((edge) => edge.to === "src/typedefs" && edge.reason === "jsdoc")).toBe(true);
    expect(graph.edges.some((edge) => edge.to === "src/utils/join")).toBe(true);
    expect(graph.edges.some((edge) => edge.to === "src/barrel")).toBe(true);

    const top = graph.stats.hubs[0];
    expect(top.importedBy > graph.stats.sourceFiles * 0.3).toBe(false);
    const context = {
      project: { name: "isomorphic-git", kind: "library", modulesDetected: 4, filesScanned: files.length },
      patterns: [],
      domains: [],
      topModules: [],
      techStack: { frameworks: [], languages: ["JavaScript"], buildTools: [], testFrameworks: [] },
      routes: { pages: [], apis: [] },
    };
    const summary = await generateExecutiveSummary(context, { depGraph: graph }, { ai: { enabled: false } });
    expect(summary).not.toMatch(/Consider splitting/);
    expect(summary).not.toMatch(/typedefs/);
    expect(summary).toMatch(/src\/utils\/join/);

    const facts = buildAskFacts({ modules: [], metadata: {}, api: [] }, graph, null);
    const hubs = answerDeterministic("what are the hubs?", facts);
    expect(hubs.answer).toMatch(/src\/utils\/join/);
    expect(hubs.answer).not.toMatch(/typedefs/);
    const why = answerDeterministic("why is src/typedefs a hub?", facts);
    expect(why.answer).toMatch(/not a runtime hub/);
    expect(why.answer).toMatch(/type-only/);
    const real = answerDeterministic("why is src/utils/join a hub?", facts);
    expect(real.answer).toMatch(/src\/utils\/join\.js is a hub/);
  });
});

describe("src/api in a non-HTTP library is not route handlers", () => {
  it("describes a JS library api module as a public library API", async () => {
    await write("package.json", JSON.stringify({
      name: "git-lib",
      main: "src/index.js",
      exports: { ".": "./src/index.js" },
    }));
    await write("src/index.js", `export { clone } from "./api/clone.js";\nexport { commit } from "./api/commit.js";\n`);
    await write("src/api/clone.js", `export async function clone() { return "clone"; }\n`);
    await write("src/api/commit.js", `export async function commit() { return "commit"; }\n`);
    await write("src/utils/join.js", `export function join() { return ""; }\n`);
    const config = {
      __repoRoot: tempDir,
      module_roots: ["src"],
      scan: { include: ["**/*.{js,mjs,cjs}"], ignore: ["**/node_modules/**"] },
      project: { name: "git-lib" },
    };
    const scan = await scanRepo(config);
    const graph = await analyzeDependencyGraph(scan._files, tempDir);
    const catalog = renderModuleCatalog({ project: { name: "git-lib" } }, scan, {}, graph);
    const map = renderSystemMap(scan, {}, graph);
    const context = buildAIContext(scan, config, graph);
    const overview = await generateArchitectureOverview(context, { depGraph: graph }, { ai: { enabled: false } });
    const onboarding = await generateDeveloperOnboarding(context, { depGraph: graph }, { ai: { enabled: false } });
    const docs = [catalog, map, overview, onboarding].join("\n");
    expect(catalog).toMatch(/`src\/api` \| 2 \| Public library API/);
    expect(docs).not.toMatch(HTTP_LABEL);
    expect(overview).toMatch(/Public library API/);
    expect(context.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(false);
    expect(describeOnboardingModule("src/api")).toBe("Public library API");

    const facts = buildAskFacts(scan, graph, null);
    const where = answerDeterministic("where is src/api/clone.js", facts);
    expect(where.answer).toMatch(/module src\/api \(Public library API\)/);
    expect(where.answer).not.toMatch(HTTP_LABEL);
  });

  it("keeps HTTP route-handler labels for Express, FastAPI, and Next.js", async () => {
    await write("package.json", JSON.stringify({
      name: "web",
      dependencies: { express: "^4.18.0" },
    }));
    await write("src/api/users.js", `import express from "express";\nconst app = express();\napp.get("/users", (req, res) => res.send("ok"));\nexport default app;\n`);
    const config = {
      __repoRoot: tempDir,
      module_roots: ["src"],
      scan: { include: ["**/*.{js,mjs,cjs}"], ignore: ["**/node_modules/**"] },
      project: { name: "web" },
    };
    const scan = await scanRepo(config);
    const graph = await analyzeDependencyGraph(scan._files, tempDir);
    const catalog = renderModuleCatalog({ project: { name: "web" } }, scan, {}, graph);
    const context = buildAIContext(scan, config, graph);
    const overview = await generateArchitectureOverview(context, { depGraph: graph }, { ai: { enabled: false } });
    expect(catalog).toMatch(/API route handlers/);
    expect(overview).toMatch(/API layer and route handlers|Handles HTTP requests/);
    expect(context.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);
    const facts = buildAskFacts(scan, graph, null);
    const where = answerDeterministic("where is src/api/users.js", facts);
    expect(where.answer).toMatch(/API layer and route handlers/);

    const fastapi = buildAIContext(
      {
        filesCount: 4,
        modules: [{ key: "src/api", fileCount: 4 }],
        api: [],
        pages: [],
        metadata: { frameworks: ["FastAPI"], languages: new Set(["Python"]), projectKind: "library" },
      },
      { project: { name: "py-api" } },
      { nodes: [], edges: [], cycles: [], externalDeps: ["fastapi"], stats: { cycles: 0, totalEdges: 1, hubs: [] } },
    );
    const fastapiCatalog = renderModuleCatalog(
      { project: { name: "py-api" } },
      { modules: [{ key: "src/api", fileCount: 4 }], filesCount: 4, api: [], metadata: { frameworks: ["FastAPI"] } },
      {},
      null,
    );
    const fastapiOverview = await generateArchitectureOverview(fastapi, { depGraph: null }, { ai: { enabled: false } });
    expect(fastapiCatalog).toMatch(/API route handlers/);
    expect(fastapiOverview).toMatch(HTTP_LABEL);
    expect(fastapi.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);

    const nextScan = {
      filesCount: 3,
      modules: [{ key: "app/api", fileCount: 2 }, { key: "app/lib", fileCount: 1 }],
      api: [{ file: "app/api/route.js", path: "/api", methods: ["GET"], framework: "Next.js" }],
      pages: [],
      metadata: { frameworks: ["Next.js"], languages: new Set(["JavaScript"]), projectKind: "library" },
    };
    const next = buildAIContext(
      nextScan,
      { project: { name: "next-app" } },
      { nodes: [], edges: [], cycles: [], externalDeps: ["next"], stats: { cycles: 0, totalEdges: 0, hubs: [] } },
    );
    const nextCatalog = renderModuleCatalog({ project: { name: "next-app" } }, nextScan, {}, null);
    const nextOverview = await generateArchitectureOverview(next, { depGraph: null }, { ai: { enabled: false } });
    expect(nextCatalog).toMatch(/API route handlers/);
    expect(nextOverview).toMatch(/API layer and route handlers|Handles HTTP requests/);
    expect(describeOnboardingModule("app/api", { http: true })).toBe("API layer and route handlers");
    expect(next.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);
  });
});
