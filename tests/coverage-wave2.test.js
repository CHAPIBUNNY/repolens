import { describe, it, expect, afterEach, vi } from "vitest";
import {
  generateExecutiveSummary,
  generateSystemOverview,
  generateBusinessDomains,
  generateArchitectureOverview,
  generateDataFlows,
  generateDeveloperOnboarding,
  describeOnboardingModule,
} from "../src/ai/generate-sections.js";
import {
  renderGraphQLSchema,
  renderTypeGraph,
  renderDependencyGraph,
  renderArchitectureDrift,
  renderCodeHealth,
  renderSecurityHotspots,
} from "../src/renderers/renderAnalysis.js";
import { parseIntent, matchNodes, answerDeterministic } from "../src/ask/answer.js";
import { validateConfig } from "../src/core/config-schema.js";
import { markdownToNotionBlocks, parseInlineRichText } from "../src/publishers/notion.js";
import { generateText, isAIEnabled, getAIConfig } from "../src/ai/provider.js";
import { renderStructuredToMarkdown } from "../src/ai/prompts.js";

function baseContext(overrides = {}) {
  return {
    project: {
      name: "demo",
      filesScanned: 40,
      modulesDetected: 8,
      apiRoutesDetected: 0,
      pagesDetected: 0,
      ...(overrides.project || {}),
    },
    techStack: {
      frameworks: ["Express"],
      languages: ["JavaScript"],
      buildTools: ["Vite"],
      testFrameworks: ["Vitest"],
      ...(overrides.techStack || {}),
    },
    domains: overrides.domains || [
      { name: "API", moduleCount: 2, fileCount: 8, description: "HTTP handlers" },
      { name: "Core", moduleCount: 1, fileCount: 4 },
    ],
    topModules: overrides.topModules || [
      { key: "src/api", type: "api", fileCount: 6 },
      { key: "src/core", type: "core", fileCount: 4 },
      { key: "src/utils", type: "util", fileCount: 3 },
    ],
    patterns: overrides.patterns || ["Layered architecture"],
    monorepo: overrides.monorepo,
    maturity: overrides.maturity,
    routes: overrides.routes || { pages: [], apis: [{ method: "GET", path: "/health", file: "src/api.js" }] },
    externalApis: overrides.externalApis || [],
    moduleRoots: overrides.moduleRoots || ["src"],
    repoRoots: overrides.repoRoots || ["src", "tests"],
    languages: overrides.languages || ["JavaScript"],
  };
}

const richGraph = {
  stats: {
    totalFiles: 40,
    totalEdges: 55,
    cycles: 2,
    orphans: 3,
    externalDeps: 4,
    documented: 10,
  },
  cycles: [["src/a.js", "src/b.js"]],
  hubs: [{ key: "src/core", fanIn: 8, fanOut: 2 }],
  nodes: [
    { key: "src/a.js", file: "src/a.js", imports: ["src/b.js"], importedBy: [] },
    { key: "src/b.js", file: "src/b.js", imports: [], importedBy: ["src/a.js"] },
  ],
  edges: [{ from: "src/a.js", to: "src/b.js" }],
};

