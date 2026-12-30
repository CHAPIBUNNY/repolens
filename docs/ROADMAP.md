# RepoLens Roadmap

This document outlines the development path for RepoLens — what's shipped, what's next, and where we're headed.

**Current Version:** 1.22.1  
**npm Package:** `@chappibunny/repolens`  
**Last Updated:** December 2026

---

## What's Shipped (v0.1.0 → v1.22.1)

Everything below is live, tested, and available on npm.

### Core CLI (v0.1.0 – v0.2.0)
- ✅ `init`, `doctor`, `publish`, `migrate`, `feedback`, `version`, `help` commands
- ✅ Auto-discovery of `.repolens.yml` from cwd or parent directories
- ✅ Repository scanning with fast-glob + performance guardrails (warn at 10k, fail at 50k files)
- ✅ Package.json metadata extraction (tech stack, dependencies)
- ✅ Branch-aware publishing with title namespacing
- ✅ Unicode architecture diagrams (replaced Mermaid CLI)

### Multi-Platform Publishing (v0.3.0 – v0.6.0)
- ✅ **Markdown** — Write to `.repolens/` directory
- ✅ **Notion** — Create/update pages via Notion API with branch filtering
- ✅ **Confluence** — Atlassian Cloud REST API v1, storage format, Basic Auth
- ✅ **Discord** — Rich embed webhook notifications (publish metrics, coverage)

### AI-Assisted Documentation Intelligence (v0.4.0 – v0.5.0)
- ✅ 11 audience-aware documents (3 non-technical, 4 mixed, 4 technical)
- ✅ Provider-agnostic AI (OpenAI, Anthropic, Azure, Ollama/local models)
- ✅ Zero-hallucination architecture: structured JSON context only, never raw code
- ✅ Strict prompt templates with word limits and evidence-based reasoning
- ✅ Graceful fallback to deterministic docs if AI fails or is disabled

### Business Domain & Data Flow Analysis (v0.4.0 – v0.5.0)
- ✅ 12 default business domain mappings (Authentication, Market Data, Payments, etc.)
- ✅ Custom domain definitions in `.repolens.yml`
- ✅ Heuristic-based data flow detection (4 flow types)
- ✅ Change impact analysis from git diffs

### Security & Reliability (v0.4.0 – v0.6.0)
- ✅ Secret detection (15+ patterns: OpenAI, GitHub, AWS, Notion, etc.)
- ✅ Input validation with injection prevention (shell, path traversal, command substitution)
- ✅ Rate limiting (token bucket, 3 req/s for APIs)
- ✅ Exponential backoff retry logic
- ✅ Opt-in telemetry with secret sanitization
- ✅ CI security gates (dependency audit + secret scanning)
- ✅ 185 tests across 15 test files (including security/fuzzing tests)

### CI/CD & npm Publishing (v0.5.0 – v0.6.4)
- ✅ GitHub Actions publishing and tag-based npm releases. Current workflows are `repolens.yml` (push to `main`), `test.yml` (pull requests), and `release.yml` (`v*` tags). CI installs with `npm ci`
- ✅ npm registry publishing (`npm publish --access public`)
- ✅ Workflow migration tool (`repolens migrate`)
- ✅ Cross-platform CI fix for optional dependency resolution
- ✅ User feedback via `repolens feedback` command

### Polish & Reliability (v0.7.0)
- ✅ Interactive configuration wizard (now default for `repolens init`)
- ✅ Watch mode for local development (`repolens watch`)
- ✅ Enhanced error messages with actionable guidance (centralized error catalog)
- ✅ Performance monitoring (scan/render/publish timing summary)
- ✅ Documentation coverage scoring improvements (section completeness, metrics.json snapshots)

### Extended Analysis (v0.8.0)
- ✅ GraphQL schema detection (schema files, inline SDL, 11 library patterns, resolver detection)
- ✅ TypeScript type graph analysis (interfaces, type aliases, classes, enums, relationship graph)
- ✅ Dependency graph with cycle detection (ES/CJS imports, iterative DFS, hub/orphan analysis)
- ✅ Architecture drift detection (8 categories, severity levels, baseline snapshots)
- ✅ 4 new document types (graphql_schema, type_graph, dependency_graph, architecture_drift)
- ✅ 185 tests across 15 test files

