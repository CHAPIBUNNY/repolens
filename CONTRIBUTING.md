# Contributing to RepoLens

First of all, thank you for taking the time to contribute to RepoLens.

RepoLens is an open source repository intelligence system designed to generate architecture documentation directly from real codebases. Contributions help make the tool more reliable, more useful, and more widely adopted across engineering teams.

This document explains how to contribute effectively. The current package version is **1.22.1** (`package.json`). 1.22.1 adds the Rust import graph, TanStack Router file routes, and honesty fixes for partial language coverage. 1.22.0 adds `repolens boundaries` and the MCP tool `validate_boundaries`. 1.21.0 adds `repolens cross-repo` and the MCP tool `analyze_cross_repo`. 1.20.3 does not treat a JSDoc-only typedef file as an architecture hub, and it does not call `src/api` HTTP route handlers unless the project has a web framework or a detected HTTP route. 1.20.2 limits the module-key lookup to `where is`, names C, C++, Swift, and Scala on a JavaScript security scan, and cites root type-only cycle files with their extension. 1.20.1 names type-only and deferred cycles in `repolens ask`, says a JavaScript security scan does not cover other languages, keeps a Go package label when testdata sits in the module, and does not call a `bin/` directory a command-line product. 1.20.0 adds opt-in custom JSON webhooks (`REPOLENS_WEBHOOK_URL` or `REPOLENS_WEBHOOK_URLS`, schema `repolens.webhook.v1`, optional `REPOLENS_OUTBOUND_WEBHOOK_SECRET`). 1.19.2 ignores colocated test files as product importers, keeps Django, FastAPI, and Flask controller patterns, lets a user domain hint win over the Go library label, and cites a scanned module on an unsupported language. 1.19.1 labels nested Go library packages as library packages and does not claim an unsupported language has no cycles. 1.19.0 adds opt-in Slack incoming-webhook notifications (`SLACK_WEBHOOK_URL`) and treats Python imports under `if __name__ == "__main__":` as deferred. Publishers are Notion, Confluence, GitHub Wiki, Obsidian, and Markdown. 1.14.0 ships an MCP server, a GitHub Action, and a docs badge. 1.14.1 sets the registry name to `io.github.CHAPIBUNNY/repolens`. 1.14.2 links the docs badge to the gallery and adds `glama.json` and `CITATION.cff`. 1.14.3 adds Cline setup docs. 1.15.0 makes `init --quick` language-aware and Markdown-only, and exits 2 when a scan matches nothing. 1.15.1 makes `watch` exit 2 when the globs match no files, and adds Python and Go code health. 1.15.2 adds Python and Go import graphs, `repolens badge`, and `repolens comment`. 1.15.3 skips Python `TYPE_CHECKING` imports, Node.js built-ins, and test-only pattern evidence, and groups Go hubs by package. 1.15.4 fixes project naming, maturity, entry-file domains, cycle reporting, self-imports, the AI notice, and noise data flows. 1.15.5 reads a flat `src/` as one module, tells a library from a CLI by its `package.json`, keeps tests and examples out of hubs and security severity, and skips empty Route Map and GraphQL pages. 1.16.0 adds `repolens app`. 1.16.1 skips snapshot, sample, fixture, example, and generated trees by default and stops labeling every import cycle as a high-priority refactor.  1.16.2 replaces the project icon with the emerald aperture. 1.16.3 fixes monorepo workspace edges, unsupported-language coverage, and GraphQL false positives. 1.16.4 stops counting TypeScript imports the compiler removes (type-only imports) as runtime edges and cycles. 1.16.5 treats Python function-local imports as deferred and `TYPE_CHECKING` imports as type-only, resolves `from pkg import submodule` to the submodule, and stops labelling product modules as test infrastructure because a package name contains "test". 1.17.0 adds Java and C# import graphs (type-name resolution in `src/analyzers/java-csharp.js`), package / namespace cycles, and code health. 1.18.0 adds `repolens ask`, an MCP `ask` tool, and opt-in grounded lines on `repolens comment`. The roadmap lives in [docs/ROADMAP.md](docs/ROADMAP.md). Generated pages for public repositories are at [the gallery](https://chapibunny.github.io/repolens/). Do not commit `gallery/dist` or `gallery/.cache`; `.github/workflows/gallery.yml` builds those.

---

# Ways to Contribute

There are several ways to contribute to RepoLens.

## Reporting Bugs

If you encounter a bug:

1. Search existing issues first to avoid duplicates.
2. If the issue does not exist, open a new issue.
3. Provide as much detail as possible.

Please include:

- RepoLens version  
- Node.js version  
- Operating system  
- Command executed  
- Error message or stack trace  
- Steps to reproduce the problem  

Clear bug reports help resolve issues quickly.

---

## Suggesting Features

Feature suggestions are welcome.

Before submitting a feature request:

- Check the roadmap in [docs/ROADMAP.md](docs/ROADMAP.md)
- Search existing issues to see if the idea has already been discussed

When proposing a feature, include:

- The problem being solved  
- Expected behavior  
- Example usage  
- Any alternative solutions considered  

RepoLens focuses on **repository intelligence and documentation automation**, so suggestions aligned with this goal are most valuable.

---

## Improving Documentation

Documentation improvements are always appreciated.

Examples include:

- Improving the README
- Clarifying configuration examples
- Improving onboarding instructions
- Fixing typos or formatting
- Expanding usage examples

Documentation contributions are often the easiest way to start contributing.

---

# Development Setup

## 1. Clone the repository

    git clone https://github.com/CHAPIBUNNY/repolens.git
    cd repolens

## 2. Install dependencies

    npm install

## 3. Link the CLI locally

    npm link

You can now run RepoLens locally:

    repolens publish

---

# Running Tests

Before submitting a pull request, ensure tests pass.

    npm test

All tests must pass before a contribution can be merged.

---

# Pull Request Guidelines

Please follow these guidelines when submitting a pull request.

## Before Opening a Pull Request

- Ensure the feature or bug fix has an associated issue
- Ensure tests pass
- Update documentation if necessary
- Read the [AI Policy](AI_POLICY.md) if you used AI tools

Opening a pull request fills in [the PR template](.github/pull_request_template.md). Complete every section, including the AI-assistance disclosure.

## Pull Request Expectations

A good pull request should:

- Have a clear and descriptive title
- Explain the motivation for the change
- Describe the implementation
- Reference related issues when applicable

Small, focused pull requests are preferred over large sweeping changes.

---

# AI-Assisted Contributions

AI-assisted contributions are welcome. Disclose AI use in your PR, and review and test every change yourself. See [AI_POLICY.md](AI_POLICY.md).

---

# Code Style

RepoLens aims to keep the codebase simple and maintainable.

General principles:

- Prefer clarity over cleverness
- Avoid unnecessary dependencies
- Keep modules small and focused
- Write descriptive function and variable names
- Follow the existing project structure

Consistency with the existing codebase is important.

---

# Security Issues

If you discover a security vulnerability:

**Do not open a public issue.**

Instead report it privately via email:

    trades@rabitaitrades.com

Security issues will be investigated and addressed as quickly as possible.

---

# Community Guidelines

RepoLens aims to maintain a respectful and collaborative community.

Please:

- Be respectful
- Provide constructive feedback
- Focus discussions on improving the project

Harassment, abusive language, or disrespectful behavior will not be tolerated.

---

# License

By contributing to RepoLens, you agree that your contributions will be licensed under the project's MIT License.

---

Thank you for contributing to RepoLens.
