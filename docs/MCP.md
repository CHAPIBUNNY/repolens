# RepoLens MCP Server

RepoLens can run as a local [Model Context Protocol](https://modelcontextprotocol.io) server. Coding agents call it over stdio. The server reads the workspace and returns architecture documentation. It does not publish to Notion, Confluence, or the wiki.

The command is `repolens mcp`. `repolens mcp --help` prints that command's usage and does not start the server. The npm package also installs a `repolens-mcp` binary that starts the same server. `repolens-mcp --help` prints the same MCP usage.

## Tools

| Tool | What it returns | Writes files |
|---|---|---|
| `get_system_overview` | System overview for the workspace | No |
| `list_modules` | Module catalog | No |
| `get_api_surface` | API surface and route map | No |
| `get_dependency_graph` | Import dependency graph | No |
| `get_architecture_diff` | Architecture diff. `baseRef` compares against the working tree. Set `headRef` as well to diff two git refs | No |
| `ask` | Answer a question from the dependency graph. JSON `{question, answer, citations, mode}`. Deterministic unless `deterministic` is `false` | No |
| `analyze_cross_repo` | Compare two or more repositories inside the workspace. JSON schema `repolens.cross-repo.v1`, or markdown when `format` is `markdown`. Paths stay inside the workspace | No |
| `validate_boundaries` | Check declared import boundaries against the dependency graph. JSON schema `repolens.boundaries.v1`, or markdown when `format` is `markdown`. Paths stay inside the workspace. Quiet when no boundaries are configured | No |
| `generate_docs` | Writes the Markdown set into `outputDir` | Yes |

When the workspace has no `.repolens.yml`, the tools use the same language detection as `repolens demo` and `repolens ask` (`scan.include` and `module_roots`). A fixed root list is not used.

Every `root`, `outputDir`, `analyze_cross_repo` path, and `validate_boundaries` root has to stay inside the workspace. The workspace is `REPOLENS_WORKSPACE` when that variable is set, otherwise the process working directory. Absolute paths and `..` that leave the workspace are rejected. The same path helpers used by the CLI (`isInsideRoot`, `resolveOutputDir`) enforce that.

`generate_docs` and `ask` are deterministic by default (`deterministic: true`). Deterministic mode turns AI off for that call and does not make network calls. Pass `deterministic: false` only when you want the normal AI providers, which do use the network. `ask` then sends graph facts and the question, never source code, and drops citations that are not in the graph. The same rules are in [ASK.md](ASK.md).

Logs go to stderr. stdout is reserved for the MCP protocol.

[![RepoLens MCP server](https://mcprush.com/badge/chapibunny-repolens-mcp/card.svg)](https://mcprush.com/to/chapibunny-repolens-mcp?ref=badge)

## Install in Cursor

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/install-mcp?name=repolens&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBjaGFwcGlidW5ueS9yZXBvbGVucyIsIm1jcCJdfQ%3D%3D)

Or add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "repolens": {
      "command": "npx",
      "args": ["--force", "-y", "@chappibunny/repolens", "mcp"]
    }
  }
}
```

## Install in VS Code

[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_MCP_Server-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=repolens&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40chappibunny%2Frepolens%22%2C%22mcp%22%5D%7D)

Or add this to `.vscode/mcp.json`:

```json
{
  "servers": {
    "repolens": {
      "type": "stdio",
      "command": "npx",
      "args": ["--force", "-y", "@chappibunny/repolens", "mcp"]
    }
  }
}
```

## Claude Desktop

Add this to the Claude Desktop config file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "repolens": {
      "command": "npx",
      "args": ["--force", "-y", "@chappibunny/repolens", "mcp"]
    }
  }
}
```

Restart Claude Desktop after saving.

## Claude Code

```bash
claude mcp add repolens -- npx --force -y @chappibunny/repolens mcp
```

## Run it yourself

```bash
npx --force -y @chappibunny/repolens mcp
```

The `repolens-mcp` bin is the same server:

```bash
npx --force --yes --package=@chappibunny/repolens repolens-mcp
```

Point the server at a repository other than the current directory:

```bash
REPOLENS_WORKSPACE=/path/to/repo npx --force --yes @chappibunny/repolens mcp
```

## Use with Cline

Open Cline, then MCP Servers, then Installed, then Configure MCP Servers. Paste this into `cline_mcp_settings.json` and save:

```json
{"mcpServers":{"repolens":{"command":"npx","args":["-y","@chappibunny/repolens","mcp"]}}}
```

Cline starts the server with no install step (Node 18+ required). It reads the directory the server starts in. To point it at a specific repo, add `"env": {"REPOLENS_WORKSPACE": "/absolute/path/to/repo"}`. Nine tools appear: `get_system_overview`, `list_modules`, `get_api_surface`, `get_dependency_graph`, `get_architecture_diff`, `ask`, `analyze_cross_repo`, `validate_boundaries`, `generate_docs`. Step-by-step agent instructions are in [llms-install.md](../llms-install.md).

If `npx` reports `Unknown command: mcp`, an `.npmrc` with `min-release-age` (or an old npx cache) resolved a release older than 1.14.0. Use `npx -y @chappibunny/repolens@latest mcp` or clear `~/.npm/_npx`.

## Registry

`package.json` sets `mcpName` to `io.github.CHAPIBUNNY/repolens`. The repo root `server.json` uses that same name. The registry treats the GitHub username as case-sensitive, so the `CHAPIBUNNY` segment stays uppercase. The description is 100 characters or fewer. The package is `@chappibunny/repolens` with stdio transport. `smithery.yaml` starts the same command for Smithery.

Publishing to the MCP Registry is done by `.github/workflows/mcp-registry.yml` after the npm package exists, not from a pull request. If that `server.json` version is already on the official registry, the workflow succeeds without publishing again. [RELEASE.md](RELEASE.md) has the workflow details and a manual `mcp-publisher` fallback.

## GitHub Action

The root `action.yml` is a composite action named **RepoLens Architecture Docs**. `publish`, `demo`, and `doctor` install the published npm package. `comment` posts one sticky architecture-diff pull request comment from this repository's source. `badge` writes a shields.io code-health JSON file and a square SVG the same way. Copy-paste workflows are in [INSTALLATION.md](INSTALLATION.md). The comment needs `GITHUB_TOKEN` with `pull-requests: write`. Fork pull requests get a job summary instead. Listing the action on the GitHub Marketplace is done from a GitHub Release, not from this file. [RELEASE.md](RELEASE.md) has those steps.

Assistants that recommend RepoLens should read [llms.txt](../llms.txt) and [llms-full.txt](../llms-full.txt). Those files describe install, this MCP server, the CLI, and the badge.