### Plugin System (v0.9.0)
- ✅ Plugin loader: resolve local paths and npm packages
- ✅ Plugin manager: registry, getters, lifecycle hook runner
- ✅ Custom renderers: plugins register new document types with `render(context)` functions
- ✅ Custom publishers: plugins register new output targets with `publish(cfg, renderedPages)` functions
- ✅ Lifecycle hooks: `afterScan`, `afterRender`, `afterPublish` with chained transforms
- ✅ Config support: `plugins` array in `.repolens.yml`
- ✅ 163 tests across 14 test files
- ✅ 185 tests across 15 test files at the v0.9.0 release

---

## v1.0.0 — Stable Release ✅

**Shipped.** Tagged and published to npm.

**Stability Audit:**
- ✅ CLI commands and flags frozen (see [STABILITY.md](STABILITY.md))
- ✅ `.repolens.yml` schema v1 frozen with validation
- ✅ Plugin interface frozen (`register()` → renderers, publishers, hooks)
- ✅ Exit code contract: 0 success, 1 error, 2 validation failure
- ✅ Semantic versioning with breaking change guarantees

**Bug Fixes:**
- ✅ Doctor false-success: now exits code 2 on failure
- ✅ Feedback exit code: exits 1 on send failure
- ✅ Unknown flags no longer silently run publish
- ✅ `scan.ignore` security bypass fixed
- ✅ Domains type mismatch aligned across validators
- ✅ Plugin publisher errors caught instead of crashing pipeline

**Config Stability:**
- ✅ `configVersion: 1` now required
- ✅ Confluence config section validation added
- ✅ AI temperature range 0–2, max_tokens must be >0
- ✅ AI config YAML values used as fallback for env vars

**Improvements:**
- ✅ Standardized exit codes (`EXIT_SUCCESS`/`ERROR`/`VALIDATION`)
- ✅ `console.log`/`warn` replaced with logger in all prod code
- ✅ Sentry DSN moved to `REPOLENS_SENTRY_DSN` env var
- ✅ Default AI model migrated to `gpt-5-mini` (deprecated GPT-4 models removed)

---

## v1.1.0 – v1.3.1 — Wiki UX, migration, and demo
- ✅ GitHub Wiki publisher (v1.0.0) with audience-grouped Home, sidebar, page descriptions, and metadata headers (v1.1.0)
- ✅ `repolens migrate` patches legacy configs to `configVersion: 1`
- ✅ `repolens demo` for a zero-config local preview
- ✅ README and onboarding docs split into a shorter landing page plus `ONBOARDING.md`

## v1.4.0 – v1.5.3 — Production hardening and differentiation
- ✅ Confluence CDATA safety, relative-link rewriting, and complete Markdown filename mappings
- ✅ Generic business-domain defaults, import-based system map, and capped AI context
- ✅ Document hash cache, structured JSON AI output, and Anthropic + Google Gemini adapters
- ✅ Monorepo workspace detection (npm, yarn, pnpm, Lerna) and CODEOWNERS ownership
- ✅ Fetch timeouts, per-document error isolation, and partial-success publishing
- ✅ CI runs the test suite before publish

## v1.6.0 – v1.7.1 — Deterministic docs and AI guardrails
- ✅ Richer deterministic fallbacks for all six AI document types (health scores, flows, onboarding)
- ✅ Dependency-weighted module roles, import-chain data flows, and CLI-aware labels
- ✅ GraphQL false-positive filtering and change-impact noise filtering
- ✅ AI output sanitizer strips conversational follow-ups from structured and plain-text responses

## v1.8.0 – v1.11.0 — GitHub Models and the init wizard
- ✅ GitHub Models as a first-class AI provider (`GITHUB_TOKEN`, no extra API key in Actions)
- ✅ `repolens uninstall`, doctor checks for the active AI provider, and config-driven AI settings
- ✅ Notion page dedupe, non-empty Confluence pages, and AI provider presets
- ✅ Config typo hints, publish progress, and cache-age display
- ✅ Interactive `repolens init` by default (`--quick` to skip), with credential checks
- ✅ Smart Notion and Confluence URL parsing, eight language scan presets (Universal default)