describe("generate-sections fallbacks", () => {
  const variants = [
    baseContext(),
    baseContext({ project: { apiRoutesDetected: 3, pagesDetected: 0, filesScanned: 12, modulesDetected: 2, name: "api" } }),
    baseContext({ project: { apiRoutesDetected: 0, pagesDetected: 4, filesScanned: 12, modulesDetected: 2, name: "web" } }),
    baseContext({ project: { apiRoutesDetected: 2, pagesDetected: 2, filesScanned: 120, modulesDetected: 110, name: "full" } }),
    baseContext({ project: { kind: "library", name: "lib", filesScanned: 9, modulesDetected: 1 } }),
    baseContext({ project: { kind: "cli", lsp: true, name: "tool", filesScanned: 9, modulesDetected: 1 }, patterns: ["CLI tool architecture"] }),
    baseContext({
      project: { kind: "action", githubAction: { file: "action.yml", using: "node20", main: "dist/index.js" }, name: "action", filesScanned: 3, modulesDetected: 1 },
      patterns: ["GitHub Action"],
    }),
    baseContext({
      domains: Array.from({ length: 8 }, (_, i) => ({ name: `Domain${i}`, moduleCount: 1, fileCount: 2 })),
      monorepo: { tool: "npm", packageCount: 3, packages: [{ name: "a" }, { name: "b" }, { name: "c" }] },
      techStack: { frameworks: [], languages: [], buildTools: [], testFrameworks: [] },
    }),
  ];

  it("renders every deterministic section for several project shapes", async () => {
    for (const context of variants) {
      const enrichment = { depGraph: richGraph, flows: [{ name: "login", description: "User signs in through the UI and API.", modules: ["src/api"], steps: ["ui", "api"] }] };
      expect(await generateExecutiveSummary(context, enrichment, {})).toContain("#");
      expect(await generateSystemOverview(context, enrichment, {})).toContain("#");
      expect(await generateBusinessDomains(context, enrichment, {})).toContain("#");
      expect(await generateArchitectureOverview(context, enrichment, {})).toContain("#");
      expect(await generateDataFlows(enrichment.flows, context, enrichment, {})).toContain("#");
      expect(await generateDeveloperOnboarding(context, enrichment, {})).toContain("#");
    }
  });

  it("renders sections with empty enrichment and no graph", async () => {
    const context = baseContext({
      techStack: { frameworks: [], languages: ["Python"], buildTools: [], testFrameworks: [] },
      domains: [],
      topModules: [],
      patterns: [],
    });
    expect(await generateExecutiveSummary(context, {}, {})).toContain("Python");
    expect(await generateDataFlows([], context, {}, {})).toContain("#");
    expect(describeOnboardingModule("src/api", { http: true })).toBeTruthy();
    expect(describeOnboardingModule("tests", {})).toBeTruthy();
  });
});

describe("analysis renderers", () => {
  it("renders GraphQL, types, graph, drift, health, and security variants", () => {
    expect(renderGraphQLSchema({ detected: false })).toContain("No GraphQL");
    expect(renderGraphQLSchema({
      detected: true,
      summary: "schema",
      libraries: ["apollo"],
      types: [{ name: "User", kind: "object", source: "schema.graphql", implements: ["Node"], fields: [{ name: "id", type: "ID" }] }],
      queries: [{ name: "user", type: "User", source: "schema.graphql" }],
      mutations: [{ name: "save", type: "User", source: "schema.graphql" }],
      subscriptions: [{ name: "onUser", type: "User", source: "schema.graphql" }],
      enums: [{ name: "Role", values: ["admin"] }],
      inputs: [{ name: "UserInput", fields: [{ name: "id", type: "ID" }] }],
      interfaces: [{ name: "Node", fields: [{ name: "id", type: "ID" }] }],
      unions: [{ name: "Search", members: ["User"] }],
      resolverFiles: ["src/resolvers.js"],
      resolvers: [{ name: "user", file: "src/resolvers.js" }],
      schemaFiles: ["schema.graphql"],
    })).toContain("User");

    expect(renderTypeGraph({ detected: false })).toContain("No TypeScript");
    expect(renderTypeGraph({
      detected: true,
      summary: "types",
      interfaces: [{ name: "User", extends: ["Base"], source: "src/user.ts" }],
      classes: [{ name: "App", extends: "Base", implements: ["Runnable"], source: "src/app.ts" }],
      typeAliases: [{ name: "Id", refs: ["string"], source: "src/id.ts" }],
      enums: [{ name: "Role", members: ["admin"], source: "src/role.ts" }],
      relationships: [{ from: "App", to: "User", kind: "uses" }],
    })).toContain("User");

    expect(renderDependencyGraph({ nodes: [] })).toContain("No source files");
    expect(renderDependencyGraph({
      nodes: [],
      coverage: { status: "unsupported", analyzed: [], unanalyzed: ["Rust"] },
    })).toContain("Dependency Graph");
    expect(renderDependencyGraph({
      summary: "graph",
      nodes: [{ key: "src/a.js", file: "src/a.js" }, { key: "src/b.js", file: "src/b.js" }],
      edges: [{ from: "src/a.js", to: "src/b.js" }],
      cycles: [["src/a.js", "src/b.js"]],
      typeOnlyCycles: [["src/t.ts", "src/u.ts"]],
      deferredCycles: [["src/d.py", "src/e.py"]],
      hubs: [{ key: "src/a.js", fanIn: 4, fanOut: 1 }],
      orphans: ["src/orphan.js"],
      externalDeps: ["lodash"],
      externalRuntime: ["lodash"],
      externalDev: ["vitest"],
      stats: {
        totalFiles: 3,
        totalEdges: 1,
        cycles: 1,
        orphans: 1,
        orphanFiles: 1,
        externalDeps: 1,
        goPackageEdges: 1,
        typeOnlyCycles: 1,
        typeOnlyEdges: 1,
        deferredCycles: 1,
        deferredEdges: 1,
        docOnlyImports: 1,
        hubs: [{ key: "src/a.js", importedBy: 4 }],
        hubPackages: [{ name: "@demo/core", importedBy: 2 }],
      },
    })).toContain("Hub");

    expect(renderArchitectureDrift({ hasBaseline: false, summary: "none" })).toContain("baseline");
    expect(renderArchitectureDrift({
      hasBaseline: true,
      baselineTimestamp: "2026-01-01",
      summary: "changed",
      drifts: [
        { category: "frameworks", type: "removed", items: ["express"], severity: "critical" },
        { category: "modules", type: "removed", items: ["src"], severity: "warning" },
        { category: "api", type: "added", items: ["GET:/x"], severity: "info" },
      ],
    })).toContain("Critical Changes");
    expect(renderArchitectureDrift({
      hasBaseline: true,
      baselineTimestamp: "2026-01-01",
      summary: "clean",
      drifts: [],
    })).toContain("No architecture drift");

    expect(renderCodeHealth(null)).toContain("No source files");
    expect(renderCodeHealth({
      summary: "health",
      modules: [{ key: "src", file: "src/a.js", score: 40, fileCount: 3, grade: "D", complexity: 8, fanIn: 1, fanOut: 2, docCoverage: 10, securityFindings: 1, highSecurityFindings: 1 }],
      hotspots: [{ key: "src", file: "src/a.js", score: 40, grade: "D", complexity: 8, fanIn: 1, fanOut: 2, docCoverage: 10, securityFindings: 1, highSecurityFindings: 1 }],
      topComplexFunctions: [{ name: "run", file: "src/a.js", line: 4, complexity: 20 }],
      stats: { totalFiles: 3, avgScore: 40, avgComplexity: 8, gradeDistribution: { A: 0, B: 0, C: 0, D: 1, F: 0 } },
    })).toContain("Health");

    expect(renderSecurityHotspots({ detected: false, filesScanned: 0 })).toContain("No security");
    expect(renderSecurityHotspots({
      detected: true,
      summary: "found",
      filesScanned: 4,
      findings: [{
        severity: "high",
        cwe: "CWE-79",
        name: "innerHTML assignment",
        description: "Unsanitized HTML assignment",
        file: "src/a.js",
        line: 3,
      }],
      bySeverity: { high: 1, medium: 1, low: 1 },
      byCategory: {
        XSS: [{
          severity: "high",
          cwe: "CWE-79",
          name: "innerHTML assignment",
          description: "Unsanitized HTML assignment",
          file: "src/a.js",
          line: 3,
        }],
      },
      filesWithFindings: ["src/a.js"],
      filesScanned: 4,
    })).toContain("innerHTML");
  });
});

