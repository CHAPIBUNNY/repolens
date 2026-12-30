# 🏗️ Architecture & Design

## Supported languages

16 languages are auto-detected.

| Coverage | Languages |
|---|---|
| Import graph | JavaScript, TypeScript, Python, Go, Rust, Java, C# |
| Code health | JavaScript, TypeScript, Python, Go, Java, C# |
| Module and file map (no import graph yet) | Ruby, PHP, C, C++, Swift, Kotlin, Scala |
| Detected when those files are in the scan | Shell, SQL |

For Ruby, PHP, C, C++, Swift, Kotlin, and Scala, the dependency graph and code health pages say the language is not supported yet. Rust gets an import graph. A health score is printed only for JavaScript, TypeScript, Python, Go, Java, and C#. Framework and test-tool detection reads workspace packages and uv workspace members, as well as the root manifest: Django, FastAPI, Flask, Gin, Echo, Fiber, Actix, Rocket, React, Next.js, Vue, Angular, Express, NestJS, and Svelte.

## Documents

RepoLens writes 17 document types for three audiences. Route Map and GraphQL Schema are skipped when the repository has no routes or GraphQL schema.

| Audience | Documents |
|---|---|
| Stakeholders | Executive Summary |
| Mixed | System Overview, Business Domains, Route Map, Data Flows, Change Impact, System Map, Architecture Drift, Code Health |
| Engineers | Architecture Overview, Module Catalog, API Surface, Developer Onboarding, GraphQL Schema, TypeScript Type Graph, Dependency Graph, Security Hotspots |

Two modes: Deterministic (free, fast, always works) or AI-Enhanced (optional: GitHub Models, OpenAI, Anthropic, Google, Azure, Ollama). See [AI.md](AI.md).

Published system maps are Unicode diagrams drawn from import edges. RepoLens does not emit Mermaid.

A generated System Overview includes a technical profile from the repository manifests, for example tech stack, languages, build tools, testing, architecture size, API coverage, and UI pages.

When a pull request runs `repolens comment` or the GitHub Action `command: comment`, the sticky comment lists modules changed, new endpoints, and modified routes. Copy-paste workflows are in [INSTALLATION.md](INSTALLATION.md).

## How RepoLens Works

```
1. SCAN           2. ANALYZE         3. RENDER           4. PUBLISH
──────────────────────────────────────────────────────────────────
Read files   →   Detect tech     →  Generate docs   →   Notion pages
from patterns    stack patterns      with insights       + Confluence pages
                                                         + GitHub Wiki
                                                         + Obsidian vault
                                                         + Markdown files
```

**Scan Phase:**
- `init --quick` detects languages (Python, Go, Rust, Java, JavaScript, and others) and writes `scan.include` plus `module_roots` that fit the repository. `demo` without a config uses the same detection
- Uses `fast-glob` to match your `scan.include` patterns
- `demo` and `publish` exit 2 when nothing matches, before any empty docs are written. `doctor` fails the same way. `watch` exits 2 when `module_roots` are missing or `scan.include` matches no files
- Filters out `scan.ignore` patterns
- Reads package.json for framework/tool detection
- Analyzes file paths for Next.js routes, API endpoints

