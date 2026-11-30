/**
 * Client-side player credential lifecycle for relay capture.
 * Generates/stores an Ed25519 keypair, signs a PLAYER_CREDENTIAL document,
 * registers it with the resolver, and supplies it for capture submissions.
 */
import {
  generateKeypair,
  encodeBase58,
  decodeBase58,
  publicKeyFromPrivateKeyBase58,
  signPlayerCredential,
  postPlayerCredentialUrl,
  playerCredentialStorageKey,
  resolverApiOrigin,
} from "./hc-sign.mjs";

const STORAGE_KEY_PRIVATE_KEY = "hc_player_private_key_base58";

function readStoredPrivateKey() {
  try {
    return localStorage.getItem(STORAGE_KEY_PRIVATE_KEY);
  } catch {
    return null;
  }
}

function writeStoredPrivateKey(privateKeyBase58) {
  try {
    localStorage.setItem(STORAGE_KEY_PRIVATE_KEY, privateKeyBase58);
  } catch {
    /* private mode / quota — server still validates */
  }
}

export async function getOrCreatePlayerKeypair() {
  const stored = readStoredPrivateKey();
  if (stored) {
    const publicKeyBase58 = await publicKeyFromPrivateKeyBase58(stored);
    return { privateKey: decodeBase58(stored), publicKeyBase58 };
  }

  const { privateKey, publicKeyBase58 } = await generateKeypair();
  writeStoredPrivateKey(encodeBase58(privateKey));
  return { privateKey, publicKeyBase58 };
}

/**
 * Ensure a player credential exists for the season AND is enrolled with the
 * resolver. Returns the signed credential document.
 *
 * Flow:
 *  - Reuse a locally stored credential for the season (survives reloads).
 *  - Refuse to silently switch factions once enrolled.
 *  - Otherwise generate a keypair, sign a PLAYER_CREDENTIAL, and register it
 *    via POST /.well-known/hc/v1/player/credentials.
 *  - 200 => enrolled; 409 => already enrolled for this key+season (reuse).
 *  - Any other failure throws with a user-visible message.
 *
 * The server is authoritative on faction (derived from the enrollment record),
 * so a tampered client-side faction cannot change the bound faction.
 */
export async function ensurePlayerCredential(seasonId, faction) {
  const storageKey = playerCredentialStorageKey(seasonId);
  let credentialDoc = null;
  try {
    credentialDoc = localStorage.getItem(storageKey);
  } catch {
    /* ignore */
  }

  if (credentialDoc) {
    try {
      const parsed = JSON.parse(credentialDoc);
      const storedFaction = parsed && parsed.faction;
      if (storedFaction && storedFaction !== faction) {
        throw new Error(
          `Already enrolled as ${storedFaction} for this season. Faction cannot be changed.`
        );
      }
      return parsed;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Already enrolled")) {
        throw err;
      }
      /* stale/corrupt — regenerate below */
    }
  }

  const { privateKey, publicKeyBase58 } = await getOrCreatePlayerKeypair();
  const credentialId = encodeBase58(crypto.getRandomValues(new Uint8Array(20)));

  const signed = await signPlayerCredential({
    credentialId,
    seasonId,
    faction,
    privateKeyBase58: encodeBase58(privateKey),
    publicKeyBase58,
  });

  let res;
  try {
    res = await fetch(postPlayerCredentialUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ player_credential: signed }),
    });
  } catch {
    throw new Error(
      "Could not reach the enrollment service. Check your connection and try again."
    );
  }

  if (res.ok || res.status === 409) {
    /* 409 = this key is already enrolled for the season; reuse the credential.
       The server's enrollment record determines the effective faction. */
    try {
      localStorage.setItem(storageKey, JSON.stringify(signed));
    } catch {
      /* ignore */
    }
    return signed;
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  const message =
    data && typeof data.message === "string" && data.message
      ? data.message
      : `Enrollment failed (${res.status}).`;
  throw new Error(message);
}

export function readPlayerCredential(seasonId) {
  try {
    const raw = localStorage.getItem(playerCredentialStorageKey(seasonId));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function playerCredentialFaction(seasonId) {
  const doc = readPlayerCredential(seasonId);
  if (!doc) return null;
  const unsigned = { ...doc };
  delete unsigned.signature;
  return unsigned.faction || null;
}
