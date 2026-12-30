# Changelog

All notable changes to RepoLens will be documented in this file.

## Unreleased

### Gallery

- Gallery HTML renders the Docs by RepoLens badge as a linked image. The Markdown badge on generated documents is unchanged for GitHub, Notion, Confluence, and Obsidian. Each gallery page shows the badge once in the footer.
- The gallery index writes Not scored, with a reason on the score and explained pages, when a snapshot has no code-health number. A missing score is no longer shown as a dash.
- Code health on a Rust tree says it was not scored. Import graphs still cover Rust. The empty health page does not tell the reader to fix `scan.include`.
- A mixed tree with JavaScript and Rust reports partial code-health coverage. The score covers the JavaScript files only.
- Gallery document pages no longer overflow sideways on a phone. Wide tables scroll inside the page.

## 1.22.1 (2026-12-30)

Rust import graph, TanStack Router routes, a Vue script scan fix, and honesty fixes from the 2026-12-30 gap test. `configVersion` stays 1. `ask --json` is still `{question, answer, citations, mode}`.

### Fixes

- `ask` answers about cycles, hubs, orphans, and risk name a partial language gap. A Kotlin repository with a few Java files is not told that the graph lists no cycles (#112).
- Onboarding does not treat `.API` as a file extension. `Identity.API` is not "Data models and schemas", and `Webhooks.API` is not React hooks (#112).
- A C# `*.API` module is an API module. The docs do not say HTTP routes were looked for and missed when route parsing does not read C# (#112).
- The demo scan line says Kotlin when the tree is `.kt` (#112).
- An empty code-health page on partial coverage does not tell the reader to fix `scan.include` (#112).
- Graph health is not scored when analyzed product files are below the badge share (#112).
- Review follow-up: `ask` risk rankings name a partial language gap even when some files were scored, Gradle `.gradle.kts` scripts do not label a Java tree as Kotlin, and a JavaScript helper beside Kotlin or Rust does not count as parsed HTTP routes (#112).

### Import graph

- Build an import graph for Rust. `mod` declarations and `use` paths through `crate::`, `self::`, `super::`, and workspace member crates link `.rs` files, and coverage notices list Rust as analyzed (#94).

### Route Map

- Show TanStack Router file routes and their source files for React, Solid and Vue. Pathless layouts are omitted from URLs, `$id` is shown as `:id`, and a splat as `*` (#104).
- Vue `<script>` extraction for TanStack Router uses a linear scan. Closing tags such as `</script >` are recognized, and template or style examples stay ignored (CodeQL `js/bad-tag-filter`, alert #21) (#111).

## 1.22.0 (2026-12-28)

Security boundary validation, dependency updates, and a docs pass. `configVersion` stays 1. `ask --json` is still `{question, answer, citations, mode}`.

### Security boundary validation

- `repolens boundaries` checks layers and sensitive paths declared in `.repolens.yml` against the existing dependency graph for JavaScript, TypeScript, Python, Go, Java, and C#. Each violation cites the source file, the imported target, and the rule name. The default output is Markdown. `--json` prints schema `repolens.boundaries.v1`. `--fail` exits 2 when any violation is present. `--out` writes the report to a file. No model is called.
- `boundaries` is optional on schema v1. Layers may set `may_import` and `may_not_import`. Sensitive groups list `allowed_importers`. Existing configs keep working.
- When no boundaries are configured, the command prints one quiet line and exits 0. Generated docs and the pull request comment stay silent.
- When boundaries are configured, Security Hotspots and `repolens comment` list the same violations.
- MCP tool `validate_boundaries` runs the same engine. Paths stay inside the workspace. `format` is `json` (default) or `markdown`. The tool is read-only and deterministic.
- Details are in [docs/BOUNDARIES.md](docs/BOUNDARIES.md).

### Dependencies

- `@sentry/node` 11.29.0 (optional).
- GitHub Actions: `softprops/action-gh-release` 3.1.1.

### Fixes

- Python framework detection reads declared runtime dependencies. A GitHub URL or a test-only `fastapi` extra no longer labels a library as FastAPI.
- `ask` answers Go file import questions from the package node, so `main.go` is not reported as having no imports.
- The code-health badge skips `tutorial/` the same way `demo` does, and both keep `docs_src/tutorial` documentation examples.
- `ask` and `cross-repo` health scores use the same JSDoc and security inputs as `demo` and `badge`.
- `ask` cycle answers mention type-only cycles even when runtime cycles exist.
- Scan language labels say TypeScript when the tree is `.ts`, and they do not list C from `CMakeLists.txt` alone.
- `Tools/changelog-authors` is not described as authentication.
- fzf-style `shell/`, `plugin/`, and `man/` folders stay visible in onboarding and `ask`. Go tests are listed next to Minitest when both exist.
- sqlmodel onboarding starts at the library package, not `docs_src`.
- Review follow-up: Go `ask` import answers use each file's own import list, badge scoring keeps Java package folders named `tutorial`, Maven manifests still label Java when sources sit below the language walk, and FastAPI detection accepts environment markers, direct references, and commented TOML headers.
- The unknown-command list now includes `cross-repo` and `boundaries`.
- A test-only Express `devDependency` no longer labels a library as an Express HTTP server. Runtime `dependencies`, `optionalDependencies`, and `peerDependencies` still do.
- `init --quick` adds `.` as a module root when source files sit at the repository root beside folders such as `doc/`.
- A test layer is described as automated tests and fixtures.
- A test module is not labeled an orchestrator.
- Boundary path normalization strips trailing slashes with a loop, not `/\/+$/`, so a long run of `/` stays linear (CodeQL `js/polynomial-redos`).

### Branding

- Replace the emerald aperture icon with the Concept 2 mark: a deep navy tile with a split cyan and white ring and grid glyphs. Updates `assets/logo-400.png`, `assets/Avatar.png`, `assets/logo.svg`, `assets/social-preview.png`, `gallery/assets/logo.png`, and `gallery/assets/favicon.ico` (16, 32, and 48 px). Discord notifications now use `assets/logo-400.png` as the webhook avatar.

### Docs

- Tightened the README landing page and added `assets/terminal-setup.gif`, a recording of `init`, `publish`, and `ask` on expressjs/express. CLI commands, exit codes, Action workflows, and badge hosting moved to `docs/INSTALLATION.md`. Cline setup moved to `docs/MCP.md`. Language coverage and document types moved to `docs/ARCHITECTURE.md`.
- Documented `repolens boundaries`, schema `repolens.boundaries.v1`, and MCP `validate_boundaries`.

## 1.21.0 (2026-12-21)

Cross-repository architecture analysis, dependency updates, and a docs pass. `configVersion` stays 1. `ask --json` is still `{question, answer, citations, mode}`.

### Cross-repository analysis

- `repolens cross-repo <paths...>` scans two or more local directories and reports shared package names, declared or path-based references between those repositories, overlapping dependencies and tech stacks, and aggregated module, cycle, and health metrics with file citations. The default output is Markdown. `--json` prints schema `repolens.cross-repo.v1`. `--out` writes the report to a file. No model is called.
- With no paths, the command reads `cross_repo.repositories` from `.repolens.yml`. That field is optional on schema v1. Existing configs keep working.
- Paths must be existing directories. Null bytes, control characters, and shell metacharacters are rejected. CLI paths may name a sibling directory. Secrets in the report are redacted.
- MCP tool `analyze_cross_repo` runs the same engine. Paths stay inside the workspace. `format` is `json` (default) or `markdown`. The tool is read-only and deterministic.
- Details are in [docs/CROSS_REPO.md](docs/CROSS_REPO.md).

### Dependencies

- `@modelcontextprotocol/sdk` 1.32.3.
- `js-yaml` 5.6.1.
- `tinyexec` 1.6.0 (dev).
- GitHub Actions: `actions/upload-pages-artifact` 5.0.1, `softprops/action-gh-release` 3.0.6, `actions/upload-artifact` 7.0.2. The doc-quality workflow uploads artifacts and does not download them, so there is no `actions/download-artifact` pin to keep in step. `upload-artifact` 7 still accepts `name`, `path`, and `if-no-files-found`.

## 1.20.3 (2026-12-17)

Honesty fixes from isomorphic-git/isomorphic-git. `configVersion` stays 1. `ask --json` is still `{question, answer, citations, mode}`.

### Fixes

- A side-effect import of a comment-only or JSDoc-only file (`import '../typedefs.js'`, including a file that only imports another such file, and `export {}` with typedefs) is a type-only edge. It is not a runtime architecture hub and is not flagged to consider splitting. Runtime hubs such as `utils/join`, `assertParameter`, and `FileSystem` stay in the hub table.
- `src/api` in a library with no HTTP routes is "Public library API" in the module catalog, architecture docs, the system map, and `repolens ask`. It is not "API route handlers" or "HTTP route handlers". Express, FastAPI, and Next.js API modules still get the HTTP route-handler description. A directory named `api` is an API route pattern only when a web framework or a detected HTTP route is present. A JavaScript `src/router` is unchanged.

## 1.20.2 (2026-12-16)

Follow-up fixes from the review of 1.20.1. `configVersion` stays 1. `ask --json` is still `{question, answer, citations, mode}`.

### Fixes

- The module-key fallback in `repolens ask` is only for `where is`. Import, dependent, hub, and cycle questions use file nodes. On a graph where `src/attr/a.py` imports `src/shared/b.py`, "what does src/attr import" no longer says `src/attr` has no imports, and "who imports src/shared" no longer says nothing imports `src/shared`. `where is src` still cites `src/attr` and `src/attrs`.
- The security scan's unscanned-language note includes C, C++, Swift, Scala, and Kotlin (`.kts`) as well as the languages already listed. A repository with `src/lib.cpp`, `src/Main.swift`, and one JavaScript file no longer reads as a clean JavaScript-only scan.
- Type-only and deferred cycle citations resolve each graph key to the node's file path, at any directory depth, and keep the extension. A cycle between root files `a.ts` and `b.ts` cites those files.

## 1.20.1 (2026-12-16)

Honesty fixes from the 16 Dec 2026 gap test of published 1.20.0. `configVersion` stays 1. `ask --json` is still `{question, answer, citations, mode}`.

### Fixes

- `repolens ask` "what cycles are there?" names type-only and deferred cycles. It does not answer with only "The dependency graph lists no cycles" when those exist. On TanStack/query `cc65113` that is 39 type-only cycles. On python-attrs/attrs `baf2e06` that is one deferred cycle, `src/attr/setters.py` and `src/attr/_make.py`.
- `where is src` cites packages under `src/` when the import graph was built (`src/attr`, `src/attrs`). On an unsupported language it still says the language is not supported.
- A JavaScript security scan that also saw other languages says the result does not cover those languages. komoot/photon `aa0312e` scanned one website script and now says Java and Python were not scanned.
- A Go package stays "Go library package" when testdata files are counted in that module. caddyserver/caddy `23ef0d1` `modules/caddyhttp` was "Application module" because PHP and JS testdata joined the parent folder.
- A `bin/` directory alone is not a command-line product. lineofflight/frankfurter `771ae96` is a Roda app with helper scripts in `bin/`. The generated docs no longer call it a CLI.
- A language with 3 or fewer files is not listed as a peer of a language with 40 or more. Photon's overview language row is Java. Two Python scripts and one JavaScript file in `website/` are not the product language.
- The empty TypeScript type graph no longer tells a repository with no `.ts` or `.tsx` files to fix `scan.include`.

### Hands-on

Published `@chappibunny/repolens@1.20.0`, then this tree, on the same shallow clones. Detail is in [gap-tests/2026-12-16.md](gap-tests/2026-12-16.md).

| Repo | SHA | After |
|------|-----|-------|
| TanStack/query | `cc65113` | `ask` names 39 type-only cycles |
| python-attrs/attrs | `baf2e06` | `ask` names the deferred cycle. `where is src` cites `src/attr` and `src/attrs` |
| caddyserver/caddy | `23ef0d1` | `modules/caddyhttp` is "Go library package" |
| komoot/photon | `aa0312e` | Language row is Java. Security says Java and Python were not scanned |
| lineofflight/frankfurter | `771ae96` | No command-line claim. Ruby is still unsupported for the import graph. Badge exits 2 |

## 1.20.0 (2026-12-14)

Opt-in custom JSON webhooks, dependency updates, and a docs correction for the AI token default. `configVersion` stays 1.

### Custom webhooks

- `REPOLENS_WEBHOOK_URL` and comma-separated `REPOLENS_WEBHOOK_URLS` opt in to a JSON POST (`https` only, no credentials in the URL). Nothing is sent when both are unset or `webhooks.enabled` is `false`. The URL is never logged. Error text that contains it is redacted before it is written. Redirects are not followed.
- Optional `webhooks` config on schema v1: `enabled`, `notifyOn` (`always`, `significant`, `never`), `significantThreshold`, `branches`, `events` (`publish`, `drift`, `cycles`), `timeoutMs` (integer 1000 to 30000, default 10000), and `retries` (integer 0 to 3, default 2). An omitted `events` list means all three. `retries` counts extra attempts after the first. Network errors, timeouts, and HTTP 408, 429, 500, 502, 503, and 504 are retried. Other 4xx responses are not. Existing configs keep working. `configVersion` stays 1. `webhooks.url` and `webhooks.secret` are rejected so the URL and secret are not stored in the file.
- On `repolens publish`, event selection matches Slack: `publish` uses the coverage threshold, `drift` sends architecture drift since the baseline (warning or critical when `notifyOn` is `significant`), and `cycles` sends when the cycle count rose.
- Optional HMAC-SHA256 of the raw body in `X-Repolens-Signature-256` (`sha256=<hex>`), from `REPOLENS_OUTBOUND_WEBHOOK_SECRET`. That variable is not `REPOLENS_WEBHOOK_SECRET`, which `repolens app` uses for GitHub's inbound signature. The payload schema is `repolens.webhook.v1` (`schemaVersion` 1). Receivers should verify the signature against the raw body.
- `repolens init` can write the `webhooks` block and the environment variables. `repolens doctor` reports how many URLs are set and whether they are signed, and does not print them. `repolens publish --help` documents the opt-in. The field list is in [docs/WEBHOOKS.md](docs/WEBHOOKS.md).

### Fixes

- A non-main Go package with no keyword label is "Go library package", including nested packages in a module that also has `cmd/` (grpc-go `balancer/rls`). It is not "Application module". `package main` under `cmd/` stays "Go command (package main)". A keyword such as "Shared utilities" still wins.
- A directory named `router` is an API route pattern only when the project is a web stack, same as `controllers`. grpc-go `internal/xds/httpfilter/router` is not listed as HTTP endpoints. A JavaScript `src/router` still is.
- `repolens doctor` no longer warns that `app/src/components/lib/hooks/store/pages` are missing when `module_roots` is already set and the scan matches files. Python, Go, and `packages/` layouts were getting that warning after a successful `init --quick`.
- `repolens init` points at `docs/AI.md`. The old link was `AI.md` at the repository root, which is not a file.

### Dependencies

- `@sentry/node` 11.27.0 (optional). Supersedes Dependabot #82, which proposed 11.24.0.
- `js-yaml` 5.6.0.
- `npm audit` and `npm audit --omit=dev` report no unwaived vulnerabilities. The `braces` and `picomatch` waivers in `scripts/audit-waivers.json` are unchanged: no patched release is published.

### Docs

- `REPOLENS_AI_MAX_TOKENS` defaults to 4000 when the environment variable and `ai.max_tokens` are both unset (`src/ai/provider.js`). [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) had said 2000.

### Hands-on

`node bin/repolens.js` on shallow clones. Wall time is `CI=1` `demo`. Detail is in [gap-tests/2026-12-14.md](gap-tests/2026-12-14.md).

| Repo | SHA | Result |
|------|-----|--------|
| vitejs/vite | `60244e1` | pnpm workspace, 83 packages. 87 modules, 1496 files, 50 cycles (46 type-only). `config.ts` and `build.ts` import each other. Demo total 4.8s. |
| django/django | `56b3b1b` | Python and JavaScript. 239 modules, 2976 files, 36 cycles (45 deferred). `django/core/checks/__init__.py` imports `async_checks`, which imports the package. Demo total 4.6s. |
| grpc/grpc-go | `29455c7` | Go. 270 modules, 1016 files, 1267 edges, 0 cycles. Hubs include `grpclog` (90) and the root package (88). Demo total 1.7s. Nested packages were "Application module" because `cmd/` made the repo a CLI. They are "Go library package" after this release. `internal/xds/httpfilter/router` is no longer an API route pattern. |

`ask --json` is still `{question, answer, citations, mode}`. `doctor` exits 2 with no config and passes after `init --quick`. `publish --config` completed with no webhook sent.

## 1.19.2 (2026-12-09)

Follow-up fixes from the review of 1.19.1. `configVersion` stays 1.

### Fixes

- A product module's fan-in ignores test files by path, not only by module key. `src/a/helper.test.js` lives in module `src/a`, and three such files no longer label another module "Shared infrastructure".
- Django, FastAPI, and Flask count as web stacks, so a `controllers` or `handlers` directory keeps the API route pattern. Go with no web framework still does not.
- A matching user domain hint wins over the Go library "Core Source" label. The Go label is the fallback when no hint matches.
- On an unsupported language, `repolens ask` searches scanned modules before it says nothing matches. `where is src` cites `src` and still says the import graph was not built.

## 1.19.1 (2026-12-09)

Accuracy fixes from the 9 Dec 2026 gap test of published 1.19.0.

### Fixes

- Nested packages in a Go library are "Go library package", not "Application module". A `package main` under `internal/` that is not `internal/cmd` does not make the repository a CLI. uber-go/zap `4892335` has `internal/readme/readme.go`, which generates the README. 1.19.0 called the repo a command-line interface and pointed onboarding at that file. zapcore (21 files), buffer, and zaptest are library packages, and onboarding says Library: callers import the package. A real `cmd/` or `internal/cmd` program is still a Go command.
- Express-style routes inside a template literal that contains `${...}` are not listed as endpoints. The captured text is source (`/oauth-protected-resource${rsPath === `), not a URL. TypeScript type tests (`*.test-d.ts`, `*.spec-d.ts`) are test files, so example routes in them are not the API. On honojs/middleware `f8b3d23`, the API surface is `GET /oauth-authorization-server`. 1.19.0 also listed `GET /hello` from `packages/zod-openapi/src/index.test-d.ts` and the broken template path.
- Fixture tokens in a `mocks.ts` / `mock.ts` / `*.mock.ts` module are not high-severity hardcoded secrets. The same middleware repo reported 21 high findings, all `refresh_token` and `access_token` values in `packages/oauth-providers/mocks.ts`. It now reports 3 low findings. A real `password: "..."` in product code is still high.
- "Next.js App Router" is reported only when Next.js is detected. A `controllers` or `handlers` directory is an API route pattern only for a web stack (JavaScript, TypeScript, or a detected web framework). jesseduffield/lazygit `b7ffecd` is a Go TUI. 1.19.0 described `pkg/app` as the Next.js App Router and `pkg/gui/controllers` as HTTP endpoints. An `api/` or `routes/` directory is unchanged.
- `repolens ask` does not say an unsupported language has no cycles, no hubs, or no orphan files. casey/just `ef763da` (Rust, 158 product files) answers that Rust is not supported for import analysis. A repository whose graph was built and has no cycles still says so.
- The system map does not strip a dotted directory name as if it were a file extension. `src/MediatR.Contracts` was absorbing edges that belong to `src/MediatR`, and the import total was labeled as modules. jbogard/MediatR `1fad4c7` now shows `MediatR` imported by 3 modules (178 imports). `MediatR.Contracts` stays a separate module.
- A product module imported only by test modules is not "Shared infrastructure". pallets/click `08b803c` listed `src/click` as imported by 5 modules. Those 5 modules are its tests.
- MCP tools on a repository with no `.repolens.yml` use the same language detection as `repolens demo` and `repolens ask`, including module roots. 1.19.0 used a fixed root list, so click's `tests/` was one module in MCP and five modules in `demo`.

### Hands-on

Published `@chappibunny/repolens@1.19.0`, then this tree, on the same shallow clones. Wall times are `CI=1` `demo` (scan / render / demo phase total).

| Repo | SHA | 1.19.0 | After |
|------|-----|--------|-------|
| honojs/middleware | `f8b3d23` | 46 modules, 329 files, 182 edges, 0 cycles. API had 3 routes including a type test and a template fragment. 21 high security findings. Demo 910ms (total 1.8s). | 1 API route (`GET /oauth-authorization-server`). 3 low security findings. Demo 1.2s (total 2.2s). |
| pallets/click | `08b803c` | `src/click` "Application module · Shared infrastructure (imported by 5 modules)". 77 files, 139 edges, 1 cycle (`_compat.py` ↔ `_winconsole.py`). Demo 250ms (total 478ms). | `src/click` is "Application module" with no test-importer hub role. Demo 368ms (total 709ms). |
| jesseduffield/lazygit | `b7ffecd` | 91 modules, 1457 files, 378 Go package edges, 0 cycles. Patterns included Next.js App Router and API route pattern. Demo 810ms (total 1.5s). | Those two patterns are gone. CLI, shared utilities, integration adapters, tests, and an acyclic graph remain. Demo 1.4s (total 2.6s). |
| uber-go/zap | `4892335` | 19 modules, 142 files, 65 non-test Go files, 30 package edges, 0 cycles. zapcore "Application module". Type: command-line interface. Entry point `internal/readme/readme.go`. Demo 233ms (total 441ms). | zapcore, buffer, zaptest are "Go library package". Type: Library. No `package main` entry point. `internal/readme` is "Go command (package main)". Demo 274ms (total 518ms). |
| jbogard/MediatR | `1fad4c7` | 5 modules, 121 files, 333 edges, 2 namespace cycles. System map: MediatR.Contracts imported by 178 modules. Demo 357ms (total 684ms). | System map: MediatR imported by 3 modules (178 imports). Demo 453ms (total 879ms). |
| casey/just | `ef763da` | 6 modules, 278 files. Graph, health, and security say Rust is unsupported. `ask` "what cycles are there?" answered "The dependency graph lists no cycles." Install step is `cargo build`. Demo 124ms (total 209ms). | `ask` names Rust as unsupported and says that is not a claim of no cycles or hubs. Demo 253ms (total 401ms). |

## 1.19.0 (2026-12-07)

Opt-in Slack incoming-webhook notifications, a Python `__main__` import fix, and dependency updates.

### Slack notifications

- `SLACK_WEBHOOK_URL` opts in to a Slack incoming webhook (`https://hooks.slack.com/services/...`). Nothing is sent when the variable is unset or `slack.enabled` is `false`. The URL is never logged. Error text that contains it is redacted before it is written.
- Optional `slack` config on schema v1: `enabled`, `notifyOn` (`always`, `significant`, `never`), `significantThreshold`, `branches`, and `events` (`publish`, `drift`, `cycles`). An omitted `events` list means all three. Existing configs keep working. `configVersion` stays 1.
- On `repolens publish`, `publish` uses the same coverage threshold as Discord. `drift` sends architecture drift since the baseline (warning or critical when `notifyOn` is `significant`). `cycles` sends when the cycle count rose above that baseline.
- `repolens init` can write the Slack block and `SLACK_WEBHOOK_URL`. `repolens doctor` checks the variable and does not print it. `repolens publish --help` documents the opt-in.

### Fixes

- Python imports under `if __name__ == "__main__":` are deferred. They run only when the file is executed as a script, so a cycle that closes only through that block is listed with the deferred cycles and is not counted. On Textualize/rich, `palette.py` and `repr.py` import other rich modules only inside that guard. Those edges were counted, and the graph reported 50 circular dependencies. It now reports 0 load-time cycles, 49 deferred cycles, and 517 import edges (was 579).
- `repolens ask` matches "what cycles are there?" (and the other no-subject cycle phrases) and "what are the hubs?".

### Dependencies

- `actions/setup-node` 7.2.0 (`8fccf15`). Supersedes Dependabot #75.
- `softprops/action-gh-release` 3.0.5 (`88b7839`). Supersedes Dependabot #76.
- `@sentry/node` 11.23.0. Dependabot #77 proposed 11.22.0.
- `minimatch` 11.0.10, forced with an override. Supersedes Dependabot #78 and fixes Dependabot alert #34.
- `cross-spawn` 7.1.2 (kept below 8). `npm audit` reported a critical advisory on 7.0.0–7.1.0, reachable through `@modelcontextprotocol/sdk`.
- `dotenv` 18.0.10, `js-yaml` 5.5.1, `tinyexec` 1.5.1.
- `npm audit` and `npm audit --omit=dev` report no vulnerabilities.

### Hands-on

- `init --quick`, `doctor`, `demo`, `publish`, and `ask --json` on fastify/fastify (JavaScript), Textualize/rich (Python), and uber-go/zap (Go). Language detection matched. Non-test Go file counts matched the module catalog (zapcore 21, zap 16). fastify `lib/` was 31 files. rich's `rich/` package was 100 Python files (77 plus `_unicode_data` 23). Hubs such as `lib/symbols` (21 importers), `rich/console.py` (37), and `go.uber.org/zap/zapcore` (22) lined up with the source. fastify and zap reported no cycles. `publish` on fastify finished in under a second (scan 53ms, total 439ms).

## 1.18.1 (2026-11-30)

The update check no longer recommends installing an older release, and the MCP registry workflow skips a version that is already published.

### Fixes

- The npm update check no longer tells you to install `@latest` when the version you are running is the same as or newer than the known latest. `~/.repolens-update-check.json` is shared by every install and is reused for 24 hours. It used to print `Update Available` from the stored `isOutdated` flag alone, so `1.18.0` could report `Latest: 1.17.5` and suggest a downgrade after an earlier version had cached that release. The running version is compared with the cached latest, and with the version npm returns when the cache is stale. The notice still appears when the running version is actually older.

- The MCP registry workflow keeps both the `release: published` and "RepoLens Release" `workflow_run` triggers, and no longer fails when they both run for the same version. It first queries `https://registry.modelcontextprotocol.io/v0.1/servers/{name}/versions/{version}`. A matching published version is skipped with a success log. GitHub OIDC login and `mcp-publisher publish` run only when that version is missing, after waiting for the npm package to be visible. A real publish failure still fails the job.

## 1.18.0 (2026-11-30)

Grounded questions against the dependency graph, a fix for Go doc comments that look like `package main`, and dependency updates.

### Grounded Q&A

- `repolens ask "<question>"` answers from modules, import edges, cycles, hubs, orphans, and health scores, and cites the file and edge. Deterministic by default, including when `REPOLENS_AI_ENABLED` is already set. `--ai` uses the existing provider only when AI is enabled and a key is configured. The model receives graph facts, never source code. Citations that are not in the graph are dropped, and sentences that cite nothing kept are removed. A question the graph cannot answer is declined.
- `repolens ask --json` prints `{question, answer, citations, mode}`. That is the contract for editor hover text. VS Code hover explanations ship in CHAPIBUNNY/repolens-vscode as a follow-up. The hover UI is not in this package. See [docs/ASK.md](docs/ASK.md).
- MCP tool `ask` uses the same engine. It stays deterministic unless the call sets `deterministic: false`.
- `repolens comment` can add "why it matters" and a suggested fix for a new cycle, a new hub, or a coupling change. Those lines are generated only with `--ai` or `REPOLENS_COMMENT_AI=true`, plus `REPOLENS_AI_ENABLED=true` and a provider key, and each one cites an edge from the diff. Without that opt-in the comment is unchanged and does not call a model. `repolens badge` still never calls a model.
- Telemetry for `ask` records the command, mode, and citation count. It does not send the question or the answer.

### Fixes

- Go `package` clauses inside comments and strings are ignored. gin's `doc.go` has an indented `package main` example in a block comment before `package gin`, and the root module was labeled "Go command (package main)". A real `package main` program and a leading license block comment still resolve to the real clause.

### Dependencies

- `@sentry/node` 11.20.0 (Dependabot #70 proposed 11.17.0; 11.20.0 is the current release)
- `tinyexec` 1.4.0 (Dependabot #69)
- `vitest` 5.1.2

### Docs

- Badge help listed JavaScript, TypeScript, Python, and Go as the scored languages. The scorer also includes Java and C#.
- [MIGRATION.md](docs/MIGRATION.md) called the architecture comment and badge unreleased (they shipped in 1.15.2) and described the 1.17.4 Go package work as 1.17.5.
- The README said Go package directories were still unreleased on 1.17.5.
- [ARCHITECTURE.md](docs/ARCHITECTURE.md) file counts for `src/core` (9), `src/analyzers` (20), and `src/utils` (25) matched the tree, and `src/ask/` is listed. [STABILITY.md](docs/STABILITY.md) listed `--target` for init, doctor, and migrate only; demo, uninstall, badge, comment, and ask use it too.
- Two `Unreleased` blocks left between 1.15.0 and 1.14.3 in this file were filed under 1.14.1 (release publish skip) and 1.14.2 (VS Code badge and social preview).

## 1.17.5 (2026-11-25)

Accuracy fixes from the 25 Nov 2026 gap test. Confirmed on published 1.17.4 against colinhacks/zod `d40c329`, fastapi/full-stack-fastapi-template `77e550a`, square/retrofit `6b82cb5`, and sinatra/sinatra `2e3f791`. spf13/cobra `adbc881` was re-checked and left unchanged.

### Upgrade notes

- **Workspace packages include exact paths.** `workspaces: ["frontend", "packages/*"]` lists `frontend` itself. It used to look for packages inside `frontend/` and report one package.
- **Frameworks, test runners, and build tools come from workspace manifests.** A uv member `backend/pyproject.toml` and a workspace `frontend/package.json` count. `@playwright/test` is Playwright.
- **`packageManager` chooses the install command.** `nub@0.8.3` stays `nub install` when `pnpm-lock.yaml` is also present. The monorepo label follows that tool (nub, bun, pnpm, yarn) instead of always saying npm/yarn.
- **An Astro `website/` is a documentation site**, same as Docusaurus and VitePress. Its JavaScript is not a product language, not a code-health or import-graph input, and not a high-severity security finding when the repository has product source outside it.
- **Gradle `rootProject.name` drops an aggregator suffix** (`retrofit-root` is retrofit), the same way a Maven `artifactId` already did.
- **`demo`, `publish`, and `watch` diff against `origin/HEAD`** (the cloned default branch). A missing ref is described as a diff that could not be read, not as "no architecture changes".

### Fixes

- A root `hooks/` directory is "Hook scripts" and is not typed React Hooks unless that module imports React. Copier `hooks/post_gen_project.py` was "React Hooks".
- Benchmark and docs directories (`packages/bench`, `packages/docs`) are not high-priority onboarding rows.
- A `Rakefile` is Rake, not "Standard toolchain". A Gemfile with minitest and a Rake test task onboards with `bundle install` and `bundle exec rake test`.

Ruby and Kotlin import analysis, FastAPI decorator routes, and TanStack Router file routes are still not built. See [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## 1.17.4 (2026-11-24)

Accuracy fixes from the 24 Nov 2026 gap review (catch-up for the missed 23 Nov review). Confirmed again on zk-org/zk `20fc540`, charmbracelet/bubbletea `585149e`, reduxjs/redux `ce8d836`, and pallets/click `08b803c`.

### Upgrade notes

- **Go modules are package directories.** `internal/adapter/sqlite` and `internal/adapter/lsp` are separate modules. A module root no longer stops one folder down and hides the packages under `adapter/`, `util/`, or `cli/`.
- **Go import edges are one per package.** Importing a 36-file package is one edge. The next step in a data flow is that package, not its alphabetically first file. Counts in the dependency graph and the data-flow page say so.
- **`tutorials/` is a dev artifact**, same as `examples/`, `samples/`, and `fixtures/`. It stays out of the file count, onboarding priority, and entry-point flows unless `scan.include_dev_artifacts: true`.
- **A documentation website is not the product.** In a library, Docusaurus `website/` (and VitePress or `docs-site` apps) does not outrank `src/` in onboarding, and its pages are not the Route Map. `@theme/*`, `@theme-original/*`, `@site/*`, and `@docusaurus/*` are not runtime packages.
- **Test trees are not core modules.** A `tests/` folder with more files than the product does not take the onboarding "high priority" rows, and it is not a shared library on a product data flow. "used by N" on those flows counts product files.
- **A root Go library package** is "Go library package", not "Repository root files" or "Leaf (consumed only)".
- **Where to begin** names the real `package main` file. A library with no `package main` is not told to look under `cmd/`.

### Fixes

- A tutorial or example folder named `commands` does not make a library a CLI. A real LSP package (`lsp`, glsp, `protocol_3_16`, or an `lsp` command) is reported as a second interface.
- `Makefile` (including `CGO_ENABLED` and `-tags`), `Taskfile.yaml`, and `tests/*.tesh` are build and test tooling. Onboarding does not say "Standard toolchain" when they exist.
- A single `docs/conf.py` (Sphinx) does not create a Documentation module when the repository already has product source.
- `SECURITY.md` "Last Updated" is November 2026. The known-issues list no longer says the sticky PR comment, code-health badge, and gallery pages are waiting on npm; those shipped in 1.15.2.

Java and C# framework detection (Spring, ASP.NET) and C# modules split by `.csproj` stay backlog. See [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## 1.17.3 (2026-11-18)

Fixes from mapping dorny/test-reporter (79b4b44: a TypeScript GitHub Action with .NET, Go, Dart, Jest, and Mocha fixture projects under `reports/`). Re-checked on gson, mockito, guava, Polly, MediatR, TanStack/query, and attrs: graph numbers unchanged; differences are listed under upgrade notes.

### Upgrade notes

- **The root-files module is named after the project, not the checkout folder.** A clone in `trscan` gave a module `trscan`; it is now `test-reporter` (the same name detection as the title: `package.json`, Gradle `rootProject.name`, the git remote, Maven `artifactId`, a .NET solution; a scoped npm name uses its last part). It falls back to `root` when the name would collide with a top-level folder. The module is described as "Repository root files" and is no longer typed or put in a domain by keywords in its name (`test-reporter` was "Test suites and fixtures" and "Analytics & Reporting").
- **Languages in the tech stack come from product files.** Docs, tests, samples, tooling, and fixture projects no longer add languages when product code exists: MediatR and Polly were "C#, Python" / "C#, JavaScript" (from `docs/conf.py` and doc scripts) and are now "C#".
- **Test modules stay in Testing.** A module under a test directory (`__tests__/report`, `test/Shared`, `src/testFixtures/java`, `src/androidTest/java`) was put in a business domain when a later folder name matched one ("report" → Analytics & Reporting, "shared" → Shared Utilities). Custom domain hints still win.

### Fixes

- GitHub Actions: a root `action.yml`/`action.yaml` with `runs.using` `node*`, `composite`, or `docker` is detected. A repository that is not a published npm package (or whose action runs on Node) is described as a GitHub Action ("Interface Type: GitHub Action (node24, runs `dist/index.js`)", executive summary, architecture, onboarding) instead of "Library (imported API)". Published packages that also ship a composite action (RepoLens itself) keep their CLI/library description.
- Fixture projects: directories built by root `package.json` scripts named `*fixture*` (`dotnet test reports/dotnet/...`, `go test ./reports/go`, `cd reports/jest && npm test`) are test fixtures. They no longer add languages (C#, Go) or build tools (MSBuild) to the tech stack, their modules are "Test fixture project (built by the `dotnet-fixture` npm script)" in the Testing domain, and `reports/` no longer creates an "Analytics & Reporting" domain. Paths that no longer exist and product folders (`src`, `lib`, `scripts`, …) are ignored.

## 1.17.2 (2026-11-18)

Fixes from the 2026-11-18 weekly gap test (spring-projects/spring-petclinic 500158f, TanStack/query 7ed5ea9, python-attrs/attrs 2a1fb86, jasontaylordev/CleanArchitecture 9e1042b, BurntSushi/ripgrep 178cc02). Re-checked on gson, mockito, guava, Polly, and MediatR: graph edges, cycles, and orphans unchanged.

### Upgrade notes

- **Java/Kotlin package folders are no longer read as sample, example, test, docs, or tooling folders.** Only the path down to the source root (`src/test/java`, `samples/x/src/main/java`) decides. spring-petclinic (`org/springframework/samples/petclinic`) scanned 0 files and `demo` exited 2; it now maps 50 files, 6 modules, 91 import edges. Any Spring Initializr project (`com/example/demo`) was affected the same way. The default dev-artifact ignore list is applied after the glob, so file order among equal scores can change once.
- **Onboarding install and test commands follow the root build files** (`pnpm install`/`npm test`, `uv sync`/`pip install -e .` + `pytest`, `./mvnw package`, `./gradlew build`, `dotnet build`/`dotnet test`, `cargo build`, `go mod download`) instead of `npm install` and `npm test  # or: npx pytest run` for every repository. "Additional Resources" lists the real manifest instead of `package.json`.

### Fixes

- Next.js: an `app/` or `pages/` folder at the repository root is detected; `app/page.tsx` is `/` (was `/page.tsx`); `(group)` and `@slot` folders are left out of URLs; route-handler methods are read from `export const GET =`, `export function POST`, `export { handler as GET }`, and `export const { GET, POST } = handlers` (were `UNKNOWN`).
- Project name: a placeholder root `package.json` name (`root`, `monorepo`, `workspace`, …) falls through to the git remote or folder. TanStack/query was "root".
- C#: `using Microsoft.AspNetCore.Mvc;` is no longer labelled as the package `Microsoft.AspNetCore.Mvc.Testing` (and counted as runtime). A namespace maps to a longer package name only for contract/implementation splits (`.Abstractions`, `.Core`, …) and signed variants; base-library namespaces stay standard library next to polyfill packages (`System.Threading.Tasks.Extensions`).
- Python: 3.14 standard-library modules (`annotationlib`, `compression`) and a few internal ones are not external packages. attrs listed `annotationlib` as its one runtime dependency.
- Unsupported languages: the system map no longer says "run full publish for import-based analysis" (demo and publish build the same graph); it names the unsupported languages. The security page says "Not scanned" when there are no JavaScript/TypeScript files instead of "No security anti-patterns were detected", and otherwise states how many JS/TS files were scanned.

### Security

- Runtime audit waiver for GHSA-fc5q-39xc-vjpf (picomatch ReDoS, every published version, no patched release; reached through fast-glob → micromatch). Same exposure as the braces waiver: only the repository's own scan globs are compiled.

## 1.17.1 (2026-11-16)

Fixes found by mapping terrakube-io/terrakube (d6a5d89: Java Spring Boot services `api`, `executor`, `registry` and a Vite + React UI) with 1.17.0. Re-checked on google/gson, App-vNext/Polly, mockito/mockito, google/guava, and jbogard/MediatR.

### Upgrade notes

- **Java modules follow packages, so module counts, roles, the system map, and architecture drift change once.** A Maven/Gradle main source set (`api/src/main/java`) is split into one module per top-level package below the package prefix its files share (`api/src/main/java/io/terrakube/api/plugin`, `.../rs`, `.../repository`); test-like source sets (`src/test/java`, `testFixtures`, `jmh`, …) stay one module each. terrakube: 9 modules, all "Isolated (no imports or importers)" → 22 modules with real coupling (`api/plugin` imported by 4 modules, `api/rs` by 3, …). gson: 7 → 18 modules. A drift report lists the new modules once; it is a measurement change, not a code change. A `module_roots` entry inside a source set (`src/main/java/com/acme`) still wins.
- **Java and C# cycles are counted per strongly connected group, not per loop.** Packages that all reach each other are one entry, so cycle counts drop: terrakube 50 (the cap; 39 High) → 7 groups (3 High) covering 112 packages; gson 10 → 1 group of 7 packages (High); Polly 29 → 4 (0 High); mockito 50 (cap) → 2; MediatR 6 → 3. Architecture health weighs a group by its size (one loop per 4 packages, at most 3), so a large knot still costs as much as before: terrakube Overall Health stays 55, mockito 70; gson 70 → 80, Polly 70 → 75, MediatR 75 → 85. guava 100 → 90: its two `collect.testing` groups contain a three-package loop through the parent package (Medium) that 1.17.0's loop search missed.
- **JS/TS path aliases are internal edges.** terrakube's UI: the six `@/components`, `@/config`, … "external packages" are gone and 462 more import edges are found (5,971 → 6,433); shadcn-ui/taxonomy: 1 → 256 edges.
- **`demo` and `init` name the project from repository or build metadata** instead of the clone folder: terrakube cloned into `tk/` is "terrakube".

### Module map (Java)

- Module keys for `.java`/`.kt`/`.scala`/`.groovy` files in `<module>/src/<set>/<java|kotlin|scala|groovy>/` come from the package path (`src/core/jvm-modules.js`). `module-info.java` belongs to the source root.
- A module whose files import each other but nothing in other modules is "Self-contained (N imports between its own files, none across modules)", not "Isolated". terrakube's `ui/src` has 1,057 internal imports.
- Package modules are typed and described by their package (`repository`, `service`, `plugin`) in the module catalog, architecture overview, and system map, not by the Maven module name, so every package of an `api` service is no longer "API route handlers" and `api/src/test/java` is test code. `repository`/`dao` packages and folders are "Data access layer". The system map shows `api/plugin`, `executor/plugin`, `registry/plugin` instead of three `plugin` rows, and `src/main/java` no longer files modules under "AI / ML" (the "ai" in "main").

### Repository structure and onboarding

- `demo` and `init --quick` add a top-level folder with its own build file (`pom.xml`, `build.gradle(.kts)`, `build.sbt`, `*.csproj`, `go.mod`, `Cargo.toml`, `pyproject.toml`, `setup.py`) for a detected language as a module root, even when its sources are deeper than the folder walk (terrakube's `api`, `executor`, `registry`).
- The onboarding "Repository Structure" table also lists top-level folders that hold scanned modules no `module_roots` entry covers.
- "Where to Begin" without a `src`/`lib`/`app` folder lists the three largest product modules and the language's entry points (`public static void main`, `Program.cs`, `main.tsx`, …) instead of "explore the main `src/` directory".
- `docker-compose` is no longer described as "Documentation" (the `doc` prefix matched).

### Dependency graph — path aliases

- tsconfig/jsconfig `compilerOptions.paths` and `baseUrl` resolve to local files, following `extends` and, for a solution-style `tsconfig.json` (`"files": []` + `references`, as in Vite templates), the referenced configs such as `tsconfig.app.json`. Longest-prefix match, as TypeScript does (`src/analyzers/path-aliases.js`).
- Vite `resolve.alias` (object or `[{ find, replacement }]` form, `path.resolve(__dirname, "src")`, `fileURLToPath(new URL("./src", import.meta.url))`, `"/src"`) resolves the same way when no tsconfig declares the alias.
- An alias to a file that is not scanned (`@/styles/app.css`) is neither an edge nor an external package. `@/x` and `~/x` are never npm packages, even without a config. A catch-all `"*"` pattern, a target inside `node_modules`, and a Vite package alias (`react: "preact/compat"`) do not hide real npm packages.

### Cycles

- Each Java/C# cycle entry lists the group's packages, its shortest loop, and its two-way pairs with the import count each way, so one knot is not repeated as up to 50 overlapping loops. Groups are listed High first, then by size.
- Priority of a group: two packages, one inside the other, Low (as before); a parent package with sub-packages that each loop only with the parent and do not import each other, Low ("parent/child package pairs around `Polly`"); a loop through a parent package, Medium, unless the sub-packages form a High loop without the parent; three or more otherwise unrelated packages, High.
- New `stats.packagesInCycles`, `stats.highCycleWeight`, `stats.mediumCycleWeight`; cycle reports carry `members`, `pairs`, and `lang`. Existing fields are unchanged in shape.

### Project name

- Order: `package.json` `name`, Gradle `rootProject.name`, the git remote's repository name (only when the folder is the repository root; worktrees and submodules are followed to their config), Maven `artifactId` without `-parent`/`-platform`/`-root`/… (not the `<parent>` one), a single `.sln`/`.slnx` name, then the folder name.

## 1.17.0 (2026-11-16)

Java and C# support (roadmap item #1). Validated on google/gson, google/guava, mockito/mockito, App-vNext/Polly, and jbogard/MediatR.

### Upgrade notes

- **Java and C# repositories now get a dependency graph, cycles, hubs, orphans, code health, and an architecture health score.** Before, they read "not supported for import analysis yet" and the executive summary had no Overall Health. Expect a first-run jump in edges and findings, and a drift report that lists them once; it is new coverage, not a code change. On gson: 239 files, 1,234 edges, 10 package cycles (2 High), code health 86/100, Overall Health 70. On Polly: 784 files, 3,261 edges, 29 namespace cycles (0 High), code health 98/100, Overall Health 70.
- **`repolens badge` now scores Java and C# product source** and no longer exits 2 for a Java-only or C#-only repository. Kotlin, Scala, Rust, Swift, and other languages are still unsupported and keep the 1.16.3 rules (exit 2 when they are most of the product source, partial-coverage warning otherwise).
- **JUnit, TestNG, Spock, xUnit, NUnit, and MSTest count as test frameworks**, and Maven, Gradle, and MSBuild (.NET) as build tools, read from `pom.xml`, `build.gradle(.kts)`, `gradle/libs.versions.toml`, `*.csproj`, `Directory.Packages.props`, and `Directory.Build.props`. Java and C# repositories no longer lose 10 health points for "no test framework".

### Dependency graph — Java

- Edges come from type names: single-type imports, on-demand imports (`import a.b.*`), static imports (`import static a.b.Util.max`), nested-type imports, types of the same package, and fully qualified names in code (`com.example.util.Strings.trim(...)`). A single-type import shadows the same package, which shadows on-demand imports, as in the compiler.
- An import whose type is used only in Javadoc (`{@link Foo}`) or not at all is not an edge. The dependency graph page counts them in a "Java imports used only in Javadoc or unused" overview row.
- Source roots come from the `package` declaration (`core/src/main/java`, `src/test/java`, a flat `src/`). When two modules declare the same type, the importer's own Maven/Gradle module wins, then its source root. Product code never links to a test-only class of the same package.
- External libraries are grouped by Maven/Gradle `groupId` when the build files declare one, otherwise by the first package segments. JDK packages (`java.*`, `javax.*`, `jdk.*`, `sun.*`, …) are not external dependencies.
- `package-info.java` and `module-info.java` are metadata, not graph nodes.

### Dependency graph — C#

- Edges come from `using` directives (resolved relative to the enclosing namespace, so `using Internal;` inside `namespace MediatR.Pipeline` finds `MediatR.Internal`), file-scoped and block namespaces with parent-namespace lookup, `global using` in any file of the same project, `<Using Include>` in the `.csproj` or `Directory.Build.props`, `using static`, aliases (an edge only where the alias is used), attributes (`[Foo]` → `FooAttribute`), and qualified names in code. A project-wide `using static` or alias does not link every file.
- Project boundaries come from `.csproj` files. A project sees its own types and those of its `<ProjectReference>`s, transitively, so two projects declaring the same type name do not cross-link. A `partial` type spread over several files resolves to the file named after it.
- External libraries are grouped by `PackageReference` / `PackageVersion` names when they match, otherwise by namespace prefix. Base-library namespaces (`System.*`, `Microsoft.CSharp`, …) are not external dependencies unless a package reference names them.
- Generated files (`obj/`, `bin/`, `*.g.cs`, `*.Designer.cs`) are skipped.

### Cycles

- Java and C# cycles are reported between packages / namespaces, not between classes. Classes of one package referring to each other is normal in both languages and is not counted (this matches ArchUnit and NDepend). A node is a package in one source root (Java) or project (C#); the root is shown in brackets only when the same package name appears in more than one.
- Priority: a package and one of its own sub-packages depending on each other (`com.google.gson` ↔ `com.google.gson.internal`, `Polly` ↔ `Polly.Retry`) is Low — parent/child package cycle, common in Java; verify. A loop of three or more packages through a parent package is Medium. Two sibling packages is Medium. Three or more otherwise unrelated packages is High.
- Package cycles are found in a fixed order, so repeated runs list the same cycles.
- The executive summary and findings use the Low label of the cycles found (not always "mutual recursion") when every cycle is Low.

### Code health

- `.java` and `.cs` methods are scored for cyclomatic complexity (if, for, foreach, while, case, catch, `&&`, `||`, `?:`, and `??` in C#), size, and nesting, like the other languages. Generic wildcards (`List<?>`) and nullable types (`int?`) do not count as branches. Tests (`src/test`, `*Test.java`, `*Tests.cs`, `*.Tests` / `*.UnitTests` / `*.Specs` projects, `testFixtures`, `androidTest`, `*IT.java`), metadata, and generated files are not scored.

### Output accuracy

- Language coverage, badge, `init`, `demo`, and help text list "JavaScript/TypeScript, Python, Go, Java, and C#". Kotlin (`.kt`, `.kts`) and Scala are named in the unsupported-language note; `*.gradle.kts` build scripts do not count as Kotlin source.
- .NET benchmark projects (`*.Benchmarks`) and JMH folders are tooling, not product modules.

## 1.16.5 (2026-11-13)

Fix found by the 2026-11-13 gap test of 1.16.4 on litestar-org/litestar (6aa278b).

### Upgrade notes

- **Fewer cycles and edges in Python repositories.** Function-local (deferred) imports and `if TYPE_CHECKING:` imports are no longer runtime edges. `from pkg import submodule` resolves to the submodule when it exists, not to `pkg/__init__.py`. On litestar: circular dependencies 45 → 4 (all Medium; 0 High refactor), import edges 2,368 → 2,334, with 542 type-only imports (36 type-only cycles) and 38 deferred imports (12 deferred cycles) listed separately. Orphans 73 → 72. Architecture health 55 → 65. Architecture baselines and drift reports will show the drop once; it is a measurement fix, not a code change.

### Dependency graph

- A Python import inside a function or method is deferred. It runs when the function runs, not at module import time, so it is not a load-time edge. Cycles that close only through a deferred import are listed under "Deferred import cycles" with Priority: Low — deferred imports; verify. They are not counted and do not lower the health score or badge.
- Python imports under `if TYPE_CHECKING:` / `if typing.TYPE_CHECKING:` (including aliases such as `import typing as t` and one-line forms) are type-only (*syntax*), the same way TypeScript `import type` is. They were already omitted from the runtime graph (1.15.3); they are now recorded as type-only edges and listed under "Type-only cycles" when a cycle closes through them.
- `from pkg import name` (and `from .pkg import name`) resolves to `pkg.name` when that submodule exists (`pkg/name.py` or `pkg/name/__init__.py`). A name that is only a binding in `pkg/__init__.py` still points at the package. This stops long false cycles that were routed through the package `__init__.py`.
- The dependency graph page and the MCP `get_dependency_graph` tool list "Deferred import cycles" and keep the "Type-only cycles" section, plus overview rows for both. The CLI log says "(N type-only cycle(s), M deferred cycle(s) not counted)". Health score, badge, and cycle findings count runtime cycles only.

### Output accuracy

- Data-flow and onboarding module roles no longer treat a substring `test` or `spec` as "Test infrastructure". The match is a path segment or a test file name (`tests/`, `testing/`, `test_app.py`, `helpers.spec.ts`). On litestar, hubs such as `exceptions`, `enums`, and `types` were labelled "Test infrastructure" because the package name contains "test"; they are now "Exceptions module", "Enums module", and "Types module". Modules under `litestar/testing/` stay "Test infrastructure". `__init__.py` and `index` files are described by their package folder, not as an "Init module".

## 1.16.4 (2026-11-12)

Fix found by the 2026-11-12 gap test of 1.16.3 on lukeautry/tsoa (ce4daec).

### Upgrade notes

- **Fewer cycles and edges in TypeScript repositories.** Imports the TypeScript compiler removes are no longer runtime edges. On tsoa: circular dependencies 10 → 1, import edges 412 → 326, with 108 type-only imports and 17 type-only cycles listed separately. On trpc/trpc: edges 1,533 → 1,531, still no runtime cycles. Architecture baselines and drift reports will show the drop once; it is a measurement fix, not a code change.
- **Type-only cycles now include mixed cycles.** Before, only cycles made entirely of `import type` edges were listed; a cycle with one `import type` link and runtime links elsewhere was silently dropped. Both are now listed under "Type-only cycles" (trpc: 21 → 40), still Low and not counted.
- **Fewer orphan files.** A file connected only by type-only imports (a `types.ts` module) is no longer an orphan. On trpc: 126 → 81. The orphan share feeds the architecture health score, so that score can rise.

### Dependency graph

- In `.ts` files, an import whose names are all interfaces or type aliases in the target file, or are all used only in type positions (annotations, generic arguments and constraints, `as` / `satisfies`, `implements`, type aliases, interfaces, `declare` blocks), is type-only (*inferred*). Value uses (`new`, calls, member access, `extends` of a class, `instanceof`, decorators, `typeof` in an expression, object shorthand, default values, `export { X }`, JSX tags) keep the import a runtime edge. A name that is both an interface and a value (declaration merging) is a value.
- `export { X } from` is type-only when every name is an interface or type alias in the target. `export * from`, side-effect imports, `import()`, and `require()` stay runtime edges. Imports inside `.d.ts` files are type-only.
- In `.tsx` files only the interface / type-alias check applies, because JSX text can look like code.
- Inference is off where the compiler keeps the import: `verbatimModuleSyntax`, `preserveValueImports`, `importsNotUsedAsValues: "preserve"`/`"error"`, or `erasableSyntaxOnly` (Node type stripping removes only `import type`) in the nearest `tsconfig.json`, and files with decorators under `emitDecoratorMetadata`. The `extends` chain is followed for relative paths and for packages installed in `node_modules` (bare names, `package.json` `tsconfig` field, parent folders).
- When part of the `extends` chain is not in the checkout (an uninstalled package, a generated `.nuxt/tsconfig.json`), or the file could not be tokenized cleanly, only interface / type-alias imports count as type-only; usage-based inference is skipped so a class used only as a type stays a runtime edge.
- Only top-level interfaces and type aliases of the target file count. A nested one (`namespace N { interface Foo }`, inside a function or `declare module`) does not make an import of `Foo` type-only, and names the target re-exports from another module (`export { Foo } from`, `export * as Foo from`) or aliases with `import Foo = require()` are treated as values.
- `import type`, `export type`, and all-`type` lists (`import { type A, type B }`) are type-only as before (*syntax*). A mixed `import { type A, b }` is type-only only when `b` is used only as a type.
- The dependency graph page and the MCP `get_dependency_graph` tool list "Type-only cycles" with each type-only link and whether it is *syntax* or *inferred*, plus "Type-only cycles" and "Type-only imports" rows in the overview table. The CLI log says "(N type-only cycle(s) not counted)". Health score, badge, and cycle findings count runtime cycles only.
- External packages are unchanged: an npm import used only as a type is still listed.

### Output accuracy

- The executive summary insight no longer calls a lone medium-priority cycle "mutual recursion, probably intentional; verify. Priority: Low" (it said that whenever no cycle was high). It now reads "Small cycle; review. Priority: Medium.", matching the dependency graph page.

## 1.16.3 (2026-11-11)

Fixes found by the 2026-11-11 gap test of 1.16.2 on trpc/trpc, App-vNext/Polly, google/gson, charmbracelet/glow, and pallets/itsdangerous.

### Upgrade notes (read before publishing docs)

- **Monorepo graphs change.** Imports between declared workspace packages are now edges, not external packages. Expect higher edge counts, fewer orphans, new Hub Modules, fewer external packages, and different module roles on the first run after upgrading. On trpc/trpc: 913 → 1,533 edges, orphans 254 → 126, external packages 95 → 89. If you keep an architecture baseline, the next drift report lists these as changes; they are a measurement fix, not a code change.
- **`repolens badge` can now exit 2 where it used to print a score.** A repository whose product source has no JavaScript/TypeScript, Python, or Go (only a docs script, test helper, or vendored copy) is reported as unsupported; App-vNext/Polly used to get a false "100". A repository where those languages are under 10% of product source files also exits 2, because one number would not stand for it. CI steps that publish the badge should tolerate exit 2 or skip the badge for such repositories. Vue (`.vue`) and Svelte (`.svelte`) component files are not analyzed (no imports, complexity, or health from them), but they do not count toward that 10% share: a component library with a few `.ts` files and many components still gets a badge, scored on its JavaScript/TypeScript only, with a partial-coverage warning on stderr and in the docs naming the component files that were not analyzed.
- **Empty pages are no longer written.** API Surface (no routes, no external API integrations, no documented exports) and GraphQL Schema (no real GraphQL evidence) are skipped unless `documentation.sections` lists them. Pages published by earlier versions to Notion, Confluence, GitHub Wiki, or Obsidian are not deleted: they stay as last published until you remove them. The Markdown publisher overwrites files but does not delete an old `06-api-surface.md` or `11-graphql-schema.md` in the output directory.
- **GraphQL detection is narrower.** Libraries count only when imported. A bare mention of "hasura" in code or comments no longer reports Hasura; a `hasura/config.yaml` (or root `config.yaml`) with `metadata_directory`, or an `@hasura/*` / `hasura-*` import, does.

### Dependency graph

- Workspace packages are internal. Members come only from declarations: root `package.json` `workspaces` (array or `{ packages }`, `!` exclusions honoured), `pnpm-workspace.yaml` `packages`, and `lerna.json` `packages`. A stray `package.json` (a test stub named `express`, a fixture) is not a workspace member. An import of `@scope/pkg` or `@scope/pkg/subpath` naming a member resolves to its source through `exports`, `main`, or `src/`, with `dist/`, `lib/`, and `build/` targets mapped back to `src/`. Targets and subpaths that leave the package (`..`, absolute paths, URLs, wildcards) are ignored. A dependency declared as `npm:alias@version` stays external. On trpc/trpc `@trpc/*` is gone from external packages, a Hub Modules section appears, and `packages/server` reads "Shared infrastructure (imported by 7 modules)" instead of "Connector (1 in, 2 out)". The MCP `get_dependency_graph` tool uses the same graph.
- Flow steps name a package entry `server/src` rather than a bare `src`.

### Language coverage

- The dependency graph and code health cover JavaScript/TypeScript, Python, and Go. Coverage is measured on product source: tests, docs, tooling, examples, and vendored trees (`vendor`, `third_party`, `deps`, `external`, and similar) do not count.
- No supported product code at all: graph and health pages say the language is not supported yet instead of building a graph or score from a docs script. Polly no longer reports "no circular dependencies" and "Average health 100/100"; gson names Java/Kotlin instead of telling the user to check `scan.include`.
- Supported product code next to other languages (for example 5 Python files and 80 Rust files): the graph and health are built for the supported files, and the dependency graph, code health, executive summary, system overview, and architecture overview all say "Partial coverage: … covers N of M product source files". Cycle claims read "among analyzed files", and "Acyclic dependency graph" is not listed as a pattern.
- `repolens badge` counts every source file in one walk (up to 20,000, with a note when that limit is hit) and analyzes up to 2,500, so the coverage ratio is not skewed by the analysis cap.
- `demo --help`, `init --help`, and the README say detection is not full analysis.
- The language list is ordered by file count (Polly reads "C#, JavaScript"), and a statically typed primary language is no longer described as "Dynamic typing".

### Output accuracy

- GraphQL libraries are detected from imports. SDL and resolver maps are read after a comment stripper that keeps strings, template literals (including `${}` expressions), and regex literals, so `'src/*.graphql'` or `' // '` in a string no longer erases real SDL. Comments that mention Apollo or urql and React Query `useQuery:` hook maps no longer produce a GraphQL page; trpc/trpc's `11-graphql-schema.md` is skipped.
- A module whose files are mostly tests says so ("Mostly tests and fixtures (204 of 212 files)") instead of "Application module".
- When API Surface is written with no routes, it no longer blames `scan.include`.

## 1.16.2

### Branding

- New RepoLens icon: emerald rounded tile with a camera aperture and a white git-branch glyph, transparent background. Replaces `assets/logo-400.png`, `assets/Avatar.png` and the gallery `gallery/assets/logo.png` (512x512).
- The gallery site adds `favicon.ico` (16 and 32 px) next to the PNG icon.
- The VS Code extension (0.2.4) uses the same icon.

## 1.16.1

Fixes three problems found by running 1.16.0 on orval-labs/orval (a TypeScript monorepo whose test snapshots and samples dwarf the packages).

### Scan defaults

- Snapshot directories (`__snapshots__`, `*.snap`), sample / fixture / example / e2e-fixture directories, and `generated/` trees are dev tooling. They are left out of the file count, orphan detection, and the type graph unless `scan.include_dev_artifacts: true`. Other `scan.ignore` patterns still apply. Orval's second copy of the snapshot tree lives in `tests/generated`, so `**/generated/**` is part of that default (it was already in the `init` ignore list).
- `repolens badge` skips the same directories. It does not read `.repolens.yml`.

### Cycle priority

- A cycle is no longer always "Priority: High refactor".
- **Low — mutual recursion, probably intentional; verify** when the cycle stays inside two parent directories that import each other both ways (at least two runtime edges each way) and both directions call the imported bindings (at least two calls each way). Orval's core getters and resolvers are this shape.
- **Low — type-only imports; verify** when every edge is `import type` or `export type`. Those cycles are not runtime edges and are not counted in `stats.cycles`.
- **High refactor** is kept for a cycle that touches three or more parent directories.
- A two-directory cycle with only one import each way is **Medium**.
- The health score subtracts points for high and medium cycles. Low-priority cycles do not. Stats that do not carry the priority split keep the previous per-cycle penalty.
- The heuristic is documented in `src/analyzers/cycle-priority.js`, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

### npx and devEngines

- npm versions that enforce `devEngines` (newer npm) check that field on the package.json in the current directory before `npx` starts the requested package. A repo that pins a Node or package-manager the host does not meet exits `EBADDEVENGINES`. Node 20's bundled npm does not enforce `devEngines`. RepoLens never gets to run when the check fails, so this cannot be fixed inside the CLI.
- `--ignore-engines` is not an npm flag. On npm versions that enforce `devEngines`, npm warns that it is an unknown config and still errors.
- `--force` turns that failure into a warning and runs the command. The GitHub Action passes `--force` on its `npx` step. A manual run is `npx --force --yes @chappibunny/repolens demo`. A global install, or `node node_modules/@chappibunny/repolens/bin/repolens.js`, never asks npm to read the scanned repo's `devEngines`.
- See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## 1.16.0

### GitHub App

- `repolens app` self-hosts a GitHub App webhook. It checks `X-Hub-Signature-256`, acknowledges `installation` and `installation_repositories`, and on `pull_request` `opened`, `synchronize`, `reopened`, and `ready_for_review` runs the existing architecture diff. It posts a Check Run named RepoLens (the same summary as the sticky comment) and updates that comment. A finished diff is a successful check. The check fails only when the analysis throws
- Manifest: `app.yml` and `github-app-manifest.json`, also `repolens app --manifest`. Permissions are checks write, pull requests write, contents read, and metadata read. The hook URL in the repo is a placeholder (`https://example.com/api/github/webhooks`). This release does not register an app and CI does not need new secrets
- The server answers 202 before the clone and scoring finish, because GitHub allows about 10 seconds for the HTTP response. Setup is in [docs/GITHUB_APP.md](docs/GITHUB_APP.md)

### Security

- Route parameters in `src/renderers/renderDiff.js` no longer use `/\[(.*?)\]/g`. That lazy pattern is polynomial on a long string of `[` with no `]` (CodeQL `js/polynomial-redos`, alert #6). The replacement is a linear scan, including the same pattern in `src/core/scan.js` and the route-group labels in `src/renderers/renderMap.js`. A regression test feeds 100,000 brackets and expects a fast result

### Output accuracy

Hands-on `repolens demo` on expressjs/express, pallets/flask, and spf13/cobra:

- Express 5 has no `main` field. A description that says library, SDK, parser, toolkit, or framework is a library. Express reads as a library, not an API service
- `app.get('query parser fn')` is a setting lookup, not a route. Comment lines are skipped. Routes in tests, examples, and docs are not the product API. The Express route map is skipped
- A flat package at the repository root is named after the directory (`cobra`, not `root`). The system map connects that package to `doc/` (one relationship). Files with no directory belong to that flat module
- External imports that appear only in tests or examples are development tooling even when there is no `package.json`. Flask no longer lists `site_app` and the other test fixtures as runtime packages. Cobra lists `pflag` and `mousetrap` as runtime, and `go-md2man` and `yaml` as doc tooling
- Flask hubs are `globals.py`, `helpers.py`, `typing.py`, and `signals.py`. The three cycles (`__init__` → `app` → `cli`, and the templating / sansio chains) are real import cycles

### Dependencies

- `js-yaml` 4.3.2 → 5.5.0. Call the named `load` export. The YAML 1.2 Core schema still treats `true`/`false` as booleans and `yes`/`no` as strings. The merge key (`<<`) is enabled. `maxAliases` caps alias expansion. An empty file still returns `undefined`
- `@sentry/node` 10.76.2 → 11.9.0 (`^11.8.0`). It is still optional. Its own engines exclude Node 18 (`>=20.19` or `>=22.12`). `npm ci` on Node 18 warns and continues, and a failed import still disables telemetry instead of crashing the CLI
- Vitest 4.1.12 → 5.0.5. Its declared engines are `^22.12 || ^24 || >=26`. The runner starts on Node 20 and does not start on Node 18 (`util.styleText`). CI still runs `npm test` on Node 20 and 22, and `scripts/node18-runtime.js` on Node 18. `engines` stays `>=18`
- `dotenv` 18.0.8 → 18.0.9 and `@modelcontextprotocol/sdk` 1.32.1 → 1.32.2
- GitHub Actions: `actions/checkout` pin is the v6.0.3 release commit `df4cb1c`, `actions/setup-node` v7.1.0 (`949feb2`), `softprops/action-gh-release` v3.0.3 (`efb3536`). `npm audit` reports no vulnerabilities

### Docs

- Roadmap item 1 (GitHub App) is shipped in 1.16.0. Java and C# language support is now What's Next item 1
- The note that a chat answer only covers what someone thought to ask, and that grounded AI Q&A sits on top of the full map, stays in the roadmap, README, known issues, and copilot instructions

## 1.15.5

Fixes twelve output problems found by running 1.15.4 on mattiasw/ExifReader (a plain-JavaScript library with a flat `src/` and a build-helper `bin/`), and the two leftovers from 1.15.4.

### Output accuracy

- A file directly under a module root belongs to that root. A flat `src/` is one module (`src`), not 65 one-file modules. Sub-directories are still their own modules. Go packages follow the same rule, so `middleware/` is one module and not `middleware/compress.go`
- Module fan-in and fan-out count distinct other modules, not file-to-file edges, so "Orchestrator (coordinates 212 modules)" becomes the real number
- A package with `main`, `module`, `exports`, or `types` is a **library**, not a command-line tool. A package with only a `bin` is a CLI. A package with both is a library unless its description does not say library, parser, SDK, toolkit, or framework and says CLI or command-line. Libraries get no "CLI tool architecture" pattern, no "Interface: CLI" row, and no "command-line interface" text. The route map note says library. Flows start at the package entry (`Library Flow`), not at `bin/` helpers or `webpack.config`
- Patterns are described by their name, not by the file names cited as evidence. "Acyclic dependency graph" no longer gets the CLI description. Every pattern has its own explanation and benefit line. The headline names the pattern, not its evidence
- `build-pages.js` is not a route module. Page, route, and view only count as directory names for files
- `.d.ts` files, type tests, and a `typescript` devDependency do not make a JavaScript library "TypeScript"
- `filter`, `parse`, and `constant` no longer pick the Search & Discovery, Analysis & Detection, and Configuration domains
- Hubs, coupling advice, and the dependency graph ignore tests, examples, docs, and build scripts, and are measured against source files. Hub threshold is 7% of source files (minimum 5)
- External packages are split into runtime and development and test tooling (`12 (1 runtime, 11 dev/test tooling)`), from the root `package.json`
- Security: `innerHTML = ''` and other fixed-string assignments are not reported. Findings in examples, docs, scripts, tools, benchmarks, and `build*.js` files are low severity and labeled "(build/example code)". Hardcoded credentials keep their severity
- Orphan files over 5% of code files are a warning and cost 5 health points (10 over 10%, 20 over 20%). Below 5% they read "within normal range". The old +5 bonus for a cycle-free graph is gone, so 100/100 no longer sits next to an orphan warning
- Route Map and GraphQL Schema are not written when no routes or GraphQL schema were found. Naming them in `documentation.sections` keeps them
- Tests, examples, and build helpers are no longer flows. Build configs such as `webpack.config` are not flow entry points

### 1.15.4 leftovers

- `lib/ogg` is typed and grouped by `ogg`, not by sitting under `lib/`. Folders with no keyword of their own join a **Core Source** domain and a "Source Modules" layer instead of "Shared Utilities" and "Shared Libraries". `lib/common` still reads as shared utilities
- Hub flows skip barrels (`lib/index`), leaf helpers such as error classes, tests, and examples, so there is no "lib Integration Flow"

### Docs

- README, AI.md, MIGRATION.md, KNOWN_ISSUES.md, ROADMAP.md, ARCHITECTURE.md, CONFIGURATION.md, and `.github/copilot-instructions.md` describe the new behavior

## 1.15.4

Fixes nine output problems found by running 1.15.3 on Borewit/music-metadata (a v12 TypeScript library).

### Output accuracy

- The project name is the `package.json` name, or the real directory name. `demo --target .`, `init`, and the MCP default config no longer name the project `.`
- Maturity uses release version, release history (tags, or a major version of 5 or more), commit history over a year, tests, CI, documentation, and circular dependencies. A signal that cannot be measured, such as commit age in a shallow clone, is left out of the total (`Production-grade (5/6 indicators)`). The old score counted only tests, build tools, and cycles, so a 10-year-old v12 library read as "Early-stage (1/3)". The summary also says "an early-stage", not "a early-stage"
- Entry and barrel file names (`index`, `main`, `mod`, `__init__`) are not domain evidence. `lib/index.ts` is no longer "Search & Discovery". A `domains` hint in `.repolens.yml` still sees the full path
- "Core/kernel architecture" needs a directory named `core` or `kernel`. A file called `core.ts` does not make it
- Module descriptions use the module's own name. `lib/ogg` is no longer "Utility and helper functions" because it sits under `lib/`. Unknown folders read "<Name> module", and `common` and `shared` read "Code shared by the other modules"
- Circular dependencies are listed as a **Finding** in the Architecture Overview (`context.findings`), not as an architectural pattern
- A package importing its own name (for example `example/*.js` importing `music-metadata`) is not an external dependency. The nearest `package.json` decides, so a nested package still reports the root package as external
- The "unlock AI" notice lists the sections that were written with rule-based text and says AI can rewrite them. It no longer says written documents, such as Developer Onboarding, are missing
- Data flows with fewer than 2 steps, chains that start in `doc-gen`, `scripts`, `examples`, `docs`, or `fixtures`, and generic names (`gen`, `util`, `helper`) are dropped

### Dependencies

- `zod` 3.25.76 → 4.6.7 (GHSA-mrhx-c7xc-m3w5) and `npm audit fix` for `body-parser` (GHSA-27r3-jxmh-p828) and `fast-uri`, so the release audit passes again. The MCP server tests pass on zod 4
- `tests/audit-runtime.test.js` no longer requires the `braces` advisory to be printed. The registry stopped reporting it, and the waiver stays in `scripts/audit-waivers.json`

### Docs

- Added [AI_POLICY.md](AI_POLICY.md) and a pull request template with an AI-assistance disclosure. CONTRIBUTING.md and README.md link to both
- Roadmap: added Java and C# language support and grounded AI explanations and Q&A as items 2 and 3 of What's Next (docs/ROADMAP.md, README.md, docs/KNOWN_ISSUES.md)

## 1.15.3

### Dependency graph

- Python imports inside `if TYPE_CHECKING:`, `if typing.TYPE_CHECKING:`, and `if <alias>.TYPE_CHECKING:` (for example `import typing as t`) are not runtime edges and do not form cycles. `from . import name` resolves to the sibling module
- Node.js built-ins (`fs`, `child_process`, `events`, `node:*`, and the rest of the standard builtin list) are not external packages
- Go hub rows are packages (`github.com/spf13/cobra`, `github.com/go-chi/chi/v5/middleware`), not individual `.go` files

### Pattern text

- Test directories and test files are not evidence for architecture patterns. A `tests/test_commands.py` module does not make the repo a "CLI tool architecture"
- "API route pattern" requires an `api`, `routes`, `router`, `endpoint`, `controller`, or `handler` directory. A library file named `_api.py` does not match

## 1.15.2

### Dependency graph

- Python `import` / `from ... import` statements, including relative imports and package roots under `src/` or a nested directory, become graph edges. The standard library is not listed as an external package
- Go imports resolve through the root `go.mod` module path. Standard-library imports are omitted. `*_test.go` files are not graph nodes and are not counted as their own modules
- JavaScript and TypeScript parsing skips comments, strings, and template text, so an import mentioned only in a JSDoc comment is not an edge
- `import type`, `export type ... from`, and import lists whose specifiers are all `type` are not runtime edges and do not form circular dependencies. A mixed import that also has a value specifier still does
- External package names ignore empty strings, absolute paths, URLs, `node:` builtins, and `#` subpaths

### Pattern text

- Path keywords match tokens. `ai` does not match `_main` or `email`, so a Python module is not labeled "AI/LLM integration" unless the path or an import actually names an AI package
- "Custom React hooks" requires a `react` import. A test file named `hooks` stays a test. Domain and architecture lines cite the path or import that matched, instead of a canned capability sentence

### Pull request architecture comment

- GitHub Action `command: comment` compares the pull request base and head: files, modules, dependencies, the code-health delta, and hotspots that are new on head
- One sticky comment. The body starts with `<!-- repolens:architecture-diff -->` and later runs edit that comment
- Footer is "Generated by RepoLens" and links to the repository and the gallery
- Uses `GITHUB_TOKEN` with `pull-requests: write`. Fork pull requests, and a 403, skip the comment and write the job summary
- `pr-comment: true` on `publish`, `demo`, or `doctor` runs that comment from the action checkout and turns the published package's older comment off
- CLI: `repolens comment --base <ref> --head <ref>` prints the same markdown when no token is set

### Code health badge

- CLI: `repolens badge` prints shields.io endpoint JSON for the average code-health score. `--format svg` prints a square SVG. `--format markdown` prints a README snippet. `--format all --out repolens-badge.json` writes JSON and SVG
- Exit 2 when no JavaScript, TypeScript, Python, or Go files are scored. An empty tree is not reported as 100
- GitHub Action `command: badge` writes those files from the action checkout (no npm publish). `badge-url` is the public JSON URL shields.io will fetch
- Gallery score page per repository, with `badge.json`, `badge.svg`, and a markdown snippet that links back to the score page

### Gallery SEO and llms.txt

- Each gallery repository has an indexable page titled "<repo> architecture explained" (`/<slug>/explained/`) with a title, meta description, Open Graph tags, a canonical URL, and JSON-LD `SoftwareSourceCode`
- `sitemap.xml` lists the document page, the explained page, and the score page. `robots.txt` allows the site and names `llms.txt`
- `llms.txt` and `llms-full.txt` at the repository root and at the site root describe install, CLI, MCP, the action, and the badge

### Docs

- MCP Rush listing badge on the README MCP section (text link only in the top links row), `docs/MCP.md`, `llms-install.md`, and the gallery index

### CLI

- `watch` prints the empty-scan hint (`No files matched scan.include`) once

Exit codes stay 0 success, 1 runtime error or unknown command, and 2 validation failure (bad flags, missing config, missing target, doctor failure, 0 files scanned, nothing to watch, `badge` with nothing to score, `comment` without a base or head ref, `--strict` credentials, feedback without a terminal).

## 1.15.1

### Watch and code health

- `watch` exits 2 when `scan.include` matches no files, including after `init --quick` in an empty directory. It prints a hint to fix `scan.include` and `module_roots` and does not wait for changes
- Code health analyzes Python (`.py`, `.pyw`) and Go (`.go`) as well as JavaScript and TypeScript. A Python or Go repository no longer logs `Code health: no source files analyzed` when source files were scanned. Test modules (`test_*.py`, `*_test.py`, `*_test.go`, and `tests/`) are skipped

Exit codes stay 0 success, 1 runtime error or unknown command, and 2 validation failure (bad flags, missing config, missing target, doctor failure, 0 files scanned, nothing to watch, `--strict` credentials, feedback without a terminal).

## 1.15.0

### CLI usability

- `init --quick` detects the repository language (Python, Go, Rust, Java/Kotlin, JavaScript/TypeScript, Ruby, PHP, C#, Swift, C/C++, and mixes of those) and writes matching `scan.include` globs and `module_roots`. It no longer defaults to JavaScript-only patterns such as `src/**/*.{ts,tsx,js,jsx,md}`
- `init --quick` enables the Markdown publisher only. The interactive wizard can still add Notion, Confluence, GitHub Wiki, and Obsidian
- `doctor` fails when `scan.include` matches 0 files
- `demo` and `publish` print a warning and exit 2 when 0 files are scanned. They do not write empty documentation
- `repolens <command> --help` prints that command's usage and flags for init, doctor, migrate, publish, demo, watch, uninstall, feedback, and mcp
- `--target` is checked before any scan or publish. A missing path exits 2 with `Target directory not found: <path>`
- A directory that is not a git repository is reported as `not a git repository`. Code health does not claim an average of 100/100 across 0 files
- `watch` exits 2 when none of the `module_roots` directories exist
- `publish --strict` exits 2 when a configured publisher is missing credentials
- `repolens` with no arguments prints help and does not publish
- The ASCII banner is omitted when stdout is not a terminal or `CI` is set
- Init's next-steps text uses `repolens publish` when the CLI is installed globally, and `npx @chappibunny/repolens publish` otherwise

Exit codes stay 0 success, 1 runtime error or unknown command, and 2 validation failure (bad flags, missing config, missing target, doctor failure, 0 files scanned, nothing to watch, `--strict` credentials, feedback without a terminal).

## 1.14.3

### Docs

- README "Use with Cline" section and `llms-install.md` for agent-driven installs
- Note on `min-release-age` / stale npx cache resolving a pre-MCP release
- Verified end to end from a clean npm cache with the MCP SDK stdio client: initialize, tools/list, all six tools on expressjs/express, error cases, stdout carries only JSON-RPC

## 1.14.2

### Discoverability

- Docs badge line now links to the gallery (`[Examples](https://chapibunny.github.io/repolens/)`)
- Added `glama.json` (Glama MCP directory ownership) and `CITATION.cff`
- More npm keywords; npm `homepage` points at the gallery
- README: MCP Registry and Gallery badges and a links row
- README VS Code badge switched to a static shields.io badge (the visual-studio-marketplace badges were retired)
- `assets/social-preview.png` (1280x640)


### Gallery

Static showcase of deterministic RepoLens output for public repositories. The package version is unchanged.

- `gallery/build.mjs` shallow-clones the curated list in `gallery/repos.json`, runs RepoLens with AI disabled, and writes one HTML page per repository plus an index, `sitemap.xml`, and `robots.txt`
- A repository that fails to clone, fails the license check, or fails the scan is skipped. The build refuses to publish when too few repositories succeed
- `.github/workflows/gallery.yml` rebuilds the site weekly and on manual dispatch, caches clones, and deploys with GitHub Pages to `https://chapibunny.github.io/repolens/`
- `gallery/` stays out of the npm package: it is not in the `files` allowlist, and `/gallery` is listed in `.npmignore`
- Gallery pages use a flat Material layout: square corners, no shadows or gradients, one primary colour and one accent on white and light grey, a flat RepoLens app bar, and a dense repository table on the index. The same stylesheet covers each repository page

## 1.14.1

### Registry name and publish skip

- MCP Registry server name is `io.github.CHAPIBUNNY/repolens`. `package.json` `mcpName` and `server.json` `name` use that spelling. The registry matches the GitHub username case
- `server.json` `description` is 100 characters or fewer
- The release workflow skips `npm publish` when that exact version is already on the registry. It queries `npm view <pkg>@<ver> version --prefer-online` up to three times, waiting 10 seconds between tries. If `npm publish` fails, the same check runs again and the step passes when the version is live
- The GitHub Release uploads `chappibunny-repolens-*.tgz`, which is the tarball name `npm pack` writes for `@chappibunny/repolens`

## 1.14.0

### MCP server

AI coding tools can call RepoLens over stdio.

- New command: `repolens mcp`. The package also installs `repolens-mcp`
- Official `@modelcontextprotocol/sdk` server. Tools: `get_system_overview`, `list_modules`, `get_api_surface` (includes routes), `get_dependency_graph`, `get_architecture_diff`, `generate_docs`
- Read-only except `generate_docs`, which writes Markdown inside the workspace
- Every path stays inside the workspace root (`REPOLENS_WORKSPACE` or the working directory), using the existing `isInsideRoot` and `resolveOutputDir` helpers
- Deterministic mode is the default and does not make network calls. Logs go to stderr so they do not corrupt the protocol
- `get_architecture_diff` uses the existing git diff. `baseRef` compares against the working tree. `headRef` diffs two refs. Unsafe refs are rejected
- `package.json` `mcpName` is `io.github.CHAPIBUNNY/repolens`. Root `server.json` matches it for the MCP Registry. `smithery.yaml` starts `npx -y @chappibunny/repolens mcp`
- Client setup, including Cursor and VS Code install badges, is in `docs/MCP.md`

### GitHub Action

- Root `action.yml`: composite action **RepoLens Architecture Docs** (icon `book-open`, color `blue`)
- Inputs: `command` (`publish`, `demo`, `doctor`), `config`, `node-version`, `pr-comment`, `version`
- Runs the published package with `npx --yes @chappibunny/repolens@<version>`. Inputs are passed as environment variables and checked before they are placed on the npx argument list
- `REPOLENS_PR_COMMENT=false` skips the architecture diff comment even when `GITHUB_EVENT_NAME` is `pull_request`
- Marketplace listing is a checkbox on a GitHub Release. The steps are in `docs/RELEASE.md`. This release does not publish the action, the npm package, or a tag

### Docs badge

- Generated Markdown ends with a shields.io badge linking to https://github.com/CHAPIBUNNY/repolens
- On by default. Set `branding: false` or `branding.badge: false` to turn it off. Schema v1 stays at `configVersion: 1`
- README section **Add the badge to your repo** has the snippet

## 1.13.1

### Docs

- Docs alignment patch: README, CHANGELOG and docs/* point the VS Code extension at the `repolensdox.repolensdox` Marketplace listing (https://marketplace.visualstudio.com/items?itemName=repolensdox.repolensdox)
- npm package README now carries the new extension link

## 1.13.0

### Obsidian vault publisher

Publish generated docs into a folder in a local Obsidian vault. No network calls and no credentials.

- New publisher: `obsidian` (`src/publishers/obsidian.js`)
- Notes get YAML frontmatter (`title`, `aliases`, `tags`, `type`, `project`, `branch`) and an index note (`RepoLens.md`) with wikilinks
- Markdown links to generated pages become `[[wikilinks]]`. External URLs and fenced code blocks are left alone
- Re-running publish is idempotent: identical notes are not rewritten, and notes RepoLens previously published but no longer generates are removed. Other files in the folder stay
- `obsidian.folder` must resolve inside `obsidian.vault`. Absolute folders, `..`, and symlinks that leave the vault are rejected
- Optional config on schema v1: `obsidian.vault`, `obsidian.folder`, `obsidian.branches`, `obsidian.index`, `obsidian.frontmatter`, `obsidian.wikilinks`. Existing configs keep working
- `repolens init` can select the Obsidian publisher and ask for a vault path
- `repolens doctor` checks that `obsidian.vault` is set and does not require env vars for it
- Wikilink rewriting is a linear scan with bounded label and target lengths. The previous link regex was polynomial on hostile markdown (CodeQL)

### Security

- `repolens init` workflows grant `contents: read` and `pull-requests: write`. Architecture Diff comments use the Issues comments API on the pull request, which accepts `pull-requests: write`. `contents: write` is not granted. GitHub Wiki pushes still need `contents: write` on that job only

### Docs

- `docs/ROADMAP.md` now summarizes what shipped from v1.1.0 through v1.12.4, and marks the VS Code extension and the Obsidian publisher as shipped
- README roadmap matches `docs/ROADMAP.md`
- The README no longer hard-codes the release version. It points at `package.json`, which is the source of the version
- Test totals are no longer hard-coded in the README, development guide, or security guide. The tests badge follows the `test.yml` workflow status
- Handbook pages (README, `docs/*`, `SECURITY.md`, `CONTRIBUTING.md`, and `.github/copilot-instructions.md`) describe 1.13.0 and the Obsidian publisher
- Corrected drift against the code: `scan.ignore` (there is no `scan.exclude`), `publish` has no `--dry-run`, CI installs with `npm ci`, the publish workflow is `repolens.yml`, diagrams are Unicode, and local files use two filename schemes. `outputs.pages` stays the frozen allowlist; the generator still emits the full 17-document plan unless `documentation.sections` or `features` filters it

## 1.12.4

### Security

- GitHub Wiki git commands use an argument array. The token is passed with `http.extraheader` and is no longer written into the clone URL or `origin` remote
- Wiki page names and generated document names cannot leave their output directory
- `documentation.output_dir` must stay inside the repository. Absolute paths and `..` are rejected
- Scan results that resolve outside the repository root are dropped, and absolute `scan.include` patterns are rejected
- Monorepo workspace globs that point outside the repository are ignored
- YAML configs are size-capped and alias-capped before `js-yaml` parses them. The js-yaml 4 schema is unchanged
- Notion, Confluence, GitHub, and Discord error bodies are truncated and redacted before they are logged
- Confluence URLs with embedded credentials, or a scheme other than http/https, are rejected
- Discord webhooks must be `https` and time out after 15 seconds
- AI startup logs no longer print a prefix of the API key
- Secret detection covers fine-grained GitHub tokens (`github_pat_`), `gho_` / `ghu_` / `ghr_` tokens, and npm tokens
- `Retry-After` values that are not seconds or an HTTP date no longer become `NaN` delays
- Browser signup links are opened without a shell
- GitHub Actions: test and security jobs are `contents: read`. `id-token: write` is only on the npm publish job. The token-present check no longer prints the token length
- Test workflow runs on Node.js 18, 20, and 22. Node 18 runs `scripts/node18-runtime.js` because Vitest 4 cannot start there (`util.styleText` needs Node 20.12). Node 20 and 22 run the full Vitest suite

### Fixes

- Update checks query `@chappibunny/repolens` on the npm registry. The cache file uses the real home directory on Windows and Unix
- `repolens init` in CI, tests, and non-TTY sessions scaffolds files instead of exiting before writing anything
- `repolens demo --target` looks for `.repolens.yml` from the target directory, so a demo of another folder does not scan the shell's current repository
- `repolens feedback` exits 2 when there is no terminal, and exits 1 when sending fails
- Unknown flags and missing `--config` / `--target` values exit 2. `--help` and `--version` work before or after the command
- `repolens --version` and `repolens --help` from the installed binary do not load the scanner or telemetry
- Empty repositories finish the scan with a warning instead of looking like a hung run. Binary files and files over 1 MB are not parsed as source
- Git renames in `git diff --name-status` record the new path. Unsafe diff refs are ignored instead of being interpolated into a shell command. A missing repo or ref no longer prints git's usage text, and the diff runs in the scanned repository rather than whatever directory the shell happened to be in
- Branch filters escape regex metacharacters, so a pattern like `release/*)` does not throw
- Confluence page-cache filenames cannot contain path separators from the branch name
- Notion block pagination stops if a cursor repeats

### Dependencies

- `dotenv` 18.0.8 (`import "dotenv/config"` is unchanged; Node `-r dotenv/config` preload was removed upstream)
- `tinyexec` 1.3.1 (dev dependency, Node 18+)
- js-yaml stays on 4.x, Vitest stays on 4.x, and `@sentry/node` stays on 10.x so `engines` can remain `>=18`

## 1.12.3

### Security

- Bump runtime `js-yaml` to 4.3.2 (merge-key CPU limit and `!!omap` duplicate-key complexity fixes)
- Bump transitive `source-map-js` to 1.2.2 (CVE-2026-93749)
- Bump transitive `postcss` to 8.5.31 (Dependabot #8 requested 8.5.25; 8.5.31 includes those fixes)
- Bump `vitest` and `@vitest/mocker` to 4.1.12 (Dependabot #10 requested 4.1.11; 4.1.12 is the current 4.1 release and includes that fix)
- No patched `braces` release exists for GHSA-vfj7-8cjw-p6xm (latest is 3.0.3, which the advisory covers). The release audit now checks production dependencies only and waives that one advisory. Any other high or critical runtime finding still fails the job. See `scripts/audit-waivers.json` and `SECURITY.md`.

### Packaging

- Require Node.js `>=18` (`engines`), matching built-in `fetch` and `node:readline/promises`
- Add an `exports` map. `main` now points at `src/index.js`, so importing the package does not run the CLI
- Keep the `repolens` binary on `bin/repolens.js`
- Replace `node-fetch` with the built-in `fetch` (`AbortSignal.timeout` for the update check)
- Move `@sentry/node` to `optionalDependencies`. Telemetry and feedback no-op when it is not installed
- Stop publishing the `docs/` handbook. Runtime document generation stays in `src/docs/`

### CI

- Publish Documentation runs on pushes to `main` and manual dispatch, and skips `dependabot[bot]`, because publisher secrets are not available on Dependabot branches
- Add a Test workflow that runs `npm test` on pull requests and branch pushes
- CI installs with `npm ci` so the committed lockfile is what runs. A fresh `npm install` on npm 10 crashes while resolving Vitest 4.1 optional peers
- Release workflow publishes with `npm publish --provenance` (requires an `NPM_TOKEN` Actions secret)

### Fixes

- `docs:publish` discovers `.repolens.yml` from the current directory instead of `../../.repolens.yml`
- `release:check` runs `npm pack --dry-run`

## 1.12.0

### 🛡️ Security Pattern Detection

New static analysis for security anti-patterns with CWE classification:

- **16 anti-patterns** across 8 categories: Code Injection (eval), XSS (innerHTML), SQL Injection, Command Injection, Path Traversal, Prototype Pollution, Hardcoded Credentials, Insecure Randomness, ReDoS
- Each finding includes severity (high/medium/low), file location, code snippet, and CWE ID
- New renderer: `renderSecurityHotspots()` with severity breakdown, category grouping, and remediation guidance
- New document type: **Security Hotspots** (`security_hotspots`)
- Skips test files, build outputs, configs, `.min.js`, `.d.ts` to reduce noise
- 30 new tests in `security-patterns.test.js`

### 📊 Complexity & Code Health Scoring

Cyclomatic complexity analysis with unified health scoring:

- **Per-file and per-function complexity**: Counts if/else/for/while/case/catch/&&/||/??/ternary with comment and string stripping
- **Unified health score** (0–100, A–F grades) per module synthesizing:
  - Cyclomatic complexity penalties
  - Coupling metrics (fan-in × fan-out from dependency graph)
  - JSDoc documentation coverage
  - Security findings severity
- New renderer: `renderCodeHealth()` with grade distribution, hotspot table, top complex functions, and scoring methodology
- New document type: **Code Health** (`code_health`)
- 41 new tests in `code-health.test.js`

### 📝 JSDoc/TSDoc Extraction

API Surface enrichment with documentation extraction:

- Parses `@param`, `@returns`, `@deprecated`, `@example`, `@throws`, `@since` tags
- Enriches API Surface document with parameter types, descriptions, and deprecation notices
- Coverage reporting (e.g., "89/167 exports documented (53%)")
- 16 new tests in `jsdoc-analyzer.test.js`

### 📈 Numbers

- **17 document types** (up from 15): added Security Hotspots + Code Health
- **480 tests** passing across 25 test files (up from 393 across 22)
- **12 analyzers** in the pipeline

## 1.11.0

### 🧙 Smart URL Parsing in Wizard

The init wizard now intelligently parses URLs you paste, automatically extracting the right values:

**Confluence:**
- Paste a full page URL → wizard extracts base URL, space key, AND page ID
- No more confusion between base URL vs page URL
- Space key clearly explained (examples: `DOCS`, `ENG`, `~username` for personal)
- Validates credentials immediately by testing connection to your space

**Notion:**
- Paste a full Notion page URL → wizard extracts the 32-char page ID automatically
- Tests connection immediately and confirms your integration has access
- Clear step-by-step instructions with browser auto-open for integrations page

### 🌐 Multi-Language Scan Presets

The wizard now supports **8 language/framework presets**:

| # | Preset | Languages | Best For |
|---|--------|-----------|----------|
| 1 | **Universal** | All (JS, TS, Python, Go, Rust, Java, Ruby, PHP, C#, Swift, Kotlin, Scala, Vue, Svelte) | Polyglot projects |
| 2 | Next.js / React | TypeScript, JavaScript | React frontends |
| 3 | Express / Node.js | TypeScript, JavaScript | Node.js backends |
| 4 | **Python** | Python | Django, Flask, FastAPI |
| 5 | **Go** | Go | Standard Go layout |
| 6 | **Rust** | Rust | Cargo projects |
| 7 | **Java/Kotlin/Scala** | JVM languages | Maven/Gradle |
| 8 | JavaScript/TypeScript | JS/TS only | Legacy JS projects |

**Universal is now the default** — no more "0 modules detected" because of language mismatch!

### 🔐 Critical .env Reminder

After collecting credentials, the wizard now prominently displays:
```
┌────────────────────────────────────────────────────────────┐
│ IMPORTANT: Your credentials are in .env but not loaded yet │
│ Run this BEFORE 'repolens publish':                         │
│                                                              │
│   source .env                                               │
└────────────────────────────────────────────────────────────┘
```

### 🧪 New Tests

- 13 new tests for URL parsing functions (`parseConfluenceUrl`, `parseNotionInput`)
- Total: 393 tests passing

## 1.10.0

### ✨ Interactive Init is Now Default

- **`repolens init` is now fully interactive**: No more `--interactive` flag needed — the wizard runs by default
- **Use `--quick` to skip the wizard**: For CI or minimal scaffolding, use `repolens init --quick`
- **Comprehensive wizard**: Configures ALL publishers (Notion, Confluence, GitHub Wiki), not just Notion
  - Collects credentials for each selected publisher
  - Guides AI provider selection with environment validation
  - Discord webhook configuration
  - Branch filtering for Notion/Confluence publishing
  - Shows clear summary of GitHub Actions secrets needed
- **Credentials written to `.env`**: All collected credentials are saved locally (gitignored)
- **Better validation**: Shows specific status for each credential (✓ set vs ○ needed)

### 🤖 AI Setup from CLI

- **Browser auto-open**: Wizard offers to open API key signup pages (OpenAI, Anthropic, Google) in your browser
- **API key validation**: Tests your AI key immediately after you paste it — confirms it works before saving
- **GitHub Token testing**: Validates existing `GITHUB_TOKEN` works with GitHub Models
- **Clear feedback**: Shows ✓ valid / ⚠ invalid with specific error messages
- **Writes all config**: `.env` now includes `REPOLENS_AI_ENABLED=true` and `REPOLENS_AI_PROVIDER=...`

### 🔧 AI Diagnostics

- **Better error messages**: AI failures now show the actual reason (e.g., "Missing API key (expected REPOLENS_AI_API_KEY)")
- **Config logging**: First AI call logs the provider, model, and key prefix being used
- **Workflow template updated**: Default workflow now shows both GitHub Models (free) AND OpenAI options with clear comments

## 1.9.12

### 🐛 Bug Fixes

- **PR comment failure no longer crashes publish**: 403 errors from `upsertPrComment` are now caught and logged as warnings instead of crashing the entire workflow

## 1.9.11

### 🐛 Bug Fixes

- **Fixed uninstall hang**: Refactored to use `promptYesNo` helper instead of raw readline (stdin was not properly closing)

## 1.9.10

### 📹 Documentation

- **Fixed demo video link**: Use text link instead of thumbnail (Loom CDN requires specific sharing settings)

## 1.9.9

### 🐛 Bug Fixes

- **Fixed cache age calculation**: Use `Math.max(0, ...)` to prevent negative age due to filesystem timestamp precision

## 1.9.8

### 📸 Documentation

- **Added publisher screenshots**: README now shows Notion and Confluence output examples in 2-column layout
- **Organized assets**: Moved screenshots to `assets/` folder with consistent naming

## 1.9.7

### 📹 Documentation

- **Fixed demo video embed**: Use Loom thumbnail with link (iframes don't render in GitHub markdown)

## 1.9.6

### 📹 Documentation

- **Updated demo video**: README now embeds new Loom demo video

## 1.9.5

### ✨ UX Improvements

- **AI Provider Presets**: New `REPOLENS_AI_PRESET` environment variable for one-line AI setup. Supports `github`, `openai`, `anthropic`, and `google` presets that automatically configure provider, base URL, and model.

- **Progress Indicator**: Document generation now shows step-by-step progress: `[1/15] Generating executive_summary...`, `[2/15] Generating business_domains...`, etc.

- **Config Typo Detection**: `repolens doctor` now detects typos in config keys and suggests corrections using Levenshtein distance. For example: `Unknown config key "projet" — did you mean "project"?`

- **Cache Age Display**: Publishing shows when the cache was last updated: `Cache: 5/15 documents unchanged (last run: 2h ago)`.

- **Verbose Export**: The `--verbose` flag and `isVerbose` constant are now exported from logger for use by plugins and custom scripts.

### 🧪 Tests

- Updated doc-cache tests to verify new `{ cache, age }` return format
- **380 tests passing** across 22 test files

## 1.9.3

### ✨ Premium Deterministic Documentation

**Major overhaul of all 6 AI-fallback document generators.** Deterministic mode now produces documentation quality comparable to AI-enhanced mode:

- **Executive Summary**: Complete rewrite with health scoring (0-100 scale), monorepo structure detection, module composition breakdown by layer, codebase health tables with status indicators, key data flow summaries with criticality markers, and strategic observations based on actual patterns.

- **System Overview**: Enhanced with route pattern descriptions, dependency graph metrics, hub module analysis, and detailed route summaries explaining what each pattern (API, page, SSR) means.

- **Business Domains**: Rich domain capability descriptions, cross-domain dependency analysis with full module paths, domain health summary table, and business impact assessment per domain.

- **Architecture Overview**: Pattern explanation with benefits, system layers table with architectural insights, dependency health metrics, strengths and concerns sections, and hub module highlighting.

- **Data Flows**: Flow diagrams with step-by-step breakdowns explaining what each step does, shared libraries context, import network statistics, and actionable recommendations.

- **Developer Onboarding**: Getting Started checklist, codebase-at-a-glance statistics, key routes with explanations, framework and language learning tips, common pitfalls section, and module importance ratings.

**18+ new helper functions** added for intelligent content generation:
`inferDomainCapability()`, `getLayerResponsibility()`, `calculateHealthScore()`, `formatFileScale()`, `describeRoutePattern()`, `inferFrameworkPurpose()`, `explainPattern()`, `getBenefitsForPattern()`, `getLayerInsight()`, `getFrameworkArchitecturalImplication()`, `getLanguageImplication()`, `inferPageDescription()`, `inferAPIEndpointPurpose()`, `inferPackageDescription()`, `inferStepPurpose()`, `shouldStartHere()`, `getFrameworkLearningTip()`, `getLanguageLearningTip()`, `getModuleImportance()`

### 🔧 Why This Matters

Users without AI API keys now get production-quality documentation instead of sparse placeholders. The deterministic output includes:
- Health scores and assessments
- Business capability descriptions
- Architectural pattern explanations
- Actionable recommendations
- Framework-specific learning tips
- Rich tables with insights

### 🧪 Tests

- **380 tests passing** across 22 test files
- All deterministic enrichment tests updated and passing

## 1.9.2

### 🐛 Bug Fixes

- **Notion duplicate pages fixed**: Publishing no longer creates duplicate pages on every release. Added Notion Search API as primary lookup method for existing pages (more reliable than child block iteration), with case-insensitive title matching fallback.
- **Confluence empty pages fixed**: Executive Summary, System Overview, Business Domains and other AI-generated docs now publish correctly to Confluence. Added defensive null/empty content checks with helpful fallback messages instead of blank pages.
- **Document generation validation**: All document generators now validate output and provide error placeholders if generation fails, ensuring publishers always have content to work with.
- **Notion publisher robustness**: Now iterates over all rendered pages (not just config-defined ones), with content length logging for debugging.

### 🧪 Tests

- Added test for `markdownToConfluenceStorage` handling of empty/null content
- **380 tests passing** across 22 test files

## 1.8.2

### 🐛 Bug Fixes

- **Uninstall crash fixed**: `repolens uninstall` crashed with `Cannot read properties of undefined (reading 'trim')` when run via `npx`. The readline prompt used the callback-based `node:readline` API incorrectly with `await`. Fixed by wrapping in a proper Promise with null guard.

### ✨ AI Auto-Detection

- **GITHUB_TOKEN auto-enables AI**: `demo`, `publish`, and `init` commands now detect `GITHUB_TOKEN` in the environment and automatically enable AI-enhanced docs via GitHub Models (free). No manual configuration needed.
- **Workflow template enables AI by default**: The generated `.github/workflows/repolens.yml` now has `REPOLENS_AI_ENABLED`, `REPOLENS_AI_PROVIDER`, and `GITHUB_TOKEN` enabled (not commented out) since GitHub Models is free.
- **Init auto-configures AI**: Non-interactive `repolens init` writes `ai.enabled: true` and `ai.provider: github` to `.repolens.yml` when `GITHUB_TOKEN` is detected.
- **Better AI messaging**: Demo and publish commands show prominent status about AI mode (enabled/deterministic) with specific guidance on what AI adds.
- **Sharper deterministic upsell**: All 6 fallback document types now explain exactly what AI adds (e.g., "adds plain-language explanations, strategic recommendations, and risk assessments") and mention `GITHUB_TOKEN` auto-detection.

### 📖 Documentation

- **Scoped package name everywhere**: All user-facing docs now use `npx @chappibunny/repolens` instead of bare `repolens`. Added warning about the squatted `repolens@0.0.1` placeholder package on npm.
- Updated: README.md (commands table + warning), TROUBLESHOOTING.md, MIGRATION.md (6 instances), KNOWN_ISSUES.md (2 instances), bug report template.

## 1.8.1

### 📖 Documentation Refresh

- **README overhaul**: Updated test badge (379 passing), version reference (v1.8.1), document count (15 types), expanded audience table to include all 15 documents (GraphQL Schema, TypeScript Type Graph, Dependency Graph, Architecture Drift), added `uninstall` and `uninstall --force` to commands table.
- **DEVELOPMENT.md**: Updated test coverage (379 across 22 files), expanded test suite description to cover all test categories, fixed tarball version in install example.
- **CLI version test**: Now reads version from `package.json` dynamically instead of hardcoding — won't break on future version bumps.

## 1.8.0

### ✨ GitHub Models — First-Class AI Provider

- **GitHub Models provider**: Added `github` as a native AI provider. Uses the OpenAI-compatible endpoint at `models.inference.ai.github.com` with automatic `GITHUB_TOKEN` authentication — no extra API keys needed in GitHub Actions.
- **Zero-config AI in CI**: When `ai.provider: github` is set in `.repolens.yml`, RepoLens uses the default `GITHUB_TOKEN` injected by GitHub Actions. No secrets to create or manage.
- **Config-driven AI settings**: `ai.enabled`, `ai.provider`, `ai.model`, `ai.temperature`, and `ai.base_url` in `.repolens.yml` are now fully respected at runtime (env vars still take precedence). Previously these config values were ignored.
- **Init wizard fixes**: Provider selection now uses correct runtime values (`github`, `openai_compatible`, `anthropic`, `google`) instead of mismatched labels. The wizard now emits `ai.provider` to the generated YAML. Added `github_wiki` to publisher choices.
- **Demo AI upsell**: `repolens demo` now shows a hint about GitHub Models (free) when AI is not enabled, guiding users to `repolens init`.
- **Uninstall command**: `repolens uninstall` removes all RepoLens-generated files (`.repolens/`, `.repolens.yml`, workflow, `.env.example`, `README.repolens.md`) with confirmation prompt and `--force` flag.
- **Doctor validation**: `repolens doctor` now checks for `GITHUB_TOKEN` when provider is `github`, and `REPOLENS_AI_API_KEY` for other providers.

### 📖 Documentation

- Updated AI.md, ENVIRONMENT.md, ONBOARDING.md, README.md with GitHub Models as recommended provider
- Init templates (.env.example, workflow, README) include GitHub Models setup instructions
- Onboarding shows dual-track: Option A (GitHub Models, free) and Option B (OpenAI / other)

### 🧪 Tests

- 29 new tests: provider config fallbacks, `isAIEnabled` with config, `getAIConfig` with config, GitHub Models defaults, init wizard content, doctor env validation, uninstall command (5 scenarios)
- **379 tests passing** across 22 test files

## 1.7.1

### 🛡️ AI Output Guardrails

- **System prompt hardening**: Added anti-conversational rules — AI now instructed to never offer additional work, never ask questions, never use second-person address (except onboarding), and to back every claim with context evidence.
- **Evidence-only constraints**: Architecture weaknesses, exec summary risks, and onboarding complexity hotspots now require concrete evidence from context data (cycle counts, coupling metrics, orphan files). No speculation.
- **Output sanitizer**: New `sanitizeAIOutput()` strips conversational patterns (`"If you want"`, `"I can produce"`, `"Shall I"`, `"Let me know"`) from both structured JSON and plain-text AI responses before they reach documents.
- **Structured renderer sanitization**: `renderArchitectureOverviewJSON` now sanitizes weakness bullet items, removing conversational lines even if they survive prompt-level constraints.
- **Dual-path coverage**: Sanitization applies to both structured JSON mode (Path A) and plain-text fallback (Path B), closing all AI output paths.

## 1.7.0

### ✨ Features

- **Dependency-weighted module roles**: Module catalog now shows import-based role labels (e.g. "Orchestrator — coordinates 54 modules", "Critical shared infrastructure — imported by 55 modules") derived from real dependency graph metrics.
- **Context-aware route map**: CLI tools now get a helpful explanation ("This project is a CLI tool — it does not expose HTTP routes") instead of an empty route table with a stale footer.
- **Verified architecture patterns**: Detected patterns now include confidence labels (e.g. "naming only" vs evidence-backed) based on dependency graph verification.
- **Import-chain data flows**: Data flows are now traced from real entry points via import chains, replacing hardcoded template flows. Shows actual module dependencies and downstream traces.
- **CLI-aware tech stack labels**: All 4 key documents (Executive Summary, System Overview, Architecture Overview, Developer Onboarding) now show "N/A (CLI tool)" instead of "Not detected" for Frameworks and Build Tools when the project is a CLI tool.
- **Test flow filtering**: Test file flows are now filtered from Executive Summary, Data Flows, and Developer Onboarding documents, keeping output focused on production code paths.
- **Hub flow cleanup**: Integration flows derived from dependency graph hubs no longer list test files as importers in their step chains.

### 🐛 Bug Fixes

- **GraphQL false positives**: The GraphQL analyzer now excludes test files and its own analysis/rendering source files from scanning, preventing self-detection of library patterns (e.g. detecting "Apollo Server" from regex pattern strings).
- **GraphQL pattern precision**: The `graphql-js` detection pattern now uses word boundaries (`\bGraphQLSchema\b`) to avoid false matches from function names like `renderGraphQLSchema`.
- **Change impact noise filtering**: Architecture diff now filters `node_modules/`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `.repolens/`, and `.git/` from both the Impacted Modules list and the file lists (Added/Removed/Modified).
- **Zero-value suppression**: Documents no longer show "serves 0 application pages" or "0 API endpoints" for CLI tools — these rows are conditionally hidden when values are zero.
- **Module label enrichment**: `describeModule()` now recognizes 6 additional module types (plugin, prompt, provider, generate/section, ai/ml), reducing generic "Application module" fallbacks.

## 1.6.0

### ✨ Features

- **Deterministic enrichment**: All 6 AI-enhanced document types now produce significantly richer output when running without AI integration. Fallback generators receive dependency graph stats, data flows, monorepo info, routes, drift results, and module type classifications.
- **Executive Summary**: Now includes module composition breakdown, monorepo structure, codebase health metrics (cycles, orphans, hubs), data flow summaries, and test framework info.
- **System Overview**: Now includes module architecture by type, route summary (pages + APIs), dependency graph stats with hub modules, and monorepo info.
- **Business Domains**: Now maps routes to domains and shows cross-domain dependency hubs.
- **Architecture Overview**: Now includes module layers by type, dependency health with strengths/concerns heuristics, hub modules, architecture drift summary, and monorepo architecture.
- **Data Flows**: Now generates additional flows from dependency graph hub chains when heuristic flows are sparse, shows shared library and external service dependencies per flow, and includes import network summary.
- **Developer Onboarding**: Now includes monorepo navigation, key routes to explore, data flow overview, integration point warnings, module type classification in the module table, and test framework quickstart.
- **Activated dead code**: `identifyFlowDependencies()` from `flow-inference.js` is now imported and used in the data flows fallback to enrich each flow with shared library and external dependency context.

### 🧪 Test Coverage

- **Deterministic enrichment tests** (`tests/deterministic-enrichment.test.js`): 36 tests covering all 6 enriched fallback generators — module composition, monorepo sections, dependency health, route summaries, data flow generation from dep graph, backward compatibility.
- **347 tests** passing across **22 test files** (up from 311/21).

## 1.5.3

### 🔧 Improvements

- **CI test gate**: Publish workflow now runs the full Vitest suite before publishing. The `publish` job requires both `security` and `test` jobs to pass.

### 🧪 Test Coverage

- **Renderer unit tests** (`tests/renderers.test.js`): 33 tests covering all four `render.js` exports (`renderSystemOverview`, `renderModuleCatalog`, `renderApiSurface`, `renderRouteMap`), `renderSystemMap` (with/without depGraph, categories, limits), and `renderDiff.js` (`buildArchitectureDiffData` route detection, `renderArchitectureDiff` truncation).
- **311 tests** passing across **21 test files** (up from 278/20).

## 1.5.2

### 🐛 Bug Fixes

- **retry-after: 0 honoured**: Fixed falsy-zero bug in `fetchWithRetry` where `retry-after: 0` header was ignored (fell through to `baseDelayMs`). Now properly honours the server's hint, even when it's zero.

### 🧪 Test Quality

- **Mock HTTP server integration tests** (`tests/http-integration.test.js`): 17 tests exercising `fetchWithRetry` against a real local HTTP server — retry on 429/500, timeout handling, header validation, Notion/Confluence block/format generation.
- **Rate-limit concurrent stress tests** (`tests/rate-limit-stress.test.js`): 9 tests firing 20–50 parallel requests through the token bucket to verify throttling, deadlock freedom, burst behaviour, and `batchRequests` concurrency control.
- **Watch mode test refactor** (`tests/watch.test.js`): Replaced fake timers with real temp directories and real `fs.watch` events. Tests now create actual files, observe filesystem watcher callbacks, and verify debounced rebuilds without `vi.useFakeTimers()`.
- **278 tests** passing across **20 test files** (up from 251/18).

## 1.5.1

### 🐛 Bug Fixes

- **[object Object] rendering fix**: All 6 structured AI renderers now use safe coercion helpers (`safeStr`, `toBulletList`, `toHeadingSections`) that handle strings, arrays, objects, and null values robustly. Prevents `[object Object]` from appearing in Notion/Confluence/Markdown output when AI returns unexpected shapes.

### 🔧 Improvements — Robustness

- **Fetch timeout**: All HTTP requests via `fetchWithRetry` now enforce a 30-second timeout (configurable via `timeoutMs`). Prevents publishers from hanging indefinitely on stalled connections. `AbortError` is converted to a friendly timeout message.
- **Per-document error isolation**: Extended analysis (GraphQL, TypeScript, dependency graph, drift detection) now wraps each phase in try/catch. A failing analyzer no longer blocks the entire doc generation pipeline.
- **Partial-success publishing**: Publisher orchestration no longer throws on the first failure. If Notion fails but Confluence/Markdown succeed, all remaining publishers still run. Failures are logged as warnings. Only throws if *all* publishers fail.

### 📊 Test Coverage

- **251 tests** passing across **18 test files** (up from 224/17).
- New `tests/robustness.test.js` with 27 tests covering: rate limiter, context builder, flow inference, Discord integration, PR comment module, telemetry, write-doc-set file I/O, fetch timeout, doc generation error isolation, and partial-success publishing.

## 1.5.0

### 🚀 New Features (Tier 3 — Differentiation)

- **Document caching**: Hash-based caching skips redundant API calls for unchanged documents. Notion, Confluence, and GitHub Wiki publishers now receive only changed pages; Markdown always gets the full set. Cache persists in `.repolens/doc-hashes.json`.
- **Structured AI output**: AI sections now request JSON-mode responses with schema validation. If JSON parsing or schema validation fails, a single re-prompt is attempted before falling back to plain-text AI, then deterministic generation. All 6 AI document types have JSON schemas and Markdown renderers.
- **Multi-provider AI**: Added native adapters for Anthropic (Messages API) and Google Gemini alongside existing OpenAI-compatible support. Set `REPOLENS_AI_PROVIDER` to `anthropic`, `google`, or `openai_compatible` (default). Azure OpenAI uses the OpenAI-compatible adapter.
- **Monorepo awareness**: Automatic detection of npm/yarn workspaces, pnpm workspaces, and Lerna configurations. Scan results include workspace metadata. System Overview renderer shows package inventory table. AI context includes monorepo structure.
- **CODEOWNERS integration**: Parses `CODEOWNERS` / `.github/CODEOWNERS` / `docs/CODEOWNERS` files. Maps file ownership to modules via last-match-wins pattern matching. Module Catalog now displays an "Owners" column when CODEOWNERS is present. Ownership data is included in artifacts.

### 📊 Test Coverage

- **219 tests** passing across **17 test files** (up from 188/16).
- New `tests/tier3.test.js` with 31 tests covering caching, monorepo detection, CODEOWNERS parsing, multi-provider AI config, and structured output rendering.

## 1.4.0

### 🐛 Bug Fixes (Tier 1 — Production)

- **Confluence CDATA injection**: Code blocks containing `]]>` no longer break Confluence XML storage format. Applied standard CDATA escape pattern (`]]]]><![CDATA[>`).
- **Discord branding**: Replaced 3 leftover "RABITAI" references with "RepoLens" in Discord webhook embeds (title, footer, error title).
- **CLI branding**: Updated 2 remaining "RABITAI" banner strings to "RepoLens" in CLI output and help text.
- **Markdown publisher missing mappings**: Added 9 missing document-type filename mappings (`executive_summary`, `business_domains`, `architecture_overview`, `data_flows`, `developer_onboarding`, `graphql_schema`, `type_graph`, `dependency_graph`, `architecture_drift`). All 15 document plan keys now map to output filenames.
- **Relative link rewriting**: Notion and Confluence publishers now strip relative markdown links (`./path.md`, `../path.md`) that can't resolve in external platforms. Links are replaced with their display text.

### 🔧 Improvements (Tier 2 — Robustness)

- **Generic domain defaults**: Replaced 12 fintech-specific domain hints with 15 universally applicable domains (Authentication, Analytics, Content Management, Search, Notifications, Payments, API Layer, UI Components, Hooks, State, Utilities, Data Layer, Config, Testing, Background Jobs). Domain inference no longer maps "chart" to "Market Data" in non-finance apps.
- **Real import-based system map**: `renderSystemMap()` now uses actual import edges from the dependency graph analyzer when available, instead of heuristic guessing. Diagram labels indicate whether relationships are from "Real import analysis" or "Heuristic inference".
- **AI context size limiting**: Added `truncateContext()` function to AI prompts with a 12K character cap. Progressive pruning: routes/pages to 15, domains to 8, top modules to 10, then hard-truncate. Prevents token overflow on large codebases.
- **Doctor env var validation**: `repolens doctor` now checks for publisher-specific environment variables (NOTION_TOKEN, CONFLUENCE_URL/EMAIL/API_TOKEN, GITHUB_TOKEN, REPOLENS_AI_API_KEY) and warns when required vars are missing for configured publishers.
- **Truncation warnings**: Renderers now display notes when output is truncated — modules >100 in catalog, routes >200 in route map, files/routes >25 and modules >40 in architecture diff.
- **Watch mode tests**: Added 3 new tests for `src/watch.js` covering no-directory handling, watcher setup, and node_modules filtering.

### 📊 Test Coverage

- **188 tests** passing across **16 test files** (up from 185/15).

## 1.3.1

### 📝 Documentation Overhaul

- **README restructured for marketing & onboarding** — 942 → 270 lines. Pain-focused opening, compact feature table, scannable layout. Previously buried the value proposition under spec-sheet detail.
- **New [ONBOARDING.md](ONBOARDING.md)** — Full step-by-step guide extracted from README (publishers, AI, Notion, Confluence, GitHub Wiki, Discord, CI/CD). Previously 350+ lines inside README.
- **Security & Telemetry sections condensed** — ~200 lines of detail replaced with 3-line summaries linking to SECURITY.md and TELEMETRY.md.
- **22-item feature checklist → 8-row "Why RepoLens" table** — Scannable, benefit-focused instead of spec-sheet.
- **Unified documentation table** — All 10 supporting docs linked from one place.
- **Fixed 11 version references** across docs (1.3.0 → 1.3.1).
- **npm version badge** added to README header.

## 1.3.0

### ✨ New Feature: `repolens demo`

- **Zero-config local preview**: New `demo` command generates documentation locally without any API keys or publisher configuration. Works on any repository, even without a `.repolens.yml` — uses sensible default scan patterns.
- **Instant onboarding**: Run `npx @chappibunny/repolens demo` on any repo to see what RepoLens generates. Output written to `.repolens/` directory.
- **Config-aware**: If a `.repolens.yml` exists, demo uses it. Otherwise, defaults to scanning common source patterns (`js`, `ts`, `py`, `go`, `rs`, `java`, etc.) with standard ignore paths.

### 📝 Documentation

- Added demo command to all documentation: README, STABILITY, ROADMAP, copilot-instructions
- Added "Quick Preview" section to README usage guide
- Updated all version references to 1.3.0

## 1.2.0

### ✨ Config Migration

- **`repolens migrate` now patches `.repolens.yml`**: Automatically adds `configVersion: 1` to legacy config files that are missing it. Creates a `.repolens.yml.backup` before modifying. Supports both `.yml` and `.yaml` extensions, dry-run mode, and graceful handling of parse errors or missing configs.

### � Bug Fixes

- **GitHub Wiki empty pages**: Fixed branch mismatch where `git init` created a `main` branch but GitHub Wiki serves from `master`. Now explicitly initializes with `master` and pushes to `refs/heads/master`. Also added content validation to skip pages with empty content.

### �📝 Documentation

- Updated all documentation to reflect v1.2.0 version references
- Updated TROUBLESHOOTING.md with `migrate` auto-fix hint for missing `configVersion`
- Updated KNOWN_ISSUES.md planned improvements (removed shipped features)
- Updated ROADMAP.md with v1.1.0 shipped items

## 1.1.0

### ✨ GitHub Wiki Publisher UX Enhancement

Major upgrade to the wiki output quality — better information hierarchy, audience-aware navigation, and richer page structure.

- **Audience-grouped Home page**: Pages organized by reader (Stakeholders, Engineers, New Contributors, Change Tracking) instead of a flat list
- **Page descriptions**: Each link on Home includes a one-line summary of the page's purpose
- **Status rail**: Home page now shows a metadata table (project, branch, page count, publisher, source)
- **Recommended reading order**: Guided path through the docs for first-time readers
- **Grouped sidebar**: Navigation split into Overview and Architecture sections (plus Custom Pages)
- **Page metadata headers**: Every page gets a `[← Home](Home)` back-link, audience tag, and branch indicator
- **Cleaner footer**: Compact format with branch context and Home link
- **New constants**: `PAGE_DESCRIPTIONS`, `AUDIENCE_GROUPS`, `SIDEBAR_GROUPS`, `PAGE_AUDIENCE`
- **New helpers**: `getPageDisplayTitle()`, `getCustomPageKeys()`, `wikiLink()`, `pageHeader()`

### 🐛 Bug Fixes
- **Temperature still sent to GPT-5**: `DEFAULT_TEMPERATURE = 0.2` always leaked into API requests even after v1.0.1 fixes — the fallback chain (`temperature ?? aiConfig.temperature ?? DEFAULT_TEMPERATURE`) guaranteed it was never `undefined`. Removed the default entirely; temperature is now only sent when explicitly configured via `REPOLENS_AI_TEMPERATURE` env var or `ai.temperature` in config.

## 1.0.1

### 🐛 Bug Fixes
- **GPT-5 API compatibility**: Use `max_completion_tokens` instead of deprecated `max_tokens` parameter
- **GPT-5 temperature handling**: Omit `temperature` from API requests for models that only support the default value (e.g. gpt-5-mini)
- Removed all hardcoded `temperature: 0.2` overrides from AI section generators
- Removed `REPOLENS_AI_TEMPERATURE` from CI workflow and `.env.example`
- Updated `init` scaffolding to omit temperature from default config

### 🔧 Improvements
- Upgraded GitHub Actions: checkout v4.2.2, setup-node v4.2.0, Node.js 22

## 1.0.0

### 🎉 Stable Release

RepoLens v1.0.0 marks the first stable release with a frozen public API. All CLI commands, configuration schema, and plugin interfaces are now covered by semantic versioning guarantees. See [STABILITY.md](STABILITY.md) for the full contract.

### ✨ New Features
- **GitHub Wiki Publisher**: Publish documentation directly to your repository's Wiki tab
  - Git-based: clones wiki repo, writes pages, commits and pushes
  - Generates `Home.md` index, `_Sidebar.md` navigation, `_Footer.md`
  - Branch filtering via `github_wiki.branches` in `.repolens.yml`
  - Auto-detects repository from `GITHUB_REPOSITORY` env or git remote
  - Token sanitization in error messages (never leaks `GITHUB_TOKEN`)
  - Config: `sidebar` and `footer` toggles
  - 17 tests covering publishing, branch filtering, config validation, and security

### 🐛 Bug Fixes
- **GPT-5 API compatibility**: Use `max_completion_tokens` instead of deprecated `max_tokens` parameter
- **GPT-5 temperature handling**: Omit `temperature` from API requests for models that only support the default value (e.g. gpt-5-mini)
- **Git identity in wiki publisher**: Set committer name/email (`RepoLens Bot`) so CI runners can commit
- **Publisher allowlist**: Added `github_wiki` to `validate.js` publisher validation (was only in `config-schema.js`)
- **Doctor false-success**: `repolens doctor` now correctly exits with code 2 when `runDoctor()` reports failures (previously always printed "validation passed")
- **Feedback exit code**: `repolens feedback` now exits with code 1 when feedback fails to send (previously exited 0)
- **Unknown flags**: `repolens --unknown-flag` now prints an error instead of silently running publish
- **scan.ignore security bypass**: Security validator now checks `scan.ignore` patterns (was incorrectly checking non-existent `scan.exclude`)
- **Domains type mismatch**: Both validators now expect `domains` as an object (was array in security validator, object in schema validator)
- **Plugin publisher crash isolation**: Plugin publisher errors are now caught and logged instead of crashing the pipeline

### ✅ Config Stability
- `configVersion: 1` is now **required** (was optional in schema validator)
- Added `confluence` config section validation (branches array)
- Added `ai.temperature` range validation (0–2)
- Added `ai.max_tokens` range validation (>0)
- AI config values from `.repolens.yml` are now used as fallbacks when env vars are not set

### 🔧 Improvements
- Standardized exit codes: `EXIT_SUCCESS=0`, `EXIT_ERROR=1`, `EXIT_VALIDATION=2` as named constants
- Replaced all `console.log`/`console.warn` in production code with logger utilities
- Removed stale "v0.4.0" references from CLI help text and migrate command
- Sentry DSN moved to `REPOLENS_SENTRY_DSN` env var (with backwards-compatible default)
- Hardcoded email in `init` scaffolding replaced with `your-email@example.com` placeholder

### 📄 Documentation
- Added [STABILITY.md](STABILITY.md): Complete public API contract (CLI, config schema, plugin interface, exit codes, env vars)

## 0.9.0

### ✨ New Features
- **Plugin System** (`src/plugins/`): Extensible architecture for custom renderers and publishers
  - `loader.js`: Resolves and imports plugins from local paths or npm packages
  - `manager.js`: `PluginManager` class — registry, getters, and lifecycle hook runner
  - Plugin interface: `register()` → `{ name, version, renderers, publishers, hooks }`
  - **Custom Renderers**: Plugins can register new document types with `render(context)` functions
  - **Custom Publishers**: Plugins can register new output targets with `publish(cfg, renderedPages)` functions
  - **Lifecycle Hooks**: `afterScan`, `afterRender`, `afterPublish` — transform data or trigger side effects
  - Hooks run in plugin load order; errors are caught per-plugin without breaking the pipeline
  - Config: `plugins: ["./my-plugin.js", "@org/repolens-plugin-foo"]` in `.repolens.yml`
  - Config schema updated: `plugins` array validated, custom publisher names accepted

### 🧪 Tests
- Added 21 new plugin tests + 21 publisher parser tests (185 tests across 15 files)

### 🔧 Output Quality
- **Notion Publisher**: Full table support (table blocks with `table_row` children), blockquote → callout, dividers, numbered lists, h3 headings, inline rich text (`**bold**`, `*italic*`, `` `code` ``)
- **Confluence Publisher**: Rewritten as line-by-line parser — proper `<table>` HTML output, blockquotes → info panels, merged `<ul>`/`<ol>` lists, fixed code block HTML entity escaping bug
- **Renderers**: Tables replace bullet-point lists across all 8 renderers, descriptive prose, removed ASCII banner art
- **Fallback Generators**: All 6 deterministic fallbacks rewritten with tables, descriptive paragraphs, and module descriptions

## 0.8.0

### ✨ New Features
- **GraphQL Schema Detection** (`src/analyzers/graphql-analyzer.js`): Detects `.graphql`/`.gql` schema files, inline SDL via gql tagged templates, 11 library patterns (Apollo, Yoga, Mercurius, Nexus, Pothos, type-graphql, Relay, urql, etc.), and resolver patterns. Parses queries, mutations, subscriptions, object types, enums, inputs, interfaces, unions, scalars, and directives.
- **TypeScript Type Graph Analysis** (`src/analyzers/typescript-analyzer.js`): Parses interfaces (with extends), type aliases (with reference extraction), classes (extends + implements), enums, and generic constraints. Builds relationship graph with deduplication, filtering to project-declared types only.
- **Dependency Graph with Cycle Detection** (`src/analyzers/dependency-graph.js`): Parses ES imports, dynamic imports, CommonJS require, and re-exports. Builds directed adjacency graph with cycle detection via iterative DFS (3-color marking). Tracks hub modules, orphan files, and external dependencies.
- **Architecture Drift Detection** (`src/analyzers/drift-detector.js`): Compares current architecture against stored baseline snapshots. Detects changes across 8 categories (modules, APIs, pages, dependencies, frameworks, circular deps, GraphQL types, file count). Categorizes drifts by severity: 🔴 critical, 🟡 warning, 🟢 info. Baselines auto-saved to `.repolens/architecture-baseline.json`.
- **Extended Analysis Renderers** (`src/renderers/renderAnalysis.js`): Markdown renderers for all 4 new document types with tables, Unicode relationship trees, and severity-grouped reports.
- **4 New Document Types**: `graphql_schema`, `type_graph`, `dependency_graph`, `architecture_drift` — bringing total to 15 audience-aware documents.

### 🧪 Tests
- Added 31 new tests for extended analysis features (121 tests across 12 files)

## 0.7.0

### ✨ New Features
- **Interactive Init Wizard**: `repolens init` — step-by-step configuration wizard with scan presets (Next.js, Express, generic), publisher selection, AI provider setup, and branch filtering (now default behavior; use `--quick` to skip)
- **Watch Mode**: `repolens watch` — watches source directories for changes and regenerates Markdown docs with 500ms debounce (no API calls)
- **Enhanced Error Messages**: Centralized error catalog with actionable guidance — every error now shows what went wrong, why, and how to fix it
- **Performance Monitoring**: Scan, render, and publish timing summary printed after every `publish` run
- **Coverage Scoring Improvements**: New section completeness metric (12 document types tracked), updated health score weights, and `metrics.json` snapshots saved to `.repolens/`

## 0.6.4

### 🔧 Maintenance
- Removed internal infrastructure branding from user-facing documentation
- Re-published to npm with corrected README and CHANGELOG

## 0.6.3

### ✨ New Features
- **User Feedback**: Added `repolens feedback` CLI command for sending feedback directly to the RepoLens team
  - Interactive prompts for name, email, and message
  - Works even when telemetry is disabled — feedback is always accepted

### 🔧 Maintenance
- Updated version references across all documentation
- Added `feedback` to CLI help and command listings

## 0.6.2

### 🐛 Bug Fixes
- **CI/CD**: Fixed release workflow failing with `Cannot find module @rollup/rollup-linux-x64-gnu`
  - Root cause: macOS-generated `package-lock.json` doesn't resolve Linux platform-specific optional dependencies
  - Fix: Changed all CI install steps to `rm -rf node_modules package-lock.json && npm install`
  - Applied to both `publish-docs.yml` and `release.yml` workflows

### 🔧 Maintenance
- Updated version references across codebase
- Updated test assertions for version 0.6.2

## 0.6.1

### 🐛 Bug Fixes
- **Confluence Publisher**: Fixed `version` showing as `[object Object]1`
  - Root cause: `existingPage.version` was the full version object, not just the number
  - Fix: Normalize version to use cached structure with extracted version number
- **Confluence Publisher**: Fixed code block formatting in storage format
  - Implemented 3-step extract→convert→restore pipeline
  - Properly handles fenced code blocks in Markdown→Confluence conversion

### 📦 Package
- Renamed npm package from `@rabitai/repolens` to `@chappibunny/repolens`
- Updated all references across codebase, workflows, and documentation
- Published to npm registry under new scope

## 0.6.0 (Team Features & Observability)

### ✨ New Features

**Discord Integration** (`src/integrations/discord.js`):
- Rich embed notifications with coverage, health score, and change metrics
- Threshold-based notifications (default: >10% change)
- Branch filtering with glob pattern support
- Secure webhook configuration via `DISCORD_WEBHOOK_URL` environment variable
- Color-coded embeds: success (green), warning (yellow), error (red), info (blue)

**Metrics Collection System** (`src/utils/metrics.js`):
- Coverage calculation: weighted average (modules 50%, APIs 30%, pages 20%)
- Health score algorithm: 0-100 rating (40% coverage + 30% freshness + 30% quality)
- Staleness detection: flags documentation >90 days old
- Quality analysis: identifies undocumented modules/APIs/pages with severity levels
- Historical tracking: persists metrics to `.repolens/metrics-history.json`
- Trend indicators: up/down/stable trend detection (>1% threshold)

**Configuration Extensions** (`src/core/config-schema.js`):
- Discord configuration: `discord.notifyOn`, `discord.significantThreshold`, `discord.branches`, `discord.enabled`

**Publishing Integration** (`src/publishers/index.js`):
- Automatic metrics collection after publishing
- Discord notifications sent after successful publish (if configured)
- Branch-aware notification filtering
- Graceful error handling (doesn't fail publish if notifications fail)

## 0.5.0 (Phase 3: Security Audit)

### 🔒 Security Hardening

**Security Utilities** (1,296 lines of new code):
- **Secrets Detection** (`src/utils/secrets.js`):
  * Detects 15+ secret patterns (OpenAI, GitHub, AWS, Notion, etc.)
  * Entropy-based heuristic detection for unknown patterns
  * Automatic sanitization in all logger and telemetry output
  * Functions: `detectSecrets()`, `sanitizeSecrets()`, `isLikelySecret()`
  
- **Config Validation** (`src/utils/validate.js`):
  * Validates configuration against injection attacks
  * Detects: directory traversal, shell injection, command substitution
  * Scans config tree for accidentally included secrets
  * Circular reference handling with depth limit
  * Path validation preventing `..` and absolute paths
  
- **Rate Limiting** (`src/utils/rate-limit.js`):
  * Token bucket algorithm (3 req/sec for Notion and AI APIs)
  * Exponential backoff with jitter (3 retries)
  * Wrapper functions: `executeNotionRequest()`, `executeAIRequest()`
  * Batch request processing

**Runtime Integration**:
- Config loader validates all inputs before loading
- Logger sanitizes all console output automatically
- Telemetry sanitizes error messages before sending to Sentry
- All Notion API calls rate-limited to 3 req/sec
- All AI API calls rate-limited to 3 req/sec

**GitHub Actions Hardening**:
- Actions pinned to commit SHAs (supply chain protection)
- Minimal permissions (`contents: read` or `contents: write` only)
- Security job with npm audit and secrets scanning
- Fail-early strategy on security issues

**Comprehensive Testing**:
- 43 new security tests (fuzzing, injection, boundary conditions)
- Total: 90 tests passing (47 main + 43 security)
- Attack vectors tested: SQL injection, command injection, path traversal, YAML bomb, NoSQL, LDAP, XML injection

**Documentation**:
- New `SECURITY.md` with threat model and security features
- Updated `README.md` with security section
- Updated `PRODUCTION_CHECKLIST.md` with security validation
- Security badge in README

### 📊 Testing
- All 90 tests passing
- 0 vulnerabilities in dependencies (519 packages audited)

## 0.4.3

### 🐛 Bug Fixes
- **Migration Tool**: Fixed over-aggressive npm install removal
  - Now only removes `npm install/ci` from legacy `cd tools/repolens` multi-line blocks
  - Preserves legitimate dependency installation steps in release workflows
  - Fixes YAML corruption that broke workflows with standalone npm ci/install steps
  - Added test case to verify legitimate npm install steps are preserved

## 0.4.2

### 🐛 Bug Fixes
- **Migration Tool**: Fixed duplicate `run:` keys issue when adding environment variables
  - Updated pattern to capture and preserve existing run command
  - Properly positions `env:` block before `run:` with correct indentation
  - Fixes GitHub Actions validation error: "'run' is already defined"
  - Added test case to prevent regression

## 0.4.1

### ✨ New Features

**Migration Command**:
- Added `repolens migrate` command to automatically upgrade workflow files from legacy formats to v0.4.0+
- Auto-detects legacy patterns: `cd tools/repolens`, missing `@latest` suffix, missing Node.js setup, missing environment variables
- Shows preview diff of changes before applying
- Creates backup files (*.backup) for safety
- Supports `--dry-run` flag to preview changes without applying
- Supports `--force` flag to skip interactive confirmation
- Handles multiple workflow files in `.github/workflows/`
- Comprehensive test coverage (7 test cases)

**Migration Detection**:
- Detects outdated `cd tools/repolens` directory changes
- Detects `npx repolens` without `@latest` suffix
- Detects missing `actions/setup-node@v4` setup
- Detects missing environment variables (NOTION_TOKEN, REPOLENS_AI_API_KEY)
- Migrates to `@chappibunny/repolens` scoped package
- Automatically adds AI environment variables to existing env sections
- Skips already-migrated workflows (no-op when up to date)

**Documentation**:
- Added comprehensive migration section to [MIGRATION.md](MIGRATION.md)
- Updated [README.md](README.md) with migration instructions
- Added migration examples to CLI help text
- Updated [RELEASE.md](RELEASE.md) with correct workflow format

### 🐛 Bug Fixes
- Fixed outdated workflow format in RELEASE.md that caused `cd: tools/repolens: No such file or directory` errors

### 📚 Documentation
- Prominently documented workflow migration in MIGRATION.md
- Added troubleshooting section for common migration issues
- Clarified v0.3.0 → v0.4.0 upgrade path
- Added step-by-step migration guide for existing users

---

## 0.4.0

### 💥 Breaking Changes
- **Major architectural transformation**: RepoLens is now an AI-assisted documentation intelligence system
- **New document types**: Added 6 new audience-aware documents (11 total, formerly 6)
- **Three-layer architecture**: deterministic extraction → structured artifacts → AI synthesis
- **Config schema changes**: New sections added: `features`, `ai`, `documentation`, `domains`
- **Default behavior unchanged**: AI features are opt-in via environment variables (deterministic mode by default)

### ✨ New Features - AI-Assisted Documentation

**Multi-Audience Documentation**:
- **Executive Summary**: Non-technical project overview for leadership (500 words)
- **Business Domains**: Functional area descriptions readable by all stakeholders (150 words per domain)
- **Architecture Overview**: Layered technical analysis for engineers (600 words)
- **Data Flows**: How information moves through the system (200 words per flow)
- **Developer Onboarding**: Getting started guide for new contributors (800 words)
- **Change Impact**: Architecture diff with natural language context

**AI Integration**:
- Provider-agnostic design works with any OpenAI-compatible API
- Supported providers: OpenAI (GPT-4, GPT-3.5), Anthropic Claude, Azure OpenAI, local models (Ollama)
- Configurable temperature, max tokens, timeout, and model selection
- Non-blocking AI calls with graceful timeout handling
- Zero hallucination policy: AI receives only structured JSON context, never raw code
- Strict prompts prevent fabrication and enforce word limits

**Intelligent Analysis**:
- **Domain Inference**: Automatically maps folders/files to business domains (Authentication, Market Data, Content, etc.)
- **Context Builder**: Extracts structured artifacts for AI synthesis (no raw code sent to AI)
- **Flow Inference**: Detects major data flows through heuristic pattern matching
- **Deterministic Fallback**: Always generates documentation even if AI unavailable or disabled

**Document Orchestration**:
- New document generation pipeline: scan → generateDocumentSet → writeDocumentSet → publish
- Artifacts saved as JSON in `.repolens/artifacts/` for inspection and debugging
- Backward compatible: Builds legacy renderedPages format for existing Notion integrations

### 🎨 Improvements

**Configuration**:
- New `features` section enables/disables specific documents
- New `ai` section controls AI behavior (enabled, mode, temperature, max_tokens)
- New `documentation` section configures output directory and artifacts
- New `domains` section defines custom business domain mappings
- Extended `SUPPORTED_PAGE_KEYS` with new document types
- All new sections optional for backward compatibility

**Environment Variables**:
- `REPOLENS_AI_ENABLED`: Enable/disable AI features (default: false)
- `REPOLENS_AI_API_KEY`: API key for AI provider
- `REPOLENS_AI_BASE_URL`: Custom provider endpoint (default: OpenAI)
- `REPOLENS_AI_MODEL`: Model to use (default: gpt-4-turbo-preview)
- `REPOLENS_AI_TEMPERATURE`: Creativity level 0.0-1.0 (default: 0.3)
- `REPOLENS_AI_MAX_TOKENS`: Token limit per request (default: 2000)
- `REPOLENS_AI_TIMEOUT_MS`: Request timeout (default: 30000ms)

**Documentation**:
- Created comprehensive AI.md guide (350+ lines)
- Added .env.example with all environment variables documented
- Added .repolens.example.yml with complete configuration examples
- Updated README.md with AI features onboarding
- Cost estimates provided for different repo sizes
- Provider setup guides for OpenAI, Anthropic, Azure, local models

**Cost Management**:
- Configurable token limits prevent runaway costs
- Selective document generation (enable only what you need)
- Usage tips in documentation for cost optimization
- Estimates: Small repos $0.10-$0.30, Medium $0.30-$0.80, Large $0.80-$2.00 per run

### 🔧 Technical Changes

**New Modules**:
- `src/analyzers/domain-inference.js` (155 lines): Business domain mapping from paths
- `src/analyzers/context-builder.js` (145 lines): Structured AI context assembly
- `src/analyzers/flow-inference.js` (185 lines): Data flow detection via heuristics
- `src/ai/provider.js` (130 lines): Provider-agnostic AI text generation
- `src/ai/prompts.js` (280 lines): Strict prompt templates preventing hallucination
- `src/ai/document-plan.js` (95 lines): Canonical document structure definition
- `src/ai/generate-sections.js` (240 lines): AI-powered section generation with fallbacks
- `src/docs/generate-doc-set.js` (95 lines): Document generation orchestration
- `src/docs/write-doc-set.js` (75 lines): Write documentation set to disk with artifacts

**Modified Modules**:
- `src/cli.js`: Updated publish flow to use new document generation pipeline
- `src/core/config-schema.js`: Extended validation for new config sections

**Testing**:
- All 32 existing tests passing
- No breaking changes to existing functionality
- Deterministic mode extensively tested

### 📦 Package Changes
- Total additions: 2116+ lines of production code
- New files: 10 (analyzers, AI layer, docs orchestration)
- Modified files: 4 (cli, config schema, documentation)
- Zero new runtime dependencies (uses existing node-fetch, fs, path)
- Optional AI features add no bundle weight when disabled

### 🎯 Philosophy Shift

RepoLens is no longer just a "flashy code intelligence toy" — it's now a **documentation intelligence system** that serves both engineers and stakeholders:

- **Engineers** get technical architecture docs with code-level detail
- **Product/Ops/Leadership** get readable system docs explaining what the code does
- **Deterministic by default** ensures reliability and zero cost baseline
- **AI-enhanced optionally** adds natural language explanations when needed
- **Zero hallucination** via structured context and strict prompts
- **Provider flexibility** prevents vendor lock-in

## 0.3.0

### 💥 Breaking Changes
- **Removed Mermaid diagram system**: Replaced complex SVG/mermaid.ink pipeline with simple Unicode architecture diagrams
- System map now renders as beautiful ASCII art using box-drawing characters
- No longer requires 50MB @mermaid-js/mermaid-cli dependency
- No longer generates or commits SVG files to repository
- Diagrams now always work reliably in Notion and Markdown without external dependencies

### ✨ New Features
- **Automatic update notifications**: CLI checks for new versions and notifies users
- **Version checking in doctor command**: `repolens doctor` now shows if updates are available
- **24-hour cache**: Update checks cached to avoid excessive npm registry calls
- **Non-blocking**: Update check runs in background, doesn't slow down commands

### 🎨 Improvements
- **Unicode Architecture Diagrams**: Clean, always-working diagrams with emoji icons (🎯, ⚙️, 📋, 🔌, 🛠️, ✅, 📦)
- **Simpler workflow**: Removed Mermaid CLI installation and SVG commit steps from GitHub Actions
- **Faster publishing**: No SVG generation or git operations needed
- **Better reliability**: No URL length limits, no image loading issues, no external service dependencies
- **Interactive credential collection**: `repolens init` now prompts for Notion credentials and auto-creates .env file
- **Smart CI detection**: Prompts skip in CI but work via npx

### 🔧 Technical Changes
- Added `src/utils/update-check.js` with version comparison logic
- Integrated update checking at CLI startup (non-blocking)
- Enhanced doctor command with forced version checking
- Simplified `renderSystemMap()` to return plain markdown with Unicode diagrams
- Removed `generateMermaidImageUrl()`, `prepareDiagramUrl()`, and mermaid.ink fallback logic
- Simplified `replacePageContent()` in notion.js - no longer handles image embedding
- Simplified markdown publisher - no longer generates SVG files
- Cleaned up GitHub Actions workflow - removed write permissions and diagram commits

### 📦 Package Changes
- Removed test artifacts from repository (cleaner npm package)
- Updated .gitignore to exclude test files
- Simplified workflow template to use `npx @chappibunny/repolens@latest`

## 0.2.0

- Added interactive credential collection to `repolens init`
- Improved documentation clarity for non-technical users
- Added emoji icons to all documentation pages
- Auto-detection of Notion secrets for seamless publishing
- Branch-aware publishing with title namespacing
- URL length validation for Notion image embeds
- Package.json metadata extraction for tech stack detection

## 0.1.1

- Initial RepoLens CLI
- Added `init` command
- Added `doctor` command
- Added `publish` command
- Added `version` and `help` commands
- Added Notion publisher
- Added Markdown publisher
- Added route map generation
- Added system map generation
- Added architecture diff generation
- Added PR comment publishing
- Added repo structure autodetection in `init`
- Added `.env.example` generation
- Added `README.repolens.md` generation
- Added test coverage for config, init, doctor, markdown publisher, and CLI