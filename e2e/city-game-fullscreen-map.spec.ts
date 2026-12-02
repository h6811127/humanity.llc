import { expect, test } from "@playwright/test";

test("Wake the City renders the approved fullscreen map and controls", async ({ page }, info) => {
  const desktop = info.project.name === "chromium";
  const viewport = desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 };
  await page.setViewportSize(viewport);
  // Test the published map presentation without polling the live game API.
  await page.route("**/.well-known/hc/v1/seasons/*/snapshot", route =>
    route.fulfill({ status: 503 })
  );
  await page.goto("/play/cedar-rapids/map/");

  const map = page.locator("#city-game-map-leaflet[data-basemap]");
  const hud = page.locator("#city-game-hud");
  await expect(map).toBeVisible();
  await expect(hud).toHaveCSS("position", "fixed");
  await expect(hud.locator(".city-game-hud__objective")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(page.locator(".city-game-map-page .top")).toBeHidden();

  const bounds = await map.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.width).toBeGreaterThanOrEqual(viewport.width - 4);
  expect(bounds!.height).toBeGreaterThanOrEqual(viewport.height - 4);
  expect(bounds!.y).toBeLessThan(56);
  for (const faction of ["red", "blue", "green", "yellow"]) {
    await expect(hud.locator(`[data-faction=${faction}]`)).toBeVisible();
  }

  const menu = hud.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(page.locator("#city-game-menu")).toBeVisible();
  await page.locator("[data-city-game-hud-menu-close]").click();
  const mission = hud.getByRole("button", { name: /your mission/i });
  await mission.click();
  await expect(mission).toHaveAttribute("aria-expanded", "true");
  await mission.click();
  await expect(mission).toHaveAttribute("aria-expanded", "false");

  const markers = map.locator(".city-game-map-marker");
  await expect.poll(() => markers.count()).toBeGreaterThan(0);
  const sheet = page.locator("#city-game-map-selection-panel");
  for (const marker of await markers.all()) {
    const box = await marker.boundingBox();
    if (!box || box.x < 5 || box.y < 245 || box.x + box.width > viewport.width - 5 || box.y + box.height > viewport.height - 5) continue;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await sheet.isVisible()) break;
  }
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveCSS("position", "fixed");
});
