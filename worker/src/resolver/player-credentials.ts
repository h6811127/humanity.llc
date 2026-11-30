import { PAYLOAD_TYPES, verifySignedDocument } from "../crypto";
import { NonceReplayGuard } from "../crypto/nonce";
import { insertPlayerCredential, getPlayerCredentialByPublicKeyAndSeason } from "../db/player-credentials";
import { errorResponse, jsonResponse } from "../http/resolver";

export async function handlePostPlayerCredential(
  request: Request,
  db: D1Database,
  env: Record<string, string | undefined>
): Promise<Response> {
  if (!db) {
    return errorResponse("DATABASE_UNCONFIGURED", "Database is not configured.", 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse("MALFORMED_REQUEST", "Invalid JSON body.", 400);
  }

  const playerCredential = body.player_credential;
  if (!playerCredential || typeof playerCredential !== "object") {
    return errorResponse("MISSING_CREDENTIAL", "player_credential is required.", 400);
  }

  const nonceGuard = new NonceReplayGuard("player_credential_register");
  const result = await verifySignedDocument(playerCredential as Record<string, unknown>, {
    expectedType: PAYLOAD_TYPES.PLAYER_CREDENTIAL,
    nonceGuard: { assertFresh: (nonce: string) => nonceGuard.assertFresh(nonce) },
  });

  if (!result.ok) {
    return errorResponse("INVALID_CREDENTIAL", result.message, 401);
  }

  const publicKey = result.signature.public_key;
  const unsigned = result.unsigned;
  const seasonId = typeof unsigned.season_id === "string" ? unsigned.season_id : "";
  const faction = typeof unsigned.faction === "string" ? unsigned.faction : "";

  if (!seasonId) {
    return errorResponse("MISSING_SEASON", "season_id is required.", 400);
  }
  if (!faction) {
    return errorResponse("MISSING_FACTION", "faction is required.", 400);
  }

  // Check if already enrolled for this season
  const existing = await getPlayerCredentialByPublicKeyAndSeason(db, publicKey, seasonId);
  if (existing) {
    return errorResponse("ALREADY_ENROLLED", "Credential is already enrolled for this season.", 409);
  }

  const credentialId = typeof unsigned.credential_id === "string" ? unsigned.credential_id : "";
  const createdAt = typeof unsigned.created_at === "string" ? unsigned.created_at : new Date().toISOString();

  await insertPlayerCredential(db, {
    credentialId,
    publicKeyBase58: publicKey,
    seasonId,
    faction: faction as "red" | "blue" | "green" | "yellow",
    createdAt,
    credentialDocumentJson: JSON.stringify(unsigned),
  });

  return jsonResponse({
    ok: true,
    credential_id: credentialId,
    season_id: seasonId,
    faction,
    message: "Player credential enrolled for season.",
  }, 200, { "Cache-Control": "no-store" });
}
