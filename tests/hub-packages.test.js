import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyzeDependencyGraph } from "../src/analyzers/dependency-graph.js";
import { renderDependencyGraph } from "../src/renderers/renderAnalysis.js";
import { buildAskFacts, factsForModel } from "../src/ask/facts.js";

let tempDir;

async function write(rel, content) {
  const full = path.join(tempDir, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
  return rel;
}

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-hub-pkgs-"));
});

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe("workspace hub packages", () => {
  it("counts distinct other workspace packages in a pnpm monorepo and renders Hub Packages", async () => {
    await write("package.json", JSON.stringify({ name: "mono", private: true }));
    await write("pnpm-workspace.yaml", "packages:\n  - 'packages/*'\n");
    await write("packages/core/package.json", JSON.stringify({ name: "@acme/core", main: "dist/index.js" }));
    await write("packages/utils/package.json", JSON.stringify({ name: "@acme/utils", main: "dist/index.js" }));
    await write("packages/a/package.json", JSON.stringify({ name: "@acme/a" }));
    await write("packages/b/package.json", JSON.stringify({ name: "@acme/b" }));
    await write("packages/c/package.json", JSON.stringify({ name: "@acme/c" }));

    const files = [
      await write("packages/core/src/index.ts", "export const core = 1;\n"),
      await write("packages/core/src/extra.ts", "export const extra = 2;\n"),
      await write("packages/core/src/self.ts", "import { core } from '@acme/core';\nimport { extra } from './extra';\nexport const both = core + extra;\n"),
      await write("packages/utils/src/index.ts", "export const util = 1;\n"),
      await write("packages/a/src/one.ts", "import { core } from '@acme/core';\nimport { extra } from '@acme/core/extra';\nexport const a1 = core + extra;\n"),
      await write("packages/a/src/two.ts", "import { core } from '@acme/core';\nexport const a2 = core;\n"),
      await write("packages/b/src/index.ts", "import { core } from '@acme/core';\nimport { util } from '@acme/utils';\nexport const b = core + util;\n"),
      await write("packages/c/src/index.ts", "import { core } from '@acme/core';\nexport const c = core;\n"),
    ];

    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.stats.hubPackages).toEqual([
      { name: "@acme/core", dir: "packages/core", importedBy: 3 },
      { name: "@acme/utils", dir: "packages/utils", importedBy: 1 },
    ]);

    const md = renderDependencyGraph(graph);
    expect(md).toContain("## Hub Packages");
    expect(md).toContain("| Package | Imported By |");
    expect(md).toContain("| `@acme/core` | 3 packages |");
    expect(md).toContain("| `@acme/utils` | 1 package |");

    const facts = buildAskFacts({ modules: [], metadata: {}, api: [] }, graph, null);
    expect(facts.hubPackages).toEqual(graph.stats.hubPackages);
    expect(factsForModel(facts).hubPackages).toEqual(graph.stats.hubPackages);
  });

  it("ignores imports from tests, examples, and scripts, plus type-only imports", async () => {
    await write("package.json", JSON.stringify({ name: "mono", private: true, workspaces: ["packages/*"] }));
    await write("packages/core/package.json", JSON.stringify({ name: "@acme/core" }));
    await write("packages/test-only/package.json", JSON.stringify({ name: "@acme/test-only" }));
    await write("packages/app/package.json", JSON.stringify({ name: "@acme/app" }));
    await write("packages/types-user/package.json", JSON.stringify({ name: "@acme/types-user" }));

    const files = [
      await write("packages/core/src/index.ts", "export interface CoreCfg { id: string }\nexport const core = 1;\n"),
      await write("packages/test-only/src/index.ts", "export const helper = 1;\n"),
      await write("packages/app/src/index.ts", "import { core } from '@acme/core';\nexport const app = core;\n"),
      await write("packages/app/src/index.test.ts", "import { helper } from '@acme/test-only';\nexport const t = helper;\n"),
      await write("packages/app/tests/e2e.ts", "import { helper } from '@acme/test-only';\nexport const e = helper;\n"),
      await write("packages/app/examples/demo.ts", "import { helper } from '@acme/test-only';\nexport const d = helper;\n"),
      await write("packages/app/scripts/gen.ts", "import { helper } from '@acme/test-only';\nexport const g = helper;\n"),
      await write("packages/types-user/src/index.ts", "import type { CoreCfg } from '@acme/core';\nexport type X = CoreCfg;\n"),
    ];

    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.stats.hubPackages).toEqual([
      { name: "@acme/core", dir: "packages/core", importedBy: 1 },
    ]);

    const md = renderDependencyGraph(graph);
    expect(md).toContain("| `@acme/core` | 1 package |");
    expect(md).not.toContain("@acme/test-only");
    expect(md).not.toContain("@acme/types-user");
  });

  it("keeps file-level Hub Modules unchanged and renders Hub Packages underneath", async () => {
    await write("package.json", JSON.stringify({ name: "mono", private: true, workspaces: ["packages/*"] }));
    await write("packages/core/package.json", JSON.stringify({ name: "@acme/core" }));
    const files = [await write("packages/core/src/index.ts", "export const core = 1;\n")];

    for (const pkg of ["a", "b", "c", "d", "e"]) {
      await write(`packages/${pkg}/package.json`, JSON.stringify({ name: `@acme/${pkg}` }));
      files.push(await write(`packages/${pkg}/src/index.ts`, "import { core } from '@acme/core';\nexport const v = core;\n"));
    }

    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.stats.hubs).toEqual([{ key: "packages/core/src", importedBy: 5 }]);
    expect(graph.stats.hubPackages).toEqual([{ name: "@acme/core", dir: "packages/core", importedBy: 5 }]);

    const md = renderDependencyGraph(graph);
    const modulesIdx = md.indexOf("## Hub Modules");
    const packagesIdx = md.indexOf("## Hub Packages");
    expect(modulesIdx).toBeGreaterThan(-1);
    expect(packagesIdx).toBeGreaterThan(modulesIdx);
    expect(md).toContain("| `packages/core/src` | 5 files |");
    expect(md).toContain("| `@acme/core` | 5 packages |");
  });

  it("omits Hub Packages for a single-package repository", async () => {
    await write("package.json", JSON.stringify({ name: "single-app" }));
    const files = [await write("src/core.js", "export const core = 1;\n")];
    for (let i = 0; i < 6; i += 1) {
      files.push(await write(`src/m${i}.js`, "import { core } from './core.js';\nexport const v = core;\n"));
    }

    const graph = await analyzeDependencyGraph(files, tempDir);
    expect(graph.stats.hubs).toEqual([{ key: "src/core", importedBy: 6 }]);
    expect(graph.stats.hubPackages).toEqual([]);

    const md = renderDependencyGraph(graph);
    expect(md).toContain("## Hub Modules");
    expect(md).not.toContain("## Hub Packages");
    expect(md).not.toContain("| Package | Imported By |");
  });
});
