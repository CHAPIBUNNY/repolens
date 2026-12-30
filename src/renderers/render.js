import { describeFixtureScripts } from "../utils/fixture-dirs.js";
import { computeModuleLevelMetrics, describeModuleRole, isActionProject, isCliProject, isLibraryProject } from "../analyzers/context-builder.js";
import { moduleEvidence, pathHasKeyword, projectHasHttpApiEvidence, stripContainerSegments } from "../analyzers/domain-inference.js";
import { jvmModuleShortLabel } from "../core/jvm-modules.js";

export function renderSystemOverview(cfg, scan, depGraph = null) {
  const projectName = cfg.project?.name || "Project";
  const date = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  const lines = [
    `# ${projectName} — System Overview`,
    ``,
    `> This page provides a high-level snapshot of the codebase, including its technology stack, structural composition, and scale. It is generated automatically by RepoLens and updated on every publish.`,
    ``,
    `**Last Updated:** ${date}`,
    ``,
    `---`,
    ``,
    `## Repository at a Glance`,
    ``,
    `| Metric | Value |`,
    `|--------|-------|`,
    `| Files scanned | ${scan.filesCount} |`,
    `| Modules detected | ${scan.modules.length} |`,
    ...(scan.pages?.length ? [`| Application pages | ${scan.pages.length} |`] : []),
    ...(scan.api.length ? [`| API endpoints | ${scan.api.length} |`] : []),
    ``
  ];

  // Technology stack as a proper section with prose
  const frameworks = scan.metadata?.frameworks || [];
  const languages = scan.metadata?.languages ? [...scan.metadata.languages] : [];
  const buildTools = scan.metadata?.buildTools || [];
  const testFrameworks = scan.metadata?.testFrameworks || [];

  if (frameworks.length || languages.length || buildTools.length || testFrameworks.length) {
    lines.push(
      `## Technology Stack`,
      ``,
      `| Category | Technologies |`,
      `|----------|-------------|`
    );
    lines.push(`| Frameworks | ${frameworks.join(", ") || 'N/A'} |`);
    if (languages.length) lines.push(`| Languages | ${languages.join(", ")} |`);
    lines.push(`| Build Tools | ${buildTools.join(", ") || 'N/A'} |`);
    if (testFrameworks.length) lines.push(`| Testing | ${testFrameworks.join(", ")} |`);
    lines.push(``);
  }

  // Architecture summary as descriptive prose
  if (scan.modules.length > 0) {
    let sizeDesc;
    if (scan.modules.length > 50) sizeDesc = "a large, modular codebase";
    else if (scan.modules.length > 20) sizeDesc = "a medium-sized modular codebase";
    else sizeDesc = "a focused, compact codebase";

    lines.push(
      `## Architecture Summary`,
      ``,
      `The repository is organized as ${sizeDesc} with **${scan.modules.length} modules** spanning **${scan.filesCount} files**. `
      + (scan.api.length > 0 ? `It exposes **${scan.api.length} API endpoint${scan.api.length === 1 ? "" : "s"}**. ` : "")
      + (scan.pages?.length > 0 ? `It serves **${scan.pages.length} application page${scan.pages.length === 1 ? "" : "s"}**. ` : "")
      + `The largest modules are listed below, ranked by file count.`,
      ``
    );
  }

  // Largest modules as a table instead of bullets
  const topModules = scan.modules.slice(0, 10);
  const moduleMetrics = computeModuleLevelMetrics(depGraph, scan.modules);
  if (topModules.length > 0) {
    lines.push(
      `## Largest Modules`,
      ``,
      `| Module | Files | Description |`,
      `|--------|-------|-------------|`
    );
    for (const m of topModules) {
      const depRole = describeModuleRole(m, moduleMetrics);
      const desc = catalogDescription(m, depRole, descriptionEvidence(m.key, scan, depGraph));
      lines.push(`| \`${m.key}\` | ${m.fileCount} | ${desc} |`);
    }
    lines.push(``);
  }

  // Monorepo workspace info
  if (scan.monorepo?.isMonorepo && scan.monorepo.packages.length > 0) {
    lines.push(
      `## Monorepo Workspaces`,
      ``,
      `This repository is organized as a **monorepo** using **${scan.monorepo.tool}** with **${scan.monorepo.packages.length} packages**.`,
      ``,
      `| Package | Path | Version |`,
      `|---------|------|---------|`
    );
    for (const pkg of scan.monorepo.packages.slice(0, 20)) {
      lines.push(`| ${pkg.name} | \`${pkg.path}\` | ${pkg.version || "—"} |`);
    }
    if (scan.monorepo.packages.length > 20) {
      lines.push(`| ... | *${scan.monorepo.packages.length - 20} more packages* | |`);
    }
    lines.push(``);
  }

  lines.push(
    `---`,
    ``,
    `*This documentation is generated automatically by [RepoLens](https://github.com/CHAPIBUNNY/repolens) and refreshes on every push to the main branch.*`,
    ``
  );

  return lines.join("\n");
}

