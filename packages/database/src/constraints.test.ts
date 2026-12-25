import { randomUUID } from "node:crypto";
import { test, expect } from "vitest";
import { db } from "./index";
import { seedDemo } from "./demo";

// Each test rolls back, including on an unexpected successful write.
async function attempt(kind: "gap" | "duplicate" | "award") {
  await seedDemo();
  return db.$transaction(async (tx) => {
    const matchId = randomUUID();
    await tx.match.create({
      data: { id: matchId, homeId: "IND", awayId: "AUS" },
    });
    const delivery = {
      matchId,
      innings: 1,
      batterId: "IND1",
      partnerId: "IND2",
      bowlerId: "AUS9",
      delivery: "LEGAL" as const,
      legalBallsBefore: 0,
      batRuns: 0,
      crossed: false,
    };
    let gameId = "";
    for (const seq of [1, 2]) {
      const game = await tx.game.create({ data: { matchId } });
      gameId = game.id;
      await tx.innings.create({
        data: { matchId, gameId, number: 1, teamId: "IND" },
      });
      await tx.ball.create({ data: { ...delivery, seq, gameId } });
    }
    expect(
      (await tx.match.findUniqueOrThrow({ where: { id: matchId } })).lastSeq,
    ).toBe(2);
    if (kind === "gap")
      await tx.ball.create({ data: { ...delivery, gameId, seq: 4 } });
    const user = await tx.user.create({
      data: {
        email: matchId + "@example.invalid",
        name: "Fixture",
        passwordHash: "disabled",
      },
    });
    const key = { matchId, gameId, innings: 1, over: 2, userId: user.id };
    const data = { ...key, bucket: "6-10" };
    await tx.prediction.create({ data });
    if (kind === "duplicate") await tx.prediction.create({ data });
    const where = { matchId_gameId_innings_over_userId: key };
    await tx.prediction.update({
      where,
      data: { settledAt: new Date(), points: 10 },
    });
    await tx.prediction.update({ where, data: { points: 3 } });
    throw Error("Guard missing");
  });
}
test("sequence advances across games and rejects gaps", async () => {
  await expect(attempt("gap")).rejects.toThrow(/Expected next match sequence/);
});
test("one prediction per innings over and fan", async () => {
  await expect(attempt("duplicate")).rejects.toMatchObject({ code: "P2002" });
});
test("settled awards cannot be changed twice", async () => {
  await expect(attempt("award")).rejects.toThrow(/Prediction already settled/);
});
