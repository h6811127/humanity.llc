# Product positioning and loop strategy

**Status:** Active  
**Purpose:** Positioning synthesis, narrative sequencing, front-door entry strategy, and phased implementation plan.  
**Parent:** `docs/PHASE_A_STRANGER_PATH_PRIORITIES.md` · `docs/STATUS_PLATE_PILOT.md`  
**Language policy:** [`PRODUCT_LANGUAGE_STRATEGY.md`](PRODUCT_LANGUAGE_STRATEGY.md)  
**Object model (protocol):** [`ROOT_CARD_AND_CHILD_OBJECTS.md`](ROOT_CARD_AND_CHILD_OBJECTS.md)  
**Last updated:** 2026-08-28 — Front door **north star** + world-index framing + DENSE + **DEMO try-live** (contract v17)

---

## Narrative stack (canonical — do not collapse)

| Layer | Message | Where |
|-------|---------|--------|
| Hook | **The sticker stays. The status changes.** | Landing create footnote · `/shop/` · scan curiosity CTAs — **not** hero H1 ([`SYSTEM_INVARIANTS.md`](SYSTEM_INVARIANTS.md) § Landing) |
| Mechanism | Print once · scanners read today’s signed state · update or revoke without reprint | Create CTA note · `/shop/` · scan page |
| Category | Public programmable objects / **physical software objects** | Hero subline · trust disclosures · [`site/what-can-a-qr-do/physical-software-objects/`](../site/what-can-a-qr-do/physical-software-objects/) |
| Summer wedge | Hoodie (wear) · deploy on surfaces · Cedar Rapids (place) | **`#landing-live-object-carriers`** (shipped) · shelves/boards · [`MERCH_FUNNEL_MVP.md`](MERCH_FUNNEL_MVP.md) · [`CITY_GAME_V1_IMPLEMENTATION.md`](CITY_GAME_V1_IMPLEMENTATION.md) |
| Catalog | Research, portfolio depth, internal way-finder — **not** the front door | `site/what-can-a-qr-do.html` · [`QR_DESIGN_SPACE.md`](QR_DESIGN_SPACE.md) § Catalog roles |

**Forbidden on `/`:** “Live state on real objects” as hero H1; hero-only Create CTA; leading with lost-item relay as company identity; product carousel; full shop embed ([`landing-copy-contract.mjs`](../site/js/landing-copy-contract.mjs) · [`SYSTEM_INVARIANTS.md`](SYSTEM_INVARIANTS.md) § Landing).

---

## Front door strategy

**November 2026 decision:** Humanity's homepage introduces the mission, **Make the physical world interactive**, and the vision of a general-purpose platform for creating, publishing and discovering interactive physical-world experiences. Discovery lives at `/discover/`. Wake the City is the flagship limited, digital-first demonstration, not the company identity or an available self-serve game builder. `/build/` distinguishes creating one live object today from discussing pilot deployments. See [`SYSTEM_INVARIANTS.md`](SYSTEM_INVARIANTS.md) for the current homepage contract. The following discovery-first homepage decisions are historical; their guidance on sparse catalog honesty and separation of product identity from beachhead density still applies to discovery.

### North star vs beachhead (do not conflate)

| Choice | Meaning | Role |
|--------|---------|------|
| **A — Live world index** | `/` is the **front door of the physical internet**: browse the live public layer on real objects (places, boards, tags, wear) without an account | **Product identity** — build toward this |
| **C — Beachhead city portal** | Cedar Rapids (and summer wedges: hoodie, city board) supply **honest density** while the graph is sparse | **Content / GTM stage** — not the brand of `/` |

**Decision (2026-08-28):** Follow **A**. Treat **C as fill for A’s shelves**, not as homepage identity. Do not optimize `/` to read as “the Cedar Rapids civic/game app.” Optimize so that if density grew to many cities tomorrow, the IA would still be right.

**Sparse-graph rule:** Fail-**closed** on nearness, fullness, and “live now” claims until they are true; fail-**open** on a real small catalog (or an honest empty). Never pad density. Never imply one city *is* the physical internet.

