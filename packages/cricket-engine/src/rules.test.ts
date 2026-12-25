import { test, expect } from "vitest";
import {
  createGame,
  applyDelivery,
  reconstructGameState,
  runRate,
  requiredRunRate,
  generateDelivery,
  distribution,
  phase,
  weights,
  type DeliveryInput,
  type Runs,
} from "./index";
import { scenario } from "./scenarios";
const hit = (runs: Runs): DeliveryInput => ({ kind: "BAT", runs });
const dots = (n: number) => Array<DeliveryInput>(n).fill(hit(0));
const wicket: DeliveryInput = { kind: "WICKET", dismissal: "BOWLED" };
const wide: DeliveryInput = { kind: "WIDE", completed: 0 };
const nb: DeliveryInput = { kind: "NO_BALL", runs: 0 };
const play = (...inputs: DeliveryInput[]) =>
  reconstructGameState(scenario(), inputs);
const first = (...inputs: DeliveryInput[]) => play(...inputs).innings[0];

test("legal count, sixth-ball double rotation, bowler change and maidens", () => {
  expect(first(hit(1)).striker).toBe(1);
  expect(first(hit(2)).striker).toBe(0);
  expect(first(hit(3)).striker).toBe(1);
  expect(first(...dots(5), hit(1))).toMatchObject({
    overs: "1.0",
    striker: 0,
    bowler: 1,
  });
  expect(first(...dots(6)).bowling[0].maidens).toBe(1);
  expect(first(...dots(120)).bowling.map((b) => b.legalBalls)).toEqual([
    24, 24, 24, 24, 24,
  ]);
});
test("penalties, completed runs and extras have separate ledgers", () => {
  const s = first(wide, nb, { kind: "NO_BALL", runs: 3 });
  expect(s).toMatchObject({
    runs: 6,
    illegalBalls: 3,
    legalBalls: 0,
    striker: 1,
    freeHit: true,
  });
  expect(s.batting[0]).toMatchObject({ balls: 2, runs: 3, strikeRate: 150 });
  expect(s.bowling[0]).toMatchObject({
    runs: 6,
    economy: 0,
    wides: 1,
    noBalls: 2,
  });
  expect(first({ kind: "WIDE", completed: 1 })).toMatchObject({
    runs: 2,
    striker: 1,
  });
  const b = first(
    { kind: "BYE", completed: 1 },
    { kind: "LEG_BYE", completed: 2 },
  );
  expect(b.runs).toBe(3);
  expect(b.bowling[0].runs).toBe(0);
  expect(first(hit(4), hit(6)).batting[0]).toMatchObject({
    fours: 1,
    sixes: 1,
  });
});
test("free hit survives illegal deliveries, expires after legal ball", () => {
  expect(() => play(nb, wide, nb, wicket)).toThrow("dismissal");
  const s = first(nb, wide, hit(0), wicket);
  expect(s).toMatchObject({
    freeHit: false,
    wickets: 1,
    striker: 2,
    partner: 1,
    partnership: { runs: 0, balls: 0 },
  });
  expect(s.batting[0].out?.kind).toBe("BOWLED");
  expect(s.bowling[0].wickets).toBe(1);
  expect(first(...dots(5), wicket)).toMatchObject({ striker: 1, partner: 2 });
});
test("ten wickets start a chase and an extra can end it immediately", () => {
  const early = Array<DeliveryInput>(10).fill(wicket);
  const g = play(...early, wide);
  expect(g.innings[0]).toMatchObject({
    wickets: 10,
    finished: true,
    legalBalls: 10,
  });
  expect(g.innings[1]).toMatchObject({ target: 1, runs: 1, legalBalls: 0 });
  expect(g.result).toEqual({ winner: "B", by: "wickets", margin: 10 });
  expect(() => applyDelivery(g, wide)).toThrow("complete");
  expect(play(...early, { kind: "NO_BALL", runs: 6 }).innings[1].runs).toBe(1);
});
test("tie, run margin, early win and final legal ball chase", () => {
  expect(play(...dots(240)).result?.by).toBe("tie");
  expect(play(hit(4), ...dots(239)).result).toEqual({
    winner: "A",
    by: "runs",
    margin: 4,
  });
  expect(play(...dots(239), hit(1)).result?.winner).toBe("B");
  expect(play(hit(1), ...dots(119), hit(3)).innings[1]).toMatchObject({
    runs: 2,
    finished: true,
  });
});
test("rates are finite with explicit impossible rate", () => {
  expect(runRate(156, 98)).toBe(9.55);
  expect(requiredRunRate(27, 22)).toBe(7.36);
  expect(runRate(9, 0)).toBe(0);
  expect(requiredRunRate(1, 0)).toBeNull();
  expect(requiredRunRate(0, 0)).toBe(0);
});
test("squads, phase boundaries, normalized profiles and injected RNG", () => {
  const c = scenario();
  c.teams[0].players.pop();
  expect(() => createGame(c)).toThrow();
  expect([35, 36, 89, 90].map(phase)).toEqual([
    "powerplay",
    "middle",
    "middle",
    "death",
  ]);
  const game = play();
  expect(distribution(game).reduce((a, b) => a + b)).toBeCloseTo(1);
  expect(generateDelivery(game, () => 0)).toEqual(hit(0));
  expect(() => distribution(game, { ...weights, powerplay: [-1] })).toThrow();
  expect(() => generateDelivery(game, () => 1)).toThrow();
});