describe("ask intents and answers", () => {
  const facts = {
    nodes: [
      { key: "src/a.js", file: "src/a.js", imports: ["src/b.js"], importedBy: [] },
      { key: "src/b.js", file: "src/b.js", imports: [], importedBy: ["src/a.js"] },
    ],
    cycles: [{ path: ["src/a.js", "src/b.js"], edges: ["src/a.js -> src/b.js", "src/b.js -> src/a.js"] }],
    hubs: [{ key: "src/b.js", fanIn: 3 }],
    orphans: ["src/orphan.js"],
    edges: [{ from: "src/a.js", to: "src/b.js" }],
  };

  it("parses every supported question shape", () => {
    const questions = [
      "",
      "what depends on src/b.js",
      "who imports src/b.js",
      "imports of src/a.js",
      "what does src/a.js import",
      "what does src/a.js depend on",
      "where is src/a.js",
      "where are src",
      "why is src/b.js a hub",
      "is src/b.js hub",
      "which modules are riskiest",
      "orphan files",
      "what cycles are there",
      "what are the hubs",
      "cycles involving src/a.js",
      "something else entirely",
    ];
    for (const question of questions) {
      expect(parseIntent(question).intent).toBeTruthy();
    }
    expect(matchNodes("src/a.js", facts).length).toBeGreaterThan(0);
    expect(matchNodes("", facts)).toEqual([]);
    expect(answerDeterministic("what does src/a.js import", facts).answer).toBeTruthy();
    expect(answerDeterministic("who imports src/b.js", facts).answer).toBeTruthy();
    expect(answerDeterministic("what cycles are there", facts).answer).toBeTruthy();
    expect(answerDeterministic("what are the hubs", facts).answer).toBeTruthy();
    expect(answerDeterministic("orphan files", facts).answer).toBeTruthy();
    expect(answerDeterministic("which modules are riskiest", facts).answer).toBeTruthy();
    expect(answerDeterministic("where is missing.js", facts).answer).toBeTruthy();
  });
});

