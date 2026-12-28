# RepoLens - GitHub Copilot Instructions

```
    ██████╗ ███████╗██████╗  ██████╗ ██╗     ███████╗███╗   ██╗███████╗
    ██╔══██╗██╔════╝██╔══██╗██╔═══██╗██║     ██╔════╝████╗  ██║██╔════╝
    ██████╔╝█████╗  ██████╔╝██║   ██║██║     █████╗  ██╔██╗ ██║███████╗
    ██╔══██╗██╔══╝  ██╔═══╝ ██║   ██║██║     ██╔══╝  ██║╚██╗██║╚════██║
    ██║  ██║███████╗██║     ╚██████╔╝███████╗███████╗██║ ╚████║███████║
    ╚═╝  ╚═╝╚══════╝╚═╝      ╚═════╝ ╚══════╝╚══════╝╚═╝  ╚═══╝╚══════╝
                        🔍 Repository Intelligence CLI 📊
```

## Project Overview

RepoLens is an AI-assisted documentation intelligence system that generates architecture documentation for both technical and non-technical audiences. It analyzes codebases, infers business context and data flows, and creates audience-aware documentation using optional AI enhancement. It operates autonomously via GitHub Actions and can be triggered locally.

**npm Package:** `@chappibunny/repolens`  
**Version:** 1.22.0  
**Status:** Production-ready, stable (v1.0+ with semver guarantees)  
**License:** MIT  
**Repository:** https://github.com/CHAPIBUNNY/repolens  
**Author:** Charl van Zyl  
**Last Audit:** October 2026

## Core Value Proposition

RepoLens transforms repositories into documented, understandable systems that serve multiple audiences:
1. **Scanning** - Fast-glob file matching with performance guardrails
2. **Analyzing** - Framework/tool detection + domain inference + flow analysis
3. **Context Building** - Structured artifacts for AI synthesis (no raw code)
4. **AI Synthesis** (Optional) - Natural language explanations for non-technical readers
5. **Rendering** - 17 documents (1 non-technical, 8 mixed, 8 technical in `src/ai/document-plan.js`)
6. **Publishing** - Notion, Confluence, GitHub Wiki, Obsidian, and Markdown, with branch filters on the remote publishers and on Obsidian

## Architecture

### Project Structure

