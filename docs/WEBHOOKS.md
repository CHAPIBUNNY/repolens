# Custom webhooks

Opt-in JSON POST notifications for `repolens publish`. Nothing is sent until `REPOLENS_WEBHOOK_URL` or `REPOLENS_WEBHOOK_URLS` is set, and nothing is sent when `webhooks.enabled` is `false`. Existing configs keep working. `configVersion` stays 1.

The URL and the HMAC secret are environment variables. They are not fields in `.repolens.yml`. RepoLens never logs them. Error text that contains a URL or the secret is redacted before it is written.

`REPOLENS_WEBHOOK_SECRET` is a different variable. `repolens app` uses it to verify GitHub's `X-Hub-Signature-256`. Outbound notifications use `REPOLENS_OUTBOUND_WEBHOOK_SECRET`.

## Environment

| Variable | Required | Description |
|----------|----------|-------------|
| `REPOLENS_WEBHOOK_URL` | No | One `https` URL. No username or password in the URL. |
| `REPOLENS_WEBHOOK_URLS` | No | Extra URLs, comma-separated. Combined with `REPOLENS_WEBHOOK_URL`. Duplicates are sent once. |
| `REPOLENS_OUTBOUND_WEBHOOK_SECRET` | No | HMAC secret. When set, each request includes `X-Repolens-Signature-256`. |

`http` URLs and URLs with embedded credentials are skipped. The skipped value is not printed. Redirects are not followed.

## Config

```yaml
webhooks:
  enabled: true                 # false sends nothing. Default: on when a URL is set
  notifyOn: significant         # always, significant, or never
  significantThreshold: 10      # publish event: coverage change percent
  timeoutMs: 10000              # integer, 1000 to 30000. Default 10000
  retries: 2                    # integer, 0 to 3. Default 2. Extra attempts after the first
  branches:
    - main
  events:                       # omitted means all three
    - publish
    - drift
    - cycles
```

`publish` uses the same coverage threshold as Discord and Slack. `drift` sends architecture drift since the baseline (warning or critical when `notifyOn` is `significant`). `cycles` sends when the cycle count rose above that baseline. `never` sends nothing.

Every URL shares that policy. A failure on one URL does not stop the others.

## Limits

- Timeout: 10 seconds unless `webhooks.timeoutMs` sets another value from 1000 to 30000. Each attempt has its own timeout.
- Retries: 2 unless `webhooks.retries` sets 0, 1, 2, or 3. The first attempt is not a retry, so `retries: 2` is three attempts.
- Retry only on a network error, a timeout, or HTTP 408, 429, 500, 502, 503, or 504. Other 4xx responses are not retried.
- Backoff between attempts is 250ms, then 500ms, then 1000ms, capped at 2000ms.
- `repolens doctor` reports how many URLs are set and whether they are signed. It does not print the URL or the secret.

## Payload schema `repolens.webhook.v1`

`schemaVersion` is `1`. Receivers should switch on `schemaVersion` and `event`. New fields may be added. Removing a field or changing a type is a new schema version.

Verify `X-Repolens-Signature-256` against the raw request body. Do not parse the JSON and serialize it again before checking the signature.

Headers:

| Header | Value |
|--------|-------|
| `Content-Type` | `application/json` |
| `User-Agent` | `repolens-webhook` |
| `X-Repolens-Schema-Version` | `1` |
| `X-Repolens-Event` | `publish`, `drift`, or `cycles` |
| `X-Repolens-Signature-256` | `sha256=<hex>` when `REPOLENS_OUTBOUND_WEBHOOK_SECRET` is set. HMAC-SHA256 of the raw body, UTF-8, lowercase hex. |

### `publish`

```json
{
  "schema": "repolens.webhook.v1",
  "schemaVersion": 1,
  "event": "publish",
  "sentAt": "2026-12-14T00:00:00.000Z",
  "project": "my-project",
  "branch": "main",
  "commit": { "sha": "abc1234ffff", "subject": "refresh docs" },
  "publish": {
    "filesScanned": 12,
    "modulesDetected": 3,
    "coverage": 80.1,
    "changePercent": 2.3,
    "notionUrl": null
  }
}
```

`commit.subject` is the first line of the commit message, at most 200 characters. `coverage` and `changePercent` are numbers with one decimal, or `null`.

### `drift`

```json
{
  "schema": "repolens.webhook.v1",
  "schemaVersion": 1,
  "event": "drift",
  "sentAt": "2026-12-14T00:00:00.000Z",
  "project": "my-project",
  "branch": "main",
  "commit": { "sha": "abc1234ffff", "subject": null },
  "drift": {
    "summary": "1 drift(s) detected",
    "items": [
      { "severity": "warning", "category": "modules", "type": "removed", "items": ["src/old"] }
    ]
  }
}
```

Cycle-count changes are the `cycles` event, not items in `drift`.

### `cycles`

```json
{
  "schema": "repolens.webhook.v1",
  "schemaVersion": 1,
  "event": "cycles",
  "sentAt": "2026-12-14T00:00:00.000Z",
  "project": "my-project",
  "branch": "main",
  "commit": { "sha": null, "subject": null },
  "cycles": {
    "baseline": 1,
    "current": 2,
    "paths": [["src/a.js", "src/b.js", "src/a.js"]]
  }
}
```

Lists are capped (20 drift items, 20 cycle paths, 5 detail strings per drift item).

## Check the signature

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(rawBody, header, secret) {
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`);
  const actual = Buffer.from(header || "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
```

Use the raw body bytes your HTTP server received.
