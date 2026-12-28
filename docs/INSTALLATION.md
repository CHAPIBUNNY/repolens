# 📦 Installation

## Requirements

Node.js 18 or newer. The CLI uses the built-in `fetch` API.

`npx @chappibunny/repolens demo` previews the current repository. It picks scan globs from the languages it finds. If nothing matches, it exits 2. `npx @chappibunny/repolens` with no command prints help. `npx @chappibunny/repolens <command> --help` prints that command's flags. `npx @chappibunny/repolens ask "<question>"` answers from the dependency graph offline. `--json` prints the contract in [ASK.md](ASK.md). `npx @chappibunny/repolens cross-repo ../api ../web` compares local repositories. See [CROSS_REPO.md](CROSS_REPO.md). `npx @chappibunny/repolens boundaries` checks declared import rules. See [BOUNDARIES.md](BOUNDARIES.md).

Do not run bare `npx repolens`. An unrelated `repolens@0.0.1` placeholder package is on npm. Always use the scoped name `@chappibunny/repolens`.

If you installed globally with `npm install -g @chappibunny/repolens`, you can use the shorter `repolens <command>` form. Init's next-steps text uses that shorter form when the command on your PATH is the global install.

On npm versions that enforce `devEngines`, `npx` inside a repository with that field needs `--force`: `npx --force --yes @chappibunny/repolens demo`. `--ignore-engines` does not skip `devEngines`. Node 20's bundled npm does not enforce that field.

## Recommended: npm Registry

```bash
npm install @chappibunny/repolens
```

Installs from npm registry.

Or try instantly without installing: `npx @chappibunny/repolens demo`

## CLI commands

| Command | Description |
|---|---|
| `npx @chappibunny/repolens` | Show help. A bare invocation does not publish |
| `npx @chappibunny/repolens init` | Interactive wizard: publishers, AI, credentials |
| `npx @chappibunny/repolens init --quick` | Markdown-only setup. Globs follow the detected language |
| `npx @chappibunny/repolens init --help` | Flags for that command. Same pattern for every command below |
| `npx @chappibunny/repolens publish` | Scan, generate, and publish documentation |
| `npx @chappibunny/repolens publish --strict` | Exit 2 when a configured publisher is missing credentials |
| `npx @chappibunny/repolens demo` | Local preview with no API keys. Exits 2 when 0 files match |
| `npx @chappibunny/repolens doctor` | Validate your setup, including that scan globs match files |
| `npx @chappibunny/repolens watch` | Auto-regenerate docs on file changes. Exits 2 if `module_roots` are missing or `scan.include` matches no files |
| `npx @chappibunny/repolens migrate` | Upgrade from v0.3.0 workflows ([details](MIGRATION.md)) |
| `npx @chappibunny/repolens uninstall` | Remove all RepoLens files (config, docs, workflow) |
| `npx @chappibunny/repolens uninstall --force` | Remove without confirmation prompt |
| `npx @chappibunny/repolens feedback` | Send feedback to the team |
| `npx @chappibunny/repolens mcp` | Start the stdio MCP server (`repolens-mcp` is the same server) |
| `npx @chappibunny/repolens badge` | shields.io code-health JSON, SVG, or markdown. Exits 2 when nothing is scored |
| `npx @chappibunny/repolens comment --base <ref> --head <ref>` | Architecture diff (files, modules, dependencies, health delta, new hotspots). `--ai` adds grounded lines |
| `npx @chappibunny/repolens ask "<question>"` | Answer from the dependency graph with citations. `--json` for the VS Code contract. Deterministic by default |
| `npx @chappibunny/repolens cross-repo <paths...>` | Compare local repositories. See [CROSS_REPO.md](CROSS_REPO.md) |
| `npx @chappibunny/repolens boundaries` | Check declared import boundaries. `--json` prints schema `repolens.boundaries.v1`. `--fail` exits 2 on a violation. See [BOUNDARIES.md](BOUNDARIES.md) |
| `npx @chappibunny/repolens app` | Self-host the GitHub App webhook. `--manifest` prints the manifest |

### Exit codes

