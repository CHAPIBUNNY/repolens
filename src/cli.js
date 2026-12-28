import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createInterface } from "node:readline/promises";
import { loadConfig } from "./core/config.js";
import { scanRepo } from "./core/scan.js";
import { getGitDiff, resolveDefaultDiffBase } from "./core/diff.js";
import { runDoctor } from "./doctor.js";

import {
  renderSystemOverview,
  renderModuleCatalog,
  renderApiSurface,
  renderRouteMap
} from "./renderers/render.js";
import { renderSystemMap } from "./renderers/renderMap.js";
import { renderArchitectureDiff, buildArchitectureDiffData } from "./renderers/renderDiff.js";

import { upsertPrComment } from "./delivery/comment.js";
import { runInit } from "./init.js";
import { runMigrate } from "./migrate.js";
import { runWatch } from "./watch.js";
import { info, error, warn, fmt } from "./utils/logger.js";
import { formatError } from "./utils/errors.js";
import { checkForUpdates } from "./utils/update-check.js";
import { detectProjectName } from "./utils/project-name.js";
import { aiUpgradeSections } from "./utils/ai-notice.js";
import { generateDocumentSet } from "./docs/generate-doc-set.js";
import { writeDocumentSet } from "./docs/write-doc-set.js";
import { loadPlugins } from "./plugins/loader.js";
import { PluginManager } from "./plugins/manager.js";
import { printHelp } from "./help.js";
import { parseCliArgs } from "./cli-args.js";
import { isNonInteractiveEnvironment } from "./utils/interactive.js";
import { shouldPrintBanner } from "./utils/banner.js";
import { detectRepoLanguages } from "./core/languages.js";
import { publishDocs, missingPublisherCredentials } from "./publishers/index.js";
import { 
  initTelemetry, 
  captureError, 
  setContext, 
  closeTelemetry,
  trackUsage,
  startTimer,
  stopTimer,
  sendFeedback,
  getTimings
} from "./utils/telemetry.js";

// Standardized exit codes
const EXIT_SUCCESS = 0;
const EXIT_ERROR = 1;
const EXIT_VALIDATION = 2;

function exitIfNoFilesScanned(scan, cfg) {
  if ((scan?.filesCount || 0) > 0) return;
  const patterns = Array.isArray(cfg?.scan?.include) && cfg.scan.include.length
    ? cfg.scan.include.join(", ")
    : "(none)";
  error("WARNING: 0 files scanned.");
  error(`scan.include matched no files (${patterns}).`);
  error("Empty documentation was not written.");
  error("Update scan.include, or run `repolens init --quick` to detect this repository's language.");
  process.exit(EXIT_VALIDATION);
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Simple Y/n prompt for CLI interaction
 * Returns true for Y/y/yes/empty, false for N/n/no
 */
async function promptYesNo(question, defaultYes = true) {
  // Skip prompts in CI or non-TTY environments
  if (process.env.CI || process.env.REPOLENS_NON_INTERACTIVE || !process.stdin.isTTY) {
    return defaultYes;
  }
  
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultYes ? "(Y/n)" : "(y/N)";
    const answer = await rl.question(`${question} ${suffix}: `);
    const normalized = answer.trim().toLowerCase();
    if (normalized === "") return defaultYes;
    return normalized === "y" || normalized === "yes";
  } finally {
    rl.close();
  }
}

/**
 * Show AI enhancement prompt and optionally enable GitHub Models
 * Returns true if AI was enabled by user, false otherwise
 */
