```
    ██████╗ ███████╗██████╗  ██████╗ ██╗     ███████╗███╗   ██╗███████╗
    ██╔══██╗██╔════╝██╔══██╗██╔═══██╗██║     ██╔════╝████╗  ██║██╔════╝
    ██████╔╝█████╗  ██████╔╝██║   ██║██║     █████╗  ██╔██╗ ██║███████╗
    ██╔══██╗██╔══╝  ██╔═══╝ ██║   ██║██║     ██╔══╝  ██║╚██╗██║╚════██║
    ██║  ██║███████╗██║     ╚██████╔╝███████╗███████╗██║ ╚████║███████║
    ╚═╝  ╚═╝╚══════╝╚═╝      ╚═════╝ ╚══════╝╚══════╝╚═╝  ╚═══╝╚══════╝
                        Repository Intelligence CLI
```

[![npm version](https://img.shields.io/npm/v/@chappibunny/repolens)](https://www.npmjs.com/package/@chappibunny/repolens)
[![Tests](https://img.shields.io/github/actions/workflow/status/CHAPIBUNNY/repolens/test.yml?label=tests)](https://github.com/CHAPIBUNNY/repolens/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Live Gallery](https://img.shields.io/badge/Live_Gallery-26_real_repos-0B5FFF)](https://chapibunny.github.io/repolens/)

**Links:** [Live Gallery](https://chapibunny.github.io/repolens/) · [npm](https://www.npmjs.com/package/@chappibunny/repolens) · [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.CHAPIBUNNY/repolens) · [MCP Rush](https://mcprush.com/to/chapibunny-repolens-mcp?ref=badge) · [VS Code extension](https://marketplace.visualstudio.com/items?itemName=repolensdox.repolensdox) · [GitHub Action](action.yml)

**MCP quick install:** [Install in Cursor](https://cursor.com/install-mcp?name=repolens&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBjaGFwcGlidW5ueS9yZXBvbGVucyIsIm1jcCJdfQ%3D%3D) · [Install in VS Code](https://insiders.vscode.dev/redirect/mcp/install?name=repolens&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40chappibunny%2Frepolens%22%2C%22mcp%22%5D%7D)

> Stable as of v1.0. [API guarantees](docs/STABILITY.md) · [Security hardened](SECURITY.md) · version from [`package.json`](package.json)

RepoLens scans a repository with local static analysis and writes architecture docs: modules, routes, a dependency graph, and code health. It stays on your machine: deterministic, zero LLM tokens, no API keys, plus 9 MCP tools for Cursor, Claude, and VS Code.

![RepoLens setup on Express: init, publish, and ask](assets/terminal-setup.gif)

The recording is a real run of this CLI on [expressjs/express](https://github.com/expressjs/express): the interactive wizard, `publish`, and `ask` with graph citations.

## Quick start

Node.js 18 or newer. Always use the scoped package `@chappibunny/repolens`.

```bash
npx @chappibunny/repolens init
npx @chappibunny/repolens publish
npx @chappibunny/repolens ask "what does lib/express.js import"
```

`init` opens the wizard and can add Notion, Confluence, GitHub Wiki, and Obsidian. `init --quick` writes a Markdown-only config and chooses scan globs from the languages it finds. Numbered notes land in `.repolens/`. Preview the current repository with `npx @chappibunny/repolens demo`.

Publisher credentials, CI, and upgrades from v0.3.0 are in [ONBOARDING.md](docs/ONBOARDING.md), [ENVIRONMENT.md](docs/ENVIRONMENT.md), and [MIGRATION.md](docs/MIGRATION.md).

## What you get

| | |
|---|---|
| Local scan | Modules, routes, import graph, cycles, hubs, and code health. No model is required |
| 17 documents | Stakeholder summary through engineer catalogs. Route Map and GraphQL Schema skip when empty |
| `repolens ask` | Follow-up answers cited from the same graph. Deterministic by default |
| Publishers | Markdown, Notion, Confluence, GitHub Wiki, and Obsidian |
| Agents | MCP server with `get_system_overview`, `list_modules`, `get_api_surface`, `get_dependency_graph`, `get_architecture_diff`, `ask`, `analyze_cross_repo`, `validate_boundaries`, and `generate_docs` |
| CI | GitHub Action, sticky architecture comments, and a code-health badge |
| Cross-repo | `repolens cross-repo` compares local repositories from parsed manifests and graphs |
| Boundaries | `repolens boundaries` checks declared import rules against the dependency graph |

Import graphs and health scores cover JavaScript, TypeScript, Python, Go, Java, and C#. Other detected languages still get a module map. Details: [ARCHITECTURE.md](docs/ARCHITECTURE.md).

**[See it on real repos](https://chapibunny.github.io/repolens/)**: Express, FastAPI, Django, Gin, mdBook, and other public projects. **[Watch the demo video](https://www.loom.com/share/8e077624e69f41319fd93acbbe03871e)**.

<table>
<tr>
<td width="50%"><img src="assets/notion-screenshot.png" alt="Notion output" /></td>
<td width="50%"><img src="assets/confluence-screenshot.png" alt="Confluence output" /></td>
</tr>
<tr>
<td align="center"><em>Notion</em></td>
<td align="center"><em>Confluence</em></td>
</tr>
</table>

## MCP server

Cursor, Cline, Claude Desktop, Claude Code, and VS Code Copilot can call RepoLens over stdio. Deterministic mode does not use the network. Paths cannot leave the workspace root.

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/install-mcp?name=repolens&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBjaGFwcGlidW5ueS9yZXBvbGVucyIsIm1jcCJdfQ%3D%3D)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_MCP_Server-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=repolens&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40chappibunny%2Frepolens%22%2C%22mcp%22%5D%7D)

[![RepoLens MCP server](https://mcprush.com/badge/chapibunny-repolens-mcp/card.svg)](https://mcprush.com/to/chapibunny-repolens-mcp?ref=badge)
[![CHAPIBUNNY/repolens MCP server](https://glama.ai/mcp/servers/CHAPIBUNNY/repolens/badges/score.svg)](https://glama.ai/mcp/servers/CHAPIBUNNY/repolens)

```json
{
  "mcpServers": {
    "repolens": {
      "command": "npx",
      "args": ["-y", "@chappibunny/repolens", "mcp"]
    }
  }
}
```

Client configs, Cline, and the stale-npx note are in [MCP.md](docs/MCP.md). Agent install steps are in [llms-install.md](llms-install.md).

## GitHub Action

`action.yml` is the composite action **RepoLens Architecture Docs**. Pin `v1.22.0` after that tag and `@chappibunny/repolens@1.22.0` exist.

```yaml
- uses: CHAPIBUNNY/repolens@v1.22.0
  with:
    command: publish
    config: .repolens.yml
    node-version: "20"
    pr-comment: ${{ github.event_name == 'pull_request' && 'true' || 'false' }}
```

`command` can also be `demo`, `doctor`, `comment`, or `badge`. Full workflows, `devEngines` / `--force`, and fork pull request behavior are in [INSTALLATION.md](docs/INSTALLATION.md). The self-hosted check run is [GITHUB_APP.md](docs/GITHUB_APP.md).

## Add the badge to your repo

Generated Markdown includes this line unless `.repolens.yml` sets `branding: false` (or `branding.badge: false`):

```markdown
[![Docs by RepoLens](https://img.shields.io/badge/Docs%20by-RepoLens-0B5FFF)](https://github.com/CHAPIBUNNY/repolens) · [Examples](https://chapibunny.github.io/repolens/)
```

`repolens badge` prints shields.io code-health JSON. Hosting and the Action `command: badge` workflow are in [INSTALLATION.md](docs/INSTALLATION.md).

## Privacy

Telemetry is opt-in and off by default. `repolens ask` stays local unless you pass `--ai` with a provider key, and then it sends graph facts, not source. Report vulnerabilities to trades@rabitaitrades.com. See [TELEMETRY.md](docs/TELEMETRY.md), [ASK.md](docs/ASK.md), and [SECURITY.md](SECURITY.md).

## Documentation

| Guide | Description |
|---|---|
| [Installation](docs/INSTALLATION.md) | npm, CLI commands, exit codes, GitHub Action, badges |
| [Onboarding](docs/ONBOARDING.md) | Publishers, AI, Notion, Confluence, Wiki, Obsidian, Discord, Slack |
| [Configuration](docs/CONFIGURATION.md) | `.repolens.yml` schema and examples |
| [Environment](docs/ENVIRONMENT.md) | Env vars by publisher and feature |
| [Ask](docs/ASK.md) | `repolens ask`, JSON contract, opt-in comment lines |
| [MCP](docs/MCP.md) | stdio server for Cursor, Claude, VS Code, and Cline |
| [Cross-repo](docs/CROSS_REPO.md) | `repolens cross-repo` and MCP `analyze_cross_repo` |
| [Boundaries](docs/BOUNDARIES.md) | `repolens boundaries` and MCP `validate_boundaries` |
| [Webhooks](docs/WEBHOOKS.md) | Opt-in JSON POST notifications |
| [GitHub App](docs/GITHUB_APP.md) | Self-host the webhook, manifest, check run |
| [Architecture](docs/ARCHITECTURE.md) | Pipeline, languages, document types |
| [AI](docs/AI.md) | Optional providers and the structured-context policy |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Common issues and fixes |
| [Migration](docs/MIGRATION.md) | Upgrading from v0.3.0 or earlier |
| [Stability](docs/STABILITY.md) | API contract and semver guarantees |
| [Development](docs/DEVELOPMENT.md) | Setup, tests, and the release process |
| [Roadmap](docs/ROADMAP.md) | Shipped work and what is next |
| [Security](SECURITY.md) | Threat model, secret detection, validation |
| [Telemetry](docs/TELEMETRY.md) | Opt-in usage analytics |

CLI reference and exit codes live in [INSTALLATION.md](docs/INSTALLATION.md). Run `npx @chappibunny/repolens doctor` to validate a setup. Version history is in [CHANGELOG.md](CHANGELOG.md).

## Contributing

Install it, report issues, or pick a [`good first issue`](https://github.com/CHAPIBUNNY/repolens/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) (language import graphs, framework route parsers). See [CONTRIBUTING.md](CONTRIBUTING.md) and the [AI Policy](AI_POLICY.md). Feedback: `npx @chappibunny/repolens feedback`.

## License

MIT

## Support

- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [GitHub Issues](https://github.com/CHAPIBUNNY/repolens/issues)
- [GitHub Discussions](https://github.com/CHAPIBUNNY/repolens/discussions)
