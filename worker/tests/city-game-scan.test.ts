import { describe, expect, it } from "vitest";

import { renderScanPage } from "../src/resolver/scan-html";
import { buildScanViewModel } from "../src/resolver/scan-state";
import { defaultSeason } from "../src/city-game/season-loader";
import {
  gameScanPrivacyTagline,
  seasonBoardPath,
  seasonBoardPathWithNode,
} from "../src/city-game/season-config";
import { seasonWindowOnboardingStatus } from "../src/city-game/season-window";
import {
  GAME_NODE_FORBIDDEN_COPY,
  GAME_NODE_SCAN_FOOT,
  GAME_NODE_SCAN_PRIVACY_NOTE,
  gameNodeCoopHint,
  gameNodeContributeSiteCodePlaceholder,
  isCareStreamPaused,
  resolveGameNodeScanContext,
} from "../src/city-game/scan-view";
import type { CardRow, ChildObjectRow, QrCredentialRow, VerificationSummaryRow } from "../src/db/types";

import { CITY_GAME_SEASON_ROOT_PROFILE } from "./city-game-fixture-profile";

const PROFILE = CITY_GAME_SEASON_ROOT_PROFILE;
const QR = "qr_7Xk9mP2nQ4rT6vW8";
const OBJECT_ID = "obj_cr_node_01_newbo";
/** Within bundled CR season window (2026-12-01 18:00 → 2026-12-31 23:59 America/Chicago). */
const SEASON_OPEN_NOW = new Date("2026-12-15T12:00:00-06:00");

function childDocument(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    object_id: OBJECT_ID,
    parent_profile_id: PROFILE,
    object_type: "game_node",
    public_label: "NewBo relay arch",
    public_state: "Red team holds the relay",
    status: "active",
    season_id: "cr_season_01_wake",
    node_role: "relay_gate",
    district: "newbo",
    object_streams: [
      { id: "territory", class: "place", label: "Controller", value: "Red team" },
      { id: "relay", class: "route", label: "Relay status", value: "Open · 18 min" },
      { id: "bulletin", class: "narrative", label: "Bulletin", value: "Shift west" },
      { id: "care", class: "care", label: "Site", value: "Clear" },
    ],
    game_meta: {
      visible_until: null,
      compromised: false,
      collective_progress: null,
      collective_target: null,
      unlocked_by: [],
      vouch_requires: [],
      vouch_active_for: [],
      scarcity_remaining: null,
      fragment_id: null,
    },
    created_at: "2026-06-01T12:00:00.000Z",
    updated_at: "2026-06-01T12:05:00.000Z",
    ...overrides,
  });
}

function cardRow(): CardRow {
  return {
    profile_id: PROFILE,
    public_key: "pk",
    handle: "season_root",
    handle_normalized: "season_root",
    manifesto_line: "Wake the city",
    status: "active",
    card_document_json: "{}",
    created_at: "2026-06-01T12:00:00.000Z",
    updated_at: "2026-06-01T12:00:00.000Z",
  };
}

function childRow(overrides: Partial<ChildObjectRow> = {}): ChildObjectRow {
  return {
    object_id: OBJECT_ID,
    parent_profile_id: PROFILE,
    object_type: "game_node",
    public_label: "NewBo relay arch",
    public_state: "Red team holds the relay",
    status: "active",
    child_object_document_json: childDocument(),
    created_at: "2026-06-01T12:00:00.000Z",
    updated_at: "2026-06-01T12:05:00.000Z",
    ...overrides,
  };
}

function qrRow(): QrCredentialRow {
  return {
    qr_id: QR,
    profile_id: PROFILE,
    epoch: 1,
    scope: "child_object",
    print_artifact_id: null,
    object_id: OBJECT_ID,
    resolver_hint: "https://humanity.llc",
    status: "active",
    payload: `https://humanity.llc/c/${PROFILE}?q=${QR}`,
    issued_at: "2026-06-01T12:00:00.000Z",
    expires_at: null,
    credential_document_json: "{}",
    created_at: "2026-06-01T12:00:00.000Z",
    updated_at: "2026-06-01T12:00:00.000Z",
  };
}

function summary(): VerificationSummaryRow {
  return {
    profile_id: PROFILE,
    state: "registered",
    level: 1,
    label: "Registered",
    method: "registered",
    vouch_count: 0,
    latest_accepted_vouch_at: null,
    credential_ids_json: "[]",
    summary_document_json: null,
    updated_at: "2026-06-01T12:00:00.000Z",
  };
}