| Code | Meaning |
|---|---|
| `0` | Success, including a cancelled wizard or help with no other work |
| `1` | Runtime error, or an unknown command |
| `2` | Invalid flags, missing config, target directory not found, a failed `doctor` check (including 0 files matched), `demo` or `publish` scanned 0 files, `watch` has nothing to watch (missing `module_roots`, or `scan.include` matches no files), `badge` scored 0 source files, `comment` is missing a base or head ref, `ask` is missing a question or scanned 0 files, `cross-repo` has fewer than two paths, an unsafe path, or 0 files, `boundaries` scanned 0 files or `boundaries --fail` found a violation, `publish --strict` is missing publisher credentials, `app` is missing its id, webhook secret, or private key, or `feedback` has no terminal |

`--target` must already exist. A missing path exits 2 with `Target directory not found: <path>` before any scan. `repolens <command> --help` prints that command's flags. The ASCII banner is omitted when stdout is not a terminal or `CI` is set.

## Alternative Methods

<details>
<summary><b>Option B: GitHub Direct Install</b></summary>

Install from the latest GitHub commit:

```bash
npm install github:CHAPIBUNNY/repolens
```
</details>

<details>
<summary><b>Option C: Local Development</b></summary>

Clone and link for development:

```bash
git clone https://github.com/CHAPIBUNNY/repolens.git
cd repolens
npm link
```
</details>

<details>
<summary><b>Option D: GitHub Release Tarball</b></summary>

Install from a specific GitHub Release. The version segment is the release tag. For 1.22.0:

```bash
npm install https://github.com/CHAPIBUNNY/repolens/releases/download/v1.22.0/chappibunny-repolens-1.22.0.tgz
```

That URL exists only after the `v1.22.0` tag is published. Until then, install from npm or from the repository.

After install, `repolens mcp` and `repolens-mcp` start the stdio server. See [MCP.md](MCP.md).

### GitHub Action

Use the composite action from this repository once tag `v1.22.0` exists and `@chappibunny/repolens@1.22.0` is on npm. `publish`, `demo`, and `doctor` run that published package. `comment` and `badge` run scripts from the action checkout.

```yaml
name: Architecture docs
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
  pull-requests: write
jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@df4cb1c069e1874edd31b4311f1884172cec0e10 # v6.0.3
      - uses: CHAPIBUNNY/repolens@v1.22.0
        with:
          command: publish
          config: .repolens.yml
          node-version: "20"
          pr-comment: ${{ github.event_name == 'pull_request' && 'true' || 'false' }}
```

`command` is `publish`, `demo`, `doctor`, `comment`, or `badge`. On the `v1.22.0` tag, all five exist. `publish`, `demo`, and `doctor` run the published package. `comment` and `badge` run from the action checkout. Tag `v1.15.1` only has the first three. `pr-comment: false` skips the architecture diff comment.

Copy-paste the architecture comment. `fetch-depth: 0` is required. Fork pull requests skip the comment and write the job summary. The token needs `pull-requests: write` only for the comment; `contents: read` is for checkout.

```yaml
name: RepoLens architecture comment
on:
  pull_request:
permissions:
  contents: read
  pull-requests: write
jobs:
  architecture:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@df4cb1c069e1874edd31b4311f1884172cec0e10 # v6.0.3
        with:
          fetch-depth: 0
      - uses: CHAPIBUNNY/repolens@v1.22.0
        with:
          command: comment
```

`repolens app` is the self-hosted GitHub App. It is not a `command` input of this action. Setup is in [GITHUB_APP.md](GITHUB_APP.md).

`command: badge` writes `repolens-badge.json` and `repolens-badge.svg`. Set `badge-url` to the public HTTPS URL of the JSON (GitHub Pages or another host) so the job summary includes a shields.io snippet. Marketplace listing steps are in [RELEASE.md](RELEASE.md).
</details>

## GitHub Action

`action.yml` is a composite action named **RepoLens Architecture Docs**. `publish`, `demo`, and `doctor` run the published npm package (`npx --force --yes @chappibunny/repolens@1.22.0`). `comment` and `badge` run from the action checkout. Inputs are `command` (`publish`, `demo`, `doctor`, `comment`, or `badge`), `config`, `node-version`, `pr-comment`, `version`, `badge-out`, `badge-url`, and `badge-link`. The action passes `--force` so a repository `devEngines` pin does not stop `npx` on npm versions that enforce `devEngines`.