async function promptForAI(cfg) {
  const aiAlreadyConfigured = cfg.ai?.enabled || process.env.REPOLENS_AI_ENABLED === "true";
  
  // Already configured - no need to prompt
  if (aiAlreadyConfigured) {
    info(`\n🤖 AI-enhanced documentation ${fmt.boldGreen("enabled")}`);
    return { enabled: true, wasPrompted: false };
  }
  
  const hasGitHubToken = Boolean(process.env.GITHUB_TOKEN);
  
  // No token available - show instructions
  if (!hasGitHubToken) {
    return { enabled: false, wasPrompted: false, noToken: true };
  }
  
  // Token available - prompt user
  info(`\n${fmt.cyan("┌──────────────────────────────────────────────────────────────────┐")}`);
  info(`${fmt.cyan("│")} ${fmt.boldYellow("✨ AI-Enhanced Documentation Available")}                         ${fmt.cyan("│")}`);
  info(`${fmt.cyan("├──────────────────────────────────────────────────────────────────┤")}`);
  info(`${fmt.cyan("│")} GITHUB_TOKEN detected! You can enable ${fmt.boldGreen("FREE")} AI-powered docs:     ${fmt.cyan("│")}`);
  info(`${fmt.cyan("│")}   ${fmt.yellow("•")} Executive Summary — plain language overview for leadership   ${fmt.cyan("│")}`);
  info(`${fmt.cyan("│")}   ${fmt.yellow("•")} Business Domains — what the system does for stakeholders    ${fmt.cyan("│")}`);
  info(`${fmt.cyan("│")}   ${fmt.yellow("•")} Architecture Overview — deeper narrative for architects     ${fmt.cyan("│")}`);
  info(`${fmt.cyan("│")}   ${fmt.yellow("•")} Data Flows — how information moves through your system      ${fmt.cyan("│")}`);
  info(`${fmt.cyan("│")}   ${fmt.yellow("•")} Developer Onboarding — getting started guide for new hires  ${fmt.cyan("│")}`);
  info(`${fmt.cyan("└──────────────────────────────────────────────────────────────────┘")}`);
  
  const enableAI = await promptYesNo(`\n${fmt.boldGreen("🆓")} Enable free AI with GitHub Models?`, true);
  
  if (enableAI) {
    cfg.ai = { enabled: true, provider: "github" };
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_PROVIDER = "github";
    info(`\n${fmt.boldGreen("✓")} AI-enhanced documentation enabled via GitHub Models`);
    return { enabled: true, wasPrompted: true };
  } else {
    info(`\n${fmt.dim("→")} Running in deterministic mode (AI skipped)`);
    return { enabled: false, wasPrompted: true };
  }
}

/**
 * Show the post-generation AI notice for users without GITHUB_TOKEN
 */
function showPostGenerationAINotice(documents) {
  const sections = aiUpgradeSections(documents);
  if (sections.length === 0) return;
  const bar = "─".repeat(66);
  const row = (text) => `${fmt.cyan("│")}${text.padEnd(66)}${fmt.cyan("│")}`;
  info(`\n${fmt.cyan(`┌${bar}┐`)}`);
  info(`${fmt.cyan("│")} ${fmt.boldYellow("✨ Unlock AI-Enhanced Documentation")}${" ".repeat(66 - 36)}${fmt.cyan("│")}`);
  info(fmt.cyan(`├${bar}┤`));
  info(row(" These sections used rule-based text. AI can rewrite them as:"));
  for (const section of sections) {
    info(row(`   • ${section.title} — ${section.ai}`));
  }
  info(row(""));
  info(`${fmt.cyan("│")} ${fmt.boldGreen("🆓 Enable for FREE with GitHub Models:")}${" ".repeat(66 - 39)}${fmt.cyan("│")}`);
  info(row("   Run: repolens init → the wizard will guide you through setup"));
  info(row("   Or preview: export GITHUB_TOKEN=<your-token> && repolens demo"));
  info(fmt.cyan(`└${bar}┘`));
}

function printPerformanceSummary() {
  const timings = getTimings();
  if (timings.length === 0) return;

  console.log("\n" + "─".repeat(40));
  console.log("  Phase          Duration");
  console.log("  " + "─".repeat(30));
  let total = 0;
  for (const { operation, duration } of timings) {
    const label = operation.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
    console.log(`  ${label.padEnd(16)} ${formatDuration(duration)}`);
    total += duration;
  }
  console.log("  " + "─".repeat(30));
  console.log(`  ${"Total".padEnd(16)} ${formatDuration(total)}`);
  console.log("─".repeat(40));
}

async function getPackageVersion() {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const packageJsonPath = path.resolve(__dirname, "../package.json");

  const raw = await fs.readFile(packageJsonPath, "utf8");
  const pkg = JSON.parse(raw);

  return pkg.version || "0.0.0";
}