function descriptionEvidence(moduleKey, scan, depGraph) {
  const imports = moduleEvidence(moduleKey, depGraph);
  const http = projectHasHttpApiEvidence({
    frameworks: scan?.metadata?.frameworks,
    api: scan?.api,
  }) || imports.http;
  const scanned = (scan?._files || scan?.files || []).map((file) => String(file?.path || file || ""));
  const moduleFiles = scanned.filter((file) => file === moduleKey || file.startsWith(`${moduleKey}/`));
  const routesParsed = moduleFiles.length
    ? moduleFiles.some((file) => /\.(?:[cm]?[jt]sx?)$/i.test(file))
      && !moduleFiles.some((file) => /\.(?:cs|java|go|py|pyw)$/i.test(file))
    : imports.routesParsed;
  return { ...imports, http, routesParsed };
}

function catalogDescription(module, depRole, evidence = {}) {
  if (module?.docsSite) return "Documentation website (not the product)";
  // Root Go packages, every package in a Go library, and any `package main`
  // command. Nested packages in an application keep keyword labels such as
  // "Shared utilities". The generic fallback is still a Go library package:
  // a cmd/ tool must not label balancer or zapcore "Application module".
  if (module?.goPackage && (module.flat || module.goLibrary || module.goMain)) {
    const base = module.goMain ? "Go command (package main)" : "Go library package";
    const role = depRole && depRole !== base ? depRole : "";
    return role ? `${base} · ${role}` : base;
  }
  const key = module?.flat ? "" : module?.key;
  const described = describeModuleWithTests(module, describeModule(key, depRole, evidence));
  if (module?.goPackage && /^Application module\b/.test(described)) {
    return described.replace(/^Application module/, "Go library package");
  }
  return described;
}

function describeModule(key, depRole = null, evidence = {}) {
  // A JVM package module is typed by its package (`repository`), not by the Maven module
  // (`api/...`), which would make every package of an `api` service "API route handlers".
  const typedKey = jvmModuleShortLabel(key) ? stripContainerSegments(key) || "main" : key;
  const has = (keyword) => pathHasKeyword(typedKey, keyword);
  let base;
  if (key === "") base = "Repository root files";
  else if (has("test") || has("spec")) base = "Test suites and fixtures";
  else if (has("core")) base = "Core business logic and shared foundations";
  else if (has("util")) base = "Shared utilities and helper functions";
  else if (has("api")) {
    if (evidence.http) base = "API route handlers and endpoint definitions";
    else if (evidence.routesParsed === false) base = "API module";
    else base = "Public library API";
  }
  else if (has("component")) base = "Reusable UI components";
  else if (has("hook") && evidence.react) base = "Custom React hooks";
  else if (has("hook")) base = "Hook callbacks";
  else if (has("page")) base = "Application page components";
  else if (has("lib")) base = "Library code and third-party integrations";
  else if (has("service")) base = "Service layer and external integrations";
  else if (has("repository") || has("repositories") || has("dao")) base = "Data access layer";
  else if (has("model")) base = "Data models and schema definitions";
  else if (has("store") || has("state")) base = "State management";
  else if (has("config")) base = "Configuration and settings";
  else if (has("style") || has("css")) base = "Styling and design tokens";
  else if (has("type")) base = "Type definitions and interfaces";
  else if (has("middleware")) base = "Request middleware and interceptors";
  else if (has("auth")) base = "Authentication and authorization";
  else if (has("render")) base = "Rendering logic and output formatters";
  else if (has("publish")) base = "Publishing and delivery integrations";
  else if (has("analyz")) base = "Code analysis and intelligence";
  else if (has("delivery")) base = "Content delivery and distribution";
  else if (has("integrat")) base = "Third-party service integrations";
  else if (has("doc")) base = "Documentation generation";
  else if (has("bin") || has("cli")) base = "CLI entry point and commands";
  else if (has("plugin") || has("extension")) base = "Plugin system and extensions";
  else if (has("prompt") && evidence.ai) base = "Prompt templates for model calls";
  else if (has("provider")) base = "Service provider adapters";
  else if (has("generate") || has("section")) base = "Content generation pipeline";
  else if (has("ai") || has("llm") || has("openai")) base = "AI and machine learning integration";
  else base = "Application module";

  // Enrich with dependency role if available
  if (depRole) {
    return `${base} · ${depRole}`;
  }
  return base;
}

