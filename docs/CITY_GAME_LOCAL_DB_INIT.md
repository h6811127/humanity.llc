# City Game local D1 initialization (reproducible)

Local-only. Never use `--remote`. No production access.

## Why the child-object rebuild is required

`worker/migrations/0023_child_object_qr.sql` only runs:

```sql
ALTER TABLE qr_credentials ADD COLUMN object_id TEXT;
```

The original `qr_credentials` CHECK constraint (migration 0001) only permits
`scope IN ('card','print_artifact')`. Seeding a `game_node` issues a QR with
`scope='child_object'`, which the 0001 CHECK rejects. The full rebuild
(`worker/scripts/child-object-qr-schema-rebuild.sql`) recreates the table with
the `child_object` branch and the dependent `live_control_challenges` repair.

Production prerequisite: the same rebuild must be applied once to the real D1
before the first child-object QR is issued (via the documented operator
migration, not from this repo's local flow).

## Local procedure

```bash
# 1. Explicit persistent dir outside /tmp
export D1DIR="$HOME/.local/share/humanity-release-d1"
mkdir -p "$D1DIR"

# 2. Migrations (local only)
npx wrangler d1 migrations apply humanity-resolver --local \
  --persist-to "$D1DIR" --config worker/wrangler.toml

# 3. Child-object QR schema rebuild (required after migrations)
npx wrangler d1 execute humanity-resolver --local \
  --persist-to "$D1DIR" --config worker/wrangler.toml \
  --file worker/scripts/child-object-qr-schema-rebuild.sql

# 4. Worker on an unused port, same persist dir
npx wrangler dev --config worker/wrangler.toml --port 8791 \
  --persist-to "$D1DIR" --show-interactive-dev-session false

# 5. Seed (canonical QR payload origin is enforced by the Worker)
API_ORIGIN=http://127.0.0.1:8791 \
  node worker/scripts/city-game-seed-local.mjs --force
```

## Verification

```bash
npx wrangler d1 execute humanity-resolver --local --persist-to "$D1DIR" \
  --config worker/wrangler.toml \
  --command "SELECT 'cards',COUNT(*) FROM cards UNION ALL SELECT 'child_objects',COUNT(*) FROM child_objects"
curl -s http://127.0.0.1:8791/.well-known/hc/v1/health
```