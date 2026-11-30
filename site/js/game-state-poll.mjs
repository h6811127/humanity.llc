/**
 * Game state polling for automatic multiplayer sync.
 * Visible tabs only, focus refresh, abort stale responses.
 */
import { resolverApiOrigin } from "./hc-sign.mjs";
import {
  SIGNAL_WAR_PLEDGE_STORAGE_KEY,
  resolveRelayPreselectedFaction,
} from "./city-game-signal-war-core.mjs";

const GAME_FACTIONS = ["red", "blue", "green", "yellow"];

function isGameFaction(faction) {
  return GAME_FACTIONS.includes(faction);
}

const POLL_INTERVAL_MS = 30_000;
const POLL_JITTER_MS = 5_000;
const MAX_CONCURRENT_POLLS = 1;

let pollTimer = null;
let currentController = null;
let isVisible = true;
let lastKnownState = null;
let lastKnownGeneratedAt = null;
let onStateChangeCallback = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(base) {
  return base + Math.floor(Math.random() * POLL_JITTER_MS);
}

function getProfileId() {
  const hero = document.getElementById("scan-safety-header");
  return hero?.dataset.profileId ?? null;
}

function getObjectId() {
  const hero = document.getElementById("scan-safety-header");
  return hero?.dataset.objectId ?? null;
}

function getSeasonId() {
  const hero = document.getElementById("scan-safety-header");
  return hero?.dataset.seasonId ?? null;
}

function getNodeId() {
  const hero = document.getElementById("scan-safety-header");
  return hero?.dataset.nodeId ?? null;
}

function getGameContributeMode() {
  const hero = document.getElementById("scan-safety-header");
  return hero?.dataset.gameContributeMode ?? null;
}

export function buildStateSnapshot(data) {
  const relayHold = data.relay_hold
    ? {
        faction: data.relay_hold.held_by_faction === "neutral" ? null : data.relay_hold.held_by_faction,
        heldUntil: data.relay_hold.held_until ?? null,
      }
    : null;
  const compromised = Boolean(data.compromised);
  return {
    relayHold,
    compromised,
    scanUrl: data.scan_url ?? null,
    generatedAt: data.generated_at ?? null,
  };
}

function statesEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a.compromised !== b.compromised) return false;
  if (a.relayHold?.faction !== b.relayHold?.faction) return false;
  if (a.relayHold?.heldUntil !== b.relayHold?.heldUntil) return false;
  return true;
}

async function fetchGameState() {
  const profileId = getProfileId();
  const objectId = getObjectId();
  if (!profileId || !objectId) return null;

  const origin = await resolverApiOrigin();
  const url = new URL(
    `/.well-known/hc/v1/cards/${encodeURIComponent(profileId)}/objects/${encodeURIComponent(objectId)}/game-state`,
    origin
  );

  currentController = new AbortController();
  const { signal } = currentController;

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    if (e.name === "AbortError") return null;
    return null;
  } finally {
    currentController = null;
  }
}

export function applyRelayOwnership(state) {
  const progressEl = document.getElementById("scan-game-contribute-progress");
  const holdEl = document.getElementById("scan-game-contribute-hold");
  const holdSection = document.getElementById("scan-game-contribute");
  const holdValueEl = document.querySelector(".scan-game-contribute-hold-value");
  const chipEl = document.querySelector(".scan-game-chip--faction");

  if (!state.relayHold) {
    if (holdEl) holdEl.hidden = true;
    if (holdSection) {
      holdSection.removeAttribute("data-held-by");
      holdSection.removeAttribute("data-held-until");
    }
    if (chipEl) {
      chipEl.textContent = "Unclaimed";
      chipEl.dataset.faction = "unclaimed";
    }
    if (holdValueEl) {
      holdValueEl.textContent = "Relay unclaimed";
      holdValueEl.style.removeProperty("--faction-color");
    }
    if (progressEl) {
      progressEl.textContent = "Relay unclaimed";
    }
    return;
  }

  const { faction, heldUntil } = state.relayHold;
  const label =
    faction === "red" ? "Red team" : faction === "blue" ? "Blue team" : faction === "green" ? "Green team" : "Yellow team";

  if (holdEl) holdEl.hidden = false;
  if (holdSection) {
    holdSection.setAttribute("data-held-by", faction);
    holdSection.setAttribute("data-held-until", heldUntil ?? "");
  }
  if (chipEl) {
    chipEl.textContent = label;
    chipEl.dataset.faction = faction;
  }
  if (holdValueEl) {
    const color =
      faction === "red" ? "#DB1B43" : faction === "blue" ? "#0066CC" : faction === "green" ? "#1A8C3E" : "#E8A817";
    holdValueEl.style.setProperty("--faction-color", color);
    holdValueEl.textContent = heldUntil
      ? `${label} holds this relay · until ${String(heldUntil).slice(0, 16).replace("T", " ")}`
      : `${label} holds this relay`;
  }
  if (progressEl) {
    progressEl.textContent = heldUntil
      ? `${label} · until ${String(heldUntil).slice(0, 16).replace("T", " ")}`
      : label;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "")
    .replace(/'/g, "&#039;");
}

async function pollOnce() {
  if (!isVisible) return;
  if (currentController) return;

  const data = await fetchGameState();
  if (!data) return;

  // Stale response protection: never apply state older than the last authoritative state
  if (lastKnownGeneratedAt && data.generated_at && data.generated_at <= lastKnownGeneratedAt) {
    return;
  }

  const newState = buildStateSnapshot(data);
  const changed = !statesEqual(lastKnownState, newState);

  if (changed) {
    const oldState = lastKnownState;
    lastKnownState = newState;
    applyRelayOwnership(newState);
    lastKnownGeneratedAt = newState.generatedAt ?? null;
    notifyStateChange(oldState, newState);
  }
}

function schedulePoll() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    await pollOnce();
    schedulePoll();
  }, jitter(POLL_INTERVAL_MS));
}

