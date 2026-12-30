# AI-Enhanced Documentation

As of v0.4.0, RepoLens supports AI-powered documentation generation that creates clear, audience-specific documentation for both technical and non-technical readers. This feature is in the current version (v1.22.1). The MCP server stays on the deterministic path unless a tool call sets `deterministic: false`. That switch applies to `generate_docs` and to `ask`. `analyze_cross_repo` and `validate_boundaries` are always deterministic. `repolens badge` and the GitHub Action `badge` mode never call a model. `repolens comment` and the GitHub Action `comment` mode stay deterministic unless AI is explicitly opted in (`repolens comment --ai`, or `REPOLENS_COMMENT_AI=true`, together with `REPOLENS_AI_ENABLED=true` and a provider key). `repolens ask` is deterministic unless `--ai` is passed under the same conditions. Details are in [ASK.md](ASK.md).

## Overview

RepoLens uses a hybrid approach:

1. **Deterministic extraction** - Scans your repository structure, files, routes, APIs, and technologies
2. **Structured context** - Builds intermediate JSON artifacts with facts about your codebase
3. **AI synthesis** - Uses LLMs to generate human-readable explanations and insights
4. **Audience-aware output** - Creates documents for engineers, PMs, stakeholders, and executives

This approach prevents hallucination while providing rich, readable documentation.

## Document Structure

RepoLens generates up to 17 documents by default. `route_map` is skipped when no pages or API routes are found, and `graphql_schema` is skipped when no GraphQL schema is found (15 documents for a plain library), unless `documentation.sections` lists them:

Filenames below are the numbered set written by `writeDocumentSet`. The Markdown publisher writes a second snake_case copy (`executive_summary.md`, and `architecture_diff.md` for the change-impact key).

### Non-technical

- **00-executive-summary.md** - What the system does, who it serves, key risks (`ai: true`)

### Mixed audience

- **01-system-overview.md** - High-level technical snapshot
- **02-business-domains.md** - Codebase structure in business language
- **05-route-map.md** - User-facing pages and capabilities
- **07-data-flows.md** - How information moves through the system
- **08-change-impact.md** - PR/diff analysis in plain language (document key `arch_diff`)
- **09-system-map.md** - Unicode diagram with explanation
- **14-architecture-drift.md** - Structural changes tracked against a baseline
- **16-code-health.md** - Cyclomatic complexity and an A–F health score

### Technical

- **03-architecture-overview.md** - Layered architecture analysis
- **04-module-catalog.md** - Complete code module inventory
- **06-api-surface.md** - Backend API documentation
- **10-developer-onboarding.md** - Quick start for new engineers
- **11-graphql-schema.md** - GraphQL types, queries, mutations, and resolvers
- **12-type-graph.md** - TypeScript interfaces, classes, and type relationships
- **13-dependency-graph.md** - Import analysis with circular dependency detection. A package importing its own name (examples, docs) is not listed as an external dependency
- **15-security-hotspots.md** - Static anti-pattern findings with CWE ids

GraphQL, the type graph, the dependency graph, architecture drift, security hotspots, and code health are deterministic (`ai: false`). The other eleven documents call the model when AI is enabled.

## Enabling AI Features

### 1. Set Environment Variables

Create a `.env` file (or set in GitHub Actions secrets):

```bash
# Enable AI features
REPOLENS_AI_ENABLED=true

# Your OpenAI API key (or compatible provider)
REPOLENS_AI_API_KEY=sk-xxx

# API endpoint (optional, defaults to OpenAI)
REPOLENS_AI_BASE_URL=https://api.openai.com/v1

# Model to use
REPOLENS_AI_MODEL=gpt-5-mini
```

### 2. Configure in .repolens.yml

```yaml
features:
  executive_summary: true
  business_domains: true
  architecture_overview: true
  data_flows: true
  developer_onboarding: true
  ai_enrichment: true

ai:
  enabled: true
  mode: "hybrid" # deterministic facts + AI explanations
  max_tokens: 2500
```

### 3. Run Publish

```bash
npx @chappibunny/repolens publish
```

## AI Providers

RepoLens supports multiple AI providers natively. Set `REPOLENS_AI_PROVIDER` to select one.

### GitHub Models (Free — Recommended for GitHub Actions)