**Analyze Phase:**
- Extracts frameworks (Next.js, React, Vue, Express, etc.)
- Detects build tools (Vite, Webpack, Turbo, esbuild)
- Identifies test frameworks (Vitest, Jest, Playwright)
- Scores code health for JavaScript/TypeScript, Python, Go, Java, and C# (regex complexity, not an AST)
- Builds an import graph for JavaScript/TypeScript, Python, Go, Java, and C#. Java and C# edges come from type names (`java-csharp.js`): Java imports, on-demand and static imports, same-package types, and Maven/Gradle modules; C# `using` directives resolved in the enclosing namespace, global usings, and `.csproj` project references. Their cycles are listed between packages / namespaces, not classes, one strongly connected group per entry. JS/TS path aliases (tsconfig `paths`, Vite `resolve.alias`) resolve to local files (`path-aliases.js`). Comments, strings, and Node.js built-ins are skipped. Python `TYPE_CHECKING` blocks, function-local imports, and imports under `if __name__ == "__main__":` are not runtime edges; `from pkg import submodule` resolves to the submodule when it exists. TypeScript type-only imports are not runtime edges: `import type` / `export type` / all-`type` specifier lists, and imports the compiler removes because every name is an interface or type alias or is used only in type positions (`ts-elision.js`; off under `verbatimModuleSyntax`, `preserveValueImports`, `importsNotUsedAsValues: "preserve"`, `erasableSyntaxOnly`, and in decorated files under `emitDecoratorMetadata`; usage inference is also off when part of the tsconfig `extends` chain is not in the checkout). Cycles that close only through them are listed as type-only cycles and not counted. Go `*_test.go` files are not graph nodes. Go hub rows are packages, not files
- A side-effect import of a comment-only or JSDoc-only file (`@typedef`, `@callback`, or a file that only imports another such file) is a type-only edge (`jsdoc`). It is not a runtime architecture hub and is not flagged to consider splitting. `src/api` in a library with no HTTP routes is "Public library API" in the module catalog, onboarding, the system map, and `repolens ask`. Express, FastAPI, and Next.js API modules stay route handlers
- Infers module relationships and dependencies. Pattern names cite the path token or import that matched. Test files are not evidence, and neither are the generic folder names `src` and `lib`. A package with `main`, `module`, or `exports` is a library, so it gets no CLI pattern. "Next.js App Router" is reported only when Next.js is detected, so a Go package named `app` is not that pattern. "API route pattern" for a directory named `api` requires a web framework or a detected HTTP route. `routes`, `router`, and `endpoint` directories still count. A `controller` or `handler` directory counts for JavaScript, TypeScript, or a detected web framework, including Django, FastAPI, and Flask. Go with none of those does not get that pattern
- A Go package directory is labeled "Go library package", including nested packages such as `zapcore` and packages in a module that also ships `cmd/` (grpc-go `balancer/rls`). A keyword label such as "Shared utilities" still wins. A `package main` file under `internal/` that is not `internal/cmd` (a README generator, for example) does not make the repository a CLI. `cmd/` and `internal/cmd` still do. A directory named `router` is an API route pattern only for a web stack, same as `controllers`. A product module imported only by test files is not called shared infrastructure. The importing file is what counts, so `src/a/helper.test.js` is a test even though its module is `src/a`. A configured domain hint wins over that Go library label
- Express-style `router.get` paths that contain `${...}` are not endpoints. `*.test-d.ts` and `*.spec-d.ts` are test files. Fixture tokens in `mocks.ts`, `mock.ts`, and `*.mock.ts` are not high-severity hardcoded secrets
- `repolens ask` on a language with no import graph (Rust, for example) says that language is not supported. It does not say the repository has no cycles, hubs, or orphan files. `where is` also searches scanned module names, so `src` is cited when that module was scanned. The JSON shape is unchanged
- The system map matches files to modules without treating a dotted directory name (`.Contracts`) as a file extension. Import totals are counts of imports, and the module count is separate
- MCP tools on a repository with no `.repolens.yml` use the same language detection as `repolens demo` and `repolens ask`
- `repolens cross-repo` and MCP `analyze_cross_repo` scan two or more local repositories and report only relationships found in manifests and graphs. See [CROSS_REPO.md](CROSS_REPO.md)
- `repolens boundaries` and MCP `validate_boundaries` check declared import layers and sensitive paths against the same dependency graph. See [BOUNDARIES.md](BOUNDARIES.md)

**Render Phase:**
- Groups files into modules based on `module_roots`. A file directly under a root belongs to the root, so a flat `src/` is one module
- Draws Unicode diagrams from import edges (`src/renderers/renderMap.js`). Mermaid is not generated
- Creates technical profiles with actual stack insights
- Renders Markdown documentation (17 documents by default; Route Map and GraphQL Schema are skipped when nothing was found)

**Publish Phase:**
- Numbered files: `00-executive-summary.md` through `16-code-health.md` in `documentation.output_dir` (default `.repolens/`)
- Markdown publisher: snake_case files such as `executive_summary.md` in `.repolens/`
- Notion: Creates/updates pages via API with retry logic
- Confluence: Creates/updates pages via REST API v1 (storage format)
- GitHub Wiki: Clones the wiki repo and pushes audience-grouped pages
- Obsidian: Writes notes into a local vault folder (wikilinks, frontmatter, no network)

## Module Dependency Detection

RepoLens infers relationships by analyzing import patterns:

```typescript
// In src/publishers/notion.js
import { renderSystemOverview } from "../renderers/render.js";
// → Publishers depend on Renderers

// In src/renderers/render.js  
import { scanRepo } from "../core/scan.js";
// → Renderers depend on Core

// Result: Dependency graph shows Publishers → Renderers → Core
```

