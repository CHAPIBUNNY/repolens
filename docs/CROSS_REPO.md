# Cross-repository analysis (`repolens cross-repo`)

`repolens cross-repo` scans two or more local repositories and reports relationships that the manifests and graphs actually contain. The default output is a Markdown summary. `--json` prints schema `repolens.cross-repo.v1`. No model is called. Secrets in the report are redacted.

```bash
repolens cross-repo ../api ../web
repolens cross-repo --json ../api ../web ../shared
repolens cross-repo --config .repolens.yml
repolens cross-repo --json --out cross-repo.json ../api ../web
```

`repolens cross-repo --help` prints the flags.

## Paths

Each argument is a local directory. Relative paths resolve from the current directory. A sibling path such as `../api` is allowed on the CLI because the repositories often sit next to each other.

When no paths are given, RepoLens reads `cross_repo.repositories` from `.repolens.yml` (or `--config`). Those paths resolve from the config file's directory.

Every path must be an existing directory. Null bytes, control characters, and shell metacharacters are rejected. Duplicate resolved paths are rejected. The command needs at least two repositories and accepts at most 16.

The MCP tool `analyze_cross_repo` uses the same engine. Every path must stay inside the workspace (`REPOLENS_WORKSPACE` or the process working directory). A symlink that leaves the workspace is rejected.

## What is reported

Only parsed evidence is included:

- Shared package names from `package.json`, workspace packages, `pyproject.toml`, `go.mod`, `Cargo.toml`, and `composer.json`
- Local references: a declared dependency whose name matches another scanned repository's package name, or a `file:` / `link:` / path / `go.mod` replace / Cargo `path` specifier that resolves inside another scanned repository
- Overlapping dependency names and overlapping languages or frameworks
- Aggregated file, module, cycle, and code-health metrics, with file citations for cycles, manifests, and health hotspots. When the import graph is not built for a language, cycles are reported as not analyzed, not as zero

A relationship that is not in those sources is omitted. The report does not invent a service boundary or a runtime call.

## JSON

`--json` prints one object:

```json
{
  "schema": "repolens.cross-repo.v1",
  "schemaVersion": 1,
  "repositories": [],
  "sharedPackages": [],
  "localReferences": [],
  "overlappingDependencies": [],
  "overlappingTech": { "languages": [], "frameworks": [] },
  "metrics": {}
}
```

Logs stay on stderr.

## Config

```yaml
cross_repo:
  repositories:
    - ../api
    - ../web
```

`cross_repo` is optional on schema v1. Existing configs keep working. `configVersion` stays 1.

## Exit codes

- `0` the report was written
- `2` fewer than two repositories, an unsafe or missing path, or every scan matched 0 files
- `1` a runtime error
