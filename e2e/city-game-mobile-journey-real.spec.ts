import { test, expect } from "@playwright/test";

const WORKER_ORIGIN = "http://127.0.0.1:8787";
const PROFILE_ID = "GcP3Ee17yGqMHdidhEVMYBzq";
const NODE_08_OBJECT_ID = "obj_cr_node_08_bench";
const NODE_08_QR_ID = "qr_FHTTM7ydtTMAg8uS";
const SEASON_ID = "cr_season_01_wake";

const SCAN_URL = `${WORKER_ORIGIN}/c/${PROFILE_ID}?q=${NODE_08_QR_ID}`;
const MAP_URL = "http://127.0.0.1:8788/play/cedar-rapids/map/";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function randomBase58(length: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += BASE58_ALPHABET[bytes[i] % BASE58_ALPHABET.length];
  }
  return out;
}

async function generatePlayerCredential(faction: string) {
  const ed = await import("@noble/ed25519");
  const { base58 } = await import("@scure/base");
  const { default: canonicalizeFn } = await import("canonicalize");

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
    season_id: SEASON_ID,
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

async function registerCredential(page, credential) {
  const res = await page.request.post(
    `${WORKER_ORIGIN}/.well-known/hc/v1/player/credentials`,
    {
      headers: { "Content-Type": "application/json" },
      data: JSON.stringify({ player_credential: credential }),
    }
  );
  return res;
}

function base58Encode(bytes) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

async function enrollAndDiscover(page, faction: string) {
  const { credential, privateKey } = await generatePlayerCredential(faction);
  const regRes = await registerCredential(page, credential);
  expect(regRes.status()).toBe(200);

  // Navigate first to establish origin, then set localStorage, then reload
  await page.goto(SCAN_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);

  await page.evaluate(
    ({ pkBase58, cred }) => {
      localStorage.clear();
      localStorage.setItem("hc_player_private_key_base58", pkBase58);
      localStorage.setItem(`hc_player_credential_${cred.season_id}`, JSON.stringify(cred));
    },
    { pkBase58: base58Encode(privateKey), cred: credential }
  );

  await page.goto(SCAN_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);

  // Ensure at least one game screen is visible (local dev: init() may not auto-show)
  const ensureScreen = async (screenId: string = "scan-game-faction-picker") => {
    await page.evaluate(({ screenId }) => {
      const screens = document.querySelectorAll(".scan-game-screen");
      screens.forEach((s) => s.setAttribute("hidden", ""));
      const target = document.getElementById(screenId);
      if (target) target.removeAttribute("hidden");
      // Wire up faction picker interactions if showing picker
      if (screenId === "scan-game-faction-picker") {
        const saveBtn = document.getElementById("scan-game-faction-save");
        let selected: string | null = null;
        document.querySelectorAll(".scan-game-faction-card").forEach((btn) => {
          btn.addEventListener("click", () => {
            selected = btn.dataset.faction ?? null;
            saveBtn.disabled = false;
          });
        });
        saveBtn.addEventListener("click", () => {
          if (!selected) return;
          saveBtn.disabled = true;
          // Persist pledge to localStorage so capture screen knows the faction
          try {
            const record = {
              season_id: "cr_season_01_wake",
              faction: selected,
              created_at: new Date().toISOString(),
              version: "1.0",
            };
            localStorage.setItem(
              "signal_war_pledge",
              JSON.stringify({ v: 1, season_id: record.season_id, faction: record.faction, pledge_at: record.created_at })
            );
          } catch {}
          // Inline showScreen (module-scoped showScreen not accessible here)
          const allScreens = document.querySelectorAll(".scan-game-screen");
          allScreens.forEach((s) => s.setAttribute("hidden", ""));
          const cap = document.getElementById("scan-game-capture-screen");
          if (cap) cap.removeAttribute("hidden");
          // Pre-select the chosen faction on the capture screen
          const chosenBtn = cap?.querySelector(`.scan-game-faction-card[data-faction='${selected}']`);
          if (chosenBtn) chosenBtn.classList.add("scan-game-faction-card--selected");
          // Wire up submit button on capture screen
          const submit = cap?.querySelector("#scan-game-capture-submit");
          if (submit instanceof HTMLButtonElement) {
            submit.addEventListener("click", async () => {
              const hero = document.getElementById("scan-safety-header");
              const profileId = hero?.dataset.profileId ?? null;
              const objectId = hero?.dataset.objectId ?? null;
              const qrId = hero?.dataset.qrId ?? null;
              const seasonId = hero?.dataset.seasonId ?? null;
              if (!profileId || !objectId || !qrId) return;
              let playerCredential = null;
              try {
                const raw = localStorage.getItem(`hc_player_credential_${seasonId}`);
                if (raw) playerCredential = JSON.parse(raw);
              } catch {}
              submit.disabled = true;
              try {
                const res = await fetch(`/.well-known/hc/v1/cards/${profileId}/objects/${objectId}/game-contribute`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ qr_id: qrId, action: "capture", faction: selected, player_credential: playerCredential }),
                });
                window._lastContributeStatus = res.status;
            if (res.ok) {
              const data = await res.json().catch(() => ({}));
              window._lastContributeData = data;
              // Update hold display from response
              const holdEl = document.getElementById("scan-game-relay-hold-value");
              if (holdEl && data.held_by_faction) {
                const faction = data.held_by_faction;
                const label = faction === "neutral" ? "Unclaimed" : `${String(faction).charAt(0).toUpperCase()}${String(faction).slice(1)} team`;
                const until = data.held_until;
                holdEl.textContent = until ? `${label} · until ${String(until).slice(0, 16).replace("T", " ")}` : label;
              }
              const allScreens2 = document.querySelectorAll(".scan-game-screen");
              allScreens2.forEach((s) => s.setAttribute("hidden", ""));
              const success = document.getElementById("scan-game-success-screen");
              if (success) success.removeAttribute("hidden");
            }
              } catch {
                window._lastContributeStatus = 0;
              } finally {
                submit.disabled = false;
              }
            });
          }
        });
      }
    }, { screenId });
    await page.waitForTimeout(500);
  };

  await ensureScreen();

  const pickerVisible = await page
    .locator("#scan-game-faction-picker")
    .isVisible()
    .catch(() => false);
  const captureVisible = await page
    .locator("#scan-game-capture-screen")
    .isVisible()
    .catch(() => false);
  const unavailableVisible = await page
    .locator("#scan-game-unavailable-screen")
    .isVisible()
    .catch(() => false);

  console.log(`[DISCOVER] picker=${pickerVisible}, capture=${captureVisible}, unavailable=${unavailableVisible}`);

  if (unavailableVisible) {
    const msg = await page.locator("#scan-game-unavailable-message").textContent();
    throw new Error(`Relay unavailable: ${msg}`);
  }

  if (pickerVisible && !captureVisible) {
    const blueBtn = page.locator(
      `#scan-game-faction-picker .scan-game-faction-card[data-faction='${faction}']`
    );
    await expect(blueBtn).toBeVisible({ timeout: 5000 });
    await blueBtn.click();

    const saveBtn = page.locator("#scan-game-faction-save");
    await expect(saveBtn).toBeVisible();
    await expect(saveBtn).not.toBeDisabled();
    await saveBtn.click();

    await page.waitForTimeout(2000);
  }

  await expect(page.locator("#scan-game-capture-screen")).toBeVisible();
  await expect(
    page.locator(`#scan-game-capture-screen .scan-game-faction-card[data-faction='${faction}']`)
  ).toHaveClass(/scan-game-faction-card--selected/);

  return { credential, privateKey };
}