## v1.12.0 – v1.12.4 — Analysis depth, packaging, and hardening
- ✅ JSDoc/TSDoc extraction on the API Surface
- ✅ Security hotspots (16 anti-patterns, CWE ids) and cyclomatic complexity with A–F code health
- ✅ 17 document types
- ✅ Node.js `>=18`, package `exports`, optional Sentry, built-in `fetch`
- ✅ Test workflow on Node 18, 20, and 22; runtime dependency audit
- ✅ Path containment for output dirs and wiki page names, redacted publisher errors, safer git and YAML parsing
- ✅ CLI flag handling, non-TTY `init`, and scoped npm update checks

## v1.13.0 — Obsidian vault publisher
- ✅ Local Obsidian publisher: writes notes into a configured vault folder
- ✅ YAML frontmatter, wikilinks, and an index note
- ✅ Idempotent in-place updates (unchanged notes are not rewritten; stale managed notes are removed)
- ✅ Path containment inside the vault, including symlink escapes. No network calls
- ✅ Optional `obsidian` config fields on schema v1 (existing configs keep working)

## v1.14.0 — Discoverability
- ✅ stdio MCP server: `repolens mcp` and `repolens-mcp`, official SDK, read-only tools plus `generate_docs`
- ✅ `server.json` for the MCP Registry (`io.github.CHAPIBUNNY/repolens`) and `smithery.yaml`
- ✅ Composite GitHub Action **RepoLens Architecture Docs** (`action.yml`). Marketplace listing is a release checkbox
- ✅ Docs by RepoLens badge on generated Markdown, on by default, `branding: false` to disable

## v1.22.1: Rust graph, TanStack routes, and gap-test honesty (30 Dec 2026)

- Rust import graph from `mod` declarations and `use` paths through `crate::`, `self::`, `super::`, and workspace crates
- TanStack Router file routes in the Route Map for React, Solid, and Vue
- Vue script extraction uses a linear scan
- Gap-test honesty fixes for partial language coverage, `.API` project names, and Kotlin scan labels

## v1.22.0: Security boundary validation (28 Dec 2026)

- `repolens boundaries` checks declared layers and sensitive paths against the dependency graph and cites source file, imported target, and rule name
- Optional `boundaries` in `.repolens.yml`. `--json` prints schema `repolens.boundaries.v1`. `--fail` exits 2 when a violation is present
- MCP tool `validate_boundaries`, read-only, paths stay inside the workspace
- `@sentry/node` 11.29.0. GitHub Actions: `softprops/action-gh-release` 3.1.1

## v1.21.0: Cross-repository architecture analysis (21 Dec 2026)

- `repolens cross-repo` scans two or more local repositories and reports shared package names, local references, overlapping dependencies and tech stacks, and aggregated metrics with file citations
- Optional `cross_repo.repositories` in `.repolens.yml`. `--json` prints schema `repolens.cross-repo.v1`
- MCP tool `analyze_cross_repo`, read-only, paths stay inside the workspace
- `@modelcontextprotocol/sdk` 1.32.3, `js-yaml` 5.6.1, `tinyexec` 1.6.0
- GitHub Actions: `upload-pages-artifact` 5.0.1, `action-gh-release` 3.0.6, `upload-artifact` 7.0.2

## v1.20.3: JSDoc hubs and library API labels (17 Dec 2026)

- A JSDoc-only typedef file is not a runtime architecture hub
- `src/api` without HTTP evidence is a public library API

## v1.20.2: Review follow-ups (16 Dec 2026)

- `where is` is the only ask question that falls back to a module key
- A JavaScript security scan names C, C++, Swift, Scala, and Kotlin (`.kts`) when those files were not scanned
- Type-only and deferred cycle citations use the node's file path, including root files

## v1.20.1: Gap-test honesty (16 Dec 2026)

