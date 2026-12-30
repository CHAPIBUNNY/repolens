# Grounded Q&A (`repolens ask`)

`repolens ask` answers a question from the dependency graph RepoLens already builds: modules, import edges, cycles, hubs, orphans, and code-health scores. Every claim cites a file and, when it describes an import, an edge that is in that graph. A question the graph cannot answer is declined. It is not invented.

This is a follow-up to the map RepoLens publishes on its own (every module, cycle, and hub). The map is still the baseline. Q&A only covers what someone thought to ask.

The command is off the model by default. It works offline with no API key.

## Command

```bash
repolens ask "what depends on src/lib.js"
repolens ask --target /path/to/repo "what does src/lib.js import"
repolens ask --json "where is parse.js"
repolens ask --ai "why is src/index.js a hub"
```

`repolens ask --help` prints the flags.

| Flag | Meaning |
|---|---|
| `--target <path>` | Repository to read. Must already exist. Default: current directory |
| `--config <path>` | `.repolens.yml`. Discovered from `--target` when omitted. With no config, scan globs follow the detected language, same as `demo` |
| `--json` | Print the JSON contract below. This is what the VS Code extension will call |
| `--deterministic` | Do not call a model. This is the default, including when `REPOLENS_AI_ENABLED` is set |
| `--ai` | Call the configured provider. Requires `REPOLENS_AI_ENABLED=true` (or `ai.enabled` in config) and a provider key. Without both, ask stays on the graph and says so on stderr |

Exit 2 when the question is missing or the scan matches 0 files. Exit 0 when the graph answers or declines. Exit 1 on a scan failure.

Deterministic questions it matches:

- what depends on X / who imports X
- what does X import
- why is X a hub / is X a hub
- cycles involving X, or cycles with no subject (`what cycles`, `what cycles are there`, `what are the cycles`, `are there any cycles`)
- what are the hubs (`hubs`, `which files are hubs`)
- which modules are riskiest (lowest health scores; hubs if health was not computed)
- where is Y
- which files are orphans

Anything else returns a sentence that the question cannot be answered from the dependency graph, with no citations.

When the import graph was not built because the product source is in an unsupported language (Kotlin, for example), answers about cycles, hubs, orphans, and risk say that language is not supported. They do not say the repository has no cycles or no hubs. When coverage is partial, those answers still report the analyzed graph and then say which language was not analyzed. A Kotlin repository with a few Java samples is not answered with only "The dependency graph lists no cycles." When the graph was built and the only cycles are type-only (TypeScript) or deferred (a Python import inside a function), `what cycles are there?` says there are no load-time cycles and names those other cycles. It does not answer with only "The dependency graph lists no cycles." `where is` searches graph nodes, then module keys that equal the name or sit under it. That module-key step is only for `where is`. Import and dependent questions still use file nodes, so a module name is not reported as a file with no imports. `where is src` cites `src` when that module was scanned, and `src/attr` when the packages live under `src/`. Type-only and deferred cycle citations use the node's file path, including root files such as `a.ts`. On an unsupported language it still includes the unsupported-language notice. A phrase such as "where is option parsing handled" says no scanned module name matches when none does. The JSON fields stay `{question, answer, citations, mode}`.

## JSON contract

`repolens ask --json "<question>"` prints one JSON object on stdout. Logs stay on stderr.

```json
{
  "question": "what depends on src/lib.js",
  "answer": "src/index.js depends on src/lib.js (src/index -> src/lib).",
  "citations": [
    { "file": "src/index.js", "module": "src", "edge": "src/index -> src/lib" }
  ],
  "mode": "deterministic"
}
```

| Field | Meaning |
|---|---|
| `question` | The question, trimmed |
| `answer` | Prose. File paths and edge strings in it come from the graph |
| `citations` | `{ file, module?, edge? }`. `file` is a graph node. `edge` is `from -> to` using graph keys. `module` is the scan module when one matches |
| `mode` | `deterministic` or `ai` |

`edge` is omitted for a file fact that is not an import (an orphan, a health score, a location). External packages are cited by the file that imports them. They are not internal edges.

`where is` names the module role when one was inferred. A folder named `api` is "Public library API" unless the repository has a web framework or a detected HTTP route, in which case the role is "API layer and route handlers". A JSDoc-only file imported with `import '../typedefs.js'` is not a hub.

Hover explanations per module ship in the extension repository [CHAPIBUNNY/repolens-vscode](https://github.com/CHAPIBUNNY/repolens-vscode) as a follow-up. That extension will call `repolens ask --json`. The hover UI is not part of this package.

## AI mode

`--ai` reuses the provider in `src/ai/provider.js` (OpenAI-compatible, Anthropic, Google, GitHub Models). The prompt is the question plus a capped JSON list of modules, edges, cycles, hubs, orphans, and health rows. Source file contents are not included.

The reply is JSON `{ answer, citations }`. RepoLens then:

- drops a citation whose file, module, or edge is not in the graph
- drops a sentence that does not name a kept citation
- replaces an empty result with a refusal

If the provider errors, ask answers from the deterministic matcher and prints a note on stderr. `mode` stays `deterministic` in that case.

## MCP

The stdio server tool `ask` uses the same engine. Arguments:

| Argument | Meaning |
|---|---|
| `question` | Required |
| `root` | Directory inside the workspace. Optional |
| `deterministic` | Defaults to `true`. `false` is the same opt-in as `--ai` and still needs AI enabled and a key |

The tool result is the JSON contract as text. Deterministic calls do not use the network. See [MCP.md](MCP.md).

## Pull request comment

`repolens comment` stays deterministic. It does not call a model, and the GitHub Action `command: comment` does not either, unless one of these is set:

- `repolens comment --ai`
- `REPOLENS_COMMENT_AI=true`

and `REPOLENS_AI_ENABLED=true`, and a provider key is configured (`REPOLENS_AI_API_KEY`, or `GITHUB_TOKEN` when the provider is `github`).

When that opt-in is on, the comment can gain a "Why it matters" section for a new cycle, a new hub, or a coupling change. Each bullet names an edge from the diff. A model line that cites any other edge is dropped. If nothing grounded remains, the comment is the deterministic diff only.

`repolens badge` never calls a model.

`--deterministic` on `comment` forces the diff-only body even when `--ai` is also passed.

## Telemetry

`ask` follows the same opt-in as the rest of the CLI (`REPOLENS_TELEMETRY_ENABLED=true`). The event is the command, status, mode, citation count, file count, and module count. The question text and the answer are not sent. See [TELEMETRY.md](TELEMETRY.md).

## What is not sent to a provider

With AI off, nothing is sent. With AI on, the provider receives the question and graph facts only. It does not receive source code, secrets from file contents, or the telemetry payload. Question text is still part of the model prompt when you pass `--ai` or set the MCP tool to `deterministic: false`. Do not put secrets in the question.
