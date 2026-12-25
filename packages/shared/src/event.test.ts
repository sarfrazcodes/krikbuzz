import { test, expect } from "vitest";
import { event } from "./index";
test("public ball requires positive integral sequence", () => {
  const data = {
    matchId: "demo",
    gameId: "one",
    innings: 1,
    type: "ball",
    delivery: "LEGAL",
    batterId: "a",
    bowlerId: "b",
    batRuns: 1,
    extras: 0,
    isWicket: false,
    score: { legalBalls: 1, runs: 1, wickets: 0 },
  };
  expect(event.safeParse({ ...data, seq: 1 }).success).toBe(true);
  for (const seq of [0, -1, 1.5, undefined, "1"])
    expect(event.safeParse({ ...data, seq }).success).toBe(false);
});
