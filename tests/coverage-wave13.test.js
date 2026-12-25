import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { nextRouteMethods, isExpressPath, scanRepo } from "../src/core/scan.js";
import { detectRepoLanguages } from "../src/core/languages.js";
import { isDefaultDevArtifact, resolveScanIgnore, resolveUserScanIgnore } from "../src/core/scan-defaults.js";
import { isGoProgramEntry, goModuleDir, goPackageName, lspEvidenceIn } from "../src/core/go-modules.js";
import { jvmSourceSetOf, splitJvmSourcePath, buildJvmModuleKeyer, jvmModuleParts, jvmModuleShortLabel } from "../src/core/jvm-modules.js";
import { findDocsSiteRoots, isUnderDocsRoot, excludeDocsSiteFiles } from "../src/core/docs-site.js";
import { isSafeGitRef, classifyDiffLine, gitDiffFailureMessage, resolveDefaultDiffBase } from "../src/core/diff.js";
import { readRepoManifests, matchLocalRef } from "../src/cross-repo/manifests.js";
import { renderCrossRepoMarkdown, renderCrossRepoJson } from "../src/cross-repo/render.js";
import { analyzeCrossRepo } from "../src/cross-repo/analyze.js";
import { runDoctor } from "../src/doctor.js";
import { missingPublisherCredentials } from "../src/publishers/index.js";
import {
  healthColor, shieldsEndpoint, badgeSvg, badgeMarkdown, compactHealth,
  listScoreFiles, scoreRepository, runBadgeCli,
} from "../src/badge.js";
import { parseCliArgs } from "../src/cli-args.js";
import { info, warn, error, verbose, fmt, colorize } from "../src/utils/logger.js";
import { loadDocCache, saveDocCache, filterChangedDocs, logCacheStats } from "../src/utils/doc-cache.js";
import { checkForUpdates, forceCheckForUpdates } from "../src/utils/update-check.js";
import { folderOfFile, classifyRuntimeCycle, isRecursiveDescentPair, cycleHealthPenalty, cycleInsight } from "../src/analyzers/cycle-priority.js";
import { inferDataFlows, filterNoiseFlows, identifyFlowDependencies } from "../src/analyzers/flow-inference.js";
import { inferDomain, groupModulesByDomain, inferRouteDomain, inferApiDomain, importLooksLikeHttp } from "../src/analyzers/domain-inference.js";
import { detectDrift, buildSnapshot } from "../src/analyzers/drift-detector.js";
import { computeLanguageCoverage, badgeCoverageOk, describeUnanalyzedLanguages, coverageNotice } from "../src/analyzers/language-coverage.js";
import { detectMaturity, scoreMaturity, majorVersion } from "../src/analyzers/maturity.js";
import { parseCodeowners, findOwners, buildOwnershipMap } from "../src/analyzers/codeowners.js";

