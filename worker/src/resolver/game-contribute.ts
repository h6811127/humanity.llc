import { PROFILE_ID_REGEX, PAYLOAD_TYPES, verifySignedDocument } from "../crypto";
import { NonceReplayGuard } from "../crypto/nonce";
import { isCareStreamPaused } from "../city-game/scan-view";
import { validateGameNodeDocument, normalizeGameMeta } from "../city-game/game-meta";
import { GAME_NODE_OBJECT_TYPE, isCityGameEnabled } from "../city-game/constants";
import {
  isSeasonContributeOpen,
  resolveSeasonWindowPhase,
  seasonWindowContributeMessage,
} from "../city-game/season-window";
import {
  normalizeSiteCode,
  seasonContributableNodeIds,
  seasonFinaleNodeId,
  seasonFragmentNodeIds,
  seasonNodeIdForObject,
  seasonObjectIdForNode,
  seasonVouchTargetsFrom,
} from "../city-game/season-config";
import { getContributeCode } from "../city-game/season-private";
import { resolveSeasonForProfile } from "../city-game/season-loader";
import { applyUnlockSideEffects } from "../city-game/unlock-evaluator";
import { bumpQuorumProgressWithRetry } from "../city-game/quorum-contribute";
import {
  applyRelayContributeWithRetry,
  readHeldFaction,
  type RelayContributeAction,
} from "../city-game/relay-contribute";
import { isGameFaction, type GameFaction } from "../city-game/factions";
import {
  fragmentLatticeProgress,
  gameNodeContributeMode,
  issueWitnessSunsetPass,
  markFragmentNodeClaimed,
  patchesForQuorumUnlock,
} from "../city-game/unlock-engine";
import type { CrSeasonConfig } from "../city-game/season-config";
import { getChildObject, updateChildObject } from "../db/child-objects";
import {
  gameContributeObjectDailyCapReached,
  incrementGameContributeBucket,
} from "../db/game-contribute";
import { checkGameContributeRateLimit, hashIp } from "../db/rate-limit";
import {
  enforceGameContributeSeasonQuota,
  recordGameContributeSeasonUsage,
} from "../city-game/season-quota";
import { loadQrCredentialById } from "../db/qr-metadata";
import { getPlayerFactionForSeason } from "../db/player-credentials";
import { clientIp, errorResponse, jsonResponse } from "../http/resolver";
import { parseObjectStreamsFromDocument } from "../validation/object-streams";
import { CHILD_OBJECT_ID_REGEX } from "./child-objects";

type ContributeBody = {
  qr_id?: string;
  site_code?: string;
  action?: string;
  faction?: string;
  player_credential?: Record<string, unknown>;
};

function parseRelayAction(raw: string | undefined): RelayContributeAction {
  const action = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (action === "reinforce") return "reinforce";
  return "capture";
}

function parseFaction(raw: string | undefined): GameFaction | null {
  const faction = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return isGameFaction(faction) ? faction : null;
}

function utcDateKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function parseDocument(json: string): Record<string, unknown> {
  return JSON.parse(json) as Record<string, unknown>;
}

async function fragmentAlreadyClaimedPayload(
  db: D1Database,
  objectId: string,
  nodeId: string,
  season: CrSeasonConfig
): Promise<Record<string, unknown>> {
  const finaleObjectId = seasonObjectIdForNode(seasonFinaleNodeId(season), season);
  let lattice = {
    claimed: 0,
    required: seasonFragmentNodeIds(season).length,
    complete: false,
  };
  if (finaleObjectId) {
    const finaleRow = await getChildObject(db, finaleObjectId);
    if (finaleRow) {
      const finaleDoc = parseDocument(finaleRow.child_object_document_json);
      lattice = fragmentLatticeProgress(
        normalizeGameMeta(finaleDoc.game_meta),
        seasonFragmentNodeIds(season)
      );
    }
  }
  return {
    object_id: objectId,
    node_id: nodeId,
    contribute_mode: "fragment",
    fragment_claimed: true,
    fragments_registered: lattice.claimed,
    fragments_required: lattice.required,
    finale_open: lattice.complete,
    message: "Fragment already registered.",
  };
}

