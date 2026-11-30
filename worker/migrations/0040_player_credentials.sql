-- Migration 0040: Anonymous player credentials for Signal War faction membership
--
-- Stores cryptographically-bound anonymous player credentials.
-- Each credential is tied to one faction for one season.
-- No personal information is stored -- only a public key, season, and faction.

CREATE TABLE IF NOT EXISTS player_credentials (
  credential_id TEXT PRIMARY KEY,
  public_key_base58 TEXT NOT NULL,
  season_id TEXT NOT NULL,
  faction TEXT NOT NULL CHECK (faction IN ('red', 'blue', 'green', 'yellow')),
  created_at TEXT NOT NULL,
  last_used_at TEXT NULL,
  credential_document_json TEXT NOT NULL,
  UNIQUE(public_key_base58, season_id)
);

CREATE INDEX IF NOT EXISTS idx_player_credentials_season_faction
  ON player_credentials(season_id, faction);
CREATE INDEX IF NOT EXISTS idx_player_credentials_public_key
  ON player_credentials(public_key_base58);
