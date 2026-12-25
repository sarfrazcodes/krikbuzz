# Krikbuzz Live

Phase 2 runs an authoritative T20 match on the server with transactional scoring, restart recovery and ordered HTTP replay. The React match centre remains the separate Phase 1 preview. **Use the API to watch the actual game.**

Express starts a scheduler independently of viewers. One PostgreSQL transaction checks eligibility, applies a pure cricket transition, updates the checkpoint, and records a ball and durable events. Redis is checked for readiness. Phase 3 will publish the outbox and connect the browser.

![India chasing Australia in the Phase 1 preview](docs/design/screens/1440.png)

## Start locally

Use Node 24 LTS, pnpm 10.28.2 (pinned in package.json), Docker with Compose v2, and a POSIX shell. Run from the repository root. On a fresh checkout, create a local secret once. If you already have a .env file, keep it.

```sh
corepack enable
test -f .env || sed "s/replace_with_local_password/$(openssl rand -hex 16)/g" .env.example > .env
pnpm install --frozen-lockfile
pnpm infra:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [the match centre](http://localhost:5173/). The API runs on port 4000. Check [liveness](http://localhost:4000/api/health), [readiness](http://localhost:4000/api/ready) and [matches](http://localhost:4000/api/matches). Vite proxies /api to the API. Keep WEB_ORIGIN aligned with the frontend origin.

PostgreSQL 18 and Redis 7.4 bind to loopback ports 55432 and 56379. If using existing services, skip infra:up, provision an empty development database and set DATABASE_URL and REDIS_URL accordingly. The Compose database password and the password in DATABASE_URL must agree. Changing .env alone won't change a password already stored in a volume.

Stop development with Ctrl+C. Run `pnpm infra:down` to stop Compose services and retain their volumes. For a compiled API smoke test, stop the development API and run `pnpm --filter @kb/api start` after building. Serve apps/web/dist with SPA fallback to index.html and proxy /api to Express.

## Try the preview

- Open **Preview** in the development header. Tap a result to add a delivery. Try 1 for a strike change, 4, 6 and W for broadcast effects, or Wd and Nb to see the over retain its legal slots. On smaller screens the controls close after each choice. Replay to 17.0 suppresses celebrations. Reset restores 156/4.
- Select a bucket under **Predictions**, then play the preview. Four deliveries finish over 17 in ten seconds. The next six yield nine runs. The 6–10 pick earns ten local points. Switching tabs keeps playback running.
- Open **Scorecard** to switch batting sides. Open **Ask the match** for three locally calculated sample answers. Use the header match selector to read the actual API schedule.
- The score, history, connectivity indicator and points are scripted locally. Reloading resets them. Both builds are explicitly labelled Preview. Only the development build has the manual controller. The seed creates no deliveries. Sign-in, rankings and chat explain their availability. The independent server simulator starts with the API. WebSocket streaming, external AI, accounts and offline support remain planned.

## Observe the server match

The seed creates India and Australia with eleven players each, and the public channel demo. The scheduler creates games, changes innings and starts the next game without a browser or a control endpoint. The sequence continues across games. A normal T20 loop can take about ten minutes.

| Setting                                       | Purpose                                                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB | Local Compose service initialization                                                                           |
| DATABASE_URL, REDIS_URL                       | Application connections                                                                                        |
| PORT, WEB_ORIGIN                              | Express listener and allowed browser origin                                                                    |
| DELIVERY_MS                                   | Regular delay, default 2500 ms                                                                                 |
| INNINGS_DELAY_MS, GAME_DELAY_MS               | Full delay after each boundary. If omitted, each inherits DELIVERY_MS. The example sets all three explicitly   |
| TEST_DATABASE_URL                             | Optional separately provisioned database ending in _test. Otherwise a local krikbuzz_test is created as needed |

All three delay inputs are integers from 100 through 3000 ms. Keep 2500 for the demo. A transaction adds some processing time. Restart the API after changing environment settings.

```sh
curl -fsS http://localhost:4000/api/matches/demo
curl -fsS http://localhost:4000/api/matches/demo/scorecard
curl -fsS http://localhost:4000/api/matches/demo/games
curl -fsS 'http://localhost:4000/api/matches/demo/balls?since=100'
```

The last command returns an empty array until delivery 101. Use the [walkthrough](docs/evaluation/judge-walkthrough.md) to compare two snapshots automatically. See [a real scorecard and delivery](docs/evaluation/sample.json).

## Verify

```sh
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm test:workers
pnpm docs:check
pnpm exec playwright install chromium
pnpm test:e2e
```

The development database must be migrated and seeded. Vitest and the worker harness select a separate test database, migrate and seed it, and retain their isolated channels. The default local role needs database-creation privileges on the first test run. The process harness uses ports 4410 and 4411 and terminates its own compiled children. Run it after building. See [test isolation](docs/testing/test-strategy.md). Playwright starts the development servers or reuses a local session. Screenshots go to test-results/screens; reviewed examples are in [design](docs/design/design-system.md). CI is configured for Ubuntu. Run `pnpm docs:check --live` with the API on port 4000 for response schema checks. Use `pnpm format` to apply Prettier.

For schema changes use `pnpm exec prisma migrate dev --schema packages/database/prisma/schema.prisma --name descriptive_name --create-only` with a disposable development database and shadow database privileges. Review SQL, preserve custom guards, then deploy with db:migrate, regenerate and seed. Never use db push to replace migrations. The seed preserves existing state.

## Code map

| Path                    | Responsibility                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| apps/web                | React, Vite, Router, Tailwind, customized shadcn/ui button, Radix dialogs, Lucide, Motion, TanStack Query and Zustand |
| apps/api                | Express, ws upgrade boundary, Pino, Redis, Zod configuration                                                          |
| packages/database       | Prisma schema, SQL migration, client, seed and integrity tests                                                        |
| packages/shared         | TypeScript types and Zod wire schemas                                                                                 |
| packages/cricket-engine | Deterministic scoring rules, generated inputs and reconstruction                                                      |
| tests/e2e               | Browser interactions and viewport checks                                                                              |
| .github/workflows       | Compose-backed CI                                                                                                     |

## Local results and documentation

Phase 2 passed 26 Vitest checks, 11 Playwright cases and a separate two-process restart check. The 1,000 seeded games covered 232,422 deliveries with no invariant failures. The [benchmark](docs/testing/simulation-benchmark.md) distinguishes engine, database and scheduling observations. Docker execution and hosted CI are unverified. Phase 3 must implement ordered native WebSocket fan-out, reconnect and live client integration before the 50-client test.

- [Evaluation matrix](docs/evaluation/requirements-matrix.md), [evidence](docs/evaluation/evidence-index.md), [submission checklist](docs/evaluation/submission-checklist.md) and [limitations](docs/KNOWN-LIMITATIONS.md)
- [Engine](docs/architecture/simulation-engine.md), [database](docs/architecture/database-design.md), [transaction lifecycle](docs/architecture/event-lifecycle.md) and [decisions](docs/architecture/adr/README.md)
- [OpenAPI](docs/api/openapi.yaml), [rule coverage](docs/testing/cricket-correctness.md) and [recovery scenarios](docs/testing/recovery-tests.md)

Read the [architecture](docs/architecture/system-design.md), [contracts](docs/api/contracts.md), [design system](docs/design/design-system.md), [roadmap](docs/ROADMAP.md) and [contributor rules](AGENTS.md).
