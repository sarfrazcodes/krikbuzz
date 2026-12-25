# Local setup guide

## Prerequisites

- Node.js 24 LTS (`node -v`)
- `pnpm` 10.28.2 (`corepack enable`)
- Docker with Compose v2 **or** local PostgreSQL 18 and Redis 7.4 binaries
- Chromium (for Playwright): `pnpm exec playwright install chromium`

## Quickstart (no external API keys required)

The interactive `demo` simulation, live WebSocket stream, match discovery homepage, and simulation history work without paid services or `CRICKET_API_KEY`.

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

- Frontend: `http://localhost:5173/` (Today's Matches)
- Demo Match: `http://localhost:5173/matches/demo`
- Simulation History: `http://localhost:5173/history`
- Development Preview Controls: `http://localhost:5173/preview` (dev builds only)
- API liveness / readiness: `http://localhost:4000/api/health`, `http://localhost:4000/api/ready`

## Using local PostgreSQL / Redis instead of Docker

If Docker is unavailable, start PostgreSQL on `127.0.0.1:55432` and Redis on `127.0.0.1:56379` (or update `DATABASE_URL` and `REDIS_URL` in `.env`). Ensure the PostgreSQL role can create `krikbuzz_test` on the first test run, or set `TEST_DATABASE_URL` to a separate database ending in `_test`.

For isolated WebSocket, load, recovery, and multi-instance tests (`pnpm test:ws`, `pnpm test:load`, `pnpm test:recovery`, `pnpm test:multi-instance`), set `REDIS_SERVER_BIN` to the path of a local `redis-server` binary when Docker is unavailable:

```sh
REDIS_SERVER_BIN=/path/to/redis-server pnpm test:ws
```

## Optional real-world cricket schedule (CricAPI)

Leave `CRICKET_API_KEY` empty to use the honest unavailable state while running the full simulator. To enable real-world match discovery, add your CricketData.org key in `.env` only:

```env
CRICKET_PROVIDER=cricapi
CRICKET_API_KEY=your_private_key
CRICKET_REFRESH_INTERVAL_SECONDS=1200
CRICKET_DAILY_REQUEST_BUDGET=100
```

Restart the API after editing `.env`. Never put the key in `VITE_*` variables or commit `.env`.

## Starting again

With PostgreSQL and Redis already running, use `pnpm dev` from the repository root. From `frontend/` or `backend/`, use `pnpm --dir .. dev`. The root launcher checks for Krikbuzz on the configured API port and Vite on 5173. It reuses matching processes and starts only the missing services. When both are ready it prints the URL and exits successfully. A separate service on the same port is left running.

The root `docker-compose.yml` links to [the Docker configuration](../../deployment/docker/docker-compose.yml). Keep running Compose from the root to use the same project name and volumes.

## Shutdown

- Stop `pnpm dev` with `Ctrl+C` (API drains active tick, closes sockets with `1001`, disconnects PostgreSQL and Redis).
- Stop Compose containers while keeping data volumes: `pnpm infra:down`.
- Compiled API smoke test (after stopping dev API and building): `pnpm build && pnpm --filter @kb/api start`.