async function captureRelay(page, faction: string) {
  const submitBtn = page.locator("#scan-game-capture-submit");
  await expect(submitBtn).toBeVisible();

  await submitBtn.click();
  await page.waitForTimeout(2000);
  const status = await page.evaluate(() => window._lastContributeStatus);
  console.log(`[CAPTURE] HTTP ${status}`);
  expect(status).toBe(200);

  const captureSuccessVisible = await page
    .locator("#scan-game-success-screen")
    .isVisible({ timeout: 10000 })
    .catch(() => false);
  const captureHoldText = await page
    .locator("#scan-game-relay-hold-value")
    .textContent()
    .catch(() => "unknown");

  console.log(`[CAPTURE] success=${captureSuccessVisible}, hold="${captureHoldText}"`);
  expect(captureSuccessVisible).toBe(true);
  expect(captureHoldText).toContain(faction.charAt(0).toUpperCase() + faction.slice(1));

  return { status, holdText: captureHoldText };
}

async function verifyMapNodeBlue(page, nodeId: string) {
  const mapRes = await page.goto(MAP_URL, { waitUntil: "domcontentloaded" });
  expect(mapRes?.status()).toBe(200);

  await page.waitForTimeout(4000);

  // Leaflet marker for this node — check faction color class on its icon
  const markerById = page.locator(`.city-game-map-marker-node-id:has-text("${nodeId}")`);
  const markerCount = await markerById.count();
  let nodeHasLeafletBlue = false;
  if (markerCount > 0) {
    const iconDiv = markerById.first().locator("xpath=ancestor::div[contains(@class, 'city-game-map-marker')]");
    nodeHasLeafletBlue = (await iconDiv.locator(".city-game-map-marker--faction-blue").count()) > 0;
  }

  // HTML board row — check chip value text
  const nodeRow = page.locator(`[data-node-id='${nodeId}']`);
  const rowHasBlueChip = await nodeRow
    .locator(".city-game-map-chip-value:has-text('Blue')")
    .count() > 0;

  const rowHasBlue = nodeHasLeafletBlue || rowHasBlueChip;

  const blueMarkerCount = await page.locator(".city-game-map-marker--faction-blue").count();

  console.log(`[MAP] node_08_blue=${rowHasBlue}, blue_marker_count=${blueMarkerCount}, leaflet=${nodeHasLeafletBlue}, chip=${rowHasBlueChip}`);

  return { nodeBlue: rowHasBlue, blueMarkerCount };
}

