# Administrator guide

## 1. Install, run and deploy

Start in the extracted Krikbuzz-Live folder. Double-click `Start-Krikbuzz.cmd` on Windows, or run `npm run setup`. The menu verifies before starting locally, or can verify without starting. Cloud update mode requires affirmative administrator confirmation of the existing authorized Free account and update target. No Oracle, paid plan or additional account is required to run locally. Use Node 24 and `npm ci`. Run `npm test`; this uses disposable local databases and mocked AI for provider-dependent tests. For a local server run `npm run dev`. This separate local configuration has no remote Cloudflare AI binding. Without a configured authorized model, the score and deterministic Ask work, but AI enrichment uses factual fallback and chat writes are disabled until moderation is available. The runner prints its local address. Press Ctrl+C to stop only that local server.

For the existing deployment, first confirm Cloudflare account/plan and permission. The existing deployment has not been updated by packaging. Run `npx wrangler whoami` and confirm the intended account. Run `npm run deploy -- dry`, verify the backend Worker name and SQLite binding, and then `npm run deploy`. Do not delete the existing `krikbuzz-live-9e07c040c5` Worker or its `viewer` Durable Object. The application uses additive tables and preserves records still present in that object. If the forwarding Worker `live` exists, no alias update is needed. The public address is https://live.krikbuzzsports.workers.dev/.

For a completely new Cloudflare account, edit the Worker name and service name in the two Wrangler configurations and ensure the public account subdomain is available. Do not expect the previous public URL or database to transfer automatically.

## 2. Administrator account

Sign up with your own username or email. All newly registered accounts are fans, even if a request claims an admin role.

