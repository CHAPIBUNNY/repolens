# Known Issues & Limitations

This document tracks known issues, limitations, and edge cases in RepoLens. We're committed to transparency about what works, what doesn't, and what we're working on.

**Last Updated:** December 2026  
**Version:** 1.22.1

## Gap test 30 Dec 2026 (fixed in 1.22.1)

- `ask` on a partially analyzed language names the gap. It does not say there are no cycles or hubs for files the graph did not read.
- A project folder named `Identity.API` keeps `.API`. A C# API module is not told HTTP routes were looked for and missed.
- Graph health is not scored when analyzed product files are below the badge share.

## Hands-on accuracy (1.22.0)

- A framework listed only in `devDependencies` is not a product framework. Test runners and build tools still come from development dependencies.
- A Go (or other) repository with source files at the root keeps `.` as a module root even when a folder such as `doc/` also has sources.

## Security boundary validation (1.22.0)

- `repolens boundaries` checks declared import rules against the dependency graph. It does not prove a runtime call, and it does not analyze languages the import graph does not cover.

## Cross-repository analysis (1.21.0)

- `repolens cross-repo` reports only relationships found in manifests and graphs. It does not infer runtime calls between services.

## Honesty fixes (fixed in 1.20.3)

- A JSDoc-only typedef file imported for side effects is not an architecture hub and is not flagged to consider splitting.
- `src/api` in a library with no HTTP routes is "Public library API", not HTTP route handlers. Express, FastAPI, and Next.js API modules still are.

## Review follow-ups (fixed in 1.20.2)

- `where is` is the only question that falls back to a module key. Import and dependent questions use file nodes.
- A JavaScript security scan names C, C++, Swift, Scala, and Kotlin (`.kts`) when those files were not scanned.
- Type-only and deferred cycle citations use the node's file path, including root files such as `a.ts`.

## Gap test 16 Dec 2026 (fixed in 1.20.1)

- `repolens ask` names type-only and deferred cycles instead of saying there are none.
- A JavaScript security scan says it does not cover other languages when those files are present.
- A Go package stays "Go library package" when testdata files share that module (caddy `modules/caddyhttp`).
- A `bin/` directory alone is not a command-line product. A few website scripts are not a second primary language. The empty type graph does not blame `scan.include` when the scan has no TypeScript.

## Review follow-ups (fixed in 1.19.2)

- Colocated `*.test.js` files inside a product folder no longer count as product importers.
- Django, FastAPI, and Flask keep the API route pattern for `controllers` and `handlers`. Go without a web framework does not.
- A user domain hint wins over the Go library "Core Source" label.
- `repolens ask` on an unsupported language searches scanned modules before it says nothing matches. The unsupported notice stays.

## Gap test 9 Dec 2026 (fixed in 1.19.1)

Published 1.19.0 on honojs/middleware, pallets/click, jesseduffield/lazygit, uber-go/zap, jbogard/MediatR, and casey/just:

- Nested Go library packages were "Application module", and zap was a CLI because `internal/readme/readme.go` (`package main`) generates the README. Nested library packages are now "Go library package". A `package main` under `internal/` that is not `internal/cmd` does not set the project kind.
- A template literal route with `${...}` and a `*.test-d.ts` example were listed as HTTP endpoints. They are not. Fixture tokens in `mocks.ts` are not high-severity secrets.
- A Go folder named `app` was "Next.js App Router", and `controllers` was an HTTP API pattern, without a web stack. Both require that evidence now.
- `repolens ask` on Rust said the graph listed no cycles. It now says the language is not supported.
- The system map treated `.Contracts` as a file extension and called file-edge totals "modules".
- A library imported only by its tests was "Shared infrastructure". Test modules no longer count toward that role.
- MCP without `.repolens.yml` now uses the same language detection as `demo` and `ask`.

Still open (not built in 1.19.1):

- No Rust import graph. `ask` "where is X handled" matches file and module names only.
- Python and C# library packages can still be labeled "Application module".

## Go packages next to a cmd tool (fixed in 1.20.0)