**Delight rule:** Motion on `/` proves the medium (**status changed** / space reordered) — not game-company chrome. Ambient “board weather” waits on signed network-lens honesty (B13 / GT-8). Spec ownership: presentation streams under this north star; protocol unchanged.

### Shipped composition (machinery — still discovery-first)

**Decision (shipped):** **Discovery-first landing** — `/` is a **places + boards browse index** (no marketing landing, no shop grid). Primary strip: **Places near me** (DiscoveryPins); **Boards & seasons** secondary. Strangers browse public truth; stewards use create/shop from secondary rows. **Option B (shipped):** top-nav **Create** → steward chooser (deploy + wear), not a protocol form.

**Framing target:** Same machinery, **world-index** voice — “live layer over reality, currently sparse” — not “municipal CR dashboard with optional other regions.” Region default may remain Cedar Rapids until multi-city density exists; that is a **default catalog**, not the product noun.

**Decision (shipped):** **`#landing-live-object-carriers`** — one static **Live object carriers** row after public boards, hydrating from `shop-config.json` + store catalog when Worker is reachable. Links to `/shop/`; replaces retired **`#launch-doors`**. **Not** a carousel — revisit swipe UI only when ≥5 distinct carriers with photography.

### Three user jobs (not twelve catalog pages)

| Job | User question | Primary entry on `/` | Protocol (unchanged) |
|-----|---------------|----------------------|----------------------|
| **Activate a place** | “What's happening / what's true near me?” | Shelves + **`#landing-places`** (pin strip + Sort near me + region) + **Boards & seasons** · full browse at [`/discover/…`](../site/discover/) ([`DISCOVERY_PROJECTION.md`](DISCOVERY_PROJECTION.md) § P5). Beachhead default region may be Cedar Rapids — **region ≠ product**. | `game_node` + Layer 5 · boards link to `/play/` |
| **Deploy on something** | “Something in the world should stay *true*.” | **Start with one live object** → `/create/` | Deploy wizard · legacy flat compat per [`ROOT_CARD_AND_CHILD_OBJECTS.md`](ROOT_CARD_AND_CHILD_OBJECTS.md) |
| **Wear live state** | “What I wear should mean something *today*.” | **`#landing-live-object-carriers`** → `/shop/` (shipped) · scan curiosity CTA (primary merch funnel) | `scope: print_artifact`; steward updates from `/created/` |

Lost-item relay, status plate, menus, crisis cards, etc. are **catalog instances** of job #2 — field pilots and portfolio depth, **not** homepage nouns.

### Landing section order (discovery + revenue hooks)

| Order | Section | Role |
|-------|---------|------|
| 1 | Discovery hero + trust chips | Utility headline — check before you go |
| 2 | **Browse by need** shelves | Filter boards by job (live now · open/paused · return/hours) |
| 3 | Search + **`#landing-places`** | Primary `/` job — listed pins + optional near-me sort ([`DISCOVERY_PROJECTION.md`](DISCOVERY_PROJECTION.md) § P5) |
| 4 | **Boards & seasons** | Network lenses — season maps and public board cards |
| 5 | **`#landing-live-object-carriers`** (shipped) | Secondary commerce — one featured carrier row → `/shop/` |
| 6 | **`#landing-try-live-object`** (shipped) | Secondary **read-only** company demo plate → production `/c/…?q=…` (soft-hide if offline) |
| 7 | **`#landing-start-object-cta`** | Secondary steward entry — BYOP deploy |
| 8 | Trust disclosures · device settings | Progressive depth — not first scroll |

**Retired:** **`#launch-doors`** (Three ways in hero block). Job routes unchanged; presentation distributed across rows above.

**Secondary (unchanged):** “Organize a live season” → `/create/?intent=game` or `/created/?focus=game-season-setup` — footer / studio, not a landing hero row.

**Revenue rule:** `/` **teases** carriers and links to `/shop/`; **hosted tier** upsell stays on **`/created/`** and entitlements UI — not the discovery homepage.

