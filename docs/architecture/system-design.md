# System design

## Implemented Phase 3 architecture

```mermaid
flowchart LR
  subgraph Browser["React SPA (apps/web)"]
    Home["Discovery Homepage (/)"]
    Demo["Live Match Centre (/matches/demo)"]
    Hist["Simulation History (/history)"]
    Ext["External Match (/matches/external/:id)"]
    Store["Zustand + TanStack Query (stream.ts)"]
  end
  subgraph API["Node.js 24 Backend (apps/api)"]
    HTTP["Express REST API"]
    WS["Native ws Hub (/ws)"]
    Sched["Deadline-fenced Scheduler"]
    Out["Outbox Publisher & Subscriber"]
    Cric["CricketDataProvider Proxy"]
  end
  PG[("PostgreSQL (Authoritative)")]
  R[("Redis (Pub/Sub + Cache)")]
  CricAPI["CricketData.org / CricAPI"]

  Home --> HTTP
  Demo --> Store
  Store -->|"GET /centre"| HTTP
  Store <-->|"WS /ws?matchId=demo&since=N"| WS
  Hist --> HTTP
  Ext --> HTTP
  HTTP --> PG
  HTTP --> Cric
  Cric <--> R
  Cric -.->|"Optional key"| CricAPI
  Sched -->|"Single TX: Score + Outbox"| PG
  Out -->|"Advisory lock batch read"| PG
  Out -->|"Publish batch"| R
  R -->|"Wakeup seq"| Out
  Out -->|"notify / reconcile"| WS
  WS -->|"Coalesced replay pages"| PG
```

PostgreSQL is the single source of truth for match state, deliveries, game checkpoints, sequence cursors (`Match.lastSeq`), and staged outbox events (`OutboxEvent`). Redis distributes real-time wakeups via Pub/Sub and caches external cricket data responses and daily request budgets. Redis is replaceable: if Redis is interrupted, connected clients still receive committed deliveries via the hub's `400 ms` PostgreSQL reconciliation loop and immediate reconnect hook.

The React frontend opens on Today's Matches (`/`) with a featured live module connected to the actual backend simulation, real-world match discovery via the backend proxy (showing an honest unavailable state without `CRICKET_API_KEY`), and recent completed simulation results. Manual fixture controls are strictly isolated under `/preview` in development builds only.

See:

- [Simulation engine](simulation-engine.md)
- [Database design](database-design.md)
- [Delivery & outbox lifecycle](event-lifecycle.md)
- [WebSocket replay & recovery](websocket-recovery.md)
- [External cricket data caching](external-data.md)
- [Scaling strategy](scaling-strategy.md)
- [Architecture decision records](adr/README.md)
- [Proposed AWS architecture](../deployment/aws-architecture.md)
