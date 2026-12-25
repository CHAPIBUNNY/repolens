import { describe, it, expect } from "vitest";
import {
  renderSystemOverview,
  renderModuleCatalog,
  renderApiSurface,
  renderRouteMap,
  describeModuleWithTests,
} from "../src/renderers/render.js";
import {
  renderGraphQLSchema,
  renderTypeGraph,
  renderDependencyGraph,
  renderArchitectureDrift,
  renderCodeHealth,
  renderSecurityHotspots,
} from "../src/renderers/renderAnalysis.js";
import { renderSystemMap } from "../src/renderers/renderMap.js";
import { renderArchitectureDiff, buildArchitectureDiffData } from "../src/renderers/renderDiff.js";
import { validateConfig, sanitizeConfigForLogging, validateSafePath } from "../src/utils/validate.js";
import { sendSlackNotification, validateSlackWebhookUrl, notifySlackOnPublish } from "../src/integrations/slack.js";
import { collectWebhookUrls, notifyWebhooksOnPublish, redactWebhookError } from "../src/integrations/webhooks.js";
import { sendDiscordNotification, shouldNotify, buildDocUpdateNotification } from "../src/integrations/discord.js";
import { markdownToConfluenceStorage } from "../src/publishers/confluence.js";
import { markdownToNotionBlocks } from "../src/publishers/notion.js";
import { generateDocumentSet } from "../src/docs/generate-doc-set.js";

const cfg = {
  project: { name: "demo" },
  publishers: ["markdown"],
  scan: { include: ["src/**/*.js"], ignore: [] },
  outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
};

