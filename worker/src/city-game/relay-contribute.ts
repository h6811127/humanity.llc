import { getChildObject, updateChildObjectIfUnchanged } from "../db/child-objects";
import {
  factionControllerLabel,
  factionRelayStatusLabel,
  isGameFaction,
  type GameFaction,
  type GameFactionHold,
} from "./factions";
import { normalizeGameMeta, type GameMeta } from "./game-meta";
import { defaultSeason } from "./season-loader";
import {
  seasonNodeIdForObject,
  seasonRelayDecayHours,
  seasonRelayPointsPerHour,
  type CrSeasonConfig,
} from "./season-config";

export const RELAY_CONTRIBUTE_MAX_RETRIES = 24;

/** SW-08 — cooldown after any successful capture/reinforce (minutes). */
export const RELAY_CAPTURE_COOLDOWN_MINUTES = 30;

/** SW-09 — absolute maximum hold duration per ownership epoch (hours). */
export const MAX_HOLD_HOURS = 72;

export type RelayContributeAction = "capture" | "reinforce";

export type RelayContributeResult = {
  heldByFaction: GameFactionHold;
  heldUntil: string | null;
  actionApplied: RelayContributeAction;
  overharvestTriggered: boolean;
  cooldownUntil: string | null;
  holdEpochStart: string | null;
  idempotent?: boolean;
};

function parseDocument(json: string): Record<string, unknown> {
  return JSON.parse(json) as Record<string, unknown>;
}

export function readHeldFaction(meta: GameMeta): GameFactionHold {
  const raw = meta.held_by_faction;
  if (!raw || raw === "neutral") return "neutral";
  return isGameFaction(raw) ? raw : "neutral";
}

export function relayDecayHoursForSeason(season: CrSeasonConfig): number {
  return seasonRelayDecayHours(season);
}

/** SW-05 — neutralize relay when `held_until` is in the past. */
export function applyRelayDecayIfExpired(
  doc: Record<string, unknown>,
  now: Date
): { doc: Record<string, unknown>; meta: GameMeta; decayed: boolean } {
  const meta = normalizeGameMeta(doc.game_meta);
  const held = readHeldFaction(meta);
  if (held === "neutral" || !meta.held_until) {
    return { doc, meta, decayed: false };
  }
  const untilMs = Date.parse(meta.held_until);
  if (!Number.isFinite(untilMs) || untilMs > now.getTime()) {
    return { doc, meta, decayed: false };
  }

  const nextMeta: GameMeta = {
    ...meta,
    held_by_faction: "neutral",
    held_until: null,
  };
  const streams = updateTerritoryStreams(doc, "neutral", nextMeta.held_until);
  return {
    doc: {
      ...doc,
      game_meta: nextMeta,
      object_streams: streams,
      public_state: "Relay unclaimed — territory decayed to neutral",
    },
    meta: nextMeta,
    decayed: true,
  };
}

function updateTerritoryStreams(
  doc: Record<string, unknown>,
  faction: GameFactionHold,
  heldUntil: string | null
): unknown {
  if (!Array.isArray(doc.object_streams)) return doc.object_streams;
  const decayNote =
    heldUntil != null
      ? ` · hold until ${heldUntil.slice(0, 16).replace("T", " ")}`
      : "";
  return (doc.object_streams as Record<string, unknown>[]).map((row) => {
    if (row.id === "territory" || row.label === "Controller") {
      return { ...row, value: factionControllerLabel(faction) };
    }
    if (row.id === "relay" || row.label === "Relay status") {
      return {
        ...row,
        value: `${factionRelayStatusLabel(faction)}${decayNote}`,
      };
    }
    return row;
  });
}

function heldUntilFromNow(now: Date, decayHours: number): string {
  return new Date(now.getTime() + decayHours * 60 * 60 * 1000).toISOString();
}

function applyOverharvest(meta: GameMeta): { meta: GameMeta; triggered: boolean } {
  const limit = meta.overharvest_limit;
  if (limit == null) {
    return { meta, triggered: false };
  }
  const nextCount = (meta.overharvest_count ?? 0) + 1;
  const nextMeta: GameMeta = {
    ...meta,
    overharvest_count: nextCount,
    compromised: nextCount >= limit ? true : meta.compromised,
  };
  return { meta: nextMeta, triggered: nextCount >= limit };
}