async function persistGameNodeDocument(
  db: D1Database,
  row: {
    object_id: string;
    parent_profile_id: string;
    object_type: string;
    public_label: string;
    created_at: string;
  },
  doc: Record<string, unknown>,
  publicState: string,
  updatedAt: string
): Promise<void> {
  await updateChildObject(db, {
    objectId: row.object_id,
    parentProfileId: row.parent_profile_id,
    objectType: row.object_type,
    publicLabel: row.public_label,
    publicState,
    status: "active",
    documentJson: JSON.stringify(doc),
    createdAt: row.created_at,
    updatedAt,
  });
}

export async function handlePostGameContribute(
  request: Request,
  db: D1Database,
  env: {
    CITY_GAME_ENABLED?: string;
    CITY_GAME_LOCAL_PLAY_OPEN?: string;
    CITY_GAME_RELAY_CAPTURE_PLAYER?: string;
  },
  pathProfileId: string,
  pathObjectId: string
): Promise<Response> {
  if (!isCityGameEnabled(env)) {
    return errorResponse("NOT_AVAILABLE", "City game endpoints are not enabled.", 404);
  }

  const season = resolveSeasonForProfile(pathProfileId);
  if (!season) {
    return errorResponse("NOT_FOUND", "City game season not found for this profile.", 404);
  }

  const seasonQuota = await enforceGameContributeSeasonQuota(db, season);
  if (seasonQuota) return seasonQuota;

  // Parse body early.
  let body: ContributeBody;
  try {
    body = (await request.json()) as ContributeBody;
  } catch {
    return errorResponse("MALFORMED_REQUEST", "Invalid JSON body.", 400);
  }

  const now = new Date();
  const windowPhase = resolveSeasonWindowPhase(now, season);
  if (!isSeasonContributeOpen(windowPhase, env)) {
    return errorResponse(
      "SEASON_CLOSED",
      seasonWindowContributeMessage(windowPhase),
      409
    );
  }

  if (!PROFILE_ID_REGEX.test(pathProfileId)) {
    return errorResponse("INVALID_PROFILE_ID", "Invalid profile_id.", 400);
  }
  if (!CHILD_OBJECT_ID_REGEX.test(pathObjectId)) {
    return errorResponse("INVALID_OBJECT_ID", "Invalid object_id.", 400);
  }

  const qrId = typeof body.qr_id === "string" ? body.qr_id.trim() : "";
  let siteCodeRaw = typeof body.site_code === "string" ? body.site_code : "";
  if (!qrId) {
    return errorResponse("MALFORMED_REQUEST", "qr_id is required.", 400);
  }

  const qr = await loadQrCredentialById(db, qrId);
  if (!qr || qr.profile_id !== pathProfileId || qr.status !== "active") {
    return errorResponse("NOT_FOUND", "QR credential not found or not active.", 404);
  }
  if (qr.scope !== "child_object" || qr.object_id !== pathObjectId) {
    return errorResponse("QR_OBJECT_MISMATCH", "QR does not match this object.", 422);
  }

  const existing = await getChildObject(db, pathObjectId);
  if (!existing || existing.parent_profile_id !== pathProfileId) {
    return errorResponse("NOT_FOUND", "Child object not found.", 404);
  }
  if (existing.object_type !== GAME_NODE_OBJECT_TYPE || existing.status !== "active") {
    return errorResponse("OBJECT_NOT_ACTIVE", "Game node is not active.", 409);
  }

  const nodeId = seasonNodeIdForObject(pathObjectId, season);
  if (!nodeId || !seasonContributableNodeIds(season).includes(nodeId)) {
    return errorResponse("NOT_CONTRIBUTABLE", "This object does not accept public contributions.", 422);
  }

  let doc = parseDocument(existing.child_object_document_json);
  let fields;
  try {
    fields = validateGameNodeDocument(doc);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Invalid game_node document.";
    return errorResponse("MALFORMED_OBJECT", msg, 422);
  }

  const streams = parseObjectStreamsFromDocument(doc);
  if (isCareStreamPaused(streams)) {
    return errorResponse(
      "CARE_PAUSE",
      "Game contributions are paused while maintenance is live on the care stream.",
      409
    );
  }

  const meta = fields.gameMeta;
  const contributeMode = gameNodeContributeMode(nodeId, meta, fields.nodeRole, season, env);

  // Resolve player faction from cryptographic credential for relay capture/reinforce.
  // The server, not the client, determines authoritative faction membership.
  let playerFaction: GameFaction | null = null;
  if (contributeMode === "capture" || contributeMode === "reinforce") {
    const nonceGuard = new NonceReplayGuard(`player_credential:${pathObjectId}`);
    const resolved = await resolvePlayerFactionFromCredential(
      db,
      body.player_credential,
      season.season_id,
      nonceGuard
    );
    if (resolved.error) return resolved.error;
    playerFaction = resolved.faction;
  }

  // Site code presence is required for non-relay-capture modes only.
  // Check before the null-mode guard so missing site_code returns 400
  // even when the object's contribute mode is null.
  if (contributeMode !== "capture" && !siteCodeRaw.trim()) {
    return errorResponse("MISSING_SITE_CODE", "Site code is required to contribute to this place.", 400);
  }

  if (fields.seasonId !== season.season_id) {
    return errorResponse("SEASON_MISMATCH", "Object season does not match this game.", 403);
  }

  if (nodeId && seasonFragmentNodeIds(season).includes(nodeId) && meta.unlocked_by.includes(nodeId)) {
    return jsonResponse(
      await fragmentAlreadyClaimedPayload(db, pathObjectId, nodeId, season),
      200,
      { "Cache-Control": "no-store" }
    );
  }

  if (!contributeMode) {
    return errorResponse("NOT_CONTRIBUTABLE", "This object is not accepting contributions.", 422);
  }

  // Site code value validation for non-relay-capture modes only.
  if (contributeMode !== "capture") {
    const siteCodes = (env as Record<string, string | undefined>).CITY_GAME_SITE_CODES;
    const expectedCode = await getContributeCode(nodeId, { CITY_GAME_SITE_CODES: siteCodes });
    if (!expectedCode) {
      return errorResponse("NOT_CONTRIBUTABLE", "Site code is not configured for this place.", 503);
    }
    if (normalizeSiteCode(siteCodeRaw) !== normalizeSiteCode(expectedCode.code)) {
      return errorResponse("INVALID_SITE_CODE", "Site code does not match this place.", 403);
    }
    if (expectedCode.epoch !== season.season_id) {
      return errorResponse("SEASON_MISMATCH", "Site code is not valid for this season.", 403);
    }
  }

  if (contributeMode === "quorum") {
    const target = meta.collective_target;
    if (target == null) {
      return errorResponse("NOT_CONTRIBUTABLE", "This object has no collective target.", 422);
    }

    const progress = meta.collective_progress ?? 0;
    if (progress >= target) {
      return jsonResponse(
        {
          object_id: pathObjectId,
          node_id: nodeId,
          contribute_mode: "quorum",
          collective_progress: progress,
          collective_target: target,
          quorum_complete: true,
          unlocked_nodes: patchesForQuorumUnlock(nodeId, season).map((p) => p.toNodeId),
          message: "Quorum already complete.",
        },
        200,
        { "Cache-Control": "no-store" }
      );
    }
  }

  // Same-faction capture idempotency: skip rate limiting and DB writes
  // when the same faction already holds this relay and it hasn't expired.
  // Only applies to capture actions — reinforce always mutates state.
  if (contributeMode === "capture") {
    const replayAction = parseRelayAction(body.action);
    if (playerFaction && replayAction === "capture") {
      const currentHold = readHeldFaction(meta);
      const heldUntilMs = meta.held_until ? Date.parse(meta.held_until) : NaN;
      const notExpired = Number.isFinite(heldUntilMs) && heldUntilMs > now.getTime();
      if (currentHold === playerFaction && notExpired) {
        return jsonResponse(
          {
            object_id: pathObjectId,
            node_id: nodeId,
            contribute_mode: "capture",
            held_by_faction: currentHold,
            held_until: meta.held_until,
            cooldown_until: meta.cooldown_until,
            hold_epoch_start: meta.hold_epoch_start,
            relay_compromised: meta.compromised ?? false,
            idempotent: true,
          },
          200,
          { "Cache-Control": "no-store" }
        );
      }
    }
  }

  // Relay capture cooldown: reject any state-changing action during cooldown.
  // Same-faction idempotent capture replay already returned above; same-faction
  // reinforce is also allowed during cooldown (extends hold). Everything else blocked.
  if (contributeMode === "capture" || contributeMode === "reinforce") {
    const cooldownUntilMs = meta.cooldown_until ? Date.parse(meta.cooldown_until) : NaN;
    const cooldownActive = Number.isFinite(cooldownUntilMs) && cooldownUntilMs > now.getTime();
    if (cooldownActive) {
      const replayAction = parseRelayAction(body.action);
      const sameFactionReinforce =
        playerFaction && replayAction === "reinforce" && playerFaction === readHeldFaction(meta);
      if (!sameFactionReinforce) {
        return jsonResponse(
          {
            object_id: pathObjectId,
            node_id: nodeId,
            contribute_mode: contributeMode,
            held_by_faction: readHeldFaction(meta),
            held_until: meta.held_until,
            cooldown_until: meta.cooldown_until,
            error: "RELAY_COOLDOWN",
            message: `Relay is in cooldown until ${new Date(cooldownUntilMs).toISOString().slice(11, 16)}.`,
          },
          429,
          { "Cache-Control": "no-store" }
        );
      }
    }
  }

  const bucketDate = utcDateKey(now);

  const ipHash = await hashIp(clientIp(request));
  const ipRate = await checkGameContributeRateLimit(db, ipHash, now);
  if (!ipRate.allowed) {
    return errorResponse(
      "RATE_LIMITED",
      "Too many contribution attempts from this network. Try again later.",
      429,
      ipRate.retryAfterSec ? { "Retry-After": String(ipRate.retryAfterSec) } : undefined
    );
  }

  if (
    await gameContributeObjectDailyCapReached(
      db,
      pathObjectId,
      fields.seasonId,
      bucketDate
    )
  ) {
    return errorResponse(
      "OBJECT_CAP",
      "This object has reached its daily contribution limit.",
      429
    );
  }

  await incrementGameContributeBucket(db, pathObjectId, fields.seasonId, bucketDate);
  await recordGameContributeSeasonUsage(db, season.season_id);

  if (contributeMode === "quorum") {
    const target = meta.collective_target!;
    try {
      const bumped = await bumpQuorumProgressWithRetry(db, {
        objectId: pathObjectId,
        parentProfileId: pathProfileId,
        nodeId,
        now,
        season,
      });
      if (!bumped) {
        return errorResponse("NOT_FOUND", "Child object not found.", 404);
      }

      return jsonResponse(
        {
          object_id: pathObjectId,
          node_id: nodeId,
          contribute_mode: "quorum",
          collective_progress: bumped.collectiveProgress,
          collective_target: bumped.collectiveTarget,
          quorum_complete: bumped.quorumComplete,
          unlocked_nodes: bumped.unlockedNodes,
          ...(bumped.alreadyComplete ? { message: "Quorum already complete." } : {}),
        },
        200,
        { "Cache-Control": "no-store" }
      );
    } catch (e) {
      if (e instanceof Error && e.message === "QUORUM_WRITE_CONFLICT") {
        return errorResponse(
          "QUORUM_WRITE_CONFLICT",
          "Quorum update conflict under load. Try again.",
          409
        );
      }
      throw e;
    }
  }

  if (contributeMode === "scarcity") {
    const issued = issueWitnessSunsetPass(doc, nodeId, season);
    doc = issued.doc;
    const updatedAt = now.toISOString();

    await persistGameNodeDocument(
      db,
      existing,
      doc,
      typeof doc.public_state === "string" ? doc.public_state : existing.public_state,
      updatedAt
    );

    return jsonResponse(
      {
        object_id: pathObjectId,
        node_id: nodeId,
        contribute_mode: "scarcity",
        pass_issued: true,
        scarcity_remaining: issued.meta.scarcity_remaining,
        witness_depleted: issued.depleted,
        vouch_targets: seasonVouchTargetsFrom(nodeId, season),
      },
      200,
      { "Cache-Control": "no-store" }
    );
  }

  if (contributeMode === "capture") {
    const faction = playerFaction;
    if (!faction) {
      return errorResponse(
        "MALFORMED_REQUEST",
        "faction is required (red, blue, green, or yellow).",
        400
      );
    }

    const relayAction = parseRelayAction(body.action);

    try {
      const relayResult = await applyRelayContributeWithRetry(db, {
        objectId: pathObjectId,
        parentProfileId: pathProfileId,
        faction,
        action: relayAction,
        now,
        season,
      });
      if (!relayResult) {
        return errorResponse("NOT_FOUND", "Child object not found.", 404);
      }

      return jsonResponse(
        {
          object_id: pathObjectId,
          node_id: nodeId,
          contribute_mode: relayResult.actionApplied,
          held_by_faction: relayResult.heldByFaction,
          held_until: relayResult.heldUntil,
          cooldown_until: relayResult.cooldownUntil,
          hold_epoch_start: relayResult.holdEpochStart,
          relay_compromised: relayResult.overharvestTriggered,
          idempotent: relayResult.idempotent,
        },
        200,
        { "Cache-Control": "no-store" }
      );
    } catch (e) {
      if (e instanceof Error) {
        if (e.message === "RELAY_WRITE_CONFLICT") {
          return errorResponse(
            "RELAY_WRITE_CONFLICT",
            "Relay update conflict under load. Try again.",
            409
          );
        }
        if (e.message === "RELAY_COMPROMISED") {
          return errorResponse(
            "RELAY_COMPROMISED",
            "This relay is compromised — rekey before capture.",
            409
          );
        }
        if (e.message === "RELAY_SHIELDED") {
          return errorResponse(
            "RELAY_SHIELDED",
            "Shield artifact active — this relay cannot be captured until the hold expires.",
            409
          );
        }
        if (e.message === "REINFORCE_FACTION_MISMATCH") {
          return errorResponse(
            "REINFORCE_FACTION_MISMATCH",
            "Reinforce only works when your faction already holds this relay.",
            409
          );
        }
        if (e.message === "RELAY_COOLDOWN") {
          return errorResponse(
            "RELAY_COOLDOWN",
            "Relay is in cooldown after a recent capture or reinforce. Try again later.",
            429
          );
        }
      }
      throw e;
    }
  }

  if (contributeMode !== "fragment") {
    return errorResponse("NOT_CONTRIBUTABLE", "This object is not accepting contributions.", 422);
  }

  doc = markFragmentNodeClaimed(doc, nodeId);
  const updatedAt = now.toISOString();
  await persistGameNodeDocument(
    db,
    existing,
    doc,
    typeof doc.public_state === "string" ? doc.public_state : existing.public_state,
    updatedAt
  );

  const unlockEffects = await applyUnlockSideEffects(db, nodeId, doc, now, season);

  return jsonResponse(
    {
      object_id: pathObjectId,
      node_id: nodeId,
      contribute_mode: "fragment",
      fragment_claimed: true,
      fragments_registered: unlockEffects.fragmentsRegistered ?? 0,
      fragments_required: unlockEffects.fragmentsRequired ?? seasonFragmentNodeIds(season).length,
      finale_open: unlockEffects.finaleOpen ?? false,
      unlocked_nodes: unlockEffects.unlockedNodes,
    },
    200,
    { "Cache-Control": "no-store" }
  );
}

