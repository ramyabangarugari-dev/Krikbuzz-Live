# Krikbuzz Live • Batch G
This source package is a separate release candidate. Keep your working C5 project and recovery folders. No cloud service has been provisioned.

## Windows
Open PowerShell in this folder with Node 24. Run `npm ci --ignore-scripts` then `node verify.mjs`. The verifier uses a temporary copy and mocked providers. It expects 58 app tests, 184 AI and routing tests, 24 benchmark cases and 18 language cases, plus extended, HTTP and three-room checks.

For the existing C5 laptop only, stop the older C5 process before running `node local/start.mjs`. The launcher expects the original Windows model and CPU download folders. It reuses C5-data and port 39761. In a second terminal use `node local/check.mjs` for backup, restore and 50-client verification. Keep backups private. Ctrl+C stops the local launcher. The original model classification limitations remain. The two batting-leader phrases use the local server path.

## GitHub
Use a new private repository for the extracted source. Include .github, .gitignore and .dockerignore. Exclude credentials, data, binaries and node_modules. Review staged files before pushing. The workflow verifies the app, validates Compose profiles and builds the image. It does not deploy.

## Hosting candidate
Requires a Linux Docker Compose v2 server with persistent storage, DNS, HTTPS access and sufficient compute. No free host is assumed. For a private staging trial with the optional self-hosted model, install dependencies and run `node configure.js YOUR_DOMAIN YOUR_CONTACT_EMAIL local` once with real values. Keep .env private. Run `docker compose config --quiet` and `docker compose up -d --build`. The optional Ollama service shares the origin network namespace to reach loopback. The origin may start before weights finish downloading. Wait for model-init success. This model differs from the C5 Windows bridge. Verify compatibility and performance before public use. Run `docker compose exec origin node test/provider.js` and inspect provider health. A failure blocks AI signoff.

Alternatively configure an authorized HTTPS endpoint using provider mode instead of local. Complete AI_URL, AI_MODEL and AI_KEY in the server environment. Optional AI2 through AI4 receive commentary only and require unique credentials, ENABLE=1 and URL, KEY and MODEL per prefix. There is no automatic cloud-to-laptop fallback. Never expose raw model or Redis ports.

Caddy terminates HTTPS. Redis relays events. The demo WebSocket can use two edge processes. SQLite uses one origin and named volumes for scores and backups. Copy backups off-host and rehearse recovery before release. Never remove volumes to restart.
Run `npm run verify-live -- https://YOUR_DOMAIN` only on your own authorized deployment. Check the public phone experience, replay, actual provider coverage, quotas, permissions, notifications and restart persistence separately. Keep staging private until reviewed. Use individual accounts and keep secrets out of chat and Git.
