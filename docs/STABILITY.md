# RepoLens v1.0 Stability Contract

This document defines the **public API surface** of RepoLens v1.0. All interfaces described here are considered stable and will not change in backwards-incompatible ways until v2.0.

## Semantic Versioning

RepoLens follows semantic versioning (semver):

- **MAJOR** (2.0, 3.0, ...): Breaking changes to CLI, config schema, or plugin interface
- **MINOR** (1.1, 1.2, ...): New features, new commands, new config fields (backwards-compatible)
- **PATCH** (1.0.1, 1.0.2, ...): Bug fixes, documentation, performance improvements

## CLI Interface

### Commands

| Command | Status | Description |
|---------|--------|-------------|
| `init` | Stable | **Interactive wizard** — configure publishers, AI, credentials |
| `init --quick` | Stable | Markdown-only scaffolding. Globs follow the detected language |
| `doctor` | Stable | Validate repository setup |
| `publish` | Stable | Scan, generate, and publish documentation |
| `demo` | Stable | Generate local docs without API keys (quick preview) |
| `watch` | Stable | Watch for file changes and regenerate docs |
| `migrate` | Stable | Migrate legacy workflows to current format |
| `feedback` | Stable | Send feedback to the RepoLens team |
| `mcp` | Stable | Start the stdio MCP server. `repolens-mcp` is the same entry |
| `badge` | Stable | shields.io code-health JSON, SVG, or markdown. Ships in 1.15.2 |
| `comment` | Stable | Architecture diff between two refs. Posts one sticky pull request comment when `GITHUB_TOKEN` is set. Added in 1.15.2. `--ai` is opt-in and does not change the default body |
| `ask` | Stable | Answer a question from the dependency graph with citations. Added in 1.18.0. Deterministic unless `--ai` |
| `cross-repo` | Stable | Analyze two or more local repositories. Added in 1.21.0. `--json` prints schema `repolens.cross-repo.v1` |
| `boundaries` | Stable | Check declared import boundaries. Added in 1.22.0. `--json` prints schema `repolens.boundaries.v1`. `--fail` exits 2 on a violation |
| `app` | Stable | Self-host the GitHub App webhook. `--manifest` prints the manifest JSON. Added in 1.16.0 |
| `version` | Stable | Display version |
| `help` | Stable | Show usage information |

### Global Options

| Option | Short | Status | Description |
|--------|-------|--------|-------------|
| `--config <path>` | — | Stable | Path to `.repolens.yml` |
| `--target <path>` | n/a | Stable | Target repository path (init, doctor, migrate, demo, uninstall, badge, comment, ask, boundaries) |
| `--quick` | — | Stable | Skip interactive wizard for init. Markdown publisher only |
| `--strict` | — | Stable | `publish`: exit 2 when a configured publisher is missing credentials |
| `--dry-run` | — | Stable | Preview changes without applying (migrate) |
| `--force` | — | Stable | Skip confirmation prompts (migrate) |
| `--verbose` | — | Stable | Enable verbose logging |
| `--base <ref>` | — | Stable | `comment`: base commit or ref |
| `--head <ref>` | — | Stable | `comment`: head commit or ref |
| `--json` | n/a | Stable | `ask`: print `{question, answer, citations, mode}`. `cross-repo`: print schema `repolens.cross-repo.v1`. `boundaries`: print schema `repolens.boundaries.v1` |
| `--fail` | n/a | Stable | `boundaries`: exit 2 when any violation is present |
| `--deterministic` | — | Stable | `ask` and `comment`: do not call a model. `ask` default |
| `--ai` | — | Stable | `ask` and `comment`: use the configured model when AI is enabled |
| `--format <kind>` | — | Stable | `badge`: json (default), svg, markdown, or all |
| `--out <path>` | n/a | Stable | `badge`: write JSON or SVG to a file. `cross-repo` and `boundaries`: write the report to a file |
| `--url <url>` | — | Stable | `badge`: public URL of the JSON file |
| `--link <url>` | — | Stable | `badge`: page the badge links to |
| `--label <text>` | — | Stable | `badge`: shields.io label |
| `--port <n>` | — | Stable | `app`: listen port (default 8787) |
| `--host <address>` | — | Stable | `app`: listen address (default 127.0.0.1) |
| `--webhook-path <path>` | — | Stable | `app`: path GitHub posts to |
| `--manifest` | — | Stable | `app`: print the GitHub App manifest JSON and exit |
| `--version` | `-v` | Stable | Print version |
| `--help` | `-h` | Stable | Show help |

