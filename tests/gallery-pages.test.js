import { describe, it, expect } from "vitest";
import { DOCS_BADGE_MARKDOWN, applyBrandingFooter } from "../src/docs/branding.js";
import {
  renderExplained,
  renderIndex,
  renderMarkdown,
  renderRepo,
  renderScore,
  scoreReason,
  selfTest,
  stripDocsBadge,
} from "../gallery/render.mjs";
import { markdownToConfluenceStorage } from "../src/publishers/confluence.js";
import { markdownToNotionBlocks } from "../src/publishers/notion.js";
import { rewriteMarkdownToWikilinks } from "../src/publishers/obsidian.js";

const opts = {
  origin: "https://example.com",
  basePath: "/repolens",
  generatedOn: "2026-12-30",
  version: "1.22.1",
};

function samplePage(overrides = {}) {
  return {
    slug: "express",
    name: "Express",
    owner: "expressjs",
    repo: "express",
    language: "JavaScript",
    license: "MIT",
    licenseFiles: ["LICENSE"],
    commit: "abc1234",
    shortSha: "abc1234",
    blurb: "Web framework.",
    stats: {
      files: 7,
      modules: 2,
      api: 0,
      languages: ["JavaScript"],
      frameworks: ["Express"],
      moduleList: [{ key: "lib", fileCount: 7 }],
      health: {
        score: 78,
        files: 7,
        summary: "7 files analyzed",
        grades: { A: 7, B: 0, C: 0, D: 0, F: 0 },
        hotspots: [],
      },
    },
    documents: [{
      key: "executive_summary",
      title: "Executive Summary",
      audience: "non-technical",
      description: "Overview",
      filename: "00-executive-summary.md",
      content: applyBrandingFooter("# Executive Summary\n\nExpress is a web framework.\n", {}),
    }, {
      key: "code_health",
      title: "Code Health Report",
      audience: "mixed",
      description: "Scores",
      filename: "16-code-health.md",
      content: applyBrandingFooter("# Code Health Report\n\nAverage health: 78/100\n", {}),
    }],
    ...overrides,
  };
}

describe("gallery markdown badge", () => {
  it("renders a linked shields badge and hides the HTML marker", () => {
    const html = renderMarkdown(`${DOCS_BADGE_MARKDOWN}\n`);
    expect(html).toContain('<img src="https://img.shields.io/badge/Docs%20by-RepoLens-0B5FFF" alt="Docs by RepoLens">');
    expect(html).toContain('<a href="https://github.com/CHAPIBUNNY/repolens">');
    expect(html).toContain('<a href="https://chapibunny.github.io/repolens/">Examples</a>');
    expect(html).not.toContain("![Docs by RepoLens]");
  });

  it("strips nested and truncated HTML comments before rendering", () => {
    const html = renderMarkdown("Hello <!-- outer <!-- inner --> still --> world\n\nKeep <!-- leftover\n");
    expect(html).toContain("Hello");
    expect(html).toContain("world");
    expect(html).not.toContain("<!--");
    expect(html).not.toContain("inner");
    expect(html).not.toContain("leftover");
  });

  it("renders a standalone image and drops an unsafe image URL", () => {
    const html = renderMarkdown("![Logo](https://example.com/logo.png)\n\n![Bad](javascript:alert(1))\n\n[![Docs](https://example.com/badge.svg)](javascript:alert(1))\n");
    expect(html).toContain('<img src="https://example.com/logo.png" alt="Logo">');
    expect(html).toContain("Bad");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('<img src="https://example.com/badge.svg" alt="Docs">');
  });

  it("leaves Markdown unchanged when the branding marker is absent", () => {
    expect(stripDocsBadge("# Hello\n")).toBe("# Hello\n");
  });

  it("drops the per-document branding footer so a page can show one badge", () => {
    const branded = applyBrandingFooter("# Hello\n\nBody\n", {});
    expect(stripDocsBadge(branded)).toBe("# Hello\n\nBody\n");
    const html = renderRepo(samplePage(), opts);
    expect(html.match(/alt="Docs by RepoLens"/g)).toHaveLength(1);
    expect(html).toContain('class="docs-badge"');
    expect(html).not.toContain("repolens:docs-badge");
    expect(html).not.toContain("&lt;!--");
    expect(html).toContain("Express is a web framework.");
  });

  it("keeps the Markdown badge intact for GitHub and the other publishers", () => {
    const markdown = applyBrandingFooter("# Hello\n", {});
    expect(markdown).toContain(DOCS_BADGE_MARKDOWN);
    expect(markdown).toContain("https://img.shields.io/badge/Docs%20by-RepoLens-0B5FFF");

    const notion = markdownToNotionBlocks(markdown);
    const notionText = JSON.stringify(notion);
    expect(notionText).toContain("Docs by RepoLens");
    expect(notionText).toContain("Examples");

    const confluence = markdownToConfluenceStorage(markdown);
    expect(confluence).toContain("Docs by RepoLens");
    expect(confluence).toContain("https://github.com/CHAPIBUNNY/repolens");

    const rewritten = rewriteMarkdownToWikilinks(markdown, new Map());
    expect(rewritten).toContain("https://img.shields.io/badge/Docs%20by-RepoLens-0B5FFF");
    expect(rewritten).toContain("https://github.com/CHAPIBUNNY/repolens");
  });
});

describe("gallery scores", () => {
  const unscored = samplePage({
    slug: "fmt",
    name: "fmt",
    owner: "fmtlib",
    repo: "fmt",
    language: "C++",
    stats: {
      files: 20,
      modules: 2,
      api: 0,
      languages: ["C", "C++"],
      frameworks: [],
      moduleList: [{ key: "src", fileCount: 4 }],
      health: {
        score: null,
        files: 0,
        summary: "Not scored: C/C++ (20 product files) is not supported for code health yet (JavaScript/TypeScript, Python, Go, Java, and C# only).",
        grades: null,
        hotspots: [],
      },
    },
  });

  it("shows a real score or Not scored on the index, never a dash", () => {
    const html = renderIndex({
      ...opts,
      pages: [samplePage(), unscored],
      skipped: [],
      curatedCount: 2,
    });
    expect(html).toContain(">78</a>");
    expect(html).toContain(">Not scored</a>");
    expect(html).toContain("/repolens/fmt/score/");
    expect(html).toContain(">Not scored</a>");
    expect(html).toContain("The Score column says Not scored");
    expect(() => selfTest()).not.toThrow();
  });

  it("explains why a repository has no score", () => {
    expect(scoreReason(unscored)).toMatch(/not supported for code health yet/);
    expect(scoreReason({ language: "Ruby", stats: { health: { score: null, summary: "No source files analyzed." } } }))
      .toMatch(/Ruby is not scored/);
    expect(scoreReason(samplePage())).toBe("");
    const explained = renderExplained(unscored, opts);
    const score = renderScore(unscored, opts);
    expect(explained).toContain("not supported for code health yet");
    expect(score).toContain("Not scored");
    expect(score).toContain("not supported for code health yet");
    expect(score).not.toContain("/100");
    expect(score).not.toContain("n/a");
  });
});
