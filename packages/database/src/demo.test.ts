import { db } from "./index";
import { seedDemo } from "./demo";
import { test, expect } from "vitest";
test("second seed leaves demo and both squads unchanged", async () => {
  const read = () =>
    db.match.findUniqueOrThrow({
      where: { id: "demo" },
      include: {
        home: { include: { players: { orderBy: { id: "asc" } } } },
        away: { include: { players: { orderBy: { id: "asc" } } } },
      },
    });
  await seedDemo();
  const before = await read();
  await seedDemo();
  expect(await read()).toEqual(before);
  expect(before.home.players).toHaveLength(11);
  expect(before.away.players).toHaveLength(11);
});
