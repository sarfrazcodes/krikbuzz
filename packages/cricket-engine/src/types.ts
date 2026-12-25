export type Player = { id: string; name: string; skill: string };
export type Team = { id: string; players: Player[] };
export type MatchConfig = {
  teams: [Team, Team];
  maxLegalBalls: number;
  seed: number;
};
export type Runs = 0 | 1 | 2 | 3 | 4 | 6;
export type Wicket = "BOWLED" | "CAUGHT";
export type DeliveryInput =
  | { kind: "BAT" | "NO_BALL"; runs: Runs }
  | { kind: "WIDE" | "BYE" | "LEG_BYE"; completed: number }
  | { kind: "WICKET"; dismissal: Wicket };
export type Extras = {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
};
export type DeliveryOutcome = {
  delivery: "LEGAL" | "WIDE" | "NO_BALL";
  batRuns: number;
  extras: number;
  extraDetails: Extras;
  completed: number;
  dismissal: Wicket | null;
};
export type DeliveryEvent = DeliveryOutcome & {
  innings: number;
  batterId: string;
  partnerId: string;
  bowlerId: string;
  legalBallsBefore: number;
  score: { runs: number; wickets: number; legalBalls: number };
};
export type BatterState = Player & {
  order: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: { kind: Wicket; bowlerId: string } | null;
};
export type BowlerState = Player & {
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  maidens: number;
};
export type OverSummary = {
  number: number;
  bowlerId: string;
  runs: number;
  conceded: number;
  wickets: number;
  legalBalls: number;
};
export type InningsState = {
  number: number;
  teamId: string;
  target: number | null;
  runs: number;
  legalBalls: number;
  illegalBalls: number;
  wickets: number;
  extras: Extras;
  overs: string;
  runRate: number;
  required: number | null;
  remaining: number;
  requiredRunRate: number | null;
  batting: BatterState[];
  bowling: BowlerState[];
  striker: number;
  partner: number;
  bowler: number;
  freeHit: boolean;
  partnership: { runs: number; balls: number };
  falls: { batterId: string; runs: number; legalBalls: number }[];
  summaries: OverSummary[];
  finished: boolean;
};
export type MatchResult = {
  winner: string | null;
  by: "runs" | "wickets" | "tie";
  margin: number;
};
export type GameState = {
  version: 1;
  config: MatchConfig;
  deliveries: number;
  innings: InningsState[];
  result: MatchResult | null;
};