describe("remaining schema branches", () => {
  const valid = {
    configVersion: 1,
    project: { name: "demo", docs_title_prefix: "Docs" },
    publishers: ["markdown"],
    scan: { include: ["src/**/*.js"], ignore: ["node_modules/**"] },
    outputs: { pages: [{ key: "system_overview", title: "Overview", description: "d" }] },
  };

  it("accepts optional sections and rejects invalid ones", () => {
    expect(validateConfig({
      ...valid,
      github_wiki: { branches: ["main"], sidebar: true, footer: false },
      obsidian: { vault: "/vault", folder: "RepoLens", branches: ["main"], index: true, frontmatter: true, wikilinks: false },
      discord: { notifyOn: "always", significantThreshold: 5, branches: ["main"], enabled: true },
      slack: { notifyOn: "never", significantThreshold: 0, branches: ["main"], enabled: false, events: ["publish"] },
      webhooks: { notifyOn: "significant", significantThreshold: 10, branches: ["main"], enabled: true, events: ["drift"], timeoutMs: 2000, retries: 1 },
      cross_repo: { repositories: ["../api"] },
      features: { graphql_schema: true },
      ai: { enabled: false, mode: "off", temperature: 0.2, max_tokens: 100 },
      branding: { badge: false },
      documentation: { output_dir: ".repolens", include_artifacts: true, sections: ["system_overview"] },
      domains: { api: { match: ["src/api"], description: "HTTP" } },
      plugins: ["./plugin.js"],
      module_roots: ["src"],
    })).toBe(true);

    const invalids = [
      { ...valid, github_wiki: [] },
      { ...valid, github_wiki: { branches: "main" } },
      { ...valid, github_wiki: { branches: [1] } },
      { ...valid, github_wiki: { sidebar: "yes" } },
      { ...valid, github_wiki: { footer: "yes" } },
      { ...valid, obsidian: [] },
      { ...valid, obsidian: { vault: "" } },
      { ...valid, obsidian: { vault: "a\0b" } },
      { ...valid, obsidian: { folder: "" } },
      { ...valid, obsidian: { folder: "/abs" } },
      { ...valid, obsidian: { folder: "../x" } },
      { ...valid, obsidian: { branches: "main" } },
      { ...valid, obsidian: { branches: [1] } },
      { ...valid, obsidian: { index: "yes" } },
      { ...valid, discord: [] },
      { ...valid, discord: { notifyOn: "sometimes" } },
      { ...valid, discord: { significantThreshold: "x" } },
      { ...valid, discord: { significantThreshold: 140 } },
      { ...valid, discord: { branches: "main" } },
      { ...valid, discord: { branches: [1] } },
      { ...valid, discord: { enabled: "yes" } },
      { ...valid, slack: [] },
      { ...valid, slack: { notifyOn: "sometimes" } },
      { ...valid, slack: { significantThreshold: "x" } },
      { ...valid, slack: { significantThreshold: -1 } },
      { ...valid, slack: { branches: "main" } },
      { ...valid, slack: { events: "publish" } },
      { ...valid, slack: { events: ["nope"] } },
      { ...valid, slack: { enabled: "yes" } },
      { ...valid, webhooks: [] },
      { ...valid, webhooks: { url: "https://example.com" } },
      { ...valid, webhooks: { secret: "x" } },
      { ...valid, webhooks: { notifyOn: "sometimes" } },
      { ...valid, webhooks: { significantThreshold: "x" } },
      { ...valid, webhooks: { significantThreshold: 140 } },
      { ...valid, webhooks: { branches: "main" } },
      { ...valid, webhooks: { branches: [1] } },
      { ...valid, webhooks: { enabled: "yes" } },
      { ...valid, webhooks: { events: "publish" } },
      { ...valid, webhooks: { events: ["nope"] } },
      { ...valid, webhooks: { timeoutMs: 10 } },
      { ...valid, webhooks: { retries: 9 } },
      { ...valid, cross_repo: [] },
      { ...valid, cross_repo: { repositories: "api" } },
      { ...valid, cross_repo: { repositories: [""] } },
      { ...valid, cross_repo: { repositories: ["api;id"] } },
      { ...valid, features: [] },
      { ...valid, features: { graphql_schema: "yes" } },
      { ...valid, ai: [] },
      { ...valid, ai: { enabled: "yes" } },
      { ...valid, ai: { mode: "maybe" } },
      { ...valid, ai: { temperature: "hot" } },
      { ...valid, ai: { temperature: 9 } },
      { ...valid, ai: { max_tokens: "many" } },
      { ...valid, ai: { max_tokens: 0 } },
      { ...valid, branding: "yes" },
      { ...valid, branding: { badge: "yes" } },
      { ...valid, documentation: [] },
      { ...valid, documentation: { output_dir: 1 } },
      { ...valid, documentation: { include_artifacts: "yes" } },
      { ...valid, documentation: { sections: "all" } },
      { ...valid, domains: [] },
      { ...valid, domains: { api: "x" } },
      { ...valid, domains: { api: {} } },
      { ...valid, domains: { api: { match: ["src"], description: 1 } } },
      { ...valid, project: { name: "demo", docs_title_prefix: 1 } },
      { ...valid, outputs: { pages: [{ key: "system_overview", title: "Overview", description: 1 }] } },
    ];
    for (const config of invalids) {
      expect(() => validateConfig(config)).toThrow();
    }
  });
});

