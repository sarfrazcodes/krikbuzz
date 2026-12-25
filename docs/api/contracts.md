# API and event contracts

Use HTTP JSON and native WebSocket frames. All identifiers are strings. The public match ID remains `demo` across game rotations. Supply `Authorization` with a Bearer token for future authenticated operations. Currently missing HTTP routes return `404`. Every HTTP response includes `X-Request-Id`.

| Method and path                       | Request and result                                                                | Status      |
| ------------------------------------- | --------------------------------------------------------------------------------- | ----------- |
| `GET /api/health`                     | `{"status":"ok"}` independent of dependencies                                     | Implemented |
| `GET /api/ready`                      | PostgreSQL `SELECT 1` and Redis `PING` return `200 ready` or `503 unavailable`    | Implemented |
| `GET /api/matches`                    | Database rows wrapped in `matches`, ordered by `id`                               | Implemented |
| `GET /api/matches/demo`               | Repeatable-read snapshot of current or most recently completed game               | Implemented |
| `GET /api/matches/demo/scorecard`     | Snapshot plus full `periods` in batting order                                     | Implemented |
| `GET /api/matches/demo/centre`        | Scorecard plus `teams`, `maxLegalBalls`, `deliveries` and up to 48 recent balls   | Implemented |
| `GET /api/matches/demo/games`         | Simulated games newest first with `firstSeq`, `createdAt`, `status` and `result`  | Implemented |
| `GET /api/matches/demo/balls?since=N` | `{"balls":[...]}` with every committed `seq > N` ascending                        | Implemented |
| `WS /ws?matchId=demo&since=N`         | Native WebSocket: ordered missed deliveries first, then live frames               | Implemented |
| `GET /api/history?before=N`           | Paginated completed simulation games newest first (`games`, `next`)               | Implemented |
| `GET /api/history/:gameId`            | Full immutable scorecard of a completed game                                      | Implemented |
| `GET /api/discovery/matches`          | Cached normalized real-world schedule (CricAPI proxy or honest unavailable state) | Implemented |
| `GET /api/discovery/matches/:id`      | Cached normalized real-world match details (`demo` rejected with `400`)           | Implemented |
| `POST /api/auth/signup`               | `email`, `password`, `name` -> `token`, `user` (fan by default)                   | Planned     |
| `POST /api/auth/login`                | `email`, `password` -> `token`, `user`                                            | Planned     |
| `POST /api/matches/demo/predictions`  | `innings`, `over`, `bucket` (`0-5`, `6-10` or `11+`)                              | Planned     |
| `GET /api/matches/demo/leaderboard`   | Ranked fans and points                                                            | Planned     |
| `POST /api/matches/demo/chat`         | `text`; abuse `422`, sixth message in ten seconds `429`                           | Planned     |
| `POST /api/matches/demo/ask`          | `question` -> `{"answer":"..."}`                                                  | Planned     |
| `POST /api/matches/demo/simulate`     | Admin only                                                                        | Planned     |

Example seeded `/api/matches` response:

```json
{
  "matches": [
    {
      "id": "demo",
      "home": { "id": "IND", "name": "India" },
      "away": { "id": "AUS", "name": "Australia" },
      "lastSeq": 0,
      "status": "SCHEDULED",
      "maxLegalBalls": 120,
      "intervalMs": 2500
    }
  ]
}
```

## Cursor semantics

- Omitting `since` (on both HTTP `/balls` and `WS /ws`) means `0`.
- Only unsigned decimal safe integers are accepted. Empty, signed, fractional, non-numeric, and repeated cursors return `400`.
- On `WS /ws`, `since > lastSeq` is rejected with HTTP `400`. On HTTP `/balls`, `since >= lastSeq` returns `{"balls":[]}`.
- `GET /api/history` uses `before` (exclusive `firstSeq`, max `2147483647`) and returns up to `10` completed games per page plus `next`.

See [OpenAPI](openapi.yaml) for full HTTP schemas, [websocket-events.md](websocket-events.md) for the live streaming wire format, and [sample.json](../evaluation/sample.json) for captured real outputs.
