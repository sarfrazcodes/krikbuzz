import { test, expect } from "vitest";
import { advance, type Centre } from "./stream";
import { dayKey } from "./dates";
import {
  createGame,
  generateDelivery,
  applyDelivery,
} from "@kb/cricket-engine";
import { recordedBall } from "@kb/shared";
test("Indian calendar switches dates at 18:30 UTC", () => {
  expect(dayKey(new Date("2026-12-31T18:29:59Z"))).toBe("2026-12-31");
  expect(dayKey(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
});
test("duplicate, out of order, inconsistent scores and replay through game rollover", () => {
  const squad = (id: string) => ({
    id,
    players: Array.from({ length: 11 }, (_, i) => ({
      id: id + i,
      name: "Player " + i,
      skill: "BOWLER",
    })),
  });
  const config = {
    teams: [squad("IND"), squad("AUS")],
    seed: 482,
    maxLegalBalls: 120,
  } satisfies Parameters<typeof createGame>[0];
  let game = createGame(config);
  let card: Centre = {
    matchId: "demo",
    gameId: "g0",
    innings: 1,
    status: "LIVE",
    lastSeq: 0,
    periods: game.innings,
    score: null,
    result: null,
    teams: config.teams,
    maxLegalBalls: 120,
    deliveries: 0,
    recent: [],
  };
  for (let i = 0; i < 2; i++) {
    game = createGame(config);
    while (!game.result) {
      const { state, event } = applyDelivery(game, generateDelivery(game));
      const frame = recordedBall.parse({
        ...event,
        seq: card.lastSeq + 1,
        isWicket: !!event.dismissal,
        gameId: "g" + i,
        matchId: "demo",
        type: "ball",
      });
      expect(() => advance(card, { ...frame, seq: frame.seq + 1 })).toThrow();
      expect(() =>
        advance(card, { ...frame, score: { ...frame.score, runs: 999 } }),
      ).toThrow();
      card = advance(card, { ...frame, replay: true });
      expect(advance(card, frame)).toBe(card);
      expect(card.periods).toEqual(state.innings);
      expect(card.recent.length).toBeLessThanOrEqual(48);
      game = state;
    }
  }
});