```
action.yml                # Composite action: publish/demo/doctor via npm; comment and badge from this repo
server.json               # MCP Registry metadata (mcpName io.github.CHAPIBUNNY/repolens)
smithery.yaml             # Smithery stdio launch
bin/
  repolens.js             # CLI entry point
  repolens-mcp.js         # stdio MCP alias
src/
  cli.js                  # Main CLI orchestration + banner
  mcp/
    server.js             # @modelcontextprotocol/sdk stdio server
    tools.js              # Read-only tools plus generate_docs
    workspace.js          # Path containment for the MCP workspace
  doctor.js               # Repository validation + env var checks
  init.js                 # Scaffolding for new repos (+ interactive wizard)
  migrate.js              # Workflow + config migration (legacy → current format)
  watch.js                # Watch mode for local development
  core/
    config.js             # Configuration loading and validation
    config-schema.js      # Schema versioning (configVersion: 1)
    diff.js               # Git diff operations
    scan.js               # Repository scanning logic + metadata extraction
  analyzers/
    domain-inference.js   # Business domain mapping from paths
    context-builder.js    # Structured AI context assembly
    flow-inference.js     # Data flow detection via heuristics
    graphql-analyzer.js   # GraphQL schema detection
    typescript-analyzer.js # TypeScript type graph analysis
    dependency-graph.js   # Import graph with cycle detection; hubs ignore tests/examples; runtime vs dev packages
    drift-detector.js     # Architecture drift detection
    jsdoc-analyzer.js     # JSDoc/TSDoc extraction for the API surface
    monorepo-detector.js  # Monorepo workspace detection (npm/yarn/pnpm/bun/nub/Lerna); exact workspace paths count, not only globs
    codeowners.js         # CODEOWNERS file parser + ownership mapping
    security-patterns.js  # Security anti-pattern detection (eval, XSS, SQL injection, CWE classification); fixed-string innerHTML ignored, examples/build scripts low severity; docs-site JS is not product security
    complexity-analyzer.js # Cyclomatic complexity + unified code health scoring
    maturity.js           # Maturity from version, history, tests, CI, docs, and dependency health
  ai/
    provider.js           # Multi-provider AI text generation (OpenAI, Anthropic, Google, GitHub Models)
    prompts.js            # Strict prompt templates + JSON schemas + structured renderers
    document-plan.js      # Canonical document structure definition
    generate-sections.js  # AI-powered section generation with structured output + fallbacks
  docs/
    generate-doc-set.js   # Document generation orchestration
    write-doc-set.js      # Write documentation set to disk
    branding.js           # Docs by RepoLens footer (branding: false disables it)
  delivery/
    comment.js            # PR comment management
  integrations/
    discord.js            # Discord webhook notifications (rich embeds)
    slack.js              # Slack incoming webhooks (publish, drift, new cycles)
  publishers/
    index.js              # Publisher orchestration + branch filtering
    markdown.js           # Markdown file generation
    notion.js             # Notion API integration
    confluence.js         # Confluence REST API integration (storage format)
    github-wiki.js        # GitHub Wiki publisher (git-based)
    obsidian.js           # Obsidian vault publisher (local files, wikilinks, no network)
    publish.js            # Publishing pipeline + diagram URL validation
  renderers/
    render.js             # System overview, module catalog, API surface, route map (with truncation warnings)
    renderDiff.js         # Architecture diff rendering (with truncation warnings)
    renderMap.js          # System map (real import-based Unicode dependency diagrams)
    renderAnalysis.js     # Extended analysis renderers (GraphQL, TS, deps, drift)
  utils/
    logger.js             # Logging utilities
    errors.js             # Enhanced error messages with actionable guidance
    retry.js              # Retry logic for API calls (exponential backoff)
    branch.js             # Multi-platform branch detection
    update-check.js       # Version update notifications
    validate.js           # Configuration validation & security
    metrics.js            # Documentation coverage & health scoring
    rate-limit.js         # Token bucket rate limiter for APIs
    secrets.js            # Secret detection & sanitization
    telemetry.js          # Opt-in error tracking + performance timers
    doc-cache.js          # Hash-based document cache for skip-unchanged publishing
    safe-path.js          # Output and page-name containment
    project-name.js       # Project name from package.json or the resolved directory
    ai-notice.js          # Sections the post-run "unlock AI" notice offers
    path-roles.js         # Test, tooling, and build/example path checks shared by analyzers
    github-repo.js        # owner/name validation
    interactive.js        # TTY prompts
    yaml.js               # Size-capped YAML parsing
  plugins/
    loader.js             # Plugin resolution and dynamic import
    manager.js            # Plugin registry and lifecycle orchestration
tests/                    # Vitest test suite
  branch.test.js          # Branch detection tests
  cli.test.js             # CLI command tests
  config-discovery.test.js # Config auto-discovery tests
  config.test.js          # Configuration validation tests
  doctor.test.js          # Doctor command tests
  init.test.js            # Init scaffolding tests
  integration.test.js     # Integration tests
  markdown.test.js        # Markdown publisher tests
  migrate.test.js         # Migration tests
  security-fuzzing.test.js # Security fuzzing tests
  extended-analysis.test.js # Extended analysis tests (GraphQL, TS, deps, drift)
  plugins.test.js         # Plugin system tests (loader, manager, config)
  github-wiki.test.js     # GitHub Wiki publisher tests
  obsidian.test.js        # Obsidian vault publisher tests
  publisher-parsers.test.js # Publisher parser tests (Notion, Confluence)
  watch.test.js           # Watch mode tests (real filesystem events, debounce, node_modules filter)
  http-integration.test.js # Mock HTTP server integration tests (retry, timeout, headers, publishers)
  rate-limit-stress.test.js # Concurrent rate-limit stress tests (token bucket, batch, deadlock)
  renderers.test.js         # Renderer unit tests (render.js, renderMap.js, renderDiff.js)
  deterministic-enrichment.test.js # Enriched deterministic fallback tests (all 6 AI-enhanced doc types)
  tier3.test.js           # T3 feature tests (cache, monorepo, codeowners, AI providers, structured output)
  robustness.test.js      # Robustness tests (rate-limit, context-builder, flow-inference, discord, telemetry, timeout, partial-publish)
  mcp.test.js             # MCP tools, path containment, in-memory client
  branding.test.js        # Docs badge footer and schema
  github-action.test.js   # Action input checks and PR comment opt-out
  registry.test.js        # server.json, smithery.yaml, README badges
  security-patterns.test.js # Security pattern analyzer tests (30 tests: detection, severity, categories, renderer)
  library-accuracy.test.js # Output accuracy for a flat-src library (ExifReader): module grouping, library vs CLI, hubs, runtime/dev packages, security severity, health, empty pages, lib/* domains, hub flows
  output-accuracy.test.js # Output accuracy: project name, maturity, entry-file domains, core/kernel, folder descriptions, cycles as findings, self-imports, AI notice, noise flows
  code-health.test.js     # Code health tests (47 tests: JS/TS, Python, Go, health scores, renderer)
  e2e/
    migration.test.js     # End-to-end migration tests
docs/                     # Secondary documentation (moved from root)
  AI.md                   # AI feature documentation
  ARCHITECTURE.md         # System architecture
  CONFIGURATION.md        # Config file reference
  DEVELOPMENT.md          # Developer guide
  ENVIRONMENT.md          # Environment variables reference
  INSTALLATION.md         # Installation methods
  KNOWN_ISSUES.md         # Known issues tracker
  MIGRATION.md            # Version migration guide
  MCP.md                  # stdio MCP server and client configs
  ONBOARDING.md           # Step-by-step onboarding
  PRODUCTION_CHECKLIST.md # Production deployment checklist
  RELEASE.md              # Release process
  ROADMAP.md              # Feature roadmap
  STABILITY.md            # API stability guarantees
  TELEMETRY.md            # Telemetry documentation
  TROUBLESHOOTING.md      # Common issues and solutions
assets/                   # Static assets
  Avatar.png              # Project avatar/logo (Concept 2 navy tile)
  logo.svg                # Scalable Concept 2 logo
  logo-400.png            # 400x400 Concept 2 logo
  social-preview.png      # 1280x640 social preview
scripts/                  # Helper scripts
  demo-interactive.sh     # Interactive demo script
```

