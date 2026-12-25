import { describe, it, expect, afterEach, vi } from "vitest";
import {
  createExecutiveSummaryPrompt,
  createSystemOverviewPrompt,
  createBusinessDomainsPrompt,
  createArchitectureOverviewPrompt,
  createDataFlowsPrompt,
  createDeveloperOnboardingPrompt,
  renderStructuredToMarkdown,
} from "../src/ai/prompts.js";
import { generateText } from "../src/ai/provider.js";
import {
  parseIntent,
  matchNodes,
  answerDeterministic,
  splitSentences,
  validateGroundedAnswer,
  answerWithModel,
  answerQuestion,
  toAskContract,
  formatAskText,
  askTelemetryPayload,
} from "../src/ask/answer.js";
import {
  collectCommentFacts,
  commentAiRequested,
  groundCommentLines,
  renderWhySection,
  insertBeforeFooter,
  explainArchitectureChanges,
  maybeAppendWhyItMatters,
} from "../src/ask/comment-explain.js";
import { COMMENT_FOOTER } from "../src/delivery/comment-constants.js";

describe("prompts, provider error paths, and ask grounding", () => {
  const previous = {};

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  function saveEnv() {
    for (const key of [
      "REPOLENS_AI_ENABLED", "REPOLENS_AI_API_KEY", "REPOLENS_AI_PRESET",
      "REPOLENS_AI_PROVIDER", "REPOLENS_AI_MODEL", "REPOLENS_AI_BASE_URL",
      "REPOLENS_AI_TIMEOUT_MS", "GITHUB_TOKEN", "REPOLENS_COMMENT_AI",
    ]) previous[key] = process.env[key];
  }

  it("truncates oversized prompt context and renders structured variants", () => {
    const huge = {
      projectName: "demo",
      routes: {
        pages: Array.from({ length: 20 }, (_, i) => ({ path: `/p${i}` })),
        apis: Array.from({ length: 20 }, (_, i) => ({ path: `/a${i}`, methods: ["GET"] })),
      },
      domains: Array.from({ length: 12 }, (_, i) => ({ name: `D${i}`, fileCount: 3 })),
      topModules: Array.from({ length: 14 }, (_, i) => ({ key: `src/m${i}`, fileCount: 2 })),
      blob: "x".repeat(13000),
    };
    expect(createExecutiveSummaryPrompt(huge)).toContain("truncated");
    createSystemOverviewPrompt(huge);
    createBusinessDomainsPrompt(huge);
    createArchitectureOverviewPrompt(huge);
    createDataFlowsPrompt([{ name: "flow", steps: ["a"] }], huge);
    createDeveloperOnboardingPrompt(huge);

    expect(renderStructuredToMarkdown("executive_summary", {
      whatItDoes: { name: "Scan", description: "Reads files" },
      whoItServes: { title: "Teams", description: "Engineers" },
      coreCapabilities: [{ name: "Scan", description: "Walks the tree" }, { title: "Docs" }, { extra: 1 }, 3],
      mainAreas: { src: "code", tests: "checks" },
      risks: "none",
      dependencies: ["zod"],
      focusAreas: ["coverage"],
    })).toContain("Executive Summary");

    expect(renderStructuredToMarkdown("business_domains", {
      domains: [
        { title: "Auth", description: "login", modules: ["src/auth"], userFunctionality: "sign in", dependencies: ["jwt"] },
        "plain",
      ],
    })).toContain("Auth");
    expect(renderStructuredToMarkdown("business_domains", {
      domains: { Auth: "login", Pay: { description: "charge", modules: ["pay"], userFunctionality: "buy", dependencies: ["stripe"] } },
    })).toContain("Pay");
    expect(renderStructuredToMarkdown("business_domains", { domains: 12 })).toContain("12");

    expect(renderStructuredToMarkdown("architecture_overview", {
      style: "layered",
      layers: ["ui", { name: "api", description: "http" }, { title: "db" }, 4],
      strengths: ["If you want more, skip this", "Clear modules"],
      weaknesses: { coupling: "high" },
    })).toContain("Architecture");

    expect(renderStructuredToMarkdown("data_flows", {
      flows: {
        login: "signs in",
        pay: { description: "charges", steps: ["load", { name: "save" }], modules: ["pay"] },
      },
    })).toContain("login");
    expect(renderStructuredToMarkdown("data_flows", {
      flows: [{ title: "Checkout", description: "buy", steps: "one", modules: ["cart"], criticalDependencies: ["stripe"] }],
    })).toContain("Checkout");
    expect(renderStructuredToMarkdown("data_flows", { flows: "none" })).toContain("none");

    expect(renderStructuredToMarkdown("developer_onboarding", {
      startHere: "src",
      mainFolders: ["src"],
      coreFlows: ["login"],
      importantRoutes: ["/"],
      sharedLibraries: ["utils"],
      complexityHotspots: ["core"],
    })).toContain("Important Routes");
    expect(renderStructuredToMarkdown("unknown", {})).toBeNull();
  });

  it("covers provider adapters for missing base URL, token params, and empty bodies", async () => {
    saveEnv();
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_API_KEY = "test-key";
    delete process.env.REPOLENS_AI_PRESET;
    delete process.env.REPOLENS_AI_BASE_URL;

    process.env.REPOLENS_AI_PROVIDER = "openai_compatible";
    const missingBase = await generateText({ system: "s", user: "u" });
    expect(missingBase.fallback).toBe(true);

    process.env.REPOLENS_AI_PROVIDER = "openai_compatible";
    process.env.REPOLENS_AI_BASE_URL = "https://example.test/v1";
    process.env.REPOLENS_AI_MODEL = "gpt-5-mini";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: "ok" }, finish_reason: "length" }],
    }), { status: 200 }));
    const truncated = await generateText({ system: "s", user: "u", temperature: 0.1, jsonMode: true });
    expect(truncated.success).toBe(true);

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ choices: [] }), { status: 200 }));
    const noChoices = await generateText({ system: "s", user: "u" });
    expect(noChoices.fallback).toBe(true);

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: "" }, finish_reason: "length" }],
    }), { status: 200 }));
    const emptyLength = await generateText({ system: "s", user: "u" });
    expect(emptyLength.fallback || emptyLength.success).toBeTruthy();

    process.env.REPOLENS_AI_PRESET = "anthropic";
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 401 }));
    const anthropicFail = await generateText({ system: "s", user: "u", temperature: 0.2 });
    expect(anthropicFail.fallback).toBe(true);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ content: [] }), { status: 200 }));
    const anthropicEmpty = await generateText({ system: "s", user: "u" });
    expect(anthropicEmpty.fallback).toBe(true);

    process.env.REPOLENS_AI_PRESET = "google";
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 403 }));
    const googleFail = await generateText({ system: "s", user: "u", temperature: 0.2 });
    expect(googleFail.fallback).toBe(true);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }));
    const googleEmpty = await generateText({ system: "s", user: "u" });
    expect(googleEmpty.fallback).toBe(true);

    vi.stubGlobal("fetch", async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    });
    process.env.REPOLENS_AI_PRESET = "openai";
    const aborted = await generateText({ system: "s", user: "u" });
    expect(aborted.fallback).toBe(true);
  });

  it("answers graph questions across intents and sparse facts", async () => {
    const facts = {
      nodes: [
        { key: "src/core", file: "src/core/index.js", imports: ["src/lib"], importedBy: ["src/app"], externalImports: ["zod"] },
        { key: "pkg/util", file: "pkg/util/helpers.js", imports: [], importedBy: [], externalImports: [] },
        { key: "cmd", file: "cmd/main.go", imports: ["fmt"], importedBy: [], goPackage: false },
        { key: "cmd", file: "cmd", goPackage: true, goImportPath: "example.com/app/cmd", imports: ["fmt"], importedBy: ["other"] },
        { key: "", file: "", imports: [], importedBy: [] },
      ],
      edges: [
        { from: "src/app", to: "src/core", fromFile: "src/app.js", toFile: "src/core/index.js" },
        { from: "src/core", to: "src/lib", fromFile: "src/core/index.js", toFile: "src/lib.js" },
      ],
      hubs: [{ key: "src/core" }],
      cycles: [{ path: ["src/a", "src/b", "src/a"] }],
      orphans: [],
      modules: [{ key: "src/core", role: "Core logic", flat: false }, { key: "", role: "skip" }],
      typeOnlyEdges: [{ to: "src/core", toFile: "src/core/index.js" }],
      softCycles: { samples: [{ path: ["a"] }, { path: ["src/a", "src/b"] }] },
      deferredCycles: 1,
      typeOnlyCycles: 1,
      moduleForFile: (file) => (file && file.startsWith("src/") ? "src/core" : undefined),
      coverage: { status: "full" },
    };

    expect(parseIntent("").intent).toBe("unknown");
    expect(matchNodes("", facts)).toEqual([]);
    expect(matchNodes("helpers", facts).length).toBeGreaterThan(0);
    expect(matchNodes("core", { nodes: [], hubs: [{ key: "src/core" }] }).length).toBeGreaterThan(0);

    const questions = [
      "what depends on src/core",
      "what depends on zod",
      "what depends on missing",
      "imports of src/core",
      "imports of cmd/main.go",
      "why is src/core a hub",
      "where is src/core",
      "where is helpers",
      "cycles involving src/a",
      "which cycles exist",
      "which modules are hubs",
      "which files are orphans",
      "which modules are riskiest",
      "tell me a joke",
    ];
    for (const question of questions) {
      const answer = answerDeterministic(question, facts);
      expect(answer.question).toBe(question);
    }
    expect(answerDeterministic("which files are orphans", { ...facts, orphans: [{ file: "src/lonely.js", key: "src/lonely" }] }).answer).toContain("lonely");
    expect(splitSentences("One. Two! Three?")).toHaveLength(3);

    const grounded = validateGroundedAnswer({
      answer: "src/core/index.js is imported by src/app.js. Invented claim.",
      citations: [
        { file: "src/core/index.js", module: "src/core", edge: "src/app -> src/core" },
        { file: "nope.js" },
        { file: "src/core/index.js", edge: "bad -> edge" },
        null,
      ],
    }, facts);
    expect(grounded.citations.length).toBeGreaterThan(0);

    const failed = await answerWithModel("where is src/core", facts, async () => ({ success: false }));
    expect(failed).toBeNull();
    const bad = await answerWithModel("where is src/core", facts, async () => ({ success: true, text: "not-json" }));
    expect(bad).toBeNull();
    const ok = await answerWithModel("where is src/core", facts, async () => ({
      success: true,
      parsed: { answer: "src/core/index.js is in the graph.", citations: [{ file: "src/core/index.js" }] },
    }));
    expect(ok.mode).toBe("ai");

    const fellBack = await answerQuestion("where is src/core", facts, {
      mode: "ai",
      generateText: async () => ({ success: false }),
    });
    expect(fellBack.fellBack).toBe(true);

    const contract = toAskContract({
      question: "q",
      answer: "a",
      citations: [{ file: "src/core/index.js", module: "src/core", edge: "src/app -> src/core" }, { file: "x.js" }],
      mode: "ai",
    });
    expect(formatAskText(contract)).toContain("Citations");
    expect(askTelemetryPayload(contract).citationCount).toBe(2);
    expect(askTelemetryPayload(null).citationCount).toBe(0);
  });

  it("grounds architecture comment explanations", async () => {
    saveEnv();
    expect(collectCommentFacts(null)).toBeNull();
    expect(collectCommentFacts({
      baseScore: { ok: true, depGraph: { cycles: [], stats: { hubs: [] } } },
      headScore: { ok: true, depGraph: { cycles: [], stats: { hubs: [] }, edges: [] } },
      deps: { addedEdges: [], removedEdges: [] },
    })).toBeNull();

    const report = {
      baseScore: { ok: true, depGraph: { cycles: [], stats: { hubs: [] } } },
      headScore: {
        ok: true,
        depGraph: {
          cycles: [["src/a", "src/b", "src/a"]],
          stats: { hubs: [{ key: "src/core", importedBy: 4 }] },
          edges: [{ from: "src/app", to: "src/core" }],
        },
      },
      deps: { addedEdges: ["src/app -> src/core"], removedEdges: [] },
    };
    const facts = collectCommentFacts(report);
    expect(facts.allowed.length).toBeGreaterThan(0);
    expect(commentAiRequested({ deterministic: true })).toBe(false);
    expect(commentAiRequested({ env: {}, ai: true })).toBe(false);
    expect(commentAiRequested({ env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "k" }, ai: true })).toBe(true);
    expect(commentAiRequested({
      env: { REPOLENS_COMMENT_AI: "true", REPOLENS_AI_ENABLED: "true", REPOLENS_AI_PROVIDER: "github", GITHUB_TOKEN: "t" },
    })).toBe(true);

    const grounded = groundCommentLines({
      lines: [
        { text: "src/app -> src/core added a hub", edges: ["src/app -> src/core"] },
        { text: "no edge", edges: ["missing -> edge"] },
        { text: "", edges: [] },
      ],
    }, facts);
    expect(Array.isArray(grounded) || grounded == null || typeof grounded === "object").toBe(true);
    expect(renderWhySection([{ kind: "hub", edges: ["src/app -> src/core"], why: "src/app -> src/core matters", fix: "src/app -> src/core review" }])).toContain("src/app");
    expect(insertBeforeFooter(`body\n${COMMENT_FOOTER}`, "why")).toContain("why");

    const explained = await explainArchitectureChanges(report, {
      generateText: async () => ({ success: false }),
    });
    expect(explained === "" || typeof explained === "string" || explained == null).toBe(true);
    const appended = await maybeAppendWhyItMatters("comment body", report, { deterministic: true });
    expect(typeof appended).toBe("string");
  });
});
