import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const answers = [];

vi.mock("../src/utils/interactive.js", () => ({
  isNonInteractiveEnvironment: () => false,
}));

vi.mock("node:readline/promises", () => ({
  createInterface: () => ({
    question: async () => (answers.length ? answers.shift() : ""),
    close() {},
  }),
}));

const { runInit } = await import("../src/init.js");

describe("interactive init wizard", () => {
  let tempDir;
  const originalFetch = globalThis.fetch;
  const originalGithubToken = process.env.GITHUB_TOKEN;

  afterEach(async () => {
    answers.length = 0;
    globalThis.fetch = originalFetch;
    if (originalGithubToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = originalGithubToken;
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("writes markdown-only config from default wizard answers", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-default-"));
    delete process.env.GITHUB_TOKEN;
    answers.push(
      "",
      "",
      "n",
      "",
      "",
      "n",
      "n",
      "n",
      ""
    );
    await runInit(tempDir, { interactive: true });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("markdown");
    expect(config).not.toMatch(/^\s+- notion$/m);
  });

  it("cancels when the user declines the summary", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-cancel-"));
    answers.push("", "", "n", "", "", "n", "n", "n", "n");
    await runInit(tempDir, { interactive: true });
    await expect(fs.access(path.join(tempDir, ".repolens.yml"))).rejects.toThrow();
  });

  it("collects Notion, Confluence, Obsidian, Discord, Slack, and webhook answers", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-full-"));
    process.env.GITHUB_TOKEN = "ghp_testtokenvalue0000000000000000000000";
    globalThis.fetch = vi.fn(async (url) => {
      const parsed = new URL(String(url));
      if (parsed.hostname === "api.notion.com") {
        return new Response(JSON.stringify({ object: "page" }), { status: 200 });
      }
      if (parsed.pathname.includes("/rest/api/space/")) {
        return new Response(JSON.stringify({ name: "Docs" }), { status: 200 });
      }
      if (parsed.hostname === "models.inference.ai.azure.com") {
        return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
      }
      return new Response("no", { status: 500 });
    });

    answers.push(
      "Wizard Project",
      "1,2,3,4,5",
      "y",
      "n",
      "secret_notiontokenvalue000000000000000000",
      "abc123def456abc123def456abc12345",
      "y",
      "n",
      "https://company.atlassian.net/wiki/spaces/DOCS/pages/123456/Home",
      "y",
      "dev@example.com",
      "confluence-token",
      "y",
      "y",
      "/tmp/obsidian-vault",
      "",
      "y",
      "1",
      "main, staging",
      "y",
      "https://discord.com/api/webhooks/1/abc",
      "y",
      "https://hooks.slack.com/services/T000/B000/XXX",
      "y",
      "https://example.com/hook",
      "",
      "outbound-secret",
      "y"
    );

    await runInit(tempDir, { interactive: true });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("Wizard Project");
    expect(config).toContain("notion");
    expect(config).toContain("confluence");
    expect(config).toContain("obsidian");
    const env = await fs.readFile(path.join(tempDir, ".env"), "utf8");
    expect(env).toContain("NOTION_TOKEN=");
    expect(env).toContain("CONFLUENCE_SPACE_KEY=DOCS");
    const gitignore = await fs.readFile(path.join(tempDir, ".gitignore"), "utf8");
    expect(gitignore).toContain(".env");
  });

  it("falls back to markdown when publisher numbers are invalid", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-badpub-"));
    answers.push("Named", "99,0", "n", "", "", "n", "n", "n", "y");
    await runInit(tempDir, { interactive: true });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toMatch(/publishers:\n {2}- markdown/);
  });

  it("saves Notion credentials after a failed connection when asked", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-notion-fail-"));
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 }));
    answers.push(
      "",
      "2",
      "y",
      "n",
      "secret_notiontokenvalue000000000000000000",
      "abc123def456abc123def456abc12345",
      "y",
      "n",
      "",
      "",
      "n",
      "n",
      "n",
      "y"
    );
    await runInit(tempDir, { interactive: true });
    const env = await fs.readFile(path.join(tempDir, ".env"), "utf8");
    expect(env).toContain("NOTION_PARENT_PAGE_ID=abc123def456abc123def456abc12345");
  });

  it("skips publisher credentials and uses an OpenAI-compatible key", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-skip-"));
    delete process.env.GITHUB_TOKEN;
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 }));
    answers.push(
      "",
      "2,3,4",
      "n",
      "n",
      "y",
      "2",
      "n",
      "sk-testkeyvalue000000000000",
      "",
      "",
      "y",
      "",
      "y",
      "",
      "y",
      "",
      "",
      "",
      "y"
    );
    await runInit(tempDir, { interactive: true });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("notion");
    expect(config).toContain("github_wiki");
    const env = await fs.readFile(path.join(tempDir, ".env"), "utf8");
    expect(env).toContain("REPOLENS_AI_API_KEY=sk-testkeyvalue000000000000");
  });

  it("records failed Confluence credentials only when asked", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-conf-fail-"));
    globalThis.fetch = vi.fn(async () => new Response("no", { status: 404 }));
    answers.push(
      "",
      "3",
      "y",
      "n",
      "https://company.atlassian.net",
      "https://company.atlassian.net/wiki",
      "dev@example.com",
      "token",
      "DOCS",
      "",
      "y",
      "n",
      "",
      "",
      "n",
      "n",
      "n",
      "y"
    );
    await runInit(tempDir, { interactive: true });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("confluence");
  });

  it("collects Notion credentials from the short prompt", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-notion-prompt-"));
    answers.push("y", "abc123def456abc123def456abc12345", "secret_notiontokenvalue000000000000000000");
    await runInit(tempDir);
    const env = await fs.readFile(path.join(tempDir, ".env"), "utf8");
    expect(env).toContain("NOTION_TOKEN=");
  });

  it("skips the short Notion prompt when the user declines", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-notion-skip-"));
    answers.push("n");
    await runInit(tempDir);
    await expect(fs.access(path.join(tempDir, ".env"))).rejects.toThrow();
  });

  it("rejects a missing target and a file target", async () => {
    await expect(runInit(path.join(os.tmpdir(), `missing-${Date.now()}`), { interactive: false })).rejects.toThrow("Target directory not found");
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-file-"));
    const file = path.join(tempDir, "not-a-dir");
    await fs.writeFile(file, "x");
    await expect(runInit(file, { interactive: false })).rejects.toThrow("Target directory not found");
  });

  it("skips files that already exist and keeps an existing gitignore entry", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-existing-"));
    await fs.mkdir(path.join(tempDir, ".github", "workflows"), { recursive: true });
    await fs.writeFile(path.join(tempDir, ".repolens.yml"), "configVersion: 1\n");
    await fs.writeFile(path.join(tempDir, ".github", "workflows", "repolens.yml"), "name: existing\n");
    await fs.writeFile(path.join(tempDir, ".env.example"), "EXISTING=1\n");
    await fs.writeFile(path.join(tempDir, "README.repolens.md"), "existing\n");
    await fs.writeFile(path.join(tempDir, ".gitignore"), ".env\n");
    answers.push("y", "abc123def456abc123def456abc12345", "secret_notiontokenvalue000000000000000000");
    await runInit(tempDir);
    expect(await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8")).toBe("configVersion: 1\n");
    expect(await fs.readFile(path.join(tempDir, ".gitignore"), "utf8")).toBe(".env\n");
  });

  it("opens browser prompts and records a Discord webhook", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-wizard-browser-"));
    process.env.GITHUB_TOKEN = "ghp_testtokenvalue0000000000000000000000";
    globalThis.fetch = vi.fn(async () => new Response("no", { status: 401 }));
    answers.push(
      "",
      "2,5",
      "y",
      "y",
      "",
      "",
      "y",
      "1",
      "",
      "",
      "y",
      "https://discord.com/api/webhooks/1/abc",
      "n",
      "n",
      "y"
    );
    await runInit(tempDir, { interactive: true });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("obsidian");
  });

  it("enables GitHub Models in quick setup when GITHUB_TOKEN is set", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-init-token-"));
    process.env.GITHUB_TOKEN = "ghp_testtokenvalue0000000000000000000000";
    await runInit(tempDir, { interactive: false });
    const config = await fs.readFile(path.join(tempDir, ".repolens.yml"), "utf8");
    expect(config).toContain("provider: github");
  });
});
