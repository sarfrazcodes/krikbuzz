# System design

## Implemented service boundaries

```mermaid
flowchart LR
  subgraph Browser
    F[Local preview fixtures] --> R[React match centre]
    Q[Match selector] --> R
  end
  subgraph Node
    H[Express read API]
    S[Scheduler] --> T[One delivery transaction]
    T --> E[Pure T20 engine]
    E --> T
    W[Reserved ws upgrade]
  end
  Q -->|GET matches| H
  H -->|Read| P[(PostgreSQL)]
  T -->|Lock and commit| P
  H -->|Readiness ping| D[(Redis)]
  W --> X[501]
```

One process can run the API and scheduler. Additional processes can contend for the same channel. PostgreSQL serializes a tick and stores both its outcome and the deadline for the next one. Redis downtime affects readiness. It cannot lose a ball or cause another worker to take ownership early. See [engine](simulation-engine.md), [storage](database-design.md), [commit order](event-lifecycle.md) and the [decision records](adr/README.md).

The frontend reads the directory only. Its score, animation controller and prediction state are local. HTTP consumers can read the new endpoints today. Phase 3 must replace the visible score adapter explicitly.

## Future real-time flow

```mermaid
flowchart LR
  PG[(Committed outbox and balls)] -.-> D[Ordered dispatcher]
  D -.-> P[(Redis Pub/Sub)]
  P -.-> A[Hub A]
  P -.-> B[Hub B]
  PG -.->|Ordered replay| A
  PG -.->|Ordered replay| B
  A -.-> C[Connected fans]
  B -.-> C
```

Mark each outbox row sent after publication. A crash between publish and marking can duplicate an event, so consumers must deduplicate. Subscribe and buffer before reading a committed cursor. Replay balls in ascending order from the last contiguous sequence through that cursor, discard overlapping buffered rows, then release live rows contiguously. Reconcile with the database after Redis reconnect and periodically to find a lost final message. Keep enrichment events separate from delivery cursors.

At 100,000 fans a 1 KB delivery means roughly 100 MB of fan-out every 2.5 seconds, before transport overhead or chat. Bound per-client queues, drop slow consumers into replay, shard socket ownership and measure network egress, event-loop lag and replay read amplification. The single row lock only serializes the score writer for one match. Publishing to each socket inside that transaction would make delivery latency depend on crowd size.
