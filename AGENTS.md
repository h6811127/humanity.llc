# AGENTS.md

Cloudflare Workers + Pages project. No Docker or external databases for local dev.

**This file is the universal entry point for both Cursor and Kilo.** It is
environment bootstrap + a **router** into the documentation corpus. It does not
replace any spec. When this file and a canonical spec disagree, the spec wins;
security, privacy, and architectural invariants are **binding** and outrank
product requirements; when a spec and the **code/tests/deployed behavior**
disagree, follow the mandatory resolution procedure (see
[Authority & precedence](#authority--precedence)).

## Environment

**Node.js 20.18.1** (`.nvmrc`). Wrangler 4.47.0 does not support Node 22+.

```bash
source ~/.nvm/nvm.sh && nvm use 20.18.1
```

| Service | Command | URL |
|---------|---------|-----|
| Worker (API + scan) | `npm run worker:migrate:local` then `npm run worker:dev` | `http://127.0.0.1:8787` |
| Pages (static site) | `npm run pages:dev` | `http://localhost:8788` |

## Key commands

```bash
npm install
npm run worker:test          # Vitest — all worker/tests/
npm run verify:live:fast     # WS-LIVE belt — PSO five-layer + city game (CI)
npm run verify:live          # WS-LIVE pre-merge (+ live-object e2e)
npm run ws-live:preflight    # LO-1–LO-5 engineering status report
npm run ws-live:lo1-kit      # LO-1 printed pilot field walk (site/dev/)
npm run e2e:install          # once per machine
npm run e2e                  # Playwright (starts pages:dev unless PLAYWRIGHT_SKIP_WEBSERVER=1)
npm run build                # validate static site
npm run notify:inventory     # WS-NOTIF N0 notification path registry
npm run notify:verify        # WS-NOTIF N1+ inbox / dot / browser-notify belt
npm run notify:foreground:e2e # WS-NOTIF N3 foreground U0 strip (Playwright)
```

Worker health: `GET /.well-known/hc/v1/health` — if `database: schema_missing`, run `npm run worker:migrate:local`.

Card creation needs Ed25519-signed JSON (fixtures in `worker/tests/fixtures/`). `CLOUDFLARE_API_TOKEN` only for remote deploy.

## How to use this file (agents)

1. **Find your subsystem** in [Subsystem routing](#subsystem-routing) and read the
   listed docs *before* editing code in that area.
2. **Learn the doc rules** in [Authority & precedence](#authority--precedence) and
   [Temporal status](#temporal-status-current-vs-historical-vs-future).
3. **Follow the workflow** in [Workflow](#workflow-plan--test--document--accept)
   for every change.
4. **Respect the reading requirements** in
   [Reading requirements by task](#reading-requirements-by-task).

## Subsystem routing

Read the **Start** doc first; it links the rest. **Invariants** is the section of
`docs/SYSTEM_INVARIANTS.md` that must stay true. "Code index" lists the primary
implementation modules (also a valid entry point — 141 docs are referenced from
source).

| Subsystem / area | Start doc | Invariants | Code index |
|------------------|-----------|------------|------------|
| Scan resolver / live objects | [`docs/LIVE_OBJECT_ARCHITECTURE.md`](docs/LIVE_OBJECT_ARCHITECTURE.md) · catalog [`docs/QR_DESIGN_SPACE.md`](docs/QR_DESIGN_SPACE.md) | § Live objects | `worker/src/resolver/scan-state.ts`, `scan-html.ts`, `worker/src/live-object/**` |
| Object graph / child objects | [`docs/ROOT_CARD_AND_CHILD_OBJECTS.md`](docs/ROOT_CARD_AND_CHILD_OBJECTS.md) | § Cards, keys · § Live objects | `worker/src/resolver/child-objects.ts`, `site/js/created-child-object*.mjs` |
| City game / Signal War | [`docs/CITY_GAME_V1_IMPLEMENTATION.md`](docs/CITY_GAME_V1_IMPLEMENTATION.md) § Architecture (risks **R-***, gates **B***) | § Cedar Rapids city game | `worker/src/city-game/**`, `worker/src/resolver/game-contribute.ts`, `game-update.ts` |
| Map / HUD / season snapshot | [`docs/CITY_GAME_MAP_DASHBOARD.md`](docs/CITY_GAME_MAP_DASHBOARD.md) · [`docs/SF-3_LIVING_NETWORK_LENS.md`](docs/SF-3_LIVING_NETWORK_LENS.md) | § Cedar Rapids city game (map dashboard row) | `site/js/city-game-map-*.mjs`, `map-node-snapshot.ts` |
| Discovery / pins / landing `/` | [`docs/DISCOVERY_PROJECTION.md`](docs/DISCOVERY_PROJECTION.md) · [`docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md`](docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md) § Front door | § Landing homepage (`/`) | `site/js/landing-*.mjs`, `discovery-pin-projection-core.mjs`, `site/js/landing-copy-contract.mjs` |
| Custody / keys / Safari / PWA storage | [`docs/SAFARI_KEYS_CUSTODY.md`](docs/SAFARI_KEYS_CUSTODY.md) · [`docs/CUSTODY_EASY_MODE.md`](docs/CUSTODY_EASY_MODE.md) · [`docs/CUSTODY_PHASE0_RUNBOOK.md`](docs/CUSTODY_PHASE0_RUNBOOK.md) · [`docs/OWNERSHIP_AND_CONTROL_MODEL.md`](docs/OWNERSHIP_AND_CONTROL_MODEL.md) | § Safari / PWA custody · § Cross-tab keys | `site/js/device-keys*.mjs`, `device-wallet*.mjs`, `device-custody-*.mjs`, `vouch-sign-lock.mjs` |
| Security / privacy / data policy (binding) | [`docs/REFERENCE_OPERATOR_DATA_POLICY.md`](docs/REFERENCE_OPERATOR_DATA_POLICY.md) · [`docs/SAFARI_KEYS_CUSTODY.md`](docs/SAFARI_KEYS_CUSTODY.md) | § Cards, keys, verification · § Network and polling | `worker/src/resolver/scan.ts` (no scanner identity), `worker/src/steward/**` |
| Wallet / hub / inbox / notifications | [`docs/DEVICE_INBOX.md`](docs/DEVICE_INBOX.md) · [`docs/NOTIFICATION_SYSTEM_V2.md`](docs/NOTIFICATION_SYSTEM_V2.md) · [`docs/HUB_CARD_SAFARI_RELIABILITY.md`](docs/HUB_CARD_SAFARI_RELIABILITY.md) | § Wallet and hub card rows · § OS background alerts | `site/js/device-hub*.mjs`, `device-inbox*.mjs`, `device-notification-delivery*.mjs` |
| Device shell / status dot / boot flash | [`docs/SHELL_PAGE_LOAD_CONTENT_FLASH_INVESTIGATION.md`](docs/SHELL_PAGE_LOAD_CONTENT_FLASH_INVESTIGATION.md) · [`docs/DEVICE_OS_QA.md`](docs/DEVICE_OS_QA.md) | § Device shell — status dot and hub | `site/js/device-status*.mjs`, `site/js/device-hub-ui.mjs` |
| Create / created / steward UX | [`docs/STEWARD_UX_PRESENTATION_TARGET.md`](docs/STEWARD_UX_PRESENTATION_TARGET.md) · [`docs/CORE_PRODUCT_LOOP.md`](docs/CORE_PRODUCT_LOOP.md) | § Create entry · § Product language | `site/create/**`, `site/created/**`, `site/js/create-*.mjs` |
| Hosted tier / billing / entitlements | [`docs/HOSTED_TIER_ENTITLEMENTS_AND_METERING.md`](docs/HOSTED_TIER_ENTITLEMENTS_AND_METERING.md) · [`docs/HOSTED_TIER_IMPLEMENTATION_EPICS.md`](docs/HOSTED_TIER_IMPLEMENTATION_EPICS.md) | § Hosted steward (reference operator) | `worker/src/steward/**`, `worker/src/city-game/season-entitlements*.ts`, `site/js/device-steward-entitlements*.mjs` |
| Request budgets / polling | [`docs/DEVICE_OS_REQUEST_BUDGET.md`](docs/DEVICE_OS_REQUEST_BUDGET.md) | § Network and polling | `site/js/device-live-control-poll-budget-core.mjs`, `worker/src/steward/quota.ts` |
| Merch / fulfillment / print QR | [`docs/MERCH_QR_LIFECYCLE_POLICY.md`](docs/MERCH_QR_LIFECYCLE_POLICY.md) · [`docs/MERCH_HEADLESS_COMMERCE.md`](docs/MERCH_HEADLESS_COMMERCE.md) · [`docs/features/Printify Fulfillment Middleware v1.0.md`](docs/features/Printify%20Fulfillment%20Middleware%20v1.0.md) | § Print artwork frame (merch fulfillment) | `worker/src/**/merch-qr-policy.ts`, `issue-print-artifact-qr.ts`, `fulfillment-mint.ts` |
| PWA install / offline | [`docs/PWA_INSTALL.md`](docs/PWA_INSTALL.md) · [`docs/PWA_INSTALL_IMPLEMENTATION.md`](docs/PWA_INSTALL_IMPLEMENTATION.md) | § Safari / PWA custody | `site/js/pwa-*.mjs`, `site/manifest.webmanifest` |
| Scanner experience (scan card UX) | [`docs/SCANNER_EXPERIENCE.md`](docs/SCANNER_EXPERIENCE.md) | § Scan page — live check arrive | `worker/src/resolver/scan-html.ts`, `site/scan-pass.css` |
| Visual identity / color / UI tokens | [`docs/VISUAL_IDENTITY_PRINCIPLES.md`](docs/VISUAL_IDENTITY_PRINCIPLES.md) · [`docs/UI_COLOR_SCHEME_STANDARD.md`](docs/UI_COLOR_SCHEME_STANDARD.md) | § UI tokens | `site/styles.css`, `site/scan-pass.css` |
| Product thesis / roadmap / active work | [`docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md`](docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md) · [`docs/STEWARD_DEVICE_ROADMAP.md`](docs/STEWARD_DEVICE_ROADMAP.md) · [`docs/PRODUCT_WORKSTREAM_COORDINATION.md`](docs/PRODUCT_WORKSTREAM_COORDINATION.md) | § Product language | — |
| Doc policy / archive | [`docs/DOC_MAINTENANCE.md`](docs/DOC_MAINTENANCE.md) · [`docs/archive/README.md`](docs/archive/README.md) | — | — |

**Two indexes to know:** [`docs/PRODUCT_WORKSTREAM_COORDINATION.md`](docs/PRODUCT_WORKSTREAM_COORDINATION.md)
(active work, file ownership, regression gates, changelog) and
[`docs/STEWARD_DEVICE_ROADMAP.md`](docs/STEWARD_DEVICE_ROADMAP.md) (living feature
index). Neither defines new product policy.

## Authority & precedence

Sources are not equal, and some constraints are **non-negotiable**. Resolve
conflicts in this order (higher wins):

1. **Binding constraints — security, privacy, and architectural invariants.**
   [`docs/SYSTEM_INVARIANTS.md`](docs/SYSTEM_INVARIANTS.md) plus the security /
   privacy / custody specs (e.g. `SAFARI_KEYS_CUSTODY.md`,
   `REFERENCE_OPERATOR_DATA_POLICY.md`, `MERCH_QR_LIFECYCLE_POLICY.md`) and the
   architecture canon ([`docs/LIVE_OBJECT_ARCHITECTURE.md`](docs/LIVE_OBJECT_ARCHITECTURE.md),
   `DISCOVERY_PROJECTION.md`). These **must** hold. No product requirement,
   roadmap item, or deadline may override them. If a product goal appears to
   require weakening a security/privacy/architectural invariant, **stop** — the
   product goal must be redesigned, not the invariant relaxed.
2. **Approved product requirements** — the canonical spec for the area (the
   "Start doc" in [Subsystem routing](#subsystem-routing)) and
   [`docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md`](docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md)
   for product thesis. These define *intended* behavior, subject to tier 1.
3. **Historical decisions** — [`docs/archive/`](docs/archive/) and closed
   `*_INVESTIGATION.md`. Context and rationale, **not** active policy.
4. **Future specifications** — docs marked `Draft` / `RFC` / target-state (e.g.
   `HUMANITY_OBJECT_MODEL_V1.md`, `HOSTED_TIER_PUSH_ARCHITECTURE_RFC.md`,
   `commons/*`). Do not implement as if shipped.
5. **Actual implementation** — code, tests, and deployed behavior describe *what
   is*, and are the ground truth for verification. They do **not** automatically
   override intended behavior at any tier above.

**Rule of thumb:** binding constraints (tier 1) say what is *unacceptable*;
requirements (tier 2) say what is *wanted*; code (tier 5) says what *is*.

### Resolving disagreements (mandatory)

A disagreement between any two tiers is **never** resolved by silently picking
one side — especially not by editing code to match a doc or a doc to match code.
Follow this procedure:

1. **Name the conflict** — state the two sources, the exact quotes/locations, and
   which tiers they belong to.
2. **Apply precedence** — the higher tier governs the decision. Tier 1 always
   wins; if tier 1 is silent, the next-highest applicable tier wins.
3. **Record it** — if the conflict is not already in
   [Known contradictions](#known-contradictions-for-review), add a row (or a
   linked issue) so it is reviewed by the owning workstream. Do not resolve a
   tier-1 vs tier-2 conflict locally: escalate it.
4. **Reconcile in the right place** — fix the *lower* artifact to match the
   higher (e.g. correct stale code to meet an invariant; correct a stale doc
   figure to match an approved spec), and note the change in the PR.
5. **Never** weaken a tier-1 invariant to make a lower tier pass, and never
   rewrite an approved spec to match a bug.

## Temporal status: current vs historical vs future

Do not infer status from length or age. Read the doc's own header:

- **Current / approved** — `Status: Canonical`, `Living index`, or no draft
  marker, and it matches shipped code/tests. Authoritative for its area.
- **Historical** — lives in [`docs/archive/`](docs/archive/), or titled
  `*_INVESTIGATION.md` / `*REVERTED*`. Useful for rationale; never policy.
- **Future / target** — `Status: Draft`, `RFC`, `planning only`, or "target
  state" in the header. Design intent; not a build instruction until promoted.
- **Partially current** — a current doc may still contain stale numbers or
  flags. Treat the *invariant* as current and the stale figure as a
  [contradiction](#known-contradictions-for-review) to flag, not to obey.

## Reading requirements by task

| Task | Must read before coding |
|------|-------------------------|
| Any change | This file's [Workflow](#workflow-plan--test--document--accept) + the area's Invariants section |
| Shell / wallet / status dot / scan SSR | `SYSTEM_INVARIANTS.md` § Device shell, § Wallet, § Cross-tab keys, § Scan page |
| City game mechanics / snapshot / map | `CITY_GAME_V1_IMPLEMENTATION.md` § Architecture + `SYSTEM_INVARIANTS.md` § Cedar Rapids + `CITY_GAME_MAP_DASHBOARD.md` |
| Landing `/` copy or composition | `PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md` § Front door + `SYSTEM_INVARIANTS.md` § Landing + `site/js/landing-copy-contract.mjs` |
| Custody / keys / create / recovery | `SAFARI_KEYS_CUSTODY.md` + `CUSTODY_EASY_MODE.md` + `OWNERSHIP_AND_CONTROL_MODEL.md` |
| Hosted tier / billing / entitlements | `HOSTED_TIER_ENTITLEMENTS_AND_METERING.md` + `SYSTEM_INVARIANTS.md` § Hosted steward |
| Product copy / positioning | `PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md` + `SYSTEM_INVARIANTS.md` § Product language |
| Any new invariant or spec change | `DOC_MAINTENANCE.md` first |

## Workflow: plan → test → document → accept

Apply to every change, in both Cursor and Kilo (tool-agnostic):

1. **Plan** — identify the subsystem, read the required docs, and check
   [`docs/PRODUCT_WORKSTREAM_COORDINATION.md`](docs/PRODUCT_WORKSTREAM_COORDINATION.md)
   for active branches so you do not duplicate open PR scope. For non-trivial
   work, write the plan as a short checklist (TodoWrite in Kilo, a task list in
   Cursor) before editing.
2. **Implement** — follow the area's invariants. Keep changes scoped to the
   subsystem's file ownership (see coordination doc). Do not modify unrelated
   subsystems.
3. **Test** — add/extend a regression test that reproduces the requirement.
   Run the fast belt every change (`npm run verify:desk:fast`); run the surface
   belt before merge (see checklist below). A change is not done until the
   relevant belt is green.
4. **Document** — if the change adds a lasting rule, add a row to
   `SYSTEM_INVARIANTS.md` + a test (per `DOC_MAINTENANCE.md`). Do **not** create
   a new investigation doc for routine bugs. Update the canonical spec when
   intended behavior changes. Never rewrite a spec to match a bug.
5. **Accept** — verify: belts green, invariants updated, and (for user-facing
   changes) the acceptance criteria in the area spec are demonstrably met.
   Record any [contradiction](#known-contradictions-for-review) you had to work
   around.

**Merge gate:** `npm run verify:desk:fast` (always) + the surface belt(s) for
your area + `npm run verify:desk` before merge when touching shell/`/created/`.

## Enforcing invariants effectively

Invariants are only real if they are mechanically checked. Prefer, in order:

1. **A test that fails** when the invariant breaks (best — e.g.
   `device-status-shell-modules.test.ts` guards the status module graph).
2. **A verify belt** that exercises the surface (`npm run verify:city-game`,
   `verify:desk`, `verify:landing`, `verify:live`).
3. **A contract module** the code imports (e.g.
   `site/js/landing-copy-contract.mjs` forbids retired landing snippets).
4. **A doc row** in `SYSTEM_INVARIANTS.md` — the floor, not the ceiling.

If you touch a surface and its invariant has no test, add one. When a deploy
changes behavior, update the invariant row in the same release.

## Documentation maintenance (summary)

Full policy: [`docs/DOC_MAINTENANCE.md`](docs/DOC_MAINTENANCE.md).

- Three layers, do not conflate: **invariants** (`SYSTEM_INVARIANTS.md`),
  **feature custody specs**, **indexes** (roadmap, coordination).
- Bug fix with a lasting rule → invariant row + test. Bug fix with no new rule →
  PR/issue only, **no new doc**.
- Closed investigation → `docs/archive/`. Do not treat archived docs as policy.
- Preserve existing engineering knowledge; do not delete or relocate specs to
  "tidy up". Navigation lives in this file, not by mutating the corpus.

## Known contradictions for review

Genuine doc-vs-doc / doc-vs-config conflicts identified during audit. **For
individual review and reconciliation by the owning workstream** — do not
silently edit code to match one side. (Game-design aspects of the city-game
items are owned by a separate agent.)

| # | Contradiction | Evidence | Owner |
|---|---------------|----------|-------|
| 1 | `CITY_GAME_ENABLED` stated as `0` and as `1` within the same doc; config/production are `1` | `SYSTEM_INVARIANTS.md:277` vs `:285`; `worker/wrangler.toml:38` | WS-CR |
| 2 | City-game node count 15/25/50 vs 40 | `CITY_GAME_V1_IMPLEMENTATION.md` (S1=15…) vs `CITY_GAME_NODE_INSTALL_MAP.md` (40) vs `site/data/city-game-cr-season-01.json` (`node_01..node_40`) | WS-SCALE / game-design agent |
| 3 | Retired `#launch-doors` "Three ways in" still described as current | `site/README.md:55` vs `site/js/landing-copy-contract.mjs` (forbidden) | WS-QUALITY |
| 4 | `CITY_GAME_OPERATOR_DIGITAL_PLAY` repo `1` vs production `0` | `worker/wrangler.toml:42` vs deployed var | WS-CR |
| 5 | Hosted steward described as gated off until G0, but flag is on | `HOSTED_TIER_IMPLEMENTATION_EPICS.md` rollout vs `worker/wrangler.toml:27` | WS-REV |
| 6 | No invariant governs `scan-game-contribute` feedback/cooldown copy (gap, not conflict) | `SYSTEM_INVARIANTS.md:300` lists the file; no copy contract | WS-SW |

## Known test-infra flakes

Non-deterministic test failures that are **not** product defects. If you hit one,
re-run before investigating; if it reproduces, file it against the named area.

| Flake | Symptom | Notes |
|-------|---------|-------|
| Intermittent full-suite D1 error | `verify:desk:fast` / `worker:test` occasionally reports 1 failed test with `D1_ERROR: no such table: main.qr_credentials_v23_legacy: SQLITE_ERROR` | The string is a **simulated** error from `worker/tests/live-control.test.ts:373` (intentional 503-path coverage), not a real missing table. Observed once in ~6 full runs; not reproducible in isolation (5 consecutive clean runs of 4067 tests). Treat as a rare worker-thread startup/timing flake under full-suite load. Re-run to confirm; do not change app code. |

## Agent checklist

1. Read `PRODUCT_WORKSTREAM_COORDINATION.md` — check active branches; do not duplicate open PR scope.
2. Read `SYSTEM_INVARIANTS.md` for your surface before editing shell/wallet/scan code. City game: [`docs/CITY_GAME_V1_IMPLEMENTATION.md`](docs/CITY_GAME_V1_IMPLEMENTATION.md) § Architecture (risks **R-***, gates **B***). Live objects / design space: [`docs/LIVE_OBJECT_ARCHITECTURE.md`](docs/LIVE_OBJECT_ARCHITECTURE.md). Read-only city board: [`docs/CITY_GAME_MAP_DASHBOARD.md`](docs/CITY_GAME_MAP_DASHBOARD.md).
3. Run `npm run verify:desk:fast` (every change); `npm run verify:desk` before merge. Surface extras: workstream doc · city game: `npm run verify:city-game` · public network player flow: `npm run verify:public-network-player-flow:fast` (shells) / `npm run verify:public-network-player-flow` (+ e2e) / `npm run verify:public-network-player-flow:production` (post-deploy) · human field walk: `npm run player-flow:field-kit` · PD sign-off: `npm run player-flow:sign-off`. **Landing `/`:** **live world index** north star (physical internet; beachhead city = density not identity — [`PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md`](docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md) § Front door) · discovery-first hero **“Check what's true right now…”** + places-first **`#landing-places`** (P5a–c) — never restore “Live state on real objects,” hero Create CTA, retired **`#launch-doors`**, boards-primary **Public live boards** H2, or single-city/game-company homepage framing; run `npm run verify:landing` (contract: `site/js/landing-copy-contract.mjs`).
4. Bump `DEVICE_SHELL_ASSET_VERSION` when adding imports to the status module graph; list files in `DEVICE_STATUS_SHELL_JS_FILES`.
5. After `site/scan-pass.css` changes: `npm run worker:bundle-scan`.
6. Shell boot flash (RC-1–RC-7): [`docs/SHELL_PAGE_LOAD_CONTENT_FLASH_INVESTIGATION.md`](docs/SHELL_PAGE_LOAD_CONTENT_FLASH_INVESTIGATION.md) · `npm run worker:test:shell-boot`.

## Status dot guardrails (summary)

Full contracts: [`docs/SYSTEM_INVARIANTS.md`](docs/SYSTEM_INVARIANTS.md) § Device shell.

- Dot opens hub on `/`, `/create/`, `/created/`; on `/wallet/` scrolls to saved cards only.
- Red outline = total status graph failure (`data-device-status-error`); partial = amber ring, hub still opens.
- Never merge a new static import on the status graph without the file in the same deploy + shell modules list test.

Manual smoke: `docs/DEVICE_OS_QA.md` **P0-3**. Safari shell changes: **P0-W** on production WebKit.