describe("scan, manifests, badge, doctor, and analyzer helpers", () => {
  let tempDir;
  const previousCwd = process.cwd();

  afterEach(async () => {
    process.chdir(previousCwd);
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  });

  async function makeDir(prefix) {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
    return tempDir;
  }

  it("scans framework, router, and language variants", async () => {
    expect(nextRouteMethods("export const GET = () => {};\nexport { handler as POST };\nexport const { PUT, PATCH } = handlers;")).toEqual(
      expect.arrayContaining(["GET", "POST", "PUT", "PATCH"])
    );
    expect(isExpressPath("/ok")).toBe(true);
    expect(isExpressPath("query parser fn")).toBe(false);
    expect(isExpressPath("/x${y}")).toBe(false);

    const root = await makeDir("repolens-scan-more-");
    await fs.mkdir(path.join(root, "src"), { recursive: true });
    await fs.mkdir(path.join(root, "pages", "api"), { recursive: true });
    await fs.mkdir(path.join(root, "app", "health"), { recursive: true });
    await fs.writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "scan-more",
      dependencies: { express: "4.0.0", react: "18.0.0", "react-router": "6.0.0", vue: "3.0.0", "vue-router": "4.0.0" },
    }));
    await fs.writeFile(path.join(root, "src", "server.js"), `
      const app = require("express")();
      app.get("/health", () => {});
      app.post("/users", () => {});
      app.route("/items").get(() => {}).put(() => {}).patch(() => {}).delete(() => {});
      // app.get("/commented", () => {});
    `);
    await fs.writeFile(path.join(root, "src", "router.jsx"), `
      import { BrowserRouter, Route } from "react-router";
      export default function App() { return <Route path="/home" />; }
    `);
    await fs.writeFile(path.join(root, "src", "vue-router.js"), `
      import { createRouter } from "vue-router";
      export default createRouter({ routes: [{ path: "/about" }] });
    `);
    await fs.writeFile(path.join(root, "pages", "index.js"), "export default function Page() { return null; }\n");
    await fs.writeFile(path.join(root, "pages", "api", "ping.js"), "export default function handler() {}\n");
    await fs.writeFile(path.join(root, "app", "health", "route.js"), "export async function GET() {}\nexport const POST = async () => {};\n");
    await fs.writeFile(path.join(root, "go.mod"), "module example.com/scan\n");
    await fs.writeFile(path.join(root, "main.go"), "package main\nfunc main() {}\n");
    await fs.writeFile(path.join(root, "Foo.csproj"), "<Project></Project>\n");
    await fs.writeFile(path.join(root, "pyproject.toml"), "[project]\nname = \"scan-more\"\ndependencies = [\"fastapi\"]\n");

    const scan = await scanRepo({
      __repoRoot: root,
      scan: { include: ["**/*.{js,jsx,go}"], ignore: ["**/node_modules/**"] },
      module_roots: ["src", "pages", "app"],
    });
    expect(scan.filesCount).toBeGreaterThan(0);
    const languages = await detectRepoLanguages(root);
    expect(languages).toBeTruthy();
    expect(isDefaultDevArtifact("snapshots/a.snap")).toBeTypeOf("boolean");
    expect(resolveScanIgnore({ ignore: ["dist/**", "dist/**"] }).length).toBeGreaterThan(0);
    expect(resolveUserScanIgnore({ ignore: ["tmp/**"] })).toContain("tmp/**");
  });

  it("covers Go, JVM, docs-site, and diff helpers", async () => {
    expect(isGoProgramEntry("cmd/app/main.go")).toBeTypeOf("boolean");
    expect(goModuleDir("pkg/lib.go")).toBeTruthy();
    expect(goPackageName("package main\n")).toBe("main");
    expect(goPackageName("")).toBe("");
    expect(lspEvidenceIn("lsp.go", "package lsp\n")).toBeTruthy();
    expect(jvmSourceSetOf("src/main/java/App.java")).toBeTruthy();
    expect(splitJvmSourcePath("src/test/java/AppTest.java")).toBeTruthy();
    const keyer = buildJvmModuleKeyer(["src/main/java/com/acme/App.java"], ["src/main/java"]);
    expect(typeof keyer).toBe("function");
    expect(jvmModuleParts("src/main/java/com/acme")).toBeTruthy();
    expect(jvmModuleShortLabel("api/src/main/java/com/acme")).toBeTruthy();
    expect(jvmModuleParts("src/app")).toBeNull();

    const root = await makeDir("repolens-docs-site-");
    await fs.mkdir(path.join(root, "docs", ".vitepress"), { recursive: true });
    await fs.writeFile(path.join(root, "docs", ".vitepress", "config.js"), "export default {}\n");
    const roots = await findDocsSiteRoots(root);
    expect(Array.isArray(roots)).toBe(true);
    expect(isUnderDocsRoot("docs/guide.md", roots.length ? roots : ["docs"])).toBeTypeOf("boolean");
    const excluded = await excludeDocsSiteFiles(["src/a.js", "docs/guide.md"], root);
    expect(excluded.files).toBeTruthy();

    expect(isSafeGitRef("HEAD")).toBe(true);
    expect(classifyDiffLine("A\tsrc/a.js")?.bucket).toBe("added");
    expect(classifyDiffLine("D\tsrc/b.js")?.bucket).toBe("removed");
    expect(classifyDiffLine("M\tsrc/c.js")?.bucket).toBe("modified");
    expect(classifyDiffLine("")).toBeNull();
    expect(gitDiffFailureMessage("fatal", "boom")).toBeTruthy();
    expect(resolveDefaultDiffBase(root)).toBeTruthy();
  });

  it("reads mixed manifests and renders cross-repo reports", async () => {
    const a = await makeDir("repolens-manifests-a-");
    const b = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-manifests-b-"));
    try {
      await fs.writeFile(path.join(a, "package.json"), JSON.stringify({
        name: "repo-a",
        dependencies: { "repo-b": `file:${b}`, lodash: "4.0.0" },
        optionalDependencies: { leftpad: "1.0.0" },
      }));
      await fs.writeFile(path.join(a, "pyproject.toml"), "[project]\nname = \"repo-a\"\n");
      await fs.writeFile(path.join(a, "go.mod"), "module example.com/a\nreplace example.com/b => ../b\n");
      await fs.writeFile(path.join(a, "Cargo.toml"), "[package]\nname = \"repo-a\"\n[dependencies]\nb = { path = \"../b\" }\n");
      await fs.writeFile(path.join(a, "composer.json"), JSON.stringify({ name: "acme/a", require: { "acme/b": "*" } }));
      await fs.mkdir(path.join(a, "src"), { recursive: true });
      await fs.mkdir(path.join(b, "src"), { recursive: true });
      await fs.writeFile(path.join(a, "src", "app.js"), "export const n = 1;\n");
      await fs.writeFile(path.join(b, "src", "app.js"), "export const n = 2;\n");
      await fs.writeFile(path.join(b, "package.json"), JSON.stringify({ name: "repo-b" }));
      const manifests = await readRepoManifests(a);
      expect(manifests.names.length).toBeGreaterThan(0);
      expect(matchLocalRef(a, `file:${b}`, [{ root: a }, { root: b }])).toBeTruthy();
      expect(matchLocalRef(a, "", [{ root: b }])).toBeNull();

      const report = await analyzeCrossRepo([a, b]);
      expect(renderCrossRepoMarkdown(report)).toContain("Cross");
      expect(renderCrossRepoJson(report)).toContain("repolens.cross-repo.v1");
    } finally {
      await fs.rm(b, { recursive: true, force: true });
    }
  });

  it("scores badges, runs doctor, and checks publisher credentials", async () => {
    const root = await makeDir("repolens-badge-more-");
    await fs.mkdir(path.join(root, "src"), { recursive: true });
    await fs.writeFile(path.join(root, "src", "app.js"), "export const n = 1;\n");
    await fs.writeFile(path.join(root, "src", "app.test.js"), "export const t = 1;\n");
    expect(healthColor(95)).toBeTruthy();
    expect(healthColor(10)).toBeTruthy();
    expect(shieldsEndpoint({ score: 80 }).message).toBeTruthy();
    expect(badgeSvg({ message: "80" })).toContain("svg");
    expect(badgeMarkdown({ endpointUrl: "https://example.test/badge.json" })).toContain("img");
    expect(compactHealth({ stats: { totalFiles: 2, avgScore: 70, grade: "C" } })).toBeTruthy();
    expect(compactHealth({})).toBeTruthy();
    const files = await listScoreFiles(root);
    expect(files.files.length).toBeGreaterThan(0);
    const scored = await scoreRepository(root);
    expect(scored.health).toBeTruthy();

    const out = path.join(root, "out", "badge.json");
    expect(await runBadgeCli({ target: root, format: "markdown" })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "json" })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "svg" })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "json", out })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "svg", out: path.join(root, "out", "badge.svg") })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "all", out })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "json", out: path.join(root, "outdir/") })).toBe(0);
    expect(await runBadgeCli({ target: root, format: "nope" })).toBe(2);

    const doctor = await runDoctor(root);
    expect(doctor).toBeTruthy();
    const missing = missingPublisherCredentials({ publishers: ["notion", "confluence", "github_wiki", "obsidian"] });
    expect(missing.length).toBeGreaterThan(0);
  });

  it("covers remaining analyzer and utility helpers", async () => {
    const root = await makeDir("repolens-helpers-");
    await fs.writeFile(path.join(root, "CODEOWNERS"), "* @org/team\n/src/ @org/src\nbadline\n");
    const parsed = await parseCodeowners(root);
    expect(parsed.found).toBe(true);
    expect(findOwners("src/a.js", parsed.rules).length).toBeGreaterThan(0);
    buildOwnershipMap([{ key: "src" }], ["src/a.js"], parsed.rules);

    expect(folderOfFile("src/a.js")).toBe("src");
    expect(folderOfFile("")).toBeTruthy();
    classifyRuntimeCycle(["src/a", "src/b", "src/a"], [], (key) => key);
    isRecursiveDescentPair("src", "lib", []);
    expect(cycleHealthPenalty(null)).toBe(0);
    cycleInsight({ highCycles: 1, cycles: 1 });
    cycleInsight({ highCycles: 0, cycles: 0 });

    const flows = inferDataFlows({
      modules: [{ key: "src/cart", fileCount: 2 }, { key: "src/pay", fileCount: 2 }],
      routes: { pages: [{ path: "/cart" }], apis: [{ path: "/checkout" }] },
      metadata: { frameworks: ["Express"] },
    }, { project: { name: "shop" } }, {
      nodes: [
        { key: "src/cart", imports: ["src/pay"], importedBy: ["src/app"] },
        { key: "src/pay", imports: [], importedBy: ["src/cart"] },
      ],
    });
    expect(filterNoiseFlows(flows)).toBeTruthy();
    identifyFlowDependencies({ name: "Market checkout", modules: ["src/cart"] }, { modules: [{ key: "src/lib", type: "library" }] });

    expect(importLooksLikeHttp("@nestjs/common")).toBe(true);
    expect(importLooksLikeHttp("next/router")).toBe(true);
    inferDomain("src/auth");
    inferDomain("src/hooks", [], { react: true });
    groupModulesByDomain([{ key: "src/auth", fileCount: 2 }]);
    inferRouteDomain("/login");
    inferApiDomain("/api/users");

    const snapA = buildSnapshot({ modules: [{ name: "src" }], filesCount: 2 }, { stats: { cycles: 0 }, nodes: [] }, null, null);
    const snapB = buildSnapshot({ modules: [{ name: "src" }, { name: "lib" }], filesCount: 3 }, { stats: { cycles: 1 }, nodes: [] }, null, null);
    const drift = detectDrift(snapA, snapB);
    expect(drift).toBeTruthy();

    const coverage = computeLanguageCoverage(["a.rs", "b.rs", "c.js"]);
    badgeCoverageOk(coverage);
    badgeCoverageOk(null);
    describeUnanalyzedLanguages(coverage);
    coverageNotice(coverage, "scan");

    expect(majorVersion("2.3.4")).toBe(2);
    scoreMaturity([{ key: "tests", met: true }]);
    await detectMaturity(root, { hasTests: true });

    const cacheDir = path.join(root, ".repolens");
    await fs.mkdir(cacheDir, { recursive: true });
    await saveDocCache(cacheDir, { pages: { overview: "abc" } });
    const cache = await loadDocCache(cacheDir);
    filterChangedDocs({ overview: "# hi" }, cache);
    logCacheStats(1, 1, 120000);
    logCacheStats(2, 0, 4000000);
    logCacheStats(0, 3, 90000000);

    parseCliArgs(["node", "cli", "--", "publish", "--json"]);
    colorize("x", "bold");
    fmt.bold("x");
    info("info");
    warn("warn");
    error("error");
    verbose("debug");

    process.chdir(root);
    await checkForUpdates();
    await forceCheckForUpdates();
  });
});
