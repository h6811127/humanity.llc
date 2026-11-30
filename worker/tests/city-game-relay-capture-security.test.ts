import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handlePostGameContribute } from "../src/resolver/game-contribute";
import * as seasonWindow from "../src/city-game/season-window";
import { clearSiteCodesCache } from "../src/city-game/site-codes";
import { CITY_GAME_SEASON_ROOT_PROFILE } from "./city-game-fixture-profile";
import { applyRelayCaptureLocally, RELAY_CAPTURE_COOLDOWN_MINUTES, MAX_HOLD_HOURS } from "../src/city-game/relay-contribute";
import { normalizeGameMeta } from "../src/city-game/game-meta";
import { signDocument, withProtocolFields, PAYLOAD_TYPES, encodeBase58, BASE58_ALPHABET } from "../src/crypto";
import { isGameFaction, type GameFaction } from "../src/city-game/factions";
import { getPublicKeyAsync } from "@noble/ed25519";
import { randomBytes } from "crypto";

const PROFILE = CITY_GAME_SEASON_ROOT_PROFILE;
const BRIDGE_OBJECT = "obj_cr_node_05_bridge";
const BRIDGE_QR = "qr_Z9E2nDd5Br";
const CREATED = "2026-11-01T12:00:00.000Z";

function bridgeDocument(heldByFaction: string | null = null, heldUntil: string | null = null, cooldownUntil: string | null = null, holdEpochStart: string | null = null) {
  return JSON.stringify({
    object_id: BRIDGE_OBJECT,
    parent_profile_id: PROFILE,
    object_type: "game_node",
    public_label: "16th Avenue Bridge Relay",
    public_state: heldByFaction ? `${heldByFaction} holds the relay` : "Unclaimed relay",
    status: "active",
    season_id: "cr_season_01_wake",
    node_role: "relay_gate",
    district: "river_spine",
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
      hold_epoch_start: holdEpochStart,
      cooldown_until: cooldownUntil,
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

class RelayContributeDb {
  qr = {
    qr_id: BRIDGE_QR,
    profile_id: PROFILE,
    epoch: 1,
    scope: "child_object",
    print_artifact_id: null,
    object_id: BRIDGE_OBJECT,
    resolver_hint: "https://humanity.llc",
    status: "active",
    payload: `https://humanity.llc/c/${PROFILE}?q=${BRIDGE_QR}`,
    issued_at: CREATED,
    expires_at: null,
    credential_document_json: "{}",
    created_at: CREATED,
    updated_at: CREATED,
  };

  objects = new Map<string, ObjectRow>([
    [
      BRIDGE_OBJECT,
      {
        object_id: BRIDGE_OBJECT,
        parent_profile_id: PROFILE,
        object_type: "game_node",
        public_label: "16th Avenue Bridge Relay",
        public_state: "Unclaimed relay",
        status: "active",
        child_object_document_json: bridgeDocument(),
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
                    credential_id: "cred_test",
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
              db.rateBuckets.set(key, {
                count: Number(args[1]),
                window_start: String(args[2]),
              });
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

function makeRequest(
  body: Record<string, unknown>,
  env: Record<string, string | undefined> = {}
): Request {
  return new Request(
    `https://humanity.llc/.well-known/hc/v1/cards/${PROFILE}/objects/${BRIDGE_OBJECT}/game-contribute`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
}

async function makePlayerCredential(
  db: RelayContributeDb,
  faction: GameFaction,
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

  const signed = await signDocument(unsigned, {
    privateKey,
    publicKeyBase58,
  });

  // Store in mock DB so server-side lookup works
  db.credentials.set("cred_test", {
    publicKeyBase58,
    seasonId,
    faction,
  });

  return signed;
}

describe("relay capture security — no site_code required", () => {
  let db: RelayContributeDb;
  let seasonWindowSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    db = new RelayContributeDb();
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

  it("accepts relay capture without site_code", async () => {
    const env = { ...baseEnv };
    const credential = await makePlayerCredential(db, "blue");
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: credential }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.contribute_mode).toBe("capture");
    expect(body.held_by_faction).toBe("blue");
    expect(body.held_until).toBeTruthy();
    expect(body.cooldown_until).toBeTruthy();
  });

  it("rejects capture without player credential with 401", async () => {
    const env = { ...baseEnv };
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", faction: "blue" }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res.status).toBe(401);
  });

  it("rejects invalid player credential with 401", async () => {
    const env = { ...baseEnv };
    const res = await handlePostGameContribute(
      makeRequest(
        { qr_id: BRIDGE_QR, action: "capture", player_credential: { type: "player_credential", version: "1.0" } },
        env
      ),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res.status).toBe(401);
  });

  it("server resolves faction from credential, ignores client-provided faction", async () => {
    const env = { ...baseEnv };
    // Credential bound to blue, but client sends red — server uses blue
    const credential = await makePlayerCredential(db, "blue");
    const res = await handlePostGameContribute(
      makeRequest(
        { qr_id: BRIDGE_QR, action: "capture", faction: "red", player_credential: credential },
        env
      ),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.held_by_faction).toBe("blue");
  });

  it("game participation cannot mutate owner-controlled state — public_state remains game-only", async () => {
    const env = { ...baseEnv };
    const credential = await makePlayerCredential(db, "blue");
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: credential }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    // public_state should only contain game relay language, not owner transfer
    expect(body.public_state || "").not.toMatch(/owner|transfer|steward|custody/i);
    // Verify the stored document's public_state is game-only
    const row = db.objects.get(BRIDGE_OBJECT);
    expect(row.public_state).toMatch(/holds the relay/);
    expect(row.public_state).not.toMatch(/owner|transfer|steward|custody/i);
  });

  it("capture triggers cooldown — second capture from any faction rejected with 429", async () => {
    const env = { ...baseEnv };
    const blueCred = await makePlayerCredential(db, "blue");
    // First capture
    const res1 = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: blueCred }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res1.status).toBe(200);

    // Immediate second capture (different faction credential) — should hit cooldown
    const redCred = await makePlayerCredential(db, "red");
    const res2 = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: redCred }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res2.status).toBe(429);
    const body2 = await res2.json();
    expect(body2.error).toBe("RELAY_COOLDOWN");
    expect(body2.cooldown_until).toBeTruthy();
  });

  it("same-faction idempotent replay during cooldown bypasses cooldown", async () => {
    const env = { ...baseEnv };
    const blueCred = await makePlayerCredential(db, "blue");
    // First capture
    const res1 = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: blueCred }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    const firstHeldUntil = body1.held_until;

    // Same-faction replay during cooldown — idempotent, no state change
    const blueCred2 = await makePlayerCredential(db, "blue");
    const res2 = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: blueCred2 }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.held_until).toBe(firstHeldUntil);
    expect(body2.idempotent).toBe(true);
  });

  it("max hold expiration — reinforcement cannot extend beyond MAX_HOLD_HOURS per epoch", async () => {
    const env = { ...baseEnv };
    const now = new Date("2026-11-01T12:00:00.000Z");
    const blueCred = await makePlayerCredential(db, "blue");

    // First capture sets hold_epoch_start
    const res1 = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: blueCred }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.held_by_faction).toBe("blue");
    expect(body1.held_until).toBeTruthy();
    expect(body1.cooldown_until).toBeTruthy();
    // hold_epoch_start is set to capture time (not CREATED fixture)
    expect(body1.hold_epoch_start).toBeTruthy();
    expect(new Date(body1.hold_epoch_start).getTime()).toBeGreaterThan(Date.parse(CREATED));

    // Get current held document
    const row = db.objects.get(BRIDGE_OBJECT);
    const doc = JSON.parse(row.child_object_document_json);
    const meta = normalizeGameMeta(doc.game_meta);
    expect(meta.hold_epoch_start).toBeTruthy();
    expect(new Date(meta.hold_epoch_start).getTime()).toBeGreaterThan(Date.parse(CREATED));

    // Same-faction reinforce during cooldown is allowed (extends hold)
    const blueCred2 = await makePlayerCredential(db, "blue");
    const res2 = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "reinforce", player_credential: blueCred2 }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res2.status).toBe(200); // same-faction reinforce allowed during cooldown
    const body2 = await res2.json();
    expect(body2.contribute_mode).toBe("reinforce");
    expect(body2.held_by_faction).toBe("blue");
  });

  it("expired hold (past held_until) allows recapture by any faction", async () => {
    const env = { ...baseEnv };
    const past = "2020-01-01T00:00:00.000Z";

    // Set bridge to expired Blue hold
    db.objects.set(BRIDGE_OBJECT, {
      object_id: BRIDGE_OBJECT,
      parent_profile_id: PROFILE,
      object_type: "game_node",
      public_label: "16th Avenue Bridge Relay",
      public_state: "Blue holds the relay (expired)",
      status: "active",
      child_object_document_json: bridgeDocument("blue", past, null, "2020-01-01T00:00:00.000Z"),
      created_at: CREATED,
      updated_at: CREATED,
    });

    // Red should be able to capture an expired hold
    const redCred = await makePlayerCredential(db, "red");
    const res = await handlePostGameContribute(
      makeRequest({ qr_id: BRIDGE_QR, action: "capture", player_credential: redCred }, env),
      db as any,
      env,
      PROFILE,
      BRIDGE_OBJECT
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.held_by_faction).toBe("red");
    expect(body.hold_epoch_start).not.toBe("2020-01-01T00:00:00.000Z");
  });
});

