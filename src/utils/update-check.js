import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { info, warn } from "./logger.js";

// The unscoped `repolens` package is a different project. Always query this one.
export const LATEST_VERSION_URL = "https://registry.npmjs.org/@chappibunny%2Frepolens/latest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CHECK_INTERVAL = 1000 * 60 * 60 * 24; // 24 hours

function cacheFile(override) {
  if (override) return override;
  try {
    const home = os.homedir();
    if (!home) return null;
    return path.join(home, ".repolens-update-check.json");
  } catch {
    return null;
  }
}

async function getCurrentVersion() {
  try {
    const pkgPath = path.join(__dirname, "../../package.json");
    const pkg = JSON.parse(await fs.readFile(pkgPath, "utf8"));
    return pkg.version;
  } catch {
    return null;
  }
}

async function getLatestVersion(fetchImpl = fetch) {
  try {
    const response = await fetchImpl(LATEST_VERSION_URL, {
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    
    if (!response.ok) return null;
    
    const data = await response.json();
    return typeof data?.version === "string" && data.version ? data.version : null;
  } catch {
    return null;
  }
}

async function readCache(override) {
  const file = cacheFile(override);
  if (!file) return null;
  try {
    const cache = JSON.parse(await fs.readFile(file, "utf8"));
    return cache && typeof cache === "object" ? cache : null;
  } catch {
    return null;
  }
}

async function writeCache(data, override) {
  const file = cacheFile(override);
  if (!file) return;
  try {
    await fs.writeFile(file, JSON.stringify(data), "utf8");
  } catch {
    // Fail silently - not critical
  }
}

function compareVersions(current, latest) {
  if (typeof current !== "string" || typeof latest !== "string" || !current || !latest) {
    return "unknown";
  }

  const currentParts = current.split(".").map(Number);
  const latestParts = latest.split(".").map(Number);
  
  for (let i = 0; i < 3; i++) {
    if (latestParts[i] > currentParts[i]) return "outdated";
    if (latestParts[i] < currentParts[i]) return "ahead";
  }
  
  return "current";
}

function showUpdateMessage(current, latest) {
  // Never recommend @latest unless the running version is strictly older.
  // A cached flag from a previous install is not evidence on its own.
  if (compareVersions(current, latest) !== "outdated") return false;

  info("");
  warn("┌────────────────────────────────────────────────────────────┐");
  warn("│                   📦 Update Available                      │");
  warn("├────────────────────────────────────────────────────────────┤");
  warn(`│  Current: ${current.padEnd(10)} → Latest: ${latest.padEnd(10)}              │`);
  warn("│                                                            │");
  warn("│  Run one of these commands to update:                     │");
  warn("│                                                            │");
  warn("│  • npm install -g @chappibunny/repolens@latest (global)  │");
  warn("│  • npm install @chappibunny/repolens@latest (local)      │");
  warn("│  • npx @chappibunny/repolens@latest <command>  (latest)  │");
  warn("│                                                            │");
  warn("│  Release notes: https://github.com/CHAPIBUNNY/repolens    │");
  warn("└────────────────────────────────────────────────────────────┘");
  info("");
  return true;
}

export async function checkForUpdates(options = {}) {
  // Skip in CI environments
  if (!options.skipCiCheck && (process.env.CI || process.env.GITHUB_ACTIONS)) {
    return { notified: false, reason: "ci" };
  }

  const currentVersion = options.currentVersion || await getCurrentVersion();
  if (!currentVersion) return { notified: false, reason: "no-current" };

  // Check cache to avoid frequent API calls.
  // The file is shared by every version on the machine. `isOutdated` was
  // decided for whichever version last called npm, so compare again.
  const cache = await readCache(options.cachePath);
  const now = options.now ?? Date.now();
  
  if (cache && Number.isFinite(cache.lastCheck) && (now - cache.lastCheck < CHECK_INTERVAL)) {
    const notified = showUpdateMessage(currentVersion, cache.latestVersion);
    return {
      notified,
      reason: "cache",
      currentVersion,
      latestVersion: typeof cache.latestVersion === "string" ? cache.latestVersion : null,
    };
  }

  // Perform check
  const latestVersion = await getLatestVersion(options.fetchImpl);
  if (!latestVersion) {
    // Failed to fetch, update cache timestamp only
    await writeCache({ lastCheck: now, isOutdated: false, latestVersion: null }, options.cachePath);
    return { notified: false, reason: "fetch-failed", currentVersion };
  }

  const notified = showUpdateMessage(currentVersion, latestVersion);
  await writeCache({
    lastCheck: now,
    isOutdated: notified,
    latestVersion,
  }, options.cachePath);
  return { notified, reason: "network", currentVersion, latestVersion };
}

export async function forceCheckForUpdates() {
  const currentVersion = await getCurrentVersion();
  if (!currentVersion) {
    info("Could not determine current version");
    return;
  }

  info(`Current version: ${currentVersion}`);
  info("Checking for updates...");

  const latestVersion = await getLatestVersion();
  if (!latestVersion) {
    warn("Could not fetch latest version from npm registry");
    return;
  }

  const comparison = compareVersions(currentVersion, latestVersion);
  
  if (comparison === "outdated") {
    info(`Latest version: ${latestVersion}`);
    showUpdateMessage(currentVersion, latestVersion);
  } else if (comparison === "ahead") {
    info("You're running a pre-release or development version");
  } else if (comparison === "current") {
    info("✓ You're running the latest version!");
  } else {
    warn("Could not compare the current version with the npm registry");
  }
}
