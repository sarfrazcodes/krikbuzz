import { db } from "./index";
const teams = [
  [
    "IND",
    "India",
    [
      "Rohit Sharma",
      "Shubman Gill",
      "Virat Kohli",
      "Suryakumar Yadav",
      "Rishabh Pant",
      "Hardik Pandya",
      "Ravindra Jadeja",
      "Axar Patel",
      "Kuldeep Yadav",
      "Jasprit Bumrah",
      "Arshdeep Singh",
    ],
  ],
  [
    "AUS",
    "Australia",
    [
      "Travis Head",
      "David Warner",
      "Steve Smith",
      "Tim David",
      "Josh Inglis",
      "Glenn Maxwell",
      "Marcus Stoinis",
      "Cameron Green",
      "Pat Cummins",
      "Mitchell Starc",
      "Adam Zampa",
    ],
  ],
] as const;
const roles = [
  "BATTER",
  "BATTER",
  "BATTER",
  "BATTER",
  "KEEPER",
  "ALL_ROUNDER",
  "ALL_ROUNDER",
  "ALL_ROUNDER",
  "BOWLER",
  "BOWLER",
  "BOWLER",
] as const;
export async function seedDemo() {
  await db.$transaction(async (tx) => {
    for (const [id, name, names] of teams) {
      await tx.team.upsert({ where: { id }, create: { id, name }, update: {} });
      await tx.player.createMany({
        data: names.map((name, i) => ({
          id: id + (i + 1),
          teamId: id,
          name,
          skill: roles[i],
        })),
        skipDuplicates: true,
      });
    }
    await tx.match.upsert({
      where: { id: "demo" },
      create: { id: "demo", homeId: "IND", awayId: "AUS" },
      update: {},
    });
  });
}