describe("renderer, validation, and notification edge inputs", () => {
  it("renders sparse and oversized analysis documents", () => {
    const scan = {
      filesCount: 0,
      modules: [],
      api: [],
      routes: { pages: [], apis: [] },
      metadata: { languages: [], frameworks: [], buildTools: [] },
    };
    renderSystemOverview(cfg, scan, null);
    renderModuleCatalog(cfg, scan, {}, null);
    renderApiSurface(cfg, scan, null);
    renderRouteMap(cfg, scan, null);
    describeModuleWithTests({ name: "src", fileCount: 1 }, "");
    renderSystemMap(cfg, scan, null);

    const richScan = {
      filesCount: 250,
      modules: Array.from({ length: 120 }, (_, i) => ({ name: `src/m${i}`, key: `src/m${i}`, fileCount: 2, type: "app" })),
      api: Array.from({ length: 30 }, (_, i) => ({ path: `/a${i}`, methods: ["GET"], file: "src/a.js" })),
      routes: {
        pages: Array.from({ length: 30 }, (_, i) => ({ path: `/p${i}`, file: "src/p.js" })),
        apis: Array.from({ length: 30 }, (_, i) => ({ path: `/a${i}`, methods: ["GET", "POST"], file: "src/a.js" })),
      },
      metadata: { languages: ["JavaScript"], frameworks: ["Express"], buildTools: ["Vite"] },
    };
    const graph = {
      stats: { totalFiles: 250, totalEdges: 10, cycles: 1, orphans: 2, hubs: [{ key: "src/m0", importedBy: 9 }] },
      nodes: [{ key: "src/m0", file: "src/m0.js", imports: ["src/m1"], importedBy: ["src/m2"] }],
      edges: [{ from: "src/m2", to: "src/m0" }],
      cycles: [["src/m0", "src/m1", "src/m0"]],
      orphanFiles: [{ key: "src/lonely", file: "src/lonely.js" }],
      externalDeps: ["express"],
    };
    renderSystemOverview(cfg, richScan, graph);
    renderModuleCatalog(cfg, richScan, { "src/m0": ["@team"] }, graph);
    renderApiSurface(cfg, richScan, { files: {} });
    renderRouteMap(cfg, richScan, { project: { name: "demo" } });
    renderSystemMap(cfg, richScan, graph);

    renderGraphQLSchema(null);
    renderGraphQLSchema({ detected: false });
    renderGraphQLSchema({
      detected: true,
      schemaFiles: ["schema.graphql"],
      types: [{ name: "User", fields: [{ name: "id", type: "ID" }] }],
      queries: [{ name: "user", type: "User" }],
      mutations: [],
      subscriptions: [{ name: "userAdded", type: "User" }],
      enums: [{ name: "Role", values: ["A"] }],
      inputs: [{ name: "UserInput", fields: [] }],
      interfaces: [{ name: "Node", fields: [] }],
      unions: [{ name: "Search", members: ["User"] }],
      scalars: ["DateTime"],
      directives: ["auth"],
      libraries: ["graphql"],
      resolverFiles: ["server.js"],
    });
    renderTypeGraph(null);
    renderTypeGraph({ files: [], summary: {} });
    renderDependencyGraph(null);
    renderDependencyGraph(graph);
    renderArchitectureDrift({ hasBaseline: false, summary: "No baseline yet.", drifts: [] });
    renderArchitectureDrift({
      hasBaseline: true,
      drifts: Array.from({ length: 12 }, (_, i) => ({ type: "cycle", description: `d${i}`, severity: i % 2 ? "high" : "low" })),
    });
    renderCodeHealth(null);
    renderCodeHealth({ stats: { avgScore: 40, totalFiles: 2, gradeDistribution: { F: 1 } }, hotspots: [{ file: "a.js", score: 20, grade: "F" }], modules: [] });
    renderSecurityHotspots(null);
    renderSecurityHotspots({ hotspots: [], summary: { total: 0 } });
    renderSecurityHotspots({
      hotspots: [{ file: "a.js", line: 1, pattern: "eval", severity: "high", snippet: "eval(x)" }],
      summary: { total: 1, high: 1 },
    });

    const diff = buildArchitectureDiffData({ added: ["a.js"], removed: ["b.js"], modified: ["c.js"] });
    renderArchitectureDiff(diff);
  });

  it("validates configs and notification helpers with incomplete input", async () => {
    expect(() => validateConfig(null)).toThrow();
    expect(validateConfig({}).valid).toBe(false);
    sanitizeConfigForLogging({ notion: { token: "secret" }, project: { name: "demo" } });
    expect(validateSafePath("../etc/passwd").valid).toBe(false);
    expect(validateSafePath("src/app.js").valid).toBe(true);
    expect(validateSafePath("")).toBeTruthy();

    expect(validateSlackWebhookUrl("").ok).toBe(false);
    expect(validateSlackWebhookUrl("https://hooks.slack.com/services/T/B/X").ok).toBe(true);
    expect(shouldNotify(undefined, "always", 10)).toBe(true);
    expect(shouldNotify(1, "significant", 10)).toBe(false);
    expect(shouldNotify(20, "significant", 10)).toBe(true);
    buildDocUpdateNotification({ branch: "main", filesScanned: 1, modulesDetected: 1, coverage: 90 });
    collectWebhookUrls();
    redactWebhookError("failed https://example.test/hook", { urls: ["https://example.test/hook"] });

    await expect(sendSlackNotification("", { text: "x" })).resolves.toBeFalsy();
    await notifySlackOnPublish({ slack: { enabled: false } }, { project: "demo" });
    await notifyWebhooksOnPublish({}, { project: "demo" });
    await expect(sendDiscordNotification("not-a-url", { title: "x" })).resolves.toBeFalsy();

    markdownToNotionBlocks("# Title\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n> quote\n\n- item\n");
    if (typeof markdownToConfluenceStorage === "function") {
      markdownToConfluenceStorage("# Title\n\npara\n");
    }
  });

  it("generates a document set from a tiny scan", async () => {
    const scan = {
      filesCount: 1,
      modules: [{ name: "src", key: "src", fileCount: 1, type: "app" }],
      api: [],
      routes: { pages: [], apis: [] },
      metadata: { languages: ["JavaScript"], frameworks: [], buildTools: [] },
      _files: ["src/app.js"],
    };
    const docs = await generateDocumentSet(
      scan,
      { ...cfg, documentation: { sections: ["system_overview"], include_artifacts: false }, __repoRoot: process.cwd() },
    );
    expect(docs).toBeTruthy();
  });
});
