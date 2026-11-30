import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  buildFactionPledgeRecord,
  parseFactionPledgeRecord,
  readFactionPledgeForSeason,
  resolveRelayPreselectedFaction,
  resolveSignalWarGuideSteps,
} from "../../site/js/city-game-signal-war-core.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const crSeason = JSON.parse(
  readFileSync(join(root, "site/data/city-game-cr-season-01.json"), "utf8")
);

describe("city-game-signal-war-core", () => {
  it("round-trips device-local pledge records", () => {
    const record = buildFactionPledgeRecord("cr_season_01_wake", "blue");
    const parsed = parseFactionPledgeRecord(record);
    expect(parsed?.faction).toBe("blue");
    expect(
      readFactionPledgeForSeason(JSON.stringify(record), "cr_season_01_wake")?.faction
    ).toBe("blue");
    expect(readFactionPledgeForSeason(JSON.stringify(record), "other")).toBeNull();
  });

  it("resolves Signal War guide steps from season JSON", () => {
    const steps = resolveSignalWarGuideSteps(crSeason);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps[0]?.title).toMatch(/Signal War/i);
  });

  describe("resolveRelayPreselectedFaction", () => {
    it("returns pledged faction when season matches", () => {
      const record = buildFactionPledgeRecord("cr_season_01_wake", "green");
      const raw = JSON.stringify(record);
      expect(resolveRelayPreselectedFaction(raw, "cr_season_01_wake")).toBe("green");
    });

    it("returns null when season mismatches", () => {
      const record = buildFactionPledgeRecord("cr_season_01_wake", "red");
      const raw = JSON.stringify(record);
      expect(resolveRelayPreselectedFaction(raw, "example_city_season_01")).toBeNull();
    });

    it("returns null on null, empty, or whitespace storage", () => {
      expect(resolveRelayPreselectedFaction(null, "cr_season_01_wake")).toBeNull();
      expect(resolveRelayPreselectedFaction("", "cr_season_01_wake")).toBeNull();
      expect(resolveRelayPreselectedFaction("   ", "cr_season_01_wake")).toBeNull();
    });

    it("returns null on malformed JSON or corrupted storage", () => {
      expect(resolveRelayPreselectedFaction("{bad json", "cr_season_01_wake")).toBeNull();
      expect(resolveRelayPreselectedFaction("42", "cr_season_01_wake")).toBeNull();
      expect(resolveRelayPreselectedFaction("null", "cr_season_01_wake")).toBeNull();
      expect(resolveRelayPreselectedFaction('{"season_id":"cr_season_01_wake"}', "cr_season_01_wake")).toBeNull();
    });

    it("returns null on unknown or invalid faction string", () => {
      const raw = JSON.stringify({ season_id: "cr_season_01_wake", faction: "purple" });
      expect(resolveRelayPreselectedFaction(raw, "cr_season_01_wake")).toBeNull();
    });

    it("normalizes case and whitespace for valid factions", () => {
      const raw = JSON.stringify({ season_id: "cr_season_01_wake", faction: "  YELLOW  " });
      expect(resolveRelayPreselectedFaction(raw, "cr_season_01_wake")).toBe("yellow");
    });
  });

  describe("relay contribution preselect DOM wiring", () => {
    it("imports and connects resolveRelayPreselectedFaction in scan-game-contribute", () => {
      const src = readFileSync(join(root, "site/js/scan-game-contribute.mjs"), "utf8");
      expect(src).toContain("resolveRelayPreselectedFaction");
      expect(src).toContain("SIGNAL_WAR_PLEDGE_STORAGE_KEY");
      expect(src).toContain("readFactionPledgeForSeason");
      expect(src).toContain("scan-game-faction-card");
      expect(src).toContain("dataset.faction");
    });
  });
});