### Exit Codes

| Code | Meaning |
|------|---------|
| `0` | Success |
| `1` | Runtime error (scan failure, publish failure, etc.) |
| `2` | Validation error (invalid config, missing files, etc.) |

Unknown commands produce exit code `1`. Unknown flags, and missing values for `--config` or `--target`, produce exit code `2`. `repolens doctor` exits `2` when it finds a blocking setup problem, including a scan that matches 0 files. `demo` and `publish` exit `2` when 0 files are scanned and do not write empty docs. `watch` exits `2` when no `module_roots` directory exists and when `scan.include` matches no files. `publish --strict` exits `2` when publisher credentials are missing. `repolens app` exits `2` when `REPOLENS_APP_ID`, `REPOLENS_WEBHOOK_SECRET`, or the private key is missing. `--manifest` does not need them. `repolens ask` exits `2` when the question is missing or the scan matches 0 files. `repolens cross-repo` exits `2` when fewer than two repositories are given, a path is unsafe or missing, or every scan matches 0 files. `repolens boundaries` exits `2` when the scan matches 0 files, `--out` is unsafe, or `--fail` finds a violation. A `--target` path that does not exist exits `2` with `Target directory not found: <path>` before any scan. `repolens` with no command prints help and exits `0`. `repolens <command> --help` prints that command's flags. `--dry-run` applies to `migrate` only. `publish` does not accept it.

`--target` must already be a directory. RepoLens does not create it.

## Configuration Schema

### Schema Version

The config schema is locked at **version 1** (`configVersion: 1`). This field is **required**.

Future schema changes:
- **Additive** (new optional fields): Minor version bump, no `configVersion` change
- **Breaking** (field rename, type change, removal): Major version bump, `configVersion` increment

### Required Fields

```yaml
configVersion: 1          # number, must be 1

project:
  name: "My Project"      # string, required

publishers:               # string[], required, non-empty
  - markdown

scan:
  include:                # string[], required, non-empty
    - "src/**/*.{js,ts}"
  ignore:                 # string[], required
    - "node_modules"

outputs:
  pages:                  # object[], required, non-empty
    - key: system_overview  # must be a supported page key
      title: "System Overview"
```

### Optional Fields

