# PostgreSQL ownership

```mermaid
erDiagram
  Team ||--o{ Player : fields
  Team ||--o{ Match : participates
  Match ||--o{ Game : hosts
  Game ||--o{ Innings : contains
  Team ||--o{ Innings : bats
  Innings ||--o{ Ball : records
  Player ||--o{ Ball : participates
  Ball ||--o| Commentary : enriches
  Innings ||--o| InningsSummary : summarizes
  Match ||--o{ OutboxEvent : queues
  Innings ||--o{ Prediction : receives
  User ||--o{ Prediction : enters
  User ||--o{ ChatMessage : authors
  Match ||--o{ ChatMessage : groups
  User ||--o{ PushSubscription : owns
```

[Prisma schema](../../packages/database/prisma/schema.prisma) and [foundation SQL](../../packages/database/prisma/migrations/0001_foundation/migration.sql) define relationships and custom guards. Each Match has two team references. A Ball has batter, partner, bowler and optional dismissed-player references. Composite game and innings foreign keys prevent mixing channels. Historical references restrict deletion. User-owned push subscriptions cascade.

| Record       | Key and read path                                                                                                                                                                                                                                                                |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Match        | Public id, transactional lastSeq, nextDeliveryAt and regular cadence                                                                                                                                                                                                             |
| Game         | Unique id, partial unique LIVE game per channel, unique matchId and firstSeq for newest-first reads. State contains the initial squads, seed, version, counter, both score sheets and result                                                                                     |
| Innings      | matchId, gameId and number. Summary counters, team, status and target                                                                                                                                                                                                            |
| Ball         | Primary key matchId and seq for range replay. Secondary index by channel, game, innings and seq. Typed columns, raw input and validated cumulative event                                                                                                                         |
| OutboxEvent  | Unique matchId and eventKey such as 93:ball. Pending scan on publishedAt and id. Its identity can have gaps and does not define the cricket cursor                                                                                                                               |
| Other models | User email and subscription endpoints unique. Predictions key fan and innings over together. SQL guards settled points. Commentary and summary keys enforce one per delivery and period respectively. Chat has match/time and author/time indexes. These features remain dormant |

[Migration 0002](../../packages/database/prisma/migrations/0002_simulation/migration.sql) adds five nullable columns and one unique index. The audited Phase 1 stream was empty. Legacy populated games would require an explicit backfill before use. New simulator writes always populate input, event, firstSeq and state. Restrict direct writes and deletion in a deployment. Append-only history is an application convention.

One row lock spans every change in the [delivery transaction](event-lifecycle.md). Every attempt reloads committed state. The checkpoint must satisfy firstSeq + deliveries − 1 = lastSeq. A finished game stays readable until the next committed game. A repeatable-read snapshot pairs cursor with state. The independent replay endpoint bounds a range of immutable rows by the initial committed cursor. Stored input replay verifies the JSON projection. The trade-off is rewriting one bounded game document per ball alongside normalized summary fields.