### Key Commands

- `repolens init` - **Interactive wizard** — configure publishers, AI, credentials (default)
- `repolens` with no arguments prints help and does not publish
- `repolens <command> --help` prints that command's flags
- `repolens init --quick` - Markdown-only scaffolding. Globs and module_roots follow the detected language (Python, Go, Rust, Java, JavaScript, and others)
- `repolens doctor` - Validate repository setup. Fails when scan.include matches 0 files
- `repolens publish` - Scan repo, generate docs (with optional AI), publish to outputs. Exits 2 when 0 files match. `--strict` fails when publisher credentials are missing
- `repolens demo` - Generate local docs without API keys. Language-aware when no config exists. Exits 2 when 0 files match
- `repolens watch` - Watch for file changes and regenerate docs (Markdown only). Exits 2 when no module_roots directory exists
- `repolens migrate` - Migrate legacy workflows + config files (adds `configVersion: 1` if missing)
- `repolens uninstall` - Remove all RepoLens-generated files
- `repolens feedback` - Send feedback to the RepoLens team
- `repolens mcp` - stdio MCP server. `repolens-mcp` is the same entry. No telemetry and no update check. Logs go to stderr. Tools include `ask` (deterministic unless `deterministic: false`), `analyze_cross_repo`, and `validate_boundaries`
- `repolens badge` - shields.io code-health JSON, SVG, or markdown. Does not call a model
- `repolens comment --base <ref> --head <ref>` - architecture diff. Does not call a model unless `--ai` or `REPOLENS_COMMENT_AI=true` with AI enabled
- `repolens ask "<question>"` - graph Q&A with citations. `--json` prints the VS Code contract. Deterministic unless `--ai`
- `repolens cross-repo <paths...>` - compare local repositories from parsed manifests and graphs. `--json` prints schema `repolens.cross-repo.v1`
- `repolens boundaries` - check declared import boundaries. `--json` prints schema `repolens.boundaries.v1`. `--fail` exits 2 on a violation
- `repolens app` - GitHub App webhook. `--manifest` prints the manifest
- `repolens version` - Display version
- `repolens help` - Show usage

## Feature Highlights

### AI-Assisted Documentation Intelligence
- **Philosophy**: Not a "flashy code intelligence toy" — a documentation intelligence system for engineers AND stakeholders
- **Two Modes**: Deterministic (default, free, fast) or AI-Enhanced (optional, provider-agnostic)
- **17 Document Types**: 1 non-technical, 8 mixed, 8 technical. Six are deterministic extended analysis (GraphQL, type graph, dependency graph, drift, security hotspots, code health). Eleven call the model when AI is on (`ai: true` or `ai: "hybrid"`)
- **Zero Hallucination**: AI receives only structured JSON context, never raw code
- **Context Size Limiting**: `truncateContext()` enforces 12K char cap with progressive field pruning (routes→15, domains→8, modules→10)
- **Strict Prompts**: Word limits, required sections, concrete prose, no speculation
- **Multi-Provider**: Native adapters for OpenAI (+ compatible), Anthropic (Messages API), Google Gemini, GitHub Models (free tier); Azure uses OpenAI adapter
- **Structured Output**: JSON mode with schema validation per document type, one re-prompt on failure, then graceful fallback
- **Graceful Fallback**: Structured JSON → plain-text AI → deterministic docs (three-tier cascade)
- **Enriched Deterministic Mode**: Even without AI, fallbacks produce rich output using dep graph stats, data flows, routes, monorepo info, drift results, and module type classifications

