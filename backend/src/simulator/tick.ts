import { randomInt } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  applyDelivery,
  createGame,
  generateDelivery,
  type DeliveryInput,
  type GameState,
  type InningsState,
} from "@kb/cricket-engine";
import { recordedBall, type MatchEvent } from "@kb/shared";

export type Timing = { delivery: number; innings: number; game: number };
export const standard: Timing = { delivery: 2500, innings: 2500, game: 2500 };
export function restore(
  state: Prisma.JsonValue,
  firstSeq: number | null,
  lastSeq: number,
) {
  const game = state as GameState | null;
  if (
    !game ||
    game.version !== 1 ||
    !firstSeq ||
    game.deliveries + firstSeq - 1 !== lastSeq
  )
    throw Error("Invalid checkpoint or stream position");
  return game;
}
async function newGame(
  tx: Prisma.TransactionClient,
  matchId: string,
  firstSeq: number,
) {
  const { home, away, maxLegalBalls } = await tx.match.findUniqueOrThrow({
    where: { id: matchId },
    include: {
      home: { include: { players: true } },
      away: { include: { players: true } },
    },
  });
  function squad(team: typeof home) {
    return {
      id: team.id,
      players: team.players
        .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))
        .map(({ id, skill, name }) => ({ id, skill, name })),
    };
  }
  const state = createGame({
    teams: [squad(away), squad(home)],
    maxLegalBalls,
    seed: randomInt(2 ** 32),
  });
  const { id } = await tx.game.create({
    data: { matchId, firstSeq, status: "LIVE" },
  });
  return { state, id };
}
async function savePeriod(
  tx: Prisma.TransactionClient,
  matchId: string,
  gameId: string,
  s: InningsState,
) {
  const key = { matchId, gameId, number: s.number };
  const values = {
    teamId: s.teamId,
    status: s.finished ? ("FINISHED" as const) : ("LIVE" as const),
    runs: s.runs,
    wickets: s.wickets,
    legalBalls: s.legalBalls,
    target: s.target,
  };
  await tx.innings.upsert({
    where: { matchId_gameId_number: key },
    create: { ...key, ...values },
    update: values,
  });
}
// Both the eligibility check and the next deadline belong to the same locked transaction.
export async function tick(
  client: PrismaClient,
  matchId: string,
  timing: Timing = standard,
  scripted?: DeliveryInput,
) {
  return client.$transaction(
    async (tx) => {
      const [row] = await tx.$queryRaw<
        { lastSeq: number }[]
      >`SELECT "lastSeq" FROM "Match" WHERE id=${matchId} FOR UPDATE`;
      if (!row) throw Error("Missing match");
      const [{ wait }] = await tx.$queryRaw<
        { wait: number }[]
      >`SELECT COALESCE(ceil(extract(epoch FROM ("nextDeliveryAt"-clock_timestamp()))*1000),0)::float8 AS wait FROM "Match" WHERE id=${matchId}`;
      if (wait > 0) return { kind: "waiting" as const, delay: wait };
      const seq = row.lastSeq + 1;
      const active = await tx.game.findFirst({
        where: { matchId, status: "LIVE" },
      });
      const { id: gameId, state: before } = active
        ? {
            id: active.id,
            state: restore(active.state, active.firstSeq, row.lastSeq),
          }
        : await newGame(tx, matchId, seq);
      const input = scripted ?? generateDelivery(before);
      const { state, event } = applyDelivery(before, input);
      const s = state.innings[event.innings - 1];
      await savePeriod(tx, matchId, gameId, s);
      if (s.finished && !state.result)
        await savePeriod(tx, matchId, gameId, state.innings[1]);
      const ids = { matchId, gameId };
      const frame = recordedBall.parse({
        ...ids,
        type: "ball",
        seq,
        ...event,
        isWicket: !!event.dismissal,
      });
      const { score, ...fields } = event;
      const { completed, ...details } = fields;
      await tx.ball.create({
        data: {
          ...ids,
          seq,
          ...details,
          dismissedId: event.dismissal ? event.batterId : null,
          crossed: completed % 2 === 1,
          input,
          event: frame,
        },
      });
      await tx.game.update({
        where: { id: gameId },
        data: { state, status: state.result ? "FINISHED" : "LIVE" },
      });
      const events: MatchEvent[] = [];
      if (!active) events.push({ ...ids, type: "match_start" });
      events.push(frame);
      if (s.finished)
        events.push({
          ...ids,
          type: "innings_end",
          innings: frame.innings,
          score,
        });
      if (state.result) {
        const { winner, by, margin } = state.result;
        events.push({
          ...ids,
          type: "match_end",
          result: winner ? winner + " by " + margin + " " + by : "Tie",
        });
      }
      await tx.outboxEvent.createMany({
        data: events.map((payload) => ({
          matchId,
          eventKey: seq + ":" + payload.type,
          payload,
        })),
      });
      const delay = state.result
        ? timing.game
        : s.finished
          ? timing.innings
          : timing.delivery;
      await tx.$executeRaw`UPDATE "Match" SET "status"='LIVE',"intervalMs"=${timing.delivery},"nextDeliveryAt"=clock_timestamp()+(${delay} * interval '1 millisecond') WHERE id=${matchId}`;
      return {
        kind: "committed" as const,
        delay,
        frame,
        driftMs: -wait,
        started: !active,
        inningsEnd: s.finished,
        gameEnd: !!state.result,
      };
    },
    { isolationLevel: "ReadCommitted", timeout: 5000 },
  );
}
