# Demonstration and walkthrough

1. Open the branded URL in a private browser tab. Show the three fictional T20 rooms and mobile scoreboard. Explain the 2.9-second server clock and legal balls.
2. Inspect Scorecard, Commentary, Overs and shot map. The current score remains visible when entering feature pages.
3. Create a fan profile with the visible username/password rules. Register an email if desired. Explain the Bearer session contract and server-enforced admin role.
4. Demonstrate the points-only fan game, an upcoming over and the leaderboard after completion. Explain one entry per fan per over and server locking.
5. Demonstrate fan chat after sign-in. A friendly message is allowed by moderation, while abuse returns HTTP 422. The sixth attempt in ten seconds is rate limited.
6. Ask “current batter”, “current wicket done by”, “top scorer” and “sixes in the last over”. Then ask about tomorrow's result to show the grounded refusal.
7. Disconnect a viewer, observe missed deliveries continuing, and reconnect. Explain since=lastSeq and immutable history. Run the public 50-client verifier on your own deployment.
8. Show replay and completed match records, then describe the three-highlight selection. Explain actual AI capacity and fallback honestly.
9. Open the architecture diagram and describe why the central Coordinator is the authoritative writer and SQLite is persistent. Explain how Redis replicas consume the same stream.
10. Show the administrator guide, successful local test report and private backup procedure.

## Evaluator questions

**How does reconnect catch up?** The client sends its last recorded sequence. The server queries strictly greater sequences in order. Sockets replay in bounded chunks before the ready marker, including long histories; HTTP also supports explicit bounded paging. Duplicate sequences are ignored and unexpected gaps restart recovery.

**How do you stop AI inventing statistics?** The model is never trusted to supply scores or player calculations. It may select a supported intent or highlight index, or generate a constrained factual commentary sentence using event placeholders. The server validates the output and renders only stored facts. Invalid output produces a deterministic fallback or a refusal.

**What breaks first at 100,000 fans?** A single coordinator's concentrated WebSocket fan-out, request processing and provider quotas become limiting. Separate match coordinators, regional gateways, bounded replay, caching and quota-aware asynchronous model processing are needed before claiming that scale. The 50-client test demonstrates the stated small-load target only.