### Multi-Platform Publishing
- **Notion**: Create/update pages with branch-aware namespacing; relative link rewriting (strips `./` and `../` links)
- **Confluence**: Atlassian Cloud REST API v1, storage format (HTML-like), Basic Auth (email + API token); CDATA-safe code blocks; relative link rewriting
- **GitHub Wiki**: Audience-grouped Home page, grouped sidebar, page metadata headers, `master` branch push for compatibility
- **Markdown**: Snake_case files in `.repolens/` (`executive_summary.md`, `architecture_diff.md` for `arch_diff`). Also runs when `notion` is not in `publishers`. Generated Markdown includes the Docs by RepoLens badge unless `branding` is `false` or `branding.badge` is `false`
- **Obsidian**: Local vault folder only. YAML frontmatter, wikilinks, index note `RepoLens.md`, idempotent writes, path containment. No credentials and no network. Wikilink scan is linear: label ≤500 chars with no brackets or newlines, target ≤2048 chars with no parentheses or whitespace
- **Discord**: Rich embed notifications via webhooks (publish metrics, coverage stats)
- **Slack**: Opt-in incoming webhook (`SLACK_WEBHOOK_URL`, never logged) for publish, architecture drift, and new cycles
- **Custom webhooks**: Opt-in JSON POST (`REPOLENS_WEBHOOK_URL` or `REPOLENS_WEBHOOK_URLS`, never logged). Optional HMAC `REPOLENS_OUTBOUND_WEBHOOK_SECRET` (`X-Repolens-Signature-256`). Schema `repolens.webhook.v1`. Not `REPOLENS_WEBHOOK_SECRET` (GitHub App)
- **Numbered set**: `publish` always writes `00-executive-summary.md` … `16-code-health.md` via `writeDocumentSet`, separate from the Markdown publisher's names

### Business Domain Inference
- **Purpose**: Map code structure to business functions
- **Default Domains** (15 generic): Authentication & Identity, Analytics & Reporting, Content Management, Search & Discovery, Notifications, Payments & Billing, API Layer, UI Components, React Hooks, State Management, Shared Utilities, Data Layer, Configuration, Testing, Background Jobs
- **Pattern Matching**: Folder/file names to domain keywords (e.g., "auth" → Authentication & Identity). Entry and barrel file names (`index`, `main`, `mod`, `__init__`) are ignored, so `lib/index.ts` is not "Search & Discovery". Generic folders (`src`, `lib`, `packages`, `pkg`, `internal`) are not evidence: `lib/ogg` is judged by `ogg`, and folders with no keyword join "Core Source". User-defined `domains` hints still see the full path
- **Customizable**: Define domains in `.repolens.yml` with match patterns and descriptions
- **Output**: Groups modules by domain in business-friendly documentation

### Data Flow Analysis
- **Purpose**: Understand how information moves through the system
- **Heuristics**: Pattern-based detection (market data, auth, content, API integration flows)
- **Detects**: Flow steps, involved modules, dependencies, criticality
- **Noise filter**: `filterNoiseFlows` drops flows with fewer than 2 steps, chains that start in `doc-gen`, `scripts`, `examples`, `docs`, `fixtures` and similar tooling directories, and generic names such as `gen` and `util`. Library flows start at the package entry (`main`, `module`, `exports`); barrels, leaf helpers, tests, and `*.config` files are not flows
- **Output**: Natural language flow descriptions in Data Flows document

### Structured Context Building
- **Problem**: Sending raw code to AI causes hallucination
- **Solution**: Three-layer architecture: Scan → Structured Artifacts → AI Synthesis
- **Artifacts**: JSON files with project stats, domains, modules, routes, tech stack, patterns
- **Benefits**: AI can't invent code that doesn't exist, stays grounded in facts
- **Storage**: `.repolens/artifacts/` for debugging and inspection

### Branch-Aware Publishing
- **Problem**: Multiple branches publishing to same Notion/Confluence pages causes conflicts
- **Solution**: `.repolens.yml` → `notion.branches` array filters which branches publish
- **Title Namespacing**: Non-main branches get `[branch-name]` suffix
- **Cache Scoping**: Branch-specific cache keys prevent cross-branch pollution

