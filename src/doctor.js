import fs from "node:fs/promises";
import path from "node:path";
import { loadYaml } from "./utils/yaml.js";
import { loadConfig } from "./core/config.js";
import { listMatchedFiles } from "./core/scan.js";
import { detectConfigTypos } from "./core/config-schema.js";
import { info } from "./utils/logger.js";
import { forceCheckForUpdates } from "./utils/update-check.js";
import { validateSlackWebhookUrl } from "./integrations/slack.js";
import { webhookDoctorLine } from "./integrations/webhooks.js";

const DETECTABLE_ROOTS = [
  "app",
  "src/app",
  "components",
  "src/components",
  "lib",
  "src/lib",
  "hooks",
  "src/hooks",
  "store",
  "src/store",
  "pages",
  "src/pages"
];

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function dirExists(dirPath) {
  try {
    const stat = await fs.stat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function detectRepoRoots(repoRoot) {
  const found = [];

  for (const relativePath of DETECTABLE_ROOTS) {
    const absolutePath = path.join(repoRoot, relativePath);
    if (await dirExists(absolutePath)) {
      found.push(relativePath);
    }
  }

  return found;
}

function ok(message) {
  info(`✅ ${message}`);
}

let activeFailures = null;

function fail(message) {
  info(`❌ ${message}`);
  if (activeFailures) activeFailures.push(message);
}

function warn(message) {
  info(`⚠️  ${message}`);
}

export async function runDoctor(targetDir = process.cwd()) {
  const repoRoot = path.resolve(targetDir);
  const failures = [];
  activeFailures = failures;

  const repolensConfigPath = path.join(repoRoot, ".repolens.yml");
  const workflowPath = path.join(repoRoot, ".github", "workflows", "repolens.yml");
  const envExamplePath = path.join(repoRoot, ".env.example");
  const readmePath = path.join(repoRoot, "README.repolens.md");

  let hasFailures = false;

  info(`Running doctor for ${repoRoot}`);
  info("");
  
  // Check for RepoLens version updates
  info("Version Check:");
  info("");
  await forceCheckForUpdates();
  info("");

  if (await fileExists(repolensConfigPath)) {
    ok("Found .repolens.yml");
  } else {
    fail("Missing .repolens.yml");
    hasFailures = true;
  }

  if (await fileExists(workflowPath)) {
    ok("Found .github/workflows/repolens.yml");
  } else {
    fail("Missing .github/workflows/repolens.yml");
    hasFailures = true;
  }

  if (await fileExists(envExamplePath)) {
    ok("Found .env.example");
  } else {
    warn("Missing .env.example");
  }

  if (await fileExists(readmePath)) {
    ok("Found README.repolens.md");
  } else {
    warn("Missing README.repolens.md");
  }

  info("");

  let cfg = null;

  if (await fileExists(repolensConfigPath)) {
    // First parse YAML to check for typos (before full validation)
    let rawConfig = null;
    try {
      const rawYaml = await fs.readFile(repolensConfigPath, "utf8");
      rawConfig = loadYaml(rawYaml);
      
      // Check for config key typos before validation
      if (rawConfig && typeof rawConfig === "object") {
        const typos = detectConfigTypos(rawConfig);
        for (const { key, suggestion } of typos) {
          warn(`Unknown config key "${key}" — did you mean "${suggestion}"?`);
        }
      }
    } catch (yamlError) {
      fail(`RepoLens config has invalid YAML syntax: ${yamlError.message}`);
      hasFailures = true;
    }
    
    // Now run full validation
    if (rawConfig) {
      try {
        cfg = await loadConfig(repolensConfigPath);
        ok("RepoLens config parsed successfully");
      } catch (error) {
        fail(`RepoLens config is invalid: ${error.message}`);
        hasFailures = true;
      }
    }
  }

  if (cfg) {
    if (Array.isArray(cfg.publishers) && cfg.publishers.length > 0) {
      ok(`Configured publishers: ${cfg.publishers.join(", ")}`);
    } else {
      fail("No publishers configured");
      hasFailures = true;
    }

    if (Array.isArray(cfg.scan?.include) && cfg.scan.include.length > 0) {
      ok(`scan.include has ${cfg.scan.include.length} pattern(s)`);
    } else {
      fail("scan.include is missing or empty");
      hasFailures = true;
    }

    if (Array.isArray(cfg.module_roots) && cfg.module_roots.length > 0) {
      ok(`module_roots has ${cfg.module_roots.length} item(s)`);
    } else {
      fail("module_roots is missing or empty");
      hasFailures = true;
    }

    if (Array.isArray(cfg.outputs?.pages) && cfg.outputs.pages.length > 0) {
      ok(`outputs.pages has ${cfg.outputs.pages.length} page definition(s)`);
    } else {
      fail("outputs.pages is missing or empty");
      hasFailures = true;
    }

    try {
      const matched = await listMatchedFiles(cfg);
      if (matched.length === 0) {
        const patterns = (cfg.scan?.include || []).join(", ") || "(none)";
        fail(`0 files matched scan.include (${patterns}). publish and demo would write empty documentation. Update scan.include, or run \`repolens init --quick\` so the globs match this repository's language.`);
        hasFailures = true;
      } else {
        ok(`scan.include matches ${matched.length} file(s)`);
      }
    } catch (error) {
      fail(`Could not scan repository: ${error.message}`);
      hasFailures = true;
    }
  }

  // Validate environment variables for configured publishers
  if (cfg && Array.isArray(cfg.publishers)) {
    info("Environment:");
    info("");

    const envChecks = [];

    if (cfg.publishers.includes("notion")) {
      envChecks.push(
        { key: "NOTION_TOKEN", required: true, publisher: "Notion" },
        { key: "NOTION_PARENT_PAGE_ID", required: true, publisher: "Notion" },
      );
    }

    if (cfg.publishers.includes("confluence")) {
      envChecks.push(
        { key: "CONFLUENCE_URL", required: true, publisher: "Confluence" },
        { key: "CONFLUENCE_EMAIL", required: true, publisher: "Confluence" },
        { key: "CONFLUENCE_API_TOKEN", required: true, publisher: "Confluence" },
        { key: "CONFLUENCE_SPACE_KEY", required: true, publisher: "Confluence" },
        { key: "CONFLUENCE_PARENT_PAGE_ID", required: true, publisher: "Confluence" },
      );
    }

    if (cfg.publishers.includes("github_wiki")) {
      envChecks.push(
        { key: "GITHUB_TOKEN", required: true, publisher: "GitHub Wiki" },
      );
    }

    if (cfg.publishers.includes("obsidian")) {
      if (typeof cfg.obsidian?.vault === "string" && cfg.obsidian.vault.trim() !== "") {
        ok(`Obsidian vault configured (${cfg.obsidian.vault}) — local publisher, no credentials`);
      } else {
        warn("obsidian.vault is not set — required to publish into an Obsidian vault");
      }
    }

    if (cfg.ai?.enabled || process.env.REPOLENS_AI_ENABLED === "true") {
      const aiProvider = process.env.REPOLENS_AI_PROVIDER || "openai_compatible";
      if (aiProvider === "github") {
        envChecks.push(
          { key: "GITHUB_TOKEN", required: true, publisher: "AI (GitHub Models)" },
        );
      } else {
        envChecks.push(
          { key: "REPOLENS_AI_API_KEY", required: true, publisher: "AI" },
        );
      }
    }

    if (envChecks.length === 0) {
      const localPublishers = [];
      if (cfg.publishers.includes("markdown")) localPublishers.push("Markdown");
      if (cfg.publishers.includes("obsidian")) localPublishers.push("Obsidian");
      ok(localPublishers.length > 0
        ? `No publisher-specific env vars required (${localPublishers.join(" and ")} only)`
        : "No publisher-specific env vars required");
    }

    for (const check of envChecks) {
      if (process.env[check.key]) {
        ok(`${check.key} is set (${check.publisher})`);
      } else {
        warn(`${check.key} is not set — required for ${check.publisher} publishing`);
      }
    }

    if (cfg.slack || process.env.SLACK_WEBHOOK_URL) {
      if (cfg.slack?.enabled === false) {
        ok("Slack notifications disabled (slack.enabled: false)");
      } else if (!process.env.SLACK_WEBHOOK_URL) {
        warn("SLACK_WEBHOOK_URL is not set — Slack notifications stay off");
      } else if (!validateSlackWebhookUrl(process.env.SLACK_WEBHOOK_URL).ok) {
        warn("SLACK_WEBHOOK_URL is not a valid https Slack incoming webhook. The value was not printed.");
      } else {
        ok("SLACK_WEBHOOK_URL is set (Slack incoming webhook)");
      }
    }

    const webhookLine = webhookDoctorLine(cfg);
    if (webhookLine) {
      if (webhookLine.level === "ok") ok(webhookLine.message);
      else warn(webhookLine.message);
    }

    info("");
  }

  info("");

  const detectedRoots = await detectRepoRoots(repoRoot);
  const configuredRoots = Array.isArray(cfg?.module_roots) && cfg.module_roots.length > 0;

  if (detectedRoots.length > 0) {
    ok(`Detected repo roots: ${detectedRoots.join(", ")}`);
  } else if (!configuredRoots) {
    warn("No known repo roots detected (app/src/components/lib/hooks/store/pages)");
  }

  info("");

  if (hasFailures) {
    fail("RepoLens doctor found blocking issues.");
    activeFailures = null;
    return { ok: false, failures };
  }

  ok("RepoLens doctor passed.");
  activeFailures = null;
  return { ok: true, failures };
}