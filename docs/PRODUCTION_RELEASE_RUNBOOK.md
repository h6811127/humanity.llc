# Production Release: Homepage and Wake the City

**No-go until every gate has an owner and evidence.** Use a clean, isolated release checkout, Node `20.18.1`, Wrangler `4.47.0` (`npm ci`), `sqlite3`, and `jq`. This is an operator procedure; local tooling never contacts Cloudflare or deploys. Do not use a developer's gameplay worktree, `.dev.vars`, local seed, or the quarantined recovery repository.

## 1. Approve The Candidate

| Approval | Required evidence |
|---|---|
| Release owner | Approved base, final immutable SHA, publish window, single operator and change lock, rollback thresholds and ownership. |
| Gameplay owner (Agent A) | Final commit(s) for secret-backed validation and player enrollment; review enrollment, repeat enrollment, faction binding, contribution, fail-closed missing/malformed secret, and no code in rendered/returned state. Do not copy or independently replace gameplay authorization. |
| Season operator | Approved season ID, production root, signed node/object/QR bindings, time window, launch gate and field sign-off. The inherited June–September 2026 window is expired. |
| DB owner | Migration ledger, isolated rehearsal and post-schema report, QR rebuild decision, Time Travel bookmark, and data-recovery approval process. |
| Security owner | Exact artifacts and their manifest, incident/rotation completion plan, on-site cutover, and credential-safe fallback pair. |

Bring in the approved gameplay commits and the tooling commit, then cherry-pick the founder-approved homepage pair **in order** if absent: `git cherry-pick 26c34f94 8f731c32`. Do not merge the homepage branch wholesale; that would import its gameplay base. Keep the approved homepage design unchanged. Inspect the full diff from the approved base; record the SHA, then run:

```sh
node --test worker/scripts/release-safety.test.mjs
npm run verify:desk:fast
npm run verify:desk
npm run verify:city-game
npm run verify:landing
npm run verify:public-network-player-flow
```

Rehearse upgrade and rollback with an isolated D1 database. Do not use `--remote` in rehearsal or reuse the committed `preview_database_id` (it equals the production ID). Exercise enrollment and contributions before and after the cutover. Check public board and scan flows on mobile and desktop, including the ended/unavailable season fallback and WebKit. Run Agent A's final publication and authorization tests by the paths in the approved commit. The Pixel 5 `city-game-relay-capture.spec.ts` suite is the Worker-backed mobile regression: it includes fresh enrollment, real capture, map sync, cooldown, reinforce, and recapture. The legacy `city-game-mobile-journey-real.spec.ts` uses fixed local origins and injects replacement UI handlers; do not count it as end-to-end evidence. Keep a real-device walk as an operator sign-off.

## 2. Seal Exact Artifacts

Create a **disposable build checkout** at the candidate SHA and a separate **clean release checkout** at the same SHA. In the build checkout, with no production secrets, run `npm ci`, `npm run worker:build-meta`, `npm run worker:bundle-scan`, and `npm run site:build-meta`. Build the Worker offline:

```sh
npx wrangler deploy --dry-run -c worker/wrangler.toml --outdir "$WORKER_BUILD_DIR"
```

To the empty `$WORKER_DIR`, copy only the emitted entry point and required runtime modules or assets. Wrangler may emit the bundle under the working directory as well as the requested output directory; confirm the actual output paths. Reject symlinks; omit source maps and build metadata that Wrangler does not upload as modules. Record the entry path as `$WORKER_ENTRY` (inside `$WORKER_DIR`). Rehearse the `--no-bundle` upload layout against staging, including module resolution. If the final Worker changes packaging or requires additional upload inputs, amend and re-review the artifact procedure before promoting.

For Pages, stage reviewed committed public paths under `$PAGES_DIR`; overlay the generated `js/build-meta.mjs` and `data/city-game-seasons-index.json` from the same build. Keep `_headers` and `_redirects`. Do not publish raw `site/`, unapproved `site/dev/`, fixtures, public sample secrets, local bindings, screenshots, private QR packs, or hidden files. Resolve any links to excluded paths before promotion. Inventory the original and staged trees so accidental omissions are visible. Both directories must be disjoint and outside the clean checkout; keep approval and manifest files outside both.

The approval JSON contains `sourceSha`, `seasonId`, `rootProfileId`, `startsAt`, and `endsAt` from the sign-offs. From the clean checkout:

```sh
node worker/scripts/release-safety.mjs seal "$PAGES_DIR" "$WORKER_DIR" "$APPROVAL_JSON" "$MANIFEST_JSON"
shasum -a 256 "$MANIFEST_JSON"
node worker/scripts/release-safety.mjs verify "$PAGES_DIR" "$WORKER_DIR" "$APPROVAL_JSON" "$MANIFEST_JSON"
```

