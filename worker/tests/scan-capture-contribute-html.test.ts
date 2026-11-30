import { describe, expect, it } from "vitest";

import { renderScanPage } from "../src/resolver/scan-html";
import { buildScanCapabilities } from "../src/live-object/scan-capabilities";
import type { ScanViewModel } from "../src/resolver/scan-state";

/**
 * Verifies the Worker-rendered capture/reinforce contribute DOM contract matches
 * what site/js/scan-game-contribute.mjs (init / submitContribute) expects.
 * Uses the same renderer path as production scan pages (renderScanPage).
 */
function relayVm(mode: "capture" | "reinforce"): ScanViewModel {
  const vm = {
    kind: "active",
    profileId: "7Xk9mP2nQ4rT6vW8yZ1aB3cD5",
    qrId: "qr_7Xk9mP2nQ4rT6vW8",
    handle: "season_root",
    manifestoLine: null,
    objectStreams: [
      { id: "territory", class: "place", label: "Controller", value: "Unclaimed" },
      { id: "care", class: "care", label: "Site", value: "Clear" },
    ],
    cardStatus: "active",
    qrStatus: "active",
    qrScope: "child_object",
    qrEpoch: 1,
    verificationLabel: "Registered",
    verificationState: "registered",
    verificationMethod: "registered",
    vouchCount: 0,
    latestVouchAt: null,
    showCardBlock: true,
    showHumanTrustBlock: true,
    showArtifactBlock: true,
    showLiveControlBlock: false,
    liveControlAvailable: false,
    liveControlProvenAt: null,
    qrExpiresAt: null,
    qrIssuedAt: null,
    qrPayload: null,
    minimalScan: false,
    revocationDisplayMode: null,
    publicReason: null,
    primaryBadge: { label: "Active", tone: "live" },
    scanUrl: null,
    credentialCode: null,
    cacheControl: "public, max-age=60",
    malformedReason: null,
    childObjectType: "game_node",
    childObjectId: "obj_cr_node_01_newbo",
    childPublicLabel: "NewBo relay arch",
    childPublicState: "Open relay",
    childTimePolicy: null,
    childCustody: null,
    gameNode: {
      enabled: true,
      mode: "game",
      seasonId: "cr_season_01_wake",
      nodeId: "node_01",
      nodeRole: "relay_gate",
      district: "newbo",
      gameMeta: {
        held_by_faction: null,
        held_until: null,
        collective_progress: null,
        collective_target: null,
        compromised: false,
        unlocked_by: [],
        vouch_requires: [],
        vouch_active_for: [],
        scarcity_remaining: null,
        visible_until: null,
        fragment_id: null,
      },
      coopHint: null,
      showsPledge: false,
      pledgeFaction: null,
      roleEyebrow: "NewBo · Relay",
      showsContribute: true,
      contributeMode: mode,
      contributeSiteCodePlaceholder: "CR-RELAY-1N",
      vouchGate: null,
      seasonWindowPhase: "open",
    },
    scanTrust: null,
    relationships: [],
    relationshipRules: null,
    capabilities: [],
  } as unknown as ScanViewModel;
  vm.capabilities = buildScanCapabilities(vm);
  return vm;
}

describe("capture/reinforce contribute HTML ↔ client contract", () => {
  it.each(["capture", "reinforce"] as const)(
    "renders %s hero data attrs and faction buttons the client module expects",
    async (mode) => {
      const html = await renderScanPage(relayVm(mode), "https://humanity.llc");

      // Client: isContributePage / isCaptureMode / season
      expect(html).toContain('id="scan-safety-header"');
      expect(html).toContain('data-game-contribute="1"');
      expect(html).toContain(`data-game-contribute-mode="${mode}"`);
      expect(html).toContain('data-season-id="cr_season_01_wake"');

      // Client: faction buttons (visual, not dropdown)
      expect(html).toContain('.scan-game-faction-btn[data-faction="red"]');
      expect(html).toContain('.scan-game-faction-btn[data-faction="blue"]');
      expect(html).toContain('.scan-game-faction-btn[data-faction="green"]');
      expect(html).toContain('.scan-game-faction-btn[data-faction="yellow"]');

      // No manual site-code input
      expect(html).not.toContain('name="site_code"');

      // Relay actions (server renders data-relay-action matching contribute mode;
      // client-side JS switches to reinforce when player faction matches relay hold)
      expect(html).toContain('id="scan-game-capture-submit"');
      expect(html).toContain(`data-relay-action="${mode}"`);

      // Success + unavailable screens present in SSR
      expect(html).toContain('id="scan-game-success-screen"');
      expect(html).toContain('id="scan-game-unavailable-screen"');
      expect(html).toContain('id="scan-game-faction-picker"');

      // Relay hold display
      expect(html).toContain('id="scan-game-relay-hold-value"');

      // Capture/reinforce share the relay capture block class (SSR contract)
      expect(html).toContain("scan-game-screen--capture");
    }
  );
});