describe("city game scan view", () => {
  it("renders Cedar Rapids-style hero when CITY_GAME_ENABLED", async () => {
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow(),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vm.gameNode?.mode).toBe("game");
    expect(vm.gameNode?.roleEyebrow).toContain("NewBo");
    expect(vm.gameNode?.nodeId).toBe("node_01");

    const html = await renderScanPage(vm, "https://humanity.llc");
    expect(html).toContain("NewBo relay arch");
    expect(html).toContain("Controller");
    expect(html).toContain("Unclaimed");
    expect(html).toContain(GAME_NODE_SCAN_FOOT);
    expect(html).toContain(GAME_NODE_SCAN_PRIVACY_NOTE);
    expect(html).toContain("relay-game-primary");
    expect(html).toContain("Open city map");
    expect(html).toContain('href="/play/cedar-rapids/map/?node=node_01"');
    expect(html).toContain("No account. No GPS. No visit log.");
    expect(html).toContain("scan-game-privacy-note");
    expect(html).toContain("scan-game-trust-details");
    expect(html).toContain("Check at scan time");
    expect(html).toContain("scan-trust-network");
    expect(html).toContain("scan-game-state-details");
  });

  it("applies bulletin schedule to relay scan streams when season window is open", () => {
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow({
          child_object_document_json: childDocument({
            object_streams: [
              { id: "territory", class: "place", label: "Controller", value: "Unclaimed" },
              { id: "relay", class: "route", label: "Relay status", value: "Closed" },
              { id: "bulletin", class: "narrative", label: "Bulletin", value: "Awaiting season open" },
              { id: "care", class: "care", label: "Site", value: "Clear" },
            ],
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      new Date("2026-06-07T00:00:00-05:00"),
      {
        env: { CITY_GAME_ENABLED: "1" },
        season: {
          ...defaultSeason(),
          window: {
            starts_at: "2026-06-06T18:00:00-05:00",
            ends_at: "2026-06-08T22:00:00-05:00",
          },
        },
      }
    );

    expect(vm.objectStreams.find((s) => s.id === "bulletin")?.value).toBe(
      "Regroup at café window — relay stays public"
    );
    expect(vm.objectStreams.find((s) => s.id === "relay")?.value).toBe("Open · truce window");
  });

  it("applies route window schedule on skywalk at sunset", () => {
    const skywalkId = "obj_cr_node_06_skywalk";
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow({
          object_id: skywalkId,
          public_label: "Skywalk note",
          child_object_document_json: childDocument({
            object_id: skywalkId,
            public_label: "Skywalk note",
            node_role: "route_splitter",
            district: "downtown",
            object_streams: [
              { id: "territory", class: "place", label: "Split", value: "Dormant" },
              { id: "relay", class: "route", label: "Wind route", value: "Closed" },
              { id: "bulletin", class: "narrative", label: "Flood route", value: "Closed" },
            ],
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      new Date("2026-06-07T21:00:00-05:00"),
      {
        env: { CITY_GAME_ENABLED: "1" },
        season: {
          ...defaultSeason(),
          window: {
            starts_at: "2026-06-06T18:00:00-05:00",
            ends_at: "2026-06-08T22:00:00-05:00",
          },
        },
      }
    );

    expect(vm.objectStreams.find((s) => s.id === "relay")?.value).toContain(
      "Open · wind path after sunset"
    );
    expect(vm.gameNode?.coopHint).toContain("Wind route is live");
  });

  it("falls back to status plate layout when city game flag is off", () => {
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow(),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "0" } }
    );

    expect(vm.gameNode?.mode).toBe("fallback");
  });

  it("mutes game hero for care pause on maintenance stream", async () => {
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow({
          child_object_document_json: childDocument({
            object_streams: [
              { id: "territory", class: "place", label: "Controller", value: "Red team" },
              { id: "relay", class: "route", label: "Relay status", value: "Open" },
              { id: "bulletin", class: "narrative", label: "Bulletin", value: "Shift west" },
              { id: "care", class: "care", label: "Site", value: "Maintenance pause" },
            ],
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vm.gameNode?.mode).toBe("care_pause");
    const html = await renderScanPage(vm, "https://humanity.llc");
    expect(html).toContain("scan-game-care-note");
  });

  it("never renders forbidden scoreboard copy in scan hero", async () => {
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow(),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );
    const html = await renderScanPage(vm, "https://humanity.llc");
    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
    const hero = main.toLowerCase();
    for (const forbidden of GAME_NODE_FORBIDDEN_COPY) {
      if (forbidden.includes(" ")) {
        expect(hero).not.toContain(forbidden);
        continue;
      }
      expect(hero).not.toMatch(new RegExp(`\\b${forbidden}\\b`));
    }
  });

  it("renders site-code contribute block on temp_drop quorum nodes", async () => {
    const riverObject = "obj_cr_node_04_river";
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: riverObject },
        verification: summary(),
        childObject: childRow({
          object_id: riverObject,
          public_label: "Riverwalk River Lantern",
          child_object_document_json: childDocument({
            object_id: riverObject,
            node_role: "temp_drop",
            district: "river_spine",
            public_state: "Seed clue live",
            object_streams: [
              { id: "relay", class: "route", label: "Collective", value: "4 / 20" },
              { id: "care", class: "care", label: "Trail", value: "Open" },
            ],
                game_meta: {
                    visible_until: "2026-12-20T22:00:00-06:00",
                    collective_progress: 4,
                    collective_target: 20,
                },
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vm.gameNode?.showsContribute).toBe(true);
    const html = await renderScanPage(vm, "https://humanity.llc");
    expect(html).toContain('data-game-contribute="1"');
    expect(html).toContain('data-season-id="cr_season_01_wake"');
    expect(html).toContain("scan-game-contribute");
    expect(html).toContain("Contribute to quorum");
    expect(html).toContain("First scan here?");
    expect(html).toContain("not your personal score");
    expect(html).toContain("scan-game-contribute.mjs?v=4");
    expect(html).toContain('placeholder="From backing card"');
  });

  it("uses generic site-code placeholder for all contribute nodes", async () => {
    // Codes are private (CITY_GAME_SITE_CODES / worker/data), not in public season JSON.
    expect(gameNodeContributeSiteCodePlaceholder("node_04")).toBe("");
    expect(gameNodeContributeSiteCodePlaceholder("node_09")).toBe("");
    expect(gameNodeContributeSiteCodePlaceholder("node_11")).toBe("");
    expect(gameNodeContributeSiteCodePlaceholder("node_01")).toBe("");
    expect(gameNodeContributeSiteCodePlaceholder("node_10")).toBe("");
    expect(gameNodeContributeSiteCodePlaceholder(null)).toBe("");

    const markerObject = "obj_cr_node_11_marker";
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: markerObject },
        verification: summary(),
        childObject: childRow({
          object_id: markerObject,
          public_label: "Greene Square marker",
          child_object_document_json: childDocument({
            object_id: markerObject,
            node_role: "route_splitter",
            district: "greene_square",
            public_state: "Fragment live",
            game_meta: {
              visible_until: null,
              compromised: false,
              collective_progress: null,
              collective_target: null,
              unlocked_by: [],
              vouch_requires: [],
              vouch_active_for: [],
              scarcity_remaining: null,
              fragment_id: "node_11",
            },
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vm.gameNode?.contributeMode).toBe("fragment");
    expect(vm.gameNode?.contributeSiteCodePlaceholder).toBeNull();
    const html = await renderScanPage(vm, "https://humanity.llc");
    expect(html).toContain('placeholder="From backing card"');
    expect(html).toContain("Greene Square fragment");
  });

  it("detects care pause and cooperative hints", () => {
    expect(
      isCareStreamPaused([
        { id: "care", class: "care", label: "Site", value: "Maintenance pause" },
      ])
    ).toBe(true);
    expect(
      gameNodeCoopHint("temp_drop", {
        visible_until: null,
        compromised: false,
        collective_progress: 4,
        collective_target: 20,
        unlocked_by: [],
        vouch_requires: [],
        vouch_active_for: [],
        scarcity_remaining: null,
        fragment_id: null,
      })
    ).toContain("together");
    expect(
      gameNodeCoopHint("temp_drop", {
        visible_until: null,
        compromised: false,
        collective_progress: 20,
        collective_target: 20,
        unlocked_by: [],
        vouch_requires: [],
        vouch_active_for: [],
        scarcity_remaining: null,
        fragment_id: null,
      })
    ).toContain("evolved");
    const ctx = resolveGameNodeScanContext({
      objectType: "game_node",
      documentJson: childDocument({ node_role: "sanctuary" }),
      objectStreams: [],
      env: { CITY_GAME_ENABLED: "1" },
      now: SEASON_OPEN_NOW,
    });
    expect(ctx?.coopHint).toMatch(/sanctuar/i);
  });

  it("shows vouch pending on cabinet until library witness vouches", async () => {
    const cabinetObject = "obj_cr_node_07_cabinet";
    const vmPending = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: cabinetObject },
        verification: summary(),
        childObject: childRow({
          object_id: cabinetObject,
          public_label: "Czech Village cabinet",
          public_state: "Unlocked together — ask the mural what remembers winter",
          child_object_document_json: childDocument({
            object_id: cabinetObject,
            node_role: "lore_archive",
            district: "czech_village",
            game_meta: {
              unlocked_by: ["node_04"],
              vouch_requires: ["node_10"],
              fragment_id: "czech_1",
            },
          }),
        }),
        revocationDisplay: null,
        gameVouchWitnesses: {
          node_10: {
            visible_until: null,
            compromised: false,
            collective_progress: null,
            collective_target: null,
            unlocked_by: [],
            vouch_requires: [],
            vouch_active_for: [],
            scarcity_remaining: 25,
            fragment_id: null,
          },
        },
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vmPending.gameNode?.vouchGate?.met).toBe(false);
    const htmlPending = await renderScanPage(vmPending, "https://humanity.llc");
    expect(htmlPending).toContain("Vouch pending from node_10");
    expect(htmlPending).toContain("scan-game-vouch-note");

    const vmLive = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: cabinetObject },
        verification: summary(),
        childObject: childRow({
          object_id: cabinetObject,
          public_label: "Czech Village cabinet",
          public_state: "Unlocked together — ask the mural what remembers winter",
          child_object_document_json: childDocument({
            object_id: cabinetObject,
            node_role: "lore_archive",
            district: "czech_village",
            game_meta: {
              unlocked_by: ["node_04"],
              vouch_requires: ["node_10"],
              fragment_id: "czech_1",
            },
          }),
        }),
        revocationDisplay: null,
        gameVouchWitnesses: {
          node_10: {
            visible_until: null,
            compromised: false,
            collective_progress: null,
            collective_target: null,
            unlocked_by: [],
            vouch_requires: [],
            vouch_active_for: ["node_07"],
            scarcity_remaining: 24,
            fragment_id: null,
          },
        },
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vmLive.gameNode?.vouchGate?.met).toBe(true);
    const htmlLive = await renderScanPage(vmLive, "https://humanity.llc");
    expect(htmlLive).toContain("Witness vouch live · node_10");
    expect(htmlLive).not.toContain("Vouch pending from node_10");
  });

  it("renders sunset pass contribute on library witness and dormant at zero", async () => {
    const witnessObject = "obj_cr_node_10_library";
    const vmOpen = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: witnessObject },
        verification: summary(),
        childObject: childRow({
          object_id: witnessObject,
          public_label: "Library witness seal",
          child_object_document_json: childDocument({
            object_id: witnessObject,
            node_role: "witness",
            district: "downtown",
            game_meta: { scarcity_remaining: 11 },
            object_streams: [
              { id: "relay", class: "route", label: "Passes", value: "11 sunset passes remain" },
            ],
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vmOpen.gameNode?.contributeMode).toBe("scarcity");
    const htmlOpen = await renderScanPage(vmOpen, "https://humanity.llc");
    expect(htmlOpen).toContain("Claim sunset pass");
    expect(htmlOpen).toContain('data-game-contribute-mode="scarcity"');
    expect(htmlOpen).toContain('data-season-id="cr_season_01_wake"');
    expect(htmlOpen).toContain('placeholder="From backing card"');
    expect(htmlOpen).toContain("scan-game-contribute.mjs?v=4");

    const vmClosed = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: witnessObject },
        verification: summary(),
        childObject: childRow({
          object_id: witnessObject,
          public_label: "Library witness seal",
          public_state: "Witness seal closed for the night",
          child_object_document_json: childDocument({
            object_id: witnessObject,
            node_role: "witness",
            district: "downtown",
            game_meta: { scarcity_remaining: 0 },
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    expect(vmClosed.gameNode?.mode).toBe("dormant");
    expect(vmClosed.gameNode?.showsContribute).toBe(false);
  });

  it("loads contribute script from local Pages when scan origin is :8787", async () => {
    const witnessObject = "obj_cr_node_10_library";
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: witnessObject },
        verification: summary(),
        childObject: childRow({
          object_id: witnessObject,
          public_label: "Library witness seal",
          child_object_document_json: childDocument({
            object_id: witnessObject,
            node_role: "witness",
            district: "downtown",
            game_meta: { scarcity_remaining: 11 },
          }),
        }),
        revocationDisplay: null,
      },
      "http://127.0.0.1:8787",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    const localRequest = new Request("https://humanity.llc/c/x?q=qr_y", {
      headers: { Host: "127.0.0.1:8787" },
    });
    const html = await renderScanPage(vm, "https://humanity.llc", undefined, localRequest);
    expect(html).toContain("http://127.0.0.1:8788/js/scan-game-contribute.mjs?v=4");
    expect(html).not.toContain("https://humanity.llc/js/scan-game-contribute.mjs");
  });

  it("loads contribute script from env override when wrangler simulates production host", async () => {
    const witnessObject = "obj_cr_node_10_library";
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: { ...qrRow(), object_id: witnessObject },
        verification: summary(),
        childObject: childRow({
          object_id: witnessObject,
          public_label: "Library witness seal",
          child_object_document_json: childDocument({
            object_id: witnessObject,
            node_role: "witness",
            district: "downtown",
            game_meta: { scarcity_remaining: 11 },
          }),
        }),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      SEASON_OPEN_NOW,
      { env: { CITY_GAME_ENABLED: "1" } }
    );

    const wranglerRequest = new Request("https://humanity.llc/c/x?q=qr_y", {
      headers: { Host: "humanity.llc" },
    });
    const html = await renderScanPage(vm, "https://humanity.llc", undefined, wranglerRequest, {
      SCAN_PAGES_JS_ORIGIN: "http://127.0.0.1:8788",
      SCAN_RESOLVER_ORIGIN: "http://127.0.0.1:8787",
    });
    expect(html).toContain("http://127.0.0.1:8788/js/scan-game-contribute.mjs?v=4");
    expect(html).toContain('href="http://127.0.0.1:8787/');
    expect(html).not.toContain("https://humanity.llc/js/scan-game-contribute.mjs");
  });

  it("mutes game progression before and after the season window", async () => {
    const seasonWindow = {
      ...defaultSeason(),
      status: "planned",
      window: {
        starts_at: "2026-06-06T18:00:00-05:00",
        ends_at: "2026-06-08T22:00:00-05:00",
      },
    };
    const opts = {
      env: { CITY_GAME_ENABLED: "1" as const },
      season: seasonWindow,
    };

    const vmBefore = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow(),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      new Date("2026-06-06T12:00:00-05:00"),
      opts
    );
    expect(vmBefore.gameNode?.mode).toBe("dormant");
    expect(vmBefore.gameNode?.seasonWindowPhase).toBe("before");
    const htmlBefore = await renderScanPage(vmBefore, "https://humanity.llc");
    expect(htmlBefore).toContain("Season opens");
    expect(htmlBefore).toContain("Plan your route on the city board");
    expect(htmlBefore).not.toContain("Season not open yet");
    expect(htmlBefore).not.toContain("Contribute to quorum");

    const vmAfter = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow(),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      new Date("2026-06-09T08:00:00-05:00"),
      opts
    );
    expect(vmAfter.gameNode?.seasonWindowPhase).toBe("after");
    const htmlAfter = await renderScanPage(vmAfter, "https://humanity.llc");
    expect(htmlAfter).toContain("Season ended");
  });

  it("opens game scan locally before window when CITY_GAME_LOCAL_PLAY_OPEN=1", async () => {
    const seasonWindow = {
      ...defaultSeason(),
      status: "planned",
      window: {
        starts_at: "2026-06-06T18:00:00-05:00",
        ends_at: "2026-06-08T22:00:00-05:00",
      },
    };
    const vm = buildScanViewModel(
      PROFILE,
      QR,
      {
        card: cardRow(),
        qr: qrRow(),
        verification: summary(),
        childObject: childRow(),
        revocationDisplay: null,
      },
      "https://humanity.llc",
      new Date("2026-06-03T12:00:00-05:00"),
      {
        env: { CITY_GAME_ENABLED: "1", CITY_GAME_LOCAL_PLAY_OPEN: "1" },
        season: seasonWindow,
      }
    );
    expect(vm.gameNode?.mode).toBe("game");
    expect(vm.gameNode?.showsContribute).toBe(true);
    const html = await renderScanPage(vm, "https://humanity.llc");
    expect(html).not.toContain("has not opened yet");
    expect(html).toContain("scan-game-contribute");
  });
});

describe("game scan onboarding", () => {
  it("resolves board path from rules path", () => {
    expect(seasonBoardPath("/play/cedar-rapids/")).toBe("/play/cedar-rapids/map/");
    expect(seasonBoardPath("/play/example-city/")).toBe("/play/example-city/map/");
    expect(seasonBoardPath("")).toBeNull();
  });

  it("appends node deep link for scanned locations", () => {
    expect(seasonBoardPathWithNode("/play/cedar-rapids/", "node_01")).toBe(
      "/play/cedar-rapids/map/?node=node_01"
    );
    expect(seasonBoardPathWithNode("/play/cedar-rapids/", null)).toBe(
      "/play/cedar-rapids/map/"
    );
  });

  it("uses season map_copy privacy tagline when present", () => {
    expect(gameScanPrivacyTagline(defaultSeason())).toBe("No account. No GPS. No visit log.");
    expect(
      gameScanPrivacyTagline({
        ...defaultSeason(),
        map_copy: { privacy_note: "Custom privacy line." },
      } as ReturnType<typeof defaultSeason>)
    ).toBe("Custom privacy line.");
  });

  it("exposes actionable pre-season onboarding status", () => {
    const season = {
      ...defaultSeason(),
      window: {
        starts_at: "2026-06-06T18:00:00-05:00",
        ends_at: "2026-06-08T22:00:00-05:00",
      },
    };
    const status = seasonWindowOnboardingStatus("before", season);
      expect(status).toContain("Season opens");
      expect(status).toContain("Scans work now");
      expect(status).toContain("Plan your route on the city board");
    });
  });

  describe("simplified game scan presentation (three questions)", () => {
    it("renders Where am I content with location, role, and relay ownership", async () => {
      // node_05 is in relay_capture_nodes — held by red faction → reinforce mode
      const relayObject = "obj_cr_node_05_bridge";
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: cardRow(),
          qr: { ...qrRow(), object_id: relayObject },
          verification: summary(),
          childObject: childRow({
            object_id: relayObject,
            child_object_document_json: childDocument({
              object_id: relayObject,
              node_role: "relay_gate",
              district: "newbo",
              game_meta: {
                visible_until: null,
                compromised: false,
                collective_progress: null,
                collective_target: null,
                unlocked_by: [],
                vouch_requires: [],
                vouch_active_for: [],
                scarcity_remaining: null,
                held_by_faction: "red",
                held_until: "2026-12-15T20:00:00-06:00",
              },
            }),
          }),
          revocationDisplay: null,
        },
        "https://humanity.llc",
        SEASON_OPEN_NOW,
        {
          env: { CITY_GAME_ENABLED: "1", CITY_GAME_RELAY_CAPTURE_PLAYER: "1" }
        }
      );

      const html = await renderScanPage(vm, "https://humanity.llc");

      // Where am I?
      expect(html).toContain("NewBo relay arch"); // location name
      expect(html).toContain("NewBo · Relay · gate"); // role eyebrow
      expect(html).toContain("Red team"); // faction ownership

      // Primary action button shown for capture-eligible relay
      expect(html).toContain("Capture relay");

      // Return-to-city-map board link present
      expect(html).toContain('href="/play/cedar-rapids/map/?node=node_05"');
    });

    it("renders Primary action: Mark fragment when node is a fragment node", async () => {
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: cardRow(),
          qr: qrRow(),
          verification: summary(),
          childObject: childRow({
            object_id: "obj_cr_node_01_newbo",
            child_object_document_json: childDocument({
              object_id: "obj_cr_node_01_newbo",
              node_role: "relay_gate",
              district: "newbo",
              game_meta: {
                visible_until: null,
                compromised: false,
                collective_progress: null,
                collective_target: null,
                unlocked_by: [],
                vouch_requires: [],
                vouch_active_for: [],
                scarcity_remaining: null,
                held_by_faction: null,
              },
            }),
          }),
          revocationDisplay: null,
        },
        "https://humanity.llc",
        SEASON_OPEN_NOW,
        {
          env: { CITY_GAME_ENABLED: "1", CITY_GAME_RELAY_CAPTURE_PLAYER: "1" }
        }
      );

      const html = await renderScanPage(vm, "https://humanity.llc");
      expect(html).toContain("Mark fragment");
    });

    it("shows Unclaimed when relay has no faction hold", async () => {
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: cardRow(),
          qr: qrRow(),
          verification: summary(),
          childObject: childRow(),
          revocationDisplay: null,
        },
        "https://humanity.llc",
        SEASON_OPEN_NOW,
        { env: { CITY_GAME_ENABLED: "1" } }
      );

      const html = await renderScanPage(vm, "https://humanity.llc");
      expect(html).toContain("Unclaimed");
    });

    it("shows no primary action when no action is available (dormant mode)", async () => {
      // Season not open → dormant mode → no contribute → no primary action
      const seasonWindow = {
        ...defaultSeason(),
        status: "planned",
        window: {
          starts_at: "2026-06-06T18:00:00-05:00",
          ends_at: "2026-06-08T22:00:00-05:00",
        },
      };
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: cardRow(),
          qr: qrRow(),
          verification: summary(),
          childObject: childRow(),
          revocationDisplay: null,
        },
        "https://humanity.llc",
        new Date("2026-06-06T12:00:00-05:00"), // before window
        {
          env: { CITY_GAME_ENABLED: "1" },
          season: seasonWindow,
        }
      );

      expect(vm.gameNode?.mode).toBe("dormant");
      const html = await renderScanPage(vm, "https://humanity.llc");
      expect(html).not.toContain("Primary action: Capture relay");
      expect(html).not.toContain("Primary action: Reinforce hold");
      expect(html).toContain("Season opens");
    });
  });

  describe("generic Humanity scan regression protection", () => {
    it("renders normal scan page for non-game_node child object", async () => {
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: cardRow(),
          qr: qrRow(),
          verification: summary(),
          childObject: childRow({
            object_type: "lost_item_relay",
            child_object_document_json: JSON.stringify({
              object_id: "obj_lost_item_01",
              parent_profile_id: PROFILE,
              object_type: "lost_item_relay",
              public_label: "Found keys",
              public_state: "Keys found near café",
              status: "active",
              season_id: null,
              node_role: null,
              district: null,
              object_streams: [
                { id: "territory", class: "place", label: "Controller", value: "Unclaimed" },
              ],
              game_meta: {},
            }),
          }),
          revocationDisplay: null,
        },
        "https://humanity.llc",
        SEASON_OPEN_NOW,
        { env: { CITY_GAME_ENABLED: "1" } }
      );

      expect(vm.gameNode).toBeNull();
      const html = await renderScanPage(vm, "https://humanity.llc");
      // Should render generic scan content, not game-specific onboarding
      expect(html).not.toContain('<section class="scan-game-onboarding"');
      expect(html).not.toContain("Primary action:");
      expect(html).not.toContain("Wake the city · Signal War");
    });

    it("renders disabled state for revoked card", async () => {
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: { ...cardRow(), status: "revoked" },
          qr: qrRow(),
          verification: summary(),
          childObject: null,
          revocationDisplay: null,
        },
        "https://humanity.llc",
        SEASON_OPEN_NOW,
        { env: { CITY_GAME_ENABLED: "1" } }
      );

      expect(vm.kind).toBe("card_revoked");
      const html = await renderScanPage(vm, "https://humanity.llc");
      expect(html).toContain("This card has been disabled");
    });

    it("renders invalid state for revoked QR", async () => {
      const vm = buildScanViewModel(
        PROFILE,
        QR,
        {
          card: cardRow(),
          qr: { ...qrRow(), status: "revoked" },
          verification: summary(),
          childObject: null,
          revocationDisplay: null,
        },
        "https://humanity.llc",
        SEASON_OPEN_NOW,
        { env: { CITY_GAME_ENABLED: "1" } }
      );

      expect(vm.kind).toBe("qr_revoked");
      const html = await renderScanPage(vm, "https://humanity.llc");
      expect(html).toContain("This QR is no longer valid");
    });
  });
