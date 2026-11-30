/**
 * Site code loader — loads contribution codes from Cloudflare secret or local file.
 * Production: expects CITY_GAME_SITE_CODES secret (JSON string) — fail closed if missing/malformed.
 * Local dev: falls back to worker/data/city-game-cr-season-01-site-codes.mjs when env is not provided.
 * Tests: inject env with secret or rely on local file when env is undefined.
 * No caching — secrets are parsed per call to ensure environment isolation.
 */

import type { SeasonContributeCode } from "./season-config";

function parseCodesJson(json: string): Record<string, SeasonContributeCode> {
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
    // fall through to empty
  }
  return {};
}

async function loadLocalSiteCodes(): Promise<Record<string, SeasonContributeCode>> {
  try {
    // @ts-expect-error - gitignored local dev file; absent on CI, fail-closed via catch
    const localModule = (await import("../../data/city-game-cr-season-01-site-codes.mjs")) as { getAllSiteCodes?: () => Record<string, SeasonContributeCode> };
    if (localModule?.getAllSiteCodes) {
      return localModule.getAllSiteCodes();
    }
  } catch {
    // File not available (CI, fresh checkout without local setup)
  }
  return {};
}

export async function loadSiteCodes(env?: { CITY_GAME_SITE_CODES?: string }): Promise<Record<string, SeasonContributeCode>> {
  // Priority 1: Cloudflare secret (production) — ONLY when env is provided
  if (env !== undefined) {
    if (!env.CITY_GAME_SITE_CODES) {
      // Env provided but secret missing — fail closed, no local fallback
      return {};
    }
    return parseCodesJson(env.CITY_GAME_SITE_CODES);
  }

  // Priority 2: Local development file (gitignored) — ONLY when env NOT provided
  return loadLocalSiteCodes();
}

export async function getContributeCode(nodeId: string, env?: { CITY_GAME_SITE_CODES?: string }): Promise<SeasonContributeCode | null> {
  const codes = await loadSiteCodes(env);
  return codes[nodeId] ?? null;
}

export async function getAllSiteCodes(env?: { CITY_GAME_SITE_CODES?: string }): Promise<Record<string, SeasonContributeCode>> {
  return loadSiteCodes(env);
}

export function clearSiteCodesCache(): void {
  // No-op: no cache to clear
}