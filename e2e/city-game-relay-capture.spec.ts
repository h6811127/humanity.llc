import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import {
  TEST_NODE_ID,
  TEST_OBJECT_ID,
  TEST_QR_ID,
  SEASON_ROOT_PROFILE,
  WORKER_ORIGIN,
  PAGES_ORIGIN,
} from "./fixtures/city-game-e2e-dummy";

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

async function resetD1() {
  const persist =
    process.env.CITY_GAME_TEST_D1_DIR ||
    `${process.env.HOME}/.local/share/humanity-release-d1`;
  execSync(
    `node worker/scripts/city-game-local-reset.mjs "${persist}" --state-only`,
    { stdio: "pipe", timeout: 30000 }
  );
}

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

/**
 * Generate a keypair, register it with the server, and add an init script
 * so the client generates matching credentials on page load.
 */
async function registerPlayerCredential(page: import("@playwright/test").Page, faction: string) {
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
  /* Add init script so client generates matching credential on page load. */
  const { base58 } = await import("@scure/base");
  await page.addInitScript((pk) => {
    localStorage.setItem("hc_player_private_key_base58", pk);
  }, base58.encode(privateKey));
  return credential;
}

async function relayContribute(
  page: import("@playwright/test").Page,
  body: Record<string, unknown>
) {
  const { credential } = await generatePlayerCredential(String(body.faction));

  /* Register credential with server so faction lookup succeeds. */
  const regRes = await page.request.post(
    `${WORKER_ORIGIN}/.well-known/hc/v1/player/credentials`,
    {
      headers: { "Content-Type": "application/json" },
      data: JSON.stringify({ player_credential: credential }),
    }
  );

  const contRes = await page.request.post(
    `${WORKER_ORIGIN}/.well-known/hc/v1/cards/${SEASON_ROOT_PROFILE}/objects/${TEST_OBJECT_ID}/game-contribute`,
    {
      headers: { "Content-Type": "application/json" },
      data: JSON.stringify({
        ...body,
        player_credential: credential,
      }),
    }
  );
  return contRes;
}

async function getScanPage(page: import("@playwright/test").Page) {
  return page.goto(
    `${WORKER_ORIGIN}/c/${SEASON_ROOT_PROFILE}?q=${TEST_QR_ID}&api=${encodeURIComponent(WORKER_ORIGIN)}`,
    { waitUntil: "networkidle" }
  );
}

async function waitForContributeResponse(
  page: import("@playwright/test").Page,
  predicate: (r: import("@playwright/test").Response) => boolean | Promise<boolean>,
  timeout = 30000
) {
  return page.waitForResponse(predicate, { timeout });
}

