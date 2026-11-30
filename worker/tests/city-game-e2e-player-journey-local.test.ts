import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handlePostGameContribute } from "../src/resolver/game-contribute";
import * as seasonWindow from "../src/city-game/season-window";
import { clearSiteCodesCache } from "../src/city-game/site-codes";
import { CITY_GAME_SEASON_ROOT_PROFILE } from "./city-game-fixture-profile";
import { signDocument, withProtocolFields, PAYLOAD_TYPES, encodeBase58, BASE58_ALPHABET } from "../src/crypto";
import { randomBytes } from "crypto";
import { getPublicKeyAsync } from "@noble/ed25519";

/**
 * Local end-to-end player journey test for node_08 (Czech Village square bench relay).
 *
 * Journey: discover game -> join faction -> obtain player credential -> access node_08
 * -> capture relay -> observe faction ownership on map -> reinforce relay.
 *
 * Uses a mock D1 — no production state is mutated.
 */

const PROFILE = CITY_GAME_SEASON_ROOT_PROFILE;
const NODE_08_OBJECT = "obj_cr_node_08_bench";
const NODE_08_QR = "qr_sED4HfJ6MDG6B8Hs";
const CREATED = "2026-11-01T12:00:00.000Z";

function node08Document(heldByFaction: string | null = null, heldUntil: string | null = null) {
  return JSON.stringify({
    object_id: NODE_08_OBJECT,
    parent_profile_id: PROFILE,
    object_type: "game_node",
    public_label: "Czech Village square bench",
    public_state: heldByFaction ? `${heldByFaction} holds the relay` : "Unclaimed — relay dormant until operators open the window",
    status: "active",
    season_id: "cr_season_01_wake",
    node_role: "relay_gate",
    district: "czech_village",
    object_streams: [
      { id: "relay", class: "route", label: "Relay status", value: heldByFaction || "Unclaimed" },
      { id: "care", class: "care", label: "Trail", value: "Open" },
    ],
    game_meta: {
      visible_until: "2026-12-15T22:00:00-06:00",
      compromised: false,
      collective_progress: null,
      collective_target: null,
      unlocked_by: [],
      vouch_requires: [],
      vouch_active_for: [],
      scarcity_remaining: null,
      fragment_id: null,
      held_by_faction: heldByFaction,
      held_until: heldUntil,
      hold_epoch_start: null,
      cooldown_until: null,
      points_per_hour: null,
      artifact_id: null,
      evolution_week: null,
      overharvest_count: null,
      overharvest_limit: null,
    },
    created_at: CREATED,
    updated_at: CREATED,
  });
}

type ObjectRow = {
  object_id: string;
  parent_profile_id: string;
  object_type: string;
  public_label: string;
  public_state: string;
  status: string;
  child_object_document_json: string;
  created_at: string;
  updated_at: string;
};

class JourneyDb {
  qr = {
    qr_id: NODE_08_QR,
    profile_id: PROFILE,
    epoch: 1,
    scope: "child_object",
    print_artifact_id: null,
    object_id: NODE_08_OBJECT,
    resolver_hint: "https://humanity.llc",
    status: "active",
    payload: `https://humanity.llc/c/${PROFILE}?q=${NODE_08_QR}`,
    issued_at: CREATED,
    expires_at: null,
    credential_document_json: "{}",
    created_at: CREATED,
    updated_at: CREATED,
  };

  objects = new Map<string, ObjectRow>([
    [
      NODE_08_OBJECT,
      {
        object_id: NODE_08_OBJECT,
        parent_profile_id: PROFILE,
        object_type: "game_node",
        public_label: "Czech Village square bench",
        public_state: "Unclaimed — relay dormant until operators open the window",
        status: "active",
        child_object_document_json: node08Document(),
        created_at: CREATED,
        updated_at: CREATED,
      },
    ],
  ]);

  rateBuckets = new Map<string, { count: number; window_start: string }>();
  contributeBuckets = new Map<string, number>();
  credentials = new Map<string, { publicKeyBase58: string; seasonId: string; faction: string }>();

