import { describe, expect, test } from "vitest";
import {
  resolveSeasonByRootProfile,
  setSeasonRootOverride,
} from "../src/city-game/season-loader";

const CANON_ROOT = "GcP3Ee17yGqMHdidhEVMYBzq";

describe("season root override (local-only)", () => {
  test("bundled canon root resolves with no override", () => {
    expect(resolveSeasonByRootProfile(CANON_ROOT)?.season_id).toBe(
      "cr_season_01_wake"
    );
  });

  test("null override is a no-op (production default)", () => {
    setSeasonRootOverride(null);
    expect(resolveSeasonByRootProfile(CANON_ROOT)?.season_id).toBe(
      "cr_season_01_wake"
    );
  });

  test("override only affects the in-memory registry, never the bundled JSON", () => {
    setSeasonRootOverride("local_test_root_profile");
    expect(resolveSeasonByRootProfile("local_test_root_profile")?.season_id).toBe(
      "cr_season_01_wake"
    );
    /* The bundled season object is not mutated to point at production. */
    expect(resolveSeasonByRootProfile(CANON_ROOT)).toBeNull();
  });
});