import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  formatSeasonWindowInstant,
  formatSeasonWindowLabel,
  resolveSeasonWindowPhase,
  seasonBannerBodyHtml,
  seasonBannerHeadline,
  seasonBannerNoticeClass,
  seasonListSubtitle,
} from "../../site/js/city-game-season-banner-core.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const season = JSON.parse(
  readFileSync(join(root, "site/data/city-game-cr-season-01.json"), "utf8")
);

describe("city-game-season-banner-core", () => {
  it("formats season window label", () => {
    expect(formatSeasonWindowLabel(season)).toBe(
      "Opens Dec 1 at 6 PM · Ends Dec 31 at 11:59 PM"
    );
  });

  it("formats single instants for banner lines", () => {
    expect(formatSeasonWindowInstant("2026-12-01T18:00:00-06:00")).toBe("Dec 1 at 6 PM");
    expect(formatSeasonWindowInstant("2026-12-31T23:59:59-06:00")).toBe("Dec 31 at 11:59 PM");
  });

  it("resolves before, open, and after phases", () => {
    expect(resolveSeasonWindowPhase(new Date("2026-11-30T12:00:00-06:00"), season)).toBe(
      "before"
    );
    expect(resolveSeasonWindowPhase(new Date("2026-12-15T12:00:00-06:00"), season)).toBe("open");
    expect(resolveSeasonWindowPhase(new Date("2027-01-02T08:00:00-06:00"), season)).toBe("after");
  });

  it("uses phase-aware headlines and body copy", () => {
    expect(seasonBannerHeadline("before")).toBe("Season opens soon.");
    expect(seasonBannerHeadline("open")).toBe("Season live.");
    expect(seasonBannerHeadline("after")).toBe("Season ended.");
    expect(seasonListSubtitle("before", season)).toContain("Season opens soon");
    expect(seasonListSubtitle("before", season)).toContain("Cedar Rapids");
    expect(seasonBannerBodyHtml("before", "rules", season)).toContain("plan your weekend");
    expect(seasonBannerBodyHtml("open", "rules", season)).toContain("/play/cedar-rapids/map/");
    expect(seasonBannerBodyHtml("open", "rules", season)).toContain("Cedar Rapids");
    expect(seasonBannerBodyHtml("open", "rules", season)).toContain("public state board");
    expect(seasonBannerBodyHtml("open", "rules", season)).not.toContain("weekend city board");
    expect(seasonBannerBodyHtml("open", "research", season)).toContain("/play/cedar-rapids/");
    expect(seasonBannerBodyHtml("open", "map", season)).toBe("");
    expect(seasonBannerBodyHtml("before", "map", season)).toContain("express line");
    expect(seasonBannerBodyHtml("after", "map", season)).toContain("reference only");
    expect(seasonBannerNoticeClass("after")).toBe("hc-notice--warning");
  });
});
