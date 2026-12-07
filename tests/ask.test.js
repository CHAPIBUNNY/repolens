import { describe, it, expect, afterEach, vi } from "vitest";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { parseCliArgs } from "../src/cli-args.js";
import { printHelp } from "../src/help.js";
import {
  answerDeterministic,
  answerQuestion,
  askTelemetryPayload,
  parseIntent,
  toAskContract,
  validateGroundedAnswer,
} from "../src/ask/answer.js";
import { factsForModel, loadRepositoryFacts } from "../src/ask/facts.js";
import { askMode, runAskCli } from "../src/ask/run.js";
import {
  collectCommentFacts,
  commentAiRequested,
  groundCommentLines,
  maybeAppendWhyItMatters,
} from "../src/ask/comment-explain.js";
import { COMMENT_FOOTER } from "../src/delivery/comment-constants.js";
import {
  compareArchitecture,
  renderArchitectureComment,
  runPullRequestComment,
} from "../src/delivery/architecture-comment.js";
import { createMcpServer } from "../src/mcp/server.js";
import { TOOL_NAMES, callTool } from "../src/mcp/tools.js";
import * as telemetry from "../src/utils/telemetry.js";

const cliPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.js");
const MARKER = "SUPER_SECRET_SOURCE_MARKER";

function runCli(args, env = {}) {
  return new Promise((resolve) => {
    execFile("node", [cliPath, ...args], {
      env: { ...process.env, NODE_ENV: "test", ...env },
    }, (error, stdout, stderr) => {
      resolve({
        exitCode: error ? error.code : 0,
        stdout: stdout || "",
        stderr: stderr || "",
      });
    });
  });
}

