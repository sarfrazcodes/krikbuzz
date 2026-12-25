import { test } from "vitest";
import { deepStrictEqual } from "node:assert";
import {
  applyDelivery,
  createGame,
  generateDelivery,
  reconstructGameState,
  type DeliveryInput,
} from "./index";
import { scenario } from "./scenarios";
test("1000 seeded games satisfy transition invariants and replay", () => {
  let deliveries = 0,
    first = 0,
    wickets = 0,
    extras = 0,
    chases = 0,
    ties = 0,
    engineMs = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const config = scenario(seed);
    let game = createGame(config);
    const log: DeliveryInput[] = [];
    try {
      while (!game.result) {
        const prior = game.innings.at(-1)!;
        const start = performance.now();
        const input = generateDelivery(game);
        const { state, event } = applyDelivery(game, input);
        engineMs += performance.now() - start;
        log.push(input);
        const s = state.innings[event.innings - 1];
        if (
          prior.finished ||
          prior.batting[prior.striker].out ||
          prior.batting[prior.partner].out ||
          prior.striker === prior.partner ||
          s.wickets > 10 ||
          s.legalBalls > 120 ||
          s.runs < prior.runs ||
          s.runs !==
            s.batting.reduce((n, p) => n + p.runs, 0) +
              Object.values(s.extras).reduce((a, b) => a + b, 0) ||
          s.wickets !== s.batting.filter((p) => p.out).length ||
          s.wickets !== s.bowling.reduce((n, p) => n + p.wickets, 0) ||
          s.runs !==
            s.bowling.reduce((n, p) => n + p.runs, 0) +
              s.extras.byes +
              s.extras.legByes ||
          s.bowling.some(
            (b) => b.legalBalls > 24 || !Number.isFinite(b.economy),
          ) ||
          s.batting.some((b) => !Number.isFinite(b.strikeRate)) ||
          s.summaries.some(
            (o, i) => o.bowlerId === s.summaries[i - 1]?.bowlerId,
          ) ||
          !Number.isFinite(s.runRate) ||
          !Number.isFinite(s.requiredRunRate ?? 0) ||
          s.finished !==
            (s.remaining === 0 || s.wickets === 10 || s.required === 0) ||
          (s.required === 0 && !state.result) ||
          log.length > 500
        )
          throw Error("Transition invariant");
        deliveries++;
        extras += event.extras;
        wickets += Number(!!event.dismissal);
        game = state;
      }
      first += game.innings[0].runs;
      chases += Number(game.result.by === "wickets");
      ties += Number(game.result.by === "tie");
      deepStrictEqual(reconstructGameState(config, log), game);
    } catch (error) {
      throw Error("seed " + seed + " after " + log.length + " inputs", {
        cause: error,
      });
    }
  }
  console.log(
    JSON.stringify({
      games: 1000,
      deliveries,
      meanFirst: first / 1000,
      wickets,
      extras,
      chases,
      ties,
      engineMs,
      meanUs: (1000 * engineMs) / deliveries,
    }),
  );
}, 120000);
