import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepo } from "../src/core/scan.js";
import { renderApiSurface, renderRouteMap } from "../src/renderers/render.js";

describe("Javalin route detection", () => {
  let root;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-javalin-"));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const scanJava = () => scanRepo({
    __repoRoot: root,
    configVersion: 1,
    project: { name: "javalin-app" },
    publishers: ["markdown"],
    module_roots: ["src"],
    scan: { include: ["**/*.java"], ignore: [] },
    outputs: { pages: [] },
  });

  it("lists Javalin routes on API Surface and Route Map", async () => {
    const file = "src/main/java/app/Server.java";
    await fs.mkdir(path.join(root, path.dirname(file)), { recursive: true });
    await fs.writeFile(path.join(root, file), [
      "package app;",
      "",
      "import io.javalin.Javalin;",
      "",
      "public class Server {",
      "  public static void main(String[] args) {",
      "    Javalin app = Javalin.create();",
      "    // app.get(\"/commented\", ctx -> ctx.result(\"no\"));",
      "    /* app.post(\"/blocked\", ctx -> ctx.result(\"no\")); */",
      "    String fake = \"\"\"",
      "      app.get(\"/in-string\", ctx -> ctx.result(\"no\"));",
      "    \"\"\";",
      "    app.get(\"/users/{id}\", ctx -> ctx.result(\"user\"));",
      "    app.post(\"/users\", ctx -> ctx.result(\"created\"));",
      "    app.put(\"/files/<path>\", ctx -> ctx.result(\"file\"));",
      "    app.patch(\"/users/{id}\", ctx -> ctx.result(\"patched\"));",
      "    app.delete(\"/users/{id}\", ctx -> ctx.result(\"deleted\"));",
      "    app.head(\"/health\", ctx -> ctx.status(204));",
      "    app.options(\"/users\", ctx -> ctx.status(204));",
      "    app.routes(() -> {",
      "      path(\"/api\", () -> {",
      "        get(\"/status\", ctx -> ctx.result(\"ok\"));",
      "        post(\"/reload\", ctx -> ctx.result(\"reloading\"));",
      "        path(\"/v1\", () -> {",
      "          get(\"/ping\", ctx -> ctx.result(\"pong\"));",
      "        });",
      "      });",
      "    });",
      "    app.routes(() -> path(\"/expr\", () -> get(\"/ping\", ctx -> ctx.result(\"pong\"))));",
      "  }",
      "}",
      "",
    ].join("\n"));

    const scan = await scanJava();
    const routes = Object.fromEntries(scan.api.map((route) => [route.path, route]));
    expect(Object.keys(routes).sort()).toEqual([
      "/api/reload",
      "/api/status",
      "/api/v1/ping",
      "/expr/ping",
      "/files/:path",
      "/health",
      "/users",
      "/users/:id",
    ]);
    expect(routes["/users/:id"].methods).toEqual(["GET", "PATCH", "DELETE"]);
    expect(routes["/users/:id"].file).toBe(file);
    expect(routes["/users/:id"].framework).toBe("Javalin");
    expect(routes["/users"].methods).toEqual(["POST", "OPTIONS"]);
    expect(routes["/files/:path"].methods).toEqual(["PUT"]);
    expect(routes["/api/v1/ping"].methods).toEqual(["GET"]);
    expect(scan.metadata.frameworks).toContain("Javalin");

    const apiSurface = renderApiSurface({ project: { name: "javalin-app" } }, scan);
    expect(apiSurface).toContain("| GET, PATCH, DELETE | `/users/:id` | `src/main/java/app/Server.java` |");
    expect(apiSurface).toContain("| POST, OPTIONS | `/users` | `src/main/java/app/Server.java` |");
    expect(apiSurface).not.toContain("/commented");
    expect(apiSurface).not.toContain("/blocked");
    expect(apiSurface).not.toContain("/in-string");

    const routeMap = renderRouteMap({ project: { name: "javalin-app" } }, scan);
    expect(routeMap).toContain("| PUT | `/files/:path` | `src/main/java/app/Server.java` |");
    expect(routeMap).toContain("| GET | `/api/v1/ping` | `src/main/java/app/Server.java` |");
  });

  it("ignores Java files that do not import io.javalin", async () => {
    const file = "src/main/java/app/Other.java";
    await fs.mkdir(path.join(root, path.dirname(file)), { recursive: true });
    await fs.writeFile(path.join(root, file), [
      "package app;",
      "import java.util.Map;",
      "public class Other {",
      "  void run(Object app, Map<String, String> cache) {",
      "    // Looks like a route, but this class does not use Javalin.",
      "    app.get(\"/not-javalin\", ctx -> ctx.result(\"no\"));",
      "    cache.get(\"/key\", null);",
      "    get(\"/also-not-javalin\", ctx -> ctx.result(\"no\"));",
      "  }",
      "}",
      "",
    ].join("\n"));

    const scan = await scanJava();
    expect(scan.api).toEqual([]);
    expect(scan.metadata.frameworks).not.toContain("Javalin");
    expect(renderApiSurface({ project: { name: "javalin-app" } }, scan)).toContain("No HTTP API routes were detected");
  });

  it("skips Javalin routes in tests and examples", async () => {
    const testFile = "src/test/java/app/ServerTest.java";
    const exampleFile = "examples/Demo.java";
    await fs.mkdir(path.join(root, path.dirname(testFile)), { recursive: true });
    await fs.mkdir(path.join(root, path.dirname(exampleFile)), { recursive: true });
    const body = [
      "import io.javalin.Javalin;",
      "public class Demo {",
      "  void start(Javalin app) { app.get(\"/hidden\", ctx -> ctx.result(\"no\")); }",
      "}",
      "",
    ].join("\n");
    await fs.writeFile(path.join(root, testFile), body);
    await fs.writeFile(path.join(root, exampleFile), body);

    const scan = await scanJava();
    expect(scan.api).toEqual([]);
  });
});
