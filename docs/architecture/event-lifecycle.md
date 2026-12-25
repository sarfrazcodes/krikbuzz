# Delivery lifecycle

```mermaid
sequenceDiagram
  participant S as Scheduler
  participant D as PostgreSQL
  participant E as Cricket engine
  participant P as Future publisher
  S->>D: BEGIN and lock public Match FOR UPDATE
  S->>D: Read database clock and nextDeliveryAt
  alt Deadline is in the future
    D-->>S: Return remaining delay and release lock
  else Eligible
    D-->>S: Cursor and active checkpoint or new squads
    S->>E: Resolve one input
    E-->>S: State and delivery event
    S->>D: Upsert innings and insert Ball at lastSeq plus one
    Note over D: Trigger advances the channel cursor
    S->>D: Checkpoint game and insert outbox rows
    S->>D: Set next deadline from database clock
    S->>D: COMMIT
    D-->>S: Success
    opt Phase 3 only
      P->>D: Read committed pending records
      P-->>P: Broadcast and deduplicate
    end
  end
```

[Scheduler](../../apps/api/src/scheduler.ts) awaits one [tick](../../apps/api/src/tick.ts) and then sleeps. Regular, innings and game delays each specify the entire next wait. Default is 2500 ms. An early contender sleeps the remaining database time. The transaction reads the wall clock after obtaining the lock, then schedules from the final update. A slow tick adds latency but cannot create overlapping work within a worker. Downtime generates no backlog of missed ticks.

Under READ COMMITTED a waiting writer observes its predecessor's updated match row. The deadline fences sequential attempts in the same interval. PostgreSQL releases the lock at transaction end. No persistent leader or Redis lease is needed. Under sustained contention extra transactions still consume connections.

A failed attempt rolls back the ball, trigger, period, game, outbox and deadline together. Retry after one second from database state, even on an ambiguous commit. SIGTERM or SIGINT interrupts sleep, drains an active tick and disconnects dependencies, with a ten-second forced-exit limit. One delivery may create match_start, ball, innings_end and match_end records in that order. A publisher does not run in Phase 2.

Pino logs per-worker commit, failure, recovery and early-deadline counts, cursor, game, legal count, transaction duration and deadline drift. Pending rows are sampled after the first and every hundred further commits. Early checks include both startup and worker competition. Counters reset with the process. The authoritative committed delivery count is Match.lastSeq.