// A module whose files are mostly tests and fixtures is not "Application module".
// The file count stays the same; the role says how much of it is test code.
export function describeModuleWithTests(module, desc) {
  // A fixture project built by an npm `*-fixture` script (dorny/test-reporter `reports/dotnet`).
  if (module?.fixture) {
    const role = desc.replace(/^[^·]*(· )?/, "");
    const base = `Test fixture project (built by ${describeFixtureScripts(module.fixture)})`;
    return role ? `${base} · ${role}` : base;
  }
  const total = Number(module?.fileCount) || 0;
  const tests = Number(module?.testFileCount) || 0;
  if (!total || tests * 2 < total) return desc;
  if (/^Test suites and fixtures/.test(desc)) return desc;
  const role = desc.replace(/^Application module( · )?/, "");
  const base = `Mostly tests and fixtures (${tests} of ${total} files)`;
  return role ? `${base} · ${role}` : base;
}

export function renderModuleCatalog(cfg, scan, ownershipMap = {}, depGraph = null) {
  const hasOwnership = Object.keys(ownershipMap).length > 0;
  const moduleMetrics = computeModuleLevelMetrics(depGraph, scan.modules);
  const lines = [
    `# Module Catalog`,
    ``,
    `> A complete inventory of all code modules in the repository, organized by location and size. Each module represents a distinct area of responsibility within the codebase.`,
    ``,
    `**Total modules:** ${scan.modules.length}`,
    ``,
    `---`,
    ``
  ];

  if (!scan.modules.length) {
    lines.push(
      `No modules detected. Configure \`module_roots\` in \`.repolens.yml\` to define the top-level directories that organize your source code.`,
      ``
    );
    return lines.join("\n");
  }

  lines.push(
    `## Module Inventory`,
    ``
  );

  if (hasOwnership) {
    lines.push(
      `| Module | Files | Role | Owners |`,
      `|--------|-------|------|--------|`
    );
  } else {
    lines.push(
      `| Module | Files | Role |`,
      `|--------|-------|------|`
    );
  }

  for (const module of scan.modules.slice(0, 100)) {
    const depRole = describeModuleRole(module, moduleMetrics);
    // Root files are keyed by the project name; `test-reporter` is not a test module.
    // A Go package at the root is that package, not "Repository root files".
    const desc = catalogDescription(module, depRole, descriptionEvidence(module.key, scan, depGraph));
    const owners = ownershipMap[module.key];
    if (hasOwnership) {
      lines.push(`| \`${module.key}\` | ${module.fileCount} | ${desc} | ${owners ? owners.join(", ") : "—"} |`);
    } else {
      lines.push(`| \`${module.key}\` | ${module.fileCount} | ${desc} |`);
    }
  }

  if (scan.modules.length > 100) {
    lines.push(``, `*Showing the top 100 of ${scan.modules.length} modules.*`);
  }

  lines.push(
    ``,
    `---`,
    ``,
    `*Module detection is based on the \`module_roots\` setting in your RepoLens configuration. Adjust this setting to change how modules are grouped.*`,
    ``
  );

  return lines.join("\n");
}

