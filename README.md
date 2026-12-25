# Krikbuzz Live

Phase 1 includes a runnable match-centre preview, a PostgreSQL-backed match directory, health checks and the storage and event contracts for later phases.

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
- The score, history, connectivity indicator and points are scripted locally. Reloading resets them. Both builds are explicitly labelled Preview. Only the development build has the manual controller. The seed creates no deliveries. Sign-in, rankings and chat explain their availability. No automated simulator, streaming, external AI, accounts or offline support runs in this phase.

## Verify

```sh
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

Use a migrated, seeded development database for both test suites. Vitest runs unit, Supertest and Prisma integration tests. Database guard tests use rollback transactions. Playwright starts the development servers or reuses a local session. Screenshots go to test-results/screens; reviewed examples are in [design](docs/design/design-system.md). CI runs the same checks on Ubuntu. Use `pnpm format` to apply Prettier.

For schema changes use `pnpm exec prisma migrate dev --schema packages/database/prisma/schema.prisma --name descriptive_name --create-only` with a disposable development database and shadow database privileges. Review SQL, preserve custom guards, then deploy with db:migrate, regenerate and seed. Never use db push to replace migrations. The seed preserves existing state.

## Code map

| Path                    | Responsibility                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| apps/web                | React, Vite, Router, Tailwind, customized shadcn/ui button, Radix dialogs, Lucide, Motion, TanStack Query and Zustand |
| apps/api                | Express, ws upgrade boundary, Pino, Redis, Zod configuration                                                          |
| packages/database       | Prisma schema, SQL migration, client, seed and integrity tests                                                        |
| packages/shared         | TypeScript types and Zod wire schemas                                                                                 |
| packages/cricket-engine | Pure cricket helpers for future simulation                                                                            |
| tests/e2e               | Browser interactions and viewport checks                                                                              |
| .github/workflows       | Compose-backed CI                                                                                                     |

Read the [architecture](docs/architecture/system-design.md), [contracts](docs/api/contracts.md), [design system](docs/design/design-system.md), [roadmap](docs/ROADMAP.md) and [contributor rules](AGENTS.md).