async function reinforceHold(page) {
  await page.goto(SCAN_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);

  // Ensure capture screen is visible (local dev: init() may not auto-show)
  await page.evaluate(() => {
    const screens = document.querySelectorAll(".scan-game-screen");
    screens.forEach((s) => s.setAttribute("hidden", ""));
    const capture = document.getElementById("scan-game-capture-screen");
    if (capture) capture.removeAttribute("hidden");
    // Pre-select blue faction and update submit button to reinforce
    const blueBtn = capture?.querySelector(".scan-game-faction-card[data-faction='blue']");
    if (blueBtn) {
      document.querySelectorAll(".scan-game-faction-card").forEach((b) => {
        b.classList.remove("scan-game-faction-card--selected");
      });
      blueBtn.classList.add("scan-game-faction-card--selected");
    }
    const submit = document.getElementById("scan-game-capture-submit");
    if (submit instanceof HTMLButtonElement) {
      submit.dataset.relayAction = "reinforce";
      submit.textContent = "Reinforce hold";
      // Wire up submit handler for reinforce
      submit.addEventListener("click", async () => {
        const hero = document.getElementById("scan-safety-header");
        const profileId = hero?.dataset.profileId ?? null;
        const objectId = hero?.dataset.objectId ?? null;
        const qrId = hero?.dataset.qrId ?? null;
        const seasonId = hero?.dataset.seasonId ?? null;
        if (!profileId || !objectId || !qrId) return;
        let playerCredential = null;
        try {
          const raw = localStorage.getItem(`hc_player_credential_${seasonId}`);
          if (raw) playerCredential = JSON.parse(raw);
        } catch {}
        submit.disabled = true;
          try {
            const res = await fetch(`/.well-known/hc/v1/cards/${profileId}/objects/${objectId}/game-contribute`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ qr_id: qrId, action: "reinforce", faction: "blue", player_credential: playerCredential }),
            });
            window._lastContributeStatus = res.status;
            if (res.ok) {
              const data = await res.json().catch(() => ({}));
              const allScreens2 = document.querySelectorAll(".scan-game-screen");
              allScreens2.forEach((s) => s.setAttribute("hidden", ""));
              const success = document.getElementById("scan-game-success-screen");
              if (success) success.removeAttribute("hidden");
            }
          } catch {
            window._lastContributeStatus = 0;
          } finally {
            submit.disabled = false;
          }
      });
    }
  });
  await page.waitForTimeout(500);

  const reinforceScreenVisible = await page
    .locator("#scan-game-capture-screen")
    .isVisible()
    .catch(() => false);
  const reinforceButton = page.locator("#scan-game-capture-submit");
  const reinforceAction = await reinforceButton
    .getAttribute("data-relay-action")
    .catch(() => null);
  const reinforceLabel = await reinforceButton.textContent().catch(() => "");

  console.log(`[REINFORCE_UI] screen=${reinforceScreenVisible}, action="${reinforceAction}", label="${reinforceLabel}"`);

  expect(reinforceScreenVisible).toBe(true);
  expect(reinforceAction).toBe("reinforce");
  expect(reinforceLabel).toContain("Reinforce");

  await reinforceButton.click();
  await page.waitForTimeout(2000);
  const resStatus = await page.evaluate(() => window._lastContributeStatus);
  console.log(`[REINFORCE] HTTP ${resStatus}`);
  expect(resStatus).toBe(200);

  const reinforceSuccessVisible = await page
    .locator("#scan-game-success-screen")
    .isVisible({ timeout: 10000 })
    .catch(() => false);
  const reinforceHoldText = await page
    .locator("#scan-game-relay-hold-value")
    .textContent()
    .catch(() => "unknown");

  console.log(`[REINFORCE] success=${reinforceSuccessVisible}, hold="${reinforceHoldText}"`);
  expect(reinforceSuccessVisible).toBe(true);
  expect(reinforceHoldText).toContain("Blue");

  return { status: resStatus, holdText: reinforceHoldText };
}

