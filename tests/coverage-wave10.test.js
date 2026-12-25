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

function contextFor(extra = {}) {
  return {
    project: {
      name: extra.name || "demo",
      filesScanned: extra.filesScanned ?? 40,
      modulesDetected: extra.modulesDetected ?? 8,
      apiRoutesDetected: extra.apiRoutesDetected ?? 2,
      pagesDetected: extra.pagesDetected ?? 2,
      kind: extra.kind,
      lsp: extra.lsp,
      goMainFiles: extra.goMainFiles,
    },
    techStack: {
      frameworks: extra.frameworks || ["Express"],
      languages: extra.languages || ["JavaScript"],
      buildTools: extra.buildTools || ["Vite"],
      testFrameworks: extra.testFrameworks || ["Vitest"],
    },
    domains: extra.domains || [
      { name: "Auth", moduleCount: 2, fileCount: 8 },
      { name: "Payments", moduleCount: 6, fileCount: 55, description: "Checkout" },
    ],
    topModules: extra.topModules || [
      { key: "src/api", type: "api", fileCount: 6 },
      { key: "src/core", type: "app", fileCount: 4 },
      { key: "src/utils", type: "library", fileCount: 3 },
      { key: "src/ui", type: "ui", fileCount: 5 },
      { key: "src/hooks", type: "hooks", fileCount: 2 },
      { key: "src/state", type: "state", fileCount: 2 },
      { key: "tests/unit", type: "test", fileCount: 4 },
      { key: "src/public-api", type: "public-api", fileCount: 1 },
    ],
    patterns: extra.patterns || ["Layered architecture"],
    findings: extra.findings || [],
    monorepo: extra.monorepo,
    maturity: extra.maturity,
    routes: extra.routes || {
      pages: [{ path: "/", file: "src/pages/index.js" }],
      apis: [{ path: "/health", methods: ["GET"], file: "src/api.js" }],
    },
    externalApis: extra.externalApis || [],
    moduleRoots: extra.moduleRoots || ["src"],
    repoRoots: extra.repoRoots || ["src", "tests"],
    languages: extra.languages || ["JavaScript"],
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
    goPackageEdges: 0,
    hubs: [{ key: "src/core", importedBy: 8 }],
  },
  cycles: [["src/a.js", "src/b.js"]],
  hubs: [{ key: "src/core", importedBy: 8, fanIn: 8 }],
  nodes: [
    { key: "src/hub.js", file: "src/hub.js", imports: ["src/a.js", "src/b.js"], importedBy: ["src/c.js", "src/d.js", "src/e.js", "src/f.js"] },
    { key: "src/a.js", file: "src/a.js", imports: [], importedBy: ["src/hub.js"] },
    { key: "src/b.js", file: "src/b.js", imports: [], importedBy: ["src/hub.js"] },
    { key: "src/c.js", file: "src/c.js", imports: ["src/hub.js"], importedBy: [] },
    { key: "src/d.js", file: "src/d.js", imports: ["src/hub.js"], importedBy: [] },
    { key: "src/e.js", file: "src/e.js", imports: ["src/hub.js"], importedBy: [] },
    { key: "src/f.js", file: "src/f.js", imports: ["src/hub.js"], importedBy: [] },
  ],
  edges: [{ from: "src/c.js", to: "src/hub.js" }],
};