async function printBanner() {
  if (!shouldPrintBanner()) return;
  const version = await getPackageVersion();
  console.log(`
██████╗ ███████╗██████╗  ██████╗ ██╗     ███████╗███╗   ██╗███████╗
██╔══██╗██╔════╝██╔══██╗██╔═══██╗██║     ██╔════╝████╗  ██║██╔════╝
██████╔╝█████╗  ██████╔╝██║   ██║██║     █████╗  ██╔██╗ ██║███████╗
██╔══██╗██╔══╝  ██╔═══╝ ██║   ██║██║     ██╔══╝  ██║╚██╗██║╚════██║
██║  ██║███████╗██║     ╚██████╔╝███████╗███████╗██║ ╚████║███████║
╚═╝  ╚═╝╚══════╝╚═╝      ╚═════╝ ╚══════╝╚══════╝╚═╝  ╚═══╝╚══════╝
          🔍 Repository Intelligence by RepoLens
          v${version}
`);
  console.log("─".repeat(70));
}

function getArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

/**
 * Auto-discover .repolens.yml starting from current directory
 * Searches upward through parent directories until found or root reached
 */
async function findConfig(startDir = process.cwd()) {
  let currentDir = path.resolve(startDir);
  const root = path.parse(currentDir).root;

  while (currentDir !== root) {
    const configPath = path.join(currentDir, ".repolens.yml");
    try {
      await fs.access(configPath);
      return configPath;
    } catch {
      // Config not found, try parent directory
      currentDir = path.dirname(currentDir);
    }
  }

  // Check root directory as final attempt
  const rootConfigPath = path.join(root, ".repolens.yml");
  try {
    await fs.access(rootConfigPath);
    return rootConfigPath;
  } catch {
    throw new Error(
      formatError("CONFIG_NOT_FOUND")
    );
  }
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));

  // Help and version return before telemetry and the update check.
  // bin/repolens.js answers --version/--help without loading this module.
  if (parsed.help) {
    const topic = parsed.command && parsed.command !== "help" ? parsed.command : undefined;
    printHelp(topic);
    return;
  }

  if (parsed.version) {
    const version = await getPackageVersion();
    console.log(version);
    return;
  }

  if (parsed.errors.length > 0) {
    for (const message of parsed.errors) error(message);
    error("Run 'repolens help' for usage information.");
    process.exit(EXIT_VALIDATION);
  }

  if (parsed.flags["--target"]) {
    const targetPath = parsed.flags["--target"];
    let targetIsDirectory = false;
    try {
      const stat = await fs.stat(targetPath);
      targetIsDirectory = stat.isDirectory();
    } catch {
      targetIsDirectory = false;
    }
    if (!targetIsDirectory) {
      error(`Target directory not found: ${targetPath}`);
      process.exit(EXIT_VALIDATION);
    }
  }

  const command = parsed.command;

  if (!command) {
    printHelp();
    return;
  }

  // MCP stdio must start before telemetry and the npm update check.
  // Those both can open the network, and logs must stay off stdout.
  if (command === "badge") {
    const { runBadgeCli } = await import("./badge.js");
    const code = await runBadgeCli({
      target: parsed.flags["--target"] || process.cwd(),
      format: parsed.flags["--format"] || "json",
      out: parsed.flags["--out"],
      url: parsed.flags["--url"] || "",
      link: parsed.flags["--link"] || "",
      label: parsed.flags["--label"] || "code health",
    });
    process.exit(code);
  }

  if (command === "comment") {
    const { runPullRequestComment } = await import("./delivery/architecture-comment.js");
    const code = await runPullRequestComment({
      repo: parsed.flags["--target"] || process.cwd(),
      base: parsed.flags["--base"],
      head: parsed.flags["--head"],
      ai: Boolean(parsed.flags["--ai"]),
      deterministic: Boolean(parsed.flags["--deterministic"]),
    });
    process.exit(code);
  }

  if (command === "ask") {
    const { runAskCli } = await import("./ask/run.js");
    const code = await runAskCli({
      target: parsed.flags["--target"] || process.cwd(),
      configPath: parsed.flags["--config"],
      question: parsed.question,
      json: Boolean(parsed.flags["--json"]),
      ai: Boolean(parsed.flags["--ai"]),
      deterministic: Boolean(parsed.flags["--deterministic"]),
    });
    process.exit(code);
  }

  if (command === "cross-repo") {
    const { runCrossRepoCli } = await import("./cross-repo/run.js");
    const code = await runCrossRepoCli({
      paths: parsed.paths,
      configPath: parsed.flags["--config"],
      json: Boolean(parsed.flags["--json"]),
      out: parsed.flags["--out"],
    });
    process.exit(code);
  }

  if (command === "boundaries") {
    const { runBoundariesCli } = await import("./boundaries/run.js");
    const code = await runBoundariesCli({
      target: parsed.flags["--target"] || process.cwd(),
      configPath: parsed.flags["--config"],
      json: Boolean(parsed.flags["--json"]),
      out: parsed.flags["--out"],
      fail: Boolean(parsed.flags["--fail"]),
    });
    process.exit(code);
  }

  if (command === "app") {
    const { runGitHubApp } = await import("./github-app/run.js");
    const code = await runGitHubApp({
      manifest: Boolean(parsed.flags["--manifest"]),
      port: parsed.flags["--port"],
      host: parsed.flags["--host"],
      webhookPath: parsed.flags["--webhook-path"],
    });
    process.exit(code);
  }

  if (command === "mcp") {
    process.env.REPOLENS_LOG_STDERR = "1";
    const { startMcpServer } = await import("./mcp/server.js");
    await startMcpServer();
    return;
  }

  // Initialize telemetry (opt-in via REPOLENS_TELEMETRY_ENABLED=true).
  // @sentry/node is optional; init is a no-op when it is not installed.
  await initTelemetry();
  setContext("cli", {
    command: command || "publish",
    args: process.argv.slice(2),
    nodeVersion: process.version,
    platform: process.platform,
  });

  // Check for updates (non-blocking, runs in background)
  checkForUpdates().catch(() => {/* Silently fail */});

  if (command === "init") {
    await printBanner();
    const targetDir = getArg("--target") || process.cwd();
    // Interactive is now the default; use --quick for minimal scaffolding
    const quick = process.argv.includes("--quick") || process.argv.includes("--non-interactive");
    const interactive = !quick;
    info(`Initializing RepoLens in: ${targetDir}`);
    
    const timer = startTimer("init");
    try {
      await runInit(targetDir, { interactive });
      const duration = stopTimer(timer);
      info("✓ RepoLens initialized successfully");
      
      trackUsage("init", "success", { duration });
      await closeTelemetry();
    } catch (err) {
      stopTimer(timer);
      captureError(err, { command: "init", targetDir });
      trackUsage("init", "failure");
      error("Failed to initialize RepoLens:");
      error(err.message);
      await closeTelemetry();
      process.exit(EXIT_ERROR);
    }
    return;
  }

  if (command === "doctor") {
    await printBanner();
    const targetDir = getArg("--target") || process.cwd();
    info(`Validating RepoLens setup in: ${targetDir}`);
    
    const timer = startTimer("doctor");
    try {
      const result = await runDoctor(targetDir);
      const duration = stopTimer(timer);
      
      if (result && result.ok === false) {
        trackUsage("doctor", "failure", { duration });
        await closeTelemetry();
        process.exit(EXIT_VALIDATION);
      }
      
      info("✓ RepoLens validation passed");
      trackUsage("doctor", "success", { duration });
      await closeTelemetry();
    } catch (err) {
      stopTimer(timer);
      captureError(err, { command: "doctor", targetDir });
      trackUsage("doctor", "failure");
      error("Validation failed:");
      error(err.message);
      await closeTelemetry();
      process.exit(EXIT_VALIDATION);
    }
    return;
  }

  if (command === "migrate") {
    const targetDir = getArg("--target") || process.cwd();
    const dryRun = process.argv.includes("--dry-run");
    const force = process.argv.includes("--force");
    
    const timer = startTimer("migrate");
    try {
      const result = await runMigrate(targetDir, { dryRun, force });
      const duration = stopTimer(timer);
      
      trackUsage("migrate", "success", {
        duration,
        migratedCount: result?.migratedCount || 0,
        skippedCount: result?.skippedCount || 0,
        dryRun,
      });
      await closeTelemetry();
    } catch (err) {
      stopTimer(timer);
      captureError(err, { command: "migrate", targetDir, dryRun, force });
      trackUsage("migrate", "failure", { dryRun });
      error("Migration failed:");
      error(err.message);
      await closeTelemetry();
      process.exit(EXIT_ERROR);
    }
    return;
  }

  if (command === "watch") {
    await printBanner();
    let configPath;
    try {
      configPath = getArg("--config") || await findConfig();
      info(`Using config: ${configPath}`);
    } catch (err) {
      error(err.message);
      process.exit(EXIT_VALIDATION);
    }
    const watchResult = await runWatch(configPath);
    if (watchResult && watchResult.ok === false) {
      await closeTelemetry();
      process.exit(EXIT_VALIDATION);
    }
    return;
  }

  if (command === "publish") {
    await printBanner();
    
    const commandTimer = startTimer("publish");
    
    // Auto-discover config if not provided
    let configPath;
    try {
      configPath = getArg("--config") || await findConfig();
      info(`Using config: ${configPath}`);
    } catch (err) {
      stopTimer(commandTimer);
      error(err.message);
      process.exit(EXIT_VALIDATION);
    }

    let cfg, scan;
    try {
      info("Loading configuration...");
      cfg = await loadConfig(configPath);
    } catch (err) {
      stopTimer(commandTimer);
      captureError(err, { command: "publish", step: "load-config", configPath });
      trackUsage("publish", "failure", { step: "config-load" });
      error(formatError("CONFIG_VALIDATION_FAILED", err));
      await closeTelemetry();
      process.exit(EXIT_VALIDATION);
    }

    if (parsed.flags["--strict"]) {
      const missing = missingPublisherCredentials(cfg);
      if (missing.length > 0) {
        stopTimer(commandTimer);
        error("Missing publisher credentials (--strict):");
        for (const item of missing) error(`  ${item}`);
        trackUsage("publish", "failure", { step: "strict-credentials" });
        await closeTelemetry();
        process.exit(EXIT_VALIDATION);
      }
    }

    // Prompt for AI enhancement if GITHUB_TOKEN is available
    const aiResult = await promptForAI(cfg);

    // Load plugins
    let pluginManager;
    try {
      const plugins = await loadPlugins(cfg.plugins, cfg.__repoRoot);
      pluginManager = new PluginManager(plugins);
      if (pluginManager.hasPlugins()) {
        info(`Loaded ${pluginManager.count} plugin(s): ${pluginManager.names.join(", ")}`);
      }
    } catch (err) {
      warn(`Plugin loading failed: ${err.message}`);
      pluginManager = new PluginManager([]);
    }

    try {
      info("Scanning repository...");
      const scanTimer = startTimer("scan");
      scan = await scanRepo(cfg);
      stopTimer(scanTimer);
      info(`Detected ${scan.modules?.length || 0} modules`);
      exitIfNoFilesScanned(scan, cfg);
    } catch (err) {
      stopTimer(commandTimer);
      captureError(err, { command: "publish", step: "scan", patterns: cfg.scan?.patterns });
      trackUsage("publish", "failure", { step: "scan" });
      const code = err.message?.includes("No files") ? "SCAN_NO_FILES" 
                 : err.message?.includes("limit") ? "SCAN_TOO_MANY_FILES" : null;
      error(code ? formatError(code, err) : `Failed to scan repository:\n  ${err.message}`);
      await closeTelemetry();
      process.exit(EXIT_ERROR);
    }

    const rawDiff = getGitDiff(resolveDefaultDiffBase(cfg.__repoRoot || process.cwd()), cfg.__repoRoot || process.cwd());
    const diffData = buildArchitectureDiffData(rawDiff);

    try {
      info("Generating documentation set...");
      const renderTimer = startTimer("render");
      const docSet = await generateDocumentSet(scan, cfg, rawDiff, pluginManager);
      stopTimer(renderTimer);
      
      info("Writing documentation to disk...");
      const writeResult = await writeDocumentSet(docSet, process.cwd());
      info(`✓ Generated ${writeResult.documentCount} documents in ${writeResult.outputDir}`);
      
      // Build legacy renderedPages format for Notion publishing
      const renderedPages = {};
      for (const doc of docSet.documents) {
        // Map new document keys to legacy keys for backwards compatibility
        const legacyKey = doc.key;
        renderedPages[legacyKey] = doc.content;
      }
      
      info("Publishing documentation...");
      const publishTimer = startTimer("publish_docs");
      await publishDocs(cfg, renderedPages, scan, pluginManager, {
        drift: docSet.drift || docSet.artifacts?.drift,
        cycles: docSet.cycles,
      });
      stopTimer(publishTimer);
      
      // PR comment is best-effort - don't fail the whole run if it errors
      try {
        await upsertPrComment(diffData);
      } catch (prCommentErr) {
        warn(`PR comment failed (non-blocking): ${prCommentErr.message}`);
      }
      info("✓ Documentation published successfully");
      
      const totalDuration = stopTimer(commandTimer);
      
      printPerformanceSummary();
      
      // Track successful publish with comprehensive metrics
      const publishers = [];
      if (cfg.publishers?.notion?.enabled !== false) publishers.push("notion");
      if (cfg.publishers?.markdown?.enabled !== false) publishers.push("markdown");
      
      trackUsage("publish", "success", {
        duration: totalDuration,
        fileCount: scan.filesCount || 0,
        moduleCount: scan.modules?.length || 0,
        aiEnabled: Boolean(process.env.REPOLENS_AI_API_KEY || process.env.OPENAI_API_KEY),
        aiProvider: process.env.AI_PROVIDER || "openai",
        publishers,
        documentCount: writeResult.documentCount,
      });
    } catch (err) {
      stopTimer(commandTimer);
      captureError(err, { command: "publish", step: "generate-or-publish", publishers: cfg.publishers });
      trackUsage("publish", "failure", { step: "generate-or-publish" });
      error("Failed to publish documentation:");
      error(err.message);
      await closeTelemetry();
      process.exit(EXIT_ERROR);
    }

    await closeTelemetry();
    return;
  }

  if (command === "demo") {
    await printBanner();
    info("Demo mode — generating local documentation (no API keys required)...");
    
    const commandTimer = startTimer("demo");
    const targetDir = getArg("--target") || process.cwd();
    
    // Try to load existing config, otherwise use sensible defaults.
    // Start at --target so a demo of another directory does not pick up
    // the config in the shell's current directory.
    let cfg;
    try {
      const configPath = getArg("--config") || await findConfig(targetDir);
      info(`Using config: ${configPath}`);
      cfg = await loadConfig(configPath);
    } catch {
      const detected = await detectRepoLanguages(targetDir);
      const languageNames = detected.languages.map((lang) => lang.label).join(", ");
      info(languageNames
        ? `No .repolens.yml found — scanning ${languageNames}`
        : "No .repolens.yml found — using multi-language scan patterns");
      cfg = {
        configVersion: 1,
        project: { name: detectProjectName(targetDir) },
        publishers: ["markdown"],
        scan: {
          include: detected.include,
          ignore: ["**/node_modules/**", "**/dist/**", "**/build/**", "**/.git/**", "**/vendor/**", "**/target/**", "**/__pycache__/**", "**/.venv/**"],
        },
        module_roots: detected.moduleRoots,
        outputs: {
          pages: [
            { key: "system_overview", title: "System Overview" },
            { key: "module_catalog", title: "Module Catalog" },
            { key: "api_surface", title: "API Surface" },
            { key: "route_map", title: "Route Map" },
            { key: "system_map", title: "System Map" },
            { key: "executive_summary", title: "Executive Summary" },
            { key: "business_domains", title: "Business Domains" },
            { key: "architecture_overview", title: "Architecture Overview" },
            { key: "data_flows", title: "Data Flows" },
            { key: "developer_onboarding", title: "Developer Onboarding" },
          ],
        },
        __repoRoot: targetDir,
        __configPath: path.join(targetDir, ".repolens.yml"),
      };
    }
    
    // Prompt for AI enhancement if GITHUB_TOKEN is available
    const aiResult = await promptForAI(cfg);
    
    try {
      info("Scanning repository...");
      const scanTimer = startTimer("scan");
      const scan = await scanRepo(cfg);
      stopTimer(scanTimer);
      info(`Detected ${scan.modules?.length || 0} modules, ${scan.filesCount || 0} files`);
      exitIfNoFilesScanned(scan, cfg);

      const rawDiff = getGitDiff(resolveDefaultDiffBase(targetDir), cfg.__repoRoot || targetDir);
      
      info("Generating documentation set...");
      const renderTimer = startTimer("render");
      const docSet = await generateDocumentSet(scan, cfg, rawDiff);
      stopTimer(renderTimer);
      
      info("Writing documentation to disk...");
      const writeResult = await writeDocumentSet(docSet, targetDir);
      
      const totalDuration = stopTimer(commandTimer);
      
      info(`\n✓ Generated ${writeResult.documentCount} documents in ${writeResult.outputDir}`);
      info("Browse your docs: open the .repolens/ directory");
      info("\nTo publish to Notion, Confluence, or GitHub Wiki, run: repolens publish");
      
      if (aiResult.enabled && aiResult.wasPrompted) {
        info(`\n🤖 AI-enhanced docs were generated using ${fmt.boldGreen("GitHub Models (FREE)")}`);
        info("   To keep AI enabled permanently, run: repolens init");
      } else if (aiResult.noToken) {
        // No GITHUB_TOKEN - show instructions
        showPostGenerationAINotice(docSet.documents);
      }
      
      printPerformanceSummary();
      
      trackUsage("demo", "success", {
        duration: totalDuration,
        fileCount: scan.filesCount || 0,
        moduleCount: scan.modules?.length || 0,
        documentCount: writeResult.documentCount,
        usedConfig: Boolean(cfg.__configPath && cfg.__configPath !== path.join(targetDir, ".repolens.yml")),
      });
    } catch (err) {
      stopTimer(commandTimer);
      captureError(err, { command: "demo", targetDir });
      trackUsage("demo", "failure");
      error("Demo failed:");
      error(err.message);
      await closeTelemetry();
      process.exit(EXIT_ERROR);
    }
    
    await closeTelemetry();
    return;
  }

  if (command === "uninstall") {
    await printBanner();
    
    const targetDir = getArg("--target") || process.cwd();
    const forceFlag = process.argv.includes("--force");
    
    info("Scanning for RepoLens files...\n");
    
    // All files/directories that RepoLens creates
    const candidates = [
      { path: path.join(targetDir, ".repolens"),                    type: "dir",  label: ".repolens/",                     source: "demo/publish" },
      { path: path.join(targetDir, ".repolens.yml"),                type: "file", label: ".repolens.yml",                  source: "init" },
      { path: path.join(targetDir, ".github", "workflows", "repolens.yml"), type: "file", label: ".github/workflows/repolens.yml", source: "init" },
      { path: path.join(targetDir, ".env.example"),                 type: "file", label: ".env.example",                   source: "init" },
      { path: path.join(targetDir, "README.repolens.md"),           type: "file", label: "README.repolens.md",             source: "init" },
    ];
    
    // Check which files exist
    const found = [];
    for (const item of candidates) {
      try {
        const stat = await fs.stat(item.path);
        if ((item.type === "dir" && stat.isDirectory()) || (item.type === "file" && stat.isFile())) {
          found.push(item);
        }
      } catch {
        // File doesn't exist — skip
      }
    }
    
    if (found.length === 0) {
      info("No RepoLens files found. Nothing to remove.");
      await closeTelemetry();
      return;
    }
    
    info("Found the following RepoLens files:\n");
    for (const item of found) {
      const icon = item.type === "dir" ? "📁" : "📄";
      info(`  ${icon} ${item.label}  (created by ${item.source})`);
    }
    
    // Confirm unless --force
    if (!forceFlag) {
      const isCI = process.env.CI || process.env.GITHUB_ACTIONS;
      const isTest = process.env.NODE_ENV === "test" || process.env.VITEST;
      
      if (isCI || isTest) {
        info("\nNon-interactive environment: removing RepoLens files without a prompt. Pass --force to hide this notice.");
      } else {
        const confirmed = await promptYesNo(`\nRemove ${found.length} item${found.length === 1 ? "" : "s"}? This cannot be undone.`, false);
        
        if (!confirmed) {
          info("Uninstall cancelled.");
          await closeTelemetry();
          return;
        }
      }
    }
    
    // Remove files
    let removed = 0;
    for (const item of found) {
      try {
        if (item.type === "dir") {
          await fs.rm(item.path, { recursive: true, force: true });
        } else {
          await fs.unlink(item.path);
        }
        info(`  ✓ Removed ${item.label}`);
        removed++;
      } catch (err) {
        error(`  ✗ Failed to remove ${item.label}: ${err.message}`);
      }
    }
    
    info(`\n✓ Removed ${removed}/${found.length} RepoLens file${found.length === 1 ? "" : "s"}.`);
    
    if (removed > 0) {
      info("\nTo reinstall, run: repolens init");
      info("To uninstall the npm package: npm uninstall @chappibunny/repolens");
    }
    
    trackUsage("uninstall", "success", { removed, total: found.length });
    await closeTelemetry();
    return;
  }

  if (command === "feedback") {
    await printBanner();
    if (isNonInteractiveEnvironment()) {
      error("feedback needs an interactive terminal.");
      await closeTelemetry();
      process.exit(EXIT_VALIDATION);
    }
    info("Send feedback to the RepoLens team");
    info("Your feedback is anonymous and helps us improve RepoLens.\n");

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

    try {
      const name = await ask("Your name: ");
      const email = await ask("Your email: ");
      const message = await ask("Feedback: ");
      rl.close();

      if (!message.trim()) {
        error("Feedback message cannot be empty.");
        await closeTelemetry();
        process.exit(EXIT_ERROR);
      }

      info("\nSending feedback...");
      const sent = await sendFeedback(
        name.trim() || "Anonymous",
        email.trim() || "no-email@repolens.dev",
        message.trim()
      );

      if (sent) {
        info("✓ Thank you! Your feedback has been sent.");
      } else {
        error("Failed to send feedback. Please try again later.");
        await closeTelemetry();
        process.exit(EXIT_ERROR);
      }
    } catch (err) {
      rl.close();
      captureError(err, { command: "feedback" });
      error("Failed to send feedback:");
      error(err.message);
      await closeTelemetry();
      process.exit(EXIT_ERROR);
    }

    await closeTelemetry();
    return;
  }

  error(`Unknown command: ${command}`);
  error("Available commands: init, doctor, migrate, publish, demo, watch, uninstall, feedback, mcp, badge, comment, ask, cross-repo, boundaries, app, version, help");
  process.exit(EXIT_ERROR);
}

export function runCli() {
  return main().catch(async (err) => {
    // Capture unexpected errors
    captureError(err, {
      type: "uncaught",
      command: process.argv[2] || "unknown"
    });

    console.error("\n❌ RepoLens encountered an unexpected error:\n");

    if (err.code === "ENOENT") {
      error(formatError("FILE_NOT_FOUND", err.path));
    } else if (err.code === "EACCES") {
      error(formatError("FILE_PERMISSION_DENIED", err.path));
    } else if (err.message) {
      error(err.message);
    } else {
      error(err);
    }

    if (process.env.VERBOSE || process.argv.includes("--verbose")) {
      console.error("\nStack trace:");
      console.error(err.stack);
    } else {
      console.error("\nRun with --verbose for full error details.");
    }

    await closeTelemetry();
    process.exit(EXIT_ERROR);
  });
}

// Run only when this file is the process entry (node src/cli.js).
// bin/repolens.js imports runCli() explicitly so a package import does not start the CLI.
const entryArg = process.argv[1];
if (entryArg && pathToFileURL(path.resolve(entryArg)).href === import.meta.url) {
  runCli();
}