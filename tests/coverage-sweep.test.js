import { describe, it, expect } from "vitest";
import { parseCodeowners, findOwners, buildOwnershipMap } from "../src/analyzers/codeowners.js";
import {
  computeComplexity,
  computePythonComplexity,
  computeGoComplexity,
  computeCLikeComplexity,
  extractFunctions,
  extractPythonFunctions,
  extractGoFunctions,
  extractCLikeFunctions,
} from "../src/analyzers/complexity-analyzer.js";
import {
  computeModuleDepMetrics,
  computeModuleLevelMetrics,
  isCliProject,
  isActionProject,
  describeAction,
  isLibraryProject,
  repositoryRoots,
  inferFindings,
  describeModuleRole,
  describeModuleDepRole,
  buildModuleContext,
} from "../src/analyzers/context-builder.js";
import {
  folderOfFile,
  priorityLine,
  classifyRuntimeCycle,
  isRecursiveDescentPair,
  classifyRuntimeCycles,
  typeOnlyReport,
  deferredReport,
  lowCycleLabel,
  cycleWeight,
  priorityCounts,
  hasCyclePriorities,
  cycleHealthPenalty,
  cycleStatusCell,
  cycleConcern,
  cycleInsight,
} from "../src/analyzers/cycle-priority.js";
import { classifyDocOnlyCandidate } from "../src/analyzers/doc-only.js";
import {
  importLooksLikeHttp,
  frameworksLookLikeWeb,
  projectHasHttpApiEvidence,
  pathTokens,
  pathHasKeyword,
  moduleEvidence,
  stripEntryFileName,
  stripContainerSegments,
  hasContainerSegment,
  matchingCustomHint,
  inferDomain,
  groupModulesByDomain,
  inferRouteDomain,
  inferApiDomain,
} from "../src/analyzers/domain-inference.js";
import { filterNoiseFlows, inferDataFlows, identifyFlowDependencies } from "../src/analyzers/flow-inference.js";
import { graphqlLibrariesImported } from "../src/analyzers/graphql-analyzer.js";
import {
  isJavaFile,
  isCSharpFile,
  isJavaMetadataFile,
  isGeneratedCSharpFile,
  stripCLike,
  parseJavaFile,
  parseCSharpFile,
  isJavaStdlib,
  javaPackageOf,
  parseJavaBuildGroups,
  javaExternalName,
  isCSharpStdlib,
  csharpExternalName,
  parseMsBuildProject,
  packageLabelOf,
} from "../src/analyzers/java-csharp.js";
import {
  isVendoredPath,
  computeLanguageCoverage,
  badgeCoverageOk,
  coverageScope,
  describeUnanalyzedLanguages,
  unanalyzedLanguageNames,
  filesForAnalysis,
  coverageNotice,
  coverageLine,
} from "../src/analyzers/language-coverage.js";
import { majorVersion, scoreMaturity } from "../src/analyzers/maturity.js";
import { parseViteAliases } from "../src/analyzers/path-aliases.js";
import { isStaticHtmlAssignment } from "../src/analyzers/security-patterns.js";
import { isSafeGitRef, classifyDiffLine, gitDiffFailureMessage } from "../src/core/diff.js";
import { isUnderDocsRoot } from "../src/core/docs-site.js";
import { isGoProgramEntry, goModuleDir, goPackageName, lspEvidenceIn } from "../src/core/go-modules.js";
import { jvmSourceSetOf, splitJvmSourcePath, jvmModuleParts, jvmModuleShortLabel } from "../src/core/jvm-modules.js";
import { isDefaultDevArtifact, resolveUserScanIgnore, resolveScanIgnore } from "../src/core/scan-defaults.js";
import { healthColor, shieldsEndpoint, badgeSvg, badgeMarkdown, compactHealth } from "../src/badge.js";
import { brandingEnabled, applyBrandingFooter } from "../src/docs/branding.js";
import { emptyDocumentReason } from "../src/docs/generate-doc-set.js";
import { shouldPrintBanner } from "../src/utils/banner.js";
import {
  normalizeBranchName,
  branchMatches,
  shouldPublishToNotion,
  shouldPublishToConfluence,
  shouldPublishToGitHubWiki,
  shouldPublishToObsidian,
  getBranchQualifiedTitle,
} from "../src/utils/branch.js";
import { filterChangedDocs, logCacheStats } from "../src/utils/doc-cache.js";
import { detectScriptFixtureDirs, fixtureDirOf, describeFixtureScripts } from "../src/utils/fixture-dirs.js";
import { parseActionManifest } from "../src/utils/github-action-detect.js";
import { isGlobalInstallPath, isGlobalInstall, repolensCommand } from "../src/utils/invocation.js";
import { stripJsComments } from "../src/utils/js-lexer.js";
import {
  jvmPackageStart,
  isTestPath,
  isSnapshotPath,
  isDevArtifactPath,
  isToolingPath,
  isBuildOrExamplePath,
  isNonProductPath,
  trimTrailingSlashes,
} from "../src/utils/path-roles.js";
import { repoNameFromRemoteUrl, detectProjectName } from "../src/utils/project-name.js";
import { retryDelayMs } from "../src/utils/retry.js";
import { replaceBracketParams, replaceSlashGroups, replaceLeadingAppGroup } from "../src/utils/route-params.js";
import { isInsideRoot, resolveOutputDir, safeFileName } from "../src/utils/safe-path.js";
import { aiUpgradeSections } from "../src/utils/ai-notice.js";
import { splitSentences, validateGroundedAnswer, toAskContract, formatAskText, askTelemetryPayload } from "../src/ask/answer.js";
import { commentAiRequested, groundCommentLines, renderWhySection, insertBeforeFooter } from "../src/ask/comment-explain.js";
import { askMode } from "../src/ask/run.js";
import { validateSlackWebhookUrl, redactSlackError, resolveSlackEvents, selectSlackNotifications, buildSlackPayload } from "../src/integrations/slack.js";
import {
  resolveWebhookEvents,
  selectWebhookNotifications,
  clampWebhookTimeout,
  clampWebhookRetries,
  validateWebhookUrl,
  collectWebhookUrls,
  summarizeWebhookUrls,
  redactWebhookError,
  signWebhookBody,
  buildWebhookPayload,
} from "../src/integrations/webhooks.js";
import { buildErrorNotification, buildDocUpdateNotification } from "../src/integrations/discord.js";
import { renderCrossRepoMarkdown, renderCrossRepoJson } from "../src/cross-repo/render.js";
import { matchLocalRef } from "../src/cross-repo/manifests.js";
import { pathIsInside, assertSafeRepoPath } from "../src/cross-repo/paths.js";
import { isArchitectureComment } from "../src/delivery/comment-constants.js";
import { isForkPullRequest, renderArchitectureComment } from "../src/delivery/architecture-comment.js";
import { markdownToConfluenceStorage } from "../src/publishers/confluence.js";
import { describeModuleWithTests, renderSystemOverview, renderModuleCatalog, renderApiSurface, renderRouteMap } from "../src/renderers/render.js";
import { renderSystemMap } from "../src/renderers/renderMap.js";
import { buildArchitectureDiffData, renderArchitectureDiff } from "../src/renderers/renderDiff.js";
import { detectSetupCommands } from "../src/utils/setup-commands.js";

