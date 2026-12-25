import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { db } from "./index";
if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
  throw Error("Run pnpm test:workers");
const matchId = "demo";
const latest = async () =>
  (await db.match.findUniqueOrThrow({ where: { id: matchId } })).lastSeq;
const initial = await latest();
const workers: ChildProcess[] = [];
function launch(port: string) {
  const child = spawn(process.execPath, ["apps/api/dist/server.js"], {
    env: {
      ...process.env,
      PORT: port,
      DELIVERY_MS: "2500",
      INNINGS_DELAY_MS: "2500",
      GAME_DELAY_MS: "2500",
    },
    stdio: "ignore",
  });
  workers.push(child);
  return child;
}
async function waitFor(n: number) {
  for (let i = 0; i < 160; i++) {
    if ((await latest()) >= n) return;
    await sleep(100);
  }
  throw Error("Scheduler timeout");
}
async function stop(child: ChildProcess, signal: NodeJS.Signals) {
  if (child.exitCode !== null || child.signalCode) return;
  const ended = once(child, "exit");
  child.kill(signal);
  await ended;
}
try {
  const a = launch("4410"),
    b = launch("4411");
  await waitFor(initial + 4);
  assert.equal(a.exitCode, null);
  assert.equal(b.exitCode, null);
  await stop(a, "SIGKILL");
  await waitFor(initial + 6);
  await stop(b, "SIGKILL");
  const checkpoint = await latest();
  await sleep(3300);
  const c = launch("4410");
  await waitFor(checkpoint + 4);
  await stop(c, "SIGTERM");
  const rows = await db.ball.findMany({
    where: { matchId, seq: { gt: initial } },
    orderBy: { seq: "asc" },
  });
  const intervals = rows
    .slice(1)
    .map((row, i) => row.createdAt.getTime() - rows[i].createdAt.getTime());
  const pending = await db.outboxEvent.count({
    where: {
      matchId,
      eventKey: { in: rows.map((b) => b.seq + ":ball") },
      publishedAt: null,
    },
  });
  console.log(
    JSON.stringify({
      seq: rows.map((r) => r.seq),
      checkpoint,
      intervals,
      pending,
    }),
  );
  assert.equal(pending, rows.length);
  assert.ok(rows.every((b, i) => b.seq === initial + i + 1));
  assert.ok(intervals.every((ms) => ms >= 2400));
} finally {
  await Promise.all(workers.map((c) => stop(c, "SIGTERM")));
  await db.$disconnect();
}
