/**
 * Cedar Rapids city game — relay capture/reinforce UX (six screens).
 * Visual faction buttons, no manual site-code input, immediate confirmation.
 */
import { postGameContributeUrl, resolverApiOrigin } from "./hc-sign.mjs";
import { resolverErrorMessage } from "./resolver-user-error-core.mjs";
import {
  SIGNAL_WAR_PLEDGE_STORAGE_KEY,
  buildFactionPledgeRecord,
  readFactionPledgeForSeason,
  serializeFactionPledgeRecord,
  resolveRelayPreselectedFaction,
} from "./city-game-signal-war-core.mjs";
import {
  ensurePlayerCredential,
  readPlayerCredential,
  playerCredentialFaction,
} from "./city-game-player-credential.mjs";
import {
  SCARCITY_CEILING_ALREADY_CLAIMED_MESSAGE,
  SCARCITY_CEILING_STORAGE_KEY,
  buildScarcityCeilingRecord,
  deviceHasScarcityClaimToday,
  scarcityCeilingUtcDateKey,
  serializeScarcityCeilingRecord,
} from "./scan-game-scarcity-ceiling-core.mjs";

const FACTIONS = ["red", "blue", "green", "yellow"];

const FACTION_COLORS = {
  red: "#db1b43",
  blue: "#0a84ff",
  green: "#248a3d",
  yellow: "#ffc107",
};

function scanGameContainer() {
  return document.querySelector(".relay-game-primary");
}

function applyFactionTheme(faction) {
  const container = scanGameContainer();
  if (!container) return;
  container.dataset.faction = faction;
  if (FACTION_COLORS[faction]) {
    container.style.setProperty("--scan-game-faction-color", FACTION_COLORS[faction]);
  }
}

function scanHero() {
  return document.getElementById("scan-safety-header");
}

function profileIdFromHero() {
  return scanHero()?.dataset.profileId ?? null;
}

function objectIdFromHero() {
  return scanHero()?.dataset.objectId ?? null;
}

function qrIdFromHero() {
  return scanHero()?.dataset.qrId ?? null;
}

function seasonIdFromHero() {
  return scanHero()?.dataset.seasonId ?? null;
}

function contributeModeFromPage() {
  return scanHero()?.dataset.gameContributeMode ?? "quorum";
}

function isCaptureMode() {
  const mode = contributeModeFromPage();
  return mode === "capture" || mode === "reinforce";
}

function relayHoldFromPage() {
  const screen = document.getElementById("scan-game-capture-screen");
  return screen?.dataset.relayHold ?? null;
}

function updateSubmitButtonForFaction(faction, relayHold) {
  const submit = document.getElementById("scan-game-capture-submit");
  if (!(submit instanceof HTMLButtonElement)) return;
  const isReinforce = Boolean(relayHold && relayHold !== "neutral" && relayHold === faction);
  submit.dataset.relayAction = isReinforce ? "reinforce" : "capture";
  submit.textContent = isReinforce ? "Reinforce hold" : "Capture relay";
}

function isContributePage() {
  return (
    document.querySelector("[data-game-contribute='1']") != null ||
    document.getElementById("scan-game-contribute") != null ||
    document.getElementById("scan-game-contribute-inline") != null ||
    document.getElementById("scan-game-capture-screen") != null ||
    document.getElementById("scan-game-faction-picker") != null
  );
}

function setStatus(message, tone = "neutral") {
  const panel = document.getElementById("scan-game-contribute-status-panel");
  const status = document.getElementById("scan-game-contribute-status");
  if (!panel || !status) return;
  panel.hidden = !message;
  status.textContent = message;
  status.dataset.tone = tone;
}

function cooldownRemainingMs(cooldownUntilIso) {
  if (!cooldownUntilIso) return 0;
  const until = Date.parse(cooldownUntilIso);
  if (!Number.isFinite(until)) return 0;
  const remaining = until - Date.now();
  return remaining > 0 ? remaining : 0;
}