**Architecture alignment:** Presentation is routing and copy only. Resolver composition (`buildScanViewModel`), custody, and child-object APIs do not fork per row. `verify:landing` + [`SYSTEM_INVARIANTS.md`](SYSTEM_INVARIANTS.md) § Landing lock discovery hero + section order (+ carriers row) and the **live world index** north star (beachhead ≠ identity).

### Create vs buy hoodie (carrier split, not capability split)

| Path | User gets | Revenue | Primitive |
|------|-----------|---------|-----------|
| **Buy (door 2)** | Curated carrier — print quality, Glitch brand, fulfillment | Product margin | Same live object on fabric |
| **Create (door 1)** | BYOP — sign, print own sticker/sign | Free today; habit + upsell | Same signing + revoke stack |
| **Install (operator)** | Printed plate placed on their door + Live walkthrough | Cash / invoice (`/install/` booking form → mailto) | Same status plate |

**Rules:**

1. **Never paywall** the core primitive — sign, one live object, publish, revoke ([`V1_PRODUCT_TRUST_MODEL.md`](V1_PRODUCT_TRUST_MODEL.md)).
2. **Charge for carriers** — hoodie, sticker sheets, print packs ([`MERCH_FUNNEL_MVP.md`](MERCH_FUNNEL_MVP.md)). Charge for **operator install** (print + place) without paywalling create.
3. **Create is step 4 of the merch funnel** — scan → want → **create card** → customize → checkout; not a competitor to commerce.
4. Under door 2 (shipped step 15): honest BYOP link — “Or print your own wear” → `/create/?intent=wear`.

**Architecture alignment:** Merch webhook mint path (`print_artifact`) and steward create path share resolver scan routes. Commerce does not grant vouch or bypass custody gates ([`MERCH_FUNNEL_MVP.md`](MERCH_FUNNEL_MVP.md) rules). `personalize.checkout_open` gating unchanged.

### Top-nav Create (Option B — shipped)

Bare `/create/` is a **two-row steward chooser**: deploy on something + wear carrier (shop). **Not** a mirror of landing door 3 — **Play the city game** stays on `/` and `/play/`; **Organize a live season** is a footnote link (`?intent=game`). **Have us put it on your door** → [`/install/`](../site/install/index.html) is the same footnote row — operator print-and-place, not a chooser door. No **General / Status plate / Lost item** tabs as the first screen.

**Architecture alignment:** Chooser is static HTML/JS routing — no new Worker routes. Deep links (`?template=`, `?intent=`) remain for pilots, merch handoff (`hc_ref`), and E2E ([`e2e/create-flow-convergence.spec.ts`](../e2e/create-flow-convergence.spec.ts)).

### General Humanity Card (internal — not user-facing)

**General / root Humanity Card** = signing identity (`profile_id`, owner key, trust, cascade revoke). Users see **@handle**, **My objects**, and **what scanners read** — not “general card” or “root node.”

| Internal (protocol/docs) | User-facing (target) |
|------------------------|----------------------|
| Root Humanity Card | Your account · @handle |
| Child object | Tag · plate · scan point · hoodie QR |
| `hc_wallet` row | Account (one key controls many objects) |
| Object graph (L1) | My objects (nested management view) |
| Network graph (L5) | Live game · season · place |

Legacy flat accounts (plate/relay **is** the root) remain valid for **read/scan/update**; new creates use deploy wizard (account + endpoint + scan link) without exposing topology ([`ROOT_CARD_AND_CHILD_OBJECTS.md`](ROOT_CARD_AND_CHILD_OBJECTS.md) § Current vs legacy).

**Architecture alignment:** No rename of `profile_id`, `object_type`, or document types. UI copy migration only. `isGeneralRootWalletEntry` and child-object endpoints unchanged.

### Abstract create (door 1 — shipped step 12)

Lead with **deployment + what scanners read**, not taxonomy tabs:

1. **What should scanners see right now?** (headline + optional detail)
2. System maps to `status_plate`, `lost_item_relay`, or future types behind the scenes.
3. Pilot presets (hours, return message, campaign line) live in collapsed **Examples** — not top-level create types.

