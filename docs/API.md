# HTTP and WebSocket API

Use HTTPS for a public deployment. All API responses are JSON. Browser requests use an HttpOnly Secure SameSite cookie. API clients use `Authorization: Bearer <token>` from signup or login. No account is required to read matches, score history, the leaderboard or Ask the Match. Use `Content-Type: application/json` for POSTs. Match IDs are `demo`, `cape` and `oval`. Overs are 1-based. Sequence numbers are increasing integers across games within each room.

| Method and route | Request | Response |
|---|---|---|
| GET /api/health | — | `{status:"ok"}` |
| POST /api/auth/signup | `{email,password,name}` or add `handle` | `{token,user}` |
| POST /api/auth/login | `{email,password}` or `{handle,password}` | `{token,user}` |
| GET /api/auth/me | Session | Current profile or null |
| POST /api/auth/logout | Session, optional endpoint | Revokes session and removes that device's push subscription |
| GET /api/matches | — | `{matches:[...]}` |
| GET /api/matches/:id/balls?since=0 | Optional limit (1–1024) | `{balls:[...],head,first,more,reset,commentary}` |
| WS /ws?matchId=demo&since=0 | Last seen sequence | Ball events, ready marker and room messages |
| POST /api/matches/:id/predictions | `{innings,over,bucket}`; optional game | `{saved:true}` |
| GET /api/matches/:id/leaderboard | period optional | `{leaderboard:[...]}` |
| GET /api/matches/:id/chat | after optional | `{messages:[...]}` |
| POST /api/matches/:id/chat | `{text}` | `{message}` |
| POST /api/matches/:id/ask | `{question}` | `{answer:"..."}` |
| POST /api/matches/:id/simulate | Admin session, `{}` | Advances due clock groups, returns ball and count |
| GET /api/matches/:id/history | game optional | Saved matches or complete game deliveries |
| GET /api/matches/:id/summary?game=1&innings=1 | Game and innings | `{summary:{headline,highlights,ranked}}` |
| GET /api/matches/:id/arena | — | Current/next over and account's free points activity |
| GET/POST /api/matches/:id/vote | POST `{game,team}` | Match fan opinion |
| GET/POST /api/matches/:id/push | POST subscription, game, preferences | VAPID public key or subscription result |
| GET /api/admin/status | Admin session | Sequence, AI coverage, usage, push status, available storage bookmark |
| POST /api/admin/promote | Operator key, `{identifier}` | Assign admin role and revoke old sessions |

The POST prediction endpoint accepts the required `0-5`, `6-10` and `11+` buckets. It validates the server's upcoming over even when the optional game ID is omitted. There are no stakes or prizes. One entry per account/room/game/innings/over. 10 points for a correct bucket, 3 for an adjacent bucket, otherwise zero. Unplayed or incomplete overs are voided.

A ball event includes `type:"ball"`, `seq`, `matchId`, `game`, `innings`, `over`, `number`, `legalBall`, `legal`, `runs`, `wickets`, `overs`, `runRate`, `batter`, `bowler`, `added`, `batRuns`, `result`, `at` and `commentary`. Async `commentary` messages contain the delivery sequence and validated rendered line.

When an explicit `since` is supplied without a limit, HTTP returns all retained deliveries strictly after that cursor at the captured head (large responses stream JSON). Request `limit=1..1024` for bounded pages; when `more` is true, use the last returned sequence. The WebSocket sends retained missed balls in bounded chunks, followed by the ready marker before subsequent live events. A `reset` marker identifies a cursor that cannot match the retained database, such as pre-upgrade deleted history or a future cursor following a restore.

Status codes include 400 invalid form or cursor, 401 missing/expired session, 403 denied role/origin, 404 unknown path, 409 duplicate or stale submission, 413 oversized body, 422 blocked chat, 429 rate/quota and 503 temporary catch-up or moderation outage. A 503 with `catchingUp:true` is retryable.

Authentication test example with a disposable local account:

```powershell
$base = "http://127.0.0.1:8787"
$account = Invoke-RestMethod -Method Post -Uri "$base/api/auth/signup" -ContentType "application/json" -Body (@{email="example@example.test";password="Krikbuzz!987";name="Local Fan"} | ConvertTo-Json)
Invoke-RestMethod -Uri "$base/api/auth/me" -Headers @{Authorization="Bearer $($account.token)"}
```

Email is a login identifier, not proof that the owner controls the address. This demo does not offer email verification or password recovery. The password rules are enforced server-side. Legacy username accounts remain compatible with their existing browser sign-in.
