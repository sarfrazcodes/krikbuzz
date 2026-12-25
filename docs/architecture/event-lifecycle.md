# Delivery and outbox event lifecycle

```mermaid
sequenceDiagram
  participant S as Scheduler
  participant PG as PostgreSQL
  participant E as Cricket Engine
  participant P as Outbox Publisher
  participant R as Redis Pub/Sub
  participant H as WebSocket Hub
  participant C as Browser / WS Client

  S->>PG: BEGIN & lock Match FOR UPDATE
  S->>PG: Check clock_timestamp() >= nextDeliveryAt
  alt Deadline in future
    PG-->>S: Return remaining delay
  else Eligible
    PG-->>S: lastSeq + active Game checkpoint
    S->>E: applyDelivery(state, input)
    E-->>S: Next state & event
    S->>PG: Upsert Innings, insert Ball (seq = lastSeq + 1)
    Note over PG: Trigger advances Match.lastSeq atomically
    S->>PG: Update Game checkpoint & insert OutboxEvent rows
    S->>PG: Set nextDeliveryAt from clock_timestamp()
    S->>PG: COMMIT
  end

  loop Every 80ms (5ms when full batch of 64)
    P->>PG: pg_try_advisory_xact_lock(28461, 1)
    P->>PG: Read unpublished OutboxEvent batch (limit 64)
    P->>R: PUBLISH batch (1s timeout)
    alt Publish succeeded
      P->>PG: SET publishedAt = now(), attempts + 1
    else Timeout or failure
      P->>PG: Increment attempts (retry in 500ms)
    end
  end

  R-->>H: Subscriber wakeup (latest seq)
  H->>PG: Reconcile Match.lastSeq (coalesced)
  H->>PG: Read OutboxEvent pages (WS_PAGE=48, coalesced)
  H-->>C: Send ordered frames with replay flag
```

## Atomicity and crash semantics

- **Uncommitted events never escape**: `Ball`, `Game.state`, `Innings`, `Match.lastSeq`, and `OutboxEvent` rows (`match_start`, `ball`, `innings_end`, `match_end`) commit in one `ReadCommitted` transaction. Any error rolls back all of them together.
- **No network or LLM calls inside the score transaction**: Outbox publication runs asynchronously in [backend/src/realtime/outbox.ts](../../backend/src/realtime/outbox.ts) with an independent advisory lock (`pg_try_advisory_xact_lock(28461, 1)`), never holding the simulation row lock.
- **Crash after publish, before mark**: If Redis receives a batch but the process dies or times out before `publishedAt` is saved, the next publisher pass re-sends that batch (at-least-once publication). Because the hub reads committed unique outbox keys and the client ignores `seq <= card.lastSeq`, delivery state application is idempotent (effectively-once).
- **Backlog safety**: `scheduler.ts` samples `outboxBacklog` every 100 commits, `outbox.ts` logs pending counts on publish failures, and `hub.ts` sets `replay: true` on any frame older than `1500 ms` or behind the high-water mark so old backlogs never fire celebration effects.

See [websocket-recovery.md](websocket-recovery.md) and [ADR 008–010](adr/README.md).
