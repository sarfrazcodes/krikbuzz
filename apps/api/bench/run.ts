import { db } from "@kb/database";
import { WebSocket } from "ws";
import { fork, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const mode = process.argv[2];
const matchId = "demo";
assert(new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"));
const ports = [4451, 4452];
const container = "kb-bench-" + randomUUID();
const children = new Set<ChildProcess>();
const sockets = new Set<WebSocket>();
const native = process.env.REDIS_SERVER_BIN;
let redis: ChildProcess | undefined;
function startRedis() {
  redis = native
    ? spawn(
        native,
        [
          "--bind",
          "127.0.0.1",
          "--port",
          "56491",
          "--save",
          "",
          "--appendonly",
          "no",
        ],
        { stdio: "ignore" },
      )
    : spawn(
        "docker",
        [
          "run",
          "--rm",
          "--name",
          container,
          "-p",
          "127.0.0.1:56491:6379",
          "redis:7.4-alpine",
        ],
        { stdio: "ignore" },
      );
  redis.on("error", () =>
    console.error("Set REDIS_SERVER_BIN or install Docker"),
  );
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode || !child.pid) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  await exited;
}
async function stopRedis() {
  if (!redis) return;
  if (!native) spawnSync("docker", ["stop", container], { stdio: "ignore" });
  await stop(redis);
}
async function until(fn: () => Promise<boolean> | boolean, timeout = 10000) {
  const start = Date.now();
  while (!(await fn())) {
    if (Date.now() - start > timeout) throw Error("Timeout: " + String(fn));
    await sleep(20);
  }
}
async function server(i: number) {
  const child = fork("apps/api/bench/node.mjs", [], {
    execArgv: [],
    silent: true,
    env: {
      ...process.env,
      PORT: String(ports[i]),
      REDIS_URL: "redis://127.0.0.1:56491",
      WS_PAGE: "8",
      WS_HEARTBEAT_MS: "1500",
      DELIVERY_MS: "100",
      GAME_DELAY_MS: "100",
      INNINGS_DELAY_MS: "100",
      CRICKET_API_KEY: "",
    },
  });
  children.add(child);
  child.stdout?.resume();
  child.stderr?.pipe(process.stderr);
  await until(async () => {
    if (child.exitCode !== null || redis?.exitCode !== null || !redis?.pid)
      throw Error("Isolated services unavailable");
    return fetch("http://127.0.0.1:" + ports[i] + "/api/ready").then(
      (r) => r.ok,
      () => false,
    );
  }, 30000);
  return child;
}
const latest = async () =>
  (await db.match.findUniqueOrThrow({ where: { id: matchId } })).lastSeq;
type Received = { seq: number; at: number; payload: unknown };
async function join(i: number, since: number, cut = false) {
  const ws = new WebSocket(
    "ws://127.0.0.1:" + ports[i] + "/ws?matchId=demo&since=" + since,
    { handshakeTimeout: 5000 },
  );
  const rows: Received[] = [];
  sockets.add(ws);
  ws.on("error", () => {});
  ws.on("message", (data) => {
    const at = Date.now();
    const { replay, ...payload } = JSON.parse(data.toString());
    if (payload.type === "ball") {
      rows.push({ seq: payload.seq, at, payload });
      if (cut && replay && rows.length === 1) ws.terminate();
    }
  });
  await once(ws, "open");
  return { ws, rows };
}
const between = (after: number, end: number) =>
  db.ball.findMany({
    where: { matchId, seq: { gt: after, lte: end } },
    orderBy: { seq: "asc" },
    select: { seq: true, createdAt: true, event: true, gameId: true },
  });
async function usage(c: ChildProcess) {
  const msg = once(c, "message");
  c.send("stats");
  const [stats] = await msg;
  return { rss: stats.rss as number, cpu: (stats.user + stats.system) / 1000 };
}
const report: object[] = [];
async function measure(count: number, workers: ChildProcess[], size = 100) {
  const since = await latest();
  const clients = await Promise.all(
    Array.from({ length: count }, (_, i) => join(i % workers.length, since)),
  );
  const initial = await Promise.all(workers.map(usage));
  const start = await latest(),
    end = start + size;
  const begin = Date.now();
  let peak = 0;
  await until(async () => {
    const stats = await Promise.all(workers.map(usage));
    peak = Math.max(
      peak,
      stats.reduce((n, x) => n + x.rss, 0),
    );
    await sleep(140);
    return (await latest()) >= end;
  }, 45000);
  await sleep(1050);
  const cpuMs = (await Promise.all(workers.map(usage))).reduce(
    (n, x, i) => n + x.cpu - initial[i].cpu,
    0,
  );
  const elapsed = Date.now() - begin;
  const truth = await between(start, end);
  assert.equal(truth.length, size);
  const times: number[] = [];
  let duplicates = 0,
    order = 0,
    actual = 0,
    failures = 0;
  const missing = clients.map(({ rows, ws }) => {
    if (ws.readyState !== WebSocket.OPEN) failures++;
    ws.close();
    const seen = new Set<number>();
    let prev = start;
    for (const row of rows) {
      if (row.seq <= start || row.seq > end) continue;
      actual++;
      if (seen.has(row.seq)) duplicates++;
      if (row.seq !== prev + 1) order++;
      prev = row.seq;
      seen.add(row.seq);
      const ref = truth[row.seq - start - 1];
      assert.deepEqual(row.payload, ref.event);
      times.push(row.at - ref.createdAt.getTime());
    }
    return size - seen.size;
  });
  times.sort((a, b) => a - b);
  const p = (q: number) => times[Math.ceil(q * times.length) - 1];
  const summary = {
    clients: count,
    instances: workers.length,
    startExclusive: start,
    end,
    expected: size * count,
    actual,
    missingByClient: missing,
    duplicates,
    outOfOrder: order,
    connectionFailures: failures,
    meanMs: times.reduce((a, b) => a + b, 0) / times.length,
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
    peakServerMiB: peak / 1048576,
    cpuMs,
    elapsedMs: elapsed,
    games: new Set(truth.map((b) => b.gameId)).size,
  };
  console.log(JSON.stringify(summary));
  report.push(summary);
  assert(
    !missing.some(Boolean) &&
      !duplicates &&
      !order &&
      !failures &&
      p(1) < 1000 &&
      times[0] >= 0,
  );
}
async function recovery(a: ChildProcess, b: ChildProcess) {
  const start = await latest();
  const first = await join(0, start);
  await until(() => first.rows.length >= 2);
  const cursor = first.rows.at(-1)!.seq;
  first.ws.terminate();
  await sleep(20000);
  const target = await latest(),
    t = Date.now();
  const interrupted = await join(1, cursor, true);
  await until(() => interrupted.ws.readyState === WebSocket.CLOSED);
  const applied = interrupted.rows[0].seq;
  assert.equal(applied, cursor + 1);
  const resumed = await join(1, applied);
  await until(() => (resumed.rows.at(-1)?.seq ?? 0) > target);
  const recoveryMs = resumed.rows.find((r) => r.seq === target)!.at - t;
  const before = await latest();
  await stopRedis();
  await until(async () => (await latest()) >= before + 6);
  const held = await db.match.update({
    where: { id: matchId },
    data: { nextDeliveryAt: new Date(Date.now() + 2000) },
  });
  const down = held.lastSeq;
  await until(() => resumed.rows.some((r) => r.seq === down), 1500);
  assert.equal(await latest(), down);
  startRedis();
  await until(async () =>
    fetch("http://127.0.0.1:4452/api/ready").then((r) => r.ok),
  );
  await stop(b);
  const restartCursor = resumed.rows.at(-1)!.seq;
  await server(1);
  const again = await join(1, restartCursor);
  await until(() => again.rows.length >= 4);
  const replayed = [interrupted.rows[0], ...resumed.rows, ...again.rows];
  const truth = await between(cursor, replayed.at(-1)!.seq);
  assert.deepEqual(
    replayed.map((r) => r.payload),
    truth.map((r) => r.event),
  );
  const slow = await join(0, await latest());
  slow.ws.pause();
  await sleep(4000);
  slow.ws.resume();
  await until(() => slow.ws.readyState === WebSocket.CLOSED);
  assert.equal(a.exitCode, null);
  await until(
    async () =>
      (await db.outboxEvent.count({
        where: { matchId, publishedAt: null },
      })) === 0,
  );
  const summary = {
    cursor,
    target,
    recoveryMs,
    redisDown: [before, down],
    restartCursor,
    ordered: truth.length,
    slowDisconnected: true,
    outboxDrained: true,
  };
  console.log(summary);
  report.push(summary);
}
try {
  startRedis();
  const a = await server(0);
  if (mode === "ws") await measure(1, [a], 8);
  if (mode === "load")
    for (const count of [1, 10, 50, 100]) await measure(count, [a]);
  if (mode !== "ws") {
    const b = await server(1);
    if (mode === "recovery") await recovery(a, b);
    else await measure(50, [a, b]);
  }
  writeFileSync(
    "test-results-" + mode + ".json",
    JSON.stringify(report, null, 2) + "\n",
  );
} finally {
  for (const ws of sockets) ws.terminate();
  await Promise.all([...children].map(stop));
  await stopRedis();
  await db.$disconnect();
}