## System Map

```text
bin/repolens.js
  └── src/cli.js
        ├── src/core/            9 files (config, schema, diff, scan, languages,
        │                         go-modules, jvm-modules, scan-defaults, docs-site)
        ├── src/analyzers/       20 files
        ├── src/renderers/       4 files
        ├── src/publishers/      7 files (notion, confluence, github-wiki,
        │                         markdown, obsidian, index, publish)
        ├── src/ask/             facts, answer, run, comment-explain
        ├── src/utils/           25 files (includes route-params.js)
        ├── src/mcp/             server.js, tools.js, workspace.js
        ├── src/delivery/        comment.js, architecture-comment.js, comment-constants.js
        ├── src/github-app/      manifest, signature, auth, checkout, handler, server, run
        ├── src/integrations/    discord.js, slack.js, webhooks.js
        └── src/plugins/         loader.js, manager.js
```

## Project Structure

```
repolens/
├── action.yml               # Composite action. publish/demo/doctor use npm; comment and badge use this repo
├── app.yml                  # GitHub App manifest (YAML). Same fields as github-app-manifest.json
├── github-app-manifest.json # GitHub App manifest (JSON) for the registration form
├── llms.txt                 # Short description for assistants (also generated on the gallery)
├── llms-full.txt            # Longer install, CLI, MCP, action, and badge description
├── server.json              # MCP Registry metadata
├── smithery.yaml            # Smithery stdio launch
├── bin/
│   ├── repolens.js          # CLI executable wrapper
│   └── repolens-mcp.js      # stdio MCP alias
├── src/
│   ├── cli.js               # Command orchestration + banner
│   ├── ask/                 # Grounded Q&A (repolens ask, MCP ask, comment lines)
│   ├── cross-repo/          # Cross-repository analysis (CLI and MCP)
│   ├── boundaries/          # Declared import boundary checks (CLI and MCP)
│   ├── mcp/                 # MCP tools and stdio server
│   │   ├── server.js
│   │   ├── tools.js
│   │   └── workspace.js
│   ├── init.js              # Scaffolding command (+ interactive wizard)
│   ├── doctor.js            # Validation command
│   ├── migrate.js           # Workflow migration (legacy → current)
│   ├── watch.js             # Watch mode for local development
│   ├── core/
│   │   ├── config.js        # Config loading + validation
│   │   ├── config-schema.js # Schema version tracking
│   │   ├── diff.js          # Git diff operations
│   │   ├── jvm-modules.js   # Java/Kotlin/Scala/Groovy module keys per package below a source set's shared prefix
│   │   └── scan.js          # Repository scanning + metadata extraction
│   ├── analyzers/
│   │   ├── domain-inference.js    # Business domain mapping
│   │   ├── context-builder.js     # Structured AI context assembly
│   │   ├── flow-inference.js      # Data flow detection
│   │   ├── graphql-analyzer.js    # GraphQL schema detection
│   │   ├── typescript-analyzer.js # TypeScript type graph analysis
│   │   ├── dependency-graph.js    # Import graph with cycle detection (JS/TS, Python, Go, Java, C#; Java/C# cycles as strongly connected package groups; Go hubs per package; hubs ignore tests and examples; runtime vs dev packages)
│   │   ├── cycle-priority.js      # High refactor only for 3+ folder cycles; mutual recursion, type-only, deferred, and parent/child package cycles are low
│   │   ├── path-aliases.js        # tsconfig/jsconfig paths, baseUrl, extends, references, and Vite resolve.alias
│   │   ├── import-parsers.js      # Comment-aware JS/TS, Python (TYPE_CHECKING and deferred), and Go import parsers
│   │   ├── java-csharp.js         # Java and C# type-name resolution: imports, usings, packages, namespaces, Maven/Gradle modules, .csproj projects
│   │   ├── ts-elision.js          # TypeScript import elision: value vs type positions, interface/type-alias exports, tsconfig switches
│   │   ├── drift-detector.js      # Architecture drift detection
│   │   ├── monorepo-detector.js   # npm, yarn, pnpm, and Lerna workspaces
│   │   ├── codeowners.js          # CODEOWNERS ownership
│   │   ├── jsdoc-analyzer.js      # JSDoc and TSDoc on the API surface
│   │   ├── security-patterns.js   # Security hotspots (fixed-string innerHTML ignored; examples and build scripts are low severity)
│   │   ├── complexity-analyzer.js # Complexity and code health (JS/TS, Python, Go, Java, C#)
│   │   └── maturity.js            # Maturity from version, history, tests, CI, docs, and dependency health
│   ├── ai/
│   │   ├── provider.js          # Provider-agnostic AI generation
│   │   ├── prompts.js           # Strict prompt templates
│   │   ├── document-plan.js     # Document structure definition
│   │   └── generate-sections.js # AI section generation + fallbacks
│   ├── docs/
│   │   ├── generate-doc-set.js  # Document generation orchestration
│   │   ├── write-doc-set.js     # Write docs to disk
│   │   ├── branding.js          # Docs by RepoLens footer
│   │   └── llms-text.js         # llms.txt and llms-full.txt text
│   ├── renderers/
│   │   ├── render.js           # System overview, catalog, API, routes
│   │   ├── renderDiff.js       # Architecture diff rendering
│   │   ├── renderMap.js        # Unicode dependency diagrams
│   │   └── renderAnalysis.js   # Extended analysis renderers
│   ├── publishers/
│   │   ├── index.js         # Publisher orchestration + branch filtering
│   │   ├── publish.js       # Publishing pipeline
│   │   ├── notion.js        # Notion API integration
│   │   ├── confluence.js    # Confluence REST API integration
│   │   ├── github-wiki.js   # GitHub Wiki publisher (git-based)
│   │   ├── obsidian.js      # Obsidian vault publisher (local files, no network)
│   │   └── markdown.js      # Local Markdown generation
│   ├── integrations/
│   │   ├── discord.js       # Discord webhook notifications
│   │   ├── slack.js         # Slack incoming-webhook notifications (publish, drift, new cycles)
│   │   └── webhooks.js      # Generic JSON webhooks, schema repolens.webhook.v1, optional HMAC
│   ├── badge.js             # shields.io code-health JSON, square SVG, markdown snippet
│   ├── delivery/
│   │   ├── comment.js       # Short PR comment used by publish
│   │   ├── architecture-comment.js  # Sticky architecture diff (files, modules, deps, health)
│   │   └── comment-constants.js     # Comment marker and footer links
│   ├── github-app/          # `repolens app`: manifest, signature check, installation token, webhook
│   │   ├── manifest.js
│   │   ├── signature.js
│   │   ├── auth.js
│   │   ├── checkout.js
│   │   ├── handler.js
│   │   ├── server.js
│   │   └── run.js
│   ├── plugins/
│   │   ├── loader.js        # Plugin resolution and dynamic import
│   │   └── manager.js       # Plugin registry and lifecycle orchestration
│   └── utils/
│       ├── logger.js        # Logging utilities
│       ├── retry.js         # API retry logic (exponential backoff)
│       ├── branch.js        # Branch detection (multi-platform)
│       ├── validate.js      # Configuration validation & security
│       ├── metrics.js       # Documentation coverage & health scoring
│       ├── rate-limit.js    # Token bucket rate limiter for APIs
│       ├── secrets.js       # Secret detection & sanitization
│       ├── telemetry.js     # Opt-in error tracking + performance timers
│       ├── errors.js        # Enhanced error messages with guidance
│       ├── update-check.js  # Update notice only when the running version is older than the cached or fetched latest
│       ├── doc-cache.js     # Hash cache for unchanged pages
│       ├── safe-path.js     # Output path containment
│       ├── project-name.js  # Project name from package.json, Gradle, the git remote, Maven, a .sln, or the real directory (never `.`)
│       ├── ai-notice.js     # Which sections the "unlock AI" notice offers
│       ├── path-roles.js    # Test, tooling, and build/example path checks shared by analyzers
│       ├── github-repo.js   # owner/name checks
│       ├── interactive.js   # TTY prompts
│       ├── yaml.js          # Size-capped YAML parsing (js-yaml 5, Core schema, merge key, maxAliases)
│       └── route-params.js  # Linear `[param]` and route-group replacements
├── tests/                   # Vitest test suite
├── gallery/                 # Static showcase generator, flat Material pages (not published to npm)
├── docs/                    # Handbook (ROADMAP, STABILITY, RELEASE, …)
├── .repolens.yml            # Dogfooding config
├── package.json
├── CHANGELOG.md
├── SECURITY.md
└── CONTRIBUTING.md
```