A Go module that also contains `cmd/` (grpc-go `29455c7`, `cmd/protoc-gen-go-grpc`) was a command-line interface, and nested packages with no keyword (`balancer/rls`, `internal/transport`) were "Application module". They are "Go library package". `package main` under `cmd/` stays "Go command (package main)". A directory named `router` is an API route pattern only on a web stack. grpc-go's `internal/xds/httpfilter/router` is not an HTTP API. The repository can still be described as a command-line interface when `cmd/` is present. Python and C# library packages can still say "Application module".
- A NuGet `PackageReference` whose sources also sit in the repo (MediatR's `MediatR.Contracts`) is not an internal edge, so that project can look isolated.
- A package workspace can still be told that a high orphan ratio is dead code, including files that only import third-party packages.
- Onboarding can say "Standard toolchain" when the install command is already `cargo build`.

## Go doc comments read as `package main` (fixed in 1.18.0)

`repolens demo` on gin-gonic/gin labeled the root `gin` module "CLI & Commands / Go command (package main)". Every root file is `package gin`. `doc.go` has an indented `package main` example inside a `/* ... */` block comment before the real clause, and `goPackageName()` matched the first `package` token in the file, including comments and strings.

1.18.0 skips line comments, block comments, and string or raw-string literals, then reads the first `package` clause. A real `package main` program is still a command. A leading license block comment still leaves the following clause intact. The module catalog, system overview, business domains, and architecture overview follow that clause.

## Mixed layouts, package managers, and docs sites (fixed in 1.17.5)

A gap test of published 1.17.4 (colinhacks/zod `d40c329`, fastapi/full-stack-fastapi-template `77e550a`, square/retrofit `6b82cb5`, sinatra/sinatra `2e3f791`; cobra `adbc881` was already accurate) found:

- An npm workspace path without a glob (`frontend`) was skipped. The FastAPI template reported one package (`emails`) and called itself a general-purpose project with a standard toolchain. FastAPI lives in `backend/pyproject.toml` (`[tool.uv.workspace] members`) and React, Vite, and Playwright live in `frontend/package.json`.
- zod's `packageManager` is `nub@0.8.3`. Onboarding said `pnpm install` because `pnpm-lock.yaml` is still in the tree. `packages/bench` was a high-priority module.
- retrofit's Astro `website/` was the largest module. Fifty high XSS findings came from generated `website/public/**/script.js`, and the tech stack listed JavaScript and TypeScript. The project was named `retrofit-root`.
- `demo` always diffed `origin/main`. fastapi (`master`) and retrofit (`trunk`) logged a failed diff and the architecture page said no changes.
- A root `hooks/post_gen_project.py` was labeled React Hooks. Sinatra's Rakefile still read as "Standard toolchain" (install was already `bundle install`, not npm).

The fix ships in 1.17.5. Ruby import graphs, Kotlin analysis and FastAPI `@router.get` routes are still not built. A route map that finds none of those says none were detected; it does not invent routes.

The Route Map recognizes top-level TanStack Router root declarations and literal `createFileRoute` calls imported from the React, Solid and Vue router packages. Computed paths are skipped. A file route with server handlers appears as a page. Generated route trees, tests and examples are excluded.

## Go packages, docs sites, and onboarding rank (fixed in 1.17.4)

A gap review of 1.17.3 (zk-org/zk `20fc540`, charmbracelet/bubbletea `585149e`, reduxjs/redux `ce8d836`, pallets/click `08b803c`) found the map describing those repositories wrong in ways 1.17.3 still ships:

- Go modules stopped at the first directory under a module root, so zk's `internal/adapter` (43 files) hid `sqlite`, `lsp`, `handlebars`, `markdown`, `fs`, and `fzf`. One import of a package became an edge to every file in it: bubbletea's tutorial "imported 36 modules" and the next flow step was `clipboard.go`. zk reported 831 import edges for 93 files.
- Where to begin always said `` `main.go` under `cmd/` ``. A library with no `package main` was told the same thing. A tutorial folder named `commands` was enough to call the library a CLI, and zk's LSP adapter was not a second interface.
- `Makefile` (`CGO_ENABLED`, `-tags`), `Taskfile.yaml`, and `tests/*.tesh` were "Standard toolchain".
- `tutorials/` was product code. bubbletea's root package was "Repository root files" and "Leaf (consumed only)" because only tutorials imported it.
- redux's Docusaurus `website/` outranked `src/` and its pages became the route map (`/index`, `/react-redux`, `/reselect`, `/toolkit`). `@theme/*`, `@theme-original/*`, `@site/*`, and `@docusaurus/*` were listed as runtime packages.
- click's `tests/` (more files than `src/click`) was a high-priority core module. Product flows listed `tests/test_utils` as a shared library, and "used by N" counted test importers.
- `docs/conf.py` alone opened a Documentation domain on a repository that already had product source.

The fix ships in 1.17.4. Spring / ASP.NET detection and C# modules split by `.csproj` are still not built.

## Java and C# analysis (new in 1.17.0)

1.17.0 builds the dependency graph and code health for `.java` and `.cs` files. Validated on google/gson, google/guava, mockito/mockito, App-vNext/Polly, and jbogard/MediatR. Edges come from type names, not a compiler, so they are close but not exact:

- A local variable or field spelled like a type (`Builder Builder`) can add an edge to a same-package type of that name. A member call on an unimported type through `var` adds no edge.
- C# extension methods are invisible: a static class used only through `x.WithRetry()` has no incoming edges and can be listed as an orphan.
- Text inside C# interpolated strings and Java text blocks is skipped, so a type used only there is not an edge.
- Two `using` directives on one line after other code (`namespace A; using B;`) can be missed; one per line (the normal layout) is read.
- `<Compile Include>` linked files in a `.csproj` are treated as outside any project.
- External library names are a heuristic: Maven/Gradle `groupId`s or NuGet `PackageReference` names when they match, otherwise the first package / namespace segments.
- Cycles are listed between packages / namespaces (classes of one package referring to each other are not counted). Since 1.17.1 each entry is a strongly connected group with its shortest loop and two-way pairs, so the 50-entry cap no longer applies in practice (mockito: 2 groups). File-level cycles in JavaScript, TypeScript, Python, and Go are still listed one loop at a time and capped at 50.
- Java modules follow packages since 1.17.1 (one module per top-level package below the shared prefix of a `src/main/java` source set; each test source set is one module). C# modules still follow folders, which usually match `.csproj` projects; a large project is one module.
- Frameworks are not detected for Java or C#, and only from the root `package.json` for JavaScript: terrakube (Spring Boot + Elide services, a React UI in `ui/`) is described as a "general-purpose" project. Spring / ASP.NET route and pattern detection is not built.
- Kotlin (`.kt`, `.kts`), Scala, Groovy, Rust, and Swift are still not analyzed. A Java repository with Kotlin sources shows partial coverage.
- Java and C# code tends to score higher on code health than JavaScript, because methods are short. Tests are left out of the score; benchmarks and samples are scored, as for JavaScript.

## terrakube: Java modules, path aliases, project name, cycle lists (fixed in 1.17.1)

A gap test of 1.17.0 on terrakube-io/terrakube (Java Spring Boot services `api`, `executor`, `registry` plus a Vite + React UI) found 5,971 import edges but labelled all 9 modules "Isolated (no imports or importers)", because `api/src/main/java` was one module and nothing crossed modules. The UI's `@/components`, `@/config`, … aliases were listed as six external npm packages, the project was named after the clone folder (`tk`), the onboarding structure table left out `api`, `executor`, and `registry` (their sources were deeper than the folder walk), and the cycle list hit the 50 cap with overlapping loops of one package knot. 1.17.1 splits Java source sets by package (22 modules, 11 with cross-module coupling, `ui/src` "Self-contained"), resolves tsconfig `paths` / `references` and Vite `resolve.alias` (6,433 edges, no alias externals), names the project from `package.json`, Gradle, the git remote, Maven, or a `.sln`, adds top-level folders with a build file as module roots, and groups package cycles into 7 strongly connected groups covering 112 packages.

Remaining limits:

- Vite aliases are read from the config text, not by running it: an alias computed in a function, read from another file, or a regular-expression `find` is not resolved. webpack `resolve.alias` and babel `module-resolver` aliases are not read; their imports stay external unless they start with `@/` or `~/`.
- A top-level folder with a build file (`pom.xml`, `build.gradle`, `*.csproj`, `go.mod`, `Cargo.toml`, `pyproject.toml`, `setup.py`) becomes a module root only for a language detected from files in the first four folder levels or from a build file at the repository root. Nested build folders (`services/api/pom.xml`) are not added.
- Small Java root packages (one `Application.java` file next to the package folders) show as "Isolated" when nothing imports the main class.

## Python deferred imports, submodule resolution, and test labels (fixed in 1.16.5)

A gap test of 1.16.4 on litestar-org/litestar (6aa278b) reported 45 import cycles, 37 of them "High refactor". Most existed only because function-local imports (for example `from litestar.di import Dependency` inside a function in `typing.py`) and `if TYPE_CHECKING:` imports were treated as module-level runtime edges, and because `from litestar import connection, datastructures` was an edge on `litestar/__init__.py` instead of the submodules. The data-flows page also labelled product hubs (`exceptions`, `enums`, `types`) as "Test infrastructure" because `/test|spec/` matched the substring "test" in "litestar".

The fix treats a Python import inside a function or method as deferred and an import under `if TYPE_CHECKING:` as type-only, lists those cycles separately (Low, not counted, same as TypeScript type-only cycles in 1.16.4), resolves `from pkg import submodule` to the submodule when it exists, and matches test/spec labels on path segments and test file names only. litestar now reports 4 circular dependencies (all Medium), 36 type-only cycles, and 12 deferred cycles, with 2,334 import edges (was 2,368).

Limits: a module-level `import` or `from` still counts even when it sits under a plain `if` / `try` (version checks, optional extras). `if __name__ == "__main__":` is the exception as of 1.19.0: those imports run only when the file is executed as a script, so they are deferred and do not count as load-time cycles. Imports in a class body run at class definition time and stay runtime edges. `from pkg import *` still points at the package. A deferred import of an external package is still listed as a dependency, because it runs when the function runs.

## Cycles through imports TypeScript removes (fixed in 1.16.4)

A gap test of 1.16.3 on lukeautry/tsoa (ce4daec) reported 10 import cycles. Nine existed only because TypeScript files imported interfaces (`ExtendedRoutesConfig`) or a class used only as a constructor-parameter type (`MetadataGenerator`) without `import type`. `tsc`, esbuild, swc, and Babel drop those imports, so there is no runtime cycle. The fix treats an import in a `.ts` file as type-only when every imported name is an interface or type alias in the target file or is used only in type positions, and an import in a `.d.ts` file as type-only. In `.tsx` files only the interface / type-alias check applies. Cycles that close through a type-only import are listed under "Type-only cycles" with the type-only links marked *syntax* or *inferred*; they are not counted and do not lower the health score or badge. tsoa now reports 1 circular dependency (typeResolver/members ↔ models).

Limits: inference is off under `verbatimModuleSyntax`, `preserveValueImports`, `importsNotUsedAsValues: "preserve"`/`"error"`, or `erasableSyntaxOnly` (the import stays at runtime), and in files with decorators under `emitDecoratorMetadata`. `tsconfig.json` is read from the nearest directory, following relative `extends` and package `extends` installed in `node_modules`. When part of the `extends` chain is not in the checkout (an uninstalled package, a generated `.nuxt/tsconfig.json`), only interface / type-alias imports count as type-only; a class used only as a type stays a runtime edge. The same applies to a file the tokenizer cannot read cleanly. Other build setups that keep every import (Deno, Babel `onlyRemoveTypeImports`) are not detected from `tsconfig.json`. Names re-exported through `export *` barrels are not followed to their declaration, so an interface imported through a barrel counts as type-only only when it is used only in type positions. External packages are not affected: an npm import used only as a type is still listed as a dependency.

## Workspace edges, unsupported languages, and GraphQL false positives (fixed in 1.16.3)

A gap test of 1.16.2 on trpc/trpc listed its own `@trpc/*` workspace packages as external dependencies and lost the cross-package edges. App-vNext/Polly (C#) got "no circular dependencies" and health 100/100 from one docs script, google/gson (Java) was told to fix `scan.include`, and comments mentioning Apollo or urql produced a GraphQL page on tRPC. 1.16.3 resolves declared workspace packages internally, reports unsupported or partial language coverage instead of a score, detects GraphQL from imports, and skips empty API Surface pages. Java and C# import graphs shipped in 1.17.0.

## Orval's snapshots, samples, and cycles (fixed in 1.16.1)

`repolens demo` on orval-labs/orval (15 packages under `packages/*`) counted about 17,779 source files. Most of them were `__snapshots__` trees, a second copy under `tests/generated`, and `samples/`. That produced roughly 2,132 files with no imports and a type graph full of snapshot types. 1.16.1 leaves snapshot directories (`__snapshots__`, `*.snap`), `sample` / `samples`, `example` / `examples`, `fixture` / `fixtures` / `__fixtures__`, `e2e-fixture` / `e2e-fixtures`, and `generated` out of the file count, orphan list, and type graph. `scan.include_dev_artifacts: true` scans them again. Anything else in `scan.ignore` still applies.

Every cycle was "Priority: High refactor", including core getters that call resolvers that call getters. 1.16.1 keeps High for a cycle across three or more parent directories. A two-directory pair with many imports and calls in both directions is "Priority: Low — mutual recursion, probably intentional; verify". A cycle that exists only through `import type` / `export type` is the same low priority and is not a runtime edge. One import each way, with no real call traffic, is Medium.

`npx @chappibunny/repolens` inside a repo whose `package.json` `devEngines` the host Node does not meet fails before RepoLens starts on npm versions that enforce `devEngines` (newer npm). Node 20's bundled npm does not enforce that field. The check belongs to npm, not this CLI. Use `npx --force --yes @chappibunny/repolens`. `--ignore-engines` does not skip `devEngines`. Details are in [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Express looked like an API service, and Cobra's package was named `root` (fixed in 1.16.0)

`repolens demo` on expressjs/express (5.3.0, no `main` field) called it a production-grade API service with 141 endpoints. Most of those were `app.get` setting lookups (`query parser fn`), JSDoc samples, and routes in `test/` and `examples/`. 1.16.0 treats a description that says framework or library as a library, ignores setting lookups and comment lines, and does not count tests, examples, or docs as the product API. The route map is skipped.

On spf13/cobra the flat package was a module named `root` and the system map showed no relationship to `doc/`. 1.16.0 names that package after the directory (`cobra`) and draws the `doc` → `cobra` edge. Imports that exist only in tests or examples are development tooling on Python and Go, so Flask's `site_app` fixture is not a runtime dependency. Flask's three import cycles and the hubs `globals.py`, `helpers.py`, `typing.py`, and `signals.py` are unchanged: they match the source.

## GitHub App is not registered for you (1.16.0)

`repolens app` and the manifest are in the repo. Creating the app on GitHub, setting the webhook URL, and storing the private key are still owner steps. See [GITHUB_APP.md](GITHUB_APP.md). CI does not use those secrets.

---

## Empty scans on non-JavaScript repos (fixed in 1.15.0)

`init --quick` in 1.14.x wrote JavaScript-only globs (`src/**/*.{ts,tsx,js,jsx,md}`) and `module_roots` such as `app`, `lib`, and `components`. On a Python repository such as psf/requests, `demo` then matched 0 files, wrote near-empty docs, and exited 0.

1.15.0 detects the language and writes fitting globs. `doctor` fails when 0 files match. `demo` and `publish` exit 2 and do not write those docs.

## Watch hangs when nothing matches (fixed in 1.15.1)

After `init --quick` in an empty directory, `module_roots` is `.` (the directory exists) and `scan.include` matches no source files. 1.15.0 `watch` still printed `Waiting for changes...` and waited. 1.15.1 exits 2 and tells you to add source files or fix the globs.

## Output labels that misread a plain-JavaScript library (fixed in 1.15.5)

Running 1.15.4 on mattiasw/ExifReader (a library with a flat `src/` and a build-helper `bin/`) gave twelve wrong or unhelpful results: 65 one-file modules for `src/`, "command-line tool" in the summary and route map, a primary pattern named after `bin/analyze.js`, the CLI description copied onto unrelated patterns, `bin/build-pages.js` typed as a route module, "TypeScript" from a `.d.ts` file and type tests, `tag-filter.js` as "Search & Discovery", a test helper as the biggest coupling hotspot, runtime and development packages in one list, `innerHTML = ''` and build-time `execSync` as high severity, a 100/100 health score next to 16 orphan files, and empty Route Map and GraphQL pages. It also left two 1.15.4 leftovers: every `lib/*` folder in one "Shared Utilities" domain and a noisy "lib Integration Flow". 1.15.5 fixes all of them.

What is still approximate:

- Folders with no domain keyword of their own (`lib/ogg`, `lib/id3v2`) share one **Core Source** domain. RepoLens does not guess a domain name from a folder name. Add `domains` hints in `.repolens.yml` to split them.
- A package with both a library entry and a `bin` is a library unless its `package.json` description does not say library, parser, SDK, toolkit, or framework and says CLI or command-line (in the description or keywords). Python and Go projects have no package metadata check and keep the older pattern-based guess.
- Security findings in `examples/`, `docs/`, `scripts/`, `tools/`, benchmark folders, and `build*.js` files are listed as low severity. A fixed string assigned to `innerHTML` is not reported. `innerHTML` with `${...}` or concatenation still is. Hardcoded credentials keep their own severity everywhere.
- The runtime and development split reads the root `package.json`. A package missing from it counts as runtime only when product code imports it.

## Output labels that misread a mature library (fixed in 1.15.4)

Running 1.15.3 on Borewit/music-metadata (v12, 10 years old) gave nine wrong or unhelpful results: the project named `.` under `--target .`, "Early-stage (1/3 indicators)", `lib/index.ts` as "Search & Discovery", `lib/core.ts` as "Core/kernel architecture", every format folder as "Utility and helper functions", two cycles listed as an architectural pattern, the package's own name as an external dependency, Developer Onboarding listed as a missing AI section after it was written, and data flows with 0 steps. 1.15.4 fixes all nine. Maturity in a shallow clone leaves commit age out of the score. Descriptions of unknown folders are only their name plus "module". (1.15.5 fixes the two leftovers: folders under `lib/` no longer all land in "Shared Utilities", and the "lib Integration Flow" is gone.)

## TYPE_CHECKING imports and coarse patterns (fixed in 1.15.3)

1.15.2 parsed Python imports, including imports that only run under `if TYPE_CHECKING:` or `if typing.TYPE_CHECKING:` (`import typing as t` in click). Those edges showed up as circular dependencies: 10 in click and 12 in httpx. 1.15.3 skips those blocks. 1.16.5 also treats imports inside functions as deferred (not load-time edges) and lists TYPE_CHECKING cycles under Type-only cycles. Node built-ins such as `fs` and `node:path` are not external packages. Go hub tables group files into the `go.mod` package path. Test modules are not evidence for architecture patterns, and "API route pattern" requires a directory named `api`, `routes`, `router`, `endpoint`, `controller`, or `handler`.

## Dependency graph skipped Python and Go (fixed in 1.15.2)

The import graph only read JavaScript and TypeScript. A Python or Go repository (click, httpx, cobra, chi) rendered `No source files were found to analyze for import dependencies.` 1.15.2 parses Python `import` / `from` (including relative imports) and Go imports against `go.mod`. Go `*_test.go` files are not separate modules.

Imports inside comments were edges, which made `tj/commander.js` look circular. Type-only TypeScript imports (`import type`, `export type ... from`) were real cycles in sindresorhus/ky. A template literal produced an external package with an empty name. 1.15.2 ignores comments, strings, type-only imports, and empty specifiers.

Path keywords used to be substrings, so httpx `_main.py` was "AI/LLM integration" and `test/hooks.ts` was "Custom React hooks" without a React import. 1.15.2 matches tokens and cites the path or import. React hook wording requires a `react` import.

## Code health skipped Python and Go (fixed in 1.15.1)

Code health used to score only JavaScript and TypeScript, so `demo` on a Python repository such as psf/requests logged `Code health: no source files analyzed` even after the scan found `.py` files. 1.15.1 scores Python and Go as well. Test modules are skipped.

## 🔄 Migration Tool (`repolens migrate`)

### Fixed Issues (v0.4.2 - v0.4.3)

These bugs were discovered in production and have been fixed:

#### ✅ Duplicate `run:` Keys (Fixed in v0.4.2)
**Symptom:** Migration created duplicate `run:` keys in workflow steps, causing YAML validation errors.

**Root Cause:** Pattern insertion didn't capture existing `run:` command when adding environment variables.

**Fix:** Updated regex pattern to `/(- name: .*\n)(\s+)(run:.*)/i` to capture and preserve run command.

**Regression Test:** `tests/e2e/migration.test.js` includes specific test case.

#### ✅ Over-Aggressive npm Install Removal (Fixed in v0.4.3)
**Symptom:** Migration removed ALL `npm ci` and `npm install` commands, corrupting release workflows.

**Root Cause:** Pattern matched any npm install, not just the legacy RepoLens-specific pattern.

**Fix:** Only removes npm install from multi-line `run: |` blocks containing `cd tools/repolens`.

**Pattern:** `/(run:\s*\|[^\n]*\n(?:\s+[^\n]*\n)*?\s+)npm\s+(?:ci|install)\s*\n/g`

**Regression Test:** `tests/e2e/migration.test.js` includes `release-with-npm-ci.yml` fixture.

### Current Limitations

#### Manual Review Still Recommended
**Issue:** Migration covers the legacy workflow patterns it was built for. Unusual multi-step workflows can still need a manual pass. `npm test` is the regression check; this guide does not pin a test total.

**Workaround:** 
1. Run `npx @chappibunny/repolens migrate --dry-run` first
2. Review the diff before applying
3. Check backup files created as `*.backup`
4. Test locally with `npx @chappibunny/repolens@latest publish`

#### Multi-File Workflows Not Supported
**Issue:** If RepoLens publish steps are split across multiple workflow files, migration may miss some.

**Workaround:** Search codebase for `npx repolens` and manually update other files using the migration pattern:
```bash
git grep "npx repolens" .github/workflows/
```

#### Custom Environment Variable Names
**Issue:** If you've renamed `NOTION_TOKEN` or `REPOLENS_AI_API_KEY` in your setup, migration adds the default names.

**Workaround:** After migration, manually update environment variable names to match your GitHub Secrets.

---

## 📊 Publishing

### Branch-Aware Notion Publishing

#### Title Conflicts on Multi-Branch Publishing
**Issue:** If multiple branches publish to the same Notion workspace without `.repolens.yml` → `notion.branches` filter, pages may overwrite each other.

**Current Behavior:** Non-main branches get `[branch-name]` suffix to avoid collisions.

**Best Practice:** Configure branch filtering in `.repolens.yml`:
```yaml
notion:
  branches:
    - main
    - production
```

**Workaround (if not configured):** Create separate Notion pages for each branch or use branch-specific workspace IDs.

#### Cache Collisions on Shared Runners
**Issue:** GitHub Actions cache keys were not branch-scoped in early versions, causing cross-branch pollution.

**Status:** Fixed in v0.4.0 (cache keys now include `${{ github.ref_name }}`).

**Workaround (if using <v0.4.0):** Clear Actions cache manually in GitHub Settings → Actions → Management → Caches.

### Markdown Publisher

#### Large Diagrams in Markdown
**Issue:** Unicode diagrams work well for simple architectures, but can become unwieldy for 50+ modules.

**Current Behavior:** System generates box-drawing diagrams regardless of size.

**Workaround:** Filter modules by domain in `.repolens.yml`:
```yaml
scan:
  ignore:
    - "**/*.test.js"
    - "**/fixtures/**"
```

---

## 🤖 AI-Assisted Documentation

### Provider-Specific Issues

#### OpenAI Rate Limits
**Issue:** Free tier OpenAI accounts may hit rate limits on large repositories.

**Symptom:** `Too Many Requests` errors during document generation.

**Workaround:**
1. Upgrade to OpenAI paid tier, or
2. Point `REPOLENS_AI_PROVIDER=openai_compatible` and `REPOLENS_AI_BASE_URL` at a local server (Ollama, LM Studio), or
3. Run without AI enhancement (deterministic mode, no API key required)

#### Anthropic Context Window Limits
**Issue:** Claude models have 200k token limit; very large repositories may exceed this.

**Symptom:** API errors about context length during synthesis.

**Workaround:** Use structured context mode (default) which sends only JSON artifacts, not raw code.

#### Azure OpenAI Availability
**Issue:** Azure OpenAI requires separate deployment and endpoint configuration.

**Status:** Supported as an OpenAI-compatible endpoint. Set `REPOLENS_AI_PROVIDER=azure` (or `openai_compatible`) and `REPOLENS_AI_BASE_URL` to your deployment URL. The API key is `REPOLENS_AI_API_KEY`. `AZURE_OPENAI_*` names are not read as configuration.

### Hallucination Prevention

#### AI Context Boundaries
**Issue:** Even with structured context, AI may occasionally make logical leaps.

**Status:** Mitigated in v1.4.0 — `truncateContext()` enforces a 12K character cap with progressive field pruning.

**Mitigation:** 
- Prompts enforce word limits and require evidence-based reasoning
- AI receives only JSON artifacts (stats, domains, modules, routes)
- Never receives raw code to prevent fabrication
- Deterministic fallback available (disable AI with no API key)

**Best Practice:** Review generated documentation before publishing to stakeholders.

---

## 🔧 Configuration

### Config Discovery

#### Search Walks to the Filesystem Root
**Issue:** `.repolens.yml` discovery walks parent directories until the filesystem root. It does not stop at the git root.

**Impact:** A config in a parent directory outside the repository can be selected.

**Workaround:** Use `--config` flag explicitly:
```bash
npx @chappibunny/repolens@latest publish --config ../shared/.repolens.yml
```

#### YAML Schema Version Compatibility
**Issue:** `.repolens.yml` must set `configVersion: 1`. Schema v1 is frozen. New publishers, including Obsidian in 1.13.0, are optional fields and do not bump `configVersion`.

**Status:** `repolens migrate` adds `configVersion: 1` to legacy configs. A future breaking schema will be a new `configVersion` and a major release.

**Best Practice:** Pin the npm version if you need a known release. Optional blocks such as `obsidian` can be added without a migration.

---

## 📦 Package Management

### Scoped Package Name
**Issue:** Package was renamed from `repolens` to `@chappibunny/repolens` due to npm name conflict.

**Impact:** Old documentation may reference unscoped name.

**Migration:** Use `npx @chappibunny/repolens migrate` to automatically update workflows.

**Note:** Unscoped `repolens` package (v0.0.1) is a placeholder from another author.

---

## 🛡️ Security

### Secrets in Telemetry
**Issue:** Sentry error tracking could theoretically capture environment variables in stack traces.

**Mitigation:** `beforeSend()` hook in `src/utils/telemetry.js` strips:
- Cookies
- Authorization headers  
- Full file paths (sanitized to project-relative)
- Query parameters

**Best Practice:** Use `REPOLENS_TELEMETRY_ENABLED=false` (default) if handling extremely sensitive data.

### GitHub Token Permissions
**Issue:** Architecture Diff comments are easy to over-permission. The comment is an issue comment on a pull request (`GET` and `POST /repos/{owner}/{repo}/issues/{number}/comments`, `PATCH /repos/{owner}/{repo}/issues/comments/{id}` in `src/delivery/comment.js`). `contents: write` does not grant that API, and it does allow pushing commits.

**Requirement:** GitHub accepts either `issues: write` or `pull-requests: write` for those three endpoints. `repolens init` grants only the pull request scope, because the comment runs only when `GITHUB_EVENT_NAME` is `pull_request`:

```yaml
permissions:
  contents: read
  pull-requests: write
```

`contents: read` checks out the repository. `pull-requests: write` lists, creates, and updates the conversation comment. `issues: write` is not granted. `contents: write` is not granted.

`repolens init` does not overwrite an existing workflow file. Add `pull-requests: write` by hand if `.github/workflows/repolens.yml` is already present.

**Wiki:** GitHub Wiki publishing pushes `{repo}.wiki.git` and still needs `contents: write` on the job that publishes the wiki. Add that permission only when the `github_wiki` publisher is enabled.

**This repository:** Test and security jobs use `contents: read`. The documentation publish job keeps `contents: write` because wiki pushes use that job's `GITHUB_TOKEN`. The release job is the only one with `id-token: write` (npm provenance). The main-branch publish workflow does not run on `pull_request`, so it does not post Architecture Diff comments.

**Fork pull requests:** A `pull_request` workflow from a fork receives a read-only token even when the file requests `pull-requests: write`. The comment logs a warning and publish continues.

---

## 🚀 Performance

### Large Repository Scanning
**Issue:** Repositories with >10,000 files may have slow scan times.

**Current Behavior:** 
- Warning at 10k files
- Hard failure at 50k files

**Workaround:** Narrow `scan.ignore` (the schema key is `ignore`, not `exclude`):
```yaml
scan:
  ignore:
    - "**/node_modules/**"
    - "**/dist/**"
    - "**/build/**"
    - "**/__tests__/**"
```

### AI Generation Speed
**Issue:** Full document generation with AI can take 2-5 minutes for large codebases.

**Expected Behavior:** This is normal due to API rate limits and model processing time.

**Workaround:** 
- Use deterministic mode (no AI) for faster generation
- Cache results in CI (already implemented via Actions cache)

---

## CI/CD

### npm install and the lockfile
**Issue:** npm 10 can crash with `Cannot read properties of null (reading 'edgesOut')` when it re-resolves an old Vitest 4.1 tree from scratch. Vitest 5 is the current dev dependency. Deleting `package-lock.json` and running `npm install` in CI is still the wrong install.

**Fix:** CI uses `npm ci` with the committed lockfile. Refresh the lockfile locally and commit it. npm 11 (`npx npm@11 install`) is the safe refresh if npm 10's resolver crashes. The lockfile has to include Rolldown's Linux packages so `npm test` can start on the runner.

---

## Pull request comments from forks

**Issue:** A pull request opened from a fork cannot be commented on with the workflow's `GITHUB_TOKEN`. GitHub downgrades that token to read-only, even when the workflow asks for `pull-requests: write`.

**Expected behavior:** `command: comment` detects the fork (and a 403 from the API) and writes the architecture diff to the job summary. The job succeeds. It does not post a second comment later from the same token.

**Workaround:** Review the job summary, or push the branch to the base repository and re-run. RepoLens does not switch the workflow to `pull_request_target`.

A shallow checkout (`fetch-depth: 1`) does not contain the base commit. The comment then says the code-health delta needs `fetch-depth: 0`. The file list can still be empty. Set `fetch-depth: 0` on `actions/checkout`.

---

## 🔮 Planned Improvements

### Shipped since this list was last current
- [x] Obsidian vault publisher (1.13.0)
- [x] VS Code extension ([Marketplace](https://marketplace.visualstudio.com/items?itemName=repolensdox.repolensdox))
- [x] MCP server, GitHub Action, and docs badge (1.14.0)
- [x] Sticky architecture pull request comment, code-health badge, and gallery explained pages (1.15.2)
- [x] Registry name `io.github.CHAPIBUNNY/repolens` (1.14.1)

### Future
- [x] Java and C# import graphs and code health (1.17.0); Java package modules (1.17.1)
- [ ] Java and C# framework detection (Spring Boot, ASP.NET) and Kotlin
- [x] Grounded AI explanations and Q&A (1.18.0; VS Code hover text ships in CHAPIBUNNY/repolens-vscode)
- [x] Slack notifications (1.19.0)
- [ ] Cross-repository architecture analysis
- [ ] Custom webhook support

---

## 📝 Reporting Issues

If you encounter a bug not listed here:

1. **Check Sentry:** If telemetry enabled, error automatically reported
2. **GitHub Issues:** https://github.com/CHAPIBUNNY/repolens/issues
3. **Include:**
   - RepoLens version (`npx @chappibunny/repolens@latest version`)
   - Node.js version (`node --version`)
   - Operating system
   - `.repolens.yml` config (sanitize secrets)
   - Error message and stack trace
   - Steps to reproduce

---

## 🤝 Contributing

Know a workaround? Found a fix? Submit a PR:

1. Fork repository
2. Create branch: `git checkout -b fix/your-issue`
3. Add test case to `tests/` covering the issue
4. Implement fix
5. Verify `npm test` passes
6. Submit PR with clear description

We prioritize issues with:
- ✅ Reproducible test case
- ✅ Clear user impact
- ✅ Proposed solution or workaround