| Field | Type | Description |
|-------|------|-------------|
| `project.docs_title_prefix` | string | Prefix for document titles |
| `plugins` | string[] | Plugin paths or package names |
| `module_roots` | string[] | Module root directories |
| `notion` | object | Notion publisher configuration |
| `notion.branches` | string[] | Branch filter for Notion publishing |
| `notion.includeBranchInTitle` | boolean | Include branch name in page titles |
| `confluence` | object | Confluence publisher configuration |
| `confluence.branches` | string[] | Branch filter for Confluence publishing |
| `github_wiki` | object | GitHub Wiki publisher configuration |
| `github_wiki.branches` | string[] | Branch filter for GitHub Wiki publishing |
| `github_wiki.sidebar` | boolean | Generate `_Sidebar.md` (default: `true`) |
| `github_wiki.footer` | boolean | Generate `_Footer.md` (default: `true`) |
| `obsidian` | object | Obsidian vault publisher configuration (local files, no network) |
| `obsidian.vault` | string | Vault path. Absolute, or relative to the repository |
| `obsidian.folder` | string | Folder inside the vault (default: `RepoLens/<project>`) |
| `obsidian.branches` | string[] | Branch filter for Obsidian publishing |
| `obsidian.index` | boolean | Write an index note (default: `true`) |
| `obsidian.frontmatter` | boolean | YAML frontmatter on each note (default: `true`) |
| `obsidian.wikilinks` | boolean | Wikilinks and title filenames (default: `true`). Inline links only, with bounded label and target lengths |
| `discord` | object | Discord notification configuration |
| `discord.enabled` | boolean | Enable/disable Discord notifications |
| `discord.notifyOn` | string | `"always"`, `"significant"`, or `"never"` |
| `discord.significantThreshold` | number | 0–100, coverage threshold |
| `discord.branches` | string[] | Branch filter for Discord |
| `slack` | object | Slack incoming-webhook notifications. Optional. Added in 1.19.0. Existing configs keep working |
| `slack.enabled` | boolean | `false` sends nothing. Otherwise on when `SLACK_WEBHOOK_URL` is set |
| `slack.notifyOn` | string | `"always"`, `"significant"`, or `"never"` |
| `slack.significantThreshold` | number | 0–100, coverage threshold for the publish event |
| `slack.branches` | string[] | Branch filter for Slack |
| `slack.events` | string[] | `"publish"`, `"drift"`, and/or `"cycles"`. Omitted means all three |
| `webhooks` | object | Generic JSON POST notifications. Optional. Added in 1.20.0. Existing configs keep working. The URL is not stored here |
| `webhooks.enabled` | boolean | `false` sends nothing. Otherwise on when `REPOLENS_WEBHOOK_URL` or `REPOLENS_WEBHOOK_URLS` is set |
| `webhooks.notifyOn` | string | `"always"`, `"significant"`, or `"never"` |
| `webhooks.significantThreshold` | number | 0 to 100, coverage threshold for the publish event |
| `webhooks.branches` | string[] | Branch filter |
| `webhooks.events` | string[] | `"publish"`, `"drift"`, and/or `"cycles"`. Omitted means all three |
| `webhooks.timeoutMs` | number | Integer 1000 to 30000. Per-attempt timeout. Default 10000 |
| `webhooks.retries` | number | Integer 0 to 3. Extra attempts after the first. Default 2 |
| `cross_repo` | object | Local repositories for `repolens cross-repo`. Optional. Added in 1.21.0. Existing configs keep working |
| `cross_repo.repositories` | string[] | Paths to local repository directories. Relative paths resolve from the config file |
| `boundaries` | object | Declared import layers and sensitive paths. Optional. Added in 1.22.0. Existing configs keep working |
| `boundaries.layers` | object[] | Named path groups. Optional `may_import` and `may_not_import` list other layer names |
| `boundaries.sensitive` | object[] | Sensitive paths and the `allowed_importers` that may import them |
| `features` | object | Feature flags (boolean values) |
| `branding` | boolean or object | Docs badge. Default on. `false` or `{ badge: false }` disables it |
| `ai` | object | AI configuration |
| `ai.enabled` | boolean | Enable AI-powered documentation |
| `ai.mode` | string | `"hybrid"`, `"full"`, or `"off"` |
| `ai.temperature` | number | 0–2, generation temperature (model-dependent; gpt-5-mini ignores it) |
| `ai.max_tokens` | number | >0, max completion tokens per request |
| `documentation` | object | Documentation output settings |
| `documentation.output_dir` | string | Output directory (default: `.repolens`) |
| `documentation.include_artifacts` | boolean | Include AI context artifacts |
| `documentation.sections` | string[] | Section filter |
| `domains` | object | Business domain mapping |

### Supported Page Keys

These are the only keys `outputs.pages` accepts on schema v1:

```
system_overview, module_catalog, api_surface, arch_diff,
route_map, system_map, executive_summary, business_domains,
architecture_overview, data_flows, change_impact, developer_onboarding
```

The generator also emits `graphql_schema`, `type_graph`, `dependency_graph`, `architecture_drift`, `security_hotspots`, and `code_health`. Those keys are published. Putting them in `outputs.pages` is a schema validation error until a future schema version. Which documents run is controlled by `documentation.sections` or `features`, not by `outputs.pages`. See [CONFIGURATION.md](CONFIGURATION.md).

### Domains Format

```yaml
domains:
  authentication:
    match: ["auth", "login", "session"]
    description: "User authentication and authorization"
  payments:
    match: ["payment", "billing", "stripe"]
    description: "Payment processing"
```

## Plugin Interface

### Contract

Plugins are ES modules that export a `register()` function:

```javascript
export function register() {
  return {
    name: "my-plugin",        // string, REQUIRED
    version: "1.0.0",         // string, optional (defaults to "0.0.0")
    renderers: { ... },       // optional
    publishers: { ... },      // optional
    hooks: { ... },           // optional
  };
}
```

### Renderers

```javascript
renderers: {
  my_document: {
    render(context) { return "# Markdown content"; },  // REQUIRED
    title: "My Document",                                // REQUIRED
  }
}
```

The `context` object contains: `scanResult`, `config`, `aiContext`, `moduleContext`, `flows`, `diffData`, `graphqlResult`, `tsResult`, `depGraph`, `driftResult`.

### Publishers

```javascript
publishers: {
  my_target: {
    publish(cfg, renderedPages) { /* ... */ },  // REQUIRED
  }
}
```

### Hooks