- `ask` names type-only and deferred cycles instead of saying there are none
- A JavaScript security scan says it does not cover other languages
- A Go package stays "Go library package" when testdata files share that module
- A `bin/` directory alone is not a command-line product, and a few scripts are not a second primary language
- The empty TypeScript type graph does not tell a non-TypeScript repo to fix `scan.include`

## v1.20.0: Custom webhooks

- Opt-in JSON POST. Set `REPOLENS_WEBHOOK_URL` or comma-separated `REPOLENS_WEBHOOK_URLS` (`https`, no credentials in the URL). The URL is never logged, and error text that contains it is redacted. Nothing is sent when the variables are unset or `webhooks.enabled` is false
- `webhooks` in `.repolens.yml`: `enabled`, `notifyOn`, `significantThreshold`, `branches`, `events` (`publish`, `drift`, `cycles`), `timeoutMs` (1000 to 30000, default 10000), and `retries` (0 to 3, default 2). `repolens publish` sends them. `repolens doctor` checks the variables without printing them. `repolens init` can write the block. The URL and secret are not config fields
- Optional HMAC-SHA256 of the raw body in `X-Repolens-Signature-256`, from `REPOLENS_OUTBOUND_WEBHOOK_SECRET`. That variable is not `REPOLENS_WEBHOOK_SECRET` (GitHub App inbound verification). Payload schema `repolens.webhook.v1` (`schemaVersion` 1)

## v1.19.2: Review follow-ups (9 Dec 2026)

- Test-file importers are classified by file path, so colocated `*.test.js` files do not create a shared-infrastructure role
- Django, FastAPI, and Flask keep controller and handler API patterns. Go without a web framework does not
- User domain hints win over the Go library label. `ask` on an unsupported language cites a scanned module such as `src` and still says the graph was not built

## v1.19.1: Gap-test accuracy (9 Dec 2026)

- Nested Go library packages are "Go library package". A `package main` under `internal/` that is not `internal/cmd` does not make the repository a CLI
- Interpolated route templates and `*.test-d.ts` examples are not API endpoints. Fixture tokens in `mocks.ts` are not high-severity secrets
- Next.js App Router and controller-folder API patterns require a web stack. `repolens ask` does not claim an unsupported language has no cycles
- The system map does not treat a dotted directory as a file extension. Test-only importers are not "Shared infrastructure". MCP without a config uses the same detection as `demo`

## v1.19.0 — Slack notifications

- ✅ Opt-in Slack incoming webhooks. Set `SLACK_WEBHOOK_URL` (`https://hooks.slack.com/services/...`). The URL is never logged, and error text that contains it is redacted. Nothing is sent when the variable is unset or `slack.enabled` is false
- ✅ `slack` in `.repolens.yml`: `enabled`, `notifyOn`, `significantThreshold`, `branches`, and `events` (`publish`, `drift`, `cycles`). `repolens publish` sends them. `repolens doctor` checks the variable without printing it. `repolens init` can write the block
- ✅ Python imports under `if __name__ == "__main__":` are deferred, not load-time edges
- ✅ `repolens ask` also matches "what cycles are there?" and "what are the hubs?"

## v1.18.1 — Update check and MCP registry

- ✅ The npm update check compares the running version with the cached or fetched latest. A shared `~/.repolens-update-check.json` from an older install does not recommend `@latest` when the running version is current or newer
- ✅ The MCP registry workflow skips a version that is already published and still fails on a real publish error

## v1.18.0 — Grounded Q&A

- ✅ `repolens ask "<question>"` answers from modules, import edges, cycles, hubs, orphans, and health scores, with file and edge citations. Deterministic and offline by default. `--ai` uses the existing provider only when AI is enabled and a key is set. The model receives graph facts, never source code. Unverifiable citations and uncited sentences are dropped
- ✅ `--json` prints `{question, answer, citations, mode}` for editors. VS Code hover explanations ship in the extension repo (CHAPIBUNNY/repolens-vscode) as a follow-up using `repolens ask --json`. The hover UI is not in this package
- ✅ MCP tool `ask`, same engine. Deterministic unless the call sets `deterministic: false`
- ✅ `repolens comment` can add "why it matters" and a suggested fix for a new cycle, a new hub, or a coupling change, only when `--ai` or `REPOLENS_COMMENT_AI=true` is set with AI enabled. Each line cites an edge in the diff. The default comment does not call a model. `repolens badge` never does
- ✅ Question text is not sent in telemetry