export function renderApiSurface(cfg, scan, jsdocResult = null) {
  const lines = [
    `# API Surface`,
    ``,
    `> This page documents both the API endpoints the application exposes and the external services it integrates with. Use it as a reference for understanding the system's interfaces.`,
    ``,
    `---`,
    ``
  ];

  // Section 1: Internal API Endpoints
  lines.push(
    `## Internal API Endpoints`,
    ``,
    `These are the backend services the application provides to handle incoming requests.`,
    ``
  );

  if (!scan.api.length) {
    lines.push(
      `No HTTP API routes were detected. RepoLens reads Next.js API routes and Express-style \`app.get(...)\` / \`router.post(...)\` handlers in JavaScript and TypeScript. Python, Go, Java, and C# routes are not parsed, so this is not a claim that those projects have none.`,
      ``
    );
  } else {
    lines.push(
      `**Total endpoints:** ${scan.api.length}`,
      ``,
      `| Method | Path | Implementation |`,
      `|--------|------|----------------|`
    );

    for (const route of scan.api) {
      lines.push(`| ${route.methods.join(", ")} | \`${route.path}\` | \`${route.file}\` |`);
    }

    lines.push(``);
  }

  // Section 2: External API Integrations
  lines.push(
    `---`,
    ``,
    `## External API Integrations`,
    ``,
    `Third-party services the application connects to, grouped by category.`,
    ``
  );

  if (!scan.externalApis || scan.externalApis.length === 0) {
    lines.push(
      `No external API integrations were detected. This section populates automatically when RepoLens identifies SDK imports or API client usage in your codebase.`,
      ``
    );
  } else {
    const byCategory = {};
    for (const api of scan.externalApis) {
      if (!byCategory[api.category]) byCategory[api.category] = [];
      byCategory[api.category].push(api);
    }

    for (const [category, apis] of Object.entries(byCategory)) {
      lines.push(`### ${category}`, ``);
      lines.push(`| Service | Detected In |`);
      lines.push(`|---------|-------------|`);
      for (const api of apis) {
        lines.push(`| ${api.name} | \`${api.detectedIn}\` |`);
      }
      lines.push(``);
    }
  }

  // Section 3: Documented Exports (from JSDoc analysis)
  if (jsdocResult && jsdocResult.detected && jsdocResult.exports.length > 0) {
    lines.push(
      `---`,
      ``,
      `## Documented Exports`,
      ``,
      `Exported functions with JSDoc/TSDoc documentation. Documentation coverage: **${jsdocResult.summary?.coverage || "N/A"}**`,
      ``
    );

    // Show deprecated functions first as warnings
    if (jsdocResult.deprecated && jsdocResult.deprecated.length > 0) {
      lines.push(`### ⚠️ Deprecated Functions`, ``);
      for (const dep of jsdocResult.deprecated) {
        lines.push(`- \`${dep.name}\` in \`${dep.source}\`: ${dep.reason}`);
      }
      lines.push(``);
    }

    // Group by file and show documented exports
    const documentedExports = jsdocResult.exports.filter(e => e.jsdoc);
    if (documentedExports.length > 0) {
      lines.push(`### Function Documentation`, ``);
      
      // Group by file for better organization
      const byFile = {};
      for (const exp of documentedExports) {
        if (!byFile[exp.source]) byFile[exp.source] = [];
        byFile[exp.source].push(exp);
      }

      // Show up to 30 documented functions to avoid overwhelming output.
      // File and export order is sorted: discovery order is not stable.
      let shown = 0;
      const maxToShow = 30;

      const files = Object.keys(byFile).sort((a, b) => a.localeCompare(b));
      for (const file of files) {
        if (shown >= maxToShow) break;

        lines.push(`#### \`${file}\``, ``);

        const exports = [...byFile[file]].sort((a, b) => String(a.name).localeCompare(String(b.name)) || (a.line || 0) - (b.line || 0));
        for (const exp of exports) {
          if (shown >= maxToShow) break;
          shown++;
          
          const jsdoc = exp.jsdoc;
          const isDeprecated = jsdoc.deprecated ? " ⚠️" : "";
          
          lines.push(`**\`${exp.name}()\`**${isDeprecated}`, ``);
          
          if (jsdoc.description) {
            lines.push(jsdoc.description, ``);
          }
          
          if (jsdoc.params.length > 0) {
            lines.push(`**Parameters:**`);
            for (const param of jsdoc.params) {
              const opt = param.optional ? " *(optional)*" : "";
              lines.push(`- \`${param.name}\` (\`${param.type}\`)${opt}${param.description ? `: ${param.description}` : ""}`);
            }
            lines.push(``);
          }
          
          if (jsdoc.returns) {
            lines.push(`**Returns:** \`${jsdoc.returns.type}\`${jsdoc.returns.description ? ` — ${jsdoc.returns.description}` : ""}`, ``);
          }
          
          if (jsdoc.throws.length > 0) {
            lines.push(`**Throws:**`);
            for (const t of jsdoc.throws) {
              lines.push(`- ${t}`);
            }
            lines.push(``);
          }
        }
      }

      if (documentedExports.length > maxToShow) {
        lines.push(``, `> *Showing ${maxToShow} of ${documentedExports.length} documented exports.*`, ``);
      }
    }

    // Summary stats
    lines.push(
      `---`,
      ``,
      `**Documentation Summary:**`,
      `- Total exports: ${jsdocResult.summary?.totalExports || 0}`,
      `- Documented: ${jsdocResult.summary?.documented || 0}`,
      `- Undocumented: ${jsdocResult.summary?.undocumented || 0}`,
      `- Coverage: ${jsdocResult.summary?.coverage || "0%"}`,
      ``
    );
  }

  lines.push(
    `---`,
    ``,
    `*HTTP method reference — GET: retrieve data, POST: create, PUT/PATCH: update, DELETE: remove.*`,
    ``
  );

  return lines.join("\n");
}

