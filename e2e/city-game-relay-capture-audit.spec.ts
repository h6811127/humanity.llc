import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import {
  PAGES_ORIGIN,
  TEST_QR_ID,
  SEASON_ROOT_PROFILE,
  WORKER_ORIGIN,
} from "./fixtures/city-game-e2e-dummy";

test.beforeEach(async () => {
  const persist = process.env.CITY_GAME_TEST_D1_DIR;
  if (!persist) throw new Error("Set CITY_GAME_TEST_D1_DIR to the isolated browser fixture database");
  execFileSync(process.execPath, ["worker/scripts/city-game-local-reset.mjs", persist, "--state-only"], { timeout: 30000 });
});

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function randomBase58(length: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < length; i++) {
    out += BASE58_ALPHABET[bytes[i] % BASE58_ALPHABET.length];
  }
  return out;
}

async function generatePlayerCredential(faction: string) {
  const ed = await import("@noble/ed25519");
  const { base58 } = await import("@scure/base");
  const canonicalizeMod = await import("canonicalize");
  const canonicalizeFn = typeof canonicalizeMod === "function" ? canonicalizeMod : canonicalizeMod.default;

  const privateKey = ed.utils.randomPrivateKey();
  const publicKey = await ed.getPublicKeyAsync(privateKey);
  const publicKeyBase58 = base58.encode(publicKey);
  const credentialId = randomBase58(24);
  const nonce = `nonce_${randomBase58(24)}`;
  const createdAt = new Date().toISOString();

  const unsigned = {
    type: "player_credential",
    version: "1.0",
    credential_id: credentialId,
    public_key: publicKeyBase58,
    season_id: "cr_season_01_wake",
    faction,
    created_at: createdAt,
    nonce,
  };

  const message = new TextEncoder().encode(canonicalizeFn(unsigned));
  const sigBytes = await ed.signAsync(message, privateKey);

  return {
    privateKey,
    publicKeyBase58,
    credential: {
      ...unsigned,
      signature: {
        alg: "Ed25519",
        public_key: publicKeyBase58,
        signature: base58.encode(sigBytes),
        signed_at: createdAt,
        canonicalization: "JCS",
      },
    },
  };
}

async function registerPlayerCredential(page, faction) {
  const { privateKey, credential } = await generatePlayerCredential(faction);
  const res = await page.request.post(
    `${WORKER_ORIGIN}/.well-known/hc/v1/player/credentials`,
    {
      headers: { "Content-Type": "application/json" },
      data: JSON.stringify({ player_credential: credential }),
    }
  );
  if (res.status() !== 200 && res.status() !== 409) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Credential registration failed: ${res.status()} ${JSON.stringify(body)}`);
  }
  const { base58 } = await import("@scure/base");
  await page.addInitScript((pk) => {
    localStorage.setItem("hc_player_private_key_base58", pk);
  }, base58.encode(privateKey));
  return credential;
}

async function getScanPage(page) {
  return page.goto(
    `${WORKER_ORIGIN}/c/${SEASON_ROOT_PROFILE}?q=${TEST_QR_ID}&api=${encodeURIComponent(WORKER_ORIGIN)}`,
    { waitUntil: "networkidle" }
  );
}

async function captureRelay(page) {
  const response = page.waitForResponse(res => res.url().includes("/game-contribute"));
  await page.click("#scan-game-capture-submit");
  expect((await response).status()).toBe(200);
  await expect(page.locator("#scan-game-success-screen")).toBeVisible();
}

async function selectFaction(page, faction) {
  await page.click(`.scan-game-faction-card[data-faction="${faction}"]`);
}

async function goThroughFactionPicker(page, faction) {
  const picker = page.locator("#scan-game-faction-picker");
  const capture = page.locator("#scan-game-capture-screen");

  if (await picker.isVisible()) {
    await expect(capture).toBeHidden();
    await page.waitForSelector(`.scan-game-faction-card[data-faction="${faction}"]`, { state: "visible", timeout: 10000 });
    await selectFaction(page, faction);
    await page.click("#scan-game-faction-save");
    await expect(capture).toBeVisible();
    await expect(picker).toBeHidden();
  } else {
    await expect(capture).toBeVisible();
    await selectFaction(page, faction);
  }
}

test.describe("Audit Screenshots", () => {
  test("1. First-time player welcome screen", async ({ page }) => {
    await getScanPage(page);
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/1-welcome-screen.png", fullPage: true });
  });

  test("2. Faction selection", async ({ page }) => {
    await getScanPage(page);
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/2-faction-selection.png", fullPage: true });
  });

  test("3. Faction confirmation/enrollment", async ({ page }) => {
    await getScanPage(page);
    await selectFaction(page, "blue");
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/3-faction-confirmation.png", fullPage: true });
  });

  test("4. Unclaimed relay ready for capture", async ({ page }) => {
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/4-unclaimed-relay.png", fullPage: true });
  });

  test("5. Relay held by player's faction (Blue)", async ({ page }) => {
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await captureRelay(page);
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/5-relay-held-by-player.png", fullPage: true });
  });

  test("6. Blue player sees rival Red hold", async ({ page, browser }) => {
    await registerPlayerCredential(page, "red");
    await getScanPage(page);
    await goThroughFactionPicker(page, "red");
    await captureRelay(page);

    const rival = await browser.newPage({ viewport: page.viewportSize()! });
    try {
      await registerPlayerCredential(rival, "blue");
      await getScanPage(rival);
      await goThroughFactionPicker(rival, "blue");
      await rival.screenshot({ path: ".kilo/scan-screenshots-audit/6-relay-held-by-rival.png", fullPage: true });
    } finally {
      await rival.close();
    }
  });

  test("7. Successful capture confirmation", async ({ page }) => {
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await captureRelay(page);
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/7-capture-confirmation.png", fullPage: true });
  });

  test("8. Main city map", async ({ page }) => {
    await page.goto(`${PAGES_ORIGIN}/play/cedar-rapids/map/?api=${encodeURIComponent(WORKER_ORIGIN)}`, { waitUntil: "networkidle" });
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/8-city-map.png", fullPage: true });
  });
});