**Architecture alignment:** Deploy wizard (`?intent=deploy`) runs `registerChildObjectAndIssueScanLink` ([`child-object-register-issue.mjs`](../site/js/child-object-register-issue.mjs)) after general-root create when no saved account exists — Account → endpoint → scan link in one submit ([`create-deploy-submit.mjs`](../site/js/create-deploy-submit.mjs)). Legacy flat POST remains for field-kit regression only when standalone disclosure is open — **no resolver fork**.

### Catalog role (portfolio + way-finder)

[`site/what-can-a-qr-do.html`](../site/what-can-a-qr-do.html) and walkthroughs are for **team prioritization**, **portfolio narrative**, and **curious builders** — linked from “More use cases,” not onboarding.

| Tag | Meaning | Front door? | Examples |
|-----|---------|-------------|----------|
| **wedge** | Summer program / revenue / proof | Yes (via doors) | Hoodie, Cedar Rapids, physical software objects |
| **pilot** | Field QA + LO gates | No | Status plate, lost-item relay |
| **research** | Design space / not shipped | No | Crisis cards, mesh, healthcare-adjacent |

See [`QR_DESIGN_SPACE.md`](QR_DESIGN_SPACE.md) § Catalog roles.

---

## Messaging matrix (canonical copy)

| Surface | Lead copy |
|---------|-----------|
| Landing hero H1 (shipped) | **Check what's true right now before you knock, pick up, or show up.** |
| Landing hero eyebrow (shipped) | **Public programmable objects** — category noun; not a second H1 |
| Landing hero subline (shipped) | Browse the live public layer on real doors, tags, and places — signed by whoever maintains them… |
| Landing meta / OG (shipped) | Browse the live public layer… Check what's true before you knock… No account / No scan trails |
| Landing places lead | Region is **one slice of the public index** (switch region / All regions); near-me sort is optional device-local |
| Landing hook (secondary) | **The sticker stays — the status changes.** — `#landing-start-object-cta` footnote |
| Landing carriers row (shipped) | **Live object carriers** — e.g. *Glitch hoodie · unique QR on fabric — preview before checkout* · **See all carriers →** `/shop/` |
| Landing try-live (shipped) | **Try a live object** — company demo status plate (`showcase-status-plate.json`); read-only; soft-hide if pointer missing |
| Browse shelves | Live now · Open or paused · Return, relay, hours |
| Public boards | **Boards & seasons** — open a board for the shared season map |
| Create row (shipped) | **Start with one live object** → `/create/` |
| Top-nav Create (shipped) | Steward chooser: deploy on something + wear carrier (shop) — not three launch doors |
| `/shop/` hero | Wear the signal. Keep the story honest. |
| Create (deploy intent) | Deploy on something — what should scanners see right now? |
| Create chooser / deploy | Keys stay in this tab until you save on this device or add recovery |
| Scan (any object) | Object name + live state + honest limit |
| `/created/` (steward) | Publish updates on Live · same QR, no reprint |
| Pilot: status plate (field/catalog only) | One plate · one question · open or closed right now |
| Pilot: lost item (field/catalog only) | Return path for finders — not your phone number on the tag |
| Commons Pass (Phase D) | Membership infrastructure for communities that refuse surveillance |
| Federation pitch | Democratic trust grammar · portable · federated operators |

**Rule:** Hero hook and meta/OG must not contradict each other. Avoid leading public copy with “OS” — reserve device-shell language for stewards. **Do not** lead company positioning with lost-item relay or status-plate pilot vocabulary.

---

## Implementation plan

### Step 1 — Status plate habit loop scorecard ✅

**Shipped:**

- Local scorecard on `/created/` for `status_plate` pilots (`site/js/status-plate-loop-scorecard.mjs`)
- Tracks manifesto publish count and last update time per `profile_id` (localStorage — no scan analytics)
- Manual milestones: printed QR, scanned from second device (owner checkboxes; print auto-checks on QR PNG download)
- Surfaces progress toward pilot habit target: **≥2 status updates**

**Exit:** `worker/tests/status-plate-loop-scorecard.test.ts`; scorecard visible on status-plate `/created/` in control workspace.

