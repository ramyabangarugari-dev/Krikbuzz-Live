# Krikbuzz Live Architecture

## Primary path

```mermaid
flowchart TD
  F["Fans · mobile PWA"] -->|HTTPS / WSS| A["Branded live Worker"]
  A -->|Service binding| W["Application Worker"]
  W -->|Read| S["Static assets"]
  W -->|API / WebSocket| C["Coordinator · Durable Object"]
  C --> DB[("Durable SQLite")]
  C -->|Non-blocking batches| AI["Workers AI"]
  AI -->|Validated sentences| DB
  C -->|Encrypted Web Push| N["Device push services"]
```

One authoritative coordinator drives all three rooms. A sequence group holds one simulated delivery per room at the same UTC millisecond slot. The server schedules delivery groups every 2,900 ms. It commits before publishing, fans out by room and never waits for AI before sending scores. With the continuous-mode variable enabled, an alarm also runs without viewers. In quota-saving mode idle alarms stop, but the deterministic wall-clock timeline advances when an authorized read or viewer returns. Catch-up is bounded into 16-group transactions. No automatic rolling-history deletion occurs in this release. An upgrade cannot reconstruct history deleted by older deployments.

## Delivery and reconnect

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant D as SQLite
  participant F as Fan
  C->>D: Commit sequence n
  C-->>F: Ball n
  F--xC: Connection lost
  C->>D: Commit n+1, n+2
  F->>C: WebSocket since=n
  C->>D: Read ordered records
  C-->>F: Ball n+1, n+2, ready
  C-->>F: Ball n+3
```

The server rejects invalid cursors and emits an explicit reset only if older missing history or a restored future cursor cannot be matched. Normal reconnects receive all stored missed deliveries and then a ready marker before new events. Long WebSocket replay is sent in bounded chunks with a persisted socket replay barrier so new live balls cannot overtake history. The HTTP API also offers explicit bounded pages; with no limit it streams complete retained history after a supplied cursor. The browser compares its cached anchor against server history to detect restored or mismatched records. The UI keeps the current game in its live store, with past games accessible through records and replay.

## Data model

| Table | Key and purpose |
|---|---|
| ticks | seq primary key, time, JSON group containing the three immutable ball records |
| spans | (room, game), start/end sequence for direct game history reads |
| finals | (room, game), completed match result |
| fans, handles, emails | Unique account ID, credential hash, unique aliases and normalized email; email optional for username signup |
| roles | Account ID, server role; unassigned means fan |
| sessions | SHA-256 token digest, account ID and expiry |
| guesses | (room, game, innings, over, uid), bucket and settled points |
| honours, polls | Achievements, fan activity and one free vote per game |
| publicchat, attempts | Room message history, moderation and sliding rate limit |
| ai_batches, ai_lines, ai_progress | Packed AI commentary batches, legacy lines and enrichment checkpoint |
| summaries, pending_summary | Validated highlight records and retryable innings work |
| ai_usage, ai_provider_usage | Daily purpose and provider budget reservations |
| auth_limits | Short-lived hashed source and identifier login throttles |
| push_subscriptions, push_outbox | Authorized subscriptions and retryable alert work |
| schema_meta | Non-destructive migration markers and enrichment retry time |

Keys and unique constraints are server enforced. Legal deliveries alone advance overs. Wide and no-ball extras update runs immediately, without increasing legal-ball count. A completed over settles affected fan-game entries inside the same transaction.

## AI path

LLM output is treated as untrusted. For commentary, the model sees immutable delivery facts and generates constrained short sentences using bowler, batter and event placeholders. A strict grammar and role check rejects unsupported content; the server substitutes names, runs and results from recorded events. Every record has immediate factual commentary; validated AI lines are stored separately to keep immutable delivery replay identical. Queued batches continue from a checkpoint. For questions, exact matching and recorded-data aggregation run first. A bounded LLM classification may select only a supported question type; it cannot produce a statistic. Explicit player/scope questions and speculative or unsupported questions remain grounded or are refused. For highlights, the model ranks three distinct valid indices. Chat moderation accepts only ALLOW or BLOCK, rejects local abuse with 422, and fails closed if the provider is unavailable.

Workers AI is primary. An explicitly configured primary OpenAI-compatible service can support local operation. An optional secondary HTTPS provider handles public event enrichment and questions. Chat is sent only to the selected primary provider unless the administrator explicitly opts into and discloses secondary moderation. Per-purpose call caps and persisted conservative provider-budget estimates restrict inference load. External requests are disabled unless both token and call budgets are positive. These estimates are not billing guarantees.

## Optional Redis fan-out

```mermaid
flowchart TD
  O["Authoritative Worker"] --> P["Publisher · 3 upstream sockets"]
  P --> R[("Redis pub/sub")]
  R --> G1["Gateway 1"]
  R --> G2["Gateway 2"]
  O -.->|History recovery| G1
  O -.->|History recovery| G2
  G1 --> F["Connected fans"]
  G2 --> F
