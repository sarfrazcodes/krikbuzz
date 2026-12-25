# Krikbuzz Live

Phase 3 delivers a live, authoritative T20 cricket match centre powered by PostgreSQL, a transactional outbox publisher, Redis Pub/Sub multi-instance fan-out, gap-free native WebSocket replay, a real-world match discovery homepage (backed by a cached CricAPI proxy), and persistent simulation history.

Start with [EVALUATION.md](EVALUATION.md) for a concise evaluation navigation index, or follow the quickstart below (no external API keys or paid services required).

![Today's Matches homepage with featured live simulation](docs/design/live/home-1440.png)

![Live India vs Australia match centre streaming over WebSocket](docs/design/live/demo-1440.png)

## Feature status

| Area                                                                                            | Status                                        |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Pure T20 cricket engine & continuous server scheduler                                           | Implemented & verified locally                |
| PostgreSQL persistence, sequence trigger & transactional outbox                                 | Implemented & verified locally                |
| Native WebSocket (`/ws?matchId=demo&since=N`) & replay handoff                                  | Implemented & verified locally                |
| Redis Pub/Sub multi-instance fan-out with PG reconciliation                                     | Implemented & verified locally                |
| Today's Matches homepage (`/`), live centre (`/matches/demo`), history (`/history`)             | Implemented & verified locally                |
| Cached CricAPI provider proxy & `/matches/external/:id`                                         | Implemented (mock-verified; live key pending) |
| AWS configs (`deployment/aws/nginx.conf`, `deployment/aws/spa.js`)                              | Prepared (not provisioned or deployed)        |
| Auth, admin control, predictions settlement, chat moderation, AI commentary/Q&A, PWA/push/voice | Planned (Phases 4–8)                          |

Development-only manual fixture controls remain isolated at `/preview` during `pnpm dev`. Production visitors never see fixture editing controls.

## Daily startup

From the repository root with PostgreSQL and Redis running, use `pnpm dev` and open [Krikbuzz Live](http://localhost:5173/). The launcher reuses a running Krikbuzz frontend or API and starts missing services. If both are running, it prints the address and returns. A different application occupying a required port is left alone. Run `pnpm infra:up` first only when using Docker for the database services.

## Folder structure

```text
frontend/                  React + Vite web app (pages, components, live WS client, styles)
  public/                  Static assets (stadium image, logo)
  src/pages/               Route screens (Discovery, Match, Preview)
  src/components/match/    Match centre UI (Score, Digits, Effects, Live, Side, Modal)
  src/components/ui/       Reusable UI primitives (button)
  src/lib/                 Live WebSocket stream client, IST dates & unit tests
  src/preview/             Dev-only Phase 1 manual fixture controls
  src/styles/              Global and sports broadcast CSS
backend/                   Express API, native WebSocket hub, simulator & benchmarks
  src/server.ts            Startup, Redis/DB wiring & graceful shutdown
  src/app.ts               Express app, middleware & env validation
  src/routes/              HTTP routes (reads.ts, discovery.ts)
  src/realtime/            WebSocket hub & transactional outbox publisher (hub.ts, outbox.ts)
  src/simulator/           Atomic delivery transaction & scheduler (tick.ts, scheduler.ts)
  bench/                   doctor.ts, load, multi-instance & recovery benchmark harness
packages/                  Shared internal packages used by frontend and backend
  cricket-engine/          Pure T20 cricket rules, generator & invariant tests
  database/                Prisma schema, SQL migrations, seed & isolated test runner
  shared/                  Shared TypeScript wire types & Zod validation schemas
tests/e2e/                 Playwright end-to-end browser tests
deployment/docker/         PostgreSQL and Redis Compose file (linked from the root)
deployment/aws/            Nginx WebSocket proxy & CloudFront SPA rewrite (not deployed)
scripts/                   Development launcher, documentation, OpenAPI, Mermaid & manifest checks
docs/                      Architecture, API, testing, deployment & evaluation docs
```

## Architecture

```mermaid
flowchart LR
  Web["React SPA (frontend)"] -->|"GET /api/*"| API["Express API (backend)"]
  Web <-->|"WS /ws?matchId=demo&since=N"| Hub["Native ws Hub"]
  API --> PG[("PostgreSQL (Authoritative)")]
  Sched["Deadline-fenced Scheduler"] -->|"Single TX: Score + Outbox"| PG
  Out["Outbox Publisher"] -->|"PUBLISH batch"| Redis[("Redis Pub/Sub + Cache")]
  Redis -->|"Wakeup seq"| Out
  Out -->|"reconcile"| Hub
  Hub -->|"Coalesced replay pages"| PG
  API -->|"Cached proxy"| Cric["CricketData.org / CricAPI"]
```

## Quickstart (local, no API keys required)

Use Node 24 LTS, `pnpm` 10.28.2, Docker with Compose v2 (or local PostgreSQL 18 + Redis 7.4), and a POSIX shell.

```sh
corepack enable
test -f .env || sed "s/replace_with_local_password/$(openssl rand -hex 16)/g" .env.example > .env
pnpm install --frozen-lockfile
pnpm infra:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm exec playwright install chromium
pnpm run doctor
pnpm dev
```

Open:

- `http://localhost:5173/` — Today's Matches (discovery homepage)
- `http://localhost:5173/matches/demo` — Live interactive demo match centre
- `http://localhost:5173/history` — Completed simulation history
- `http://localhost:4000/api/health` and `http://localhost:4000/api/ready` — API health & readiness

Stop `pnpm dev` with `Ctrl+C` and Compose services with `pnpm infra:down`. See [docs/deployment/local-setup.md](docs/deployment/local-setup.md) and [docs/deployment/troubleshooting.md](docs/deployment/troubleshooting.md) for local binary setups and diagnostics.

## Environment variables

| Setting                                                            | Default / purpose                                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`                | Local Compose initialization                                                                            |
| `DATABASE_URL`, `REDIS_URL`                                        | PostgreSQL and Redis connection URLs                                                                    |
| `PORT`, `WEB_ORIGIN`                                               | Express port (`4000`) and allowed CORS origin (`http://localhost:5173`)                                 |
| `DELIVERY_MS`, `INNINGS_DELAY_MS`, `GAME_DELAY_MS`                 | Simulation delays (`100`–`3000` ms, default `2500` ms)                                                  |
| `WS_CLIENTS`, `WS_BUFFER_BYTES`, `WS_HEARTBEAT_MS`, `WS_PAGE`      | WebSocket caps (`1000` clients, `262144` bytes buffer, `15000` ms heartbeat, `48` replay page)          |
| `CRICKET_PROVIDER`, `CRICKET_API_KEY`                              | Optional backend-only CricAPI integration (`cricapi`); leave key empty to show honest unavailable state |
| `CRICKET_REFRESH_INTERVAL_SECONDS`, `CRICKET_DAILY_REQUEST_BUDGET` | Cache refresh (`1200` s min; scaled dynamically to protect daily budget `100`)                          |
| `VITE_API_ORIGIN`                                                  | Optional public API origin; leave empty for same-origin `/api` and automatic `ws`/`wss`                 |
| `TEST_DATABASE_URL`, `REDIS_SERVER_BIN`                            | Optional isolated test DB (`*_test`) and local `redis-server` binary path when Docker is absent         |

## REST and WebSocket examples

```sh
curl -fsS http://localhost:4000/api/matches/demo
curl -fsS http://localhost:4000/api/matches/demo/scorecard
curl -fsS http://localhost:4000/api/matches/demo/centre
curl -fsS 'http://localhost:4000/api/matches/demo/balls?since=100'
curl -fsS http://localhost:4000/api/history
curl -fsS http://localhost:4000/api/discovery/matches
```

```sh
node --input-type=module <<'JS'
const { lastSeq } = await (await fetch("http://127.0.0.1:4000/api/matches/demo")).json();
const since = Math.max(0, lastSeq - 3);
const ws = new WebSocket(`ws://127.0.0.1:4000/ws?matchId=demo&since=${since}`);
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.type === "ball") console.log(m.seq, m.delivery, m.score, m.replay ? "replay" : "live");
};
setTimeout(() => ws.close(), 6000);
JS
```

## Verification commands

```sh
pnpm run doctor
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm test:workers
pnpm docs:check
pnpm exec playwright install chromium
pnpm test:e2e
# With Docker or REDIS_SERVER_BIN=/path/to/redis-server:
pnpm test:ws
pnpm test:multi-instance
pnpm test:recovery
pnpm test:load
pnpm verify
```

## Local benchmark results (2026-12-25)

All measurements ran on local loopback against compiled Node.js 24 servers, PostgreSQL 18.4 (`krikbuzz_test`), and isolated Redis 7.4.2. **They do not prove production AWS capacity.**

| Scenario             | Clients | Hubs | Expected | Actual   | Missing | Dup   | OoO   | P95 (ms) | P99 (ms) | Max (ms) | Peak RSS (MiB) |
| -------------------- | ------- | ---- | -------- | -------- | ------- | ----- | ----- | -------- | -------- | -------- | -------------- |
| Baseline (100 balls) | 1       | 1    | 100      | 100      | 0       | 0     | 0     | 106      | 111      | 120      | 174.39         |
| 10 concurrent        | 10      | 1    | 1000     | 1000     | 0       | 0     | 0     | 104      | 110      | 110      | 176.27         |
| **50 concurrent**    | **50**  | 1    | **5000** | **5000** | **0**   | **0** | **0** | **106**  | **115**  | **119**  | **192.64**     |
| 100 concurrent       | 100     | 1    | 10000    | 10000    | 0       | 0     | 0     | 107      | 115      | 118      | 237.77         |
| 50 across 2 hubs     | 50      | 2    | 5000     | 5000     | 0       | 0     | 0     | 101      | 107      | 111      | 400.61         |

Reconnect recovery: 20 s disconnect (`1808` -> `1944`) + mid-replay cut caught up in **`204 ms`**, Redis outage recovered from PostgreSQL with no next ball, backend restart resumed cleanly, slow consumer disconnected, and outbox drained. Full details in [docs/testing/load-test-report.md](docs/testing/load-test-report.md) and [docs/testing/recovery-tests.md](docs/testing/recovery-tests.md).

A [second local run](docs/testing/workspace-rerun.json) after the directory change delivered 5,000 of 5,000 messages in both 50-client load windows. Maximum times were 127 ms on one hub and 129 ms across two. [Compare both runs and recovery timings](docs/testing/load-test-report.md).

## Tech stack

React 19, Vite 7, TypeScript 5.9, Tailwind CSS 4, Zustand, TanStack Query, React Router 7, Motion for React, Radix UI, Lucide, Express 5, native `ws`, PostgreSQL 18, Prisma 6.19, Redis 7.4, Zod 4, Pino 10, Vitest 4, Supertest, Playwright, pnpm 10.28.2 monorepo.

## Documentation index

- **Evaluation**: [EVALUATION.md](EVALUATION.md), [requirements matrix](docs/evaluation/requirements-matrix.md), [evidence index](docs/evaluation/evidence-index.md), [manifest](docs/evaluation/manifest.json), [walkthrough](docs/evaluation/judge-walkthrough.md), [submission checklist](docs/evaluation/submission-checklist.md)
- **Architecture**: [system design](docs/architecture/system-design.md), [WebSocket recovery](docs/architecture/websocket-recovery.md), [event lifecycle](docs/architecture/event-lifecycle.md), [simulation engine](docs/architecture/simulation-engine.md), [database design](docs/architecture/database-design.md), [external data](docs/architecture/external-data.md), [scaling strategy](docs/architecture/scaling-strategy.md), [ADRs](docs/architecture/adr/README.md)
- **Contracts**: [OpenAPI 3.1](docs/api/openapi.yaml), [HTTP contracts](docs/api/contracts.md), [WebSocket events](docs/api/websocket-events.md)
- **Testing & design**: [test strategy](docs/testing/test-strategy.md), [load-test report](docs/testing/load-test-report.md), [recovery tests](docs/testing/recovery-tests.md), [cricket correctness](docs/testing/cricket-correctness.md), [design system](docs/design/design-system.md)
- **Operations & roadmap**: [local setup](docs/deployment/local-setup.md), [AWS architecture (planned)](docs/deployment/aws-architecture.md), [troubleshooting](docs/deployment/troubleshooting.md), [known limitations](docs/KNOWN-LIMITATIONS.md), [roadmap](docs/ROADMAP.md), [AGENTS.md](AGENTS.md)
