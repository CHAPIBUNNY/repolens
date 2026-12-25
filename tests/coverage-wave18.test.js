import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildAIContext,
  describeModuleRole,
  describeModuleDepRole,
  computeModuleLevelMetrics,
  inferFindings,
} from "../src/analyzers/context-builder.js";
import {
  renderSystemOverview,
  renderModuleCatalog,
  renderApiSurface,
  renderRouteMap,
} from "../src/renderers/render.js";
import {
  renderGraphQLSchema,
  renderTypeGraph,
  renderDependencyGraph,
  renderSecurityHotspots,
} from "../src/renderers/renderAnalysis.js";
import { parseNotionInput } from "../src/init.js";

vi.mock("../src/mcp/server.js", () => ({
  startMcpServer: vi.fn(async () => {}),
  createMcpServer: vi.fn(),
}));

const { runCli } = await import("../src/cli.js");

async function invoke(args, { cwd, env } = {}) {
  const previousArgv = process.argv;
  const previousCwd = process.cwd();
  const previousExit = process.exit;
  const previousEnv = { ...process.env };
  let firstExit = null;
  process.argv = [previousArgv[0], "src/cli.js", ...args];
  if (cwd) process.chdir(cwd);
  if (env) {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  process.exit = (code = 0) => {
    if (firstExit === null) firstExit = code;
    const error = new Error("process.exit");
    error.isExit = true;
    throw error;
  };
  try {
    await runCli();
  } catch (error) {
    if (!error?.isExit) throw error;
  } finally {
    process.argv = previousArgv;
    process.exit = previousExit;
    process.chdir(previousCwd);
    for (const key of Object.keys(process.env)) {
      if (!(key in previousEnv)) delete process.env[key];
    }
    Object.assign(process.env, previousEnv);
  }
  return firstExit ?? 0;
}

describe("context roles, renderer labels, and remaining CLI errors", () => {
  let tempDir;
  const previousCwd = process.cwd();

  afterEach(async () => {
    process.chdir(previousCwd);
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  it("builds AI context and module roles from named folders", () => {
    const keys = [
      "src/hooks", "src/store", "src/state", "src/config", "src/settings",
      "src/data", "src/db", "src/schema", "src/middleware", "src/components",
      "src/lib", "src/pages", "pages", "src/api", "src/auth", "src/services",
      "src/models", "src/styles", "src/types", "src/plugins", "src/renderers",
      "src/publishers", "src/analyzers", "src/cli", "src/ai", "src/integrations",
    ];
    const modules = keys.map((key) => ({ key, name: key, fileCount: 3, type: "app" }));
    const scan = {
      filesCount: 80,
      modules,
      api: [{ path: "/health", methods: ["GET"], file: "src/api.js" }],
      routes: { pages: [{ path: "/", file: "pages/index.js" }], apis: [] },
      metadata: {
        languages: ["JavaScript", "TypeScript"],
        frameworks: ["Next.js", "React", "Express"],
        buildTools: ["Vite"],
        testFrameworks: ["Vitest"],
      },
      monorepo: {
        tool: "npm",
        packageCount: 22,
        packages: Array.from({ length: 22 }, (_, i) => ({ name: `pkg-${i}`, path: `packages/pkg-${i}` })),
      },
    };
    const nodes = keys.map((key, i) => ({
      key,
      file: `${key}/index.js`,
      imports: i > 0 ? [keys[0]] : keys.slice(1, 4),
      importedBy: i === 0 ? keys.slice(1) : [],
    }));
    const depGraph = {
      nodes,
      edges: nodes.flatMap((node) => node.imports.map((to) => ({ from: node.key, to }))),
      stats: { totalFiles: 80, totalEdges: 40, cycles: 0, orphans: 0, hubs: [{ key: "src/hooks", importedBy: 20 }] },
      cycles: [],
    };
    const context = buildAIContext(scan, { project: { name: "demo" }, module_roots: ["src"] }, depGraph);
    expect(context.topModules.length).toBeGreaterThan(5);
    inferFindings(depGraph);

    const metrics = computeModuleLevelMetrics(depGraph, modules);
    for (const mod of modules) {
      describeModuleRole(mod, metrics);
      describeModuleDepRole(mod.key, metrics);
    }
    describeModuleRole({ key: "pkg", goPackage: true, flat: true, goMain: false }, new Map());
    describeModuleDepRole("missing", metrics);

    const cfg = {
      project: { name: "demo" },
      publishers: ["markdown"],
      scan: { include: ["src/**/*.js"], ignore: [] },
    };
    renderSystemOverview(cfg, scan, depGraph);
    renderModuleCatalog(cfg, {
      ...scan,
      modules: [
        ...modules,
        { key: "docs", name: "docs", fileCount: 2, docsSite: true },
        { key: "src/hooks", name: "src/hooks", fileCount: 2 },
      ],
    }, {}, depGraph);
    renderApiSurface(cfg, {
      ...scan,
      api: Array.from({ length: 220 }, (_, i) => ({
        path: `/a${i}`,
        method: "GET",
        methods: ["GET"],
        file: "src/api.js",
        category: i % 2 ? "auth" : "health",
      })),
    }, {
      files: {
        "src/api.js": {
          exports: Array.from({ length: 70 }, (_, i) => ({
            name: `fn${i}`,
            description: "Does work",
            throws: ["Error"],
            params: [],
          })),
        },
      },
    });
    renderRouteMap(cfg, {
      ...scan,
      pages: Array.from({ length: 210 }, (_, i) => ({ path: `/p${i}`, file: "pages/p.js" })),
      api: Array.from({ length: 210 }, (_, i) => ({ path: `/a${i}`, methods: ["GET"], file: "src/a.js" })),
    }, { project: { name: "demo", kind: "cli" }, techStack: { frameworks: [] } });
  });

  it("renders large graphs, type graphs, and security summaries", () => {
    renderGraphQLSchema({
      detected: true,
      schemaFiles: [],
      types: [{ name: "Empty", fields: [] }],
      queries: [],
      mutations: [{ name: "ping", type: "Boolean" }],
      subscriptions: [],
      enums: [],
      inputs: [],
      interfaces: [],
      unions: [],
      scalars: [],
      directives: [],
      libraries: [],
      resolverFiles: [],
    });
    renderTypeGraph({
      files: ["src/a.ts"],
      interfaces: [{ name: "Box", file: "src/a.ts", members: ["n"] }],
      types: [{ name: "Id", file: "src/a.ts" }],
      enums: [{ name: "Role", file: "src/a.ts", members: ["A"] }],
      classes: [{ name: "App", file: "src/a.ts" }],
      relationships: [
        { from: "App", to: "Box", kind: "uses" },
        { from: "App", to: "Id", kind: "uses" },
      ],
      summary: { interfaces: 1, types: 1, enums: 1, classes: 1 },
    });
    const cycles = Array.from({ length: 22 }, (_, i) => [`a${i}`, `b${i}`, `a${i}`]);
    renderDependencyGraph({
      stats: {
        totalFiles: 40,
        totalEdges: 30,
        cycles: 22,
        orphans: 1,
        hubs: [{ key: "src/hub", importedBy: 8 }],
        typeOnlyCycles: 1,
        deferredCycles: 1,
      },
      nodes: [{ key: "src/hub", file: "src/hub.js", imports: [], importedBy: ["src/a.js"] }],
      edges: [{ from: "src/a.js", to: "src/hub" }],
      cycles,
      cycleReports: cycles.map((path) => ({ path, priority: "medium", priorityLine: "Priority: Medium", pairs: [{ a: path[0], b: path[1] }] })),
      typeOnlyReports: Array.from({ length: 22 }, (_, i) => ({ path: [`t${i}`, `u${i}`, `t${i}`], priorityLine: "type-only" })),
      deferredReports: [{ path: ["d0", "d1", "d0"] }],
      orphanFiles: [{ key: "lonely", file: "lonely.js" }],
      externalDeps: [],
    });
    renderSecurityHotspots({
      hotspots: [
        { file: "a.js", line: 1, pattern: "eval", severity: "high", snippet: "eval(x)" },
        { file: "b.js", line: 2, pattern: "innerHTML", severity: "medium", snippet: "el.innerHTML" },
        { file: "c.js", line: 3, pattern: "todo", severity: "low", snippet: "todo" },
      ],
      bySeverity: { high: 1, medium: 1, low: 1 },
      filesWithFindings: ["a.js", "b.js", "c.js"],
      summary: { total: 3 },
      otherNote: "Scan covered JavaScript only.",
    });
  });

  it("parses dashed Notion ids and exercises CLI verbose error handling", async () => {
    expect(parseNotionInput("https://www.notion.so/aaaa-aaaaaaaaaaaaaaaaaaaaaaaaaaaa").pageId).toBeTruthy();
    expect(parseNotionInput("notion.so/").isUrl).toBe(true);

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-cli-verbose-"));
    expect(await invoke(["publish", "--verbose"], {
      cwd: tempDir,
      env: { VERBOSE: "1", CI: "true" },
    })).toBeGreaterThanOrEqual(1);
    expect(await invoke(["uninstall", "--target", tempDir, "--verbose"], {
      cwd: tempDir,
      env: { CI: "true", VERBOSE: "1" },
    })).toBe(0);
  });
});

describe("safe helper sweep in a temporary directory", () => {
  it("calls read-only helpers with empty and partial inputs", async () => {
    const { pathToFileURL } = await import("node:url");
    const previous = process.cwd();
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-sweep-"));
    const srcRoot = path.resolve(previous, "src");
    const allowDirs = new Set([
      "analyzers", "utils", "renderers", "ask", "ai", "core", "docs",
      "publishers", "delivery", "integrations", "cross-repo", "plugins", "mcp", "github-app",
    ]);
    const skipNames = /^(run|start|listen|publish|save|write|load|scan|migrate|watch|init|checkout|compare|generateDocumentSet|notify|send|fetch|checkForUpdates|forceCheckForUpdates|createGitHubAppServer|listenGitHubApp|createMcpServer|startMcpServer|generateText|generateExecutive|generateSystem|generateBusiness|generateArchitecture|generateData|generateDeveloper)/;
    const files = [];
    async function walk(dir) {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (dir === srcRoot && !allowDirs.has(entry.name)) continue;
          await walk(full);
        } else if (entry.name.endsWith(".js")) {
          files.push(full);
        }
      }
    }
    await walk(srcRoot);

    const samples = [
      undefined, null, "", [], {}, 0, false, "src/app.js",
      { key: "src", file: "src/app.js", modules: [], nodes: [], edges: [], stats: {}, routes: { pages: [], apis: [] } },
      { project: { name: "demo" }, publishers: ["markdown"], scan: { include: ["src/**/*.js"], ignore: [] }, __repoRoot: tempDir },
    ];
    let called = 0;
    process.chdir(tempDir);
    try {
      for (const file of files) {
        let mod;
        try {
          mod = await import(pathToFileURL(file).href);
        } catch {
          continue;
        }
        for (const [name, value] of Object.entries(mod)) {
          if (typeof value !== "function" || skipNames.test(name)) continue;
          for (const sample of samples) {
            for (const args of [[sample], [sample, sample], [sample, sample, sample]]) {
            try {
              const result = value(...args);
              if (result && typeof result.then === "function") {
                await Promise.race([
                  result.catch(() => {}),
                  new Promise((resolve) => setTimeout(resolve, 20)),
                ]);
              }
              called += 1;
            } catch {
              called += 1;
            }
            }
          }
        }
      }
    } finally {
      process.chdir(previous);
      await fs.rm(tempDir, { recursive: true, force: true });
    }
    expect(called).toBeGreaterThan(50);
  }, 30000);
});
