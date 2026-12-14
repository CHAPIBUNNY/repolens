import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { goPackageName } from "../src/core/go-modules.js";
import { scanRepo } from "../src/core/scan.js";
import { buildAIContext } from "../src/analyzers/context-builder.js";
import { groupModulesByDomain } from "../src/analyzers/domain-inference.js";
import { renderModuleCatalog } from "../src/renderers/render.js";
import {
  generateArchitectureOverview,
  generateBusinessDomains,
  generateSystemOverview,
} from "../src/ai/generate-sections.js";

const GIN_DOC = `/*
Package gin implements a HTTP web framework called gin.

Example:

	package main

	import "github.com/gin-gonic/gin"

	func main() {
		r := gin.Default()
		r.GET("/ping", func(c *gin.Context) {
			c.String(200, "pong")
		})
		r.Run()
	}
*/
package gin
`;

describe("goPackageName", () => {
  it("ignores package main inside a leading block comment", () => {
    expect(goPackageName(GIN_DOC)).toBe("gin");
  });

  it("ignores package main on line comments", () => {
    const source = "// package main\n// Example: package main\npackage gin\n";
    expect(goPackageName(source)).toBe("gin");
  });

  it("keeps the real clause when a block comment follows it", () => {
    const source = "package gin\n\n/* package main */\nfunc Handler() {}\n";
    expect(goPackageName(source)).toBe("gin");
  });

  it("skips a leading license block comment", () => {
    const source = "/*\nCopyright 2024 Example Authors\nLicensed under MIT.\n*/\npackage gin\n";
    expect(goPackageName(source)).toBe("gin");
  });

  it("reads a real package main program", () => {
    const source = "//go:build ignore\n\npackage main\n\nfunc main() {}\n";
    expect(goPackageName(source)).toBe("main");
  });

  it("skips interpreted and raw strings that mention package main", () => {
    const before = "`\npackage main\n`\npackage gin\n";
    const after = "package gin\n\nvar example = \"package main\"\nvar raw = `\npackage main\n`\n";
    expect(goPackageName(before)).toBe("gin");
    expect(goPackageName(after)).toBe("gin");
    expect(goPackageName("'p'\npackage gin\n")).toBe("gin");
  });

  it("returns an empty name when the only clause is inside a comment", () => {
    expect(goPackageName("/* package main */\n")).toBe("");
    expect(goPackageName("")).toBe("");
  });
});