On `v1.15.2`, `pr-comment: true` runs the architecture diff from the action checkout and turns the published package's older short summary off. The diff lists modules, files, dependencies, the code-health delta, and new hotspots. It edits one sticky comment (`<!-- repolens:architecture-diff -->`) instead of adding a new comment each push. The footer is "Generated by RepoLens" and links to this repository and the [gallery](https://chapibunny.github.io/repolens/). Tag `v1.15.1` does not contain `command: comment`. Pin `v1.17.0` or a commit SHA in production.

`contents: read` is only so checkout can read the repository. The comment itself uses `GITHUB_TOKEN` with `pull-requests: write`. No personal access token. Fork pull requests cannot write comments with that token. RepoLens skips the comment and writes the same markdown to the job summary. A 403 is handled the same way. `fetch-depth: 0` is required so both the base and head commits are on disk.

`pr-comment: true` on `publish`, `demo`, or `doctor` (when the action ref contains this change) runs the same comment after the package and turns the package's older comment off, so the pull request still gets one comment.

The action is listed on the GitHub Marketplace only after a release is published with **Publish this Action to the GitHub Marketplace** checked. Those steps are in [RELEASE.md](RELEASE.md). The tag `v1.22.0` has to exist before `uses: CHAPIBUNNY/repolens@v1.22.0` resolves, and `@chappibunny/repolens@1.22.0` has to be on npm before `publish` can install it. `command: comment` and `command: badge` do not install that package.

## Docs badge

Generated Markdown includes this line unless `.repolens.yml` sets `branding: false` (or `branding.badge: false`). Add the same badge to a repository README:

```markdown
[![Docs by RepoLens](https://img.shields.io/badge/Docs%20by-RepoLens-0B5FFF)](https://github.com/CHAPIBUNNY/repolens) · [Examples](https://chapibunny.github.io/repolens/)
```

Generated docs also link to the [gallery](https://chapibunny.github.io/repolens/) after the badge.

## Code health badge

`repolens badge` scores JavaScript, TypeScript, Python, Go, Java, and C#, then prints a [shields.io endpoint](https://shields.io/badges/endpoint-badge) JSON document. The message is the average code-health score. It exits 2 when no source files were scored, and it does not print 100 for an empty tree.

```bash
npx @chappibunny/repolens badge
npx @chappibunny/repolens badge --format svg --out repolens-badge.svg
npx @chappibunny/repolens badge --format markdown --url https://USER.github.io/REPO/repolens-badge.json --link https://USER.github.io/REPO/
```

Host the JSON where shields.io can fetch it. The action writes both files without an npm publish:

```yaml
name: RepoLens badge
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  badge:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@df4cb1c069e1874edd31b4311f1884172cec0e10 # v6.0.3
      - uses: CHAPIBUNNY/repolens@v1.22.0
        with:
          command: badge
          badge-url: https://USER.github.io/REPO/repolens-badge.json
          badge-link: https://USER.github.io/REPO/
      - uses: actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f # v6.0.0
        with:
          name: repolens-badge
          path: |
            repolens-badge.json
            repolens-badge.svg
```

Commit `repolens-badge.json` to `gh-pages` (or any public HTTPS path) if you want a live shields.io badge. `badge-url` is that public URL. The job summary prints:

```markdown
[![code health](https://img.shields.io/endpoint?url=https%3A%2F%2FUSER.github.io%2FREPO%2Frepolens-badge.json&style=flat-square)](https://USER.github.io/REPO/)
```

Gallery repositories already publish this. Each one has a [score page](https://chapibunny.github.io/repolens/) with the snippet, `badge.json`, and a square SVG. The badge links back to that score page. An explained page titled "<repo> architecture explained" is indexed beside it (`sitemap.xml`, `robots.txt`, Open Graph, canonical URL, JSON-LD `SoftwareSourceCode`). `llms.txt` and `llms-full.txt` sit at the [site root](https://chapibunny.github.io/repolens/llms.txt) and in this repository.

Want to see the output before installing? [See it on real repos](https://chapibunny.github.io/repolens/).

> **Having install problems?** See [TROUBLESHOOTING.md](TROUBLESHOOTING.md) for solutions to common issues like `ENOTEMPTY`, `npm ci` failures, and stale versions.
