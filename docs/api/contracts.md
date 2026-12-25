# API and event contracts

Use HTTP JSON and native WebSocket frames. All identifiers are strings. The public match ID remains demo across game rotations. Supply Authorization with a Bearer token for future authenticated operations. Currently missing HTTP routes return 404, and /ws upgrade attempts receive 501. A request ID is returned in X-Request-Id.

| Method and path                       | Request and result                                                             | Status      |
| ------------------------------------- | ------------------------------------------------------------------------------ | ----------- |
| GET /api/health                       | `{"status":"ok"}` independent of dependencies                                  | Implemented |
| GET /api/ready                        | PostgreSQL SELECT 1 and Redis PING return 200 ready or 503 unavailable         | Implemented |
| GET /api/matches                      | Database rows wrapped in matches, ordered by id                                | Implemented |
| POST /api/auth/signup                 | email, password, name → token, user (fan by default)                           | Planned     |
| POST /api/auth/login                  | email, password → token, user                                                  | Planned     |
| GET /api/matches/demo/balls?since=100 | `{"balls":[...]}` with every seq > 100 ascending                               | Planned     |
| WS /ws?matchId=demo&since=100         | Missed deliveries first, then live frames                                      | Reserved    |
| POST /api/matches/demo/predictions    | innings, over, bucket (0-5, 6-10 or 11+)                                       | Planned     |
| GET /api/matches/demo/leaderboard     | Ranked fans and points                                                         | Planned     |
| POST /api/matches/demo/chat           | text, abusive content rejected with 422, sixth message in ten seconds with 429 | Planned     |
| POST /api/matches/demo/ask            | question → `{"answer":"..."}`                                                  | Planned     |
| POST /api/matches/demo/simulate       | Admin only                                                                     | Planned     |

Example seeded response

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

## Shared events

The executable [schemas](../../packages/shared/src/index.ts) describe future frames. All include type and matchId. Game events also carry gameId. Innings and upcoming over numbers are one-based. Display 16.2 means two legal balls into over 17. An illegal delivery increments seq and leaves legalBalls unchanged.

| type              | Payload beyond identifiers                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ball              | gameId, innings, positive integer seq, delivery (LEGAL, WIDE, NO_BALL), batterId, bowlerId, batRuns, extras, isWicket and cumulative score with runs, wickets, legalBalls |
| commentary        | seq referencing the original ball, text                                                                                                                                   |
| chat              | id, name, text                                                                                                                                                            |
| leaderboard       | gameId, rows of userId, name, points                                                                                                                                      |
| prediction_result | gameId, innings, over, bucket, points (0, 3 or 10), private                                                                                                               |
| innings_end       | gameId, innings, score                                                                                                                                                    |
| match_end         | gameId, result                                                                                                                                                            |
| match_start       | gameId                                                                                                                                                                    |
| summary           | gameId, innings, exactly three highlights                                                                                                                                 |

Example wire shape for a first delivery

```json
{
  "type": "ball",
  "matchId": "demo",
  "gameId": "g1",
  "innings": 1,
  "seq": 1,
  "delivery": "LEGAL",
  "batterId": "IND1",
  "bowlerId": "AUS9",
  "batRuns": 4,
  "extras": 0,
  "isWicket": false,
  "score": { "runs": 4, "wickets": 0, "legalBalls": 1 }
}
```

Zod validates each frame independently. PostgreSQL enforces continuity on insert. Future hubs and clients must enforce ordered delivery across frames. Only ball frames advance the replay cursor.