## v1.17.5 — Gap-test accuracy (zod, FastAPI template, retrofit, sinatra)

- ✅ Workspace paths without a glob are packages; frameworks, test runners, and build tools come from workspace manifests; `packageManager` chooses the install command
- ✅ An Astro `website/` is a documentation site; Gradle `rootProject.name` drops an aggregator suffix
- ✅ `demo`/`publish`/`watch` diff against `origin/HEAD`; a root `hooks/` folder is not React Hooks; a Rakefile is Rake

## v1.17.4 — Gap-review accuracy (zk, bubbletea, redux, click)

- ✅ Go modules are package directories; import edges and data-flow steps are per package, not per file
- ✅ `tutorials/` and documentation websites are not the product; test trees do not outrank product modules in onboarding
- ✅ Root Go library packages, real `package main` entry points, LSP as a second interface, Makefile/Taskfile/tesh tooling, and no Documentation module from a lone `docs/conf.py`

## v1.17.3 — Gap-test accuracy (dorny/test-reporter)

- ✅ Root-files module named after the project, not the checkout folder, and not typed by keywords in that name
- ✅ GitHub Action detection from a root `action.yml` (`node*`, `composite`, `docker`): "GitHub Action" interface instead of "Library (imported API)"
- ✅ Fixture projects built by npm `*fixture*` scripts stay out of the tech stack and business domains; tech-stack languages come from product files; test-directory modules stay in Testing

## v1.17.2 — Gap-test accuracy (spring-petclinic, TanStack/query, attrs, CleanArchitecture, ripgrep)

- ✅ Java/Kotlin package folders (`org/springframework/samples`, `com/example/demo`) are not sample, test, or tooling folders
- ✅ Next.js `app/` and `pages/` at the repository root, `/` for `app/page.tsx`, route groups and slots left out of URLs, route-handler methods from every export form
- ✅ Onboarding install and test commands from the root build files; placeholder root `package.json` names skipped
- ✅ C# namespace → package labels and base-library namespaces; Python 3.14 standard library
- ✅ System map and security page say what was not analyzed for unsupported languages

## v1.17.1 — Java and frontend accuracy (terrakube)

- ✅ Java modules per package below the source set's shared prefix, test source sets as one module each; "Self-contained" role for modules with only internal imports; package-typed module descriptions and system map labels
- ✅ Top-level folders with a Maven, Gradle, sbt, `.csproj`, Go, Cargo, or Python build file become module roots, and the onboarding table lists every top-level folder with scanned modules
- ✅ tsconfig/jsconfig `paths`, `baseUrl`, `extends`, and `references`, and Vite `resolve.alias`, resolve to local files; `@/` and `~/` are never npm packages
- ✅ Project name from `package.json`, Gradle `rootProject.name`, the git remote, Maven `artifactId`, or a single `.sln`
- ✅ Java and C# package cycles as strongly connected groups with the shortest loop and two-way pairs, weighted by size in the health score

## v1.17.0 — Java and C#

- ✅ Java import graph from type names: single-type, on-demand, static, and nested-type imports, same-package types, and qualified names; Maven/Gradle modules and source roots decide between duplicate types; imports used only in Javadoc are not edges
- ✅ C# import graph: `using` directives resolved in the enclosing namespace, `global using` and `<Using>` items, aliases, attributes, and `.csproj` `<ProjectReference>` visibility
- ✅ Java and C# cycles between packages / namespaces (parent/child Low, through a parent Medium, three or more unrelated High), hubs, orphans, external libraries by Maven groupId or NuGet package, and the PR architecture comment
- ✅ Code health, `repolens badge`, and the architecture health score for `.java` and `.cs`; JUnit, TestNG, xUnit, NUnit, and MSTest count as test frameworks

## v1.16.5 — Python accuracy

