import type { Express } from "express";
import { db } from "@kb/database";
import type { Replay, Scorecard, Snapshot } from "@kb/shared";
import { recordedBall } from "@kb/shared";
import { restore } from "../simulator/tick";
import { z } from "zod";

const cursor = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().nonnegative());
async function snapshot(matchId: string, full: boolean, centre = false) {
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
      if (centre && state && game) {
        const recent = await tx.ball.findMany({
          where: { matchId, gameId: game.id },
          orderBy: { seq: "desc" },
          take: 48,
          select: { event: true },
        });
        return {
          ...card,
          teams: state.config.teams,
          maxLegalBalls: state.config.maxLegalBalls,
          deliveries: state.deliveries,
          recent: recent.map((r) => r.event).reverse(),
        };
      }
      return full ? card : summary;
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export function registerReads(app: Express) {
  app.get("/api/history", async (req, res) => {
    const before = cursor.safeParse(req.query.before ?? "2147483647");
    if (!before.success || before.data > 2147483647)
      return res.status(400).json({ error: "Invalid history cursor" });
    const rows = await db.game.findMany({
      where: {
        matchId: "demo",
        status: "FINISHED",
        firstSeq: { lt: before.data },
      },
      orderBy: { firstSeq: "desc" },
      take: 11,
      select: {
        id: true,
        firstSeq: true,
        createdAt: true,
        state: true,
        innings: {
          orderBy: { number: "asc" },
          select: { teamId: true, runs: true, wickets: true, legalBalls: true },
        },
      },
    });
    const games = rows.slice(0, 10).map(({ state, ...g }) => ({
      ...g,
      result: (state as import("@kb/shared").GameState).result,
    }));
    res.json({ games, next: rows.length > 10 ? games.at(-1)?.firstSeq : null });
  });
  app.get("/api/history/:gameId", async (req, res) => {
    const game = await db.game.findFirst({
      where: {
        id: req.params.gameId,
        matchId: "demo",
        status: "FINISHED",
        firstSeq: { not: null },
      },
    });
    if (!game) return res.status(404).json({ error: "Unknown completed game" });
    const { result, innings } = game.state as import("@kb/shared").GameState;
    res.json({ id: game.id, createdAt: game.createdAt, result, innings });
  });
  const base = "/api/matches/:matchId";
  for (const suffix of ["", "/scorecard", "/centre"]) {
    app.get(base + suffix, async (req, res) => {
      const result = await snapshot(
        String(req.params.matchId),
        !!suffix,
        suffix === "/centre",
      );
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
