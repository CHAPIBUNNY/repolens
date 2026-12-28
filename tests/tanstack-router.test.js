import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

vi.mock("../src/ai/provider.js", () => ({
  generateText: vi.fn().mockResolvedValue({ success: false }),
  isAIEnabled: vi.fn().mockReturnValue(false),
}));

import { scanRepo } from "../src/core/scan.js";
import { renderRouteMap } from "../src/renderers/render.js";

let repo;

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-tanstack-routes-"));
});

afterEach(async () => {
  await fs.rm(repo, { recursive: true, force: true });
});

async function write(file, content) {
  const target = path.join(repo, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content);
}

async function scan() {
  return scanRepo({
    __repoRoot: repo,
    scan: { include: ["**/*.{ts,tsx,js,jsx,vue}"], ignore: [] },
    module_roots: ["src"],
  });
}

function tanstackRoutes(result) {
  return result.pages
    .filter((page) => page.framework === "TanStack Router")
    .sort((left, right) => left.file.localeCompare(right.file));
}

describe("TanStack Router file routes", () => {
  it("maps factory variants and renders their route sources", async () => {
    await write("src/routes/__root.tsx", [
      'import { createRootRoute } from "@tanstack/react-router";',
      "export const Route = createRootRoute({ component: App });",
    ].join("\n"));
    await write("src/routes/context-root.tsx", [
      'import { createRootRouteWithContext } from "@tanstack/react-router";',
      "type RouterContext = { userId: string };",
      "export const Route = createRootRouteWithContext<RouterContext>()({ component: App });",
    ].join("\n"));
    await write("src/routes/posts/index.tsx", [
      'import { createFileRoute } from "@tanstack/react-router";',
      'export const Route = createFileRoute("/posts/")({ component: Posts });',
    ].join("\n"));
    await write("src/routes/account/$accountId.tsx", [
      'import { createFileRoute } from "@tanstack/react-router";',
      'export const Route = createFileRoute("/account/$accountId")({ component: Account });',
    ].join("\n"));
    await write("src/routes/_auth/settings.tsx", [
      'import { createFileRoute } from "@tanstack/react-router";',
      'export const Route = createFileRoute("/_auth/settings")({ component: Settings });',
    ].join("\n"));
    await write("src/routes/files/$.tsx", [
      'import { createFileRoute } from "@tanstack/react-router";',
      'export const Route = createFileRoute("/files/$")({ component: Files });',
    ].join("\n"));
    await write("src/routes/aliased.tsx", [
      'import { createFileRoute as route } from "@tanstack/solid-router";',
      'export const Route = route("/aliased")({ component: Aliased });',
    ].join("\n"));
    await write("src/routes/namespaced.tsx", [
      'import * as Router from "@tanstack/vue-router";',
      'export const Route = Router.createFileRoute(`/namespaced`)({ component: Namespaced });',
    ].join("\n"));

    const result = await scan();
    expect(tanstackRoutes(result)).toEqual([
      { file: "src/routes/__root.tsx", path: "/", framework: "TanStack Router" },
      { file: "src/routes/_auth/settings.tsx", path: "/settings", framework: "TanStack Router" },
      { file: "src/routes/account/$accountId.tsx", path: "/account/:accountId", framework: "TanStack Router" },
      { file: "src/routes/aliased.tsx", path: "/aliased", framework: "TanStack Router" },
      { file: "src/routes/context-root.tsx", path: "/", framework: "TanStack Router" },
      { file: "src/routes/files/$.tsx", path: "/files/*", framework: "TanStack Router" },
      { file: "src/routes/namespaced.tsx", path: "/namespaced", framework: "TanStack Router" },
      { file: "src/routes/posts/index.tsx", path: "/posts", framework: "TanStack Router" },
    ]);
    expect(renderRouteMap({ project: { name: "fixture" } }, result)).toContain(
      "| `/account/:accountId` | `src/routes/account/$accountId.tsx` |",
    );
  });

  it("reads only the script section of a Vue component", async () => {
    await write("src/routes/about.vue", [
      '<template>createFileRoute("/example")({})</template>',
      '<script setup lang="ts">',
      'import { createFileRoute } from "@tanstack/vue-router";',
      'const Route = createFileRoute("/about")({});',
      '</script>',
    ].join("\n"));

    expect(tanstackRoutes(await scan())).toEqual([
      { file: "src/routes/about.vue", path: "/about", framework: "TanStack Router" },
    ]);
  });

  it("does not treat comments, literals, non-router bindings, or type-only imports as routes", async () => {
    await write("src/routes/fakes.tsx", [
      'import { createFileRoute } from "@tanstack/react-router";',
      '// createFileRoute("/comment")({});',
      '/* createFileRoute("/block-comment")({}); */',
      'const fromString = "createFileRoute(\\\"/string\\\")({})";',
      'const fromRegex = /createFileRoute\\("\\/regex"\\)\\(\\)/;',
      'const fromTemplate = `createFileRoute("/template")({})`;',
    ].join("\n"));
    await write("src/routes/shadowed.ts", [
      'import { createFileRoute } from "@tanstack/react-router";',
      'function demo(createFileRoute) { return createFileRoute("/shadow")({}); }',
    ].join("\n"));
    await write("src/routes/non-router.tsx", [
      'import { createFileRoute as tanstackRoute } from "@tanstack/react-router";',
      'import { createFileRoute } from "@acme/router";',
      'export const Route = createFileRoute("/not-tanstack")({});',
    ].join("\n"));
    await write("src/routes/unrelated-object.ts", [
      'import { createFileRoute } from "@tanstack/react-router";',
      'const ignored = another.createFileRoute("/other")({});',
    ].join("\n"));
    await write("src/routes/type-only.tsx", [
      'import type { createFileRoute } from "@tanstack/react-router";',
      'export const Route = createFileRoute("/type-only")({});',
    ].join("\n"));

    expect(tanstackRoutes(await scan())).toEqual([]);
  });

  it("skips generated, test, example, and dynamic file-route expressions", async () => {
    const routerImport = 'import { createFileRoute } from "@tanstack/react-router";';
    await write("src/routes/real.tsx", `${routerImport}\nexport const Route = createFileRoute("/real")({});`);
    await write("src/routes/routeTree.gen.ts", `${routerImport}\nexport const routeTree = createFileRoute("/generated")({});`);
    await write("tests/routes.tsx", `${routerImport}\nexport const Route = createFileRoute("/test")({});`);
    await write("examples/routes.tsx", `${routerImport}\nexport const Route = createFileRoute("/example")({});`);
    await write("src/routes/dynamic.tsx", [
      routerImport,
      'const segment = "users";',
      'export const Route = createFileRoute("/" + segment)({});',
      'export const AlsoDynamic = createFileRoute(`/teams/${segment}`)({});',
    ].join("\n"));

    expect(tanstackRoutes(await scan())).toEqual([
      { file: "src/routes/real.tsx", path: "/real", framework: "TanStack Router" },
    ]);
  });
});