  prepare(sql: string) {
    const db = this;
    return {
      bind(...args: unknown[]) {
        return {
          async first<T>() {
            if (sql.includes("FROM qr_credentials WHERE qr_id")) {
              return db.qr as T;
            }
            if (sql.includes("FROM child_objects WHERE object_id")) {
              const id = String(args[0]);
              return (db.objects.get(id) as T) ?? null;
            }
            if (sql.includes("FROM rate_limit_buckets WHERE bucket_key")) {
              const key = String(args[0]);
              const row = db.rateBuckets.get(key);
              return row ? ({ count: row.count } as T) : null;
            }
            if (sql.includes("FROM game_contribute_buckets")) {
              const [objectId, seasonId, bucketDate] = args.map(String);
              const key = `${objectId}:${seasonId}:${bucketDate}`;
              const count = db.contributeBuckets.get(key);
              return count != null ? ({ contribution_count: count } as T) : null;
            }
            if (sql.includes("player_credentials") && sql.includes("public_key_base58")) {
              const publicKey = String(args[0]);
              const seasonId = String(args[1]);
              for (const cred of db.credentials.values()) {
                if (cred.publicKeyBase58 === publicKey && cred.seasonId === seasonId) {
                  return {
                    credential_id: "cred_journey",
                    public_key_base58: cred.publicKeyBase58,
                    season_id: cred.seasonId,
                    faction: cred.faction,
                    created_at: CREATED,
                    last_used_at: null,
                    credential_document_json: "{}",
                  } as T;
                }
              }
              return null as T | null;
            }
            return null as T | null;
          },
          async run() {
            if (sql.startsWith("UPDATE child_objects")) {
              const objectId = String(args[6]);
              const parentProfileId = String(args[7]);
              const row = db.objects.get(objectId);
              if (!row || row.parent_profile_id !== parentProfileId) {
                return { success: true, meta: { changes: 0 } };
              }
              if (sql.includes("AND updated_at = ?")) {
                const expectedUpdatedAt = String(args[8]);
                if (row.updated_at !== expectedUpdatedAt) {
                  return { success: true, meta: { changes: 0 } };
                }
              }
              row.object_type = String(args[0]);
              row.public_label = String(args[1]);
              row.public_state = String(args[2]);
              row.status = String(args[3]);
              row.child_object_document_json = String(args[4]);
              row.updated_at = String(args[5]);
              return { success: true, meta: { changes: 1 } };
            }
            if (sql.startsWith("INSERT INTO rate_limit_buckets")) {
              const key = String(args[0]);
              db.rateBuckets.set(key, { count: Number(args[1]), window_start: String(args[2]) });
            }
            if (sql.startsWith("UPDATE rate_limit_buckets SET count")) {
              const key = String(args[0]);
              const row = db.rateBuckets.get(key);
              if (row) row.count += 1;
            }
            if (sql.startsWith("INSERT INTO game_contribute_buckets")) {
              const key = `${args[0]}:${args[1]}:${args[2]}`;
              db.contributeBuckets.set(key, Number(args[3]));
            }
            if (sql.startsWith("UPDATE game_contribute_buckets SET contribution_count")) {
              const key = `${args[0]}:${args[1]}:${args[2]}`;
              const count = db.contributeBuckets.get(key);
              if (count != null) db.contributeBuckets.set(key, count + 1);
            }
            if (sql.startsWith("INSERT INTO player_credentials")) {
              const credentialId = String(args[0]);
              const publicKeyBase58 = String(args[1]);
              const seasonId = String(args[2]);
              const faction = String(args[3]);
              db.credentials.set(credentialId, { publicKeyBase58, seasonId, faction });
            }
            if (sql.startsWith("UPDATE player_credentials SET last_used_at")) {
              // no-op in mock
            }
            return { success: true };
          },
        };
      },
    };
  }
}