### Smart Tech Stack Detection
- **Source**: Reads package.json dependencies + devDependencies
- **Detects**: Frameworks (Next.js, React, Vue, Express), languages (TypeScript), build tools (Vite, Webpack), test frameworks (Vitest, Jest, Playwright)
- **Output**: "Technical Profile" section with actual stack insights (not generic "MVP based on heuristics")

### Unicode Architecture Diagrams
- **Approach**: Simple box-drawing characters with emoji icons (🎯, ⚙️, 📋, 🔌, 🛠️, ✅, 📦)
- **Real Import Analysis**: System map uses actual import edges from dependency graph when available, falls back to heuristic inference
- **Benefits**: Always works, no external dependencies, no URL length limits
- **Removed**: Mermaid CLI, SVG generation, mermaid.ink fallback complexity
- **Reliability**: 100% success rate in Notion, Confluence, and Markdown

### Security Features
- **Secret Detection**: Scans for API keys, tokens, passwords, connection strings (OpenAI, GitHub, AWS, Notion, etc.)
- **Security Hotspots**: Static analysis for code injection (eval), XSS (innerHTML), SQL injection, command injection, prototype pollution, hardcoded credentials, insecure randomness, ReDoS — with CWE classification and severity ratings
- **Config Validation**: Schema validation with injection prevention
- **CI Security Gates**: Dependency audit + secret scanning before every publish and release
- **Telemetry Sanitization**: Secrets stripped before any data leaves the system

### Telemetry & Metrics
- **Error Tracking**: Opt-in Sentry integration (`REPOLENS_TELEMETRY_ENABLED=true`)
- **Usage Metrics**: Documentation coverage, health scoring, staleness detection
- **Rate Limiting**: Token bucket algorithm for API calls (Notion: 3 req/s)

### Plugin System
- **Purpose**: Extend RepoLens with custom renderers, publishers, and lifecycle hooks
- **Loading**: Plugins declared in `.repolens.yml` `plugins` array (local paths or npm packages)
- **Registration**: ES module exporting `register()` → returns descriptor with `name`, `version`, optional `renderers`, `publishers`, `hooks`
- **Renderers**: Custom document types with `render(context)` + `title`; merged into document generation pipeline
- **Publishers**: Custom output targets with `publish(cfg, renderedPages)`; invoked alongside core publishers
- **Hooks**: `afterScan`, `afterRender`, `afterPublish` — chained in load order, error-isolated per plugin
- **Validation**: Strict descriptor validation at load time; graceful failure on missing/broken plugins

## Coding Conventions

### Module System
- **ES Modules only** (`type: "module"` in package.json)
- Use `import/export` syntax
- File imports require `.js` extension

### Dependencies
- **Runtime**: dotenv, fast-glob, js-yaml (built-in `fetch`; Node >= 18)
- **Optional**: @sentry/node (telemetry; CLI works when it is absent)
- **Dev**: vitest
- Mermaid CLI is not a dependency. Diagrams are Unicode
- Keep dependencies minimal - favor Node.js built-ins

### Error Handling
- Use logger utilities (`info`, `error`, `warn`) from `src/utils/logger.js`
- Exit with appropriate codes: `0` success, `1` errors, `2` validation failures
- Provide user-friendly error messages with actionable guidance

### Testing
- Framework: Vitest (`vitest run --no-watch --reporter=verbose`)
- Test files: `tests/*.test.js` and `tests/e2e/*.test.js`
- Mock file system operations using Vitest mocks
- Test config discovery, validation, rendering, branch detection, migration, security fuzzing
- Run: `npm test` (prints the current pass count)

### Configuration
- Config file: `.repolens.yml` (auto-discovered from cwd or parent directories)
- YAML format with js-yaml parser
- Schema version: `configVersion: 1` (for future migrations)
- Supported publishers: `notion`, `markdown`, `confluence`, `github_wiki`, `obsidian`
- Supported `outputs.pages` keys (schema v1 only): `system_overview`, `module_catalog`, `api_surface`, `arch_diff`, `route_map`, `system_map`, `executive_summary`, `business_domains`, `architecture_overview`, `data_flows`, `change_impact`, `developer_onboarding`
- The generator also emits `graphql_schema`, `type_graph`, `dependency_graph`, `architecture_drift`, `security_hotspots`, and `code_health`. Those keys are rejected inside `outputs.pages`. Filter generation with `documentation.sections` or `features`

### Async/Await
- Use async/await throughout (not callbacks or raw promises)
- Handle errors with try/catch blocks
- Propagate errors to CLI error handler

