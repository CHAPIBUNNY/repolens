import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { warn } from "../src/utils/logger.js";
import { checkForUpdates } from "../src/utils/update-check.js";

vi.mock("../src/utils/logger.js", () => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

const REPORTED_CACHE_TIME = 1796025003860;

function warningText() {
  return warn.mock.calls.map((args) => args.join(" ")).join("\n");
}

function registry(version, { ok = true } = {}) {
  return vi.fn(async () => ({
    ok,
    json: async () => ({ version }),
  }));
}

describe("update check", () => {
  let dir;
  let cachePath;
  const now = REPORTED_CACHE_TIME + 60_000;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-update-"));
    cachePath = path.join(dir, ".repolens-update-check.json");
    warn.mockClear();
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  async function writeCache(cache) {
    await fs.writeFile(cachePath, JSON.stringify(cache), "utf8");
  }

  function check(extra = {}) {
    return checkForUpdates({
      skipCiCheck: true,
      cachePath,
      now,
      fetchImpl: () => {
        throw new Error("registry should not be contacted");
      },
      ...extra,
    });
  }

  it("does not recommend a downgrade when the running version is newer than the cached latest", async () => {
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: true,
      latestVersion: "1.17.5",
    });

    const result = await check({ currentVersion: "1.18.0" });

    expect(result).toMatchObject({ notified: false, reason: "cache", latestVersion: "1.17.5" });
    expect(warningText()).not.toContain("Update Available");
    expect(warningText()).not.toContain("@latest");
    expect(JSON.parse(await fs.readFile(cachePath, "utf8"))).toEqual({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: true,
      latestVersion: "1.17.5",
    });
  });

  it("does not notify when the running version equals the cached latest", async () => {
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: true,
      latestVersion: "1.18.0",
    });

    const result = await check({ currentVersion: "1.18.0" });

    expect(result.notified).toBe(false);
    expect(warningText()).not.toContain("Update Available");
    expect(warningText()).not.toContain("@latest");
  });

  it("notifies when the running version is older than the cached latest", async () => {
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: false,
      latestVersion: "1.19.0",
    });

    const result = await check({ currentVersion: "1.18.0" });
    const text = warningText();

    expect(result).toMatchObject({ notified: true, reason: "cache", latestVersion: "1.19.0" });
    expect(text).toContain("Update Available");
    expect(text).toContain("Current: 1.18.0");
    expect(text).toContain("Latest: 1.19.0");
    expect(text).toContain("npm install -g @chappibunny/repolens@latest");
    expect(text).toContain("npm install @chappibunny/repolens@latest");
    expect(text).toContain("npx @chappibunny/repolens@latest");
  });

  it("notifies from a mocked npm latest that is newer than the running version", async () => {
    const fetchImpl = registry("1.19.0");
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME - (1000 * 60 * 60 * 25),
      isOutdated: false,
      latestVersion: "1.17.5",
    });

    const result = await check({ currentVersion: "1.18.0", fetchImpl });
    const text = warningText();

    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      notified: true,
      reason: "network",
      currentVersion: "1.18.0",
      latestVersion: "1.19.0",
    });
    expect(text).toContain("Update Available");
    expect(text).toContain("Latest: 1.19.0");
    expect(text).toContain("@chappibunny/repolens@latest");
    expect(JSON.parse(await fs.readFile(cachePath, "utf8"))).toEqual({
      lastCheck: now,
      isOutdated: true,
      latestVersion: "1.19.0",
    });
  });

  it("does not notify when the mocked npm latest is older than or equal to the running version", async () => {
    const older = registry("1.17.5");
    const olderResult = await check({ currentVersion: "1.18.0", fetchImpl: older });
    expect(older).toHaveBeenCalledOnce();
    expect(olderResult).toMatchObject({ notified: false, reason: "network", latestVersion: "1.17.5" });
    expect(warningText()).not.toContain("Update Available");
    expect(JSON.parse(await fs.readFile(cachePath, "utf8")).isOutdated).toBe(false);

    warn.mockClear();
    const same = registry("1.18.0");
    const sameResult = await check({
      currentVersion: "1.18.0",
      fetchImpl: same,
      now: now + (1000 * 60 * 60 * 25),
    });
    expect(same).toHaveBeenCalledOnce();
    expect(sameResult.notified).toBe(false);
    expect(warningText()).not.toContain("@latest");
  });

  it("uses the installed package version when the caller does not override it", async () => {
    const pkg = JSON.parse(await fs.readFile(new URL("../package.json", import.meta.url), "utf8"));
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: true,
      latestVersion: "0.0.1",
    });

    const quiet = await check();
    expect(quiet).toMatchObject({
      notified: false,
      reason: "cache",
      currentVersion: pkg.version,
      latestVersion: "0.0.1",
    });
    expect(warningText()).not.toContain("Update Available");

    warn.mockClear();
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: true,
      latestVersion: "999.0.0",
    });
    const outdated = await check();
    expect(outdated).toMatchObject({
      notified: true,
      currentVersion: pkg.version,
      latestVersion: "999.0.0",
    });
    expect(warningText()).toContain(`Current: ${pkg.version}`);
    expect(warningText()).toContain("Latest: 999.0.0");
  });

  it("ignores a fresh outdated flag that has no usable latest version", async () => {
    await writeCache({
      lastCheck: REPORTED_CACHE_TIME,
      isOutdated: true,
      latestVersion: null,
    });

    const result = await check({ currentVersion: "1.18.0" });

    expect(result.notified).toBe(false);
    expect(warningText()).not.toContain("Update Available");
  });
});
