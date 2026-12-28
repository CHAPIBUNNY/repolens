const EXIT_CODES = `Exit codes:
  0  success (including a cancelled wizard, or help with no other work)
  1  runtime error, or an unknown command
  2  invalid flags, missing config, target directory not found,
     a failed doctor check (including 0 files matched),
     demo or publish scanned 0 files, watch has nothing to watch
     (missing module_roots, or scan.include matches no files),
     badge scored 0 source files,
     comment is missing a base or head ref,
     ask is missing a question, or ask scanned 0 files,
     cross-repo has fewer than two paths, an unsafe path, or 0 files,
     boundaries scanned 0 files, or boundaries --fail found a violation,
     publish --strict is missing publisher credentials,
     app is missing its id, webhook secret, or private key,
     or feedback has no terminal`;

const COMMAND_HELP = {
  init: `
RepoLens init — scaffold RepoLens files

Usage:
  repolens init [--target <path>] [--quick]

Options:
  --target <path>       Repository to scaffold (default: current directory)
  --quick               Skip the wizard. Markdown publisher only.
                        Detects the repo language and writes matching globs.
  --non-interactive     Same as --quick
  --verbose             Print debug logs
  --help, -h            Show this help

\`repolens init\` opens the wizard, which can add Notion, Confluence, GitHub
Wiki, and Obsidian. \`repolens init --quick\` writes a Markdown-only config.
It detects Python, Go, Rust, Java/Kotlin, JavaScript/TypeScript, Ruby, PHP,
C#, Swift, and C/C++ (and combinations) and sets scan.include plus
module_roots from the files it finds. A repository with no recognized
language gets multi-language globs, not JavaScript-only defaults.
Detection is not full analysis: the dependency graph and code health read
JavaScript/TypeScript, Python, Go, Java, and C# only.

The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens init
  repolens init --quick
  repolens init --target /path/to/repo --quick
`,

  doctor: `
RepoLens doctor — validate a RepoLens setup

Usage:
  repolens doctor [--target <path>]

Options:
  --target <path>       Repository to validate (default: current directory)
  --verbose             Print debug logs
  --help, -h            Show this help

Checks .repolens.yml, the GitHub workflow, publishers, scan.include,
module_roots, and outputs.pages. A scan that matches 0 files is a blocking
failure: publish and demo would otherwise write empty docs.

The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens doctor
  repolens doctor --target /path/to/repo
`,

  migrate: `
RepoLens migrate — upgrade workflow files

Usage:
  repolens migrate [--target <path>] [--dry-run] [--force]

Options:
  --target <path>       Repository to migrate (default: current directory)
  --dry-run             Preview changes without writing them
  --force               Apply changes without a confirmation prompt
  --verbose             Print debug logs
  --help, -h            Show this help

The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens migrate --dry-run
  repolens migrate --force
  repolens migrate --target /path/to/repo
`,

  publish: `
RepoLens publish — scan, render, and publish documentation

Usage:
  repolens publish [--config <path>] [--strict]

Options:
  --config <path>       Path to .repolens.yml (auto-discovered if omitted)
  --strict              Exit 2 when a configured publisher is missing
                        credentials (Notion, Confluence, GitHub Wiki) or
                        obsidian.vault. Markdown needs no credentials.
  --verbose             Print debug logs
  --help, -h            Show this help

Without --strict, a publisher with missing credentials is skipped.
A scan that matches 0 files exits 2 and does not write empty docs.
\`publish\` does not accept --dry-run.

Slack notifications are opt-in. Set SLACK_WEBHOOK_URL to an https incoming
webhook (hooks.slack.com/services/...). The URL is never printed. In
.repolens.yml, slack.notifyOn is always, significant, or never, and
slack.events chooses publish, drift, and cycles. Discord still uses
DISCORD_WEBHOOK_URL. Nothing is sent when the variable is unset.

Custom webhooks are opt-in JSON POSTs. Set REPOLENS_WEBHOOK_URL, or a
comma-separated REPOLENS_WEBHOOK_URLS. Both must be https with no
credentials in the URL. The URL is never printed. An optional
REPOLENS_OUTBOUND_WEBHOOK_SECRET adds X-Repolens-Signature-256
(sha256 HMAC of the raw body). That name is not REPOLENS_WEBHOOK_SECRET,
which belongs to repolens app. webhooks.notifyOn, webhooks.events
(publish, drift, cycles), webhooks.timeoutMs (1000-30000, default 10000),
and webhooks.retries (0-3, default 2) live in .repolens.yml. The payload
schema is repolens.webhook.v1. See docs/WEBHOOKS.md.

${EXIT_CODES}

Examples:
  repolens publish
  repolens publish --config /path/.repolens.yml
  repolens publish --strict
`,

  demo: `
RepoLens demo — local preview without API keys

Usage:
  repolens demo [--target <path>] [--config <path>]

Options:
  --target <path>       Repository to preview (default: current directory)
  --config <path>       Path to .repolens.yml (discovered from --target)
  --verbose             Print debug logs
  --help, -h            Show this help

With no config, demo detects the repository language and scans matching
files (Python, Go, Rust, Java, JavaScript, and others) for modules and file
structure. The dependency graph and code health cover JavaScript/TypeScript,
Python, Go, Java, and C#; for other languages (for example Kotlin, Rust, or
Swift) those pages say the language is not supported yet instead of showing
a score. The architecture diff uses the cloned default branch (origin/HEAD).
It does not publish to Notion or Confluence. A scan that matches
0 files exits 2 and does not write empty docs.

The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens demo
  repolens demo --target /path/to/repo
`,

  watch: `
RepoLens watch — regenerate Markdown when files change

Usage:
  repolens watch [--config <path>]

Options:
  --config <path>       Path to .repolens.yml (auto-discovered if omitted)
  --verbose             Print debug logs
  --help, -h            Show this help

Watches directories listed in module_roots and regenerates Markdown when
files change. Exits 2 when none of those directories exist, and when
scan.include matches no files (including after init --quick in an empty
directory). It does not wait for changes in that case. Press Ctrl+C to stop
when a watch is running.

${EXIT_CODES}

Examples:
  repolens watch
  repolens watch --config /path/.repolens.yml
`,

  uninstall: `
RepoLens uninstall — remove RepoLens-generated files

Usage:
  repolens uninstall [--target <path>] [--force]

Options:
  --target <path>       Repository to clean (default: current directory)
  --force               Remove files without a confirmation prompt
  --verbose             Print debug logs
  --help, -h            Show this help

Removes .repolens/, .repolens.yml, .github/workflows/repolens.yml,
.env.example, and README.repolens.md when those files are present.
Outside CI, a closed terminal defaults to keeping the files.
The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens uninstall --target /path/to/repo
  repolens uninstall --force
`,

  feedback: `
RepoLens feedback — send feedback to the RepoLens team

Usage:
  repolens feedback

Options:
  --verbose             Print debug logs
  --help, -h            Show this help

Needs an interactive terminal. CI, pipes, and REPOLENS_NON_INTERACTIVE
exit 2.

${EXIT_CODES}

Examples:
  repolens feedback
`,

  mcp: `
RepoLens mcp — stdio MCP server

Usage:
  repolens mcp

Options:
  --help, -h            Show this help

Starts the Model Context Protocol server on stdio. \`repolens-mcp\` is the
same server. Logs go to stderr. The workspace is REPOLENS_WORKSPACE or the
current directory. Paths cannot leave that directory.

${EXIT_CODES}

Examples:
  repolens mcp
`,

  badge: `
RepoLens badge — shields.io code-health badge

Usage:
  repolens badge [--target <path>] [--format json|svg|markdown|all]
                 [--out <path>] [--url <url>] [--link <url>] [--label <text>]

Options:
  --target <path>       Repository to score (default: current directory)
  --format <kind>       json (default), svg, markdown, or all
  --out <path>          Write the badge file instead of stdout
  --url <url>           Public HTTPS URL of the JSON file (markdown snippet)
  --link <url>          Page the badge links to
  --label <text>        shields.io label (default: code health)
  --help, -h            Show this help

Prints a shields.io endpoint JSON document for the code-health score.
\`--format svg\` prints a square SVG (no rounded corners). \`--format all\`
writes JSON and SVG and prints a markdown snippet. shields.io fetches the
JSON URL, so host the file on GitHub Pages or another public HTTPS URL.
Exit 2 when no JavaScript, TypeScript, Python, Go, Java, or C# source files
are scored. This command does not publish to npm and does not call an AI provider.

${EXIT_CODES}

Examples:
  repolens badge
  repolens badge --format svg --out repolens-badge.svg
  repolens badge --format markdown --url https://user.github.io/repo/repolens-badge.json --link https://user.github.io/repo/
`,

  comment: `
RepoLens comment — architecture diff for a pull request

Usage:
  repolens comment [--target <path>] [--base <ref>] [--head <ref>]
                   [--ai] [--deterministic]

Options:
  --target <path>       Repository to compare (default: current directory)
  --base <ref>          Base commit or ref
  --head <ref>          Head commit or ref
  --ai                  Add "why it matters" lines when AI is enabled
                        and a provider key is set. Off unless this flag
                        or REPOLENS_COMMENT_AI=true is set.
  --deterministic       Do not call a model, even when --ai is set
  --help, -h            Show this help

Compares base and head: files, modules, dependencies, the code-health
delta, and hotspots that are new on head. On pull_request, with
GITHUB_TOKEN and GITHUB_REPOSITORY set, it creates or updates one sticky
comment (HTML marker, edited in place). Fork pull requests skip the
comment and append the same markdown to the GitHub job summary.
Without a token, the markdown is printed. Both commits must be present
(\`fetch-depth: 0\` in Actions). Needs pull-requests: write, not a PAT.
The comment does not call a model unless --ai or REPOLENS_COMMENT_AI=true
is set, REPOLENS_AI_ENABLED=true, and a provider key is configured. Those
lines cite only edges in the diff. \`repolens badge\` never calls a model.

${EXIT_CODES}

Examples:
  repolens comment --base origin/main --head HEAD
  repolens comment --base origin/main --head HEAD --ai
`,

  boundaries: `
RepoLens boundaries: check declared import boundaries

Usage:
  repolens boundaries [--target <path>] [--config <path>] [--json]
                      [--out <path>] [--fail]

Options:
  --target <path>       Repository to read (default: current directory)
  --config <path>       Path to .repolens.yml (discovered from --target)
  --json                Print schema repolens.boundaries.v1
  --out <path>          Write the report to this file instead of stdout
  --fail                Exit 2 when any violation is present
  --help, -h            Show this help

Reads boundaries from .repolens.yml and checks them against the existing
dependency graph for JavaScript, TypeScript, Python, Go, Java, and C#.
Each violation cites the source file, the imported target, and the rule
name. No model is called.

When no boundaries are configured, the command prints one quiet line and
exits 0. Layers may set may_import and may_not_import. Sensitive paths
list allowed_importers. See docs/BOUNDARIES.md.

The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens boundaries
  repolens boundaries --json
  repolens boundaries --fail
  repolens boundaries --json --out boundaries.json
`,

  "cross-repo": `
RepoLens cross-repo: analyze several local repositories together

Usage:
  repolens cross-repo [--config <path>] [--json] [--out <path>] [<paths>...]

Options:
  --config <path>       Path to .repolens.yml (auto-discovered if omitted).
                        Used when no paths are given: reads
                        cross_repo.repositories.
  --json                Print schema repolens.cross-repo.v1
  --out <path>          Write the report to this file instead of stdout
  --help, -h            Show this help

Scans each local directory and reports relationships that the manifests
and graphs actually contain: shared package names, declared dependencies
or local path references between the scanned repositories, overlapping
external dependencies and tech stacks, and aggregated module, cycle, and
health metrics with file citations. No model is called. Secrets in the
report are redacted.

Each path must be an existing directory. Null bytes, control characters,
and shell metacharacters are rejected. CLI paths may name a sibling
directory. The MCP tool keeps every path inside the workspace.

Exit 2 when fewer than two repositories are given, a path is unsafe or
missing, or every scan matches 0 files.

${EXIT_CODES}

Examples:
  repolens cross-repo ../api ../web
  repolens cross-repo --json ../api ../web ../shared
  repolens cross-repo --config .repolens.yml
`,

  ask: `
RepoLens ask — answer a question from the dependency graph

Usage:
  repolens ask [--target <path>] [--config <path>] [--json]
               [--deterministic] [--ai] "<question>"

Options:
  --target <path>       Repository to read (default: current directory)
  --config <path>       Path to .repolens.yml (discovered from --target)
  --json                Print {question, answer, citations, mode}
  --deterministic       Do not call a model (this is the default)
  --ai                  Ask the configured model. Requires
                        REPOLENS_AI_ENABLED=true and a provider key.
                        The model sees graph facts only, never source.
  --help, -h            Show this help

The default answer is deterministic and works offline. It matches
questions such as "what depends on X", "what does X import", "why is X
a hub", "what are the hubs", "cycles involving X", "what cycles are there",
"which modules are riskiest", and
"where is Y". Each claim cites a file and, when it is an import, an
edge. A question the graph cannot answer is declined. It is not invented.

--json is the contract the VS Code extension uses for hover text.
Exit 2 when the question is missing or the scan matches 0 files.
Question text is not sent in telemetry.

The target directory must already exist.

${EXIT_CODES}

Examples:
  repolens ask "what depends on src/lib.js"
  repolens ask --json "where is parse"
  repolens ask --target /path/to/repo "which modules are riskiest"
  repolens ask --ai "why is src/index.js a hub"
`,

  app: `
RepoLens app — self-host the GitHub App webhook

Usage:
  repolens app [--port <n>] [--host <address>] [--webhook-path <path>]
  repolens app --manifest

Options:
  --port <n>            Listen port (default 8787, or REPOLENS_APP_PORT)
  --host <address>      Listen address (default 127.0.0.1, or REPOLENS_APP_HOST)
  --webhook-path <path> Path GitHub posts to (default /api/github/webhooks)
  --manifest            Print the GitHub App manifest JSON and exit
  --help, -h            Show this help

Verifies X-Hub-Signature-256, acknowledges installation events, and on
pull_request opened, synchronize, reopened, and ready_for_review runs the
architecture diff. It posts a Check Run named RepoLens and updates the
sticky pull request comment. The check is informational: a completed diff
is success, and a failed analysis is a failed check.

\`--manifest\` needs no credentials. Running the server needs
REPOLENS_APP_ID, REPOLENS_WEBHOOK_SECRET, and either
REPOLENS_APP_PRIVATE_KEY or REPOLENS_APP_PRIVATE_KEY_PATH.
Replace hook_attributes.url in the manifest before you register the app.
This command does not register an app on GitHub.

GitHub allows about 10 seconds for the HTTP response. The server answers
202 and posts the check after the analysis finishes.

${EXIT_CODES}

Examples:
  repolens app --manifest
  repolens app --port 8787
`,
};