### File Operations
- Use `node:fs/promises` for async file operations
- Use `node:path` for cross-platform path handling
- Prefer `path.resolve()` and `path.join()` over string concatenation

### API Integration
- Notion API: Use retry logic from `src/utils/retry.js`
- Confluence API: Basic Auth (email:api_token), storage format content
- Rate limiting: Token bucket algorithm in `src/utils/rate-limit.js` (3 req/s default)
- Retry: Exponential backoff (3 retries) via `src/utils/retry.js`
- Environment variables: Load via dotenv, document in `.env.example`

## Publishing Workflow

1. **Scan**: Parse repository structure with fast-glob, extract metadata from package.json
2. **Render**: Generate Markdown documentation with Unicode architecture diagrams
3. **Publish**:
   - **Notion**: Create/update pages via Notion API
   - **Confluence**: Create/update pages via REST API v1 (storage format with code block handling)
   - **GitHub Wiki**: Clone wiki repo, write audience-grouped pages, push to `master` branch
   - **Markdown**: Snake_case files in `.repolens/` (also when `notion` is not listed)
   - **Obsidian**: Notes inside `obsidian.vault` / `obsidian.folder` when `obsidian` is listed
   - **Numbered files**: `00-` … `16-` in `documentation.output_dir` (default `.repolens/`) on every publish
4. **Notify**: Discord webhook, Slack when `SLACK_WEBHOOK_URL` is set, and custom JSON webhooks when `REPOLENS_WEBHOOK_URL` or `REPOLENS_WEBHOOK_URLS` is set (publish, drift, new cycles)
5. **Deliver**: Optionally post PR comments with diffs

## CI/CD Workflows

