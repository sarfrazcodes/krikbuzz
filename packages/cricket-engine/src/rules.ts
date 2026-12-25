import type {
  DeliveryInput,
  DeliveryOutcome,
  Extras,
  InningsState,
  GameState,
  MatchResult,
  MatchConfig,
  DeliveryEvent,
} from "./types";
export function overs(legalBalls: number) {
  if (!Number.isSafeInteger(legalBalls) || legalBalls < 0)
    throw new RangeError("Expected a legal delivery count");
  return Math.floor(legalBalls / 6) + "." + (legalBalls % 6);
}
function rate(n: number, d: number) {
  return d === 0 ? 0 : Math.round((n * 100) / d) / 100;
}
export const strikeRate = (runs: number, balls: number) =>
  rate(runs * 100, balls);
export const runRate = (runs: number, balls: number) => rate(runs * 6, balls);
export const economy = runRate;
export const requiredRunRate = (required: number, left: number) =>
  left === 0 && required > 0 ? null : runRate(required, left);
const emptyExtras = (): Extras => ({
  wides: 0,
  noBalls: 0,
  byes: 0,
  legByes: 0,
});
export function startInnings(
  config: MatchConfig,
  target: number | null,
): InningsState {
  const index = target === null ? 0 : 1;
  const team = config.teams[index];
  return {
    number: index + 1,
    teamId: team.id,
    target,
    required: target,
    remaining: config.maxLegalBalls,
    requiredRunRate:
      target === null ? null : requiredRunRate(target, config.maxLegalBalls),
    runs: 0,
    legalBalls: 0,
    illegalBalls: 0,
    overs: "0.0",
    wickets: 0,
    runRate: 0,
    extras: emptyExtras(),
    batting: team.players.map((p, i) => ({
      ...p,
      order: i + 1,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      out: null,
    })),
    bowling: config.teams[1 - index].players
      .filter((p) => ["BOWLER", "ALL_ROUNDER"].includes(p.skill))
      .map((p) => ({
        ...p,
        legalBalls: 0,
        overs: "0.0",
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        maidens: 0,
      })),
    striker: 0,
    partner: 1,
    bowler: 0,
    freeHit: false,
    partnership: { runs: 0, balls: 0 },
    falls: [],
    summaries: [],
    finished: false,
  };
}
export function createGame(config: MatchConfig): GameState {
  if (
    !Number.isInteger(config.maxLegalBalls) ||
    config.maxLegalBalls < 6 ||
    config.maxLegalBalls > 120 ||
    config.maxLegalBalls % 6 ||
    !Number.isSafeInteger(config.seed)
  )
    throw Error("Invalid match settings");
  const [a, b] = config.teams;
  if (
    a.id === b.id ||
    new Set([...a.players, ...b.players].map((p) => p.id)).size !== 22 ||
    config.teams.some(
      (t) =>
        t.players.length !== 11 ||
        t.players.filter((p) => ["BOWLER", "ALL_ROUNDER"].includes(p.skill))
          .length < 5,
    )
  )
    throw Error("Invalid squads");
  return {
    version: 1,
    config,
    deliveries: 0,
    innings: [startInnings(config, null)],
    result: null,
  };
}
export function calculateMatchResult(
  first: InningsState,
  second: InningsState,
): MatchResult | null {
  if (!second.finished) return null;
  if (second.runs > first.runs)
    return {
      winner: second.teamId,
      by: "wickets",
      margin: 10 - second.wickets,
    };
  if (second.runs === first.runs) return { winner: null, by: "tie", margin: 0 };
  return { winner: first.teamId, by: "runs", margin: first.runs - second.runs };
}
export function resolve(
  input: DeliveryInput,
  s: InningsState,
): DeliveryOutcome {
  const extraDetails = emptyExtras();
  let batRuns = 0,
    completed = 0;
  const delivery =
    input.kind === "WIDE" || input.kind === "NO_BALL" ? input.kind : "LEGAL";
  const dismissal = input.kind === "WICKET" ? input.dismissal : null;
  if (input.kind === "WICKET") {
    if (s.freeHit || !["BOWLED", "CAUGHT"].includes(input.dismissal))
      throw Error("Invalid dismissal");
  } else if ("completed" in input) {
    if (
      !Number.isInteger(input.completed) ||
      input.completed < Number(input.kind !== "WIDE") ||
      input.completed > 3
    )
      throw Error("Invalid completed runs");
    const penalty = Number(input.kind === "WIDE");
    completed = Math.min(input.completed, (s.required ?? 4) - penalty);
    if (input.kind === "WIDE") extraDetails.wides = 1 + completed;
    else if (input.kind === "BYE") extraDetails.byes = completed;
    else if (input.kind === "LEG_BYE") extraDetails.legByes = completed;
    else throw Error("Invalid extra");
  } else {
    if (
      ![0, 1, 2, 3, 4, 6].includes(input.runs) ||
      !["BAT", "NO_BALL"].includes(input.kind)
    )
      throw Error("Invalid bat runs");
    extraDetails.noBalls = Number(delivery === "NO_BALL");
    const needed = (s.required ?? 7) - extraDetails.noBalls;
    // A winning penalty ends play before any bat runs. Boundaries otherwise count in full.
    if (input.runs >= 4) batRuns = needed > 0 ? input.runs : 0;
    else batRuns = completed = Math.min(input.runs, needed);
  }
  return {
    delivery,
    batRuns,
    completed,
    extraDetails,
    dismissal,
    extras:
      extraDetails.byes +
      extraDetails.legByes +
      extraDetails.wides +
      extraDetails.noBalls,
  };
}
export function applyDelivery(
  game: GameState,
  input: DeliveryInput,
): { state: GameState; event: DeliveryEvent } {
  const prior = game.innings.at(-1)!;
  if (prior.finished || game.result) throw Error("Game complete");
  const o = resolve(input, prior);
  const legal = Number(o.delivery === "LEGAL"),
    out = Number(!!o.dismissal);
  const runs = o.batRuns + o.extras,
    conceded = o.batRuns + o.extraDetails.wides + o.extraDetails.noBalls;
  // Copy only the rows touched by this transition.
  const s = {
    ...prior,
    batting: prior.batting.slice(),
    bowling: prior.bowling.slice(),
    summaries: prior.summaries.slice(),
    extras: { ...prior.extras },
  };
  const bat = { ...s.batting[s.striker] },
    bowl = { ...s.bowling[s.bowler] };
  s.batting[s.striker] = bat;
  s.bowling[s.bowler] = bowl;
  s.legalBalls += legal;
  s.illegalBalls += 1 - legal;
  s.remaining -= legal;
  s.runs += runs;
  s.wickets += out;
  for (const k of Object.keys(s.extras) as (keyof Extras)[])
    s.extras[k] += o.extraDetails[k];
  s.overs = overs(s.legalBalls);
  s.runRate = runRate(s.runs, s.legalBalls);
  if (s.target !== null) {
    s.required = Math.max(0, s.target - s.runs);
    s.requiredRunRate = requiredRunRate(s.required, s.remaining);
  }
  s.finished = s.wickets === 10 || !s.remaining || s.required === 0;
  s.freeHit =
    !s.finished && !legal && (prior.freeHit || o.delivery === "NO_BALL");
  bat.balls += Number(o.delivery !== "WIDE");
  bat.runs += o.batRuns;
  bat.fours += Number(o.batRuns === 4);
  bat.sixes += Number(o.batRuns === 6);
  bat.strikeRate = strikeRate(bat.runs, bat.balls);
  bowl.legalBalls += legal;
  bowl.overs = overs(bowl.legalBalls);
  bowl.runs += conceded;
  bowl.wickets += out;
  bowl.wides += o.extraDetails.wides;
  bowl.noBalls += o.extraDetails.noBalls;
  bowl.economy = economy(bowl.runs, bowl.legalBalls);
  const index = Math.floor(prior.legalBalls / 6);
  const summary = {
    ...(s.summaries[index] ?? {
      number: index + 1,
      bowlerId: bowl.id,
      runs: 0,
      conceded: 0,
      wickets: 0,
      legalBalls: 0,
    }),
  };
  s.summaries[index] = summary;
  summary.runs += runs;
  summary.wickets += out;
  summary.legalBalls += legal;
  summary.conceded += conceded;
  if (o.dismissal) {
    bat.out = { kind: o.dismissal, bowlerId: bowl.id };
    s.falls = [
      ...s.falls,
      { batterId: bat.id, runs: s.runs, legalBalls: s.legalBalls },
    ];
    s.partnership = { runs: 0, balls: 0 };
    if (!s.finished) s.striker = s.wickets + 1;
  } else {
    s.partnership = {
      runs: s.partnership.runs + runs,
      balls: s.partnership.balls + legal,
    };
    if (o.completed % 2) [s.striker, s.partner] = [s.partner, s.striker];
  }
  if (summary.legalBalls === 6) {
    if (!summary.conceded) bowl.maidens++;
    if (!s.finished) {
      [s.striker, s.partner] = [s.partner, s.striker];
      s.bowler = (s.bowler + 1) % s.bowling.length;
    }
  }
  const innings = [...game.innings.slice(0, -1), s];
  if (s.finished && s.number === 1)
    innings.push(startInnings(game.config, s.runs + 1));
  const result = s.number === 2 ? calculateMatchResult(innings[0], s) : null;
  return {
    state: { ...game, deliveries: game.deliveries + 1, innings, result },
    event: {
      ...o,
      innings: s.number,
      batterId: bat.id,
      partnerId: prior.batting[prior.partner].id,
      bowlerId: bowl.id,
      legalBallsBefore: prior.legalBalls,
      score: { runs: s.runs, wickets: s.wickets, legalBalls: s.legalBalls },
    },
  };
}
export function reconstructGameState(
  config: MatchConfig,
  inputs: DeliveryInput[],
) {
  return inputs.reduce(
    (state, input) => applyDelivery(state, input).state,
    createGame(config),
  );
}