describe("notion markdown, prompts, and AI adapters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.REPOLENS_AI_ENABLED;
    delete process.env.REPOLENS_AI_API_KEY;
    delete process.env.REPOLENS_AI_PRESET;
    delete process.env.REPOLENS_AI_PROVIDER;
  });

  it("converts a wide markdown sample into Notion blocks", () => {
    expect(markdownToNotionBlocks(null)).toEqual([]);
    const blocks = markdownToNotionBlocks(`# Title

## Subtitle

### Detail

> quoted line
> second quote

---

1. first
2. second

- bullet
* star

| A | B |
| --- | --- |
| 1 |  |

\`\`\`js
const n = 1;
\`\`\`

Plain **bold** *italic* \`code\` and [local](./file.md).
Unmatched **bold
`);
    expect(blocks.length).toBeGreaterThan(8);
    expect(parseInlineRichText("plain").length).toBe(1);
    expect(parseInlineRichText("*italic* and `code`").length).toBeGreaterThan(1);
  });

  it("renders structured markdown for every AI document key", () => {
    expect(renderStructuredToMarkdown("system_overview", { snapshot: "s", layers: ["a"], domains: ["d"], patterns: ["p"], observations: ["o"] })).toContain("System Overview");
    expect(renderStructuredToMarkdown("business_domains", { domains: [{ name: "Auth", description: "login" }] })).toContain("Auth");
    expect(renderStructuredToMarkdown("business_domains", { domains: { Auth: { description: "login", modules: ["src"] } } })).toContain("Auth");
    expect(renderStructuredToMarkdown("architecture_overview", { layers: ["ui"], patterns: ["mvc"], observations: ["ok"] })).toContain("Architecture");
    expect(renderStructuredToMarkdown("data_flows", { flows: [{ name: "login", steps: ["ui"] }] })).toContain("Data");
    expect(renderStructuredToMarkdown("developer_onboarding", { setup: ["npm i"], startHere: ["src"] })).toContain("Onboarding");
  });

  it("calls Anthropic and Google adapters and records config helpers", async () => {
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_API_KEY = "test-key";
    expect(isAIEnabled({})).toBe(true);
    expect(getAIConfig({ ai: { provider: "anthropic", model: "claude", temperature: 0.1, max_tokens: 20 } }).provider).toBe("anthropic");

    process.env.REPOLENS_AI_PRESET = "anthropic";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ content: [{ text: "hello anthropic" }] }), { status: 200 }));
    const anthropic = await generateText({ system: "s", user: "u", temperature: 0.2 });
    expect(anthropic.success).toBe(true);

    process.env.REPOLENS_AI_PRESET = "google";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "hello google" }] } }],
    }), { status: 200 }));
    const google = await generateText({ system: "s", user: "u" });
    expect(google.success).toBe(true);

    process.env.REPOLENS_AI_PRESET = "openai";
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 500 }));
    const failed = await generateText({ system: "s", user: "u" });
    expect(failed.fallback).toBe(true);

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), { status: 200 }));
    const empty = await generateText({ system: "s", user: "u" });
    expect(empty.fallback).toBe(true);
  });
});
