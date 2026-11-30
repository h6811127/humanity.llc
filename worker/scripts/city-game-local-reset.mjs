#!/usr/bin/env node
/**
 * Deterministic LOCAL-ONLY D1 reset for city-game tests.
 *
 * Safety:
 *  - Operates only on the explicitly designated test DB directory
 *    (CITY_GAME_TEST_D1_DIR, default ~/.local/share/humanity-release-d1).
 *  - Refuses any other path (no arbitrary directory deletion).
 *  - Full mode removes only the known miniflare sqlite files, never the dir.
 *  - State mode is scoped to the local test season handle prefix.
 *  - Never touches remote/production (no --remote).
 *
 * Usage: node worker/scripts/city-game-local-reset.mjs [--state-only]
 */
import { rmSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const repoRoot = process.cwd();
const wrangler = join(repoRoot, "node_modules/.bin/wrangler");
const allowedDir = resolve(
  process.env.CITY_GAME_TEST_D1_DIR || join(homedir(), ".local/share/humanity-release-d1")
);
const argDir = process.argv.slice(2).find((a) => !a.startsWith("--"));
const persistDir = resolve(argDir || allowedDir);
const stateOnly = process.argv.includes("--state-only");
const TEST_HANDLE_PREFIX = "cedar_rapids_wake_s01";

function fail(msg) {
  console.error(`local-reset: ${msg}`);
  process.exit(2);
}

if (persistDir !== allowedDir) {
  fail(`refusing path outside designated test DB dir (${allowedDir}): ${persistDir}`);
}
if (!persistDir.includes("humanity-release-d1") && persistDir !== allowedDir) {
  fail("refusing non-test path");
}

function run(label, args) {
  const r = spawnSync(wrangler, args, { cwd: repoRoot, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`local-reset: ${label} failed (${r.status})`);
    process.exit(r.status ?? 1);
  }
}

const profileScope = `profile_id IN (SELECT profile_id FROM cards WHERE handle LIKE '${TEST_HANDLE_PREFIX}%')`;
const childScope = `parent_profile_id IN (SELECT profile_id FROM cards WHERE handle LIKE '${TEST_HANDLE_PREFIX}%')`;
const objectScope = `object_id IN (SELECT object_id FROM child_objects WHERE object_type = 'game_node' AND ${childScope})`;

const ORDINARY_SEED = [
  `INSERT OR IGNORE INTO child_objects (object_id,parent_profile_id,object_type,public_label,public_state,status,child_object_document_json,created_at,updated_at) VALUES ('obj_ordinary_test01','${process.env.CITY_GAME_TEST_PROFILE || "2Tjj5DwnADgmSjHkfFZQPtJi"}','object','Ordinary Test Object','A normal everyday object','active','{\"kind\":\"object\",\"title\":\"Ordinary Test Object\"}','2026-11-30T19:41:40.954Z','2026-11-30T19:41:40.954Z')`,
  `INSERT OR IGNORE INTO qr_credentials (qr_id,profile_id,scope,object_id,resolver_hint,status,payload,issued_at,created_at,updated_at) VALUES ('qr_Z8n7nE3dR1','${process.env.CITY_GAME_TEST_PROFILE || "2Tjj5DwnADgmSjHkfFZQPtJi"}','child_object','obj_ordinary_test01','https://humanity.llc','active','https://humanity.llc/c/${process.env.CITY_GAME_TEST_PROFILE || "2Tjj5DwnADgmSjHkfFZQPtJi"}?q=qr_Z8n7nE3dR1','2026-11-30T19:41:40.954Z','2026-11-30T19:41:40.954Z','2026-11-30T19:41:40.954Z')`,
].join("; ");

const setHoldIdx = process.argv.indexOf("--set-hold");
if (setHoldIdx !== -1) {
  const epoch = process.argv[setHoldIdx + 1];
  const held = process.argv[setHoldIdx + 2];
  if (!epoch || !held) fail("--set-hold requires <epochIso> <heldUntilIso>");
  const sql = `UPDATE child_objects SET child_object_document_json = json_set(child_object_document_json, '$.game_meta.held_by_faction', json('"blue"'), '$.game_meta.held_until', json('"${held}"'), '$.game_meta.hold_epoch_start', json('"${epoch}"'), '$.game_meta.cooldown_until', json('null')) WHERE object_id = 'obj_cr_node_05_bridge'`;
  run("set-hold", [
    "d1", "execute", "humanity-resolver", "--local",
    "--persist-to", persistDir, "--config", "worker/wrangler.toml",
    "--command", sql,
  ]);
  console.log(`local-reset: set-hold ok (${persistDir})`);
  process.exit(0);
}

const expireHold = process.argv.includes("--expire-hold");
if (expireHold) {
  const sql = `UPDATE child_objects SET child_object_document_json = json_set(child_object_document_json, '$.game_meta.held_by_faction', json('"blue"'), '$.game_meta.held_until', json('"2020-01-01T00:00:00.000Z"'), '$.game_meta.cooldown_until', json('"2020-01-01T00:00:00.000Z"')) WHERE object_id = 'obj_cr_node_05_bridge'`;
  run("expire-hold", [
    "d1", "execute", "humanity-resolver", "--local",
    "--persist-to", persistDir, "--config", "worker/wrangler.toml",
    "--command", sql,
  ]);
  console.log(`local-reset: expire-hold ok (${persistDir})`);
  process.exit(0);
}

if (stateOnly) {
  const sql = [
    `DELETE FROM game_contribute_buckets WHERE ${objectScope}`,
    `DELETE FROM live_control_challenges WHERE ${profileScope}`,
    `DELETE FROM lost_item_relay_offers WHERE ${childScope}`,
    `DELETE FROM rate_limit_buckets`,
    `UPDATE child_objects SET child_object_document_json = json_set(child_object_document_json, '$.game_meta.held_until', json('null'), '$.game_meta.held_by_faction', json('null'), '$.game_meta.cooldown_until', json('null')) WHERE object_type = 'game_node' AND ${childScope}`,
    ORDINARY_SEED,
  ].join("; ");
  run("state-only", [
    "d1", "execute", "humanity-resolver", "--local",
    "--persist-to", persistDir, "--config", "worker/wrangler.toml",
    "--command", sql,
  ]);
  console.log(`local-reset: state-only ok (${persistDir})`);
  process.exit(0);
}

mkdirSync(persistDir, { recursive: true });
const d1Dir = join(persistDir, "v3/d1/miniflare-D1DatabaseObject");
if (existsSync(d1Dir)) {
  for (const f of readdirSync(d1Dir)) {
    if (f.endsWith(".sqlite") || f.endsWith(".sqlite-wal") || f.endsWith(".sqlite-shm")) {
      rmSync(join(d1Dir, f), { force: true });
    }
  }
}

run("migrate", [
  "d1", "migrations", "apply", "humanity-resolver", "--local",
  "--persist-to", persistDir, "--config", "worker/wrangler.toml",
]);
run("child-object-rebuild", [
  "d1", "execute", "humanity-resolver", "--local",
  "--persist-to", persistDir, "--config", "worker/wrangler.toml",
  "--file", "worker/scripts/child-object-qr-schema-rebuild.sql",
]);
run("ordinary-seed", [
  "d1", "execute", "humanity-resolver", "--local",
  "--persist-to", persistDir, "--config", "worker/wrangler.toml",
  "--command", ORDINARY_SEED,
]);
console.log(`local-reset: full ok (${persistDir})`);