describe("generate-sections remaining fallback branches", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.REPOLENS_AI_ENABLED;
    delete process.env.REPOLENS_AI_API_KEY;
    delete process.env.REPOLENS_AI_PRESET;
  });

  it("covers folder, route, language, framework, and package labels", async () => {
    const context = contextFor({
      filesScanned: 600,
      modulesDetected: 120,
      languages: ["Java", "C#", "Rust"],
      frameworks: ["React", "Vue", "NestJS", "Angular", "Next.js", "Svelte", "Fastify"],
      repoRoots: [
        "src", "lib", "tests", "docs", "shell", "man", "bin", "scripts",
        "config", "public", "static", "assets", "dist", "build", "out",
        ".github", "api", "endpoints", "components", "ui", "pages", "views",
        "screens", "utils", "helpers", "services", "hooks", "core", "kernel",
        "engine", "analyzers", "renderers", "publishers", "delivery",
        "integrations", "plugins", "ai", "ml", "llm", "middleware", "misc",
      ],
      routes: {
        pages: [
          { path: "/", file: "pages/index.js" },
          { path: "/login", file: "pages/login.js" },
          { path: "/register", file: "pages/register.js" },
          { path: "/dashboard", file: "pages/dashboard.js" },
          { path: "/settings", file: "pages/settings.js" },
          { path: "/profile", file: "pages/profile.js" },
          { path: "/admin", file: "pages/admin.js" },
          { path: "/search", file: "pages/search.js" },
          { path: "/about", file: "pages/about.js" },
          { path: "/contact", file: "pages/contact.js" },
        ],
        apis: [
          { path: "/auth/login", methods: ["POST"], file: "api/auth.js" },
          { path: "/users", methods: ["GET"], file: "api/users.js" },
          { path: "/admin/jobs", methods: ["GET"], file: "api/admin.js" },
          { path: "/search", methods: ["GET"], file: "api/search.js" },
          { path: "/upload/file", methods: ["POST"], file: "api/upload.js" },
          { path: "/payment/checkout", methods: ["POST"], file: "api/pay.js" },
          { path: "/webhook", methods: ["POST"], file: "api/hook.js" },
          { path: "/health", methods: ["GET"], file: "api/health.js" },
          { path: "/config", methods: ["GET"], file: "api/config.js" },
          { path: "/analytics/metrics", methods: ["GET"], file: "api/stats.js" },
          { path: "/notify/email", methods: ["POST"], file: "api/notify.js" },
          { path: "/export/download", methods: ["GET"], file: "api/export.js" },
          { path: "/import", methods: ["POST"], file: "api/import.js" },
          { path: "/misc", file: "api/misc.js" },
        ],
      },
      domains: [
        { name: "Authentication", moduleCount: 1, fileCount: 120, topModules: ["src/auth", "src/login"] },
        { name: "Billing", moduleCount: 3, fileCount: 25, topModules: ["src/payment"] },
        { name: "Analytics", moduleCount: 4, fileCount: 12, topModules: ["src/metrics"] },
        { name: "Content", moduleCount: 2, fileCount: 8, topModules: ["src/blog"] },
        { name: "Search", moduleCount: 2, fileCount: 7, topModules: ["src/search"] },
        { name: "Notifications", moduleCount: 2, fileCount: 6, topModules: ["src/email"] },
        { name: "Public API", moduleCount: 2, fileCount: 5, topModules: ["src/api"] },
        { name: "UI", moduleCount: 2, fileCount: 4, topModules: ["src/components"] },
      ],
      topModules: [
        { key: "src/api/a", type: "api", fileCount: 6 },
        { key: "src/api/b", type: "api", fileCount: 5 },
        { key: "src/api/c", type: "api", fileCount: 4 },
        { key: "src/api/d", type: "api", fileCount: 3 },
        { key: "src/api/e", type: "api", fileCount: 2 },
        { key: "src/auth", type: "app", fileCount: 22 },
        { key: "tests/auth.test.js", type: "test", fileCount: 1 },
        { key: "src/foo_test", type: "other", fileCount: 1 },
      ],
      monorepo: {
        tool: "npm workspaces",
        packageCount: 12,
        packages: [
          { name: "core", path: "packages/core" },
          { name: "cli-tool", path: "packages/cli" },
          { name: "api-server", path: "packages/api" },
          { name: "web-app", path: "packages/web" },
          { name: "ui-kit", path: "packages/ui" },
          { name: "shared-utils", path: "packages/utils" },
          { name: "config", path: "packages/config" },
          { name: "test-helpers", path: "packages/test" },
          { name: "docs", path: "packages/docs" },
          { name: "types", path: "packages/types" },
          { name: "plugin-sdk", path: "packages/plugin" },
          { name: "misc", path: "packages/misc" },
        ],
      },
      patterns: [
        "Next.js App Router",
        "Next.js Pages Router",
        "Layered component architecture",
        "React hooks pattern",
        "Centralized state",
        "API routes",
        "Core/kernel modules",
        "Plugin system",
        "Middleware pipeline",
        "Renderer pipeline",
        "Multi-output publishing",
        "Analysis pipeline",
        "CLI tool architecture",
        "Shared utility modules",
        "Integration adapters",
        "AI/LLM provider",
        "Delivery pipeline",
        "Dedicated test folders",
        "Language server",
        "Acyclic dependency graph",
        "Monorepo layout",
        "Microservice split",
        "MVC layers",
        "SPA frontend",
        "API-first design",
        "Layered services",
        "Modular packages",
        "Unknown custom pattern",
      ],
      findings: ["Cycle between src/a and src/b"],
    });

    const overview = await generateSystemOverview(context, { depGraph: richGraph });
    expect(overview).toContain("System Overview");
    const domains = await generateBusinessDomains(context, { depGraph: richGraph });
    expect(domains).toContain("Business Domains");
    const architecture = await generateArchitectureOverview(context, {
      depGraph: richGraph,
      driftResult: {
        drifts: [
          { type: "cycle", description: "new cycle", severity: "high" },
          { type: "hub", message: "new hub", severity: "medium" },
          { type: "orphan", severity: "low" },
          { type: "edge", description: "added", severity: "high" },
          { type: "edge", description: "removed", severity: "medium" },
          { type: "module", description: "added", severity: "low" },
          { type: "module", description: "removed", severity: "high" },
        ],
      },
    });
    expect(architecture).toContain("Architecture Overview");
    const onboarding = await generateDeveloperOnboarding(context, { depGraph: richGraph, flows: [] });
    expect(onboarding).toContain("Developer Onboarding");
    const summary = await generateExecutiveSummary(context, { depGraph: richGraph, flows: [] });
    expect(summary).toContain("Executive Summary");
  });

  it("covers data-flow steps, module lists, and Go package edges", async () => {
    const context = contextFor({
      languages: ["Go"],
      goMainFiles: ["cmd/app/main.go"],
      repoRoots: ["cmd", "internal"],
      topModules: [{ key: "internal/app", type: "app", fileCount: 3 }],
    });
    const flows = [
      {
        name: "Checkout",
        description: "Pays for an order",
        critical: true,
        steps: ["load cart", "validate input", "parse payload", "save order", "notify user", "render receipt", "auth check", "cache result", "log metric", "finish"],
        modules: ["src/a", "src/b", "src/c", "src/d", "src/e", "src/f", "src/g", "src/h", "src/i"],
      },
      {
        name: "Health",
        description: "Reports status",
        steps: [],
        modules: [],
      },
    ];
    const scanResult = {
      modules: [
        { key: "src/lib", type: "library", fileCount: 4 },
        { key: "src/shared", type: "library", fileCount: 2 },
      ],
      externalApis: ["stripe"],
    };
    const goGraph = {
      ...richGraph,
      stats: { ...richGraph.stats, goPackageEdges: 4, totalEdges: 4, goPackages: 3 },
    };
    const markdown = await generateDataFlows(flows, context, { depGraph: goGraph, scanResult });
    expect(markdown).toContain("Data Flows");
    const inferred = await generateDataFlows([], contextFor(), { depGraph: richGraph, scanResult });
    expect(inferred.length).toBeGreaterThan(20);
  });

  it("covers language and entry-point variants plus module descriptions", async () => {
    for (const languages of [["Python"], ["TypeScript"], ["JavaScript"], ["Go"], ["C#"], ["Rust"], ["Ruby"]]) {
      const context = contextFor({
        languages,
        repoRoots: ["cmd"],
        topModules: [{ key: "pkg/app", type: "app", fileCount: 2 }],
        goMainFiles: languages[0] === "Go" ? [] : undefined,
      });
      const text = await generateDeveloperOnboarding(context, {});
      expect(text).toContain("Onboarding");
    }

    const keys = [
      "src/auth", "src/routes", "src/components", "src/hooks", "src/utils",
      "src/common", "src/services", "src/models", "src/config", "src/styles",
      "src/pages", "src/store", "src/middleware", "src/database", "src/repository",
      "src/render", "src/publish", "src/scan", "src/analyzers", "src/api",
      "lib/api/index.ts", "src/__init__.py", "tests/unit", "foo_test.go",
      "src/app", "com.example.app/src/main/java", "",
    ];
    for (const key of keys) {
      expect(describeOnboardingModule(key, { http: key.includes("api") }).length).toBeGreaterThan(0);
    }
  });

  it("uses AI structured output, plain text, and empty-response fallbacks", async () => {
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_API_KEY = "test-key";
    process.env.REPOLENS_AI_PRESET = "openai";
    const context = contextFor();

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        whatItDoes: "Does work",
        whoItServes: "Teams",
        coreCapabilities: ["scan"],
        mainAreas: ["src"],
        risks: ["none"],
        dependencies: ["zod"],
        focusAreas: ["tests"],
      }) } }],
    }), { status: 200 }));
    const structured = await generateExecutiveSummary(context, {}, { ai: { enabled: true } });
    expect(structured).toContain("Executive Summary");

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: "If you want more, let me know.\n\nPlain overview of the system." } }],
    }), { status: 200 }));
    const plain = await generateSystemOverview(context, {}, { ai: { enabled: true } });
    expect(plain.length).toBeGreaterThan(10);

    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{ message: { content: "   " } }],
    }), { status: 200 }));
    const empty = await generateBusinessDomains(context, {}, { ai: { enabled: true } });
    expect(empty).toContain("Business Domains");

    vi.stubGlobal("fetch", async () => new Response("nope", { status: 500 }));
    const failed = await generateArchitectureOverview(context, {}, { ai: { enabled: true } });
    expect(failed).toContain("Architecture Overview");
  });
});
