import { expect, test } from "@playwright/test";

const seasonConfig = "**/data/city-game-cr-season-01.json";
const fallback = "Season availability: check the board";

for (const [width, height] of [[320, 740], [390, 844], [1440, 900]]) {
  test(`homepage and Build render and navigate at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Make the physical world interactive.");
    await expect(page.getByText(/we're building a general-purpose creator platform/i)).toBeVisible();
    await expect(page.getByText("Flagship demonstration")).toBeVisible();
    await expect(page.getByText("Limited beta: Wake the City")).toBeVisible();
    await expect(page.getByText("Pilot possibility")).toHaveCount(4);
    await expect(page.getByText(/Opening a place is not logged by default/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Find public networks" })).toHaveCount(0);

    for (const image of await page.locator("main img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
    }

    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav.getByRole("link", { name: "Create" })).toHaveAttribute("href", "/create/");
    await expect(nav.getByRole("link", { name: "Build" })).toBeVisible();
    for (const link of [
      page.getByRole("link", { name: "Explore experiences" }),
      page.getByRole("link", { name: "Explore pilot deployments" }),
      page.getByRole("link", { name: "Open the game board" }),
      page.getByRole("link", { name: "What a scan proves" }),
      page.getByRole("link", { name: "See all listed public networks" }),
    ]) {
      const href = await link.getAttribute("href");
      expect((await page.request.get(href!)).ok()).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("link", { name: "Build with Humanity" }).click();
    await expect(page).toHaveURL(/\/build\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Build something real.");
    await expect.poll(() => page.locator("main img").evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("link", { name: "Find your starting point" }).click();
    await expect(page).toHaveURL(/#build-paths$/);
    await expect(page.getByRole("link", { name: "Request a pilot conversation" })).toHaveAttribute("href", /^mailto:info@humanity\.llc\?/);
    await page.getByRole("link", { name: "Open Create" }).click();
    await expect(page).toHaveURL(/\/create\/$/);
  });
}

const window = { starts_at: "2026-06-06T18:00:00-05:00", ends_at: "2026-09-01T22:00:00-05:00" };
for (const [name, now, expected] of [
  ["upcoming", "2026-06-01T00:00:00Z", "Season opens June 6 at 6 PM CT"],
  ["open", "2026-07-01T00:00:00Z", "Season available"],
  ["ended", "2026-10-01T00:00:00Z", "Season ended"],
]) {
  test(`season status: ${name}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(now));
    await page.route(seasonConfig, (route) => route.fulfill({ json: { status: "active", window } }));
    await page.goto("/");
    await expect(page.locator("#hp-season-badge")).toHaveText(expected);
    await expect(page.getByRole("link", { name: "Open the game board" })).toBeVisible();
  });
}

for (const [name, status, json, expected] of [
  ["missing config", 503, {}, fallback],
  ["invalid window", 200, { status: "active", window: { starts_at: "invalid", ends_at: window.ends_at } }, fallback],
  ["explicitly inactive", 200, { status: "draft", window }, "Season not active"],
] as const) {
  test(`season status: ${name}`, async ({ page }) => {
    await page.route(seasonConfig, (route) => route.fulfill({ status, json }));
    const response = page.waitForResponse(seasonConfig);
    await page.goto("/");
    await (await response).finished();
    await expect(page.locator("#hp-season-badge")).toHaveText(expected);
    await expect(page.getByRole("link", { name: "Open the game board" })).toBeVisible();
  });
}

test("homepage and Build retain core actions without JavaScript", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto("/");
    await expect(page.locator("#hp-season-badge")).toHaveText(fallback);
    await page.getByRole("link", { name: "Build with Humanity" }).click();
    await expect(page.getByRole("link", { name: "Request a pilot conversation" })).toBeVisible();
  } finally {
    await page.close();
  }
});
