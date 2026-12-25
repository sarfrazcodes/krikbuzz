// Scripted UI fixture. No random generator, clock, API or database dependency.
import { overs } from "@kb/cricket-engine";
export const outcomes = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "6",
  "W",
  "Wd",
  "Nb",
] as const;
export type Outcome = (typeof outcomes)[number];
export const script: Outcome[] = [
  "0",
  "6",
  "1",
  "0",
  "1",
  "4",
  "0",
  "1",
  "2",
  "1",
];
export const legal = (v: Outcome) => v !== "Wd" && v !== "Nb";
export const value = (v: Outcome) => (legal(v) ? Number(v) || 0 : 1);
export const total = (xs: Outcome[]) => xs.reduce((a, b) => a + value(b), 0);
export const describe = (v: Outcome) =>
  ({
    "0": "Dot ball. Driven firmly, straight to cover.",
    "1": "A quick single to keep the chase moving.",
    "2": "Into the gap at deep midwicket. They come back for two.",
    "3": "Excellent running! Three before the throw comes in.",
    "4": "FOUR! Threads the gap between point and cover.",
    "6": "SIX! Picked up cleanly and sent high over long-on.",
    W: "OUT! Through the gate and into the stumps.",
    Wd: "Wide down the leg side. An extra run for India.",
    Nb: "No-ball. The front foot goes over the line.",
  })[v];
type Line = [string, number, number, number, number];
function player([name, runs, balls, fours, sixes]: Line) {
  return { name, runs, balls, fours, sixes };
}
export const australia = (
  [
    ["Travis Head", 46, 28, 6, 2],
    ["David Warner", 17, 12, 2, 0],
    ["Steve Smith", 29, 24, 3, 0],
    ["Glenn Maxwell", 38, 21, 2, 3],
    ["Marcus Stoinis", 14, 10, 1, 1],
    ["Tim David", 12, 9, 1, 0],
    ["Josh Inglis", 8, 6, 1, 0],
    ["Cameron Green", 9, 7, 1, 0],
    ["Pat Cummins", 3, 3, 0, 0],
  ] satisfies Line[]
).map(player);
const squad: Line[] = [
  ["Rohit Sharma", 25, 14, 4, 1],
  ["Shubman Gill", 12, 9, 2, 0],
  ["Virat Kohli", 67, 42, 6, 3],
  ["Suryakumar Yadav", 15, 10, 1, 1],
  ["Rishabh Pant", 8, 8, 1, 0],
  ["Hardik Pandya", 24, 15, 3, 1],
  ["Ravindra Jadeja", 0, 0, 0, 0],
  ["Axar Patel", 0, 0, 0, 0],
  ["Kuldeep Yadav", 0, 0, 0, 0],
  ["Jasprit Bumrah", 0, 0, 0, 0],
  ["Arshdeep Singh", 0, 0, 0, 0],
];
export type Entry = {
  id: number;
  label: string;
  result?: Outcome;
  batter?: string;
  bowler?: string;
  text: string;
};
const history: Entry[] = [
  {
    id: 2,
    label: "16.2",
    result: "1",
    batter: "Hardik Pandya",
    bowler: "Mitchell Starc",
    text: "Tucked off the pads to deep square leg for a single. Kohli back on strike.",
  },
  {
    id: 1,
    label: "16.1",
    result: "4",
    batter: "Hardik Pandya",
    bowler: "Mitchell Starc",
    text: "FOUR! A full delivery outside off, and Pandya drills it through extra cover.",
  },
  { id: 0, label: "Over 16", text: "12 runs  ·  India 151/4" },
  {
    id: -1,
    label: "15.6",
    result: "6",
    batter: "Virat Kohli",
    bowler: "Pat Cummins",
    text: "SIX! Kohli steps across and launches it over deep midwicket.",
  },
  {
    id: -2,
    label: "15.5",
    result: "0",
    batter: "Virat Kohli",
    bowler: "Pat Cummins",
    text: "A shorter ball, defended back down the pitch.",
  },
  {
    id: -3,
    label: "15.4",
    result: "1",
    batter: "Hardik Pandya",
    bowler: "Pat Cummins",
    text: "Guided through backward point for a single.",
  },
  {
    id: -4,
    label: "15.3",
    result: "4",
    batter: "Hardik Pandya",
    bowler: "Pat Cummins",
    text: "FOUR! A crisp pull behind square.",
  },
  {
    id: -5,
    label: "15.2",
    result: "1",
    batter: "Virat Kohli",
    bowler: "Pat Cummins",
    text: "Pushed to mid-on. They take one.",
  },
  {
    id: -6,
    label: "15.1",
    result: "0",
    batter: "Virat Kohli",
    bowler: "Pat Cummins",
    text: "A good length on off stump. No run.",
  },
];
export function fixture(events: Outcome[]) {
  const players = squad.map(player);
  const bowlers = [
    { name: "Mitchell Starc", maidens: 0, balls: 20, runs: 32, wickets: 2 },
    { name: "Pat Cummins", maidens: 0, balls: 18, runs: 30, wickets: 1 },
  ];
  const feed = [...history];
  let balls = 98,
    runs = 156,
    wickets = 4,
    striker = 2,
    partner = 5,
    stand = 48,
    standBalls = 30,
    extras = 5;
  let timeline: Outcome[] = ["4", "1"];
  let lastOver: Outcome[] = [];
  const finished = () => balls >= 108 || runs >= 183 || wickets >= 10;
  for (const [i, result] of events.entries()) {
    if (finished()) break;
    const bat = players[striker],
      bowler = bowlers[Number(balls >= 102)];
    const n = value(result);
    const label = Math.floor(balls / 6) + "." + ((balls % 6) + 1);
    feed.unshift({
      id: i + 3,
      label,
      result,
      batter: bat.name,
      bowler: bowler.name,
      text:
        result === "W" &&
        events.slice(0, i).findLast((v) => v !== "Wd") === "Nb"
          ? "OUT! Run out attempting a single on the free hit."
          : describe(result),
    });
    timeline.push(result);
    runs += n;
    bowler.runs += n;
    stand += n;
    if (result !== "Wd") bat.balls++;
    if (!legal(result)) {
      extras++;
      continue;
    }
    balls++;
    bowler.balls++;
    standBalls++;
    bat.runs += n;
    if (n === 4) bat.fours++;
    if (n === 6) bat.sixes++;
    if (result === "W") {
      wickets++;
      if (events.slice(0, i).findLast((v) => v !== "Wd") !== "Nb")
        bowler.wickets++;
      stand = 0;
      standBalls = 0;
      if (wickets < 10) striker = wickets + 1;
    }
    if (n % 2) [striker, partner] = [partner, striker];
    if (balls % 6 === 0) {
      if (total(timeline) === 0) bowler.maidens++;
      [striker, partner] = [partner, striker];
      feed.unshift({
        id: 100 + i,
        label: "Over " + balls / 6,
        text: total(timeline) + " runs  ·  India " + runs + "/" + wickets,
      });
      lastOver = timeline;
      timeline = [];
    }
  }
  const done = finished();
  const pair = [striker, partner].sort((a, b) => a - b).map((i) => players[i]);
  return {
    runs,
    wickets,
    balls,
    stand,
    standBalls,
    extras,
    feed,
    players: players.slice(0, wickets + 2),
    pair,
    striker: players[striker],
    bowler: bowlers[Number(balls >= 102)],
    timeline,
    lastOver,
    done,
    over: overs(balls),
    needed: Math.max(0, 183 - runs),
    left: 120 - balls,
  };
}
export type Match = ReturnType<typeof fixture>;