function capitalize(str) {
  return String(str).charAt(0).toUpperCase() + String(str).slice(1);
}

/**
 * Resolve the player's faction from the actual faction selection or the
 * stored device-local faction pledge. `data-game-contribute-mode` describes
 * the contribution mode (capture / reinforce / scarcity / ...), not the
 * player's faction, so it is never used to infer faction.
 */
function getPlayerFaction() {
  const hero = document.getElementById("scan-safety-header");
  const seasonId = hero?.dataset.seasonId ?? null;

  const select = document.getElementById("scan-game-contribute-faction");
  if (select instanceof HTMLSelectElement) {
    const value = String(select.value ?? "").trim().toLowerCase();
    if (isGameFaction(value)) return value;
  }

  if (seasonId) {
    try {
      const raw = localStorage.getItem(SIGNAL_WAR_PLEDGE_STORAGE_KEY);
      const pledge = resolveRelayPreselectedFaction(raw, seasonId);
      if (pledge) return pledge;
    } catch {
      /* private mode / quota safety */
    }
  }

  return null;
}

function notifyStateChange(oldState, newState) {
  if (!oldState) return;

  const oldFaction = oldState.relayHold?.faction ?? null;
  const newFaction = newState.relayHold?.faction ?? null;

  if (oldFaction === newFaction) return;
  if (!oldFaction) return;

  const playerFaction = getPlayerFaction();
  if (!isGameFaction(playerFaction)) return;

  const isLoss = playerFaction === oldFaction;
  const tone = isLoss ? "loss" : "win";
  const message = !newFaction
    ? `${capitalize(oldFaction)} lost this relay`
    : isLoss
      ? `${capitalize(oldFaction)} lost this relay to ${capitalize(newFaction)}`
      : `${capitalize(newFaction)} captured this relay!`;

  showToast(message, tone);
}

export function showToast(message, tone) {
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const toast = document.createElement("div");
  toast.className = `scan-toast scan-toast--${tone}`;
  toast.dataset.tone = tone;
  toast.textContent = message;
  if (prefersReduced) {
    toast.style.animation = "none";
  }
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 5000);
}

function setVisibility(visible) {
  isVisible = visible;
  if (visible && !pollTimer) {
    pollOnce();
    schedulePoll();
  } else if (!visible && pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

function handleVisibilityChange() {
  setVisibility(!document.hidden);
}

function handleFocus() {
  if (!document.hidden) {
    setVisibility(true);
    pollOnce();
  }
}

export function startGameStatePoll() {
  if (pollTimer) return;

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("focus", handleFocus);

  setVisibility(!document.hidden);
}

export function stopGameStatePoll() {
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("focus", handleFocus);

  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (currentController) {
    currentController.abort();
    currentController = null;
  }
}

export function setOnStateChange(callback) {
  onStateChangeCallback = callback;
}

/**
 * Mark the current state as authoritative so stale in-flight polling
 * responses cannot overwrite a newer capture/reinforce result.
 */
export function markAuthoritative(generatedAt) {
  lastKnownGeneratedAt = generatedAt;
}

/**
 * Set the authoritative state after a successful capture/reinforce so that
 * subsequent polling responses cannot revert to an older ownership value and
 * duplicate takeover notifications are suppressed.
 */
export function setAuthoritativeState(state) {
  lastKnownState = state;
  lastKnownGeneratedAt = state.generatedAt ?? null;
}
