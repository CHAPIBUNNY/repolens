# Security Policy

```
    ██████╗ ███████╗██████╗  ██████╗ ██╗     ███████╗███╗   ██╗███████╗
    ██╔══██╗██╔════╝██╔══██╗██╔═══██╗██║     ██╔════╝████╗  ██║██╔════╝
    ██████╔╝█████╗  ██████╔╝██║   ██║██║     █████╗  ██╔██╗ ██║███████╗
    ██╔══██╗██╔══╝  ██╔═══╝ ██║   ██║██║     ██╔══╝  ██║╚██╗██║╚════██║
    ██║  ██║███████╗██║     ╚██████╔╝███████╗███████╗██║ ╚████║███████║
    ╚═╝  ╚═╝╚══════╝╚═╝      ╚═════╝ ╚══════╝╚══════╝╚═╝  ╚═══╝╚══════╝
                        🔒 Security First 🛡️
```

## Supported Versions

RepoLens follows semantic versioning. Security updates are provided for:

| Version | Supported          |
| ------- | ------------------ |
| 1.x     | :white_check_mark: |
| < 1.0   | :x:                |

**Note**: The supported line is the current 1.x release (1.22.1). Security fixes ship on that line. 0.x releases are not supported. The MCP server refuses paths outside the workspace and does not call the network in deterministic mode. `analyze_cross_repo` and `validate_boundaries` use the same containment, including symlink escapes. `repolens cross-repo` rejects null bytes, control characters, and shell metacharacters in repository paths, and it redacts secrets in the report. `repolens boundaries` rejects the same characters in declared paths and redacts secrets in the report. The GitHub Action passes inputs as environment variables and checks them before building the `npx` argument list. `repolens doctor`, `demo`, and `publish` refuse a scan that matches 0 files (exit 2) so an empty or wrong-language config does not look like a successful run. `watch` exits 2 when `module_roots` are missing or `scan.include` matches no files. `--target` must be an existing directory. `publish --strict` refuses to continue when a configured publisher is missing credentials.

`repolens ask` and the MCP `ask` tool are deterministic by default and make no network call. When AI is explicitly enabled (`repolens ask --ai`, or MCP `ask` with `deterministic: false`, and `REPOLENS_AI_ENABLED=true` plus a provider key), the provider receives the question and graph facts only: modules, import edges, cycles, hubs, orphans, and health scores. Source file contents are not sent. Question text is part of that model prompt and is not included in telemetry. `repolens comment` sends the same kind of graph-only prompt, and only for edges in the diff, when `--ai` or `REPOLENS_COMMENT_AI=true` is set with AI enabled. `repolens badge` does not call a provider. Do not put secrets in an ask question.

## Reporting a Vulnerability

We take security seriously. If you discover a security vulnerability in RepoLens, please report it responsibly:

### Reporting Process

1. **Do NOT open a public GitHub issue** for security vulnerabilities
2. **Email** security reports to: trades@rabitaitrades.com
3. **Include**:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Any suggested fixes (optional)

### What to Expect

- **Acknowledgment**: Within 48 hours
- **Initial Assessment**: Within 5 business days
- **Resolution Timeline**: Critical issues within 7 days, others within 30 days
- **Disclosure**: Coordinated disclosure after the fix is released

### Scope

**In Scope**:
- Code injection via configuration files
- Credential leakage in logs/telemetry/documentation
- Denial of service via malformed inputs
- Supply chain vulnerabilities (dependencies, GitHub Actions)
- Path traversal attacks
- API rate limit bypasses

**Out of Scope**:
- Social engineering attacks
- Physical access attacks
- Issues in third-party dependencies (report to them directly)
- Self-hosted infrastructure issues

## Security Features

RepoLens implements defense-in-depth security:

### 1. Input Validation (`src/utils/validate.js`)

**Configuration Validation**:
- Schema validation with required fields enforcement
- Injection attack detection (shell, command substitution)
- Directory traversal prevention (`..`, absolute paths)
- Secret scanning in configuration files
- Circular reference protection (depth limit 20)

