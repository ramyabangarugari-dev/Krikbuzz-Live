# Verification report

## Scope

This source consolidates the reviewed cloud application and the submission requirements. The local test runner uses a disposable Workers runtime (Miniflare), SQLite Durable Objects and controlled AI responses. No production account data was used. The existing public application was inspected earlier, but this consolidated source has not been deployed by the packaging process.

## Acceptance evidence

| Check | Result |
|---|---|
| JavaScript syntax and account rules | Passed |
| 39 full and 99 short natural-language match questions | Passed |
| Legal and illegal deliveries, over transitions, score and completed records | Passed |
| 720 groups in all three rooms, retained history beyond 1440, ordered paging | Passed |
| 24-hour catch-up: 31,263 sequence groups, retained without deletion | Passed |
| Email and Bearer API, validation, server roles, promotion and revocation; session expiry, device-specific logout and persistent login throttling | Passed |
| Free over selections, duplicates, stale rejection, scoring and room isolation | Passed |
| Chat rate limit, moderation, HTTP 422 and outage handling | Passed with controlled model responses |
| Per-event AI sentence validation, packed persistence, three highlights, factual fallback, provider fallback and budget reservations | Passed with controlled model responses |
| Durable restart and push capability | Passed |
| Web Push independent decryption and VAPID signature | Passed locally, no notification sent |
| 50 simultaneous direct WebSocket clients, 150 identical deliveries | Passed; maximum sampled delay 301 ms on latest local rerun |
| Ordered reconnect and replay before subsequent live event | Passed; complete 4,200-record HTTP history and two concurrent WebSocket replays beyond 4,096 rows |
| Two gateways, 50 clients, gateway failure and recovery | Passed using in-memory transport; Redis service test included in CI |
| Mobile browser at 360 px and desktop, signup, login, logout, persistent score, draft, grounded Ask, keyboard shot analysis, service-worker cache/offline reload and online reconnect | Passed; no uncaught browser errors in tested flow |
| Standalone local runner without Cloudflare sign-in or remote AI binding | Passed health, shell and SQLite account persistence after full server restart |
| Cloudflare backend and branded alias bundles | Both dry-runs passed; no deployment performed |
| Root dependency audit (full and production-only) | 0 known vulnerabilities reported in the latest registry audit |
| Root and relay dependency locks | Included; local dependencies used for test execution |

The recorded output is in [application.txt](test-results/application.txt) [relay.txt](test-results/relay.txt), [browser.txt](test-results/browser.txt), [worker-bundle.txt](test-results/worker-bundle.txt) [alias-bundle.txt](test-results/alias-bundle.txt), and [local-runner.txt](test-results/local-runner.txt). The earlier I19 public test observed 300 matching deliveries across 50 clients, with maximum apparent delay 614 ms (device clock dependent). It is historical evidence, not a live benchmark of this release.

## Dependency security update

The Windows installation audit reported four high-severity dependency findings in the old direct Miniflare 4 tree (Miniflare, sharp, undici and ws). The direct dependency was upgraded to Miniflare 5.20261217.1, matching Wrangler 4.177.0. The resolved versions are sharp 0.35.5, undici 8.13.1 and ws 8.23.1. The local runner and disposable tests use the Miniflare 5 configuration API. Both full and production-only npm audits on the updated lock reported zero known vulnerabilities; see [dependency-audit.txt](test-results/dependency-audit.txt). This is a point-in-time dependency scan, not a complete application security guarantee. CI and cloud update mode now block high/critical dependency audit failures.

The updated local runner uses a new private persistence directory, `.wrangler/local-data-v5`. A previous local test database is neither deleted nor automatically migrated. The dependency update preserved the hosted Worker source and object identity; the subsequent commentary recovery changes update the code/configuration but retain that identity.

## Operator acceptance after deployment

- Confirm the account and its Free plan, update only with owner permission, and repeat the read-only public 50-client check, incognito viewing and physical-phone test.
- Verify account-specific AI model availability, real moderation, commentary coverage and provider usage. The existing Groq service is optional, and external calls require positive administrator-selected budgets. No Oracle service is available.
- Run the included Redis CI job or use an actual Redis server for the optional gateway. Neither an actual Redis process nor independent cloud relay was tested in this run.
- Provision VAPID secrets, grant browser permission and verify a background phone notification.
- Obtain a full private provider database export and rehearse recovery before relying on it. The repository remains private until its owner approves publication.

Free-tier capacity and continuous inference are finite; neither 100,000 concurrent fans nor unconditional sub-second Internet latency is claimed. The Windows launcher was created but has not been exercised on physical Windows in this environment. The ZIP intentionally excludes populated environment files, account credentials, databases and private keys. The requirement matrix and architecture explain every external dependency and limitation.

## Commentary recovery update

The administrator reported 5,595 retained delivery groups awaiting AI processing, 17 reserved commentary attempts and zero accepted commentary groups on the previous hosted build. The earliest retained delivery records remained valid. This release prioritizes recent groups, accepts independently validated numbered lines, bounds historical backfill, reduces batch size after repeated failures, and reports sanitized outcome counters. It reduces the daily summary limit to 30. The full local suite passed, including new simulated partial output, recent-first processing and exact retained history. The earlier consolidated hosted build passed 50 public clients with maximum apparent latency 941 ms; this recovery update has not been deployed or verified against the real provider. Actual model acceptance and Free-plan quota capacity remain operator acceptance checks.