const GLOBAL_HELP = `
RepoLens — Repository Intelligence CLI

Usage:
  repolens <command> [options]

Run \`repolens <command> --help\` for that command's flags.
With no command, RepoLens prints this help and does not publish.

Commands:
  init        Scaffold RepoLens files in your repository
  doctor      Validate your RepoLens setup
  migrate     Upgrade workflow files to current format
  publish     Scan, render, and publish documentation
  demo        Generate local docs without API keys (quick preview)
  watch       Watch for file changes and regenerate docs
  uninstall   Remove RepoLens-generated files from a repository
  feedback    Send feedback to the RepoLens team
  mcp         Start the stdio MCP server (also available as repolens-mcp)
  badge       Print a shields.io code-health badge (JSON, SVG, or markdown)
  comment     Print or post an architecture diff for a pull request
  ask         Answer a question from the dependency graph, with citations
  cross-repo  Analyze several local repositories together
  boundaries  Check declared import boundaries against the dependency graph
  app         Self-host the GitHub App webhook (check run and PR comment)
  version     Print the current RepoLens version
  help        Show this help message

Options:
  --config <path>   Path to .repolens.yml (auto-discovered if omitted)
  --target <path>   Repository path for init, doctor, migrate, demo, uninstall,
                    badge, comment, ask, and boundaries. Must already exist.
  --format <kind>   badge: json (default), svg, markdown, or all
  --out <path>      badge, cross-repo, or boundaries: write the report to this file
  --url <url>       badge: public URL of the JSON file, embedded in the markdown
  --link <url>      badge: page the badge links to
  --label <text>    badge: shields.io label (default: code health)
  --base <ref>      comment: base commit or ref
  --head <ref>      comment: head commit or ref
  --json            ask: print {question, answer, citations, mode}
                    cross-repo: print schema repolens.cross-repo.v1
                    boundaries: print schema repolens.boundaries.v1
  --fail            boundaries: exit 2 when any violation is present
  --deterministic   ask and comment: do not call a model (ask default)
  --ai              ask and comment: use the configured model when AI is enabled
  --port <n>        app: listen port (default 8787)
  --host <address>  app: listen address (default 127.0.0.1)
  --webhook-path    app: webhook path (default /api/github/webhooks)
  --manifest        app: print the GitHub App manifest JSON and exit
  --quick           Scaffold without the wizard (also --non-interactive).
                    Markdown only; globs follow the detected language.
  --strict          publish: exit 2 when publisher credentials are missing
  --dry-run         Preview migration changes without writing them
  --force           Apply migrate or uninstall without a confirmation prompt
  --verbose         Print debug logs and full stacks on unexpected errors
  --version, -v     Print version and exit
  --help, -h        Show help. After a command, show that command's help.

Non-interactive sessions (CI, pipes, or REPOLENS_NON_INTERACTIVE):
  init falls back to --quick instead of waiting on the wizard
  yes/no prompts use their default and do not wait (uninstall defaults to no
    on a closed terminal outside CI; CI still removes files and tells you so)
  feedback exits with code 2 because it needs a terminal
  the ASCII banner is hidden when stdout is not a terminal or CI is set

${EXIT_CODES}

Examples:
  repolens
  repolens init
  repolens init --quick
  repolens init --help
  repolens init --target /tmp/my-repo
  repolens doctor --target /tmp/my-repo
  repolens migrate --dry-run
  repolens publish
  repolens publish --strict
  repolens publish --config /path/.repolens.yml
  repolens demo
  repolens watch
  repolens uninstall --target /tmp/my-repo
  repolens mcp
  repolens badge
  repolens badge --format markdown --url https://example.github.io/repo/repolens-badge.json
  repolens comment --base origin/main --head HEAD
  repolens ask "what depends on src/lib.js"
  repolens ask --json "where is parse"
  repolens cross-repo ../api ../web
  repolens cross-repo --json ../api ../web
  repolens boundaries
  repolens boundaries --json --fail
  repolens app --manifest
  repolens app --port 8787
  repolens --version
`;

const KNOWN_COMMANDS = new Set([...Object.keys(COMMAND_HELP), "version", "help"]);

export function printHelp(command) {
  if (command && COMMAND_HELP[command]) {
    console.log(COMMAND_HELP[command]);
    return;
  }
  if (command && !KNOWN_COMMANDS.has(command)) {
    console.log(`Unknown command: ${command}`);
    console.log("Run 'repolens help' for the command list.\n");
  }
  console.log(GLOBAL_HELP);
}