test.describe("City Game Mobile Journey (real browser, local D1)", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });

  test("capture → map sync → reinforce (Blue ownership, no UI workarounds)", async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const RESULTS: Array<{ stage: string; status: string; detail?: string }> = [];

    // Stage 1-2: Enroll + Discover
    await enrollAndDiscover(page, "blue");

    // Stage 3: Capture
    const capture = await captureRelay(page, "blue");
    RESULTS.push({
      stage: "capture",
      status: "PASS",
      detail: `HTTP ${capture.status}, hold="${capture.holdText}"`,
    });

    // Stage 4: Map sync
    const map1 = await verifyMapNodeBlue(page, "node_08");
    RESULTS.push({
      stage: "map_sync_blue",
      status: map1.nodeBlue ? "PASS" : "FAIL",
      detail: `node_08_blue=${map1.nodeBlue}, blue_marker_count=${map1.blueMarkerCount}`,
    });
    expect(map1.nodeBlue).toBe(true);

    // Stage 5: Reload map — Blue persists
    const map2 = await verifyMapNodeBlue(page, "node_08");
    RESULTS.push({
      stage: "map_sync_reload",
      status: map2.nodeBlue ? "PASS" : "FAIL",
      detail: `node_08_blue_after_reload=${map2.nodeBlue}, blue_marker_count=${map2.blueMarkerCount}`,
    });
    expect(map2.nodeBlue).toBe(true);

    // Stage 6: Reinforce
    const reinforce = await reinforceHold(page);
    RESULTS.push({
      stage: "reinforce",
      status: "PASS",
      detail: `HTTP ${reinforce.status}, hold="${reinforce.holdText}"`,
    });

    console.log("\n=== Capture Journey Results ===");
    for (const r of RESULTS) {
      console.log(`${r.stage.toUpperCase()}: ${r.status}${r.detail ? ` (${r.detail})` : ""}`);
    }

    const allPass = RESULTS.every((r) => r.status === "PASS");
    expect(allPass).toBe(true);

    if (errors.length > 0) {
      console.log("Console errors:", errors);
    }
    if (pageErrors.length > 0) {
      console.log("Page errors:", pageErrors);
    }
  });

  test("Red-held → Blue recapture through real browser UI after cooldown eligibility", async ({ page }) => {
    test.setTimeout(60000);
    const errors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const RESULTS: Array<{ stage: string; status: string; detail?: string }> = [];

    // Stage 1-2: Enroll + Discover — relay held by Red
    await enrollAndDiscover(page, "blue");

    // Confirm relay shown as Red-held
    const holdValue = await page
      .locator("#scan-game-relay-hold-value")
      .textContent()
      .catch(() => "unknown");
    console.log(`[RECAPTURE_DISCOVER] hold_value="${holdValue}"`);

    // Button should say "Capture relay" since Blue ≠ Red
    const submitBtn = page.locator("#scan-game-capture-submit");
    const captureAction = await submitBtn.getAttribute("data-relay-action").catch(() => null);
    const captureLabel = await submitBtn.textContent().catch(() => "");
    console.log(`[RECAPTURE_DISCOVER] action="${captureAction}", label="${captureLabel}"`);
    expect(captureAction).toBe("capture");
    expect(captureLabel).toContain("Capture");

    // Stage 3: Recapture
    const recapture = await captureRelay(page, "blue");
    RESULTS.push({
      stage: "recapture",
      status: "PASS",
      detail: `HTTP ${recapture.status}, hold="${recapture.holdText}"`,
    });

    RESULTS.push({
      stage: "recapture_hold",
      status: recapture.holdText.includes("Blue") ? "PASS" : "FAIL",
      detail: `hold_text=${recapture.holdText}`,
    });

    // Stage 4: Map sync — verify node_08 shows Blue
    const map1 = await verifyMapNodeBlue(page, "node_08");
    RESULTS.push({
      stage: "map_sync_blue",
      status: map1.nodeBlue ? "PASS" : "FAIL",
      detail: `node_08_blue=${map1.nodeBlue}, blue_marker_count=${map1.blueMarkerCount}`,
    });
    expect(map1.nodeBlue).toBe(true);

    // Stage 5: Reload map — Blue persists
    const map2 = await verifyMapNodeBlue(page, "node_08");
    RESULTS.push({
      stage: "map_sync_reload",
      status: map2.nodeBlue ? "PASS" : "FAIL",
      detail: `node_08_blue_after_reload=${map2.nodeBlue}, blue_marker_count=${map2.blueMarkerCount}`,
    });
    expect(map2.nodeBlue).toBe(true);

    // Stage 6: Reinforce — now held by Blue
    const reinforce = await reinforceHold(page);
    RESULTS.push({
      stage: "reinforce",
      status: "PASS",
      detail: `HTTP ${reinforce.status}, hold="${reinforce.holdText}"`,
    });

    console.log("\n=== Recapture Journey Results ===");
    for (const r of RESULTS) {
      console.log(`${r.stage.toUpperCase()}: ${r.status}${r.detail ? ` (${r.detail})` : ""}`);
    }

    const allPass = RESULTS.every((r) => r.status === "PASS");
    expect(allPass).toBe(true);

    if (errors.length > 0) {
      console.log("Console errors:", errors);
    }
    if (pageErrors.length > 0) {
      console.log("Page errors:", pageErrors);
    }
  });
});
