# Scaling strategy

This document describes how the Phase 3 architecture behaves today and what must change to grow from the verified 50–100 local client runs toward 100,000 concurrent fans.

## Current multi-instance topology

```mermaid
flowchart LR
  S1[Instance A: API + Scheduler + Publisher + Hub]
  S2[Instance B: API + Scheduler + Publisher + Hub]
  PG[(PostgreSQL)]
  R[(Redis Pub/Sub + Cache)]
  S1 -->|Lock Match row / commit| PG
  S2 -->|Lock Match row / commit| PG
  S1 -.->|Advisory lock publisher lane| PG
  S2 -.->|Advisory lock publisher lane| PG
  S1 -->|Publish batch| R
  R -->|Wakeup seq| S1
  R -->|Wakeup seq| S2
  S1 -->|Coalesced outbox page reads| PG
  S2 -->|Coalesced outbox page reads| PG
```

- **Write serialization**: Only one delivery transaction runs per public channel (`SELECT "lastSeq" FROM "Match" WHERE id = 'demo' FOR UPDATE` plus database-clock deadline fence). Additional instances contend harmlessly and return `waiting` until the next deadline.
- **Publisher coordination**: `pg_try_advisory_xact_lock(28461, 1)` elects one active outbox publisher batch per channel without blocking the simulation transaction.
- **Fan-out distribution**: Committed events propagate via Redis Pub/Sub. Redis is replaceable; the `400 ms` PostgreSQL reconciliation loop and subscriber `ready` hook recover missed wakeups.
- **Memory bounds**: Each peer stores only `cursor`, `boundary`, `busy` and `alive`. No per-client replay array is buffered. Saturated sockets close with `1013` once `bufferedAmount + frameBytes > WS_BUFFER_BYTES` (`262144` bytes default).
- **Read coalescing**: Simultaneous clients requesting the same `(after, to)` outbox window share a single PostgreSQL query via the hub `pages` map.

## Bottlenecks at 100,000 concurrent fans

The first hard limit is the default 1,000 peers per process, including pending upgrades. The next costs to measure are connection memory, file descriptors, repeated serialization, network bursts and simultaneous replay queries. The estimates below are illustrative. Actual frame size, TLS termination and TCP buffers change the result. The current hub depends on published outbox rows for both live reads and reconnects. Deleting them would break old cursors.

| Dimension             | Estimate at 100k fans (1 KB ball / 2.5 s)                            | Mitigation path                                                                     |
| --------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Network egress        | ~100 MB per ball (~40 MB/s sustained, bursty during boundaries)      | Shard WebSocket hubs horizontally behind L7/NLB; compress only if CPU allows        |
| Socket memory         | ~4–8 GB aggregate RSS across hubs (40–80 KB per TLS + ws connection) | Run dedicated stateless hub tier (e.g. 10–20 nodes × 5k–10k sockets)                |
| Replay DB storms      | Thundering herd after hub restart reads `OutboxEvent` / `Ball`       | Add read replicas, Redis sorted-set ring buffer of recent balls, jittered reconnect |
| Single-row match lock | Contention if dozens of API nodes run schedulers                     | Separate simulator worker from WebSocket hubs (`SIMULATOR_ENABLED` flag)            |
| Outbox / Ball growth  | Continuous demo channel grows ~34,560 balls/day at 2.5 s cadence     | Add durable archive replay before any outbox pruning and plan `bigint` `seq`        |
| Live-tip broadcast    | Phase 3 reads PostgreSQL outbox on every wakeup                      | Cache the latest serialized frame in hub memory once read for `cursor === high - 1` |

## Practical phased evolution

1. **Current local system** runs the API, scheduler, publisher and hub together in each process with shared PostgreSQL and Redis. Tests cover 100 clients on one instance and 50 across two. EC2 and RDS are proposed.
2. **Medium scale (1k–10k fans)**: Isolate the simulator into a single worker process; add dedicated stateless WebSocket hub processes; enable Redis cache of recent serialized frames to eliminate live-tip DB reads; tune `ulimit -n`, Nginx `worker_connections`, and TCP ephemeral ports.
3. **Large scale (10k–100k+ fans)**: Horizontal hub autoscaling with connection-draining deploys, read-replica or Redis ring-buffer replay for recent cursors (`since` within last ~500 deliveries), cold archive for historical replay, and separate pub/sub channels for chat/commentary so enrichment never stalls ball fan-out.

See [load-test report](../testing/load-test-report.md) for measured local numbers (not production capacity proofs).