function formatCooldown(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function updateCooldownTimer(cooldownUntilIso) {
  const timerEl = document.getElementById("scan-game-cooldown-timer");
  const remaining = cooldownRemainingMs(cooldownUntilIso);
  if (remaining <= 0) {
    if (timerEl) timerEl.hidden = true;
    return false;
  }
  if (timerEl) {
    timerEl.hidden = false;
    timerEl.textContent = `Capture available in ${formatCooldown(remaining)}. The holding faction can still reinforce.`;
  }
  return true;
}

function startCooldownCountdown(cooldownUntilIso) {
  updateCooldownTimer(cooldownUntilIso);
  const interval = setInterval(() => {
    if (!updateCooldownTimer(cooldownUntilIso)) {
      clearInterval(interval);
      const status = document.getElementById("scan-game-contribute-status");
      if (status?.textContent === "Capture blocked by relay cooldown.") {
        setStatus("Cooldown ended. You can try capturing again.");
      }
    }
  }, 1000);
  return interval;
}

let cooldownInterval = null;

function updateRelayHoldDisplay(data) {
  const el = document.getElementById("scan-game-relay-hold-value");
  if (!el) return;
  const faction = data.held_by_faction;
  const until = data.held_until;
  const screen = document.getElementById("scan-game-capture-screen");
  if (screen) screen.dataset.relayHold = faction ?? "neutral";
  updateSubmitButtonForFaction(selectedFaction(), faction);
  if (!faction) {
    el.textContent = "Unclaimed";
    return;
  }
  const label =
    faction === "neutral"
      ? "Unclaimed"
      : `${String(faction).charAt(0).toUpperCase()}${String(faction).slice(1)} team`;
  el.textContent = until
    ? `${label} · until ${String(until).slice(0, 16).replace("T", " ")}`
    : label;
}

function showScreen(screenId) {
  const screens = document.querySelectorAll(".scan-game-screen");
  screens.forEach((s) => s.setAttribute("hidden", ""));
  const target = document.getElementById(screenId);
  if (target) {
    target.removeAttribute("hidden");
    const panel = document.getElementById("scan-game-contribute-status-panel");
    const action = target.querySelector(".scan-game-primary-btn");
    if (panel && action) action.before(panel);
  }
}

function readScarcityCeilingStorage() {
  try {
    return localStorage.getItem(SCARCITY_CEILING_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeScarcityCeilingClaim(seasonId, objectId) {
  if (!seasonId || !objectId) return;
  try {
    const record = buildScarcityCeilingRecord(
      seasonId,
      objectId,
      scarcityCeilingUtcDateKey()
    );
    localStorage.setItem(SCARCITY_CEILING_STORAGE_KEY, serializeScarcityCeilingRecord(record));
  } catch {
    /* private mode / quota — server pool still decremented */
  }
}

function applyScarcityDeviceCeilingIfNeeded() {
  if (contributeModeFromPage() !== "scarcity") return false;

  const seasonId = seasonIdFromHero();
  const objectId = objectIdFromHero();
  if (!seasonId || !objectId) return false;
  if (!deviceHasScarcityClaimToday(readScarcityCeilingStorage(), seasonId, objectId)) {
    return false;
  }

  setStatus(SCARCITY_CEILING_ALREADY_CLAIMED_MESSAGE, "success");
  return true;
}

function finishScarcityContribute(data) {
  const seasonId = seasonIdFromHero();
  const objectId = objectIdFromHero();
  writeScarcityCeilingClaim(seasonId, objectId);

  if (typeof data.scarcity_remaining === "number") {
    const el = document.getElementById("scan-game-contribute-progress");
    if (el) el.textContent = String(data.scarcity_remaining);
  }

  if (data.witness_depleted) {
    setStatus("Final sunset pass claimed — witness seal closed for the night.", "success");
    return;
  }

  const remaining =
    typeof data.scarcity_remaining === "number" ? data.scarcity_remaining : null;
  const vouch =
    Array.isArray(data.vouch_targets) && data.vouch_targets.length
      ? " Cabinet vouch is live."
      : "";
  setStatus(
    remaining != null
      ? `Pass claimed — ${remaining} remain tonight for everyone.${vouch}`
      : `Pass claimed.${vouch}`,
    "success"
  );
}

function highlightFactionButton(faction) {
  document.querySelectorAll(".scan-game-faction-card").forEach((btn) => {
    const selected = btn.dataset.faction === faction;
    btn.classList.toggle("scan-game-faction-card--selected", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

function selectedFaction() {
  const selected = document.querySelector(".scan-game-faction-card--selected");
  if (!selected) return null;
  return selected.dataset.faction || null;
}

async function submitContribute(relayAction = "capture") {
  const profileId = profileIdFromHero();
  const objectId = objectIdFromHero();
  const qrId = qrIdFromHero();
  const seasonId = seasonIdFromHero();

  if (!profileId || !objectId || !qrId) {
    setStatus("This page is missing scan context. Refresh and try again.", "error");
    return;
  }

  const faction = selectedFaction();
  if (!faction) {
    setStatus("Choose your faction before capturing or reinforcing.", "error");
    return;
  }

  /* Ensure player credential exists AND is enrolled for this season. */
  let playerCredential = null;
  if (seasonId) {
    try {
      playerCredential = await ensurePlayerCredential(seasonId, faction);
    } catch (err) {
      setStatus(
        err instanceof Error && err.message
          ? err.message
          : "Could not prepare player credential. Try again.",
        "error"
      );
      const submit = document.getElementById("scan-game-capture-submit");
      if (submit instanceof HTMLButtonElement) submit.disabled = false;
      return;
    }
    if (!playerCredential) {
      setStatus("Could not prepare player credential. Try again.", "error");
      const submit = document.getElementById("scan-game-capture-submit");
      if (submit instanceof HTMLButtonElement) submit.disabled = false;
      return;
    }
  }

  const submit = document.getElementById("scan-game-capture-submit");
  if (submit instanceof HTMLButtonElement) submit.disabled = true;

  setStatus("Sending contribution…", "waiting");

  const body = { qr_id: qrId, action: relayAction, faction, player_credential: playerCredential };

  const url = postGameContributeUrl(profileId, objectId);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 429 && data.cooldown_until) {
        updateRelayHoldDisplay(data);
        if (cooldownInterval) clearInterval(cooldownInterval);
        cooldownInterval = startCooldownCountdown(data.cooldown_until);
        setStatus("Capture blocked by relay cooldown.", "error");
        document.getElementById("scan-game-cooldown-timer")?.scrollIntoView({ block: "nearest" });
        if (submit instanceof HTMLButtonElement) submit.disabled = false;
        return;
      }
      setStatus(
        resolverErrorMessage(data, {
          status: res.status,
          fallback: "Contribution did not go through. Try again.",
        }),
        "error"
      );
      if (submit instanceof HTMLButtonElement) submit.disabled = false;
      return;
    }

    if (data.contribute_mode === "capture" || data.contribute_mode === "reinforce") {
      updateRelayHoldDisplay(data);
      if (data.cooldown_until && cooldownRemainingMs(data.cooldown_until) > 0) {
        if (cooldownInterval) clearInterval(cooldownInterval);
        cooldownInterval = startCooldownCountdown(data.cooldown_until);
      }
      showScreen("scan-game-success-screen");
      const factionLabel =
        data.held_by_faction && data.held_by_faction !== "neutral"
          ? `${String(data.held_by_faction).charAt(0).toUpperCase()}${String(data.held_by_faction).slice(1)} team`
          : "Unclaimed";
      const msgEl = document.getElementById("scan-game-success-message");
      const heading = document.getElementById("scan-game-success-heading");
      if (heading) {
        heading.textContent = data.relay_compromised ? "Relay compromised" : data.idempotent ? "Relay already held" : data.contribute_mode === "reinforce" ? "Relay reinforced" : "Relay secured";
      }
      const badge = document.querySelector("#scan-game-success-screen .scan-game-success-badge");
      if (badge instanceof HTMLElement) badge.hidden = Boolean(data.relay_compromised);
      if (msgEl) {
        msgEl.textContent = data.relay_compromised
          ? "The relay is unavailable after overuse. Check City Status for another objective."
          : data.idempotent ? `${factionLabel} already holds this relay. The hold did not change.`
            : data.contribute_mode === "reinforce" ? `${factionLabel} still holds this relay. The hold was reinforced.`
              : `${factionLabel} now holds this relay.`;
      }
      setStatus("", "neutral");
      heading?.focus();
      heading?.scrollIntoView({ block: "center" });
      if (submit instanceof HTMLButtonElement) submit.disabled = false;
      return;
    }

    if (data.contribute_mode === "fragment") {
      showScreen("scan-game-success-screen");
      const msgEl = document.getElementById("scan-game-success-message");
      if (msgEl) {
        msgEl.textContent = "Fragment registered on the public lattice.";
      }
      setStatus("Fragment registered.", "success");
      return;
    }

    if (data.contribute_mode === "scarcity") {
      finishScarcityContribute(data);
      return;
    }

    if (data.quorum_complete) {
      setStatus(`Quorum complete. Share the clue outward.`, "success");
      return;
    }

    setStatus("Counted. Share the clue outward.", "success");
  } catch {
    setStatus("Network error. Check your connection and try again.", "error");
    if (submit instanceof HTMLButtonElement) submit.disabled = false;
  }
}

function saveFactionPledge(faction, seasonId) {
  try {
    const record = buildFactionPledgeRecord(seasonId, faction);
    localStorage.setItem(
      SIGNAL_WAR_PLEDGE_STORAGE_KEY,
      serializeFactionPledgeRecord(record)
    );
    return true;
  } catch {
    return false;
  }
}

function initFactionPicker(seasonId) {
  const picker = document.getElementById("scan-game-faction-picker");
  const saveBtn = document.getElementById("scan-game-faction-save");
  if (!picker || !saveBtn) return;

  let selected = null;

  document.querySelectorAll(".scan-game-faction-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      selected = btn.dataset.faction;
      highlightFactionButton(selected);
      applyFactionTheme(selected);
      saveBtn.disabled = false;
    });
  });

  saveBtn.addEventListener("click", () => {
    if (!selected) return;
    saveBtn.disabled = true;
    if (saveFactionPledge(selected, seasonId)) {
      highlightFactionButton(selected);
      showScreen("scan-game-capture-screen");
      setStatus("", "neutral");
    } else {
      setStatus("Could not save faction on this device.", "error");
      saveBtn.disabled = false;
    }
  });
}

function init() {
  if (!isContributePage()) return;

  if (applyScarcityDeviceCeilingIfNeeded()) {
    void resolverApiOrigin();
    return;
  }

  const mode = contributeModeFromPage();
  const isCapture = isCaptureMode();
  const seasonId = seasonIdFromHero();

  if (!isCapture) {
    void resolverApiOrigin();
    return;
  }

  const submit = document.getElementById("scan-game-capture-submit");
  if (!(submit instanceof HTMLButtonElement)) return;

  const hero = document.getElementById("scan-safety-header");
  const cooldownUntil = hero?.dataset.cooldownUntil ?? null;

  const captureScreen = document.getElementById("scan-game-capture-screen");
  const factionPicker = document.getElementById("scan-game-faction-picker");

  /* Preselect faction from stored player credential if available. */
  const storedCredFaction = seasonId ? playerCredentialFaction(seasonId) : null;

  /* If relay is in cooldown, start countdown and disable capture. */
  if (cooldownUntil) {
    cooldownInterval = startCooldownCountdown(cooldownUntil);
  }

  /* Determine starting screen: faction picker if no pledge, else capture screen. */
  let stored = null;
  try {
    stored = readFactionPledgeForSeason(
      localStorage.getItem(SIGNAL_WAR_PLEDGE_STORAGE_KEY),
      seasonId
    );
  } catch {
    stored = null;
  }

  if (!stored?.faction && factionPicker) {
    showScreen("scan-game-faction-picker");
    initFactionPicker(seasonId);
    if (storedCredFaction) {
      const btn = factionPicker.querySelector(
        `.scan-game-faction-card[data-faction="${storedCredFaction}"]`
      );
      if (btn) {
        btn.click();
      }
    }
    const relayHold = relayHoldFromPage();
    if (storedCredFaction) {
      updateSubmitButtonForFaction(storedCredFaction, relayHold);
    }
  } else if (captureScreen) {
    showScreen("scan-game-capture-screen");
    const activeFaction = stored?.faction ?? storedCredFaction ?? null;
    if (activeFaction) {
      highlightFactionButton(activeFaction);
      applyFactionTheme(activeFaction);
    }
    const relayHold = relayHoldFromPage();
    if (activeFaction) {
      updateSubmitButtonForFaction(activeFaction, relayHold);
    }
  }

  document.querySelectorAll(".scan-game-faction-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      highlightFactionButton(btn.dataset.faction);
      const relayHold = relayHoldFromPage();
      updateSubmitButtonForFaction(btn.dataset.faction, relayHold);
    });
  });

  submit.addEventListener("click", () => {
    void submitContribute(submit.dataset.relayAction ?? "capture");
  });

  /* Warm resolver origin selection (local :8787 vs Pages). */
  void resolverApiOrigin();
}

init();
