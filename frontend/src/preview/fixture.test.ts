import { test, expect } from "vitest";
import { fixture, australia, script, total } from "./fixture";
test("fixture totals and legal delivery counts agree through playback", () => {
  expect(australia.reduce((n, p) => n + p.runs, 6)).toBe(182);
  expect(australia.reduce((n, p) => n + p.balls, 0)).toBe(120);
  for (let i = 0; i <= script.length; i++) {
    const m = fixture(script.slice(0, i));
    expect(m.players.reduce((n, p) => n + p.runs, m.extras)).toBe(m.runs);
    expect(m.players.reduce((n, p) => n + p.balls, 0)).toBe(m.balls);
  }
  expect(total(fixture(script).lastOver)).toBe(9);
});
test("illegal deliveries keep four legal positions open", () => {
  expect(fixture(["Wd", "Nb"])).toMatchObject({
    runs: 158,
    balls: 98,
    extras: 7,
    over: "16.2",
  });
});