Generate a strong private bootstrap secret locally. Do not send its value in chat or a repository.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx wrangler secret put ADMIN_BOOTSTRAP
```

Set `ADMIN_BOOTSTRAP` to the generated value using Wrangler's private prompt. In your current terminal set the matching temporary environment value without committing it. The promotion script reads this environment variable.

```powershell
$env:KRIKBUZZ_ADMIN_BOOTSTRAP = Read-Host "Enter the private bootstrap secret"
npm run admin:promote -- https://live.krikbuzzsports.workers.dev YOUR_USERNAME
Remove-Item Env:KRIKBUZZ_ADMIN_BOOTSTRAP
```

Sign in again after promotion. The profile now exposes the Admin panel. The simulate action advances already-due simulation groups; it does not invent an early clock event. For API clients, use the administrator Bearer session. Keep bootstrap access restricted. Remove or rotate the bootstrap secret after use if no further promotions are needed. Existing legacy admin authentication remains accepted only if the deployment already has both private legacy hashes.

## 3. AI and free usage

Workers AI is configured as the primary hosted model. The score engine and deterministic facts run without AI, and model-generated, validated commentary sentences use persisted batch checkpoints. Per-purpose limits are set by variables `AI_MAX_CALLS_PER_DAY` (commentary), `AI_ASK_CALLS_PER_DAY`, `AI_SUMMARY_CALLS_PER_DAY` and `AI_MODERATION_CALLS_PER_DAY`. A separate `CHAT_MAX_ATTEMPTS_PER_DAY` caps moderation attempts. Default estimated per-day Cloudflare model reservations: `CF_AI_NEURON_BUDGET=8000` total and `CF_COMMENTARY_NEURON_BUDGET=5000` commentary. These are conservative app estimates, not a provider-side guarantee; model availability and shared account usage still require verification.

Use the Workers Free plan to avoid paid overages. Monitor the real daily neuron and Durable Object usage instead of assuming every workload is free. If the primary model fails or reaches a provider limit, the score remains current and every delivery has a factual commentary line. AI-dependent enhancements retry when capacity returns. Chat is temporarily read-only until moderation succeeds. Do not display an AI label for deterministic fallback output.

Optional private environment variables are listed in the example file. `AI_PRIMARY_*` is an operator-selected OpenAI-compatible primary service, useful for a local runner or standby. `AI_FALLBACK_*` is a second HTTPS model service used for public delivery facts and question classification. The existing Groq configuration may be used if already authorized, available on an appropriate free allowance and approved by the administrator. Both `AI_EXTERNAL_TOKEN_BUDGET` and `AI_EXTERNAL_CALL_BUDGET` must be set to positive conservative limits; otherwise external calls are disabled. The setup menu can configure these through Wrangler prompts without printing the key. Do not send chat to the secondary unless explicitly approved and disclosed (`AI_MODERATION_FALLBACK=true`). Configure only providers you are authorized to use. Set secrets through Wrangler, not plaintext source. For a local loopback model only, explicitly enable `ALLOW_LOCAL_AI=true` in private local configuration.

## 4. Device push

Generate a VAPID key pair locally.

```powershell
npm run push:keys
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_CONTACT
```

Use the generated public/private pair and a valid administrator contact such as a mailto address. Keep the private key confidential. The browser must support Web Push on HTTPS and grant notification permission. Open Settings or Match alerts, follow a game, and enable device push. Test a wicket while the app is in the background on your own phone. Delivery is encrypted to the subscription and authenticated with VAPID. When push is not configured, in-app wicket alerts remain available.

## 5. Verify the live release

```powershell
npm run verify:live -- https://live.krikbuzzsports.workers.dev 50
```

Then check an incognito tab and a phone: signup, login, sign out, all three room scores, short questions, an allowed and a blocked chat message, free fan-game entry before start, leaderboard after over, replay, offline saved score, and device push if configured. AI provider usage and the phone's permission remain account/device-dependent. The hosted URL was verified during the earlier I20T audit; this consolidated source is a local-tested release until it is explicitly deployed and these checks run.

## 6. Redis replicas

The active deployment uses Cloudflare's native WebSocket coordinator. To run the optional independent Redis relay on a Linux machine with Docker Compose, enter the `relay` directory and configure `MATCH_ORIGIN` with your public origin:

```powershell
$env:MATCH_ORIGIN = "https://live.krikbuzzsports.workers.dev"
$env:PUBLIC_ORIGIN = "http://localhost:3000"
docker compose up -d --build
```

Open http://localhost:3000. Gateway 1 and Gateway 2 share Redis and one publisher's upstream event stream. HTTP stays forwarded to the authoritative Worker. No database state is written in the relay. Redis is internal to Compose. The bundled Caddy configuration binds only to loopback; if operating a public gateway, configure an authorized hostname, TLS, public origin, and firewall before exposing it.

For an actual Redis test with a running local Redis instance (or the included CI Redis service):

```powershell
npm ci --prefix relay --ignore-scripts
$env:REDIS_URL = "redis://127.0.0.1:6379"
npm run test:relay
Remove-Item Env:REDIS_URL
```

The existing public link and local standalone runner are independent of relay availability. Oracle is unavailable; the package neither provisions an independent cloud Redis host nor asks the operator to sign up for one. A redundant origin requires deliberate state restoration and promotion. Never permit two independent score writers for one public match.

## 7. Backups and recovery

Export delivery history and verify a copied checksum offline.

```powershell
npm run export -- https://live.krikbuzzsports.workers.dev 0
npm run verify:export -- "backups/deliveries-REPLACE_WITH_FOLDER"
```

The export uses a common sequence watermark and checks all three rooms. It may begin at an older deployment's retained-history boundary. The checksum detects accidental alteration given a trusted checksum. It does not cover fan accounts, sessions or chat.

For the complete SQLite state, use the Cloudflare SQLite export API. With a narrowly scoped administrator-owned token that permits editing the specific owning Worker, find the account and Durable Object namespace IDs in Cloudflare, then set the token privately as `CLOUDFLARE_API_TOKEN`:

```powershell
npm run backup:cloud -- ACCOUNT_ID NAMESPACE_ID
```

An optional third argument is a current bookmark, available from the authenticated administrator status API. This command saves a private ZIP and checksum under `backups/`; it rejects an incomplete export. Copy the archive to a second private location. The archive includes account credential hashes and sessions and must never enter the submission repository or a shared ZIP. Verify it privately before relying on it. This provider API is beta and requires a real account test.

Cloudflare SQLite point-in-time recovery uses storage bookmarks for a supported time window. Consult the official storage API documentation linked in ARCHITECTURE.md. Restore is destructive to newer state. First export the current database, stop writers, choose a verified bookmark, rehearse against a separate namespace where supported, obtain operator approval, then perform the recovery. Revalidate sequences, login and room isolation before returning traffic. Version rollback and database restore are different actions. The package intentionally does not auto-restore production data.

## 8. Troubleshooting

- **503 catchingUp** — retry after a short interval. Long idle periods are materialized in bounded transactions.
- **Stale page** — close other app tabs and reload or clear the old site's cached app shell. Existing server data remains.
- **AI unavailable** — inspect provider quota and administrator AI usage. Chat fails closed; deterministic scores remain.
- **Push key empty** — configure VAPID keys and contact, then test on an HTTPS-capable device with permission.
- **WebSocket reconnect** — compare the cached cursor with the server. If an older deployment deleted records or a database was rewound, reset is explicit; do not combine unrelated histories.
- **Capacity exceeded** — keep the free plan and manage workload. Disable continuous idle alarms with KEEP_LIVE=false if appropriate, limit optional AI usage, archive privately, and monitor real service quotas.

## 9. Submission checklist

- Keep the existing GitHub repository private while reviewing the ZIP for keys and private data. The supplied brief asks for a public repository: the owner should approve publication before submission.
- Confirm the intended Cloudflare account and Free plan before updating the existing Worker. Do not upgrade billing.
- Verify actual model calls, full per-ball AI coverage over a representative period, and usage on approved accounts; free quotas may limit coverage.
- Complete physical-phone checks (including actual background notifications), and actual Redis verification using the supplied CI or an already available Redis server. No new paid host is required for local tests.
- Preserve a verified private database backup before a production update.

## 10. Security

The local runtime is pinned to Miniflare 5.20261217.1. The latest full and production-only dependency audits passed with zero findings. Run `npm audit` after installation. Avoid blanket forced major upgrades; test a targeted upgrade separately. Cloud update mode checks for high/critical audit findings before cloud actions. The v5 local runner uses `.wrangler/local-data-v5`; preserve any older local test database privately rather than overwriting or deleting it.

Do not submit private variables, tokens, backups, browser sessions or downloaded node_modules. The distributed example files contain blank values only. User emails are identifiers; email verification and password recovery are outside this demo. Avoid personal contact details in public names and chat. For a wider public rollout, add abuse monitoring, account recovery, verified email if required, privacy review and provider capacity.

### Commentary recovery verification

Check the existing administrator status after deploying while a live room is progressing. Compare `aiLatest` (newest accepted sequence), `aiRecordsEnriched` (individual accepted AI lines), `aiEnriched` (groups with all three lines), and `aiOutcomes` (provider/purpose/outcome counters). `aiPending` is contiguous historical backlog, not an exact count of ungenerated lines. A partially accepted batch preserves fallback text for missing lines. The outcome counters count actual calls; budget-denied and unconfigured calls do not enter them. Look for accepted commentary and advancing `aiLatest`, not just increased usage. Repeated invalid output, empty results and provider failures require provider/model review. Budget reservations are estimates, not actual account billing. Existing users, history and keys are preserved by updating the same Worker; do not delete or recreate the Durable Object.