export function renderRouteMap(cfg, scan, aiContext = null) {
  const lines = [
    `# Route Map`,
    ``,
    `> A complete listing of user-facing pages and backend API endpoints. This map shows every URL a user or client can interact with, along with the source file that handles each route.`,
    ``,
    `---`,
    ``
  ];

  if (scan.pages?.length) {
    lines.push(
      `## Application Pages (${scan.pages.length})`,
      ``,
      `These are the user-facing views in the application. Each row maps a URL path to its implementing component.`,
      ``,
      `| Path | Source File |`,
      `|------|------------|`
    );

    for (const page of scan.pages.slice(0, 200)) {
      lines.push(`| \`${page.path}\` | \`${page.file}\` |`);
    }

    if (scan.pages.length > 200) {
      lines.push(``, `> **Note:** Showing 200 of ${scan.pages.length} pages. Configure \`scan.include\` to narrow scope.`);
    }

    lines.push(``);
  }

  if (scan.api?.length) {
    lines.push(
      `## API Endpoints (${scan.api.length})`,
      ``,
      `Backend services that handle data operations and business logic.`,
      ``,
      `| Method | Path | Source File |`,
      `|--------|------|------------|`
    );

    for (const route of scan.api.slice(0, 200)) {
      lines.push(`| ${route.methods.join(", ")} | \`${route.path}\` | \`${route.file}\` |`);
    }

    if (scan.api.length > 200) {
      lines.push(``, `> **Note:** Showing 200 of ${scan.api.length} API endpoints.`);
    }

    lines.push(``);
  }

  if (!scan.pages?.length && !scan.api?.length) {
    // Determine project type for context-aware messaging
    const patterns = aiContext?.patterns || [];
    const isCLI = isCliProject(aiContext);
    const isLibrary = isLibraryProject(aiContext) || patterns.some(p => p.toLowerCase().includes("library") || p.toLowerCase().includes("shared"));
    const techStack = aiContext?.techStack || {};
    const hasWebFramework = (techStack.frameworks || []).some(f =>
      /next|react|vue|angular|express|fastify|hono|koa|django|flask|rails|spring/i.test(f)
    );

    lines.push(
      `## Route Detection`,
      ``
    );

    if (isActionProject(aiContext)) {
      lines.push(
        `This project is a **GitHub Action** — workflows run it with \`uses:\`; it does not expose HTTP routes or serve web pages. This is expected behavior, not a detection failure.`,
        ``
      );
    } else if (isCLI) {
      lines.push(
        `This project is a **CLI tool** — it does not expose HTTP routes or serve web pages. This is expected behavior, not a detection failure.`,
        ``,
        `CLI tools interact through terminal commands rather than URLs. See the **System Overview** or **Developer Onboarding** documents for command documentation.`,
        ``
      );
    } else if (isLibrary && !hasWebFramework) {
      lines.push(
        `This project is a **library/package** — it does not define its own routes or pages. Libraries are consumed by other applications that define their own routing.`,
        ``
      );
    } else {
      lines.push(
        `No routes were auto-detected in this scan. RepoLens currently supports:`,
        ``,
        `| Framework | Pattern | Status |`,
        `|-----------|---------|--------|`,
        `| Next.js | \`pages/\` and \`app/\` directories | Supported |`,
        `| Next.js API | \`pages/api/\` and App Router | Supported |`,
        `| Express.js | \`app.get\`, \`router.post\`, etc. | Supported |`,
        `| Fastify | \`fastify.get\`, \`fastify.post\`, etc. | Supported |`,
        `| Hono | \`app.get\`, \`app.post\`, etc. | Supported |`,
        `| React Router | \`<Route>\` components | Supported |`,
        `| Vue Router | \`routes\` array definitions | Supported |`,
        ``,
        `If your project uses a different routing framework, open an issue at [github.com/CHAPIBUNNY/repolens](https://github.com/CHAPIBUNNY/repolens/issues) to request support.`,
        ``
      );
    }
  }

  // Only add the route hint footer for projects that actually have routes
  if (scan.pages?.length || scan.api?.length) {
    lines.push(
      `---`,
      ``,
      `*Paths starting with \`/api/\` are backend endpoints; all others are user-facing pages.*`,
      ``
    );
  }

  return lines.join("\n");
}