describe("scan labels a Go library whose doc comment shows package main", () => {
  let tempDir;
  const previousAi = process.env.REPOLENS_AI_ENABLED;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-go-doc-"));
    delete process.env.REPOLENS_AI_ENABLED;
  });

  afterEach(async () => {
    if (previousAi === undefined) delete process.env.REPOLENS_AI_ENABLED;
    else process.env.REPOLENS_AI_ENABLED = previousAi;
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  function scanConfig() {
    return {
      __repoRoot: tempDir,
      configVersion: 1,
      project: { name: "gin" },
      publishers: ["markdown"],
      module_roots: [],
      scan: { include: ["**/*.go"], ignore: [] },
      outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
    };
  }

  async function write(rel, content) {
    const file = path.join(tempDir, rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }

  it("calls the gin root a library, not a Go command", async () => {
    await write("go.mod", "module github.com/gin-gonic/gin\n\ngo 1.22\n");
    await write("doc.go", GIN_DOC);
    await write("context.go", "package gin\n\nfunc Context() {}\n");
    await write("routergroup.go", "/*\nCopyright 2014\n*/\npackage gin\n\nfunc Group() {}\n");

    const cfg = scanConfig();
    const scan = await scanRepo(cfg);
    expect(scan.metadata.projectKind).toBe("library");
    expect(scan.metadata.goMainFiles).toEqual([]);
    const root = scan.modules.find((mod) => mod.goPackage && mod.flat);
    expect(root).toBeTruthy();
    expect(root.goMain).toBeUndefined();

    const catalog = renderModuleCatalog(cfg, scan);
    expect(catalog).toContain("Go library package");
    expect(catalog).not.toContain("Go command (package main)");

    const domains = groupModulesByDomain(scan.modules);
    expect(domains.some((domain) => domain.name === "CLI & Commands")).toBe(false);
    expect(domains.some((domain) => /Go module's root package/.test(domain.description))).toBe(true);

    const context = buildAIContext(scan, cfg);
    expect(context.topModules.some((mod) => mod.type === "library")).toBe(true);
    expect(context.topModules.some((mod) => mod.type === "cli")).toBe(false);
    const overview = await generateSystemOverview(context, {}, cfg);
    const business = await generateBusinessDomains(context, {}, cfg);
    const architecture = await generateArchitectureOverview(context, {}, cfg);
    const combined = `${overview}\n${business}\n${architecture}`;
    expect(combined).not.toContain("Go command (package main)");
    expect(combined).not.toContain("CLI & Commands");
    expect(architecture).toContain("Library");
  });

  it("still detects a real package main entry point", async () => {
    await write("go.mod", "module example.com/app\n\ngo 1.22\n");
    await write("cmd/app/main.go", "/*\nCopyright 2024\n*/\npackage main\n\nfunc main() {}\n");
    await write("lib.go", "package app\nfunc Lib() {}\n");

    const scan = await scanRepo(scanConfig());
    expect(scan.metadata.projectKind).toBe("cli");
    expect(scan.metadata.goMainFiles).toEqual(["cmd/app/main.go"]);
    const catalog = renderModuleCatalog(scanConfig(), scan);
    expect(catalog).toContain("Go library package");
    expect(catalog).toMatch(/`cmd\/app` \| \d+ \| Go command \(package main\)/);

    await write("main.go", "// package gin\npackage main\n\nfunc main() {}\n");
    const rooted = await scanRepo(scanConfig());
    expect(rooted.metadata.goMainFiles.sort()).toEqual(["cmd/app/main.go", "main.go"]);
    const root = rooted.modules.find((mod) => mod.goPackage && mod.flat);
    expect(root?.goMain).toBe(true);
    const rootedCatalog = renderModuleCatalog(scanConfig(), rooted);
    expect(rootedCatalog).toContain("Go command (package main)");
  });

  it("labels nested Go packages in a library that also ships cmd/", async () => {
    await write("go.mod", "module google.golang.org/grpc\n\ngo 1.22\n");
    await write("clientconn.go", "package grpc\nfunc Dial() {}\n");
    await write("balancer/rls/picker.go", "package rls\nfunc Pick() {}\n");
    await write("cmd/protoc-gen-go-grpc/main.go", "package main\nfunc main() {}\n");

    const scan = await scanRepo(scanConfig());
    expect(scan.metadata.projectKind).toBe("cli");
    expect(scan.metadata.goMainFiles).toEqual(["cmd/protoc-gen-go-grpc/main.go"]);
    const catalog = renderModuleCatalog(scanConfig(), scan);
    expect(catalog).toMatch(/`balancer\/rls` \| 1 \| Go library package/);
    expect(catalog).not.toContain("Application module");
    expect(catalog).toMatch(/`cmd\/protoc-gen-go-grpc` \| 1 \| Go command \(package main\)/);
  });

  it("labels nested packages in a Go library, and ignores an internal readme generator", async () => {
    await write("go.mod", "module go.uber.org/zap\n\ngo 1.22\n");
    await write("logger.go", "package zap\nfunc Logger() {}\n");
    await write("zapcore/encoder.go", "package zapcore\nfunc Encoder() {}\n");
    await write("buffer/pool.go", "package buffer\nfunc Pool() {}\n");
    await write("internal/readme/readme.go", "// readme generates Zap's README from a template.\npackage main\nfunc main() {}\n");

    const scan = await scanRepo(scanConfig());
    expect(scan.metadata.projectKind).toBe("library");
    expect(scan.metadata.goMainFiles).toEqual([]);
    const catalog = renderModuleCatalog(scanConfig(), scan);
    expect(catalog).toMatch(/`zapcore` \| 1 \| Go library package/);
    expect(catalog).toMatch(/`buffer` \| 1 \| Go library package/);
    expect(catalog).toMatch(/`internal\/readme` \| 1 \| Go command \(package main\)/);
    expect(catalog).not.toContain("Application module");

    const context = buildAIContext(scan, scanConfig());
    expect(context.project.kind).toBe("library");
    const overview = await generateSystemOverview(context, {}, scanConfig());
    expect(overview).not.toContain("Command-line interface");
    expect(overview).not.toContain("internal/readme/readme.go");
  });
});
