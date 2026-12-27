# Requirements traceability

The project brief is the supplied Krikbuzz Live requirements document. The mandatory areas carry 100 evaluation points, with bonuses evaluated separately. The implementation is traced below without claiming a grader's score.

| Area | Implementation | Evidence / operational boundary |
|---|---|---|
| M1 Auth and roles | Email/password API, username option, hashed passwords, opaque Bearer token, secure cookie, operator-only promotion | Contract suite, mobile browser signup and sign-in |
| M2 Live feed | 2.9s simulation, legal-ball scoring, persistent sequence and completed games | Edge cases, 720 groups and retained history beyond 1,440, 24-hour intact catch-up |
| M3 Realtime | Match-room WebSocket, ordered replay, explicit reset, complete retained replay over HTTP/WS, optional HTTP paging | 50 simultaneous direct clients locally, 4,200-delivery exact replay over HTTP and two concurrent WS clients; repeat on this deployment |
| M4 Predictions | Free points-only entries, required body accepted, uniqueness, lock, score, live standings and room isolation | Contract/flow suites |
| M5 Fan chat | Realtime room chat, five attempts in ten seconds, local and primary AI moderation, HTTP 422 | Mocked provider plus previous hosted AI integration; quota-aware fail-closed |
| M6(a) Commentary | Immediate factual commentary, durable asynchronous model-generated factual sentences, validated per-ball results stored in batches | Mocked valid/invalid AI, semantic grammar, provider fallback and quota tests; actual inference and all-day per-ball coverage remain account-dependent |
| M6(b) Ask | Grounded calculations, 138 phrasing checks, model intent fallback, refusal, evidence sequence | Questions/short/contract suites and browser |
| M7 Quality | Responsive interface, labels and status messages, modal auth, persistent mini-score, error/empty states, cached shell | 360px and desktop browser, keyboard shot analysis, focus retention and offline reload/reconnect; physical phone and wider accessibility review remain |
| G1 Redis | Publisher, two independent gateway processes using Redis pub/sub, HTTP replay | Local 50 clients with in-memory transport, actual Redis test provided in CI; optional live relay host not provisioned |
| G2 AI innings summaries | Three real highlights, validated AI ranking at innings end, durable retry | Mocked valid and invalid model ranking |
| Bonus mobile UI | Shot map, play-by-play, multi-room scoreboard, records, replay, probability visualization, voice, theme, offline PWA | Preserved interface, smoke test |
| Bonus notifications | RFC-compatible encryption, VAPID, private subscriptions, outbox and retry | Cryptographic round trip and signature test; actual device permissions and VAPID credentials required |
| Engineering | Locked dependencies, test runner, CI, architecture, API, setup, environment example, AI usage log | All package files, local tests and dry-run |

The brief also asks for a public repository and a working live link on submission. This package is intentionally delivered as standalone files; repository publication remains outside the ZIP itself. The existing repository is private; publish only with the owner’s approval after reviewing its contents. The branded link already worked in the prior public audit. Deploy this source and repeat the live check to associate that URL with this version.
