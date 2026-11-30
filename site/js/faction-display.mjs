/**
 * Faction display constants for Signal War — client-side (ESM).
 * Mirrors worker/src/city-game/faction-display.ts — keep in sync.
 */

export const FACTION_COLORS = {
  red: "#DB1B43",
  blue: "#0066CC",
  green: "#1A8C3E",
  yellow: "#E8A817",
  neutral: "#8E8E93",
};

export const FACTION_LABELS = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  neutral: "Unclaimed",
};

export const FACTION_TEAM_LABELS = {
  red: "Red team",
  blue: "Blue team",
  green: "Green team",
  yellow: "Yellow team",
  neutral: "Unclaimed",
};

export function getFactionColor(faction) {
  if (!faction || faction === "neutral") return FACTION_COLORS.neutral;
  return FACTION_COLORS[faction] ?? FACTION_COLORS.neutral;
}

export function getFactionLabel(faction) {
  if (!faction || faction === "neutral") return FACTION_LABELS.neutral;
  return FACTION_LABELS[faction] ?? FACTION_LABELS.neutral;
}

export function getFactionTeamLabel(faction) {
  if (!faction || faction === "neutral") return FACTION_TEAM_LABELS.neutral;
  return FACTION_TEAM_LABELS[faction] ?? FACTION_TEAM_LABELS.neutral;
}

export function isGameFaction(faction) {
  return faction === "red" || faction === "blue" || faction === "green" || faction === "yellow";
}

export function isGameFactionHold(faction) {
  return isGameFaction(faction) || faction === "neutral";
}

/** Format a relay hold status for display (e.g., "Red holds this relay"). */
export function formatRelayHold(faction, heldUntil) {
  const label = getFactionTeamLabel(faction);
  if (faction === "neutral" || !faction) {
    return "Relay unclaimed";
  }
  if (heldUntil) {
    const until = heldUntil.slice(0, 16).replace("T", " ");
    return `${label} holds this relay · until ${until}`;
  }
  return `${label} holds this relay`;
}

/** Format a relay status chip (e.g., "Held · Red team"). */
export function formatRelayStatusChip(faction) {
  if (!faction || faction === "neutral") return "Open · unclaimed";
  return `Held · ${getFactionTeamLabel(faction)}`;
}

/** Format a short faction indicator for pins/indicators. */
export function formatFactionIndicator(faction) {
  if (!faction || faction === "neutral") return "Unclaimed";
  return getFactionLabel(faction);
}
