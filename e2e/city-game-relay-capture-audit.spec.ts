import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import {
  TEST_NODE_ID,
  TEST_OBJECT_ID,
  TEST_QR_ID,
  SEASON_ROOT_PROFILE,
  WORKER_ORIGIN,
} from "./fixtures/city-game-e2e-dummy";

async function resetD1() {
  try {
    execSync("node /tmp/reset-d1.js", { stdio: "pipe", timeout: 30000 });
  } catch {
    /* best effort */
  }
  // Wait for worker to be ready
  await new Promise(resolve => setTimeout(resolve, 8000));
}

async function waitForWorkerReady() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${WORKER_ORIGIN}/.well-known/hc/v1/health`);
      if (res.ok) {
        console.log("[AUDIT] Worker is ready");
        return;
      }
    } catch (e) {
      console.log("[AUDIT] Worker not ready yet:", e.message);
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("Worker did not become ready in time");
}

test.beforeAll(async () => {
  await resetD1();
  await waitForWorkerReady();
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
    `${WORKER_ORIGIN}/c/${SEASON_ROOT_PROFILE}?q=${TEST_QR_ID}`,
    { waitUntil: "networkidle" }
  );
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
    page.on("console", msg => console.log("[PAGE LOG]", msg.type(), msg.text()));
    page.on("pageerror", err => console.log("[PAGE ERROR]", err.message));
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await page.waitForTimeout(2000);
    await page.evaluate(() => {
      console.log("[AUDIT] localStorage hc_player_private_key_base58:", localStorage.getItem("hc_player_private_key_base58"));
      console.log("[AUDIT] localStorage hc_player_credential_cr_season_01_wake:", localStorage.getItem("hc_player_credential_cr_season_01_wake"));
      const btn = document.getElementById("scan-game-capture-submit");
      console.log("[AUDIT] submit button:", btn, btn?.disabled, btn?.hidden, btn?.parentElement?.hidden);
    });
    await page.waitForSelector("#scan-game-capture-submit:not([disabled])", { timeout: 15000 });
    await page.click("#scan-game-capture-submit");
    await page.waitForResponse((res) => res.url().includes("/game-contribute"));
    await page.waitForSelector("#scan-game-success-screen:not([hidden])");
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/5-relay-held-by-player.png", fullPage: true });
  });

  test("6. Relay held by rival faction (Red)", async ({ page }) => {
    // First, make sure Blue holds it
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await page.click("#scan-game-capture-submit");
    await page.waitForResponse((res) => res.url().includes("/game-contribute"));

    // Now register Red and reload to see rival hold
    await registerPlayerCredential(page, "red");
    await getScanPage(page);
    // Red already has credential, so should see capture screen directly with Blue holding
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/6-relay-held-by-rival.png", fullPage: true });
  });

  test("7. Successful capture confirmation", async ({ page }) => {
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await page.click("#scan-game-capture-submit");
    await page.waitForResponse((res) => res.url().includes("/game-contribute"));
    await page.waitForSelector("#scan-game-success-screen:not([hidden])");
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/7-capture-confirmation.png", fullPage: true });
  });

  test("8. Main city map", async ({ page }) => {
    await page.goto(`${WORKER_ORIGIN}/play/cedar-rapids/map/`, { waitUntil: "networkidle" });
    await page.screenshot({ path: ".kilo/scan-screenshots-audit/8-city-map.png", fullPage: true });
  });
});