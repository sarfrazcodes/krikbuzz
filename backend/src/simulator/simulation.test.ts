import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { db } from "@kb/database";
import {
  generateDelivery,
  reconstructGameState,
  type DeliveryInput,
  type GameState,
} from "@kb/cricket-engine";
import { event } from "@kb/shared";
import { createApp } from "../app";
import { tick, type Timing } from "./tick";

const api = request(createApp("http://localhost:5173", async () => "PONG"));
const fast: Timing = { delivery: 1, innings: 1, game: 1 };
async function channel(maxLegalBalls = 120) {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
    throw Error("Use pnpm test");
  const id = randomUUID();
  await db.match.create({
    data: { id, homeId: "IND", awayId: "AUS", maxLegalBalls },
  });
  return id;
}
async function advance(
  client: PrismaClient,
  id: string,
  input?: DeliveryInput,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await tick(client, id, fast, input);
    if (result.kind === "committed") return result;
    await sleep(result.delay);
  }
  throw Error("Delivery not eligible");
}
async function compare(gameId: string) {
  const game = await db.game.findUniqueOrThrow({
    where: { id: gameId },
    include: { innings: { orderBy: { number: "asc" } } },
  });
  const rows = await db.ball.findMany({
    where: { gameId },
    orderBy: { seq: "asc" },
  });
  const state = game.state as GameState;
  const replay = reconstructGameState(
    state.config,
    rows.map((b) => b.input as DeliveryInput),
  );
  expect(replay).toEqual(state);
  for (const [i, s] of replay.innings.entries())
    expect(game.innings[i]).toMatchObject({
      number: s.number,
      legalBalls: s.legalBalls,
      runs: s.runs,
      wickets: s.wickets,
      target: s.target,
      status: s.finished ? "FINISHED" : "LIVE",
    });
  return replay;
}
test("two workers racing a deadline and surviving ownership change", async () => {
  const id = await channel();
  const workers = [new PrismaClient(), new PrismaClient()];
  const timing = { delivery: 1000, innings: 1000, game: 1000 };
  try {
    await Promise.all(workers.map((c) => c.$connect()));
    const results = await Promise.all(workers.map((c) => tick(c, id, timing)));
    const winner = results.findIndex((r) => r.kind === "committed");
    expect(results.filter((r) => r.kind === "committed")).toHaveLength(1);
    expect(
      await db.game.count({ where: { matchId: id, status: "LIVE" } }),
    ).toBe(1);
    await workers[winner].$disconnect();
    const survivor = workers[1 - winner];
    expect((await tick(survivor, id, timing)).kind).toBe("waiting");
    await sleep(1050);
    expect((await tick(survivor, id, timing)).kind).toBe("committed");
    expect((await tick(survivor, id, timing)).kind).toBe("waiting");
    const balls = await db.ball.findMany({
      where: { matchId: id },
      orderBy: { seq: "asc" },
    });
    expect(balls.map((b) => b.seq)).toEqual([1, 2]);
    console.log(
      "Race",
      results.map((r) => r.kind),
      balls.map((b) => b.seq),
    );
  } finally {
    await Promise.all(workers.map((c) => c.$disconnect()));
  }
}, 15000);
test("late outbox conflict rolls back ball, checkpoint, clock and sequence", async () => {
  const id = await channel();
  const r = await advance(db, id);
  const where = { id: r.frame.gameId };
  const before = await db.game.findUnique({ where });
  const cursor = await db.match.findUnique({ where: { id } });
  // Fail the final outbox INSERT after advance_ball has already run.
  const conflict = await db.outboxEvent.create({
    data: { matchId: id, eventKey: "2:ball", payload: {} },
  });
  await sleep(5);
  await expect(tick(db, id, fast)).rejects.toMatchObject({ code: "P2002" });
  expect(await db.match.findUnique({ where: { id } })).toEqual(cursor);
  expect(await db.game.findUnique({ where })).toEqual(before);
  expect(await db.ball.count({ where: { matchId: id } })).toBe(1);
  await compare(where.id);
  await db.outboxEvent.delete({ where: { id: conflict.id } });
  expect((await advance(db, id)).frame.seq).toBe(2);
});
test("fresh workers after wide, no-ball, wicket, mid-over and both boundaries", async () => {
  const id = await channel(6);
  const dot: DeliveryInput = { kind: "BAT", runs: 0 };
  const sequence: DeliveryInput[] = [
    { kind: "WIDE", completed: 0 },
    { kind: "NO_BALL", runs: 1 },
    dot,
    { kind: "WICKET", dismissal: "BOWLED" },
    dot,
    dot,
    dot,
    dot,
    { kind: "BAT", runs: 4 },
    dot,
  ];
  const gameIds = new Set<string>();
  for (const [i, input] of sequence.entries()) {
    const fresh = new PrismaClient();
    const { frame } = await advance(fresh, id, input);
    await fresh.$disconnect();
    gameIds.add(frame.gameId);
    const replay = await compare(frame.gameId);
    expect(frame.seq).toBe(i + 1);
    expect(replay.innings.at(-1)?.freeHit).toBe(i === 1);
    if (i === 7)
      expect(replay.innings[1]).toMatchObject({ runs: 0, target: 4 });
    if (i === 8) expect(replay.result?.winner).toBe("IND");
  }
  expect(gameIds.size).toBe(2);
  const outbox = await db.outboxEvent.findMany({
    where: { matchId: id, publishedAt: null },
    orderBy: { id: "asc" },
  });
  expect(outbox.map((o) => event.parse(o.payload).type)).toEqual([
    "match_start",
    ...Array(8).fill("ball"),
    "innings_end",
    "ball",
    "innings_end",
    "match_end",
    "match_start",
    "ball",
  ]);
  const path = "/api/matches/" + id;
  const all = await api.get(path + "/balls?since=0").expect(200);
  expect(all.body.balls.map((b: { seq: number }) => b.seq)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  ]);
  expect(
    outbox.filter((o) => o.eventKey.endsWith(":ball")).map((o) => o.payload),
  ).toEqual(all.body.balls);
  expect(all.body.balls[0].delivery).toBe("WIDE");
  expect(all.body.balls[1].delivery).toBe("NO_BALL");
  for (const suffix of ["", "?since=0"])
    await api.get(path + "/balls" + suffix).expect(200, all.body);
  await api
    .get(path + "/balls?since=8")
    .expect(200, { balls: all.body.balls.slice(8) });
  for (const cursor of ["10", "11", "9999999999"])
    await api.get(path + "/balls?since=" + cursor).expect(200, { balls: [] });
  const snap = await api.get(path).expect(200);
  expect(snap.body).toMatchObject({
    lastSeq: 10,
    score: all.body.balls[9].score,
    gameId: all.body.balls[9].gameId,
  });
  const card = await api.get(path + "/scorecard").expect(200);
  expect(card.body).toEqual({
    ...snap.body,
    periods: (await compare(snap.body.gameId)).innings,
  });
  const games = await api.get(path + "/games").expect(200);
  expect(games.body.games.map((g: { firstSeq: number }) => g.firstSeq)).toEqual(
    [10, 1],
  );
}, 30000);
test("reject malformed cursors and missing channels", async () => {
  for (const c of ["-1", "1.2", "abc", "", "1&since=2"])
    await api.get("/api/matches/demo/balls?since=" + c).expect(400);
  for (const suffix of ["", "/scorecard", "/balls", "/games"])
    await api.get("/api/matches/missing" + suffix).expect(404);
  await api.post("/api/matches/demo/simulate").expect(404);
});
test("full database-backed game, deterministic continuation, post-commit recovery and latency", async () => {
  const id = await channel();
  const samples: number[] = [];
  let state: GameState | undefined;
  let finished = false;
  do {
    const start = performance.now();
    const r = await advance(db, id);
    samples.push(performance.now() - start);
    if (state) {
      const b = await db.ball.findUniqueOrThrow({
        where: { matchId_seq: { matchId: id, seq: r.frame.seq } },
      });
      expect(b.input).toEqual(generateDelivery(state));
      state = undefined;
    }
    if (r.frame.seq === 10 || r.gameEnd || r.inningsEnd)
      state = await compare(r.frame.gameId);
    finished = r.gameEnd;
    if (samples.length > 500) throw Error("Too many balls");
  } while (!finished);
  const next = await advance(db, id);
  expect(next.started).toBe(true);
  const rows = await db.ball.findMany({
    where: { matchId: id },
    orderBy: { seq: "asc" },
  });
  const gaps = rows.filter((b, i) => b.seq !== i + 1).length;
  const duplicates = rows.length - new Set(rows.map((b) => b.seq)).size;
  expect(gaps + duplicates).toBe(0);
  const pending = await db.outboxEvent.count({
    where: { matchId: id, publishedAt: null, eventKey: { endsWith: ":ball" } },
  });
  expect(pending).toEqual(rows.length);
  samples.sort((a, b) => a - b);
  const p = (q: number) => samples[Math.ceil(q * samples.length) - 1];
  console.log(
    JSON.stringify({
      transactions: samples.length,
      mean: samples.reduce((a, b) => a + b) / samples.length,
      p50: p(0.5),
      p95: p(0.95),
      p99: p(0.99),
      gaps,
      duplicates,
      pending,
    }),
  );
}, 120000);