Have the security owner review the path inventory and record the manifest SHA-256 separately. Compare it and rerun `verify` immediately before **each upload**. Do not reseal to bypass a mismatch. Protect approved artifacts from writes. The manifest pins the checkout SHA and committed Worker config and hashes each staged file; it is not a signature or proof of build provenance. Retain build logs linking the artifacts to the candidate. The scanner is a tripwire, not proof of no secrets: run a redacted secret scanner on the source/history and artifacts, and separately inspect encoded data, SVGs, images, PDFs, and QR materials. Validate non-leakage in HTML/scripts, API JSON, caches, and logs with staging-only codes.

## 3. Lock And Verify D1

The former push-triggered Worker and Pages deployments are replaced by **read-only release preflight**. Before any production writes, the release owner must confirm those legacy workflows cannot be dispatched from an old ref, cancel any queued deploys, disable independent Cloudflare Pages Git auto-deploy or Workers Builds if enabled, and exclude other CLI, dashboard, external CI and deploy-hook operators for the window. Verify the release branch cannot trigger a production or public preview upload. CI cannot lock those channels. Use a scoped operator token as documented in [Cloudflare access](CLOUDFLARE_CI_SECRETS.md).

Record the current deployments and a verified safe fallback pair before starting:

```sh
npx wrangler deployments status -c worker/wrangler.toml --json
npx wrangler pages deployment list --project-name humanity-llc --environment production --json
npx wrangler d1 migrations list humanity-resolver --remote -c worker/wrangler.toml
npx wrangler d1 time-travel info humanity-resolver -c worker/wrangler.toml --json
```

DB owner: review the pending named migrations, rehearse them against representative data and the previous Worker, and record the pre-change bookmark. Confirm `0022`/`0023`, `0030`, `0031` (including entitlement updates), `0035`/`0036`, and **`0040_player_credentials.sql`**. The inspected enrollment implementation looks up and inserts credentials and contribution reads their season faction; **0040 is required before deploying that implementation**, not an optional post-launch step. The currently observed implementation is not a final approved SHA. If the final enrollment differs, stop and re-review the migration and gate together rather than waive it. Schema is not a seed: verify the season root, signed objects, links, and edges separately; do not run a seed script as part of a routine deployment.

```sh
npm run worker:migrate:remote
npx wrangler d1 migrations list humanity-resolver --remote -c worker/wrangler.toml
npx wrangler d1 execute humanity-resolver --remote -c worker/wrangler.toml \
  --file worker/scripts/release-schema-check.sql --json
```

**Child-object QR rebuild is required if the effective schema does not already permit the scope.** `0023` adds `object_id`; it does **not** expand the original `qr_credentials` scope CHECK. Inspect the schema results, not just the ledger. If the only pre-rebuild failures are the expected QR scope/index or challenge FK gates, DB owner checks existing indexes/FKs and row counts, quiesces writes, and takes a fresh bookmark. Rehearse the exact D1 batch first, including any D1 FK/transaction restrictions; local SQLite passing is not proof of remote D1 semantics. Apply once only after that approval:

```sh
npm run worker:apply-child-object-qr-schema -- --remote
npx wrangler d1 execute humanity-resolver --remote -c worker/wrangler.toml \
  --file worker/scripts/release-schema-check.sql --json
```

This rebuild replaces `qr_credentials`, recreates key indexes (including the one-active-card guard), and rebuilds `live_control_challenges` so its `qr_id` FK targets the live table. Require all `ready` values `1`, unchanged pre/post row counts for both tables, and staging proof of child QR issuance, rejection of invalid scope/object combinations, and live-control proof. Stop on unexpected schema or FK failures; do not blindly retry a destructive rebuild.

For the row-count comparison, run this before and after the approved rebuild while writers are quiesced. For the final gate (whether or not the rebuild was needed), use `pipefail` so a CLI failure also blocks promotion:

```sh
npx wrangler d1 execute humanity-resolver --remote -c worker/wrangler.toml --json \
  --command 'SELECT (SELECT count(*) FROM qr_credentials) AS qr_rows, (SELECT count(*) FROM live_control_challenges) AS challenge_rows;'
set -o pipefail
npx wrangler d1 execute humanity-resolver --remote -c worker/wrangler.toml \
  --file worker/scripts/release-schema-check.sql --json |
  jq -e '[.[].results[]] | length == 7 and all(.[]; .ready == 1)'
```

## 4. Rotate And Promote In Order

