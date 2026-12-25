import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  diffBetweenRefs,
  withGitWorktree,
  diffGraphs,
  newHotspots,
  renderArchitectureComment,
  isForkPullRequest,
  writeJobSummary,
  upsertArchitectureComment,
  runPullRequestComment,
} from "../src/delivery/architecture-comment.js";
import { ARCHITECTURE_COMMENT_MARKER } from "../src/delivery/comment-constants.js";
import { answerDeterministic, matchNodes } from "../src/ask/answer.js";
import { buildAskFacts, factsForModel } from "../src/ask/facts.js";
import { runDoctor } from "../src/doctor.js";
import { publishDocs, missingPublisherCredentials } from "../src/publishers/index.js";
import { parseConfluenceUrl, parseNotionInput, runInit } from "../src/init.js";
import {
  sanitizeNoteName,
  rewriteMarkdownToWikilinks,
  resolveVaultRoot,
  resolveVaultFolder,
} from "../src/publishers/obsidian.js";
import { PluginManager } from "../src/plugins/manager.js";

describe("architecture comments, ask facts, doctor, publishers, and init parsers", () => {
  let tempDir;
  const previousCwd = process.cwd();
  const previous = {};

  afterEach(async () => {
    process.chdir(previousCwd);
    vi.unstubAllGlobals();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  function saveEnv(keys) {
    for (const key of keys) previous[key] = process.env[key];
  }

  it("renders architecture comments across empty, large, and failed scores", async () => {
    expect(diffBetweenRefs(process.cwd(), "bad ref", "HEAD").added).toEqual([]);
    await expect(withGitWorktree(process.cwd(), "bad ref", async () => {})).rejects.toThrow(/unsupported/);

    const graphs = diffGraphs(
      { edges: [{ from: "src/a", to: "src/b" }], externalDeps: ["old"] },
      { edges: [{ from: "src/a", to: "src/c" }], externalDeps: ["new"] },
      ["src/a.js"],
    );
    expect(graphs.addedEdges.length + graphs.removedEdges.length).toBeGreaterThan(0);
    expect(diffGraphs(null, null, []).addedEdges).toEqual([]);
    expect(newHotspots({ hotspots: [{ file: "a.js" }] }, { hotspots: [{ file: "a.js" }, { file: "b.js" }] })).toHaveLength(1);
    expect(newHotspots(null, null)).toEqual([]);

    const many = Array.from({ length: 35 }, (_, i) => `src/file-${i}.js`);
    const body = renderArchitectureComment({
      base: "a".repeat(40),
      head: "main",
      diffData: {
        added: many,
        removed: ["gone.js"],
        modified: ["edit.js"],
        impactedModules: many,
      },
      deps: {
        addedDeps: ["zod"],
        removedDeps: ["leftpad"],
        addedEdges: ["src/a -> src/b"],
        removedEdges: ["src/a -> src/c"],
        addedEdgeCount: 1,
        removedEdgeCount: 1,
      },
      baseScore: { ok: true, capped: true, health: { stats: { avgScore: 70, totalFiles: 10 }, hotspots: [] } },
      headScore: { ok: true, health: { stats: { avgScore: 80, totalFiles: 12 }, hotspots: [{ file: "hot.js", score: 40, grade: "F" }] } },
      hotspots: [{ file: "hot.js", score: 40, grade: "F" }],
    });
    expect(body).toContain("more");
    expect(body).toContain("Scoring stopped");

    const failed = renderArchitectureComment({
      base: "HEAD",
      head: "HEAD",
      diffData: { added: [], removed: [], modified: [], impactedModules: [] },
      deps: { addedDeps: [], removedDeps: [], addedEdges: [], removedEdges: [], addedEdgeCount: 0, removedEdgeCount: 0 },
      baseScore: { ok: false, error: "missing" },
      headScore: { ok: true, health: { stats: {} } },
      hotspots: [],
    });
    expect(failed).toContain("unavailable");

    const huge = renderArchitectureComment({
      base: "HEAD",
      head: "HEAD",
      diffData: {
        added: Array.from({ length: 4000 }, (_, i) => `src/${"x".repeat(20)}-${i}.js`),
        removed: [],
        modified: [],
        impactedModules: [],
      },
      deps: { addedDeps: [], removedDeps: [], addedEdges: [], removedEdges: [], addedEdgeCount: 0, removedEdgeCount: 0 },
      baseScore: { ok: true, health: { stats: { avgScore: 90, totalFiles: 1 }, hotspots: [] } },
      headScore: { ok: true, health: { stats: { avgScore: 50, totalFiles: 1 }, hotspots: [] } },
      hotspots: [],
    });
    expect(huge.length).toBeLessThanOrEqual(60000);

    expect(isForkPullRequest({})).toBe(false);
    expect(isForkPullRequest({ pull_request: { head: { repo: { fork: true } } } })).toBe(true);
    expect(isForkPullRequest({
      pull_request: {
        head: { repo: { full_name: "fork/repo" } },
        base: { repo: { full_name: "octo/repo" } },
      },
    })).toBe(true);
    expect(isForkPullRequest({
      pull_request: {
        head: { repo: { full_name: "octo/repo" } },
        base: { repo: { full_name: "octo/repo" } },
      },
    })).toBe(false);

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-comment-"));
    expect(await writeJobSummary("hello", null)).toBe(false);
    const summaryFile = path.join(tempDir, "summary.md");
    expect(await writeJobSummary("hello\n", summaryFile)).toBe(true);
    expect(await writeJobSummary("again", summaryFile)).toBe(true);

    const calls = [];
    const created = await upsertArchitectureComment({
      owner: "octo",
      repo: "hello",
      issueNumber: 3,
      body: `${ARCHITECTURE_COMMENT_MARKER}\nbody`,
      request: async (method, urlPath, payload) => {
        calls.push({ method, urlPath, payload });
        if (method === "GET") return [];
        return { id: 9 };
      },
    });
    expect(created.action).toBe("created");

    const updated = await upsertArchitectureComment({
      owner: "octo",
      repo: "hello",
      issueNumber: 3,
      body: `${ARCHITECTURE_COMMENT_MARKER}\nbody`,
      request: async (method) => {
        if (method === "GET") return [{ id: 4, body: `${ARCHITECTURE_COMMENT_MARKER}\nold` }];
        return { id: 4 };
      },
    });
    expect(updated.action).toBe("updated");

    expect(await runPullRequestComment({
      env: { GITHUB_EVENT_NAME: "push" },
      stdout: () => {},
    })).toBe(0);
    expect(await runPullRequestComment({ env: {}, stdout: () => {} })).toBe(2);
    expect(await runPullRequestComment({
      base: "bad ref",
      head: "HEAD",
      env: {},
      stdout: () => {},
    })).toBe(2);
  });

  it("answers remaining ask intents from sparse and Go facts", () => {
    const facts = {
      nodes: [
        { key: "src/lib/helpers", file: "src/lib/helpers.js", imports: [], importedBy: [], externalImports: [] },
        { key: "pkg", file: "pkg/util.go", imports: ["fmt"], importedBy: [] },
        { key: "pkg", file: "pkg", goPackage: true, goImportPath: "example.com/app/pkg", imports: ["fmt"], importedBy: ["cmd"] },
        { key: "lonely", file: "lonely.js", imports: [], importedBy: [], externalImports: ["zod"] },
      ],
      edges: [],
      hubs: [],
      cycles: [],
      orphans: [],
      modules: [{ key: "src/lib/helpers" }, { key: "" }, { key: "src/lib" }],
      layoutDirs: ["docs"],
      coverage: { status: "unsupported", analyzed: [], unanalyzed: ["Rust"] },
      typeOnlyEdges: [{ to: "src/lib/helpers", toFile: "src/lib/helpers.js" }],
      health: [],
    };
    expect(matchNodes("helpers", facts).length).toBeGreaterThan(0);
    for (const question of [
      "where is helpers",
      "where is docs",
      "where is x",
      "what depends on lonely",
      "what depends on helpers",
      "imports of helpers",
      "imports of pkg/util.go",
      "imports of lonely",
      "why is helpers a hub",
      "what are the hubs",
      "which files are orphans",
      "which modules are riskiest",
      "what depends on missing",
    ]) {
      expect(answerDeterministic(question, facts).question).toBe(question);
    }
    expect(answerDeterministic("what are the hubs", { hubs: [], coverage: { status: "full" } }).answer).toContain("no hubs");
    expect(answerDeterministic("which files are orphans", { orphans: [] }).answer).toContain("orphan");
    expect(answerDeterministic("which modules are riskiest", { health: [], hubs: [] }).answer.length).toBeGreaterThan(10);

    const built = buildAskFacts(
      {
        modules: [{ key: "", fileCount: 0 }, { key: "src", fileCount: 2, flat: true }, { key: "app", fileCount: 1 }],
        metadata: { frameworks: ["Express"], layoutDirs: ["src"] },
        api: [{ path: "/health" }],
      },
      {
        nodes: [
          { key: "src", imports: null, importedBy: null, externalImports: ["express"] },
          { key: "app", file: "app.js" },
        ],
        edges: [{ from: "app", to: "src" }, { from: "missing", to: "gone" }],
        cycles: [["src", "app", "src"], "skip"],
        typeOnlyReports: [{ path: ["a", "b"] }, { path: null }],
        deferredReports: [{ path: ["c", "d"] }],
        typeOnlyEdges: [{ from: "a", to: "b" }],
        orphanFiles: [{ key: "lonely" }],
        stats: { hubs: [{ key: "src", importedBy: 2 }], hubPackages: [{ name: "pkg", dir: "pkg", importedBy: 1 }], typeOnlyCycles: 1, deferredCycles: 1 },
        externalDeps: ["express"],
      },
      { modules: [{ file: "src/a.js", score: 40, grade: "F" }, { score: 10 }] },
    );
    expect(built.modules.length).toBeGreaterThan(0);
    expect(built.moduleForFile("src/a.js")).toBe("src");
    expect(built.moduleForFile("app.js")).toBeTruthy();
    expect(built.moduleForFile("")).toBe("src");
    expect(factsForModel(built).modules.length).toBeGreaterThan(0);
    expect(factsForModel({}).modules).toEqual([]);
  });

  it("runs doctor against a complete multi-publisher setup", async () => {
    saveEnv([
      "NOTION_TOKEN", "NOTION_PARENT_PAGE_ID", "CONFLUENCE_URL", "CONFLUENCE_EMAIL",
      "CONFLUENCE_API_TOKEN", "CONFLUENCE_SPACE_KEY", "CONFLUENCE_PARENT_PAGE_ID",
      "GITHUB_TOKEN", "SLACK_WEBHOOK_URL", "REPOLENS_AI_ENABLED", "REPOLENS_AI_API_KEY",
      "REPOLENS_AI_PROVIDER",
    ]);
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-doctor-full-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.mkdir(path.join(tempDir, "app"));
    await fs.mkdir(path.join(tempDir, ".github", "workflows"), { recursive: true });
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), `configVersion: 1
project:
  name: Doctor
publishers:
  - markdown
  - notion
  - confluence
  - github_wiki
  - obsidian
scan:
  include:
    - "src/**/*.js"
  ignore:
    - "node_modules/**"
module_roots:
  - src
outputs:
  pages:
    - key: system_overview
      title: System Overview
obsidian:
  vault: ${JSON.stringify(path.join(tempDir, "vault"))}
slack:
  enabled: true
ai:
  enabled: true
`);
    await fs.writeFile(path.join(tempDir, ".github", "workflows", "repolens.yml"), "name: docs\n");
    await fs.writeFile(path.join(tempDir, ".env.example"), "NOTION_TOKEN=\n");
    await fs.writeFile(path.join(tempDir, "README.repolens.md"), "# docs\n");
    process.env.NOTION_TOKEN = "secret";
    process.env.NOTION_PARENT_PAGE_ID = "page";
    process.env.CONFLUENCE_URL = "https://example.atlassian.net/wiki";
    process.env.CONFLUENCE_EMAIL = "dev@example.com";
    process.env.CONFLUENCE_API_TOKEN = "token";
    process.env.CONFLUENCE_SPACE_KEY = "DOCS";
    process.env.CONFLUENCE_PARENT_PAGE_ID = "1";
    process.env.GITHUB_TOKEN = "ghs";
    process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/T/B/X";
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_API_KEY = "key";
    const result = await runDoctor(tempDir);
    expect(result).toBeTruthy();

    process.env.SLACK_WEBHOOK_URL = "http://example.test/not-slack";
    await runDoctor(tempDir);
    delete process.env.SLACK_WEBHOOK_URL;
    await runDoctor(tempDir);
  });

  it("publishes skip, cache, plugin, and notification branches", async () => {
    saveEnv([
      "NOTION_TOKEN", "NOTION_PARENT_PAGE_ID", "CONFLUENCE_URL", "CONFLUENCE_EMAIL",
      "CONFLUENCE_API_TOKEN", "CONFLUENCE_SPACE_KEY", "GITHUB_TOKEN", "GITHUB_REF_NAME",
      "DISCORD_WEBHOOK_URL", "SLACK_WEBHOOK_URL", "GITHUB_SHA", "GITHUB_EVENT_NAME",
    ]);
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-publish-more-"));
    process.chdir(tempDir);
    process.env.GITHUB_REF_NAME = "feature";
    delete process.env.NOTION_TOKEN;
    delete process.env.CONFLUENCE_URL;
    delete process.env.GITHUB_TOKEN;

    expect(missingPublisherCredentials({}).length).toBe(0);
    expect(missingPublisherCredentials({ publishers: ["obsidian"], obsidian: {} }).length).toBeGreaterThan(0);
    expect(missingPublisherCredentials({ publishers: ["obsidian"], obsidian: { vault: "  " } }).length).toBeGreaterThan(0);

    await publishDocs(
      {
        publishers: ["notion", "confluence", "github_wiki", "obsidian"],
        notion: { branches: ["main"] },
        confluence: { branches: ["main"] },
        github_wiki: { branches: ["main"] },
        obsidian: { vault: path.join(tempDir, "vault"), branches: ["main"] },
        discord: { enabled: true, branches: ["main"], notifyOn: "always" },
        __repoRoot: tempDir,
      },
      { system_overview: "# Overview\n" },
      { filesCount: 1, modules: [{ name: "src" }] },
    );

    const plugins = new PluginManager([{
      name: "custom",
      renderers: {},
      publishers: {
        custom: { publish: async () => { throw new Error("plugin failed"); } },
      },
      hooks: {},
    }]);
    await publishDocs(
      { publishers: ["markdown", "custom"], __repoRoot: tempDir },
      { system_overview: "# Overview again\n" },
      { filesCount: 2, modules: [] },
      plugins,
    );
    await publishDocs(
      { publishers: ["markdown"], __repoRoot: tempDir },
      { system_overview: "# Overview again\n" },
      { filesCount: 2 },
    );
  });

  it("parses init identifiers and writes a quick setup", async () => {
    expect(parseNotionInput("").pageId).toBeNull();
    expect(parseNotionInput("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").pageId).toHaveLength(32);
    expect(parseNotionInput("https://www.notion.so/Title-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").isUrl).toBe(true);
    expect(parseNotionInput("https://www.notion.so/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa").pageId).toHaveLength(32);
    expect(parseNotionInput("notion.so/not-an-id").pageId).toBeNull();
    expect(parseConfluenceUrl("https://example.atlassian.net/wiki/spaces/DOCS/pages/123")).toBeTruthy();
    expect(parseConfluenceUrl("not a url")).toBeTruthy();

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-quick-"));
    await fs.mkdir(path.join(tempDir, "src"));
    await fs.writeFile(path.join(tempDir, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(tempDir, ".gitignore"), "node_modules\n");
    await runInit(tempDir, { interactive: false });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("markdown");
    await expect(runInit(path.join(tempDir, "missing-dir"), { interactive: false })).rejects.toThrow(/not found/);
  });

  it("covers Obsidian note naming and vault path checks", async () => {
    expect(sanitizeNoteName("Hello World!")).toBeTruthy();
    expect(sanitizeNoteName("")).toBeTruthy();
    const rewritten = rewriteMarkdownToWikilinks(
      "See [Overview](system_overview.md) and ![img](pic.png) and [ext](https://example.test).",
      new Map([["system_overview", "System Overview"]]),
    );
    expect(rewritten).toContain("[[");

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-vault-"));
    await expect(resolveVaultRoot({ __repoRoot: tempDir }, "")).rejects.toBeTruthy();
    await expect(resolveVaultRoot({ __repoRoot: tempDir }, "bad\0vault")).rejects.toBeTruthy();
    const vault = path.join(tempDir, "vault");
    await fs.mkdir(vault);
    const root = await resolveVaultRoot({ __repoRoot: tempDir }, vault);
    expect(root).toBeTruthy();
    await expect(resolveVaultFolder(root, "../outside")).rejects.toBeTruthy();
    await expect(resolveVaultFolder(root, "bad\0folder")).rejects.toBeTruthy();
    const folder = await resolveVaultFolder(root, "RepoLens/demo");
    expect(folder).toBeTruthy();
  });
});
