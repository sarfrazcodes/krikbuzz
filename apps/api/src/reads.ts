import type { Express } from "express";
import { db } from "@kb/database";
import type { Replay, Scorecard, Snapshot } from "@kb/shared";
import { recordedBall } from "@kb/shared";
import { restore } from "./tick";
import { z } from "zod";

const cursor = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().nonnegative());
async function snapshot(matchId: string, full: boolean) {
  // A single MVCC snapshot covers the stream cursor and the game checkpoint.
  return db.$transaction(
    async (tx) => {
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) return null;
      const game = await tx.game.findFirst({
        where: { matchId, firstSeq: { not: null } },
        orderBy: { firstSeq: "desc" },
      });
      const state = game
        ? restore(game.state, game.firstSeq, match.lastSeq)
        : null;
      const current = state?.innings.at(-1);
      const summary: Snapshot = {
        matchId,
        lastSeq: match.lastSeq,
        gameId: game?.id ?? null,
        status: game?.status ?? match.status,
        innings: current?.number ?? null,
        score: current
          ? {
              runs: current.runs,
              wickets: current.wickets,
              legalBalls: current.legalBalls,
            }
          : null,
        result: state?.result ?? null,
      };
      const card: Scorecard = { ...summary, periods: state?.innings ?? [] };
      return full ? card : summary;
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export function registerReads(app: Express) {
  const base = "/api/matches/:matchId";
  for (const suffix of ["", "/scorecard"]) {
    app.get(base + suffix, async (req, res) => {
      const result = await snapshot(String(req.params.matchId), !!suffix);
      if (!result) return res.status(404).json({ error: "Unknown match" });
      res.json(result);
    });
  }
  app.get("/api/matches/:matchId/games", async (req, res) => {
    const matchId = req.params.matchId;
    if (!(await db.match.findUnique({ where: { id: matchId } })))
      return res.status(404).json({ error: "Unknown match" });
    const games =
      await db.$queryRaw`SELECT id,status,"firstSeq","createdAt",state->'result' AS result FROM "Game" WHERE "matchId"=${matchId} AND "firstSeq" IS NOT NULL ORDER BY "firstSeq" DESC`;
    res.json({ games });
  });
  app.get("/api/matches/:matchId/balls", async (req, res) => {
    const matchId = req.params.matchId;
    const since = cursor.safeParse(req.query.since ?? "0");
    if (!since.success)
      return res
        .status(400)
        .json({ error: "Expected a nonnegative integer cursor" });
    const match = await db.match.findUnique({ where: { id: matchId } });
    if (!match) return res.status(404).json({ error: "Unknown match" });
    // Immutable rows allow the first read to define an inclusive high-water mark.
    const rows =
      since.data >= match.lastSeq
        ? []
        : await db.ball.findMany({
            where: { matchId, seq: { gt: since.data, lte: match.lastSeq } },
            select: { event: true },
            orderBy: { seq: "asc" },
          });
    const result: Replay = {
      balls: rows.map((row) => recordedBall.parse(row.event)),
    };
    res.json(result);
  });
}
