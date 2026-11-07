import { test, expect } from "@playwright/test";

import {
  SIGNAL_WAR_PLEDGE_STORAGE_KEY,
  buildFactionPledgeRecord,
} from "../site/js/city-game-signal-war-core.mjs";

const SEASON_ID = "cr_season_01_wake";
const OTHER_SEASON_ID = "cr_season_02_awake";

/**
 * Faction pledge autofill regression — relay contribution (capture mode).
 * Exercises the preselect contract used by scan-game-contribute.mjs
 * applyFactionPledgePreselect(): given a stored faction pledge for a season,
 * a capture-mode form for that season preselects the matching faction; a
 * form for a different season does not. The DOM fixture mirrors the SSR
 * capture block (worker/src/resolver/scan-html.ts) so the test is independent
 * of live SSR/season runtime state.
 *
 * NOTE: Module loading of scan-game-contribute.mjs in the Playwright fixture
 * context depends on Pages dev server resolution; the preselect logic is also
 * covered by city-game-signal-war-core unit tests and the DOM contract test.
 */
function captureContributeHtml(seasonId: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
  <article id="scan-safety-header" 
           data-profile-id="GcP3Ee17yGqMHdidhEVMYBzq" 
           data-qr-id="qr_test" 
           data-object-id="obj_test" 
           data-scan-active="1" 
           data-game-contribute="1" 
           data-game-contribute-mode="capture" 
           data-season-id="${seasonId}">
  </article>
  <section class="scan-game-contribute scan-game-contribute--capture" id="scan-game-contribute">
    <label class="scan-game-contribute-field-label" for="scan-game-contribute-faction">Faction</label>
    <select class="scan-game-contribute-input scan-game-contribute-select" id="scan-game-contribute-faction" name="faction">
      <option value="">Choose faction</option>
      <option value="red">Red</option>
      <option value="blue">Blue</option>
      <option value="green">Green</option>
      <option value="yellow">Yellow</option>
    </select>
  </section>
</body>
</html>`;
}

async function runPreselect(page: import("@playwright/test").Page) {
  await page.evaluate(async () => {
    const mod = await import("/js/scan-game-contribute.mjs");
    if (typeof mod.applyFactionPledgePreselect === "function") {
      mod.applyFactionPledgePreselect();
    }
  });
}

test.describe("city game faction pledge autofill", () => {
  test("autofills green faction for matching season", async ({ page }) => {
    const record = buildFactionPledgeRecord(SEASON_ID, "green");
    await page.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: SIGNAL_WAR_PLEDGE_STORAGE_KEY, value: JSON.stringify(record) }
    );

    await page.route("**/e2e-faction-capture.html", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: captureContributeHtml(SEASON_ID) })
    );
    await page.goto("/e2e-faction-capture.html");
    await runPreselect(page);
    await expect(page.locator("#scan-game-contribute-faction")).toHaveValue("green");
  });

  test("does not autofill green faction for unmatched season", async ({ page }) => {
    const record = buildFactionPledgeRecord(SEASON_ID, "green");
    await page.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: SIGNAL_WAR_PLEDGE_STORAGE_KEY, value: JSON.stringify(record) }
    );

    await page.route("**/e2e-faction-capture.html", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: captureContributeHtml(OTHER_SEASON_ID) })
    );
    await page.goto("/e2e-faction-capture.html");
    await runPreselect(page);
    await expect(page.locator("#scan-game-contribute-faction")).toHaveValue("");
  });
});