### Publish Documentation (`.github/workflows/repolens.yml`)
- **Trigger**: Push to `main`, plus `workflow_dispatch`. Not pull requests. Dependabot pushes do not receive secrets
- **Jobs**: `security`, `test` (Node 22), then `publish` (`needs` both). The publish job uses `contents: write` because wiki pushes use that token
- **Install**: `npm ci` against the committed lockfile
- **Run**: `node bin/repolens.js publish` (this repository's own workflow uses local code)
- **Env**: Notion, Confluence, Discord, Slack, custom webhook, and AI secrets from GitHub Actions secrets

### Tests (`.github/workflows/test.yml`)
- **Trigger**: Pull requests, and pushes to every branch. `repolens.yml` also runs the suite on `main` before publish
- **Install**: `npm ci`
- **Node**: 18, 20, and 22. Node 18 runs `scripts/node18-runtime.js` because Vitest 5's rolldown import of `util.styleText` does not start on Node 18. The full suite runs on Node 20 and 22. `engines` stays `>=18`

### Gallery (`.github/workflows/gallery.yml`)
- **Trigger**: Weekly schedule (Monday 06:17 UTC) and `workflow_dispatch`. Not pull requests. The jobs run only on `main`, so a branch dispatch does not replace the live site
- **Run**: `node gallery/build.mjs` after `npm ci`. AI stays off. No publisher secrets
- **Clones**: Cached under `gallery/.cache/repos`. A failed clone, license check, or scan is skipped
- **Pages**: Each repo gets `/<slug>/` (documents), `/<slug>/explained/` ("<name> architecture explained", JSON-LD SoftwareSourceCode), `/<slug>/score/` (badge snippet), plus `badge.json` and `badge.svg`. Site root includes `sitemap.xml`, `robots.txt`, `llms.txt`, and `llms-full.txt`. Flat Material, square corners, no card containers
- **Deploy**: Uploads `gallery/dist` and deploys with GitHub Pages to `https://chapibunny.github.io/repolens/`
- **Pages setting**: A maintainer must set Settings → Pages → Source to GitHub Actions once. The workflow token cannot do that
- **Package**: `gallery/` is not in the npm `files` list

### Release (`release.yml`)
- **Trigger**: Push of `v*` tags. That tag is what publishes to npm. Do not publish by hand from a feature branch
- **Jobs**: Security audit, then release (test, pack, GitHub Release, `npm publish --provenance`)
- **Install**: `npm ci`
- **npm Publish**: Uses `NODE_AUTH_TOKEN` from `NPM_TOKEN` secret
- **Lockfile**: Regenerate with npm 11 (`npx npm@11 install`) when dependencies change. Do not delete `package-lock.json` in CI. npm 10's fresh resolve hits the Vitest 4.1 `edgesOut` crash and can omit Rolldown's Linux packages

`repolens init` scaffolds a user workflow named `.github/workflows/repolens.yml` that runs on push to `main` and on `pull_request`, with `contents: read` and `pull-requests: write`, and calls `npx @chappibunny/repolens@latest publish`. That file is not this repository's publish workflow.

## Git Integration

- Uses git CLI commands via child_process
- Diff generation: `git diff` for architecture changes
- Branch detection: Multi-source priority (GITHUB_REF_NAME, CI_COMMIT_REF_NAME, CIRCLE_BRANCH, git command)

## Best Practices

1. **Config Discovery**: Always support auto-discovery of `.repolens.yml` from cwd or parents
2. **Idempotent Operations**: Publishing should be safe to run multiple times
3. **Clear Logging**: Use logger for all user-facing messages with context
4. **Validation First**: Run validation (`doctor` command) before expensive operations
5. **Graceful Degradation**: Continue on non-critical failures and log warnings (AI fallback, partial publisher failure)
6. **Exit Codes**: 0 for success, 1 for errors, 2 for validation failures
7. **Performance Guardrails**: Warn at 10k files, fail at 50k files
8. **Branch Safety**: Default to safe behavior (publish all branches) with opt-in filtering
9. **Secret Safety**: Never log or embed secrets — use `src/utils/secrets.js` for detection
10. **CI Install**: Use `npm ci` with the committed lockfile

## Development Workflow

```bash
# Link locally for development
npm link

# Run tests
npm test

# Test installation
npm run pack:check
npm run test:install

# Test specific features
npm run test:notion
npm run init:test

# Release workflow (auto-publishes to npm via GitHub Actions)
npm run release:patch  # or minor or major
git push --follow-tags
```

## Common Patterns

### Config Loading
```javascript
import { loadConfig } from "./core/config.js";
const config = await loadConfig(configPath);
```

### Scanning Repository
```javascript
import { scanRepo } from "./core/scan.js";
const scanResult = await scanRepo(config);
// Returns: { filesCount, modules, api, pages, metadata }
```

### Publishing
```javascript
import { publishDocs } from "./publishers/index.js";
await publishDocs(docs, config);
```

### Branch Detection
```javascript
import { getCurrentBranch, shouldPublishToNotion } from "./utils/branch.js";
const branch = getCurrentBranch();
if (shouldPublishToNotion(branch, config)) {
  // Publish to Notion
}
```

### Discord Notifications
```javascript
import { sendDiscordNotification } from "./integrations/discord.js";
await sendDiscordNotification(webhookUrl, {
  repoName, branch, pagesPublished, coverage
});
```

### Telemetry
```javascript
import { initTelemetry, captureError, trackUsage } from "./utils/telemetry.js";
initTelemetry(); // Only activates if REPOLENS_TELEMETRY_ENABLED=true
```

## Environment Variables

### Required (for publishing)
- `NOTION_TOKEN` - Notion integration token
- `NOTION_PARENT_PAGE_ID` - Parent page for Notion docs

### Confluence (optional)
- `CONFLUENCE_URL` - Base URL (e.g., https://company.atlassian.net/wiki)
- `CONFLUENCE_EMAIL` - Atlassian account email
- `CONFLUENCE_API_TOKEN` - API token from Atlassian
- `CONFLUENCE_SPACE_KEY` - Target space key
- `CONFLUENCE_PARENT_PAGE_ID` - Parent page ID

### Discord (optional)
- `DISCORD_WEBHOOK_URL` - Webhook URL for notifications

### Slack (optional, opt-in)
- `SLACK_WEBHOOK_URL` - Incoming webhook (`https://hooks.slack.com/services/...`). Never log this value. `slack.events` in `.repolens.yml` selects `publish`, `drift`, and `cycles`

### Custom webhooks (optional, opt-in)
- `REPOLENS_WEBHOOK_URL` - One https URL. Never log this value
- `REPOLENS_WEBHOOK_URLS` - Extra https URLs, comma-separated. Never log these values
- `REPOLENS_OUTBOUND_WEBHOOK_SECRET` - HMAC for `X-Repolens-Signature-256`. Not `REPOLENS_WEBHOOK_SECRET`
- `webhooks.events` in `.repolens.yml` selects `publish`, `drift`, and `cycles`. `timeoutMs` is 1000 to 30000 (default 10000). `retries` is 0 to 3 (default 2). Schema `repolens.webhook.v1`. See docs/WEBHOOKS.md

### GitHub Wiki (optional)
- `GITHUB_TOKEN` - Personal access token or Actions token (requires repo scope)
- `REPOLENS_APP_ID`, `REPOLENS_WEBHOOK_SECRET`, `REPOLENS_APP_PRIVATE_KEY` or `REPOLENS_APP_PRIVATE_KEY_PATH` - only for `repolens app`. Not CI secrets. See docs/GITHUB_APP.md

### AI Enhancement (optional)
- `REPOLENS_AI_ENABLED` - Enable AI-powered sections (true/false)
- `REPOLENS_AI_PRESET` - Quick setup preset: `github`, `openai`, `anthropic`, `google` (overrides provider/baseUrl/model)
- `REPOLENS_AI_PROVIDER` - AI provider: `openai_compatible` (default), `anthropic`, `google`, `github`
- `REPOLENS_AI_API_KEY` - API key for AI provider (not needed for `github` provider)
- `REPOLENS_AI_BASE_URL` - API base URL (auto-set per provider; override for custom endpoints)
- `REPOLENS_AI_MODEL` - Model name (e.g., gpt-5-mini, gpt-4o-mini)
- `REPOLENS_AI_TEMPERATURE` - Generation temperature (only sent when explicitly set; omitted by default for GPT-5 compatibility)
- `REPOLENS_AI_MAX_TOKENS` - Max completion tokens per request (default: 4000)

### Telemetry (optional)
- `REPOLENS_TELEMETRY_ENABLED` - Enable Sentry error tracking (true/false)

## Avoid

- ❌ CommonJS (`require`, `module.exports`)
- ❌ Synchronous file operations (use async)
- ❌ Hardcoded paths (use config or auto-discovery)
- ❌ console.log (use logger utilities)
- ❌ Large dependencies (keep bundle small, ~4MB limit)
- ❌ Breaking changes to config schema without migration and `configVersion` bump
- ❌ Deleting `package-lock.json` in CI or replacing `npm ci` with a fresh `npm install`
- ❌ `npx @chappibunny/repolens@latest` in CI (use `node bin/repolens.js` for local code)

## Future Enhancements

### Planned
- Function-level symbol export analysis
- Test coverage integration (coverage % per module)
- Breaking change detection (export signature comparison)
- Cross-repository architecture analysis
- Slack notifications, custom webhooks
- Grounded AI explanations and Q&A (`repolens ask`, MCP ask tool), layered on the always-published map. A chat answer only covers what was asked, so the full map stays the baseline
- Interactive HTML output and ADR generation

### Shipped
- ~~Java and C# language support~~ ✅ Shipped in v1.17.0 (dependency graph, package / namespace cycles, code health; not Spring/ASP.NET patterns or a module map per Maven module / `.csproj`)
- ~~GitHub App webhook (`repolens app`)~~ ✅ Shipped in v1.16.0. Registration is still an owner step
- ~~MCP registry name `io.github.CHAPIBUNNY/repolens`~~ ✅ Shipped in v1.14.1
- ~~MCP server, GitHub Action, docs badge~~ ✅ Shipped in v1.14.0
- ~~Obsidian vault publisher~~ ✅ Shipped in v1.13.0
- ~~VS Code extension~~ ✅ On the Marketplace (`repolensdox.repolensdox`)
- ~~Complexity metrics & code health scoring~~ ✅ Shipped in v1.12.0
- ~~Security pattern detection (eval, XSS, SQL injection, CWE classification)~~ ✅ Shipped in v1.12.0
- ~~JSDoc/TSDoc extraction for API Surface enrichment~~ ✅ Shipped in v1.12.0
- ~~GPT-5 / o-series API compatibility (max_completion_tokens)~~ ✅ Shipped in v1.11.1
- ~~Smart URL parsing in wizard~~ ✅ Shipped in v1.11.0
- ~~Multi-language scan presets~~ ✅ Shipped in v1.11.0
- ~~Plugin system for custom renderers~~ ✅ Shipped in v0.9.0
- ~~GitHub Wiki publisher~~ ✅ Shipped in v1.1.0
- ~~Interactive configuration wizard~~ ✅ Shipped (now default for `repolens init`)
- ~~Watch mode for local development~~ ✅ Shipped
- ~~Generic domain defaults~~ ✅ Shipped in v1.4.0
- ~~Real import-based system map~~ ✅ Shipped in v1.4.0
- ~~Document caching~~ ✅ Shipped in v1.5.0
- ~~Structured AI output (JSON mode)~~ ✅ Shipped in v1.5.0
- ~~Multi-provider AI (Anthropic, Google, GitHub Models)~~ ✅ Shipped in v1.5.0
- ~~Monorepo workspace detection~~ ✅ Shipped in v1.5.0
- ~~CODEOWNERS integration~~ ✅ Shipped in v1.5.0
