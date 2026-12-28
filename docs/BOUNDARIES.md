# Security boundary validation (`repolens boundaries`)

`repolens boundaries` checks import directions that you declare in `.repolens.yml` against RepoLens's existing dependency graph. The default output is Markdown. `--json` prints schema `repolens.boundaries.v1`. No model is called. Secrets in the report are redacted.

```bash
repolens boundaries
repolens boundaries --json
repolens boundaries --fail
repolens boundaries --json --out boundaries.json
```

`repolens boundaries --help` prints the flags.

When `boundaries` is missing, or it has no layers and no sensitive paths, the command prints `No security boundaries configured.` and exits 0. Generated docs and the pull request comment stay silent in that case.

## Config

`boundaries` is optional on schema v1. Existing configs keep working. `configVersion` stays 1.

```yaml
boundaries:
  layers:
    - name: ui
      paths:
        - src/ui/**
      may_import:
        - core
        - ui
      may_not_import:
        - data
    - name: core
      paths:
        - src/core/**
      may_not_import:
        - ui
    - name: data
      paths:
        - src/data/**
  sensitive:
    - name: crypto
      paths:
        - src/crypto/**
        - src/auth/keys/**
      allowed_importers:
        - src/auth/**
        - src/api/**
```

### Layers

Each layer needs a `name` and a non-empty `paths` list. Paths are repository-relative globs. `*` stays in one segment. `**` crosses directories. A path with no glob matches that file or directory and everything under it.

- `may_import` is an allowlist of other layer names. An import from this layer into a different declared layer is a violation unless the target layer is listed. Imports inside the same layer are allowed. Imports into files that match no layer are allowed.
- `may_not_import` is a denylist of layer names.

A file that matches more than one layer belongs to the layer whose matching pattern is longest.

### Sensitive paths

Each sensitive group needs a `name`, a non-empty `paths` list, and a non-empty `allowed_importers` list. An import whose target matches `paths` is a violation unless the source matches `allowed_importers` or sits inside the same sensitive paths.

## What is checked

The checker walks runtime import edges, TypeScript type-only edges, and Python deferred edges from the same graph `repolens ask` and the dependency graph page use. Languages are JavaScript, TypeScript, Python, Go, Java, and C#. When the graph is partial, unanalyzed files are not checked, and the Markdown report says so.

Each violation cites:

- the source file
- the imported target
- the rule name (`layer:<name>:may_import`, `layer:<name>:may_not_import:<target>`, or `sensitive:<name>`)

The report does not invent a runtime call. It only cites edges the graph already contains.

## JSON

`--json` prints one object:

```json
{
  "schema": "repolens.boundaries.v1",
  "schemaVersion": 1,
  "configured": true,
  "checkedEdges": 0,
  "violationCount": 0,
  "violations": [],
  "layers": [],
  "sensitive": [],
  "coverage": null
}
```

Each violation has `rule`, `kind`, `edgeKind`, `source`, `target`, and `message`. Layer violations also include `fromLayer` and `toLayer`. Logs stay on stderr.

## Docs, comments, and MCP

When boundaries are configured, `publish` and `demo` append a Security boundaries section to the Security Hotspots document. `repolens comment` adds the same findings for the head commit. The MCP tool `validate_boundaries` runs the same engine. `root` must stay inside the workspace (`REPOLENS_WORKSPACE` or the process working directory). A symlink that leaves the workspace is rejected. `format` is `json` (default) or `markdown`.

## Exit codes

- `0` the report was written, including the quiet unconfigured case
- `2` the scan matched 0 files, `--out` is unsafe, the config is invalid, or `--fail` found at least one violation
- `1` a runtime error
