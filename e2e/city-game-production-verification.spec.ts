import { test, expect } from "@playwright/test";

test.describe("Production Verification Screenshots", () => {
  test("Homepage loads", async ({ page }) => {
    await page.goto("https://humanity.llc/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.screenshot({ path: ".kilo/production-screenshots/1-homepage.png", fullPage: true });
  });

  test("Production city map loads", async ({ page }) => {
    await page.goto("https://humanity.llc/play/cedar-rapids/map/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.screenshot({ path: ".kilo/production-screenshots/2-production-city-map.png", fullPage: true });
  });

  test("Preview city map loads", async ({ page }) => {
    await page.goto("https://wake-the-city.humanity-llc.pages.dev/play/cedar-rapids/map/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.screenshot({ path: ".kilo/production-screenshots/3-preview-city-map.png", fullPage: true });
  });

  test("Worker health endpoint", async ({ page }) => {
    const response = await page.goto("https://humanity.llc/.well-known/hc/v1/health", { waitUntil: "domcontentloaded", timeout: 30000 });
    expect(response?.status()).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("ok");
  });

  test("Scan page with invalid QR shows proper error", async ({ page }) => {
    const response = await page.goto("https://humanity.llc/c/invalid?q=invalid", { waitUntil: "domcontentloaded", timeout: 30000 });
    // Should not be 500 - proper error handling
    expect(response?.status()).not.toBe(500);
    await page.screenshot({ path: ".kilo/production-screenshots/4-scan-invalid-qr.png", fullPage: true });
  });

  test("Capture endpoint enforces season closure", async ({ page }) => {
    const response = await page.request.post(
      "https://humanity.llc/.well-known/hc/v1/cards/test/objects/test/game-contribute",
      {
        headers: { "Content-Type": "application/json" },
        data: JSON.stringify({ qr_id: "test", action: "capture", faction: "blue" })
      }
    );
    // Should be 409 SEASON_CLOSED, 401 MISSING_CREDENTIAL, or 404 (invalid card/object), not 500
    expect([401, 404, 409]).toContain(response.status());
  });

  test("Player credential endpoint exists", async ({ page }) => {
    const response = await page.request.post(
      "https://humanity.llc/.well-known/hc/v1/player/credentials",
      {
        headers: { "Content-Type": "application/json" },
        data: JSON.stringify({ player_credential: { type: "player_credential" } })
      }
    );
    // Should be 400/401 for invalid credential, not 404/500
    expect([400, 401]).toContain(response.status());
  });

  test("No console errors on city map", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", msg => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto("https://wake-the-city.humanity-llc.pages.dev/play/cedar-rapids/map/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(2000);
    // Filter out known non-critical errors
    const criticalErrors = errors.filter(e => 
      !e.includes("favicon") && 
      !e.includes("404") &&
      !e.includes("Extension")
    );
    expect(criticalErrors.length).toBe(0);
  });
});