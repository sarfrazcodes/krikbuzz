# API and event contracts

Use HTTP JSON and native WebSocket frames. All identifiers are strings. The public match ID remains demo across game rotations. Supply Authorization with a Bearer token for future authenticated operations. Currently missing HTTP routes return 404, and /ws upgrade attempts receive 501. A request ID is returned in X-Request-Id.

| Method and path                       | Request and result                                                             | Status      |
| ------------------------------------- | ------------------------------------------------------------------------------ | ----------- |
| GET /api/health                       | `{"status":"ok"}` independent of dependencies                                  | Implemented |
| GET /api/ready                        | PostgreSQL SELECT 1 and Redis PING return 200 ready or 503 unavailable         | Implemented |
| GET /api/matches                      | Database rows wrapped in matches, ordered by id                                | Implemented |
| POST /api/auth/signup                 | email, password, name → token, user (fan by default)                           | Planned     |
| POST /api/auth/login                  | email, password → token, user                                                  | Planned     |
| GET /api/matches/demo/balls?since=100 | `{"balls":[...]}` with every seq > 100 ascending                               | Implemented |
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

## Committed HTTP reads

See [OpenAPI](openapi.yaml) for response fields and [the captured response pair](../evaluation/sample.json) for a real example. Replace demo with another public match ID as needed. Missing channels return 404. The web preview never submits deliveries.

| GET path                          | Implemented behavior                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| /api/matches/demo                 | Latest game summary, game status, result and lastSeq in one repeatable-read snapshot                         |
| /api/matches/demo/scorecard       | Same fields plus periods containing batting, bowling, totals, extras, falls, partnerships and over summaries |
| /api/matches/demo/games           | Simulated games newest first with firstSeq, creation time, status and result                                 |
| /api/matches/demo/balls?since=100 | Every committed ball with seq greater than 100 through the initial read cursor, in ascending order           |

Omitting since means zero. Only unsigned decimal digits up to the maximum safe JS integer are accepted. Empty, signed, fractional, non-numeric and repeated cursors return 400. A valid cursor at or beyond lastSeq yields an empty balls array. Repeating a request on a live channel may include more deliveries. The fixed prefix is immutable. No implicit page size truncates the result.

Before the first tick, gameId, innings, score and result are null and periods is empty. The directory status describes the public stream. Snapshot status describes the latest game once one exists. At innings change the final delivery score still describes the completed innings. The checkpoint already contains the new chase at zero. At game end the completed result remains until the first delivery of the next game. Clients should request subsequent events from the lastSeq of the snapshot they actually rendered. Batting and bowling positions use zero-based array indices.

## Shared events

The executable [schemas](../../packages/shared/src/index.ts) describe frames. Phase 2 stages match_start, ball, innings_end and match_end in the outbox. No frame is broadcast yet. Recorded balls also carry partnerId, legalBallsBefore, completed physical runs, dismissal and extraDetails. All include type and matchId. Game events also carry gameId. Innings and upcoming over numbers are one-based. Display 16.2 means two legal balls into over 17. An illegal delivery increments seq and leaves legalBalls unchanged.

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

Minimal shared ball shape for a first delivery. REST replay returns the additional recorded fields described above.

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