- ✅ Python imports inside a function or method are deferred (not load-time edges); imports under `if TYPE_CHECKING:` are type-only and listed like TypeScript type-only cycles
- ✅ `from pkg import submodule` resolves to the submodule when it exists, not to `pkg/__init__.py`
- ✅ Data-flow and onboarding roles match test/spec on path segments and test file names, not as a substring (so `litestar` is not "Test infrastructure")

## v1.16.4 — Type-only import cycles

- ✅ TypeScript imports the compiler removes (interfaces, type aliases, classes used only as types) are type-only, not runtime edges; checked against `tsconfig.json` settings that keep imports (`verbatimModuleSyntax`, `preserveValueImports`, `erasableSyntaxOnly`, `emitDecoratorMetadata` on decorated files)
- ✅ Cycles that close through a type-only import, including mixed cycles, are listed apart with each type-only link and are not counted; files linked only by type imports are not orphans

## v1.16.3 — Gap-test accuracy fixes

- ✅ Declared workspace packages (npm/yarn `workspaces`, `pnpm-workspace.yaml`, `lerna.json`) are internal graph edges, not external packages
- ✅ Graph and code health say when a language (C#, Java/Kotlin, …; Java and C# analyzed since 1.17.0) is not supported, show partial coverage for mixed repositories, and `repolens badge` no longer scores incidental files
- ✅ GraphQL detection from imports and a string-safe comment stripper; test-heavy modules labelled; empty API Surface pages skipped

## v1.16.1 — Scan noise and cycle priority

- ✅ Snapshots, samples, fixtures, examples, e2e fixtures, and `generated/` stay out of file counts, orphans, and the type graph unless `scan.include_dev_artifacts: true`
- ✅ Cycle priority: high refactor for three or more folders; low for a call-heavy two-folder pair ("mutual recursion, probably intentional; verify") and for type-only cycles
- ✅ The GitHub Action passes `npx --force` so a repo `devEngines` pin does not abort the action on npm versions that enforce `devEngines` (newer npm). Node 20's bundled npm does not enforce that field. Manual `npx` still needs `--force` on those npm versions when the host Node does not meet that pin. `--ignore-engines` does not

## v1.16.0 — GitHub App

- ✅ GitHub App manifest (`app.yml`, `github-app-manifest.json`) with checks write, pull requests write, contents read, and metadata read
- ✅ `repolens app` verifies `X-Hub-Signature-256`, handles installation and pull request events, and posts a Check Run plus the sticky architecture comment. Setup is in [GITHUB_APP.md](GITHUB_APP.md). The app is not registered by this repository
- ✅ Route-parameter rendering is linear (CodeQL `js/polynomial-redos`)
- ✅ Express reads as a library. Test and example routes are not the product API. A flat Go package is named after its directory. Test-only imports are dev tooling on Python and Go

## v1.15.5 — Output accuracy (ExifReader)

- ✅ A flat `src/` is one module. Libraries are told apart from CLIs by `package.json`, not by a `bin/` folder
- ✅ Hubs, coupling advice, flows, and security severity ignore tests, examples, and build scripts. External packages split into runtime and development tooling
- ✅ Folders under `lib/` and `src/` are no longer all "Shared Utilities". Pattern descriptions no longer copy the CLI text
- ✅ Health score agrees with the orphan warning. Empty Route Map and GraphQL pages are skipped

## v1.15.4 — Output accuracy (music-metadata)

- ✅ Project name from `package.json` or the real directory, never `.`
- ✅ Maturity from version, history, tests, CI, docs, and dependency health
- ✅ Entry and barrel files are not classified by name. `core.ts` is not a kernel. Folders under `lib/` are not all "utility"
- ✅ Circular dependencies are findings, not patterns. Self-imports are not external packages
- ✅ The AI notice does not call written documents missing. Noise data flows are dropped

## v1.15.3 — Import and pattern accuracy

- ✅ Python `TYPE_CHECKING` blocks, including `typing.TYPE_CHECKING` and `import typing as t`, are not cycle edges
- ✅ Node.js built-ins are not listed as external packages
- ✅ Go hubs are one row per package
- ✅ Architecture patterns ignore test files. "API route pattern" requires a route directory, not a file named `_api.py`

## v1.15.2 — Analysis accuracy, pull request comments, and the code-health badge

- ✅ Dependency graph reads Python (`import` / `from`, relative imports, package roots) and Go (`go.mod` module paths). Comments, strings, and TypeScript type-only imports are not edges. Go `*_test.go` files are not separate modules
- ✅ Pattern lines cite the path or import that matched. `ai` does not match `_main`. "Custom React hooks" requires a `react` import
- ✅ `repolens comment` and GitHub Action `command: comment`: one sticky architecture diff (files, modules, dependencies, code-health delta, new hotspots). Fork pull requests write the job summary
- ✅ `repolens badge` and GitHub Action `command: badge`: shields.io JSON, square SVG, and a README snippet. Gallery score page per repository
- ✅ Gallery page titled "<repo> architecture explained" (`SoftwareSourceCode` JSON-LD), plus `sitemap.xml`, `robots.txt`, `llms.txt`, and `llms-full.txt`
- ✅ MCP Rush listing badge on the README, MCP docs, and the gallery index. `watch` prints the empty-scan hint once

## v1.15.1 — Watch and code health

- ✅ `watch` exits 2 when `scan.include` matches no files, including after `init --quick` in an empty directory
- ✅ Code health covers Python and Go as well as JavaScript and TypeScript

## v1.15.0 — CLI usability

- ✅ `init --quick` detects Python, Go, Rust, Java, JavaScript, and other languages and writes matching globs and `module_roots`
- ✅ Quick init is Markdown-only. The wizard can add Notion, Confluence, GitHub Wiki, and Obsidian
- ✅ `doctor` fails when 0 files match. `demo` and `publish` exit 2 and skip empty docs
- ✅ Per-command `--help`, `--target` checked up front, `publish --strict`, `watch` exits 2 when nothing is watchable
- ✅ Bare `repolens` shows help. The ASCII banner is hidden when stdout is not a terminal or `CI` is set

## v1.14.3 — Cline setup

- "Use with Cline" README section, `llms-install.md`

## v1.14.2 — Discoverability

- Docs badge links to the gallery; `glama.json`; `CITATION.cff`; more npm keywords

## v1.14.1 — Registry name
- ✅ MCP Registry name is `io.github.CHAPIBUNNY/repolens` (GitHub username case)
- ✅ `server.json` description stays within 100 characters
- ✅ Release workflow skips npm publish when the version is already published

## Integrations
- ✅ VS Code extension for in-editor architecture visualization ([Marketplace](https://marketplace.visualstudio.com/items?itemName=repolensdox.repolensdox))

## Showcase

The [gallery](https://chapibunny.github.io/repolens/) is a static flat Material site of RepoLens output for public repositories. `.github/workflows/gallery.yml` rebuilds it. It is not a CLI feature and it is not part of the npm package.

---

## What's Next

Planned in this order:

1. [x] Java and C# language support — analyzers for Java (Maven/Gradle modules, package/import graph, Spring conventions) and C# (`.sln`/`.csproj` projects, namespace/`using` graph), giving the same module map, dependency graph, cycles, hubs, patterns, and PR comment as JS/TS/Python/Go. Shipped in 1.17.0: dependency graph, package / namespace cycles, hubs, orphans, code health, badge, and PR comment. 1.17.1 splits Java modules by package and groups package cycles. Not done: Spring and ASP.NET framework and pattern detection, and a C# module map split by `.csproj` (C# modules still follow folders); see [KNOWN_ISSUES.md](KNOWN_ISSUES.md)
2. [x] Grounded AI explanations and Q&A — builds on the existing optional AI layer (`REPOLENS_AI_ENABLED`): plain-English "why it matters + suggested fix" under the PR architecture-diff comment, `repolens ask "<question>"` CLI and an MCP `ask` tool answering from RepoLens's own graph with file citations, and VS Code hover explanations per module. Off by default, bring-your-own key, every claim backed by a real graph edge. This sits on top of the map RepoLens already pushes out unasked (every module, cycle and hub, regenerated on each PR), because a chat answer only covers what someone thought to ask. A new contributor does not know what to ask, so the full map is the baseline and Q&A is for follow-up. Shipped in 1.18.0: `repolens ask` (deterministic by default, `--json` contract, `--ai` opt-in), an MCP `ask` tool (deterministic unless `deterministic: false`), and opt-in "why it matters + suggested fix" lines on the PR architecture comment. Every cited file or edge is checked against the graph. VS Code hover explanations ship in the extension repo (CHAPIBUNNY/repolens-vscode) as a follow-up using `repolens ask --json`. The hover UI is not in this release
3. [x] Slack notifications — opt-in incoming webhook (`SLACK_WEBHOOK_URL`, never logged, redacted in errors) on publish, architecture drift, and new cycles. `slack` in `.repolens.yml` chooses `notifyOn` and `events` (`publish`, `drift`, `cycles`). Shipped in 1.19.0
4. [x] Custom webhook support. Opt-in JSON POST (`REPOLENS_WEBHOOK_URL` or comma-separated `REPOLENS_WEBHOOK_URLS`, never logged, redacted in errors) on publish, architecture drift, and new cycles. `webhooks` in `.repolens.yml` chooses `notifyOn` and `events` (`publish`, `drift`, `cycles`), plus `timeoutMs` (1000 to 30000, default 10000) and `retries` (0 to 3, default 2). Optional HMAC-SHA256 in `X-Repolens-Signature-256` from `REPOLENS_OUTBOUND_WEBHOOK_SECRET` (not the GitHub App's `REPOLENS_WEBHOOK_SECRET`). Payload schema `repolens.webhook.v1`. Shipped in 1.20.0
5. [x] Cross-repository architecture analysis. Scans two or more local repositories and reports relationships from parsed manifests and graphs only: shared package names, local workspace or path references between the scanned repositories, overlapping external dependencies and tech stacks, and aggregated module, health, and cycle metrics with file citations. `repolens cross-repo <paths...>` prints a Markdown summary. `--json` prints schema `repolens.cross-repo.v1`. With no paths, `cross_repo.repositories` in `.repolens.yml` is used. MCP tool `analyze_cross_repo` runs the same engine and keeps every path inside the workspace. Shipped in 1.21.0
6. [x] Security boundary validation. Users declare layers or module groups with allowed or forbidden import directions, and sensitive paths such as secrets, auth, or crypto modules that only listed modules may import. `repolens boundaries` checks those rules against the existing dependency graph for JavaScript, TypeScript, Python, Go, Java, and C#, and cites the source file, the imported target, and the rule name. `--json` prints schema `repolens.boundaries.v1`. `--fail` exits 2 for CI. When no boundaries are configured, the command stays quiet. Violations also appear on the Security Hotspots document and the pull request architecture comment. MCP tool `validate_boundaries` runs the same engine and keeps paths inside the workspace. Shipped in 1.22.0
7. [ ] Interactive HTML documentation output
8. [ ] Architecture decision records (ADR) generation
9. [ ] Hardening, fixing, and upgrading routines (ongoing maintenance once roadmap items 1 through 8 are reached)

The numbered list above stays in that order. These gap-test leftovers are not inserted into it:

- Rust import graph (and other unsupported languages). `ask` "where is X handled" matches scanned file and module names only
- "Application module" as the fallback label for Python and C# library packages. Go packages use "Go library package" for that fallback, including nested packages in a module that also has `cmd/` (1.20.0)
- Treat a NuGet `PackageReference` whose sources live in the same repo as an internal project edge (MediatR.Contracts)
- Do not describe a package workspace's public files, which only import third-party packages, as dead code
- Name Cargo (and the other language package managers) in the onboarding build-tool line when that install command is already detected

---

## Feature Requests

Have a feature request? Open an issue on [GitHub](https://github.com/CHAPIBUNNY/repolens/issues) with the `enhancement` label.

---

## Contributing

RepoLens welcomes contributions. See the README for development setup instructions.

For questions or discussions, open a GitHub issue or contact the maintainers.