**Related:** `docs/STATUS_PLATE_PILOT.md` § Habit loop scorecard

### Step 2 — Unlock live update for live-update pilots without first-revoke gate ✅

**Shipped:** `site/js/created-first-revoke-gate.mjs` — `status_plate` and `lost_item_relay` skip revoke-first gate via `isPilotUpdateUnlocked()`.

### Step 3 — Messaging matrix alignment ✅

**Shipped:**

- Landing meta + OG aligned with matrix (`site/index.html`)
- Landing hero kicker → “Public programmable objects” (H1 unchanged)
- Create template-specific hero lead (`site/create/index.html` · `site/js/create-card.mjs`)
- Status plate field hint corrected (Live updates without reprint)
- Vitest: `worker/tests/landing-messaging.test.ts`

### Step 4 — Status plate field pilot tooling ✅

**Founder-run (field, not engineering):** deploy 5–10 real plates; score strangers with `docs/M5_STRANGER_TEST_RUNBOOK.md` and `docs/STATUS_PLATE_PILOT.md` § Pilot checklist.

**Shipped tooling (device-local):**

- `habitLoopClosed()` — true when ≥2 Live publishes + printed + second-device scan milestones
- `/created/` scorecard shows closed state + **Copy pilot summary** (JSON export for founder aggregation; no scan analytics)

**Exit:** `worker/tests/status-plate-loop-scorecard.test.ts`; field notes from exported summaries.

### Step 5 — Terminology sequencing pass (scanner vs steward) ✅

**Shipped:**

- `site/js/pilot-steward-copy.mjs` — plain-language overlay per pilot template
- `/created/` Live + Manage labels sync on template (`syncCreatedPilotStewardCopy`)
- Hub card controls use pilot-aware labels (`applyHubControlPlainLabels`)
- Revoke summary + network hints simplified for status plate and lost-item pilots
- Vitest: `worker/tests/pilot-steward-copy.test.ts`

**Rule:** Precise terms (QR credential, card revoke) remain in Advanced panels and general cards.

**Canonical policy:** [`PRODUCT_LANGUAGE_STRATEGY.md`](PRODUCT_LANGUAGE_STRATEGY.md) — plain by default, precise on purpose; scanner ≠ steward ≠ engineer. Step 5 is the steward/pilot implementation of that policy.

### Step 6 — Lost-item scan → create hint (optional) ✅

Calm footer on lost-item relay scan template only — link to `/create/?template=lost_item`. Copy in `worker/src/resolver/scan-safety.ts`; render in `scan-html.ts` (`scan-create-hint`). Tests: `scan.test.ts`, `scan-m5-showcase-paths.test.ts`.

### Step 7 — Lost-item relay field pilot tooling ✅

**Founder-run (field):** deploy 5–10 real tags; score finders with `docs/M5_STRANGER_TEST_RUNBOOK.md` and `docs/LOST_ITEM_RELAY_PILOT.md` § Pilot checklist.

**Shipped tooling (device-local):**

- `site/js/lost-item-relay-loop-scorecard.mjs` — habit loop on `/created/` for `lost_item_relay` pilots
- Target: **≥1** return message update + printed + second-device scan; **Copy pilot summary** export (`humanity_lost_item_relay_pilot_summary_v1`)

**Exit:** `worker/tests/lost-item-relay-loop-scorecard.test.ts`; field notes from exported summaries.

### Step 8 — Manifesto showcase exit verification ✅

**Shipped (local / CI):**

- `worker/tests/manifesto-showcase-exit.test.ts` — showcase JSON ↔ M5 fixture alignment; status JSON `public_snapshot` for plate + live object
- `npm run worker:test:manifesto-showcase-exit` — bundles M5 showcase path tests + site data checks

**Ops (production resolver):**

- Re-seed both stream pilots: `API_ORIGIN=https://humanity.llc npm run site:refresh-showcase`
- After commit + Pages deploy: `API_ORIGIN=https://humanity.llc npm run site:verify-showcase` — live `GET …/status` checks for `object_streams` + `public_snapshot`
- Local exit bundle: `npm run site:verify-positioning-exit`

