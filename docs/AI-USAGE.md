# AI usage log

## Development

ChatGPT assisted with source development, architecture design, debugging, requirement comparison, interface iteration, test construction, documentation and packaging across the project. The simulator, account logic, API, UI, and tests are distributable code; runtime decisions are not delegated wholesale to a model. The administrator should review, understand and accurately disclose this assistance during submission.

## Runtime

| Task | Model use | Validation |
|---|---|---|
| Delivery commentary | Workers AI generates a constrained factual sentence per recorded delivery in asynchronous batches | Strict grammar, indexed lines, event placeholders and role validation; application substitutes recorded facts; each missing or invalid line falls back |
| Ask the Match | Exact local matching first. Optional bounded AI intent classification for unsupported ordinary phrasing | Closed supported categories, no generated statistics, explicit uncertainty and refusal |
| Innings summary | AI ranks three actual candidate events | Unique in-range indices; factual deterministic fallback |
| Fan chat | Primary model assesses message safety | Only ALLOW/BLOCK accepted; abusive text rejected, uncertain decisions fail closed |
| Win probability | Existing simulated statistical model on the client | Labelled a simulated estimate, never a real sporting or financial guarantee |

The earlier hosted trial used the configured Workers AI model and verified moderation, grounded selections and classification responses. The consolidated package's model-dependent tests substitute a controlled local mock to test error handling, valid and invalid responses, and persistence without consuming network quota. Model-specific quality and actual production capacity must be observed after deploying. No private provider credential is included.

Provider choices and optional fallback keys are administrator-owned configuration. Chat text is sent only to the primary moderation service by default; optional secondary moderation requires explicit administrator opt-in and disclosure. Persisted application budget estimates limit external calls; they do not confirm provider billing status or guarantee AI coverage. The deterministic score engine never waits for a model.

Recent commentary is prioritized before historical backfill. Only independently validated lines receive the AI label; partial acceptance does not invent missing coverage. Repeated invalid batches lead to smaller batches and a retry delay. Daily summary attempts default to 30 to protect model capacity. The administrator diagnostics record sanitized outcome categories (not prompts, keys or response content). Local recovery tests exercise these paths with controlled model outputs; hosted inference must still be verified.
