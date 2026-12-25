# Evaluation walkthrough

A five-minute verification sequence using the actual running app and isolated test commands.

## 1. Check prerequisites and run the app (no API key needed)

```sh
pnpm run doctor
pnpm dev
```

Open `http://localhost:5173/`. You should see **Today's Matches** with:

- Date switcher (`Yesterday`, `Today`, `Tomorrow` in `Asia/Kolkata` / IST) and status filters (`All`, `Live`, `Upcoming`, `Completed`).
- The featured **India vs Australia** interactive demo module displaying `Live`, authoritative server score, and **Enter Demo Match**.
- An honest **Schedule unavailable** notice (when `CRICKET_API_KEY` is empty) while the simulation runs normally.
- **Recent simulations** linking to immutable `/history/:gameId` scorecards.

## 2. Inspect live WebSocket streaming

Click **Enter Demo Match** (`/matches/demo`) and watch deliveries advance every ~2.5 s from the server scheduler. Switch to **Scorecard** to inspect batting, bowling, extras, and fall of wickets. Refresh the page — it fetches `/api/matches/demo/centre` and resumes via `/ws?matchId=demo&since=<lastSeq>` without losing state.

To observe raw native WebSocket frames directly:

```sh
node --input-type=module <<'JS'
import { WebSocket } from "ws";
const snap = await (await fetch("http://localhost:4000/api/matches/demo")).json();
const since = Math.max(0, snap.lastSeq - 3);
const ws = new WebSocket(`ws://127.0.0.1:4000/ws?matchId=demo&since=${since}`);
ws.on("message", (buf) => {
  const m = JSON.parse(buf.toString());
  console.log(m.type, m.seq ?? "-", m.replay ? "replay" : "live", m.score ?? m.result ?? "");
});
setTimeout(() => ws.close(), 6000);
JS
```

Frames `since+1..lastSeq` arrive first with `replay: true`, followed by live deliveries with `replay: false`.

## 3. Check historical stability

Open **History** (`/history`) and click any completed game (`/history/:gameId`). Refresh while the live demo advances — the completed scorecard stays identical.

## 4. Run automated checks (isolated test infrastructure)

```sh
pnpm docs:check --live
pnpm test
pnpm build && pnpm test:workers
REDIS_SERVER_BIN=/path/to/redis-server pnpm test:ws
REDIS_SERVER_BIN=/path/to/redis-server pnpm test:multi-instance
REDIS_SERVER_BIN=/path/to/redis-server pnpm test:recovery
REDIS_SERVER_BIN=/path/to/redis-server pnpm test:load
pnpm test:e2e
```

(Omit `REDIS_SERVER_BIN=...` when Docker is installed.)

See [load-test-report.md](../testing/load-test-report.md) for recorded results and [recovery-tests.md](../testing/recovery-tests.md) for all 10 failure scenarios.

## 5. Development-only preview controls

Visit `http://localhost:5173/preview` during `pnpm dev` to inspect the Phase 1 interactive fixture controls (`Wd`, `Nb`, `4`, `6`, `W`, replay suppression, prediction preview). Production builds exclude `/preview` completely.
