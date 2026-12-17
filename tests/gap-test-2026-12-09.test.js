import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo, isExpressPath } from "../src/core/scan.js";
import { isTestPath } from "../src/utils/path-roles.js";
import { buildAIContext, computeModuleLevelMetrics, describeModuleRole } from "../src/analyzers/context-builder.js";
import { groupModulesByDomain } from "../src/analyzers/domain-inference.js";
import { renderModuleCatalog } from "../src/renderers/render.js";
import { renderSystemMap } from "../src/renderers/renderMap.js";
import { answerDeterministic } from "../src/ask/answer.js";

describe("2026-12-09 gap test regressions", () => {
  it("rejects interpolated route text and treats type tests as tests", () => {
    expect(isExpressPath("/oauth-protected-resource${rsPath === ")).toBe(false);
    expect(isExpressPath("/oauth-authorization-server")).toBe(true);
    expect(isExpressPath("/hello")).toBe(true);
    expect(isTestPath("packages/zod-openapi/src/index.test-d.ts")).toBe(true);
    expect(isTestPath("packages/zod-openapi/src/index.test.ts")).toBe(true);
    expect(isTestPath("packages/zod-openapi/src/index.ts")).toBe(false);
  });

  it("does not list a template route or a type-test example as an API", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-routes-"));
    try {
      await fs.mkdir(path.join(root, "src"), { recursive: true });
      await fs.writeFile(path.join(root, "src", "wellknown.ts"), `
        const router = { get() {} };
        const rsPath = "/";
        router.get(\`/oauth-protected-resource\${rsPath === '/' ? '' : rsPath}\`, (c) => c.json({}));
        router.get('/oauth-authorization-server', (c) => c.json({}));
      `);
      await fs.writeFile(path.join(root, "src", "index.test-d.ts"), `
        const app = { get() {} };
        app.get('/hello', (c) => c.json({ message: 'Hello' }));
      `);
      const scan = await scanRepo({
        __repoRoot: root,
        configVersion: 1,
        project: { name: "middleware" },
        publishers: ["markdown"],
        module_roots: ["src"],
        scan: { include: ["**/*.ts"], ignore: [] },
        outputs: { pages: [] },
      });
      const paths = scan.api.map((route) => route.path);
      expect(paths).toContain("/oauth-authorization-server");
      expect(paths.some((route) => route.includes("${"))).toBe(false);
      expect(paths).not.toContain("/hello");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not call a Go app Next.js or an HTTP API because a folder is named app or controllers", () => {
    const goApp = buildAIContext(
      {
        filesCount: 4,
        modules: [
          { key: "pkg/app/daemon", fileCount: 2 },
          { key: "pkg/gui/controllers", fileCount: 62 },
          { key: "internal/xds/httpfilter/router", fileCount: 4 },
        ],
        api: [],
        pages: [],
        metadata: { languages: new Set(["Go"]), frameworks: [], projectKind: "cli" },
      },
      { project: { name: "lazygit" } },
      { nodes: [], edges: [], cycles: [], externalDeps: [], stats: { cycles: 0, totalEdges: 20 }, coverage: { status: "full" } },
    );
    expect(goApp.patterns.some((pattern) => pattern.startsWith("Next.js App Router"))).toBe(false);
    expect(goApp.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(false);

    const next = buildAIContext(
      {
        filesCount: 1,
        modules: [{ key: "app/dashboard", fileCount: 4 }],
        api: [],
        pages: [],
        metadata: { languages: new Set(["TypeScript"]), frameworks: ["Next.js"], projectKind: "library" },
      },
      { project: { name: "web" } },
      { nodes: [], edges: [], cycles: [], externalDeps: ["next"], stats: { cycles: 0, totalEdges: 0 } },
    );
    expect(next.patterns.some((pattern) => pattern.startsWith("Next.js App Router"))).toBe(true);

    const api = buildAIContext(
      {
        filesCount: 1,
        modules: [{ key: "src/api/users.js", fileCount: 3 }],
        api: [],
        pages: [],
        metadata: {},
      },
      { project: { name: "app" } },
      { nodes: [], edges: [], cycles: [], externalDeps: [], stats: { cycles: 0, totalEdges: 0 } },
    );
    expect(api.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(false);

    const expressApi = buildAIContext(
      {
        filesCount: 1,
        modules: [{ key: "src/api/users.js", fileCount: 3 }],
        api: [{ file: "src/api/users.js", path: "/users", methods: ["GET"] }],
        pages: [],
        metadata: { frameworks: ["Express"], languages: new Set(["JavaScript"]) },
      },
      { project: { name: "app" } },
      { nodes: [], edges: [], cycles: [], externalDeps: ["express"], stats: { cycles: 0, totalEdges: 0 } },
    );
    expect(expressApi.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);

    const jsRouter = buildAIContext(
      {
        filesCount: 1,
        modules: [{ key: "src/router/index.js", fileCount: 2 }],
        api: [],
        pages: [],
        metadata: { languages: new Set(["JavaScript"]), frameworks: [], projectKind: "library" },
      },
      { project: { name: "web" } },
      { nodes: [], edges: [], cycles: [], externalDeps: [], stats: { cycles: 0, totalEdges: 0 } },
    );
    expect(jsRouter.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);
  });

  it("does not call a library shared infrastructure when only tests import it", () => {
    const modules = [
      { key: "src/click", fileCount: 17 },
      { key: "tests", fileCount: 22 },
      { key: "tests/test_utils", fileCount: 14 },
      { key: "tests/typing", fileCount: 12 },
    ];
    const nodes = [
      { key: "src/click/core.py", file: "src/click/core.py", imports: [] },
      { key: "tests/test_basic.py", file: "tests/test_basic.py", imports: ["src/click/core.py"] },
      { key: "tests/test_utils/util.py", file: "tests/test_utils/util.py", imports: ["src/click/core.py"] },
      { key: "tests/typing/check.py", file: "tests/typing/check.py", imports: ["src/click/core.py"] },
    ];
    const metrics = computeModuleLevelMetrics({ nodes, edges: [] }, modules);
    const role = describeModuleRole(modules[0], metrics);
    expect(role == null || !/Shared infrastructure|Critical shared/.test(role)).toBe(true);
    const catalog = renderModuleCatalog(
      { project: { name: "click" } },
      { modules, filesCount: 65 },
      {},
      { nodes, edges: [] },
    );
    expect(catalog).not.toMatch(/`src\/click` \| 17 \| Application module · Shared infrastructure/);
  });

  it("does not assign src/MediatR files to src/MediatR.Contracts", () => {
    const modules = [
      { key: "src/MediatR", fileCount: 40 },
      { key: "src/MediatR.Contracts", fileCount: 4 },
      { key: "test/MediatR.Tests", fileCount: 41 },
    ];
    const edges = Array.from({ length: 12 }, (_, i) => ({
      from: `test/MediatR.Tests/Ping${i}.cs`,
      to: "src/MediatR/IMediator.cs",
    }));
    const md = renderSystemMap({ modules }, {}, { edges, nodes: [] });
    expect(md).toContain("→ MediatR");
    expect(md).not.toContain("→ MediatR.Contracts");
    expect(md).not.toMatch(/178 modules/);
    expect(md).toMatch(/1 module \(12 imports\)/);
  });

  it("does not tell an unsupported language that it has no cycles or hubs", () => {
    const facts = {
      modules: [{ key: "src", fileCount: 152 }],
      nodes: [],
      edges: [],
      cycles: [],
      hubs: [],
      orphans: [],
      health: [],
      externalDeps: [],
      coverage: {
        status: "unsupported",
        productBased: true,
        analyzedFiles: 0,
        vendoredAnalyzedFiles: 0,
        unanalyzedLanguages: [{ label: "Rust", files: 158 }],
      },
    };
    const cycles = answerDeterministic("what cycles are there?", facts);
    const hubs = answerDeterministic("what are the hubs?", facts);
    const where = answerDeterministic("where is recipe parsing handled", facts);
    expect(cycles.answer).toMatch(/Rust \(158 product files\) is not supported/);
    expect(cycles.answer).not.toMatch(/lists no cycles/);
    expect(hubs.answer).toMatch(/not supported for import analysis/);
    expect(hubs.answer).not.toMatch(/lists no hubs/);
    expect(where.answer).toMatch(/not supported for import analysis/);
  });

  it("does not treat colocated test files as product importers", () => {
    const modules = [
      { key: "src/lib", fileCount: 1 },
      { key: "src/a", fileCount: 1 },
      { key: "src/b", fileCount: 1 },
      { key: "src/c", fileCount: 1 },
    ];
    const nodes = [
      { key: "src/lib/index", file: "src/lib/index.js", imports: [] },
      { key: "src/a/helper.test", file: "src/a/helper.test.js", imports: ["src/lib/index"] },
      { key: "src/b/helper.test", file: "src/b/helper.test.js", imports: ["src/lib/index"] },
      { key: "src/c/helper.test", file: "src/c/helper.test.js", imports: ["src/lib/index"] },
    ];
    const metrics = computeModuleLevelMetrics({ nodes, edges: [] }, modules);
    const role = describeModuleRole(modules[0], metrics);
    expect(role == null || !/Shared infrastructure|Critical shared/.test(String(role))).toBe(true);
    expect(metrics.get("src/lib").productFanIn).toBe(0);
  });

  it("keeps the API route pattern for FastAPI controllers and not for Go", () => {
    const fastapi = buildAIContext(
      {
        filesCount: 3,
        modules: [{ key: "app/controllers", fileCount: 3 }],
        api: [],
        pages: [],
        metadata: { languages: new Set(["Python"]), frameworks: ["FastAPI"], projectKind: "library" },
      },
      { project: { name: "api" } },
      { nodes: [], edges: [], cycles: [], externalDeps: ["fastapi"], stats: { cycles: 0, totalEdges: 0 } },
    );
    expect(fastapi.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);
    expect(fastapi.patterns.some((pattern) => pattern.includes("app/controllers"))).toBe(true);

    for (const framework of ["Django", "Flask"]) {
      const app = buildAIContext(
        {
          filesCount: 2,
          modules: [{ key: "app/controllers", fileCount: 2 }],
          api: [],
          pages: [],
          metadata: { languages: new Set(["Python"]), frameworks: [framework], projectKind: "library" },
        },
        { project: { name: framework.toLowerCase() } },
        { nodes: [], edges: [], cycles: [], externalDeps: [], stats: { cycles: 0, totalEdges: 0 } },
      );
      expect(app.patterns.some((pattern) => pattern.startsWith("API route pattern"))).toBe(true);
    }
  });

  it("lets a user domain hint win over the Go library label", () => {
    const modules = [{ key: "payments", fileCount: 4, goPackage: true, goLibrary: true }];
    const hinted = groupModulesByDomain(modules, [{
      match: ["payments"],
      domain: "Billing",
      description: "Billing domain",
    }]);
    expect(hinted.map((group) => group.name)).toEqual(["Billing"]);
    const fallback = groupModulesByDomain(modules, []);
    expect(fallback.map((group) => group.name)).toEqual(["Core Source"]);
  });

  it("cites a scanned module on an unsupported repo instead of saying it is missing", () => {
    const facts = {
      modules: [{ key: "src", fileCount: 152 }],
      nodes: [],
      edges: [],
      cycles: [],
      hubs: [],
      orphans: [],
      health: [],
      externalDeps: [],
      coverage: {
        status: "unsupported",
        productBased: true,
        analyzedFiles: 0,
        vendoredAnalyzedFiles: 0,
        unanalyzedLanguages: [{ label: "Rust", files: 158 }],
      },
    };
    const where = answerDeterministic("where is src", facts);
    expect(where.answer).toMatch(/Rust \(158 product files\) is not supported/);
    expect(where.answer).toMatch(/`src`/);
    expect(where.answer).not.toMatch(/No scanned module name matches/);
    expect(where.citations.some((citation) => citation.module === "src")).toBe(true);
  });
});