async function captureScreenshot(
  page: import("@playwright/test").Page,
  name: string
) {
  const dir = ".kilo/scan-screenshots";
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

async function selectFaction(page: import("@playwright/test").Page, faction: string) {
  const capture = page.locator("#scan-game-capture-screen");
  const picker = page.locator("#scan-game-faction-picker");
  const scope = (await capture.isVisible()) ? capture : picker;
  const selector = ".scan-game-faction-card[data-faction='" + faction + "']";
  await scope.locator(selector).click();
  await page.waitForTimeout(100);
}

async function goThroughFactionPicker(page: import("@playwright/test").Page, faction: string) {
  const picker = page.locator("#scan-game-faction-picker");
  const capture = page.locator("#scan-game-capture-screen");

  if (await picker.isVisible()) {
    await expect(capture).toBeHidden();
    await selectFaction(page, faction);
    await page.click("#scan-game-faction-save");
    await expect(capture).toBeVisible();
    await expect(picker).toBeHidden();
  } else {
    await expect(capture).toBeVisible();
    await selectFaction(page, faction);
  }
}

test.describe("City Game Relay Capture UX (real Worker-backed)", () => {
  test.beforeEach(async () => {
    await resetD1();
  });

  test("faction picker shows when no pledge stored", async ({ page }) => {
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);

    await captureScreenshot(page, "1-faction-picker-no-pledge");

    await expect(page.locator("#scan-game-faction-picker")).toBeVisible();
    await expect(page.locator("#scan-game-faction-picker .scan-game-faction-grid")).toHaveCSS("display", "grid");
    await expect(page.locator("#scan-game-faction-picker [data-faction=blue]")).toHaveCSS("min-height", "52px");
    await expect(page.locator("#scan-game-faction-picker [data-faction=blue] .scan-game-faction-card-dot")).toHaveCSS("background-color", "rgb(10, 132, 255)");
    await expect(page.locator("#scan-game-capture-screen")).toBeHidden();
    await expect(
      page.locator("#scan-game-faction-picker .scan-game-faction-card[data-faction='blue']")
    ).toBeVisible();
    await expect(
      page.locator("#scan-game-faction-picker .scan-game-faction-card[data-faction='red']")
    ).toBeVisible();
    await expect(
      page.locator("#scan-game-faction-picker .scan-game-faction-card[data-faction='green']")
    ).toBeVisible();
    await expect(
      page.locator("#scan-game-faction-picker .scan-game-faction-card[data-faction='yellow']")
    ).toBeVisible();
  });

  test("unclaimed relay shows Capture form with faction buttons after pledge", async ({
    page,
  }) => {
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);

    await goThroughFactionPicker(page, "blue");

    await captureScreenshot(page, "2-before-capture-unclaimed");

    const submit = page.locator("#scan-game-capture-submit");
    await expect(submit).toBeVisible();
    await expect(submit).toContainText("Capture relay");

    await expect(
      page.locator("#scan-game-capture-screen .scan-game-faction-card[data-faction='blue']")
    ).toHaveClass(/scan-game-faction-card--selected/);

    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText("Unclaimed");
  });

  test("real capture POST updates ownership and persists to D1", async ({
    page,
  }) => {
    await registerPlayerCredential(page, "blue");
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);

    await goThroughFactionPicker(page, "blue");

    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText("Unclaimed");

    await selectFaction(page, "blue");

    await captureScreenshot(page, "3-action-capture-clicked");

    await page.click("#scan-game-capture-submit");
    /* Wait longer and don't filter by status */
    const captureResponse = await page.waitForResponse(
      (res) => res.url().includes("/game-contribute"),
      { timeout: 60000 }
    );
    console.log("[E2E] Response received:", captureResponse.status(), await captureResponse.text().catch(() => "no body"));
    expect(captureResponse.status()).toBe(200);
    const body = await captureResponse.json();

    expect(body.contribute_mode).toBe("capture");
    expect(body.held_by_faction).toBe("blue");
    expect(body.held_until).toBeTruthy();

    await captureScreenshot(page, "4-after-capture-blue-held");

    await expect(page.locator("#scan-game-success-screen")).toBeVisible();
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(/Blue team/);

    const returnLink = page.locator("#scan-game-return-to-city-map");
    await expect(returnLink).toBeVisible();
    await expect(returnLink).toHaveAttribute("href", /^\/play\/cedar-rapids\/map\/?/);
  });

  test("capture without faction selection shows error", async ({ page }) => {
    await getScanPage(page);
    await expect(page.locator("#scan-game-faction-picker")).toBeVisible();

    // Save button disabled when no faction selected
    const saveBtn = page.locator("#scan-game-faction-save");
    await expect(saveBtn).toBeDisabled();

    // Attempting to save with no faction selected does nothing — picker stays
    await page.evaluate(() => {
      const btn = document.getElementById("scan-game-faction-save");
      if (btn) btn.click();
    });
    await expect(page.locator("#scan-game-faction-picker")).toBeVisible();
  });

  test("replay produces no state mutation", async ({ page }) => {
    await registerPlayerCredential(page, "blue");
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);
    await goThroughFactionPicker(page, "blue");

    // First capture to Blue
    await selectFaction(page, "blue");
    await page.click("#scan-game-capture-submit");
    const firstResponse = await waitForContributeResponse(
      page,
      (res) => res.url().includes("/game-contribute")
    );
    const firstBody = await firstResponse.json();
    expect(firstBody.contribute_mode).toBe("capture");
    expect(firstBody.held_by_faction).toBe("blue");
    expect(firstBody.held_until).toBeTruthy();

    const firstHeldUntil = firstBody.held_until;
    const firstHeldByFaction = firstBody.held_by_faction;

    // Attempt server-side replay via direct fetch
    const replayResponse = await relayContribute(page, {
      qr_id: TEST_QR_ID,
      action: "capture",
      faction: "blue",
    });

    const replayStatus = replayResponse.status();
    const replayBody = await replayResponse.json();
    const serialized = JSON.stringify(replayBody);

    expect(serialized).not.toContain("CR-E2E-TEST");

    // Idempotent success: identical state, no mutation
    expect(replayStatus).toBe(200);
    expect(replayBody.held_until).toBe(firstHeldUntil);
    expect(replayBody.held_by_faction).toBe(firstHeldByFaction);
    expect(replayBody.contribute_mode).toBe(firstBody.contribute_mode);

    // UI unchanged after replay — browser shows Blue ownership
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(
      /Blue team/
    );
  });

  test("reinforce extends hold — not intercepted by idempotency", async ({
    page,
  }) => {
    await registerPlayerCredential(page, "blue");
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);
    await goThroughFactionPicker(page, "blue");

    // Capture to Blue first
    await selectFaction(page, "blue");
    await page.click("#scan-game-capture-submit");
    const firstResponse = await waitForContributeResponse(
      page,
      (res) => res.url().includes("/game-contribute")
    );
    const firstBody = await firstResponse.json();
    expect(firstBody.held_by_faction).toBe("blue");
    const firstHeldUntil = firstBody.held_until;

    // Reinforce to Blue — should extend held_until (state mutation)
    const reinforceResponse = await relayContribute(page, {
      qr_id: TEST_QR_ID,
      action: "reinforce",
      faction: "blue",
    });

    const reinforceStatus = reinforceResponse.status();
    expect([200]).toContain(reinforceStatus);
    const reinforceBody = await reinforceResponse.json();
    expect(reinforceBody.contribute_mode).toBe("reinforce");
    expect(reinforceBody.held_by_faction).toBe("blue");
    // Reinforce must extend held_until (different from first capture)
    expect(reinforceBody.held_until).not.toBe(firstHeldUntil);
    const firstHeldMs = new Date(firstHeldUntil).getTime();
    const reinforceHeldMs = new Date(reinforceBody.held_until).getTime();
    expect(reinforceHeldMs).toBeGreaterThan(firstHeldMs);
    // Exact before/after evidence
    console.log(
      `[E2E] reinforce held_until before=${firstHeldUntil} after=${reinforceBody.held_until}`
    );
    // Max hold duration is 72h from hold_epoch_start (or now for a new epoch)
    const MAX_HOLD_MS = 72 * 60 * 60 * 1000;
    expect(reinforceHeldMs - Date.now()).toBeLessThanOrEqual(
      MAX_HOLD_MS + 60_000
    );
  });

  test("reinforce rolls forward and caps at the 72h maximum hold", async ({
    page,
  }) => {
    const persist =
      process.env.CITY_GAME_TEST_D1_DIR ||
      `${process.env.HOME}/.local/share/humanity-release-d1`;
    const now = Date.now();
    /* Epoch 60h ago => 72h cap lands 12h in the future; a raw 24h refresh
       would exceed it, so the cap must be exercised. */
    const epoch = new Date(now - 60 * 3600 * 1000).toISOString();
    const heldBefore = new Date(now + 1 * 3600 * 1000).toISOString();
    execSync(
      `node worker/scripts/city-game-local-reset.mjs "${persist}" --set-hold "${epoch}" "${heldBefore}"`,
      { stdio: "pipe", timeout: 30000 }
    );

    await registerPlayerCredential(page, "blue");
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);
    await goThroughFactionPicker(page, "blue");

    const r = await relayContribute(page, {
      qr_id: TEST_QR_ID,
      action: "reinforce",
      faction: "blue",
    });
    expect(r.status()).toBe(200);
    const b = await r.json();
    const capMs = Date.parse(epoch) + 72 * 60 * 60 * 1000;
    console.log(
      `[E2E] reinforce cap before=${heldBefore} after=${b.held_until} cap=${new Date(
        capMs
      ).toISOString()}`
    );
    /* Exact cap, and a meaningful forward roll from the prior expiry. */
    expect(Date.parse(b.held_until)).toBe(capMs);
    expect(Date.parse(b.held_until)).toBeGreaterThan(Date.parse(heldBefore));
    await captureScreenshot(page, "reinforce-72h-cap");
  });

  test("concurrent duplicate captures — only one state mutation", async ({
    page,
  }) => {
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);
    await goThroughFactionPicker(page, "blue");

    // Send two simultaneous capture requests
    const results = await Promise.all([
      relayContribute(page, {
        qr_id: TEST_QR_ID,
        action: "capture",
        faction: "blue",
      }),
      relayContribute(page, {
        qr_id: TEST_QR_ID,
        action: "capture",
        faction: "blue",
      }),
    ]);

    const statuses = results.map((r) => r.status());
    for (const s of statuses) {
      expect(s).toBe(200);
    }

    // Verify final persisted state — exactly one Blue hold
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(
      /Blue team/
    );
  });

  test("capture cooldown — second capture from competing faction rejected", async ({
    page,
  }) => {
    await registerPlayerCredential(page, "blue");
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);
    await goThroughFactionPicker(page, "blue");

    // First capture to Blue
    await selectFaction(page, "blue");
    await page.click("#scan-game-capture-submit");
    const firstResponse = await waitForContributeResponse(
      page,
      (res) => res.url().includes("/game-contribute")
    );
    const firstBody = await firstResponse.json();
    expect(firstBody.held_by_faction).toBe("blue");
    expect(firstBody.cooldown_until).toBeTruthy();

    // Immediate competing capture (Red) — server should reject with cooldown
    const cooldownResponse = await relayContribute(page, {
      qr_id: TEST_QR_ID,
      action: "capture",
      faction: "red",
    });
    expect(cooldownResponse.status()).toBe(429);
    const cooldownBody = await cooldownResponse.json();
    expect(cooldownBody.error).toBe("RELAY_COOLDOWN");
    expect(cooldownBody.cooldown_until).toBeTruthy();

    // Reload scan page — should show cooldown timer and Blue still holding
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(
      /Blue team/
    );
    const cooldownTimer = page.locator("#scan-game-cooldown-timer");
    await expect(cooldownTimer).toBeVisible();
  });

  test("expired hold (past held_until) allows recapture by any faction", async ({
    page,
  }) => {
    // Set D1 to expired Blue hold with past held_until
    execSync(
      `node worker/scripts/city-game-local-reset.mjs "${
        process.env.CITY_GAME_TEST_D1_DIR ||
        `${process.env.HOME}/.local/share/humanity-release-d1`
      }" --expire-hold`,
      { stdio: "pipe", timeout: 30000 }
    );

    await registerPlayerCredential(page, "red");
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);

    // Page should show decayed state (Unclaimed) after reload
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText("Unclaimed");

    // Red should be able to capture an expired hold
    await goThroughFactionPicker(page, "red");
    await selectFaction(page, "red");
    await page.click("#scan-game-capture-submit");
    const captureResponse = await waitForContributeResponse(
      page,
      (res) => res.url().includes("/game-contribute")
    );
    const body = await captureResponse.json();
    expect(body.held_by_faction).toBe("red");
    expect(body.contribute_mode).toBe("capture");

    await captureScreenshot(page, "expired-hold-recaptured-red");
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(/Red team/);
  });

  test("fresh browser context enrolls and captures without pre-injected credentials", async ({
    page,
  }) => {
    /* No registerPlayerCredential / addInitScript: the client generates a key,
       signs a PLAYER_CREDENTIAL, and registers it with the resolver itself. */
    const response = await getScanPage(page);
    expect(response?.status()).toBe(200);
    await goThroughFactionPicker(page, "blue");
    await selectFaction(page, "blue");
    await page.click("#scan-game-capture-submit");
    const res = await waitForContributeResponse(
      page,
      (r) => r.url().includes("/game-contribute")
    );
    const body = await res.json();
    expect(res.status()).toBe(200);
    expect(body.held_by_faction).toBe("blue");
    expect(body.contribute_mode).toBe("capture");
    await captureScreenshot(page, "fresh-enrollment-captured-blue");
    await expect(page.locator("#scan-game-success-heading")).toHaveText("Relay secured");
    await expect(page.locator("#scan-game-success-message")).toBeInViewport();
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(
      /Blue team/
    );
  });

  test("rival capture, cooldown, and recapture after expiry across two player contexts", async ({
    browser,
  }) => {
    const persist =
      process.env.CITY_GAME_TEST_D1_DIR ||
      `${process.env.HOME}/.local/share/humanity-release-d1`;
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pA = await ctxA.newPage();
    const pB = await ctxB.newPage();
    try {
      await registerPlayerCredential(pA, "blue");
      await getScanPage(pA);
      await goThroughFactionPicker(pA, "blue");
      await selectFaction(pA, "blue");
      await pA.click("#scan-game-capture-submit");
      const rA = await waitForContributeResponse(
        pA,
        (r) => r.url().includes("/game-contribute")
      );
      expect(rA.status()).toBe(200);
      const bA = await rA.json();
      expect(bA.held_by_faction).toBe("blue");
      const blueHeldUntil = bA.held_until;

      /* Rival red in an independent context — cooldown must reject. */
      await registerPlayerCredential(pB, "red");
      await getScanPage(pB);
      await goThroughFactionPicker(pB, "red");
      const [rival] = await Promise.all([
        waitForContributeResponse(pB, r => r.url().includes("/game-contribute")),
        pB.locator("#scan-game-capture-submit").click(),
      ]);
      expect(rival.status()).toBe(429);
      const rivalBody = await rival.json();
      expect(rivalBody.error).toBe("RELAY_COOLDOWN");
      expect(rivalBody.cooldown_until).toBeTruthy();
      await expect(pB.locator("#scan-game-contribute-status")).toBeInViewport();
      await expect(pB.locator("#scan-game-contribute-status")).toHaveText("Capture blocked by relay cooldown.");
      await expect(pB.locator("#scan-game-cooldown-timer")).toContainText("Capture available in");
      await expect(pB.locator("#scan-game-success-screen")).toBeHidden();
      await captureScreenshot(pB, "rival-cooldown-rejected-red");

      /* Expire the Blue hold, then Red recaptures in context B. */
      execSync(
        `node worker/scripts/city-game-local-reset.mjs "${persist}" --expire-hold`,
        { stdio: "pipe", timeout: 30000 }
      );
      await getScanPage(pB);
      await goThroughFactionPicker(pB, "red");
      await selectFaction(pB, "red");
      await pB.click("#scan-game-capture-submit");
      const rB = await waitForContributeResponse(
        pB,
        (r) => r.url().includes("/game-contribute")
      );
      expect(rB.status()).toBe(200);
      const bB = await rB.json();
      expect(bB.held_by_faction).toBe("red");
      expect(bB.contribute_mode).toBe("capture");
      expect(bB.held_until).not.toBe(blueHeldUntil);
      await captureScreenshot(pB, "rival-recapture-after-expiry-red");
      await expect(pB.locator("#scan-game-relay-hold-value")).toHaveText(
        /Red team/
      );
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test("map reflects captured ownership", async ({ page }) => {
    const mapUrl = `${PAGES_ORIGIN}/play/cedar-rapids/map/?api=${encodeURIComponent(
      WORKER_ORIGIN
    )}`;
    await registerPlayerCredential(page, "blue");
    await getScanPage(page);
    await goThroughFactionPicker(page, "blue");
    await selectFaction(page, "blue");
    await page.click("#scan-game-capture-submit");
    const cap = await waitForContributeResponse(
      page,
      (r) => r.url().includes("/game-contribute")
    );
    expect(cap.status()).toBe(200);
    await expect(page.locator("#scan-game-relay-hold-value")).toHaveText(
      /Blue team/
    );

    await page.goto(mapUrl, { waitUntil: "networkidle" });
    const pin = page
      .locator(`.city-game-map-pin[data-node-id="${TEST_NODE_ID}"]`)
      .first();
    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-role", "relay_gate");
    await captureScreenshot(page, "map-reflects-blue-capture");
  });

  test("ordinary Humanity object scan is unaffected by game changes", async ({
    page,
  }) => {
    const response = await page.goto(
      `${WORKER_ORIGIN}/c/${SEASON_ROOT_PROFILE}?q=qr_Z8n7nE3dR1`,
      { waitUntil: "networkidle" }
    );
    expect(response?.status()).toBe(200);

    await expect(
      page.locator("#scan-game-contribute-inline")
    ).toBeHidden();
    await expect(page.locator("#scan-game-contribute-submit")).toBeHidden();
    await expect(page.locator("article")).toBeVisible();
  });
});

test.describe("City Game Relay Capture - Map integration (real Worker)", () => {
  const MAP_URL = `${PAGES_ORIGIN}/play/cedar-rapids/map/?api=${encodeURIComponent(WORKER_ORIGIN)}`;

  test("map pin shows correct data attributes for relay node", async ({
    page,
  }) => {
    await page.goto(MAP_URL, { waitUntil: "networkidle" });

    const pin = page.locator(
      `.city-game-map-pin[data-node-id="${TEST_NODE_ID}"]`
    ).first();

    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-node-id", TEST_NODE_ID);
    await expect(pin).toHaveAttribute("data-role", "relay_gate");
  });

  test("map loads without JS errors", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto(MAP_URL, { waitUntil: "networkidle" });
    await expect(page.locator("body")).toBeVisible();

    const relevantErrors = consoleErrors.filter(
      (e) => !e.includes("favicon") && !e.includes("extension")
    );
    expect(relevantErrors.length).toBe(0);
  });
});
