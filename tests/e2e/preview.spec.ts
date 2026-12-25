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
  test("layout " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/preview");
    await expect(
      page.getByRole("heading", { name: "India need 27 runs from 22 balls" }),
    ).toBeVisible();
    await expect(page.locator(".big").first()).toHaveText(/156\/4.*16\.2/);
    await expect(
      page.getByRole("button", { name: "Preview", exact: true }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "test-results/screens/" + width + ".png" });
    for (const name of [
      "Scorecard",
      "Predictions",
      "Rankings",
      "Chat",
      "Live",
    ]) {
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.locator("nav [aria-current]")).toHaveText(name);
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (name === "Scorecard") {
        await page.getByRole("button", { name: "Australia" }).click();
        await expect(page.getByText("Travis Head")).toBeVisible();
      }
    }
  });
}
test("delivery preview, replay and sticky strip", async ({ page }) => {
  await page.goto("/preview");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const controls = page.getByRole("region", { name: "Event controls" });
  const deliver = (name: string) =>
    controls.getByRole("button", { name, exact: true }).click();
  await deliver("Wd");
  await deliver("Nb");
  await expect(page.locator(".timeline .resultundefined")).toHaveCount(4);
  await expect(page.locator(".big").first()).toContainText("16.2");
  for (const [v, label] of [
    ["4", "FOUR"],
    ["6", "SIX"],
    ["W", "WICKET"],
  ]) {
    await deliver(v);
    await expect(page.locator(".effect")).toHaveText(label);
  }
  await deliver("1");
  await expect(page.locator(".timeline")).toContainText("Over 17");
  await expect(page.locator(".big").first()).toContainText("169/5");
  await deliver("Replay to 17.0");
  await expect(page.locator(".effect")).toHaveCount(0);
  await expect(page.locator(".big").first()).toContainText("163/4");
  await controls.getByRole("combobox").selectOption("Offline");
  await expect(page.locator(".connection")).toHaveText("Offline");
  await deliver("Close controls");
  await page.evaluate(() => window.scrollTo(0, 550));
  await expect(page.locator(".compact")).toBeInViewport();
});
test("reduced motion skips effects and rolling digits", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/preview");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByRole("button", { name: "6", exact: true }).click();
  await expect(page.locator(".big").first()).toContainText("162/4");
  await expect(page.locator(".effect,.digit")).toHaveCount(0);
});
test("prediction plays through lock and result", async ({ page }) => {
  await page.clock.install();
  await page.goto("/preview");
  await page.locator(".choices button").nth(1).click();
  await page.getByText("Play prediction preview").click();
  await page.clock.fastForward(10500);
  await expect(page.getByText(/Locked · Over 18/)).toBeVisible();
  await page.clock.fastForward(15200);
  await expect(page.getByText(/9 runs · \+10 points/)).toBeVisible();
});
test("schedule and assistant dialogs work on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/preview");
  await page.getByLabel("Select match").click();
  await expect(page.getByRole("dialog")).toContainText("demo");
  await page.keyboard.press("Escape");
  await page.getByText("Ask about this match…").click();
  await page.getByText("Who leads the scoring?").click();
  await expect(page.getByRole("status")).toHaveText(
    "Virat Kohli leads with 67 runs.",
  );
});
