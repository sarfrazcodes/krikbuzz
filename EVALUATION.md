# Krikbuzz Live — Evaluation index

Human-readable and machine-readable navigation index for inspecting Krikbuzz Live. Every status and measurement below maps directly to committed source files, automated tests, and executed local results.

- **Project purpose**: Real-time cricket match centre and continuous T20 simulator built with PostgreSQL authority, transactional outbox publishing, Redis Pub/Sub multi-instance fan-out, gap-free native WebSocket replay, real-world match discovery (CricAPI proxy), and simulation history.
- **Current phase**: Phase 3 implemented and verified locally. Phases 4–9 (auth, predictions settlement, moderated chat, AI commentary/Q&A/summaries, bonus PWA/push/voice, and AWS provisioning) remain planned in [docs/ROADMAP.md](docs/ROADMAP.md).
- **Quickstart (no external API keys required)**: See [README.md](README.md) or [docs/deployment/local-setup.md](docs/deployment/local-setup.md). Run `pnpm run doctor && pnpm dev`, then open `http://localhost:5173/`.
- **Structured manifest**: [docs/evaluation/manifest.json](docs/evaluation/manifest.json) (all referenced file paths verified by `pnpm docs:check`).

## Implemented frontend routes

| Route                   | Purpose                                                                | Status                      |
| ----------------------- | ---------------------------------------------------------------------- | --------------------------- |
| `/`                     | Today's Matches discovery homepage, featured live demo, recent results | Implemented & E2E verified  |
| `/matches/demo`         | Live WebSocket-driven India vs Australia simulation match centre       | Implemented & E2E verified  |
| `/matches/external/:id` | Cached provider-backed real-world match details                        | Implemented (mock-verified) |
| `/history`              | Paginated completed simulation games                                   | Implemented & E2E verified  |
| `/history/:gameId`      | Immutable historical batting, bowling and fall-of-wickets scorecard    | Implemented & E2E verified  |
| `/preview`              | Phase 1 manual fixture controls (development builds only)              | Dev-only                    |

## Architecture summary

```mermaid
flowchart LR
  Web["React SPA (frontend)"] -->|"GET /api/*"| API["Express API (backend)"]
  Web <-->|"WS /ws?matchId=demo&since=N"| Hub["Native ws Hub"]
  API --> PG[("PostgreSQL (Authoritative)")]
  Sched["Scheduler"] -->|"Single TX: ball + outbox"| PG
  Out["Outbox Publisher"] -->|"PUBLISH batch"| Redis[("Redis Pub/Sub + Cache")]
  Redis -->|"Wakeup seq"| Out
  Out -->|"reconcile"| Hub
  Hub -->|"Coalesced page reads"| PG
  API -->|"Cached proxy"| Cric["CricAPI (optional key)"]
```

## Core requirements and source map

