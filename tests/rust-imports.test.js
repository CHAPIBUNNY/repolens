import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyzeDependencyGraph } from "../src/analyzers/dependency-graph.js";
import { analyzeComplexity, computeCodeHealth } from "../src/analyzers/complexity-analyzer.js";
import { extractRustImports } from "../src/analyzers/import-parsers.js";
import { renderCodeHealth } from "../src/renderers/renderAnalysis.js";

async function writeRepo(tree) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "rust-imports-"));
  for (const [rel, text] of Object.entries(tree)) {
    await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await fs.writeFile(path.join(root, rel), text);
  }
  return root;
}

function importsOf(graph, key) {
  return [...(graph.nodes.find((node) => node.key === key)?.imports ?? [])].sort();
}

describe("extractRustImports", () => {
  it("reads mod and use declarations and ignores comments and strings", () => {
    const { modules, uses } = extractRustImports([
      "// mod ghost;",
      "mod a;",
      "pub(crate) mod b;",
      "/* use crate::hidden; */",
      'let s = "use crate::text;";',
      "use crate::x::{self, y::{Z as Q, w}};",
      "pub use super::*;",
    ].join("\n"));
    expect(modules).toEqual(["a", "b"]);
    expect(uses).toEqual(["crate::x::self", "crate::x::y::Z", "crate::x::y::w", "super::*"]);
  });
});

describe("Rust import graph", () => {
  let root;

  beforeEach(async () => {
    root = await writeRepo({
      "Cargo.toml": '[package]\nname = "app"\nversion = "0.1.0"\n\n[dependencies]\nserde = "1"\n',
      "src/lib.rs": "mod config;\nmod net;\nuse crate::net::client::Client;\n",
      "src/config.rs": "use super::net;\npub fn load() {}\n",
      "src/net/mod.rs": "pub mod client;\nuse serde::Serialize;\n",
      "src/net/client.rs": "use crate::config::load;\nuse std::io;\n// use crate::config::never;\n",
      "src/util.rs": "pub fn helper() {}\n",
      "src/bin/tool.rs": "use app::net::client::Client;\n",
      "tests/smoke.rs": "use crate::nothing;\n",
    });
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("links mod, crate, super and member-crate paths to module files", async () => {
    const files = [
      "Cargo.toml",
      "src/lib.rs",
      "src/config.rs",
      "src/net/mod.rs",
      "src/net/client.rs",
      "src/util.rs",
      "src/bin/tool.rs",
      "tests/smoke.rs",
    ];
    const graph = await analyzeDependencyGraph(files, root);
    expect(importsOf(graph, "src/lib.rs")).toEqual(["src/config.rs", "src/net/client.rs", "src/net/mod.rs"].sort());
    expect(importsOf(graph, "src/config.rs")).toEqual(["src/net/mod.rs"]);
    expect(importsOf(graph, "src/net/client.rs")).toEqual(["src/config.rs"]);
    expect(importsOf(graph, "src/net/mod.rs")).toEqual(["src/net/client.rs"]);
    expect(importsOf(graph, "src/bin/tool.rs")).toEqual(["src/net/client.rs"]);
  });

  it("finds workspace member manifests on disk when the scan list leaves out .toml files", async () => {
    const ws = await writeRepo({
      "Cargo.toml": '[workspace]\nmembers = ["crates/core", "crates/app"]\n',
      "crates/core/Cargo.toml": '[package]\nname = "core-lib"\nversion = "0.1.0"\n',
      "crates/core/src/lib.rs": "pub mod util;\n",
      "crates/core/src/util.rs": "pub fn value() -> u8 { 1 }\n",
      "crates/app/Cargo.toml": '[package]\nname = "app"\nversion = "0.1.0"\n',
      "crates/app/src/main.rs": "use core_lib::util::value;\nfn main() { value(); }\n",
    });
    try {
      // Default scan globs: no .toml in the list, as RepoLens does for a normal scan.
      const graph = await analyzeDependencyGraph(["crates/core/src/lib.rs", "crates/core/src/util.rs", "crates/app/src/main.rs"], ws);
      expect(importsOf(graph, "crates/app/src/main.rs")).toEqual(["crates/core/src/util.rs"]);
    } finally {
      await fs.rm(ws, { recursive: true, force: true });
    }
  });

  it("does not add edges for external crates, std, or commented-out uses", async () => {
    const graph = await analyzeDependencyGraph(["src/lib.rs", "src/net/client.rs", "src/config.rs", "tests/smoke.rs"], root);
    expect(importsOf(graph, "src/net/client.rs")).toEqual(["src/config.rs"]);
    expect(importsOf(graph, "tests/smoke.rs")).toEqual([]);
  });

  it("does not invent a code-health score for Rust files", async () => {
    const files = ["src/lib.rs", "src/config.rs", "src/net/mod.rs", "src/net/client.rs", "src/util.rs"];
    const complexity = await analyzeComplexity(files, root);
    expect(complexity.files).toEqual([]);
    expect(complexity.coverage.status).toBe("unsupported");
    const health = computeCodeHealth(complexity, await analyzeDependencyGraph(files, root), null, null);
    expect(health.stats.totalFiles).toBe(0);
    expect(health.stats.avgScore).toBeNull();
    expect(health.summary).toMatch(/not supported for code health yet/);
    const md = renderCodeHealth(health);
    expect(md).toContain("not supported for code health yet");
    expect(md).not.toContain("Ensure your `scan.include`");
    expect(md).not.toContain("100/100");
  });

  it("marks a mixed JavaScript and Rust tree as partial code-health coverage", async () => {
    await fs.writeFile(path.join(root, "src/lint.js"), "export const lint = true;\n");
    const files = ["src/lib.rs", "src/config.rs", "src/util.rs", "src/lint.js"];
    const complexity = await analyzeComplexity(files, root);
    expect(complexity.files.map((item) => item.file)).toEqual(["src/lint.js"]);
    expect(complexity.coverage.status).toBe("partial");
    expect(complexity.coverage.unanalyzedLanguages.map((item) => item.label)).toContain("Rust");
    const health = computeCodeHealth(complexity, await analyzeDependencyGraph(files, root), null, null);
    expect(health.stats.totalFiles).toBe(1);
    expect(health.coverage.status).toBe("partial");
    const md = renderCodeHealth(health);
    expect(md).toMatch(/Partial coverage/);
    expect(md).toContain("Rust");
  });
});
