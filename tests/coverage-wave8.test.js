import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { publishDocs } from "../src/publishers/index.js";
import { runDoctor } from "../src/doctor.js";
import {
  createExecutiveSummaryPrompt,
  createSystemOverviewPrompt,
  createBusinessDomainsPrompt,
  createArchitectureOverviewPrompt,
  createDataFlowsPrompt,
  createDeveloperOnboardingPrompt,
  createModuleSummaryPrompt,
  createRouteSummaryPrompt,
  createAPIDocumentationPrompt,
  renderStructuredToMarkdown,
} from "../src/ai/prompts.js";
import { renderArchitectureComment, isForkPullRequest, newHotspots, diffGraphs } from "../src/delivery/architecture-comment.js";
import { ensurePage, replacePageContent } from "../src/publishers/notion.js";

vi.mock("../src/publishers/publish.js", () => ({
  publishToNotion: vi.fn(async () => {}),
}));
vi.mock("../src/publishers/confluence.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, publishToConfluence: vi.fn(async () => {}) };
});
vi.mock("../src/publishers/github-wiki.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, publishToGitHubWiki: vi.fn(async () => {}) };
});
vi.mock("../src/publishers/obsidian.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, publishToObsidian: vi.fn(async () => {}) };
});

describe("publisher success paths, doctor, prompts, and comments", () => {
  let tempDir;
  let previousCwd;
  const previous = {};

  beforeEach(async () => {
    previousCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wave8-"));
    process.chdir(tempDir);
    for (const key of [
      "NOTION_TOKEN", "NOTION_PARENT_PAGE_ID", "CONFLUENCE_URL", "CONFLUENCE_EMAIL",
      "CONFLUENCE_API_TOKEN", "CONFLUENCE_SPACE_KEY", "GITHUB_TOKEN", "GITHUB_REF_NAME",
    ]) previous[key] = process.env[key];
    process.env.GITHUB_REF_NAME = "main";
  });

  afterEach(async () => {
    process.chdir(previousCwd);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("publishes to remote targets when credentials and branch rules allow it", async () => {
    process.env.NOTION_TOKEN = "secret_testtokenvalue000000000000000000";
    process.env.NOTION_PARENT_PAGE_ID = "parentpageidparentpageidparent12";
    process.env.CONFLUENCE_URL = "https://example.atlassian.net/wiki";
    process.env.CONFLUENCE_EMAIL = "dev@example.com";
    process.env.CONFLUENCE_API_TOKEN = "token";
    process.env.CONFLUENCE_SPACE_KEY = "DOCS";
    process.env.GITHUB_TOKEN = "ghs_test";
    await publishDocs(
      {
        publishers: ["markdown", "notion", "confluence", "github_wiki", "obsidian"],
        notion: { branches: ["main"] },
        confluence: { branches: ["main"] },
        github_wiki: { branches: ["main"] },
        obsidian: { vault: path.join(tempDir, "vault"), branches: ["main"] },
        __repoRoot: tempDir,
      },
      { system_overview: "# Overview\n" },
      { filesCount: 1, modules: [{ name: "src" }] }
    );
    const overview = await fs.readFile(path.join(tempDir, ".repolens", "system_overview.md"), "utf8");
    expect(overview).toContain("Overview");
  });

  it("reports doctor failures for a missing setup", async () => {
    const result = await runDoctor(tempDir);
    expect(result.ok).toBe(false);
  });

  it("builds prompts from sparse and rich context", () => {
    const sparse = { projectName: "demo" };
    const rich = {
      projectName: "demo",
      techStack: { frameworks: ["React"], languages: ["TypeScript"] },
      domains: [{ name: "UI" }],
      topModules: [{ key: "src" }],
      routes: { pages: [{ path: "/" }], apis: [{ path: "/health", methods: ["GET"], file: "a.js" }] },
    };
    for (const context of [sparse, rich]) {
      createExecutiveSummaryPrompt(context);
      createSystemOverviewPrompt(context);
      createBusinessDomainsPrompt(context);
      createArchitectureOverviewPrompt(context);
      createDataFlowsPrompt([], context);
      createDeveloperOnboardingPrompt(context);
    }
    createModuleSummaryPrompt({ key: "src", fileCount: 2 }, rich);
    createRouteSummaryPrompt({ path: "/", file: "page.tsx" }, rich);
    createAPIDocumentationPrompt({ path: "/health", methods: ["GET"], file: "a.js" }, rich);
    renderStructuredToMarkdown("architecture_overview", {});
    renderStructuredToMarkdown("data_flows", { flows: "login" });
    renderStructuredToMarkdown("developer_onboarding", {});
  });

  it("renders architecture comments and graph diffs", () => {
    renderArchitectureComment({
      base: "a".repeat(40),
      head: "b".repeat(40),
      diffData: {
        added: ["a.js"],
        removed: ["b.js"],
        modified: ["c.js"],
        addedRoutes: ["GET /x"],
        removedRoutes: ["GET /y"],
        impactedModules: ["src"],
      },
    });
    isForkPullRequest({ pull_request: { head: { repo: { full_name: "fork/repo" } }, base: { repo: { full_name: "org/repo" } } } });
    newHotspots({ hotspots: [] }, { hotspots: [{ file: "a.js", score: 10 }] });
    diffGraphs({ nodes: [], edges: [] }, { nodes: [{ key: "a" }], edges: [] });
  });
});

describe("notion error responses", () => {
  let originalFetch;
  let tempDir;
  let previousCwd;

  beforeEach(async () => {
    previousCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-notion-err-"));
    process.chdir(tempDir);
    process.env.NOTION_TOKEN = "secret_testtokenvalue000000000000000000";
    originalFetch = globalThis.fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    process.chdir(previousCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("surfaces Notion API errors", async () => {
    globalThis.fetch = async () => new Response("nope", { status: 401 });
    await expect(ensurePage("parent", "Title", `err-${Date.now()}`)).rejects.toThrow(/Notion API error/);
    globalThis.fetch = async () => new Response(JSON.stringify({ results: [{ id: "b1", archived: false }] }), { status: 200 });
    await replacePageContent("page-err", "");
  });
});