**Patterns Detected**:
- Shell injection: `;`, `|`, `&`, `` ` ``
- Command substitution: `$(`, `${`
- Path traversal: `..`, null bytes (`\0`)

### 2. Secrets Detection (`src/utils/secrets.js`)

**15+ Secret Patterns Detected**:
- OpenAI API keys: `sk-[a-zA-Z0-9]{20,}`
- GitHub tokens: `gh[ps]_[a-zA-Z0-9]{36,}`
- AWS keys: `AKIA[0-9A-Z]{16}`
- Notion tokens: `secret_[a-zA-Z0-9]{30,}`
- Generic API keys, JWT tokens, private keys

**Entropy-Based Detection**:
- High-entropy string detection (Shannon entropy > 4.5)
- Base64-encoded secret detection
- False positive filtering

**Automatic Sanitization**:
- All logger output (`log`, `info`, `warn`, `error`)
- Telemetry data (Sentry error messages, context)
- Exception stack traces

### 3. Rate Limiting (`src/utils/rate-limit.js`)

**API Protection**:
- **Notion API**: 3 requests/second (token bucket)
- **AI APIs**: 3 requests/second (conservative limit)
- **Retry Logic**: Exponential backoff with jitter
  - Notion: 3 retries (500ms → 1s → 2s)
  - AI: 2 retries (2s → 4s)
- **Retryable Errors**: 429, 500, 502, 503, 504, network errors

**Benefits**:
- Prevents accidental API abuse
- Respects provider rate limits
- Reduces costs from runaway processes

### 4. GitHub Actions Security

**Supply Chain Protection**:
- Actions pinned to commit SHAs (not tags)
- Minimal permissions (`contents: read` by default, `pull-requests: write` only for Architecture Diff comments, `contents: write` only for wiki or release publishes)
- Separate security job (fail early strategy)

**Security Checks (CI/CD)**:
1. **Dependency Audit**: Fails on critical/high vulnerabilities
2. **Secrets Scanning**: Detects hardcoded credentials
3. **Test Suite**: Vitest, including security fuzzing (`npm test`)

**GitHub App webhook** (`repolens app`): the body is verified with `X-Hub-Signature-256` before it is parsed. The manifest permissions are checks write, pull requests write, contents read, and metadata read. The private key and webhook secret are environment variables, not files in this repository. Installation tokens are stripped from git error text. CI does not set those variables. `REPOLENS_WEBHOOK_SECRET` is only that inbound check. It does not sign outbound notifications.

**Outbound webhooks** (`repolens publish`): `REPOLENS_WEBHOOK_URL` and `REPOLENS_WEBHOOK_URLS` must be `https` and must not contain a username or password. Redirects are not followed. The URL and `REPOLENS_OUTBOUND_WEBHOOK_SECRET` are never logged, and error text that contains them is redacted. When the secret is set, the raw body is signed with HMAC-SHA256 in `X-Repolens-Signature-256`. `.repolens.yml` rejects `webhooks.url` and `webhooks.secret`. Timeout and retry counts are capped (30s, 3 retries).

**Workflow Hardening**:
```yaml
# ✅ Good: Pinned to commit SHA
uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11  # v4.1.1

# ❌ Bad: Tag can be moved by attacker
uses: actions/checkout@v4
```

### 5. Dependency Management

**Current Status**: `npm audit` reports 0 vulnerabilities (runtime audit is `npm audit --omit=dev`, enforced by `scripts/audit-runtime.js`)

**Maintenance**:
- Monthly security audits (`npm audit`)
- Automated dependency updates (Dependabot)
- Minimal dependency philosophy (prefer Node.js built-ins)

## Threat Model

### Assets We Protect

1. **User Credentials**: Notion tokens, AI API keys, GitHub tokens
2. **Repository Data**: Source code metadata, architecture insights
3. **CI/CD Pipeline**: GitHub Actions workflows, secrets
4. **User Privacy**: Telemetry data, error reports

### Threats & Mitigations

| Threat | Impact | Mitigation | Status |
|--------|--------|-----------|--------|
| **Credential Leakage** | High | Secret detection + sanitization | ✅ Active |
| **Code Injection** | High | Input validation + shell command escaping | ✅ Active |
| **Path Traversal** | Medium | Path validation + safe path resolution | ✅ Active |
| **Supply Chain Attack** | High | Action pinning + dependency audits | ✅ Active |
| **API Abuse** | Medium | Rate limiting + retry logic | ✅ Active |
| **Dependency Vulnerabilities** | Medium | npm audit + CI checks | ✅ Active |
| **Circular DoS** | Low | Depth limits + try/catch guards | ✅ Active |
| **Polynomial ReDoS** | Low | Route parameters and route-group labels are linear scans, not lazy `.*?` regexes | ✅ Active |
| **Forged GitHub webhook** | High | `repolens app` rejects a body whose `X-Hub-Signature-256` does not match `REPOLENS_WEBHOOK_SECRET` | ✅ Active |
| **Outbound webhook leakage** | High | Publish webhooks redact the URL and `REPOLENS_OUTBOUND_WEBHOOK_SECRET`. The config file cannot store either | ✅ Active |
| **Type Confusion** | Low | Type checking + validation | ✅ Active |

### Attack Scenarios (Prevented)

#### Scenario 1: Malicious Configuration
**Attack**: User creates `.repolens.yml` with shell injection:
```yaml
scan:
  include:
    - "src/**/*.js; rm -rf /"
```
**Prevention**: `validateConfig()` detects `;` and rejects configuration

#### Scenario 2: Credential in Logs
**Attack**: Error message contains API key:
```javascript
throw new Error(`API failed: ${apiKey}`);
```
**Prevention**: Logger sanitizes output, replaces `sk-abc123xyz` → `sk-ab***yz`

#### Scenario 3: Path Traversal
**Attack**: Config specifies output path: `../../../etc/passwd`, or an Obsidian folder that walks out of the vault
**Prevention**: `documentation.output_dir` must stay inside the repository. `obsidian.folder` must stay inside `obsidian.vault` after `realpath`, including symlink escapes. The Obsidian publisher writes only inside that vault and does not open a network connection.

#### Scenario 4: Supply Chain Compromise
**Attack**: Attacker compromises `actions/checkout@v4` tag
**Prevention**: SHA pinning ensures specific, audited version

## Best Practices for Users

### Configuration Security

**✅ DO**:
- Store secrets in GitHub Secrets (not in `.repolens.yml`)
- Use environment variables for sensitive data
- Keep `.repolens.yml` in version control (no secrets!)
- Review generated documentation before publishing

**❌ DON'T**:
- Hardcode API keys in configuration files
- Commit `.env` files to repositories
- Use overly permissive scan patterns (`**`)
- Disable security validation

### GitHub Actions Setup

**Recommended Secrets** (Repository Settings → Secrets → Actions):
- `NOTION_TOKEN`: Your Notion integration token
- `NOTION_PARENT_PAGE_ID`: Target page for documentation
- `REPOLENS_AI_API_KEY`: OpenAI API key (optional)

**Security Checklist**:
- [ ] Secrets stored in GitHub Secrets (not workflow file)
- [ ] Workflow permissions set to minimum required
- [ ] Actions pinned to commit SHAs (not tags)
- [ ] Secrets scanning enabled
- [ ] Dependency audit enabled

### Local Development

**Environment Variables**:
```bash
# .env (DO NOT COMMIT!)
NOTION_TOKEN=secret_abc123xyz
REPOLENS_AI_API_KEY=sk-abc123xyz

# .gitignore (ENSURE THIS EXISTS!)
.env
.env.local
*.env
```

**Testing Security Features**:
```bash
# Run security tests
npm test -- tests/security-fuzzing.test.js

# Manual secret scan
git grep -E "(sk-[a-zA-Z0-9]{20,}|ghp_)" -- '*.js' '*.ts'

# Dependency audit
npm audit --audit-level=moderate
```

## Security Testing

RepoLens includes security-specific tests in `tests/security-fuzzing.test.js`:

### Test Coverage

1. **Secrets Detection** (6 tests):
   - OpenAI, GitHub, Notion token detection
   - Entropy-based heuristic detection
   - Sanitization effectiveness

2. **Config Validation** (7 tests):
   - Directory traversal prevention
   - Shell injection detection
   - Command substitution detection
   - Secret exposure in config

3. **Path Validation** (4 tests):
   - Directory traversal (`../../../etc`)
   - Absolute paths (`/etc/passwd`)
   - Null bytes (`\0`)

4. **Fuzzing** (6 tests):
   - Deeply nested objects (100 levels)
   - Long strings (1M characters)
   - Large arrays (10k elements)
   - Circular references
   - Unicode/emoji edge cases
   - Non-string types

5. **Injection Prevention** (16 tests):
   - SQL injection payloads
   - Command injection (`; rm -rf`)
   - Path traversal variants
   - YAML bomb attacks
   - NoSQL injection
   - LDAP injection
   - XML injection

6. **Boundary Conditions** (4 tests):
   - Empty configurations
   - Minimal valid configs
   - Unknown fields handling
   - Very large configs

### Running Security Tests

```bash
# Full security suite
npm test -- tests/security-fuzzing.test.js

# Specific category
npm test -- tests/security-fuzzing.test.js -t "Injection Attack"

# With verbose output
npm test -- tests/security-fuzzing.test.js --reporter=verbose
```

## Compliance & Standards

RepoLens follows industry best practices:

- **OWASP Top 10**: Addressed (injection, sensitive data, security misconfiguration)
- **CWE**: Common Weakness Enumeration patterns prevented
- **Supply Chain Levels for Software Artifacts (SLSA)**: Level 2 compliance goal

## Security Roadmap

### Planned Enhancements (Post-v1.0)

- [ ] **CSP for Generated Docs**: Content Security Policy headers
- [ ] **SAST Integration**: Static Application Security Testing (Snyk/CodeQL)
- [ ] **Dependency Signing**: Verify npm package signatures
- [ ] **Security Scorecard**: OpenSSF Scorecard integration
- [ ] **Trivy Scanning**: Container/filesystem vulnerability scanning
- [ ] **Bug Bounty Program**: Community security testing incentives

## Dependency audit waiver

The release workflow audits **production dependencies** (`npm audit --omit=dev`) and fails on high or critical findings. Dev-only advisories do not fail that job.

One runtime advisory has no patched release, so it is waived:

| Advisory | Package | Affected | Why it is waived |
|---|---|---|---|
| [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) (CVE-2026-93687) | `braces` | `<=3.0.3` | npm `braces` latest is 3.0.3, which the advisory includes. `fast-glob@3.3.3` (latest) depends on `micromatch@4.0.8`, which depends on `braces@^3.0.3`. No fixed release exists. |

The gate also ignores `micromatch` and `fast-glob` when their only high finding is this `braces` advisory. A second high or critical advisory on either package still fails the build. The machine-readable record is `scripts/audit-waivers.json`. Remove the waiver when `braces` publishes a version outside `<=3.0.3`, or when the runtime tree no longer reaches `braces`.

Exposure: `src/core/scan.js` passes `scan.include` / `scan.ignore` from the repository's own `.repolens.yml` to `fast-glob`. A deeply nested brace pattern in that config can crash the Node process. It does not grant code execution, and the pattern is chosen by the person who writes the config.

## Contact

- **Security Issues**: trades@rabitaitrades.com
- **General Questions**: [GitHub Issues](https://github.com/CHAPIBUNNY/repolens/issues)

## Acknowledgments

We appreciate responsible disclosure and will acknowledge security researchers:

- [Security Hall of Fame - Coming Soon]

---

**Last Updated**: November 2026  
**Security Team**: RepoLens Maintainers
