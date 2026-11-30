#!/usr/bin/env node
/**
 * Deterministic LOCAL-ONLY D1 reset for city-game tests.
 * Wipes the explicit local persist dir, re-applies migrations, and rebuilds
 * the child-object QR schema. Never touches remote/production.
 *
 * Usage: node worker/scripts/city-game-local-reset.mjs [persistDir]
 */
import { rmSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

const persistDir = process.argv[2] || join(homedir(), ".local/share/humanity-release-d1");
const stateOnly = process.argv.includes("--state-only");
const repoRoot = process.cwd();
const wrangler = join(repoRoot, "node_modules/.bin/wrangler");

function run(label, args) {
  const r = spawnSync(wrangler, args, { cwd: repoRoot, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`local-reset: ${label} failed (${r.status})`);
    process.exit(r.status ?? 1);
  }
}

if (stateOnly) {
  const sql = [
    "DELETE FROM game_contribute_buckets",
    "DELETE FROM live_control_challenges",
    "DELETE FROM lost_item_relay_offers",
    "UPDATE child_objects SET child_object_document_json = json_set(child_object_document_json, '$.game_meta.held_until', json('null'), '$.game_meta.held_by_faction', json('null'), '$.game_meta.cooldown_until', json('null')) WHERE object_type = 'game_node'",
  ].join("; ");
  run("state-only", [
    "d1", "execute", "humanity-resolver", "--local",
    "--persist-to", persistDir, "--config", "worker/wrangler.toml",
    "--command", sql,
  ]);
  console.log(`local-reset: state-only ok (${persistDir})`);
  process.exit(0);
}

rmSync(persistDir, { recursive: true, force: true });
mkdirSync(persistDir, { recursive: true });

run("migrate", [
  "d1", "migrations", "apply", "humanity-resolver", "--local",
  "--persist-to", persistDir, "--config", "worker/wrangler.toml",
]);
run("child-object-rebuild", [
  "d1", "execute", "humanity-resolver", "--local",
  "--persist-to", persistDir, "--config", "worker/wrangler.toml",
  "--file", "worker/scripts/child-object-qr-schema-rebuild.sql",
]);
console.log(`local-reset: ok (${persistDir})`);