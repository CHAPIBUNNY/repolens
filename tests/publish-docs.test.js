import { describe, it, expect, afterEach, beforeEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { publishDocs, missingPublisherCredentials } from "../src/publishers/index.js";
import { PluginManager } from "../src/plugins/manager.js";

describe("missingPublisherCredentials", () => {
  const keys = [
    "NOTION_TOKEN",
    "NOTION_PARENT_PAGE_ID",
    "CONFLUENCE_URL",
    "CONFLUENCE_EMAIL",
    "CONFLUENCE_API_TOKEN",
    "CONFLUENCE_SPACE_KEY",
    "GITHUB_TOKEN",
  ];
  const previous = {};

  beforeEach(() => {
    for (const key of keys) {
      previous[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  it("lists missing credentials for every remote publisher", () => {
    const missing = missingPublisherCredentials({
      publishers: ["notion", "confluence", "github_wiki", "obsidian", "markdown"],
      obsidian: {},
    });
    expect(missing.join("\n")).toContain("NOTION_TOKEN");
    expect(missing.join("\n")).toContain("CONFLUENCE_URL");
    expect(missing.join("\n")).toContain("GITHUB_TOKEN");
    expect(missing.join("\n")).toContain("obsidian.vault");
  });

  it("returns an empty list when markdown is the only publisher", () => {
    expect(missingPublisherCredentials({ publishers: ["markdown"] })).toEqual([]);
  });
});

describe("publishDocs", () => {
  let tempDir;
  let previousCwd;

  beforeEach(async () => {
    previousCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-publish-docs-"));
    process.chdir(tempDir);
  });

  afterEach(async () => {
    process.chdir(previousCwd);
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("writes markdown, collects metrics, and skips remote publishers without secrets", async () => {
    await publishDocs(
      { publishers: ["markdown", "notion", "confluence", "github_wiki"], project: { name: "demo" }, __repoRoot: tempDir },
      { system_overview: "# Overview\n", module_catalog: "# Catalog\n" },
      { filesCount: 2, modules: [{ name: "src" }] }
    );
    const overview = await fs.readFile(path.join(tempDir, ".repolens", "system_overview.md"), "utf8");
    expect(overview).toContain("Overview");
    const metrics = JSON.parse(await fs.readFile(path.join(tempDir, ".repolens", "metrics.json"), "utf8"));
    expect(metrics.healthScore).toBeGreaterThanOrEqual(0);
  });

  it("publishes through a plugin publisher and runs afterPublish", async () => {
    const published = [];
    const pluginManager = new PluginManager([{
      name: "custom",
      version: "1.0.0",
      renderers: {},
      publishers: {
        custom: {
          publish: async (_cfg, pages) => {
            published.push(Object.keys(pages));
          },
        },
      },
      hooks: {
        afterPublish: async () => {
          published.push("hook");
        },
      },
    }]);

    await publishDocs(
      { publishers: ["markdown", "custom"], project: { name: "demo" }, __repoRoot: tempDir },
      { system_overview: "# Overview\n" },
      { filesCount: 1, modules: [] },
      pluginManager
    );
    expect(published[0]).toContain("system_overview");
    expect(published).toContain("hook");
  });

  it("skips Obsidian when the current branch is not allowed", async () => {
    await publishDocs(
      {
        publishers: ["markdown", "obsidian"],
        obsidian: { vault: path.join(tempDir, "vault"), branches: ["never-this-branch"] },
        __repoRoot: tempDir,
      },
      { system_overview: "# Overview\n" },
      { filesCount: 1, modules: [] }
    );
    await expect(fs.access(path.join(tempDir, "vault"))).rejects.toThrow();
  });
});
