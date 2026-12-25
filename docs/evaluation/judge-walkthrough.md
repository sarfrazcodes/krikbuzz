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

## Ten technical questions

1. **What happens if a ball commits while the browser loads?** The centre read uses one PostgreSQL snapshot. The browser opens the socket from that snapshot’s lastSeq, so a newer commit appears in the stream.
2. **How does a fan resume at 100?** The hub reads committed rows starting at 101. It keeps one moving upper bound while the peer drains pages. With the database at 110, the peer gets 101 through 110 before any 111.
3. **What if the socket fails halfway through replay?** The client tracks applied balls. After applying 104, the next request uses since=104, regardless of how far the old server had sent.
4. **Can a crash double the score?** A lost publication acknowledgement can repeat a Redis batch. The hub reads unique outbox keys and the client ignores seq values it already applied. A gap triggers a fresh checkpoint.
5. **What if Redis misses the last ball?** Connected hubs poll PostgreSQL every 400 ms even without another notification. Subscriber readiness also triggers a check.
6. **Why can two simulators run together?** Both lock the same Match row before comparing the deadline with the database clock. The winner sets the next deadline in the same transaction as the delivery.
7. **Why do overs sometimes stay unchanged?** Every delivery advances seq. A wide or no-ball adds extras without increasing the count of legal deliveries. The engine derives display overs from that count.
8. **How do slow readers affect everyone else?** Each peer has one drain loop and a bounded page. The hub closes an over-budget writer with code 1013. The standard client refreshes its checkpoint. A stalled reader can also miss a heartbeat.
9. **How will Ask avoid invented stats?** It is still planned. The current log uses deterministic delivery descriptions. The intended design maps questions to approved queries, computes facts against stored innings at a named cursor and refuses unsupported questions.
10. **What breaks first at 100,000 fans?** The default 1,000-client cap rejects extra upgrades on a single process. Beyond that, measure memory, descriptors, repeated encoding, bandwidth and simultaneous catch-up reads. Split hubs, share serialized frames and retain durable replay.