Git contains the same 21 historical codes at `bbf5bde1` and in the inherited homepage candidate. Treat them as compromised regardless of unverified Pages history. Do not include any of them in a rollback deployment. Audit production and preview aliases, immutable deployment URLs, bundles, and repository/CI history. Remove affected public artifacts where possible and purge affected caches; this cannot revoke values. Rotate other credentials only if that incident assessment finds exposure.

Security and field owners coordinate unique cryptographically generated replacements stored in the secret manager, with the exact node coverage and season epoch expected by Agent A's approved implementation. Replace printed labels/backing cards and revoke old stock. Do not paste codes into chat, command arguments, manifests, or logs. Do not expose a mixed Worker rollout that still accepts old codes. Do not put site codes in Pages vars or the public registry.

After the D1 gate, use the protected secret-manager export as stdin. `versions secret put` clones the **latest uploaded version** in Wrangler 4.47.0, so maintain the upload freeze and verify the uploaded candidate ID before adding the secret. Recheck the sealed manifest before Worker upload and again before Pages upload:

```sh
npx wrangler versions upload "$WORKER_ENTRY" --no-bundle -c worker/wrangler.toml
npx wrangler versions list -c worker/wrangler.toml
npx wrangler versions secret put CITY_GAME_SITE_CODES -c worker/wrangler.toml < "$ROTATION_JSON"
npx wrangler versions deploy "${ROTATED_WORKER_VERSION}@100%" -c worker/wrangler.toml
npx wrangler deployments status -c worker/wrangler.toml --json
```

Record the rotated version and verify routes, bindings, crons, and health before Pages. Reconcile separately managed settings only through the change record. Verify the version rejects old codes and that new codes work in staging or with an authorized canary; generic window/QR errors are not proof of revocation. Never run a successful contribution smoke against public game state. Keep contributions closed if field cutover is incomplete.

Run the Worker smoke gate now and repeat it after Pages. Do not count a skipped root check as success. Preserve existing commerce, hosted, and live-control smoke; load `OPERATOR_AUDIT_TOKEN` through the approved environment, never log it.

```sh
export API_ORIGIN=https://humanity.llc SITE_ORIGIN=https://humanity.llc
curl -fsS "$API_ORIGIN/.well-known/hc/v1/health" |
  jq -e '.status=="ok" and .database=="ok" and .foreign_keys=="ok"'
curl -fsS "$API_ORIGIN/.well-known/hc/v1/seasons/$SEASON_ID/snapshot" >/dev/null
npm run city-game:verify-production-root
npm run city-game:smoke-production -- --all
npm run hosted:rollout:post-deploy-smoke -- --verify
npm run merch-funnel:rollout:post-deploy -- --worker
```

Only after the Worker smoke passes, confirm the production branch in the Cloudflare dashboard and upload Pages:

```sh
npx wrangler pages deploy "$PAGES_DIR" --project-name humanity-llc \
  --branch "$PAGES_PRODUCTION_BRANCH" --commit-hash "$RELEASE_SHA"
```

Record the deployment ID and confirm expected builds from the custom domain.

## 5. Smoke And Roll Back

```sh
npm run verify:landing:production
npm run verify:public-network-player-flow:production
npm run merch-funnel:rollout:post-deploy -- --pages
npm run ws-object-graph:prod-walk-preflight -- --post-walk
```

On desktop/mobile, open `/`, `/build/`, both artwork assets, Discover/Create, rules, and board. Verify badge, planned season state, and migrated scan/control paths. Pages fallback after a CI WAF block does not prove the custom domain works. Monitor Worker errors, D1 failures, latency, and contribution rejects. Any credential exposure, inconsistent status, schema failure, or broken core route is a stop/rollback trigger. Release owner records numeric monitoring thresholds and observation period before cutover.

**Rollback:** Revert Pages only for a Pages regression. For an incompatible pair, restore the audited compatible Pages fallback, then the secure Worker. For Worker-only failure before Pages, roll back the Worker only. Never target a version that accepts or renders exposed codes or that uses stale secrets. If no such versions exist, prepare and validate a sanitized holding artifact and fail-closed Worker **before launch**.

```sh
curl -fsS -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects/humanity-llc/deployments/$SAFE_PAGES_DEPLOYMENT/rollback" |
  jq -e '.success == true'
npx wrangler rollback "$SAFE_WORKER_VERSION" -c worker/wrangler.toml
```

Verify resulting deployment IDs, repeat smoke, and recheck the security gates. Worker/Pages rollback does not revert D1. Leave compatible migrations applied. For confirmed data damage only, with writes stopped and DB owner explicitly approving lost/replayed writes, use `npx wrangler d1 time-travel restore humanity-resolver --bookmark "$PRE_CHANGE_BOOKMARK" -c worker/wrangler.toml`; then verify ledger, schema, row integrity, and safe Worker compatibility before resuming writes.
