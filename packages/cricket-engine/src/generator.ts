import type { GameState, DeliveryInput } from "./types";
// Configured simulation weights in outcome order. They are not observed statistics.
const outcomes: DeliveryInput[] = [
  { kind: "BAT", runs: 0 },
  { kind: "BAT", runs: 1 },
  { kind: "BAT", runs: 2 },
  { kind: "BAT", runs: 3 },
  { kind: "BAT", runs: 4 },
  { kind: "BAT", runs: 6 },
  { kind: "WICKET", dismissal: "CAUGHT" },
  { kind: "WICKET", dismissal: "BOWLED" },
  { kind: "WIDE", completed: 0 },
  { kind: "NO_BALL", runs: 0 },
  { kind: "BYE", completed: 1 },
  { kind: "LEG_BYE", completed: 1 },
];
export const weights = {
  powerplay: [35, 30, 7, 1, 14, 5, 3, 1.5, 2, 1, 0.2, 0.3],
  middle: [27, 42, 10, 1, 8, 4, 3, 1.5, 2, 1, 0.2, 0.3],
  death: [22, 31, 11, 1, 12, 10, 5, 3, 3, 1, 0.4, 0.6],
};
export const phase = (balls: number) =>
  balls < 36 ? "powerplay" : balls < 90 ? "middle" : "death";
export function distribution(game: GameState, profile = weights) {
  const s = game.innings.at(-1)!;
  const w = [...profile[phase(s.legalBalls)]];
  if (
    w.length !== outcomes.length ||
    w.some((v) => !Number.isFinite(v) || v < 0)
  )
    throw Error("Invalid weights");
  const tail = s.batting[s.striker].skill === "BOWLER";
  const pressure = (s.requiredRunRate ?? 0) > 10;
  const boundary =
    (tail ? 0.65 : 1) *
    (pressure ? 1.25 : 1) *
    (s.wickets >= 8 ? 0.8 : 1) *
    (s.freeHit ? 1.6 : 1);
  const risk =
    (s.bowling[s.bowler].skill === "BOWLER" ? 1.12 : 1) * (pressure ? 1.15 : 1);
  w[4] *= boundary;
  w[5] *= boundary;
  w[6] *= s.freeHit ? 0 : risk;
  w[7] *= s.freeHit ? 0 : risk;
  const total = w.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(total) || total <= 0)
    throw Error("No possible delivery");
  return w.map((v) => v / total);
}
// Counter-based Mulberry32. One draw per persisted delivery, including extras.
function draw(seed: number, index: number) {
  let t = (seed + Math.imul(index + 1, 0x6d2b79f5)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function generateDelivery(
  game: GameState,
  rng?: () => number,
  profile = weights,
): DeliveryInput {
  let n = rng ? rng() : draw(game.config.seed, game.deliveries);
  if (!(n >= 0 && n < 1)) throw Error("Invalid random draw");
  const probabilities = distribution(game, profile);
  for (const [i, p] of probabilities.entries()) {
    n -= p;
    if (n < 0) return { ...outcomes[i] };
  }
  return { ...outcomes[probabilities.findLastIndex((p) => p > 0)] };
}
