# Krikbuzz Live

A mobile-first simulated T20 match centre with a live scoreboard, ball-by-ball commentary, scorecards, fan chat, free points-based over predictions, live standings and grounded cricket question answering. All fixtures and events are fictional. There are no cash stakes, purchases, financial rewards or prizes.

**Existing deployment address (requires administrator update for this source):** https://live.krikbuzzsports.workers.dev/

## Quick start (Windows, macOS or Linux)

Use Node.js 24 or later. Extract the ZIP. On Windows, double-click **Start-Krikbuzz.cmd** and choose 1 to verify and run locally, 2 to verify only, or 3 only when the authorized administrator has confirmed the existing Cloudflare Free plan. The same menu runs using `npm run setup` on other operating systems. No cloud account, plan, purchase or repository is created. The standalone local runner uses the patched Miniflare 5 dependency and a separate local SQLite directory; any old Miniflare 4 test database is left intact. The deployment option blocks high/critical dependency audit failures before cloud changes.

Manual alternative: open the extracted `Krikbuzz-Live` folder in VS Code.

```powershell
npm ci
npm test
npm run dev
```

Open the URL printed by the local runner (normally http://127.0.0.1:8787). Press Ctrl+C in that terminal to stop the local process. The hosted app continues independently. The local configuration does not bind remote Cloudflare AI, so it does not require a Cloudflare login. AI-backed functions require an available configured model (an already authorized local or external provider in private `.dev.vars` is optional). The scoreboard, stored facts and local commentary continue during an AI outage. Chat writes fail closed if moderation is unavailable.

The code and SQLite schema are self-contained. No older project folders, installation scripts, database files, third-party access tokens or private keys are required. `npm ci` downloads the locked dependencies.

### Local test account

While the local application is running, use another terminal.

```powershell
npm run seed:local
```

Sign in as `demo_fan` or `fan@example.test` with password `Krikbuzz!2026`. The seed script refuses non-loopback hosts. Hosted accounts must be created separately. There is no default production administrator or public shared login.

### Deploy to the existing public address

Cloudflare plan/account availability must be confirmed by the administrator before deployment. No Oracle or new hosting account is required for the local demonstration. An existing authorized Groq configuration can be used as an optional external AI fallback, with explicitly configured application budgets. Never share a key in chat or source.

The backend configuration targets the existing `krikbuzz-live-9e07c040c5` Worker and its `viewer` Durable Object. The `live` Worker forwards requests via a service binding. Both belong in the same Cloudflare account. Updating this backend keeps the existing Durable Object namespace. Do not delete the Worker, object or migrations, and do not create a replacement account when updating.

```powershell
npx wrangler whoami
npm run deploy -- dry
npm run deploy
```

If the `live` forwarding Worker is already installed, it automatically reaches the updated backend. Only for a new or missing forwarding Worker, run `npm run deploy -- alias-dry` then `npm run deploy -- alias`. The branded Workers account subdomain must be `krikbuzzsports`. Verify that the account and backend name are correct before deployment. These commands deploy only when explicitly run. They do not create a subscription. Only run them after confirming the account remains on the Free plan; deployment is not a guarantee of free capacity.

After the deployment, run:

```powershell
npm run verify:live -- https://live.krikbuzzsports.workers.dev 50
```

This read-only public check samples all three rooms, then 50 direct WebSocket clients and ordered reconnection. It closes its sockets afterwards. Keep the account on the free plan and monitor its quotas.

### Configure the administrator and phone notifications

See [Administrator guide](docs/ADMINISTRATOR.md) and the blank [.env.example](.env.example). For local development, create a private `.dev.vars` file from that example. For production use Wrangler secrets. Never bundle the populated file, database exports or API tokens. Workers AI is configured in `wrangler.jsonc` with an operator-selected model. VAPID keys and administrator bootstrap credentials are provisioned by the administrator.

## Features

| Area | Implementation |
|---|---|
| Accounts | Username and email signup/sign-in, password rules, opaque Bearer sessions, secure browser cookie, fan/admin server roles |
| Live | Three simulated fixtures, legal-ball scoring, persistent sequence history, 2.9-second clock, ordered WebSocket replay |
| Fan game | Free points only, server-side over locks, one selection per fan per over, leaderboard, room isolation |
| Chat | Per-room broadcasts, five attempts per ten seconds, AI moderation, HTTP 422 for abuse |
| Ask the Match | Grounded deterministic calculations, validated AI intent fallback, refusals for unsupported questions |
| Commentary | Every delivery has a factual line immediately. Asynchronous AI-generated factual sentences are validated individually, stored in batches and delivered without blocking scores; recent deliveries take priority over backfill |
| Innings highlights | Three recorded events, AI ranking with validated indices and deterministic fallback |
| Interface | Mobile stadium scoreboard, simple and detailed modes, three-over shot map, scorecard, overs, records, replay, language and voice controls, persistent mini-score, drafts |
| PWA | Cached shell, offline last score, in-app alerts and device push when configured |
| Scaling | Durable Object realtime origin and optional two-gateway Redis fan-out package |
| Recovery | Persistent SQLite, ordered delivery export and checksum verification, full Cloudflare SQLite backup command |

Features that depend on an external provider, device permission or provisioning have their implementation in the package. Actual inference and notification delivery depend on that configuration and availability. AI calls are budgeted and have truthful fallback behavior. See the [verification report](docs/VERIFICATION.md) for the precise tests and their scope.

## Documentation

- [Architecture](ARCHITECTURE.md) — topology, data model, reconnect, AI safety, free-tier and scaling trade-offs.
- [API](docs/API.md) — required endpoint contract.
- [Administrator guide](docs/ADMINISTRATOR.md) — local, cloud, secrets, device push, monitoring and backups.
- [Requirements traceability](docs/REQUIREMENTS.md) — mandatory and bonus features.
- [Verification](docs/VERIFICATION.md) — tests, evidence, and remaining deployment checks.
- [AI usage log](docs/AI-USAGE.md) — development assistance, runtime model use and guardrails.
- [Walkthrough](docs/WALKTHROUGH.md) — presentation guide for the evaluator.

## Test commands

```powershell
npm test
npm ci --prefix relay --ignore-scripts
npm run test:relay
npm run deploy -- dry
```

For browser automation, install Playwright as a development-only tool with `npm install --no-save playwright`, then `npx playwright install chromium` and `npm run test:browser`. The two-gateway test uses an in-memory transport by default. With a running Redis instance, set `REDIS_URL` and rerun the same suite for actual Redis pub/sub. The included CI workflow provisions Redis for that check. Neither suite sends messages to a public deployment.

## Project layout

- `public/` — approved responsive interface, original project assets, service worker.
- `worker.mjs` — API router, Durable Object, realtime hub and persisted history.
- `engine.js`, `clock.mjs`, `core.mjs` — simulated cricket rules and timing.
- `community.mjs`, `fans.mjs` — accounts, moderation, free fan-game points and standings.
- `natural.mjs`, `ai.js`, `cloud-ai.mjs` — grounded question handling, AI commentary and highlights.
- `web-push.mjs` — authorized device subscriptions, encrypted notification delivery.
- `relay/` — publisher, Redis and two WebSocket replicas.
- `scripts/`, `tests/`, `docs/` — operations, tests and documentation.
