# WebSocket lifecycle and ordered recovery

Implementation: [backend/src/realtime/hub.ts](../../backend/src/realtime/hub.ts), [backend/src/realtime/outbox.ts](../../backend/src/realtime/outbox.ts), [frontend/src/lib/stream.ts](../../frontend/src/lib/stream.ts).

## Design goal

Every committed delivery on the `demo` channel must arrive at each connected client in strict ascending `seq` order with no gaps, even when deliveries commit during initial snapshot loading, WebSocket upgrade, historical replay, Redis outages or backend restarts.

The system provides **at-least-once event publication** and **effectively-once application** of `ball` events at client state level. It does not claim exactly-once network delivery.

## Connection lifecycle

```mermaid
stateDiagram-v2
  [*] --> Upgrading: GET /ws?matchId=demo&since=N
  Upgrading --> Rejected400: Invalid params or N > lastSeq
  Upgrading --> Rejected503: Capacity reached or DB unavailable
  Upgrading --> Joined: Peer registered with cursor=N, boundary=lastSeq
  Joined --> Replaying: cursor < high (page size WS_PAGE)
  Replaying --> LiveTip: cursor == high
  LiveTip --> Replaying: Redis wakeup or 400ms reconcile raises high
  Replaying --> Closed1013: bufferedAmount + bytes > WS_BUFFER_BYTES
  Replaying --> Closed1011: Discontinuous or failed outbox read
  LiveTip --> Closed1001: Graceful server shutdown
  LiveTip --> Terminated: Missed ping/pong heartbeat
  Joined --> Closed1008: Unexpected client message
```

## Race-safe replay-to-live handoff

Instead of holding per-client arrays of live JSON payloads (which grow unbounded during slow replays), the hub stores a single **moving integer watermark** (`high`) representing the highest committed `Match.lastSeq` observed from PostgreSQL, plus each peer's own `cursor` (last sent `ball.seq`) and `boundary` (the `lastSeq` recorded at upgrade time):

1. On upgrade, the hub validates `matchId=demo` and `since`, reads `boundary = Match.lastSeq` from PostgreSQL, and rejects `since > boundary` with HTTP 400.
2. The peer is added to `peers` **before** `notify(boundary)` runs, so any subsequent wakeup or reconciliation advances `high` for that peer.
3. Redis Pub/Sub wakeups (`hub.notify(seq)`) never push raw frames directly onto client sockets. Whenever `seq > high`, the hub calls `reconcile()` to read authoritative `Match.lastSeq` from PostgreSQL, coalescing concurrent wakeups via a `recheck` flag so a higher `seq` arriving mid-query triggers one immediate follow-up read.
4. `drain(peer)` loops while `peer.cursor < high`, fetching committed `OutboxEvent` rows in bounded batches of `WS_PAGE` (default `48`) using composite `eventKey` lookups (`${s}:match_start`, `${s}:ball`, `${s}:innings_end`, `${s}:match_end`) ordered by `id ASC`.
5. Identical in-flight `(after, to)` page reads are coalesced across concurrent peers via the `pages` map so a reconnect burst does not amplify database queries per client.
6. Before sending each frame, the hub checks `ws.bufferedAmount + Buffer.byteLength(frame) > WS_BUFFER_BYTES`. Saturated consumers close immediately with `1013` before overflowing memory and resume from their last applied cursor.
7. Each `ball` frame must satisfy `seq === peer.cursor + 1`; otherwise the hub aborts with `1011` (`Refresh snapshot`).
8. If a frame satisfies `seq <= peer.boundary || seq < high || Date.now() - createdAt > 1500`, it carries `replay: true` so delayed backlogs and catch-up frames never trigger celebration animations.
9. A `400 ms` `reconcile()` timer and an immediate `reconcile()` hook on Redis subscriber `ready` detect missed Pub/Sub wakeups even when no subsequent ball arrives to reveal a gap.

```mermaid
sequenceDiagram
  participant C as Client
  participant H as WebSocket Hub
  participant PG as PostgreSQL
  participant R as Redis Pub/Sub
  C->>H: Connect /ws?matchId=demo&since=100
  H->>PG: Read Match.lastSeq (110)
  PG-->>H: boundary = 110
  H-->>C: 101 Switching Protocols (register peer cursor=100)
  par Replay committed window
    H->>PG: OutboxEvent keys 101..108
    PG-->>H: Ordered frames 101..108
    H-->>C: Send 101..108 (replay: true)
  and Concurrent live commit
    R-->>H: Wakeup seq 111
    H->>PG: Reconcile Match.lastSeq (111)
    PG-->>H: high = 111
  end
  H->>PG: OutboxEvent keys 109..111
  PG-->>H: Ordered frames 109..111
  H-->>C: Send 109..110 (replay: true), 111 (replay: false)
```

## Frontend recovery state machine

The React client ([frontend/src/lib/stream.ts](../../frontend/src/lib/stream.ts)) loads an authoritative MVCC snapshot from `GET /api/matches/demo/centre`, reads `lastSeq`, and opens `/ws?matchId=demo&since=<lastSeq>`.

- **States**: `Connecting`, `Live`, `Reconnecting`, `Recovering`, `Offline`.
- **Idempotency**: `advance(card, frame)` ignores any frame with `seq <= card.lastSeq` (returning the previous object reference so no re-render or animation fires) and throws on any gap (`seq !== card.lastSeq + 1`), unexpected game change without a finished result, player mismatch, or score mismatch — triggering a snapshot refresh.
- **Game rollover**: When `f.gameId !== card.gameId` after `card.result` is present, `advance()` initializes a fresh `GameState` from `card.teams` and `card.maxLegalBalls` without resetting `lastSeq`.
- **Backoff & wake triggers**: Reconnection uses exponential backoff with jitter (`Math.random() * min(10000, 400 * 2^min(attempt, 5)) + 150`). Browser `online`, `offline`, `visibilitychange`, `pageshow` (BFCache restore), and a `1500 ms` stall watchdog (`> 8500 ms` without new frames while visible and online) trigger recovery.
- **Snapshot fallback**: Close codes `1011`, `1013`, parse/continuity errors, or `attempt >= 3` force a fresh `/api/matches/demo/centre` snapshot before reopening the socket.
- **Honest live indicator**: The badge flips to `Live` only upon applying a valid non-replay frame (`replay: false`). Replay frames display `Recovering`.

## Edge cases handled

| Scenario                          | Behavior                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| Empty replay (`since == lastSeq`) | Upgrade succeeds; peer waits until `high` advances                                 |
| Reconnect during replay           | New connection registers its last applied `seq`; old socket closes and cleans up   |
| Replay across game boundaries     | `seq` is monotonic across games; `match_end`, `match_start`, `ball` drain in order |
| Duplicate Pub/Sub or wire ball    | Hub reads unique outbox keys; client drops `seq <= card.lastSeq`                   |
| Redis interruption                | `reconcile()` polls PostgreSQL every 400 ms; `ready` triggers immediate catch-up   |
| Slow consumer / huge backlog      | Bounded `WS_PAGE` queries and `WS_BUFFER_BYTES` close with `1013`                  |
| Backend restart                   | Graceful `1001`; clients reconnect to survivor or restarted node with last `seq`   |
| Delayed outbox backlog            | Age `> 1500 ms` sets `replay: true`, suppressing celebration animations            |

See [event lifecycle](event-lifecycle.md) and [recovery test evidence](../testing/recovery-tests.md).