test("ambiguous publish repeats a committed batch and acknowledged keys drain once", async () => {
  const { dispatch } = await import("../realtime/outbox");
  const id = await channel();
  await advance(db, id);
  const batches: string[] = [];
  const sender = {
    publish: async (_channel: string, msg: string) => {
      batches.push(msg);
      if (batches.length === 1) throw Error("Lost acknowledgement after send");
      return 1;
    },
  };
  expect(await dispatch(sender, id, id)).toBe(-1);
  expect(await dispatch(sender, id, id)).toBe(2);
  expect(await dispatch(sender, id, id)).toBe(0);
  expect(batches).toEqual([batches[0], batches[0]]);
  expect(
    JSON.parse(batches[0]).map((x: { eventKey: string }) => x.eventKey),
  ).toEqual(["1:match_start", "1:ball"]);
  const checkpoint = (
    await api.get("/api/matches/" + id + "/centre").expect(200)
  ).body;
  expect(checkpoint.recent[0].seq).toBe(checkpoint.lastSeq);
  expect(checkpoint).not.toHaveProperty("seed");
  expect((await api.get("/api/history?before=0").expect(200)).body).toEqual({
    games: [],
    next: null,
  });
  await api.get("/api/history?before=-1").expect(400);
  await api.get("/api/history/" + checkpoint.gameId).expect(404);
});