function makeRequest(body: Record<string, unknown>, env: Record<string, string | undefined> = {}): Request {
  return new Request(
    `https://humanity.llc/.well-known/hc/v1/cards/${PROFILE}/objects/${NODE_08_OBJECT}/game-contribute`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
}

async function makePlayerCredential(
  db: JourneyDb,
  faction: "red" | "blue" | "green" | "yellow",
  seasonId: string = "cr_season_01_wake"
): Promise<Record<string, unknown>> {
  const privateKey = randomBytes(32);
  const publicKey = await getPublicKeyAsync(privateKey);
  const publicKeyBase58 = encodeBase58(publicKey);

  const unsigned = withProtocolFields(
    {
      credential_id: Array.from(randomBytes(24), (b) => BASE58_ALPHABET[b % BASE58_ALPHABET.length]).join(""),
      public_key: publicKeyBase58,
      season_id: seasonId,
      faction,
      created_at: new Date().toISOString(),
      nonce: Math.random().toString(36).slice(2),
    },
    PAYLOAD_TYPES.PLAYER_CREDENTIAL
  );

  const signed = await signDocument(unsigned, { privateKey, publicKeyBase58 });

  db.credentials.set("cred_journey", { publicKeyBase58, seasonId, faction });

  return signed;
}

describe("local end-to-end player journey — node_08 relay capture", () => {
  let db: JourneyDb;
  let seasonWindowSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    db = new JourneyDb();
    seasonWindowSpy = vi.spyOn(seasonWindow, "resolveSeasonWindowPhase").mockReturnValue("open");
    vi.spyOn(seasonWindow, "isSeasonContributeOpen").mockReturnValue(true);
    clearSiteCodesCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearSiteCodesCache();
  });

  const baseEnv = {
    CITY_GAME_ENABLED: "1",
    CITY_GAME_LOCAL_PLAY_OPEN: "1",
    CITY_GAME_RELAY_CAPTURE_PLAYER: "1",
  };
  const env = baseEnv;

  it("discovers node_08 as a capture-eligible relay gate", () => {
    // node_08 is visible on the production snapshot (rumored) and is a relay_gate
    const doc = JSON.parse(db.objects.get(NODE_08_OBJECT)!.child_object_document_json);
    expect(doc.node_role).toBe("relay_gate");
    expect(doc.district).toBe("czech_village");
    expect(doc.public_label).toBe("Czech Village square bench");
  });

  it("joins faction and obtains a valid Ed25519-signed player credential", async () => {
    const credential = await makePlayerCredential(db, "blue");
    expect(credential).toBeDefined();
    expect(credential.signature).toBeDefined();
    expect(credential.public_key).toBeDefined();
    expect(credential.faction).toBe("blue");
    expect(credential.season_id).toBe("cr_season_01_wake");
  });

  it("captures node_08 relay with valid player credential", async () => {
    const credential = await makePlayerCredential(db, "blue");
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: NODE_08_QR, action: "capture", player_credential: credential }, env),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.contribute_mode).toBe("capture");
    expect(body.held_by_faction).toBe("blue");
    expect(body.held_until).toBeTruthy();
    expect(body.cooldown_until).toBeTruthy();
    expect(body.idempotent).toBeUndefined();
  });

  it("server resolves faction from credential, ignores client-provided faction", async () => {
    const credential = await makePlayerCredential(db, "blue");
    // Client sends red, credential is bound to blue — server must use blue
    const res = await handlePostGameContribute(
      makeRequest(
        { qr_id: NODE_08_QR, action: "capture", faction: "red", player_credential: credential },
        env
      ),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.held_by_faction).toBe("blue");
  });

  it("observes updated faction ownership after capture", async () => {
    const credential = await makePlayerCredential(db, "green");
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: NODE_08_QR, action: "capture", player_credential: credential }, env),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.held_by_faction).toBe("green");

    // Verify persisted document reflects faction ownership
    const row = db.objects.get(NODE_08_OBJECT);
    const doc = JSON.parse(row!.child_object_document_json);
    expect(doc.game_meta.held_by_faction).toBe("green");
    expect(doc.public_state).toMatch(/holds the relay/);
  });

  it("reinforces relay after capture (same faction)", async () => {
    const blueCred = await makePlayerCredential(db, "blue");
    const res1 = await handlePostGameContribute(
      makeRequest({ qr_id: NODE_08_QR, action: "capture", player_credential: blueCred }, env),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res1.status).toBe(200);

    // Same-faction reinforce during cooldown is allowed (extends hold)
    const blueCred2 = await makePlayerCredential(db, "blue");
    const res2 = await handlePostGameContribute(
      makeRequest({ qr_id: NODE_08_QR, action: "reinforce", player_credential: blueCred2 }, env),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.contribute_mode).toBe("reinforce");
    expect(body2.held_by_faction).toBe("blue");
  });

  it("rejects capture without player credential (401)", async () => {
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: NODE_08_QR, action: "capture", faction: "blue" }, env),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res.status).toBe(401);
  });

  it("rejects capture before season opens (window phase: before)", async () => {
    seasonWindowSpy.mockReturnValue("before");
    vi.spyOn(seasonWindow, "isSeasonContributeOpen").mockReturnValue(false);

    const credential = await makePlayerCredential(db, "blue");
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: NODE_08_QR, action: "capture", player_credential: credential }, env),
      db as any,
      env,
      PROFILE,
      NODE_08_OBJECT
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("SEASON_CLOSED");
  });
});
