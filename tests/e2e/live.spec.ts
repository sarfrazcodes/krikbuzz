import { test, expect } from "@playwright/test";
for (const [width, height] of [
  [320, 700],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
]) {
  test("discovery and match " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Today’s Matches" }),
    ).toBeVisible();
    await expect(page.locator(".scoreboard[data-seq]")).toBeVisible();
    await expect(page.locator(".broadcast-label [role=status]")).toHaveText(
      "Live",
      { timeout: 12000 },
    );
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(450);
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: "test-results/live/home-" + width + ".png" });
    await page.getByRole("button", { name: "Tomorrow" }).click();
    await expect(page.getByText("Tomorrow’s Matches")).toBeVisible();
    for (const name of ["Upcoming", "Completed", "Live", "All"]) {
      const button = page.getByRole("button", { name, exact: true });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByText("Enter Demo Match").click();
    await expect(page.locator(".feed")).toBeVisible();
    await page.waitForTimeout(450);
    await page.screenshot({ path: "test-results/live/demo-" + width + ".png" });
    await page.getByRole("button", { name: "Scorecard" }).click();
    await expect(page.getByText("Fall of wickets")).toBeVisible();
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}
test("real socket, offline and recovery", async ({ page, context }) => {
  const frames: number[] = [];
  page.on("websocket", (ws) =>
    ws.on("framereceived", ({ payload }) => {
      const data = JSON.parse(String(payload));
      if (data.type === "ball") frames.push(data.seq);
    }),
  );
  await page.goto("/matches/demo");
  const score = page.locator(".scoreboard");
  await expect(page.getByRole("status")).toHaveText("Live", { timeout: 12000 });
  const first = Number(await score.getAttribute("data-seq"));
  await context.setOffline(true);
  await expect(page.getByRole("alert")).toContainText("Offline");
  await page.waitForTimeout(5300);
  await context.setOffline(false);
  await expect(page.getByRole("status")).toHaveText("Live", { timeout: 13000 });
  const last = Number(await score.getAttribute("data-seq"));
  expect(last).toBeGreaterThan(first);
  for (let seq = first + 1; seq <= last; seq++) expect(frames).toContain(seq);
  await page.reload();
  await expect(page.locator(".scoreboard[data-seq]")).toBeVisible();
});
test("directory unavailable still permits simulation", async ({ page }) => {
  await page.route("**/api/discovery/matches", (route) =>
    route.fulfill({
      json: {
        matches: [],
        source: "unavailable",
        issue: "disabled",
        updatedAt: null,
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByText("Schedule unavailable")).toBeVisible();
  await page.getByText("Enter Demo Match").click();
  await expect(page.locator(".scoreboard[data-seq]")).toBeVisible();
});
test("historical card remains stable on refresh during a different game", async ({
  page,
  request,
}) => {
  const data = await (await request.get("/api/history")).json();
  if (!data.games.length) {
    await page.goto("/history");
    await expect(page.getByText(/first result/)).toBeVisible();
    return;
  }
  const game = data.games[0];
  // Observe the real stream on another page throughout the archive navigation.
  // A finished game may still be the latest checkpoint until the next tick.
  const live = await page.context().newPage();
  await live.goto("/matches/demo");
  const board = live.locator(".scoreboard[data-seq]");
  await expect(live.getByRole("status")).toHaveText("Live", { timeout: 12000 });
  await expect(board).toHaveAttribute("data-game", /.+/);
  await expect(board).not.toHaveAttribute("data-game", game.id, {
    timeout: 8000,
  });
  await page.goto("/");
  await page.getByRole("link", { name: "History", exact: true }).click();
  await page.locator('a[href="/history/' + game.id + '"]').click();
  const table = page.getByRole("table", { name: "Batting" });
  await expect(table).toBeVisible();
  const before = await table.innerText();
  const seq = Number(await board.getAttribute("data-seq"));
  await expect
    .poll(async () => Number(await board.getAttribute("data-seq")), {
      timeout: 10000,
    })
    .toBeGreaterThan(seq);
  await expect(board).not.toHaveAttribute("data-game", game.id);
  await page.reload();
  await expect(table).toBeVisible();
  expect(await table.innerText()).toEqual(before);
  await page.locator(".switches button").first().click();
  await expect(page.getByRole("table", { name: "Bowling" })).toBeVisible();
});
test("cached external details, date filtering and reduced motion", async ({
  page,
}) => {
  const now = new Date().toISOString();
  const match = {
    id: "fixture",
    name: "One vs Two",
    teams: [
      { name: "One", code: "O" },
      { name: "Two", code: "T" },
    ],
    phase: "Completed",
    scores: [{ inning: "One Inning 1", r: 155, w: 4, o: "20" }],
    competition: "Test competition",
    start: now,
    venue: "Ground",
    format: "T20",
    status: "One won by 2 runs",
  };
  await page.route("**/api/discovery/matches**", (route) =>
    route.fulfill({
      json: { matches: [match], updatedAt: now, issue: null, source: "cached" },
    }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByLabel("Schedule date in India")).toBeVisible();
  await page.getByRole("button", { name: "Upcoming" }).click();
  await expect(page.getByText(/No upcoming/)).toBeVisible();
  await page.getByRole("button", { name: "Completed" }).click();
  await page.getByRole("link", { name: /One won/ }).click();
  await page.reload();
  await expect(page.getByText(/Cached/)).toBeVisible();
  await expect(page.getByText(/Ground/)).toBeVisible();
  await page.getByText("Enter Demo Match").click();
  await expect(page.getByRole("status")).toHaveText("Live", { timeout: 10000 });
  await expect(page.locator(".digit,.effect")).toHaveCount(0);
});
