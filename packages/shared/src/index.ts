import { z } from "zod";
const id = z.string().min(1);
const team = z.object({ id, name: id });
const status = z.enum(["SCHEDULED", "LIVE", "FINISHED"]);
export const matches = z.object({
  matches: z.array(
    z.object({
      id,
      home: team,
      away: team,
      lastSeq: z.int().nonnegative(),
      status,
      maxLegalBalls: z.int().positive(),
      intervalMs: z.int().positive(),
    }),
  ),
});
export type MatchList = z.infer<typeof matches>;
export const buckets = ["0-5", "6-10", "11+"] as const;
const stream = z.object({ matchId: id });
const game = stream.extend({ gameId: id });
const innings = game.extend({ innings: z.union([z.literal(1), z.literal(2)]) });
const seq = z.int().positive();
const count = z.int().nonnegative();
const score = z.object({
  runs: count,
  wickets: count.max(10),
  legalBalls: count,
});
export const ball = innings.extend({
  type: z.literal("ball"),
  seq,
  delivery: z.enum(["LEGAL", "WIDE", "NO_BALL"]),
  batterId: id,
  bowlerId: id,
  batRuns: count,
  extras: count,
  isWicket: z.boolean(),
  score,
});
export const event = z.discriminatedUnion("type", [
  ball,
  stream.extend({ type: z.literal("commentary"), seq, text: id }),
  stream.extend({ type: z.literal("chat"), id, name: id, text: id }),
  game.extend({
    type: z.literal("leaderboard"),
    rows: z.array(z.object({ userId: id, name: id, points: count })),
  }),
  innings.extend({
    type: z.literal("prediction_result"),
    over: seq,
    bucket: z.enum(buckets),
    points: z.union([z.literal(0), z.literal(3), z.literal(10)]),
  }),
  innings.extend({ type: z.literal("innings_end"), score }),
  game.extend({ type: z.literal("match_start") }),
  game.extend({ type: z.literal("match_end"), result: id }),
  innings.extend({
    type: z.literal("summary"),
    highlights: z.array(id).length(3),
  }),
]);
export type MatchEvent = z.infer<typeof event>;
export type { GameState, InningsState, MatchResult } from "@kb/cricket-engine";
import type { InningsState, MatchResult } from "@kb/cricket-engine";
export const recordedBall = ball.extend({
  partnerId: id,
  legalBallsBefore: count,
  completed: count,
  dismissal: z.enum(["BOWLED", "CAUGHT"]).nullable(),
  extraDetails: z.object({
    wides: count,
    noBalls: count,
    byes: count,
    legByes: count,
  }),
});
export type Replay = { balls: z.infer<typeof recordedBall>[] };
export type Snapshot = {
  matchId: string;
  lastSeq: number;
  gameId: string | null;
  status: "SCHEDULED" | "LIVE" | "FINISHED";
  innings: number | null;
  score: z.infer<typeof score> | null;
  result: MatchResult | null;
};
export type Scorecard = Snapshot & { periods: InningsState[] };
export type Fixture = {
  id: string;
  name: string;
  teams: { name: string; code: string | null }[];
  competition: string | null;
  venue: string | null;
  start: string;
  format: string | null;
  status: string;
  phase: "Live" | "Completed" | "Upcoming" | "Unknown";
  scores: { inning: string; r: number; w: number | null; o: string | null }[];
};
export type Discovery = {
  matches: Fixture[];
  updatedAt: string | null;
  source: "network" | "cached" | "stale" | "unavailable";
  issue: "quota" | "disabled" | "unavailable" | null;
};
