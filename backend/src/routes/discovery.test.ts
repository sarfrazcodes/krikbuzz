import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import { afterAll, beforeAll, expect, test } from "vitest";
import request from "supertest";
import { cricketData } from "./discovery";
import { createApp } from "../app";
const redis = createClient({
  url: process.env.REDIS_URL,
  socket: { reconnectStrategy: false },
});
const settings = {
  CRICKET_API_KEY: "private-test-marker",
  CRICKET_REFRESH_INTERVAL_SECONDS: 1200,
  CRICKET_DAILY_REQUEST_BUDGET: 100,
};
const item = {
  id: "ext-1",
  name: "A vs B",
  teams: ["A", "B"],
  dateTimeGMT: "2026-02-03T20:10:00",
  matchType: "t20",
  status: "In progress",
  score: [{ inning: "A Inning 1", r: 20, w: 0, o: 2.3 }],
};
beforeAll(async () => {
  await redis.connect();
});
afterAll(() => {
  if (redis.isOpen) redis.destroy();
});
test("coordinated refresh, normalized detail, secret isolation and stale quota fallback", async () => {
  const ns = randomUUID();
  const calls: string[] = [];
  const upstream: typeof fetch = async (url) => {
    const u = new URL(String(url));
    calls.push(u.pathname);
    expect(u.searchParams.get("apikey")).toBe(settings.CRICKET_API_KEY);
    return Response.json({
      status: "success",
      apikey: settings.CRICKET_API_KEY,
      data: u.pathname.endsWith("match_info")
        ? { ...item, venue: "Ground" }
        : [item],
    });
  };
  const a = cricketData(redis, settings, upstream, ns);
  const b = cricketData(redis, settings, upstream, ns);
  const [one, two] = await Promise.all([a.get(), b.get()]);
  expect(calls.sort()).toEqual(["/v1/currentMatches", "/v1/matches"]);
  expect(one.matches).toHaveLength(1);
  expect(two.matches).toEqual(one.matches);
  expect(one.matches[0]).toMatchObject({
    phase: "Live",
    format: "T20",
    start: "2026-02-03T20:10:00.000Z",
    scores: [{ r: 20, w: 0, o: "2.3", inning: "A Inning 1" }],
  });
  const api = request(createApp("http://localhost", async () => "PONG", a));
  const path = "/api/discovery/matches";
  expect((await api.get(path).expect(200)).body.source).toBe("cached");
  await api.get(path + "/demo").expect(400);
  await api.get(path + "/missing").expect(404);
  const detail = await api.get(path + "/ext-1").expect(200);
  expect(detail.text).not.toContain(settings.CRICKET_API_KEY);
  expect(detail.body.matches[0].venue).toBe("Ground");
  expect(calls.length).toBe(3);
  const old = "2020-01-01T00:00:00Z";
  await redis.set(ns + ":list", JSON.stringify({ ...one, updatedAt: old }), {
    EX: 60,
  });
  expect(
    await cricketData(
      redis,
      settings,
      async () => new Response("", { status: 429 }),
      ns,
    ).get(),
  ).toMatchObject({
    issue: "quota",
    source: "stale",
    updatedAt: old,
    matches: one.matches,
  });
});
test("no key, invalid schema, echoed secrets and timeout fail closed", async () => {
  const fail = async () => {
    throw Error("timeout");
  };
  const empty = await cricketData(
    redis,
    { ...settings, CRICKET_API_KEY: "" },
    fail,
    randomUUID(),
  ).get();
  expect(empty.issue).toBe("disabled");
  for (const transport of [
    fail,
    async () => Response.json({ status: "success", data: [{}] }),
    async () =>
      Response.json({
        status: "success",
        data: [{ ...item, status: settings.CRICKET_API_KEY }],
      }),
  ]) {
    expect(
      await cricketData(redis, settings, transport, randomUUID()).get(),
    ).toMatchObject({
      source: "unavailable",
      issue: "unavailable",
      matches: [],
    });
  }
});
test("each page and detail uses the same atomic daily budget", async () => {
  let calls = 0;
  const provider = cricketData(
    redis,
    { ...settings, CRICKET_DAILY_REQUEST_BUDGET: 2 },
    async () => {
      calls++;
      return Response.json({ status: "success", data: [item] });
    },
    randomUUID(),
  );
  expect((await provider.get()).matches).toHaveLength(1);
  expect((await provider.get(item.id)).issue).toBe("quota");
  expect(calls).toBe(2);
});