function resolvePointsPerHour(
  meta: GameMeta,
  nodeId: string | null,
  season: CrSeasonConfig
): number {
  if (meta.points_per_hour != null && meta.points_per_hour > 0) {
    return meta.points_per_hour;
  }
  if (nodeId) {
    const fromSeason = seasonRelayPointsPerHour(nodeId, season);
    if (fromSeason != null) return fromSeason;
  }
  return 1;
}

export function applyRelayCaptureLocally(
  doc: Record<string, unknown>,
  input: {
    faction: GameFaction;
    now: Date;
    decayHours: number;
    action: RelayContributeAction;
    nodeId?: string | null;
    season?: CrSeasonConfig;
  }
): { doc: Record<string, unknown>; meta: GameMeta; overharvestTriggered: boolean; cooldownUntil: string | null; holdEpochStart: string | null; idempotent?: boolean } {
  const decayed = applyRelayDecayIfExpired(doc, input.now);
  doc = decayed.doc;
  let meta = decayed.meta;

  const cooldownUntil = meta.cooldown_until ? Date.parse(meta.cooldown_until) : NaN;
  const cooldownActive = Number.isFinite(cooldownUntil) && cooldownUntil > input.now.getTime();

  if (cooldownActive) {
    const currentHold = readHeldFaction(meta);
    const isSameFactionReplay = input.action === "capture" && currentHold === input.faction;
    const isSameFactionReinforce = input.action === "reinforce" && currentHold === input.faction;
    if (!isSameFactionReplay && !isSameFactionReinforce) {
      throw new Error("RELAY_COOLDOWN");
    }
  }

  if (meta.compromised) {
    throw new Error("RELAY_COMPROMISED");
  }

  const currentHold = readHeldFaction(meta);

  if (
    input.action === "capture" &&
    meta.artifact_id === "shield_generator" &&
    currentHold !== "neutral" &&
    currentHold !== input.faction
  ) {
    const untilMs = meta.held_until ? Date.parse(meta.held_until) : NaN;
    if (Number.isFinite(untilMs) && untilMs > input.now.getTime()) {
      throw new Error("RELAY_SHIELDED");
    }
  }

  if (input.action === "capture" && currentHold === input.faction) {
    // Idempotent replay: same faction already holds this relay.
    // Return without extending held_until, incrementing overharvest_count,
    // or modifying any persisted state. Signals caller to skip the DB write.
    return { doc, meta, overharvestTriggered: false, idempotent: true, cooldownUntil: meta.cooldown_until, holdEpochStart: meta.hold_epoch_start };
  }

  const nowMs = input.now.getTime();
  const maxHoldUntil = meta.hold_epoch_start
    ? new Date(Date.parse(meta.hold_epoch_start) + MAX_HOLD_HOURS * 60 * 60 * 1000).toISOString()
    : new Date(nowMs + MAX_HOLD_HOURS * 60 * 60 * 1000).toISOString();

  const cooldownUntilIso = new Date(nowMs + RELAY_CAPTURE_COOLDOWN_MINUTES * 60 * 1000).toISOString();

  if (input.action === "reinforce") {
    if (currentHold !== input.faction) {
      throw new Error("REINFORCE_FACTION_MISMATCH");
    }
    const rawHeldUntil = heldUntilFromNow(input.now, input.decayHours);
    const heldUntil = new Date(rawHeldUntil) > new Date(maxHoldUntil) ? maxHoldUntil : rawHeldUntil;
    const pointsPerHour = resolvePointsPerHour(
      meta,
      input.nodeId ?? null,
      input.season ?? defaultSeason()
    );
    meta = {
      ...meta,
      held_by_faction: input.faction,
      held_until: heldUntil,
      cooldown_until: cooldownUntilIso,
      points_per_hour: meta.points_per_hour ?? pointsPerHour,
    };
    const streams = updateTerritoryStreams(doc, input.faction, heldUntil);
    return {
      doc: {
        ...doc,
        game_meta: meta,
        object_streams: streams,
        public_state: `${factionControllerLabel(input.faction)} reinforced this relay`,
      },
      meta,
      overharvestTriggered: false,
      cooldownUntil: cooldownUntilIso,
      holdEpochStart: meta.hold_epoch_start ?? null,
    };
  }

  // Same-faction idempotent replay already returned above.
  // Any capture reaching here is a new ownership epoch — reset hold_epoch_start.
  const holdEpochStart = input.now.toISOString();
  const heldUntil = heldUntilFromNow(input.now, input.decayHours);
  const pointsPerHour = resolvePointsPerHour(
    meta,
    input.nodeId ?? null,
    input.season ?? defaultSeason()
  );
  const overharvest = applyOverharvest({
    ...meta,
    held_by_faction: input.faction,
    held_until: heldUntil,
    points_per_hour: pointsPerHour,
  });
  meta = overharvest.meta;
  meta = {
    ...meta,
    hold_epoch_start: holdEpochStart,
    cooldown_until: cooldownUntilIso,
  };
  const streams = updateTerritoryStreams(doc, input.faction, meta.held_until);
  return {
    doc: {
      ...doc,
      game_meta: meta,
      object_streams: streams,
      public_state: `${factionControllerLabel(input.faction)} holds the relay`,
    },
    meta,
    overharvestTriggered: overharvest.triggered,
    cooldownUntil: cooldownUntilIso,
    holdEpochStart: holdEpochStart,
  };
}

