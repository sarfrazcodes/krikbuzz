import { test, expect } from "vitest";
import request from "supertest";
import { createApp, environment } from "./app";
const app = request(createApp("http://localhost:5173", async () => "PONG"));
test("health and request ID", async () => {
  await app
    .get("/api/health")
    .expect(200, { status: "ok" })
    .expect("X-Request-Id", /.+/);
});
test("real demo match", async () => {
  const { body } = await app.get("/api/matches").expect(200);
  expect(body.matches).toContainEqual(
    expect.objectContaining({
      id: "demo",
      home: { id: "IND", name: "India" },
      away: { id: "AUS", name: "Australia" },
    }),
  );
});
test("does not simulate auth", async () => {
  await app.post("/api/auth/signup").expect(404);
});
test("rejects incorrect configuration", () => {
  for (const fields of [
    { PORT: "0" },
    { DELIVERY_MS: "0" },
    { INNINGS_DELAY_MS: "3001" },
    { GAME_DELAY_MS: "abc" },
    { DATABASE_URL: "file://test" },
    { REDIS_URL: "" },
    { WEB_ORIGIN: "*" },
  ])
    expect(environment.safeParse({ ...process.env, ...fields }).success).toBe(
      false,
    );
});
test("readiness reports a Redis outage separately from liveness", async () => {
  const api = request(
    createApp("http://localhost:5173", async () => {
      throw Error("offline");
    }),
  );
  await api.get("/api/ready").expect(503, { status: "unavailable" });
  await api.get("/api/health").expect(200, { status: "ok" });
});
