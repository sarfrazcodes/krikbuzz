import type { MatchConfig, Team } from "./types";
export function scenario(seed = 1, maxLegalBalls = 120): MatchConfig {
  const team = (id: string): Team => ({
    id,
    players: Array.from({ length: 11 }, (_, i) => ({
      name: id + i,
      id: id + i,
      skill: i < 6 ? "BATTER" : "BOWLER",
    })),
  });
  return { seed, maxLegalBalls, teams: [team("A"), team("B")] };
}