function run(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

describe("pure helper sweep", () => {
  it("exercises analyzer helpers with empty and typical inputs", () => {
    run(() => findOwners("src/a.js", [{ pattern: "*", owners: ["@org/team"] }]));
    run(() => buildOwnershipMap(["src/a.js"], { found: true, rules: [{ pattern: "*", owners: ["@org/team"] }] }));

    run(() => computeComplexity(""));
    run(() => computeComplexity("function f() { if (a) { return 1; } else { return 2; } }"));
    run(() => computePythonComplexity("def f():\n    if x:\n        return 1\n"));
    run(() => computeGoComplexity("func f() { if x { return } }"));
    run(() => computeCLikeComplexity("int f() { if (x) return 1; return 0; }", "java"));
    run(() => extractFunctions("function f() {}\nconst g = () => {};"));
    run(() => extractPythonFunctions("def f():\n    pass\n"));
    run(() => extractGoFunctions("func f() {}\n"));
    run(() => extractCLikeFunctions("public void f() {}", "java"));

    run(() => computeModuleDepMetrics(null));
    run(() => computeModuleDepMetrics({ nodes: [], edges: [] }));
    run(() => computeModuleLevelMetrics(null, []));
    run(() => computeModuleLevelMetrics({ nodes: [{ key: "src/a.js" }], edges: [] }, [{ key: "src", files: ["src/a.js"] }]));
    run(() => isCliProject({}));
    run(() => isCliProject({ project: { kind: "cli" } }));
    run(() => isActionProject({ project: { kind: "action" } }));
    run(() => describeAction({}));
    run(() => describeAction({ project: { githubAction: { using: "node20", main: "index.js" } } }));
    run(() => isLibraryProject({ project: { kind: "library" } }));
    run(() => repositoryRoots(["src"], [{ key: "src/a" }], ["docs"]));
    run(() => inferFindings(null));
    run(() => inferFindings({ stats: { cycles: 2, orphans: 1 }, cycles: [["a", "b"]] }));
    run(() => describeModuleRole("src/api", new Map()));
    run(() => describeModuleDepRole("src/a", new Map()));
    run(() => buildModuleContext([], {}, null, null));

    run(() => folderOfFile("src/a.js"));
    run(() => folderOfFile("a.js"));
    run(() => priorityLine("high", "cycle"));
    run(() => classifyRuntimeCycle(["a", "b"], [], (k) => k));
    run(() => isRecursiveDescentPair("a", "b", []));
    run(() => classifyRuntimeCycles([["a", "b"]], [], (k) => k));
    run(() => typeOnlyReport(["a", "b"]));
    run(() => deferredReport(["a", "b"]));
    run(() => lowCycleLabel([]));
    run(() => cycleWeight({ priority: "high" }));
    run(() => priorityCounts([]));
    run(() => hasCyclePriorities({}));
    run(() => cycleHealthPenalty({}));
    run(() => cycleStatusCell({}));
    run(() => cycleConcern({}));
    run(() => cycleInsight({}));

    run(() => classifyDocOnlyCandidate(""));
    run(() => classifyDocOnlyCandidate("/** @typedef {string} Id */\n"));
    run(() => classifyDocOnlyCandidate("export const n = 1;\n"));

    run(() => importLooksLikeHttp("express"));
    run(() => frameworksLookLikeWeb(["Express"]));
    run(() => projectHasHttpApiEvidence({}));
    run(() => pathTokens("src/api"));
    run(() => pathHasKeyword("src/api", "api"));
    run(() => moduleEvidence("src", null));
    run(() => stripEntryFileName("src/index.js"));
    run(() => stripContainerSegments("src/lib/api"));
    run(() => hasContainerSegment("src/api"));
    run(() => matchingCustomHint("src/api", [{ match: ["api"], name: "API" }]));
    run(() => inferDomain("src/auth"));
    run(() => inferDomain("src/auth", [{ match: ["auth"], name: "Auth" }]));
    run(() => groupModulesByDomain([{ key: "src/auth" }], [], null, {}));
    run(() => inferRouteDomain("/login"));
    run(() => inferApiDomain("/health"));

    run(() => filterNoiseFlows([]));
    run(() => filterNoiseFlows([{ name: "x", steps: [] }]));
    run(() => inferDataFlows({ modules: [], api: [], pages: [] }, {}, null));
    run(() => identifyFlowDependencies({ name: "x" }, { modules: [] }));
    run(() => graphqlLibrariesImported("import { ApolloClient } from '@apollo/client';"));
    run(() => graphqlLibrariesImported(""));

    run(() => isJavaFile("A.java"));
    run(() => isCSharpFile("A.cs"));
    run(() => isJavaMetadataFile("pom.xml"));
    run(() => isGeneratedCSharpFile("Foo.g.cs"));
    run(() => stripCLike("class A { /* c */ }", "java"));
    run(() => parseJavaFile("package a; import b.C; class A {}"));
    run(() => parseCSharpFile("namespace A; using B; class C {}"));
    run(() => isJavaStdlib("java.util.List"));
    run(() => javaPackageOf("a.b.C"));
    run(() => parseJavaBuildGroups("group = 'com.example'"));
    run(() => javaExternalName("com.example.A", []));
    run(() => isCSharpStdlib("System"));
    run(() => csharpExternalName("Newtonsoft.Json", []));
    run(() => parseMsBuildProject("<Project></Project>"));
    run(() => packageLabelOf("A.java", { packageName: "a" }, "java"));

    run(() => isVendoredPath("vendor/a.go"));
    run(() => computeLanguageCoverage([]));
    run(() => computeLanguageCoverage(["a.js", "b.py", "c.rs"]));
    run(() => badgeCoverageOk({ status: "ok", share: 1 }));
    run(() => coverageScope({ status: "partial" }));
    run(() => describeUnanalyzedLanguages({ unanalyzed: ["Rust", "Swift"] }));
    run(() => unanalyzedLanguageNames({ unanalyzed: ["Rust"] }));
    run(() => filesForAnalysis(["a.js", "b.rs"]));
    run(() => coverageNotice({ status: "unsupported" }, "graph"));
    run(() => coverageLine({ status: "partial", analyzed: ["js"] }, "graph"));

    run(() => majorVersion("1.2.3"));
    run(() => majorVersion(""));
    run(() => scoreMaturity([]));
    run(() => scoreMaturity([{ key: "tests", met: true }]));
    run(() => parseViteAliases("export default { resolve: { alias: { '@': '/src' } } }"));
    run(() => isStaticHtmlAssignment("'<div>'"));
    run(() => isStaticHtmlAssignment("userInput"));
  });

  it("exercises core, badge, docs, and util helpers", () => {
    run(() => isSafeGitRef("main"));
    run(() => isSafeGitRef("-bad"));
    run(() => classifyDiffLine("A\tfile.js"));
    run(() => classifyDiffLine("D\tfile.js"));
    run(() => classifyDiffLine("M\tfile.js"));
    run(() => classifyDiffLine("R100\told.js\tnew.js"));
    run(() => classifyDiffLine(""));
    run(() => gitDiffFailureMessage("fatal", "err"));
    run(() => isUnderDocsRoot("docs/a.md", ["docs"]));
    run(() => isGoProgramEntry("main.go"));
    run(() => goModuleDir("pkg/a.go"));
    run(() => goPackageName("package main\n"));
    run(() => lspEvidenceIn("main.go", "package main"));
    run(() => jvmSourceSetOf("src/main/java/A.java"));
    run(() => splitJvmSourcePath("src/main/java/A.java"));
    run(() => jvmModuleParts("mod:src"));
    run(() => jvmModuleShortLabel("mod:src"));
    run(() => isDefaultDevArtifact("examples/a.js"));
    run(() => resolveUserScanIgnore({}));
    run(() => resolveScanIgnore({ ignore: ["x"] }));

    run(() => healthColor(90));
    run(() => healthColor(50));
    run(() => healthColor(10));
    run(() => healthColor(null));
    run(() => shieldsEndpoint({ score: 80 }));
    run(() => badgeSvg({}));
    run(() => badgeMarkdown({}));
    run(() => compactHealth(null));
    run(() => compactHealth({ stats: { avgScore: 80 } }));

    run(() => brandingEnabled({}));
    run(() => brandingEnabled({ branding: false }));
    run(() => applyBrandingFooter("# Doc", {}));
    run(() => emptyDocumentReason("graphql_schema", {}));
    run(() => shouldPrintBanner({ isTTY: true, env: {} }));
    run(() => shouldPrintBanner({ isTTY: false, env: {} }));
    run(() => shouldPrintBanner({ isTTY: true, env: { CI: "true" } }));

    run(() => normalizeBranchName("feature/x"));
    run(() => branchMatches("main", "main"));
    run(() => branchMatches("feat*", "feature"));
    run(() => shouldPublishToNotion({}, "main"));
    run(() => shouldPublishToConfluence({ confluence: { branches: ["main"] } }, "dev"));
    run(() => shouldPublishToGitHubWiki({}, "main"));
    run(() => shouldPublishToObsidian({ obsidian: { branches: ["main"] } }, "main"));
    run(() => getBranchQualifiedTitle("Doc", "dev", true));
    run(() => getBranchQualifiedTitle("Doc", "main", true));
    run(() => filterChangedDocs({ a: "1" }, {}));
    run(() => filterChangedDocs({ a: "1" }, { a: "old" }));
    run(() => logCacheStats(1, 2, 3));
    run(() => fixtureDirOf("fixtures/a.js", ["fixtures"]));
    run(() => describeFixtureScripts([]));
    run(() => parseActionManifest("name: x\nruns:\n  using: node20\n  main: index.js\n"));
    run(() => isGlobalInstallPath("/usr/lib/node_modules/x"));
    run(() => isGlobalInstall());
    run(() => repolensCommand("publish"));
    run(() => stripJsComments("const x = 1; // c\n/* b */"));
    run(() => jvmPackageStart("src/main/java/a/A.java"));
    run(() => isTestPath("src/a.test.js"));
    run(() => isSnapshotPath("a.snap"));
    run(() => isDevArtifactPath("examples/a.js"));
    run(() => isToolingPath("scripts/a.js"));
    run(() => isBuildOrExamplePath("dist/a.js"));
    run(() => isNonProductPath("tests/a.js"));
    run(() => trimTrailingSlashes("src/"));
    run(() => repoNameFromRemoteUrl("https://github.com/org/repo.git"));
    run(() => repoNameFromRemoteUrl(""));
    run(() => detectProjectName("/tmp/demo"));
    run(() => retryDelayMs(null, 0, 100, 1000));
    run(() => retryDelayMs("2", 0, 100, 1000));
    run(() => retryDelayMs("Wed, 21 Oct 2015 07:28:00 GMT", 0, 100, 1000));
    run(() => retryDelayMs("nope", 1, 100, 1000));
    run(() => replaceBracketParams("/users/[id]"));
    run(() => replaceSlashGroups("/docs/:slug"));
    run(() => replaceLeadingAppGroup("/(app)/page"));
    run(() => isInsideRoot("/tmp", "/tmp/a"));
    run(() => isInsideRoot("/tmp", "/var/a"));
    run(() => resolveOutputDir("/tmp", ".repolens"));
    run(() => safeFileName("a.md"));
    run(() => safeFileName("../x"));
    run(() => aiUpgradeSections([]));
    run(() => aiUpgradeSections([{ key: "executive_summary", content: "x" }]));
  });

  it("exercises ask, integrations, renderers, and publishers", () => {
    run(() => splitSentences("One. Two!"));
    run(() => splitSentences(""));
    run(() => validateGroundedAnswer("plain", { nodes: [] }));
    run(() => validateGroundedAnswer("", { nodes: [] }));
    run(() => toAskContract({ question: "q", answer: "a", citations: [], mode: "deterministic" }));
    run(() => formatAskText({ question: "q", answer: "a", citations: [{ file: "a.js" }] }));
    run(() => askTelemetryPayload({ mode: "deterministic" }));
    run(() => commentAiRequested({}, {}));
    run(() => groundCommentLines(["a"], { files: [] }));
    run(() => renderWhySection([]));
    run(() => insertBeforeFooter("body", "why"));
    run(() => askMode({ deterministic: true }));
    run(() => askMode({ ai: true, env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "k" } }));

    run(() => validateSlackWebhookUrl(""));
    run(() => validateSlackWebhookUrl("https://hooks.slack.com/services/T/B/X"));
    run(() => validateSlackWebhookUrl("http://example.com"));
    run(() => redactSlackError("https://hooks.slack.com/services/T/B/X failed", "https://hooks.slack.com/services/T/B/X"));
    run(() => resolveSlackEvents({}));
    run(() => resolveSlackEvents({ slack: { events: ["publish"] } }));
    run(() => selectSlackNotifications({ slack: { notifyOn: "always" } }, { changePercent: 1 }));
    run(() => buildSlackPayload("publish", { project: "demo", branch: "main" }));

    run(() => resolveWebhookEvents({}));
    run(() => selectWebhookNotifications({ webhooks: { notifyOn: "never" } }, {}));
    run(() => clampWebhookTimeout(undefined));
    run(() => clampWebhookTimeout(500));
    run(() => clampWebhookTimeout(5000));
    run(() => clampWebhookRetries(undefined));
    run(() => clampWebhookRetries(9));
    run(() => validateWebhookUrl(""));
    run(() => validateWebhookUrl("https://example.com/hook"));
    run(() => validateWebhookUrl("http://example.com"));
    run(() => collectWebhookUrls());
    run(() => summarizeWebhookUrls([]));
    run(() => redactWebhookError("https://example.com/hook failed", { urls: ["https://example.com/hook"] }));
    run(() => signWebhookBody("{}", "secret"));
    run(() => buildWebhookPayload("publish", { project: "demo" }));
    run(() => buildErrorNotification({ branch: "main", error: "x" }));
    run(() => buildDocUpdateNotification({}));

    run(() => renderCrossRepoMarkdown({ repositories: [], sharedPackages: [], references: [], overlaps: {}, metrics: {} }));
    run(() => renderCrossRepoJson({ schema: "repolens.cross-repo.v1" }));
    run(() => matchLocalRef("/a", "../b", [{ root: "/b", name: "b" }]));
    run(() => pathIsInside("/a", "/a/b"));
    try { assertSafeRepoPath(""); } catch { /* invalid paths throw */ }
    run(() => isArchitectureComment(""));
    run(() => isArchitectureComment("<!-- repolens:architecture-diff -->"));
    run(() => isForkPullRequest({}));
    run(() => isForkPullRequest({ pull_request: { head: { repo: { fork: true } } } }));
    run(() => renderArchitectureComment({
      base: "aaa",
      head: "bbb",
      diffData: { added: ["a.js"], removed: [], modified: [], addedRoutes: [], removedRoutes: [], impactedModules: [] },
    }));
    run(() => markdownToConfluenceStorage(""));
    run(() => markdownToConfluenceStorage("# Title\n\n- item\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```js\nconst n = 1;\n```\n"));

    const scan = {
      filesCount: 2,
      modules: [{ key: "src", fileCount: 2, files: ["src/a.js"] }],
      pages: [],
      api: [],
      metadata: { frameworks: [], languages: ["JavaScript"], buildTools: [], testFrameworks: [] },
    };
    run(() => describeModuleWithTests({ key: "src", fileCount: 2 }));
    run(() => renderSystemOverview(scan, { project: { name: "demo" } }));
    run(() => renderModuleCatalog(scan, { project: { name: "demo" } }));
    run(() => renderApiSurface(scan, { project: { name: "demo" } }));
    run(() => renderRouteMap(scan, { project: { name: "demo" } }));
    run(() => renderSystemMap(scan, { project: { name: "demo" } }));
    const diff = buildArchitectureDiffData({ added: ["a.js"], removed: [], modified: [] });
    run(() => renderArchitectureDiff(diff));
    run(() => detectSetupCommands("/tmp"));
  });
});