| Requirement                                        | Status               | Key files                                                                                                     | Verification command                                         | Evidence                                                                                                              |
| -------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Pure T20 scoring & continuous demo scheduler       | VERIFIED (local)     | `packages/cricket-engine/src/rules.ts`, `backend/src/simulator/tick.ts`, `backend/src/simulator/scheduler.ts` | `pnpm test`, `pnpm build && pnpm test:workers`               | [rotation.json](docs/evaluation/rotation.json), [cricket-correctness.md](docs/testing/cricket-correctness.md)         |
| HTTP snapshot, scorecard, centre, replay & history | VERIFIED (local)     | `backend/src/app.ts`, `backend/src/routes/reads.ts`, `packages/shared/src/index.ts`                           | `pnpm test`, `pnpm docs:check --live`                        | [sample.json](docs/evaluation/sample.json), [openapi.yaml](docs/api/openapi.yaml)                                     |
| Native `/ws`, outbox publishing & Redis Pub/Sub    | VERIFIED (local)     | `backend/src/realtime/hub.ts`, `backend/src/realtime/outbox.ts`, `backend/src/server.ts`                      | `pnpm test:ws`, `pnpm test:multi-instance`, `pnpm test:load` | [load-test-report.md](docs/testing/load-test-report.md), [websocket-events.md](docs/api/websocket-events.md)          |
| Ordered reconnect recovery & live handoff          | VERIFIED (local)     | `backend/src/realtime/hub.ts`, `frontend/src/lib/stream.ts`                                                   | `pnpm test:recovery`, `pnpm test:e2e`                        | [recovery-tests.md](docs/testing/recovery-tests.md), [websocket-recovery.md](docs/architecture/websocket-recovery.md) |
| Discovery homepage, history & live UI              | VERIFIED (local)     | `frontend/src/pages/Discovery.tsx`, `frontend/src/pages/Match.tsx`, `frontend/src/main.tsx`                   | `pnpm test:e2e`                                              | [design-system.md](docs/design/design-system.md), [live screenshots](docs/design/live/home-1440.png)                  |
| Cached external cricket API (CricAPI)              | IMPLEMENTED (mocked) | `backend/src/routes/discovery.ts`, `backend/src/routes/discovery.test.ts`                                     | `pnpm test`                                                  | [external-data.md](docs/architecture/external-data.md)                                                                |
| AWS deployment preparation                         | IMPLEMENTED (config) | `deployment/aws/nginx.conf`, `deployment/aws/spa.js`, `docs/deployment/aws-architecture.md`                   | `pnpm lint`, `pnpm docs:check`                               | [aws-architecture.md](docs/deployment/aws-architecture.md)                                                            |
| Auth, predictions, chat, AI, bonus features        | NOT STARTED          | Planned schemas in `packages/database/prisma/schema.prisma` and `packages/shared/src/index.ts`                | Future phases                                                | [ROADMAP.md](docs/ROADMAP.md)                                                                                         |

## Verification evidence

The [full verification run](docs/testing/verification.json) at `013ec37` delivered all 5,000 messages in each 50-client test across a game boundary. Single-hub P95, P99 and maximum were 110, 124 and 126 ms. Across two hubs they were 105, 112 and 114 ms. These local measurements include transaction time. [The report](docs/testing/load-test-report.md) preserves earlier runs and describes the clock and resource measurements.

## Expected observations and initial measurements

- `pnpm run doctor`: checks Node 24, Chromium, `.env`, Redis `PING`, PostgreSQL migration/seed, and Docker or `REDIS_SERVER_BIN`.
- `pnpm test`: 12 Vitest files / 36 tests pass against an isolated `*_test` database (never touches the user's running `demo` channel).
- `pnpm test:load` (local loopback): 50 clients × 1 hub (`5000/5000`, max `119 ms`), 100 clients × 1 hub (`10000/10000`, max `118 ms`), 50 clients × 2 hubs (`5000/5000`, max `111 ms`), `0` missing/duplicate/out-of-order deliveries.
- `pnpm test:recovery`: 20 s disconnect + mid-replay cut caught up in `204 ms`; Redis outage reconciled final ball from PostgreSQL; backend restart resumed cleanly; slow consumer closed; outbox drained.
- `pnpm docs:check`: validates OpenAPI 3.1 examples, `manifest.json` file paths, Mermaid diagrams, relative links, Compose/CI YAML, and `deployment/aws/` files.

A [second local run](docs/testing/workspace-rerun.json) after the directory change delivered 5,000 of 5,000 messages in both 50-client load windows. Maximum times were 127 ms on one hub and 129 ms across two. [Compare both runs and recovery timings](docs/testing/load-test-report.md).

## Known limitations and remaining work

- No live `CRICKET_API_KEY` is configured (real provider verification pending credentials).
- AWS resources are **not** provisioned or deployed; local loopback benchmarks do not prove production latency or capacity.
- Docker / Compose and hosted GitHub Actions CI were not executed in this environment.
- Delivery feed descriptions are deterministic templates, not AI commentary.
- See [docs/KNOWN-LIMITATIONS.md](docs/KNOWN-LIMITATIONS.md), [docs/evaluation/requirements-matrix.md](docs/evaluation/requirements-matrix.md), and [docs/evaluation/judge-walkthrough.md](docs/evaluation/judge-walkthrough.md).
