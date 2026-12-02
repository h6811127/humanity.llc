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

test("live snapshots update HUD and reveal only server-visible relay pins without reload", async ({ page }) => {
  const window = "**/.well-known/hc/v1/seasons/*/snapshot";
  let faction = "blue";
  let includeRelay = true;
  await page.route(window, route => route.fulfill({ json: {
    season_id: "cr_season_01_wake",
    window_phase: "open",
    generated_at: new Date().toISOString(),
    map_visibility: "fog_of_war",
    signal_war: { faction_network_points: { red: faction === "red" ? 10 : 0, blue: faction === "blue" ? 10 : 0, green: 0, yellow: 0 } },
    nodes: includeRelay ? [{ node_id: "node_05", role: "relay_gate", lifecycle: "active", chips: [{ kind: "faction", label: "Hold", value: `${faction} team` }, { kind: "faction", label: "Controller", value: "Neutral" }] }] : [],
  } }));
  await page.goto("/play/cedar-rapids/map/");
  const marker = page.locator(".city-game-map-marker").filter({ has: page.locator(".city-game-map-marker-node-id", { hasText: /^node_05$/ }) });
  const score = (name: string) => page.locator(`#city-game-hud [data-faction=${name}] .city-game-hud__faction-score`);
  await expect(page.locator(".city-game-hud__season-window")).toHaveText("Season open");
  await expect(score("blue")).toHaveText("10");
  await expect(marker).toHaveClass(/faction-blue/);
  const chips = page.locator('.city-game-map-node-row[data-node-id="node_05"] [data-node-chips]');
  await expect(chips).toContainText("blue team");
  await expect(chips).not.toContainText("Neutral");
  await expect(page.locator(".city-game-map-marker-node-id", { hasText: /^node_01$/ })).toHaveCount(0);

  const refresh = () => page.evaluate(async () => {
    const url = "/js/city-game-map-snapshot.mjs?v=2";
    const { refreshCityGameMapSnapshot } = await import(url);
    await refreshCityGameMapSnapshot(document.querySelector(".city-game-map-board"), "cr_season_01_wake");
  });
  faction = "red";
  await refresh();
  await expect(score("red")).toHaveText("10");
  await expect(score("blue")).toHaveText("0");
  await expect(marker).toHaveClass(/faction-red/);
  includeRelay = false;
  await refresh();
  await expect(marker).toHaveCount(0);
});