```

The relay never writes a second cricket state. Each gateway receives its own subscription and fans out to local sockets. A cursor gap triggers ordered HTTP replay from the authoritative origin, then resumes the live stream. Redis loss disconnects gateway clients, which can reconnect and replay. Gateway loss does not stop simulation or the surviving gateway. The main public address uses the native Durable Object path. The relay is independently runnable and can be installed on an existing Linux machine without moving the origin. See `relay/compose.yaml`. An actual independent cloud relay host is an operational deployment choice, not bundled infrastructure.

## Failure and recovery

| Scenario | Behavior |
|---|---|
| WebSocket disconnect | Resume by last committed sequence, deduplicate and recover before live |
| Coordinator restart | SQLite checkpoint and clock reconstruct every retained missed delivery |
| Origin unavailable | Browser shows saved/offline score and backs off; Redis gateways cannot invent new data |
| AI timeout or quota | Scores and local answers remain available, AI work retries; chat fails closed |
| Invalid model output | Discard and retain factual commentary/highlights or refuse unsupported answer |
| Notification provider failure | Retry outbox, discard expired subscriptions on 404/410 |
| Worker release regression | Redeploy last known version without deleting Durable Object; rollbacks must be schema compatible |
| Storage incident | Use protected Cloudflare database export/PITR and verify offline delivery export; avoid two independent state writers |

A second endpoint may be a gateway forwarding the same origin. A fully independent origin requires a validated backup restore and a deliberate cutover. No automatic split-brain failover is asserted.

## Capacity and zero-cost operation

The default plan fits a demonstration and is not designed for unlimited public traffic. A 2.9-second timer represents approximately 29,793 groups per day when continuously running, each containing three delivery records. Storage grows with retained history. SQLite writes, read volume, alarms, concurrency, model usage and notifications each consume service capacity. Idle timeline mode can reduce background alarm activity, but catching up still materializes missed events. Free Cloudflare resources have finite quotas and may reject requests when exhausted. The default app-side AI budgets are estimated 8,000 total Cloudflare neurons/day and 5,000 for commentary, with up to 4,000 commentary attempts/day with default batches of 3 groups. Actual model availability, token consumption, provider billing and all-day per-ball coverage must be checked on the account. Always remain on the Free plan if avoiding charges. AI commentary coverage at all-day traffic depends on model capacity and configured call budgets. The immediate factual line and recorded score are independent of AI coverage.

At 100,000 fans, the single coordinator's WebSocket fan-out and concentrated request rate are the first bottlenecks. Partition by match/coordinator, use regional gateway replicas, minimize repeated REST polling, perform bounded replay and share event fan-out via Redis or regional pub/sub. Support archival exports and a retention policy with sufficient storage before high-volume rollout. Measure real multi-region latency and provider quotas before claiming that capacity.

## References

- [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [SQLite storage and PITR](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- [Durable Object database export](https://developers.cloudflare.com/api/durable-objects/namespaces/methods/export/)
- [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291) and [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292) for Web Push.

### Commentary recovery

Recent unprocessed delivery groups are prioritized over historical backfill. Each numbered model line is independently validated; rejected or missing lines retain deterministic commentary and are never labeled AI. Partial batch acceptance does not imply all deliveries within the batch were enriched. Repeated wholly invalid responses temporarily reduce batch size to one group. Historical scans are bounded, and summary inference is limited to 30 attempts per UTC day and one job per minute. Administrator status reports accepted records and actual inference outcome counts; the historical pending count tracks contiguous processing lag rather than the number of missing AI sentences. Storage changes are additive.
