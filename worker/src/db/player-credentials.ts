import { PlayerCredentialRow, PlayerFaction } from "./types";

export async function getPlayerCredentialById(
  db: D1Database,
  credentialId: string
): Promise<PlayerCredentialRow | null> {
  return db
    .prepare(
      `SELECT credential_id, public_key_base58, season_id, faction, created_at, last_used_at, credential_document_json
       FROM player_credentials WHERE credential_id = ?`
    )
    .bind(credentialId)
    .first<PlayerCredentialRow>();
}

export async function getPlayerCredentialByPublicKeyAndSeason(
  db: D1Database,
  publicKeyBase58: string,
  seasonId: string
): Promise<PlayerCredentialRow | null> {
  return db
    .prepare(
      `SELECT credential_id, public_key_base58, season_id, faction, created_at, last_used_at, credential_document_json
       FROM player_credentials
       WHERE public_key_base58 = ? AND season_id = ?`
    )
    .bind(publicKeyBase58, seasonId)
    .first<PlayerCredentialRow>();
}

export async function getPlayerFactionForSeason(
  db: D1Database,
  publicKeyBase58: string,
  seasonId: string
): Promise<PlayerFaction | null> {
  const row = await getPlayerCredentialByPublicKeyAndSeason(
    db,
    publicKeyBase58,
    seasonId
  );
  return row ? row.faction : null;
}

export interface InsertPlayerCredentialParams {
  credentialId: string;
  publicKeyBase58: string;
  seasonId: string;
  faction: PlayerFaction;
  createdAt: string;
  credentialDocumentJson: string;
}

export async function insertPlayerCredential(
  db: D1Database,
  params: InsertPlayerCredentialParams
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO player_credentials (
        credential_id, public_key_base58, season_id, faction, created_at, last_used_at, credential_document_json
      ) VALUES (?, ?, ?, ?, ?, NULL, ?)`
    )
    .bind(
      params.credentialId,
      params.publicKeyBase58,
      params.seasonId,
      params.faction,
      params.createdAt,
      params.credentialDocumentJson
    )
    .run();
}

export async function updatePlayerCredentialLastUsed(
  db: D1Database,
  credentialId: string,
  lastUsedAt: string
): Promise<void> {
  await db
    .prepare(
      `UPDATE player_credentials SET last_used_at = ? WHERE credential_id = ?`
    )
    .bind(lastUsedAt, credentialId);
}