/**
 * Verify a player credential signature and resolve the server-bound faction
 * for the given season. The client-provided faction is never trusted.
 */
async function resolvePlayerFactionFromCredential(
  db: D1Database,
  playerCredential: Record<string, unknown> | undefined,
  seasonId: string,
  nonceGuard: NonceReplayGuard
): Promise<{
  faction: GameFaction | null;
  error: Response | null;
}> {
  if (!playerCredential) {
    return {
      faction: null,
      error: errorResponse("MISSING_CREDENTIAL", "Player credential is required for relay capture.", 401),
    };
  }

  const result = await verifySignedDocument(playerCredential, {
    expectedType: PAYLOAD_TYPES.PLAYER_CREDENTIAL,
    nonceGuard: { assertFresh: (nonce: string) => nonceGuard.assertFresh(nonce) },
  });

  if (!result.ok) {
    return {
      faction: null,
      error: errorResponse("INVALID_CREDENTIAL", result.message, 401),
    };
  }

  const publicKey = result.signature.public_key;
  const faction = await getPlayerFactionForSeason(db, publicKey, seasonId);

  if (!faction) {
    return {
      faction: null,
      error: errorResponse(
        "NOT_ENROLLED",
        "Player is not enrolled in a faction for this season.",
        403
      ),
    };
  }

  return { faction, error: null };
}