### Step 9 — Field pilot summary aggregation ✅

**Founder-run (field):** collect **Copy pilot summary** JSON from stewards after status plate / lost-item pilots.

**Shipped tooling:**

- `site/js/pilot-summary-aggregate.mjs` — parse + rollup exported summaries (no server analytics)
- `npm run site:aggregate-pilot-summaries -- path/to/*.json` — text rollup for founder field notes

**Exit:** `worker/tests/pilot-summary-aggregate.test.ts`

### Step 10 — Front-door doc alignment ✅

**Shipped (2026-06-04):** Canonical front-door strategy in this doc; cross-links in [`ROOT_CARD_AND_CHILD_OBJECTS.md`](ROOT_CARD_AND_CHILD_OBJECTS.md) steps 19–20, [`STEWARD_UX_PRESENTATION_TARGET.md`](STEWARD_UX_PRESENTATION_TARGET.md), [`SYSTEM_INVARIANTS.md`](SYSTEM_INVARIANTS.md), [`PRODUCT_LANGUAGE_STRATEGY.md`](PRODUCT_LANGUAGE_STRATEGY.md), [`QR_DESIGN_SPACE.md`](QR_DESIGN_SPACE.md), [`MERCH_FUNNEL_MVP.md`](MERCH_FUNNEL_MVP.md), [`CORE_PRODUCT_LOOP.md`](CORE_PRODUCT_LOOP.md) Q3 targets.

### Step 11 — Create chooser (Option B) ✅

**Shipped (2026-06-04):** Bare `/create/` → steward chooser — **Your line on the network** (general), deploy, wear (`create-entry-chooser-core.mjs`, `create-entry-chooser.mjs`). Player play and organizer season are footnote links, not create rows. Deep links (`?template=`, `?intent=`, `hc_ref`) skip chooser. Template tabs moved to collapsed **Examples and object types** on the form panel (hidden for room intents including `?intent=general`).

**Exit:** `worker/tests/create-entry-chooser-core.test.ts` · `e2e/create-flow-convergence.spec.ts` § create entry chooser.

**Architecture guardrails:** Keep `?template=` and `create-flow-convergence.mjs` for pilots; `verify:desk:fast` + `e2e:create-flow-convergence` green.

### Step 12 — Deploy-intent create wizard ✅

**Shipped (2026-06-04):** `?intent=deploy` (landing door 1) shows object-first **What scanners should see** fields (`#create-deploy-wizard`). Submit: **root+child** when no saved general root (`create-deploy-submit.mjs`); **Continue on Live** when root exists; **flat legacy** when standalone disclosure is open.

**Exit:** `worker/tests/create-deploy-wizard-core.test.ts` · `e2e/create-flow-convergence.spec.ts` deploy wizard assertions.

**Architecture guardrails:** Same child-object API + backup gate ([`child-object-backup-gate-core.mjs`](../site/js/child-object-backup-gate-core.mjs)); no new `object_type` without [`LIVE_OBJECT_ARCHITECTURE.md`](LIVE_OBJECT_ARCHITECTURE.md) promotion path.

### Step 13 — Hub “My objects” presentation ✅

**Shipped (2026-06-04):** Object-first hub groups — child object rows lead, compact **Your account** line follows (not @handle as title). `/wallet/` section **My objects**. Game season limits on Manage collapse until multi-root wallet or explicit season context (`hub-objects-presentation-core.mjs`).

**Exit:** `worker/tests/hub-objects-presentation-core.test.ts` · `worker/tests/created-hosted-entitlements-core.test.ts` (game season collapse).

**Architecture guardrails:** Children stay out of `hc_wallet` ([`KEYS_CARDS_AND_VERIFICATION.md`](KEYS_CARDS_AND_VERIFICATION.md)); nested rows still reconcile from `GET …/objects`.

### Step 14 — Organizer season entry ✅

**Shipped (2026-06-04):** `/create/?intent=game` → season-root wizard (organizer key on by default). Submit: **Continue season setup on Live** when a saved general root exists, else **Create season root & continue** → `/created/?focus=game-season-setup` (opens Live object hub + game node panel). Modules: `create-organizer-season-core.mjs`, `create-organizer-season-wizard.mjs`, `create-organizer-season-submit.mjs`, `created-game-season-setup-focus.mjs`.

