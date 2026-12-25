import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { publishToConfluence, hasConfluenceSecrets, validateConfluenceConfig } from "../src/publishers/confluence.js";
import { publishToNotion } from "../src/publishers/publish.js";
import { ensurePage, replacePageContent, clearPage } from "../src/publishers/notion.js";

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

describe("confluence publisher HTTP", () => {
  let server;
  let port;
  let pages;
  const previous = {};
  const envKeys = [
    "CONFLUENCE_URL",
    "CONFLUENCE_EMAIL",
    "CONFLUENCE_API_TOKEN",
    "CONFLUENCE_SPACE_KEY",
    "CONFLUENCE_PARENT_PAGE_ID",
  ];
  let tempDir;
  let previousCwd;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        const url = new URL(req.url, `http://127.0.0.1:${port}`);
        if (req.method === "GET" && url.pathname === "/wiki/rest/api/content" && url.searchParams.get("title")) {
          const title = url.searchParams.get("title");
          const found = [...pages.values()].filter((page) => page.title === title);
          json(res, 200, { results: found });
          return;
        }
        if (req.method === "GET" && url.pathname.startsWith("/wiki/rest/api/content/")) {
          const id = url.pathname.split("/").pop();
          const page = pages.get(id);
          if (!page) {
            json(res, 404, { message: "missing" });
            return;
          }
          json(res, 200, page);
          return;
        }
        if (req.method === "POST" && url.pathname === "/wiki/rest/api/content") {
          const payload = JSON.parse(body || "{}");
          const id = String(pages.size + 1);
          const page = { id, title: payload.title, version: { number: 1 } };
          pages.set(id, page);
          json(res, 200, page);
          return;
        }
        if (req.method === "PUT" && url.pathname.startsWith("/wiki/rest/api/content/")) {
          const id = url.pathname.split("/").pop();
          const payload = JSON.parse(body || "{}");
          const page = { id, title: payload.title, version: { number: payload.version.number } };
          pages.set(id, page);
          json(res, 200, page);
          return;
        }
        json(res, 404, { message: "not found" });
      });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    pages = new Map();
    previousCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-confluence-"));
    process.chdir(tempDir);
    for (const key of envKeys) previous[key] = process.env[key];
    process.env.CONFLUENCE_URL = `http://127.0.0.1:${port}/wiki`;
    process.env.CONFLUENCE_EMAIL = "dev@example.com";
    process.env.CONFLUENCE_API_TOKEN = "token";
    process.env.CONFLUENCE_SPACE_KEY = "DOCS";
    process.env.CONFLUENCE_PARENT_PAGE_ID = "99";
  });

  afterEach(async () => {
    process.chdir(previousCwd);
    for (const key of envKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("creates pages and skips empty markdown", async () => {
    expect(hasConfluenceSecrets()).toBe(true);
    expect(validateConfluenceConfig().valid).toBe(true);
    const published = await publishToConfluence(
      { project: { docs_title_prefix: "RepoLens" } },
      { system_overview: "# Overview\n\nHello", module_catalog: "   " }
    );
    expect(published).toHaveLength(1);
    expect(published[0].key).toBe("system_overview");
  });

  it("updates a page that already exists", async () => {
    await publishToConfluence(
      { project: { docs_title_prefix: "RepoLens" } },
      { system_overview: "# Overview\n" }
    );
    const published = await publishToConfluence(
      { project: { docs_title_prefix: "RepoLens" } },
      { system_overview: "# Overview updated\n" }
    );
    expect(published[0].pageId).toBe("1");
  });

  it("rejects a missing space key and invalid URLs", async () => {
    delete process.env.CONFLUENCE_SPACE_KEY;
    await expect(publishToConfluence({}, { system_overview: "# Overview" })).rejects.toThrow("CONFLUENCE_SPACE_KEY");
    process.env.CONFLUENCE_SPACE_KEY = "DOCS";
    process.env.CONFLUENCE_URL = "not-a-url";
    await expect(publishToConfluence({}, { system_overview: "# Overview" })).rejects.toThrow("not a valid URL");
    process.env.CONFLUENCE_URL = "ftp://example.com/wiki";
    await expect(publishToConfluence({}, { system_overview: "# Overview" })).rejects.toThrow("http or https");
    process.env.CONFLUENCE_URL = "https://user:pass@example.com/wiki";
    await expect(publishToConfluence({}, { system_overview: "# Overview" })).rejects.toThrow("embedded credentials");
  });
});

describe("notion publisher HTTP", () => {
  const previous = {};
  let originalFetch;
  let tempDir;
  let previousCwd;
  const pages = new Map();
  let nextId = 1;

  beforeEach(async () => {
    previousCwd = process.cwd();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-notion-"));
    process.chdir(tempDir);
    previous.NOTION_TOKEN = process.env.NOTION_TOKEN;
    previous.NOTION_PARENT_PAGE_ID = process.env.NOTION_PARENT_PAGE_ID;
    process.env.NOTION_TOKEN = "secret_testtokenvalue000000000000000000";
    process.env.NOTION_PARENT_PAGE_ID = "parentpageidparentpageidparent12";
    originalFetch = globalThis.fetch;
    pages.clear();
    nextId = 1;
    globalThis.fetch = async (url, options = {}) => {
      const href = String(url);
      const method = options.method || "GET";
      if (href.includes("/blocks/") && href.includes("/children") && method === "GET") {
        return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
      }
      if (href.endsWith("/pages") && method === "POST") {
        const id = `page-${nextId++}`;
        pages.set(id, { id });
        return new Response(JSON.stringify({ id }), { status: 200 });
      }
      if (href.includes("/search") && method === "POST") {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (href.includes("/blocks/") && method === "PATCH") {
        return new Response(JSON.stringify({ archived: true }), { status: 200 });
      }
      if (href.includes("/pages/") && method === "PATCH") {
        return new Response(JSON.stringify({ archived: false }), { status: 200 });
      }
      if (href.includes("/blocks/") && method === "GET") {
        return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    };
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    process.chdir(previousCwd);
    if (previous.NOTION_TOKEN === undefined) delete process.env.NOTION_TOKEN;
    else process.env.NOTION_TOKEN = previous.NOTION_TOKEN;
    if (previous.NOTION_PARENT_PAGE_ID === undefined) delete process.env.NOTION_PARENT_PAGE_ID;
    else process.env.NOTION_PARENT_PAGE_ID = previous.NOTION_PARENT_PAGE_ID;
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("creates a page and replaces its content", async () => {
    const pageId = await ensurePage("parentpageidparentpageidparent12", "RepoLens Overview", "overview-main");
    expect(pageId).toMatch(/^page-/);
    const cached = await ensurePage("parentpageidparentpageidparent12", "RepoLens Overview", "overview-main");
    expect(cached).toBe(pageId);
    await replacePageContent(pageId, "# Title\n\nHello **world** and [docs](./local.md)\n\n- item\n");
    await clearPage(pageId);
  });

  it("publishes rendered pages and skips empty content", async () => {
    await expect(publishToNotion(
      { project: { name: "Demo", docs_title_prefix: "RepoLens" }, notion: { includeBranchInTitle: false } },
      { system_overview: "# Overview\n", module_catalog: "  " }
    )).resolves.toBeUndefined();
  });

  it("throws when the parent page id is missing", async () => {
    delete process.env.NOTION_PARENT_PAGE_ID;
    await expect(publishToNotion({}, { system_overview: "# Overview" })).rejects.toThrow("NOTION_PARENT_PAGE_ID");
  });
});