Every GitHub repository gets free access to AI models via [GitHub Models](https://github.com/marketplace/models). In GitHub Actions, the `GITHUB_TOKEN` is already available — no API key signup needed.

```bash
REPOLENS_AI_ENABLED=true
REPOLENS_AI_PROVIDER=github
# Uses GITHUB_TOKEN automatically — no REPOLENS_AI_API_KEY needed
# Default model: gpt-4o-mini (free tier)
```

**GitHub Actions workflow:**
```yaml
env:
  REPOLENS_AI_ENABLED: true
  REPOLENS_AI_PROVIDER: github
  GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

> **Free tier limits:** about 150 requests/day for gpt-4o-mini. A default run sends one synthesis per AI-enabled document (11 of the 17).

### OpenAI

```bash
REPOLENS_AI_PROVIDER=openai_compatible
REPOLENS_AI_BASE_URL=https://api.openai.com/v1
REPOLENS_AI_API_KEY=sk-xxx
REPOLENS_AI_MODEL=gpt-5-mini
```

### Anthropic

```bash
REPOLENS_AI_PROVIDER=anthropic
REPOLENS_AI_API_KEY=sk-ant-xxx
REPOLENS_AI_MODEL=claude-sonnet-4-20250514
```

### Google Gemini

```bash
REPOLENS_AI_PROVIDER=google
REPOLENS_AI_API_KEY=xxx
REPOLENS_AI_MODEL=gemini-pro
```

### Azure OpenAI

```bash
REPOLENS_AI_PROVIDER=openai_compatible
REPOLENS_AI_BASE_URL=https://your-resource.openai.azure.com/openai/deployments/your-deployment
REPOLENS_AI_API_KEY=xxx
REPOLENS_AI_MODEL=gpt-5-mini
```

### Local Models (Ollama, LM Studio, etc.)

```bash
REPOLENS_AI_PROVIDER=openai_compatible
REPOLENS_AI_BASE_URL=http://localhost:11434/v1
REPOLENS_AI_API_KEY=dummy # not used for local
REPOLENS_AI_MODEL=llama3
```

## Configuration Options

### AI Section

```yaml
ai:
  enabled: true # Master switch
  
  mode: "hybrid" # Options: hybrid, full, off
    # hybrid: Deterministic facts + AI explanations
    # full: More AI-generated content
    # off: Deterministic only
  
  audience_default: "mixed" # Default target audience
    # mixed: Readable by technical and non-technical
    # technical: Developer-focused
    # non-technical: Leadership/stakeholder-focused
  
  max_tokens: 2500 # Maximum response length
```

### Business Domains

Help AI understand your codebase by defining business domains:

```yaml
domains:
  authentication:
    match: ["auth", "login", "session"]
    description: "User authentication flows"
  
  payments:
    match: ["payment", "stripe", "checkout"]
    description: "Payment processing"
  
  market_data:
    match: ["stock", "chart", "price"]
    description: "Financial market data"
```

### Documentation Output

```yaml
documentation:
  output_dir: ".repolens" # Where to write files
  include_artifacts: true # Save JSON for debugging
  file_prefix: true # Add 00-, 01- numbers
  
  sections: # Which documents to generate
    - executive_summary
    - system_overview
    - business_domains
    - architecture_overview
    - module_catalog
    - route_map
    - api_surface
    - data_flows
    - change_impact
    - system_map
    - developer_onboarding
```

## Cost Considerations

AI generation adds cost. Typical pricing (GPT-5-mini):

- Small repo (~50 modules): $0.10 - $0.30 per run
- Medium repo (~200 modules): $0.30 - $0.80 per run
- Large repo (~500 modules): $0.80 - $2.00 per run

Tips to reduce cost:

1. Use `gpt-5-nano` for faster, cheaper results
2. Disable documents you don't need in `documentation.sections`
3. Run on main branch only (configure `notion.branches`)
4. Use local models for free (quality varies)

## Fallback Behavior

If AI is disabled or fails, RepoLens generates deterministic documentation automatically. You'll see a note: "AI-enhanced documentation is disabled."

## Zero Hallucination Policy

RepoLens prompts are designed to prevent AI from inventing facts:

- AI receives only structured JSON context (not raw code)
- Prompts explicitly forbid fabrication
- AI must state uncertainty when context is insufficient
- Deterministic facts (file counts, routes, modules) are never AI-generated

## Example Outputs

### Executive Summary (with AI)

```markdown
# Executive Summary

## What this system does

Based on the detected modules and routing structure, this appears to be 
a financial analytics platform that combines market data visualization, 
user account management, and research content delivery.

## Who it serves

The system serves retail investors and financial analysts who need...

## Core capabilities

1. Real-time market data analysis with interactive charts
2. Portfolio tracking and trade management
3. Research articles and investment insights
...
```

### Executive Summary (without AI)

```markdown
# Executive Summary

## What this system does

my-project is a Next.js, React application with 271 modules across 
1139 files.

## Main system areas

The codebase is organized into 12 main domains:
- Market Data & Analysis: 45 modules
- Authentication: 8 modules
...

Note: AI-enhanced documentation is disabled.
```

The deterministic Executive Summary scores maturity from the release version, tag and commit history, tests, CI, docs, and dependency health, and shows it as `Production-grade (5/6 indicators)`. A signal that cannot be measured (commit age in a shallow clone) is left out of the total. Circular dependencies appear as a finding in the Architecture Overview, not as an architectural pattern.

## Grounded Q&A and the architecture comment

`repolens ask` and the MCP `ask` tool answer from the dependency graph. The default is deterministic: no model and no network. `--ai` (CLI) or `deterministic: false` (MCP) sends the question and graph facts only — modules, edges, cycles, hubs, orphans, and health rows. Source code is not sent. Citations that are not in the graph are dropped.

`repolens comment` can add a "Why it matters" line and a suggested fix for a new cycle, a new hub, or a coupling change. That section is generated only when AI is explicitly enabled for the comment, and every line has to cite an edge from the diff. Without the opt-in, the comment is the same deterministic diff as before.

`repolens badge` does not call a model.

## Troubleshooting

### "AI features are disabled"

Set `REPOLENS_AI_ENABLED=true`

### "Missing API key"

Set `REPOLENS_AI_API_KEY=your-key`

### "Request timeout"

Increase timeout: `REPOLENS_AI_TIMEOUT_MS=120000` (2 minutes)

### "Rate limit exceeded"

Wait and retry, or reduce `max_tokens`

### Poor quality output

- Try `gpt-5.4` for highest quality output
- Increase `max_tokens`
- Add more detail to `domains` configuration

### Running costs too high

- Use `gpt-5-nano` instead of `gpt-5-mini`
- Reduce number of documents in `documentation.sections`
- Run less frequently (only on main branch merges)

## Next Steps

1. Start with default settings and `gpt-5-mini`
2. Review generated documentation
3. Add business domains to improve quality
4. Adjust `max_tokens` as needed
5. Switch to `gpt-5-nano` to reduce costs if quality is acceptable