**Exit:** `worker/tests/create-organizer-season-core.test.ts` · `e2e/create-flow-convergence.spec.ts` § organizer season entry.

**Architecture guardrails:** Self-serve seasons use browser mint only; terminal `city-game:mint-node` stays pilot/CI ([`SYSTEM_INVARIANTS.md`](SYSTEM_INVARIANTS.md) § Cedar Rapids).

### Step 15 — Wear BYOP honest link ✅

**Shipped (2026-06-04):** `/shop/customize/` **Or print your own wear** → `/create/?intent=wear` (BYOP carrier split). Wear wizard emphasizes print-your-own garment; submit **Create card & print QR** or **Continue on Live** when a general root exists → `/created/?focus=wear-print` (opens **Print & share QR** on Live). Modules: `create-wear-wizard-core.mjs`, `create-wear-wizard.mjs`, `create-wear-submit.mjs`, `created-wear-print-focus.mjs`.

**Exit:** `worker/tests/create-wear-wizard-core.test.ts` · `e2e/create-flow-convergence.spec.ts` § wear BYOP.

**Architecture guardrails:** Same general-root create + root QR download path as merch funnel step 4; commerce `print_artifact` webhook unchanged; never paywall sign/publish/revoke.

### Step 20 — Steward UX presentation target (in progress)

**Status (2026-06-04):** Canonical **target spec** — [`STEWARD_UX_PRESENTATION_TARGET.md`](STEWARD_UX_PRESENTATION_TARGET.md). Steps 11–15 shipped front-door **routing**; Step 20 defines **room-native control** (deploy · wear · season + field kit), **Q1 decided** (one root default + dual skins + season-only fork), **room switcher**, **control vs device**, **five entry states**, **client steward state** model, **presentation policy** (add UI by room; lists show all children), and **capability-driven scan** templates. Protocol unchanged.

**Shipped:** Slice 1 — deploy vs season add-hub filter (`steward-presentation-policy-core.mjs`).

**Next slices:** Room switcher on `/created/`; add-vs-list policy; season create fork + honest beat; five entry states; season checklist + wear track chooser; season id off create.

**Exit (target):** WS-QUALITY Q3 comprehension — 5 steward sessions without room / keys confusion · room switcher + policy in UI tests · [`CORE_PRODUCT_LOOP.md`](CORE_PRODUCT_LOOP.md).

**Architecture guardrails:** No resolver fork; `?template=` remains for LO-1/LO-2 **legacy regression** and pre-convergence QRs; delegation (step 17) stays deferred with honest copy.

---

## Related

| Doc | Role |
|-----|------|
| `docs/STEWARD_UX_PRESENTATION_TARGET.md` | **Step 20** — room-native steward UX target (canonical) |
| `docs/PRODUCT_LANGUAGE_STRATEGY.md` | Plain vs precise policy; object model vocabulary |
| `docs/ROOT_CARD_AND_CHILD_OBJECTS.md` | Protocol truth + steps 19–20 presentation |
| `docs/SYSTEM_INVARIANTS.md` | Landing + create entry invariants |
| `docs/QR_DESIGN_SPACE.md` | Catalog roles (wedge · pilot · research) |
| `docs/MERCH_FUNNEL_MVP.md` | Create vs buy (carrier split) |
| `docs/LIVE_OBJECT_ARCHITECTURE.md` | Five layers — engineering map, not front door |
| `docs/PHASE_A_STRANGER_PATH_PRIORITIES.md` | Vertical priorities + narrative stack |
| `docs/STATUS_PLATE_PILOT.md` | Pilot #1 (field QA — not homepage positioning) |
| `docs/LOST_ITEM_RELAY_PILOT.md` | Pilot #2 (field QA — not homepage positioning) |
| `docs/M5_STRANGER_TEST_RUNBOOK.md` | Proof loop exit gate (**passed** 2026-05-27) |