function git(cwd, args) {
  execFileSync("git", ["-c", "safe.directory=*", ...args], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function fixtureRepo() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-ask-"));
  await fs.mkdir(path.join(root, "src"), { recursive: true });
  await fs.writeFile(path.join(root, "src/a.js"), `export const marker = "${MARKER}";\nimport { b } from "./b.js";\nexport const a = 1;\n`);
  await fs.writeFile(path.join(root, "src/b.js"), "import { a } from \"./a.js\";\nexport const b = a;\n");
  await fs.writeFile(path.join(root, "src/c.js"), "import { a } from \"./a.js\";\nexport const c = a;\n");
  await fs.writeFile(path.join(root, "src/orphan.js"), "export const orphan = 1;\n");
  const nested = "if (x) {\n".repeat(12);
  const close = "}\n".repeat(12);
  await fs.writeFile(path.join(root, "src/risky.js"), `export function risky(x) {\n${nested}return x;\n${close}}\n`);
  return root;
}

function scanConfig(root) {
  return {
    __repoRoot: root,
    configVersion: 1,
    project: { name: "fixture" },
    publishers: ["markdown"],
    module_roots: ["src"],
    scan: { include: ["src/**/*.js"], ignore: ["**/node_modules/**"] },
    outputs: { pages: [{ key: "system_overview", title: "System Overview" }] },
    ai: { enabled: false, mode: "off" },
  };
}

describe("ask intent parsing and citations", () => {
  it("recognizes the grounded question shapes", () => {
    expect(parseIntent("What depends on src/lib.js?").intent).toBe("dependents");
    expect(parseIntent("what does src/lib.js import").intent).toBe("imports");
    expect(parseIntent("why is src/lib.js a hub").intent).toBe("hub");
    expect(parseIntent("cycles involving src/a.js").intent).toBe("cycles");
    expect(parseIntent("which modules are riskiest").intent).toBe("risk");
    expect(parseIntent("where is parse.js").intent).toBe("where");
    expect(parseIntent("what cycles are there?").intent).toBe("cycles");
    expect(parseIntent("what cycles are there?").subject).toBe("");
    expect(parseIntent("are there any cycles").intent).toBe("cycles");
    expect(parseIntent("what are the hubs?").intent).toBe("hubs");
    expect(parseIntent("what is the weather today").intent).toBe("unknown");
  });

  it("answers from the graph offline and cites real edges", async () => {
    const root = await fixtureRepo();
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      throw new Error("network disabled");
    };
    const previous = process.env.REPOLENS_AI_ENABLED;
    const previousKey = process.env.REPOLENS_AI_API_KEY;
    process.env.REPOLENS_AI_ENABLED = "true";
    process.env.REPOLENS_AI_API_KEY = "sk-test";
    try {
      const { facts } = await loadRepositoryFacts(root, scanConfig(root));
      expect(factsForModel(facts).edges.length).toBeGreaterThan(0);
      expect(JSON.stringify(factsForModel(facts))).not.toContain(MARKER);

      const depends = answerDeterministic("what depends on src/a.js", facts);
      expect(depends.mode).toBe("deterministic");
      expect(depends.answer).toMatch(/src\/b\.js|src\/c\.js/);
      expect(depends.citations.some((citation) => citation.edge && citation.edge.includes("src/a"))).toBe(true);
      for (const citation of depends.citations) {
        if (citation.edge) expect(facts.edges.some((edge) => `${edge.from} -> ${edge.to}` === citation.edge)).toBe(true);
        expect(facts.nodes.some((node) => node.file === citation.file || node.key === citation.file)).toBe(true);
      }

      const imports = answerDeterministic("what does src/a.js import", facts);
      expect(imports.answer).toContain("src/b.js");
      expect(imports.citations.some((citation) => citation.edge === "src/a -> src/b")).toBe(true);

      const hub = answerDeterministic("why is src/a.js a hub", facts);
      expect(hub.answer).toMatch(/not a hub|is a hub/);
      expect(hub.citations.length).toBeGreaterThan(0);

      const listedCycles = answerDeterministic("what cycles are there?", facts);
      expect(listedCycles.unanswered).not.toBe(true);
      expect(listedCycles.answer).toMatch(/Cycle:|no cycles/);

      const hubs = answerDeterministic("what are the hubs?", facts);
      expect(hubs.unanswered).not.toBe(true);
      expect(hubs.answer).toMatch(/hub/i);

      const cycles = answerDeterministic("cycles involving src/a.js", facts);
      expect(cycles.answer).toMatch(/src\/a -> src\/b|src\/b -> src\/a/);
      expect(cycles.citations.some((citation) => citation.edge === "src/a -> src/b" || citation.edge === "src/b -> src/a")).toBe(true);

      const risk = answerDeterministic("which modules are riskiest", facts);
      expect(risk.answer).toMatch(/health score/);
      expect(risk.citations.some((citation) => citation.file.endsWith("risky.js"))).toBe(true);

      const where = answerDeterministic("where is orphan.js", facts);
      expect(where.answer).toContain("src/orphan.js");
      expect(where.citations[0].file).toBe("src/orphan.js");

      const orphans = answerDeterministic("which files are orphans", facts);
      expect(orphans.answer).toContain("src/orphan.js");

      const unknown = answerDeterministic("what is the meaning of this repository", facts);
      expect(unknown.unanswered).toBe(true);
      expect(unknown.answer).toMatch(/cannot be answered from the dependency graph/);
      expect(unknown.citations).toEqual([]);

      const offline = await answerQuestion("what depends on src/a.js", facts, { mode: "deterministic" });
      expect(offline.mode).toBe("deterministic");
      expect(calls).toEqual([]);
    } finally {
      globalThis.fetch = original;
      if (previous === undefined) delete process.env.REPOLENS_AI_ENABLED;
      else process.env.REPOLENS_AI_ENABLED = previous;
      if (previousKey === undefined) delete process.env.REPOLENS_AI_API_KEY;
      else process.env.REPOLENS_AI_API_KEY = previousKey;
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("drops citations and sentences that are not in the graph", () => {
    const facts = {
      nodes: [{ key: "src/a", file: "src/a.js", imports: [], importedBy: [], externalImports: [] }],
      edges: [{ from: "src/a", to: "src/b", fromFile: "src/a.js", toFile: "src/b.js" }],
      modules: [{ key: "src" }],
      cycles: [],
      hubs: [],
      orphans: [],
      health: [],
      moduleForFile: () => "src",
    };
    const grounded = validateGroundedAnswer({
      answer: "src/a.js imports src/b.js (src/a -> src/b). The unused file fake/nope.js is a secret hub.",
      citations: [
        { file: "src/a.js", module: "src", edge: "src/a -> src/b" },
        { file: "fake/nope.js", edge: "fake/nope -> missing" },
      ],
    }, facts);
    expect(grounded.citations).toEqual([{ file: "src/a.js", module: "src", edge: "src/a -> src/b" }]);
    expect(grounded.answer).toContain("src/a -> src/b");
    expect(grounded.answer).not.toContain("fake/nope.js");
    expect(grounded.answer).toContain("Unverified sentences were removed.");
    expect(grounded.droppedCitations).toBe(1);
  });

  it("sends the model graph facts only and keeps mode ai when the reply is grounded", async () => {
    const root = await fixtureRepo();
    try {
      const { facts } = await loadRepositoryFacts(root, scanConfig(root));
      let prompt = "";
      const generateText = async ({ user }) => {
        prompt = user;
        return {
          success: true,
          parsed: {
            answer: "src/a.js imports src/b.js (src/a -> src/b).",
            citations: [
              { file: "src/a.js", module: "src", edge: "src/a -> src/b" },
              { file: "not/real.js", edge: "nope -> none" },
            ],
          },
        };
      };
      const result = await answerQuestion("what does src/a.js import", facts, { mode: "ai", generateText });
      expect(result.mode).toBe("ai");
      expect(prompt).toContain("src/a -> src/b");
      expect(prompt).not.toContain(MARKER);
      expect(result.citations.map((citation) => citation.file)).toEqual(["src/a.js"]);
      expect(result.answer).not.toContain("not/real.js");
      const contract = toAskContract(result);
      expect(Object.keys(contract).sort()).toEqual(["answer", "citations", "mode", "question"]);
      expect(contract.mode).toBe("ai");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("falls back without calling the network when AI was requested but not configured", async () => {
    expect(askMode({ ai: true, env: {} })).toBe("deterministic");
    expect(askMode({ ai: false, env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" } })).toBe("deterministic");
    expect(askMode({
      ai: true,
      deterministic: true,
      env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" },
    })).toBe("deterministic");
    expect(askMode({
      ai: true,
      env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" },
    })).toBe("ai");
  });
});

describe("ask CLI", () => {
  it("parses the question and the flags", () => {
    const parsed = parseCliArgs(["ask", "--json", "--target", "/tmp/repo", "what depends on src/a.js"]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.command).toBe("ask");
    expect(parsed.question).toBe("what depends on src/a.js");
    expect(parsed.flags["--json"]).toBe(true);
    expect(parsed.flags["--target"]).toBe("/tmp/repo");
    expect(parseCliArgs(["--deterministic", "ask", "--ai", "where is orphan.js"]).flags["--deterministic"]).toBe(true);
    expect(parseCliArgs(["publish", "extra"]).errors[0]).toMatch(/Unexpected argument/);
  });

  it("prints ask help and a JSON contract without calling the network", async () => {
    const help = await runCli(["ask", "--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("repolens ask");
    expect(help.stdout).toContain("--json");
    expect(help.stdout).toContain("--deterministic");

    const missing = await runCli(["ask"]);
    expect(missing.exitCode).toBe(2);

    const root = await fixtureRepo();
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async () => {
      calls.push(1);
      throw new Error("network disabled");
    };
    try {
      const result = await runCli(
        ["ask", "--json", "--target", root, "what depends on src/a.js"],
        { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk-test" },
      );
      expect(result.exitCode).toBe(0);
      const contract = JSON.parse(result.stdout);
      expect(contract.mode).toBe("deterministic");
      expect(contract.question).toContain("src/a.js");
      expect(contract.citations.length).toBeGreaterThan(0);
      expect(contract.answer).not.toContain(MARKER);
      expect(calls).toEqual([]);
    } finally {
      globalThis.fetch = original;
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("does not put the question in telemetry", async () => {
    const root = await fixtureRepo();
    const track = vi.spyOn(telemetry, "trackUsage");
    const context = vi.spyOn(telemetry, "setContext");
    try {
      const code = await runAskCli({
        target: root,
        question: "where is telemetry-secret-phrase",
        json: true,
        stdout: () => {},
        stderr: () => {},
      });
      expect(code).toBe(0);
      const blob = JSON.stringify(track.mock.calls) + JSON.stringify(context.mock.calls);
      expect(blob).not.toContain("telemetry-secret-phrase");
      expect(blob).not.toContain(MARKER);
      const payload = askTelemetryPayload({
        question: "telemetry-secret-phrase",
        answer: "secret answer",
        citations: [{ file: "src/orphan.js" }],
        mode: "deterministic",
      });
      expect(JSON.stringify(payload)).not.toContain("secret");
      expect(payload).toEqual({
        command: "ask",
        aiEnabled: false,
        mode: "deterministic",
        citationCount: 1,
        unanswered: false,
      });
    } finally {
      track.mockRestore();
      context.mockRestore();
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe("ask MCP tool", () => {
  afterEach(() => {
    delete process.env.REPOLENS_WORKSPACE;
  });

  it("registers ask and returns the JSON contract offline", async () => {
    const root = await fixtureRepo();
    process.env.REPOLENS_WORKSPACE = root;
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async () => {
      calls.push(1);
      throw new Error("network disabled");
    };
    process.env.REPOLENS_AI_ENABLED = "true";
    const server = createMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "repolens-test", version: "1.0.0" });
    await client.connect(clientTransport);
    try {
      const listed = await client.listTools();
      const names = listed.tools.map((tool) => tool.name).sort();
      expect(names).toEqual([...TOOL_NAMES].sort());
      expect(names).toContain("ask");
      const ask = listed.tools.find((tool) => tool.name === "ask");
      expect(ask.annotations.readOnlyHint).toBe(true);
      const schema = ask.inputSchema;
      expect(schema.properties.question).toBeTruthy();
      expect(schema.properties.deterministic).toBeTruthy();
      expect(schema.required).toContain("question");

      const result = await callTool("ask", { question: "what does src/b.js import" });
      expect(result.isError).toBeUndefined();
      const contract = JSON.parse(result.content[0].text);
      expect(contract.mode).toBe("deterministic");
      expect(contract.citations.some((citation) => citation.edge === "src/b -> src/a")).toBe(true);
      expect(contract.answer).not.toContain(MARKER);
      expect(calls).toEqual([]);

      const missing = await callTool("ask", {});
      expect(missing.isError).toBe(true);
    } finally {
      delete process.env.REPOLENS_AI_ENABLED;
      globalThis.fetch = original;
      await client.close();
      await server.close();
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe("comment explanations stay opt-in", () => {
  it("does not change the comment when AI is off", async () => {
    expect(commentAiRequested({ env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" } })).toBe(false);
    expect(commentAiRequested({
      ai: true,
      env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" },
    })).toBe(true);
    const body = `diff\n\n${COMMENT_FOOTER}`;
    const calls = [];
    const next = await maybeAppendWhyItMatters(body, { baseScore: { ok: false } }, {
      ai: true,
      env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" },
      generateText: async () => {
        calls.push(1);
        return { success: true, parsed: { lines: [] } };
      },
    });
    expect(calls).toEqual([]);
    expect(next).toBe(body);
    expect(next).not.toContain("Why it matters");
  });

  it("adds a why line only for edges that are in the diff", async () => {
    const report = {
      baseScore: { ok: true, depGraph: { cycles: [], edges: [], stats: { hubs: [] } } },
      headScore: {
        ok: true,
        depGraph: {
          cycles: [["src/a", "src/b", "src/a"]],
          edges: [{ from: "src/a", to: "src/b" }, { from: "src/b", to: "src/a" }],
          stats: { hubs: [{ key: "src/a", importedBy: 6 }] },
        },
      },
      deps: { addedEdges: ["src/a -> src/b"], removedEdges: [] },
    };
    const facts = collectCommentFacts(report);
    expect(facts.allowed).toContain("src/a -> src/b");
    const kept = groundCommentLines({
      lines: [
        { kind: "cycle", edges: ["src/a -> src/b"], why: "src/a -> src/b closes a loop.", fix: "Break src/a -> src/b." },
        { kind: "coupling", edges: ["nope -> missing"], why: "nope -> missing is new.", fix: "Remove nope -> missing." },
      ],
    }, facts);
    expect(kept).toHaveLength(1);
    expect(kept[0].edges).toEqual(["src/a -> src/b"]);

    const body = renderArchitectureComment({
      base: "aaa",
      head: "bbb",
      diffData: { added: [], removed: [], modified: [], impactedModules: [] },
      deps: { addedDeps: [], removedDeps: [], addedEdges: [], removedEdges: [], addedEdgeCount: 0, removedEdgeCount: 0 },
      baseScore: { ok: false },
      headScore: { ok: false },
      hotspots: [],
    });
    const explained = await maybeAppendWhyItMatters(body, report, {
      ai: true,
      env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" },
      generateText: async ({ user }) => {
        expect(user).toContain("src/a -> src/b");
        expect(user).not.toContain(MARKER);
        return {
          success: true,
          parsed: {
            lines: [
              { kind: "cycle", edges: ["src/a -> src/b"], why: "The new edge src/a -> src/b closes a cycle.", fix: "Split src/a -> src/b." },
              { kind: "coupling", edges: ["invented -> edge"], why: "invented -> edge matters.", fix: "Drop invented -> edge." },
            ],
          },
        };
      },
    });
    expect(explained).toContain("### Why it matters");
    expect(explained).toContain("`src/a -> src/b`");
    expect(explained).not.toContain("invented -> edge");
    expect(explained.endsWith(COMMENT_FOOTER)).toBe(true);

    const dropped = await maybeAppendWhyItMatters(body, report, {
      ai: true,
      env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk" },
      generateText: async () => ({
        success: true,
        parsed: { lines: [{ kind: "coupling", edges: ["invented -> edge"], why: "invented -> edge.", fix: "invented -> edge." }] },
      }),
    });
    expect(dropped).toBe(body);
  });

  it("prints the same architecture comment when the CLI does not opt in", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "repolens-ask-comment-"));
    try {
      git(dir, ["init", "-b", "main"]);
      git(dir, ["config", "user.email", "test@example.com"]);
      git(dir, ["config", "user.name", "RepoLens Test"]);
      git(dir, ["config", "commit.gpgsign", "false"]);
      await fs.mkdir(path.join(dir, "src"), { recursive: true });
      await fs.writeFile(path.join(dir, "src/a.js"), "export const a = 1;\n");
      git(dir, ["add", "."]);
      git(dir, ["commit", "-m", "base"]);
      const base = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
      await fs.writeFile(path.join(dir, "src/b.js"), "import { a } from \"./a.js\";\nexport const b = a;\n");
      git(dir, ["add", "."]);
      git(dir, ["commit", "-m", "head"]);
      const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
      const report = await compareArchitecture(dir, base, head);
      const plain = renderArchitectureComment(report);
      const calls = [];
      let printed = "";
      const code = await runPullRequestComment({
        repo: dir,
        base,
        head,
        env: { REPOLENS_AI_ENABLED: "true", REPOLENS_AI_API_KEY: "sk-test" },
        event: {},
        stdout: (text) => { printed = text; },
        generateText: async () => {
          calls.push(1);
          return { success: true, parsed: { lines: [] } };
        },
      });
      expect(code).toBe(0);
      expect(calls).toEqual([]);
      expect(printed).toBe(plain);
      expect(printed).not.toContain("Why it matters");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }, 20000);
});

describe("ask help is on the command list", () => {
  it("includes ask in the global help", () => {
    const lines = [];
    const original = console.log;
    console.log = (...args) => lines.push(args.join(" "));
    try {
      printHelp();
    } finally {
      console.log = original;
    }
    expect(lines.join("\n")).toContain("ask");
  });
});