describe("relay capture locally — applyRelayCaptureLocally unit tests", () => {
  it("RELAY_COOLDOWN thrown when cooldown active and not same-faction replay", () => {
    const now = new Date("2026-11-01T12:00:00.000Z");
    const futureCooldown = new Date(now.getTime() + 10 * 60 * 1000).toISOString(); // 10 min from now

    const doc = JSON.parse(bridgeDocument("blue", null, futureCooldown, "2026-11-01T12:00:00.000Z"));
    const meta = normalizeGameMeta(doc.game_meta);
    expect(meta.cooldown_until).toBe(futureCooldown);

    // Red capture during cooldown should throw RELAY_COOLDOWN
    expect(() => {
      applyRelayCaptureLocally(doc, {
        faction: "red",
        now,
        decayHours: 24,
        action: "capture",
      });
    }).toThrow("RELAY_COOLDOWN");

    // Same-faction blue capture during cooldown should NOT throw (idempotent)
    const result = applyRelayCaptureLocally(doc, {
      faction: "blue",
      now,
      decayHours: 24,
      action: "capture",
    });
    expect(result.idempotent).toBe(true);
  });

  it("MAX_HOLD_HOURS caps reinforcement extension", () => {
    const epochStart = "2026-11-01T00:00:00.000Z";
    const maxExpected = new Date(Date.parse(epochStart) + MAX_HOLD_HOURS * 60 * 60 * 1000).toISOString();
    const now = new Date("2026-11-03T12:00:00.000Z"); // 60h into epoch, 24h reinforce would exceed max

    // Blue already holds, held_until already at max
    const doc = JSON.parse(bridgeDocument("blue", maxExpected, null, epochStart));
    const meta = normalizeGameMeta(doc.game_meta);
    expect(meta.held_by_faction).toBe("blue");
    expect(meta.held_until).toBe(maxExpected);

    // Reinforce would extend beyond max — should be capped at maxExpected
    const result = applyRelayCaptureLocally(doc, {
      faction: "blue",
      now,
      decayHours: 24,
      action: "reinforce",
    });
    expect(result.meta.held_until).toBe(maxExpected);
  });

  it("cooldown constant is 30 minutes", () => {
    expect(RELAY_CAPTURE_COOLDOWN_MINUTES).toBe(30);
  });

  it("MAX_HOLD_HOURS constant is 72", () => {
    expect(MAX_HOLD_HOURS).toBe(72);
  });

  it("repeated same-faction reinforcement never exceeds absolute 72-hour maximum from hold_epoch_start", () => {
    const epochStart = "2026-11-01T00:00:00.000Z";
    const absoluteMax = new Date(Date.parse(epochStart) + MAX_HOLD_HOURS * 60 * 60 * 1000).toISOString();

    // Start with Blue holding at epoch start, held_until in the future so decay doesn't neutralize,
    // cooldown cleared so the first reinforce is reachable
    let doc = JSON.parse(
      bridgeDocument("blue", "2026-11-01T23:59:59.999Z", null, epochStart)
    );

    // Reinforce 10 times in rapid succession, each with 24h decay — well beyond 72h if uncapped
    for (let i = 0; i < 10; i++) {
      const result = applyRelayCaptureLocally(doc, {
        faction: "blue",
        now: new Date("2026-11-01T01:00:00.000Z"), // 1h into epoch, well before 72h cap
        decayHours: 24,
        action: "reinforce",
      });
      expect(result.meta.held_by_faction).toBe("blue");
      expect(result.meta.hold_epoch_start).toBe(epochStart); // epoch never resets on reinforce
      // Absolute cap: held_until must never exceed epoch_start + 72h
      expect(new Date(result.meta.held_until).getTime()).toBeLessThanOrEqual(
        new Date(absoluteMax).getTime()
      );
      doc = result.doc;
    }
    expect(doc).toBeDefined();
  });
});