```javascript
hooks: {
  afterScan(scanResult) { return modifiedScanResult; },
  afterRender(documents) { return modifiedDocuments; },
  afterPublish(result) { return modifiedResult; },
}
```

**Hook behavior:**
- Hooks run **serially** in plugin load order
- If a hook returns a non-null/non-undefined value, it replaces the input for subsequent hooks
- If a hook returns `null` or `undefined`, the original value is preserved (no change)
- Hook errors are caught and logged — they do not crash the pipeline
- Renderer and publisher errors are caught and logged — they do not crash the pipeline

### Failure Modes

| Scenario | Behavior |
|----------|----------|
| Plugin module not found | Warning logged, plugin skipped |
| No `register()` export | Warning logged, plugin skipped |
| Invalid descriptor | Warning logged, plugin skipped |
| `register()` throws | Warning logged, plugin skipped |
| Hook throws | Warning logged, continues to next hook |
| Renderer throws | Warning logged, document skipped |
| Publisher throws | Warning logged, publish continues |

### Guaranteed Stability

- The `register()` return shape will not change in v1.x
- The `context` object passed to renderers will only gain new fields (never remove)
- Hook names (`afterScan`, `afterRender`, `afterPublish`) are frozen
- Plugin loading behavior (graceful skip on failure) is frozen

## Environment Variables

### Publishing

| Variable | Required For |
|----------|-------------|
| `NOTION_TOKEN` | Notion publishing |
| `NOTION_PARENT_PAGE_ID` | Notion publishing |
| `CONFLUENCE_URL` | Confluence publishing |
| `CONFLUENCE_EMAIL` | Confluence publishing |
| `CONFLUENCE_API_TOKEN` | Confluence publishing |
| `CONFLUENCE_SPACE_KEY` | Confluence publishing |
| `CONFLUENCE_PARENT_PAGE_ID` | Confluence nesting. `doctor` warns when it is unset. Publish still runs and creates pages at the space root |
| `DISCORD_WEBHOOK_URL` | Discord notifications |
| `SLACK_WEBHOOK_URL` | Slack incoming-webhook notifications (`publish`, architecture drift, new cycles). The value is never logged |
| `REPOLENS_WEBHOOK_URL` | One custom JSON webhook (`https`). The value is never logged. See [WEBHOOKS.md](WEBHOOKS.md) |
| `REPOLENS_WEBHOOK_URLS` | Extra custom webhook URLs, comma-separated. The values are never logged |
| `REPOLENS_OUTBOUND_WEBHOOK_SECRET` | HMAC secret for `X-Repolens-Signature-256`. Not `REPOLENS_WEBHOOK_SECRET` |

### AI

| Variable | Description |
|----------|-------------|
| `REPOLENS_AI_ENABLED` | `"true"` to enable AI features |
| `REPOLENS_AI_API_KEY` | API key for AI provider |
| `REPOLENS_AI_BASE_URL` | API base URL |
| `REPOLENS_AI_MODEL` | Model name |
| `REPOLENS_AI_PROVIDER` | Provider type |
| `REPOLENS_AI_TIMEOUT_MS` | Request timeout |

AI settings can also be set in `.repolens.yml` under `ai.*`. Environment variables take precedence over config file values.

### Telemetry

| Variable | Description |
|----------|-------------|
| `REPOLENS_TELEMETRY_ENABLED` | `"true"` to enable error tracking |
| `REPOLENS_SENTRY_DSN` | Custom Sentry DSN (optional) |
| `VERBOSE` | Enable verbose output (same as `--verbose` flag) |

## Output Guarantees

### Documentation Files

- `publish` writes the active document plan into `documentation.output_dir` (default: `.repolens/`) using numbered names from `00-executive-summary.md` through `16-code-health.md`
- The Markdown publisher also writes snake_case names (`executive_summary.md`, `architecture_diff.md`) into `.repolens/`. It runs when `markdown` is listed, and when `notion` is not listed
- The Obsidian publisher writes title-based notes inside the configured vault folder when `obsidian` is listed and `wikilinks` is on
- File format is standard Markdown with tables, headers, and code blocks. Diagrams are Unicode, not Mermaid
- Artifacts (if enabled) are written to `<output_dir>/artifacts/`

### Backwards Compatibility

- New page keys may be added in minor versions
- Existing page keys will not be removed or renamed in v1.x
- Document content format may improve (better formatting, more detail) but structural changes (heading hierarchy, section names) are stable