export async function applyRelayContributeWithRetry(
  db: D1Database,
  input: {
    objectId: string;
    parentProfileId: string;
    faction: GameFaction;
    action: RelayContributeAction;
    now: Date;
    season: CrSeasonConfig;
    maxRetries?: number;
  }
): Promise<RelayContributeResult | null> {
  const decayHours = relayDecayHoursForSeason(input.season);
  const maxRetries = input.maxRetries ?? RELAY_CONTRIBUTE_MAX_RETRIES;

  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const existing = await getChildObject(db, input.objectId);
    if (!existing || existing.parent_profile_id !== input.parentProfileId) {
      return null;
    }

    let doc = parseDocument(existing.child_object_document_json);
    const nodeId = seasonNodeIdForObject(input.objectId, input.season);
    let applied;
    try {
      applied = applyRelayCaptureLocally(doc, {
        faction: input.faction,
        now: input.now,
        decayHours,
        action: input.action,
        nodeId,
        season: input.season,
      });
    } catch (e) {
      if (e instanceof Error) {
        throw e;
      }
      throw new Error("RELAY_CONTRIBUTE_FAILED");
    }

    if (applied.idempotent) {
      return {
        heldByFaction: readHeldFaction(applied.meta),
        heldUntil: applied.meta.held_until,
        actionApplied: input.action,
        overharvestTriggered: applied.overharvestTriggered,
        cooldownUntil: applied.cooldownUntil,
        holdEpochStart: applied.holdEpochStart,
        idempotent: true,
      };
    }

    const updatedAt = new Date().toISOString();
    const publicState =
      typeof applied.doc.public_state === "string"
        ? applied.doc.public_state
        : existing.public_state;

    const saved = await updateChildObjectIfUnchanged(
      db,
      {
        objectId: input.objectId,
        parentProfileId: input.parentProfileId,
        objectType: existing.object_type,
        publicLabel: existing.public_label,
        publicState,
        status: "active",
        documentJson: JSON.stringify(applied.doc),
        createdAt: existing.created_at,
        updatedAt,
      },
      existing.updated_at
    );

    if (!saved) continue;

    return {
      heldByFaction: readHeldFaction(applied.meta),
      heldUntil: applied.meta.held_until,
      actionApplied: input.action,
      overharvestTriggered: applied.overharvestTriggered,
      cooldownUntil: applied.cooldownUntil,
      holdEpochStart: applied.holdEpochStart,
      idempotent: applied.idempotent,
    };
  }

  throw new Error("RELAY_WRITE_CONFLICT");
}
