import type { CrSeasonConfig, SeasonContributeCode } from "./season-config";
import { getAllSiteCodes, getContributeCode as getCode } from "./site-codes";

export async function getPrivateSeasonConfig(
  base: CrSeasonConfig,
  env?: { CITY_GAME_SITE_CODES?: string }
): Promise<CrSeasonConfig> {
  const codes = await getAllSiteCodes(env);
  return {
    ...base,
    contribute_codes: codes,
  };
}

export async function getContributeCode(
  nodeId: string,
  env?: { CITY_GAME_SITE_CODES?: string }
): Promise<SeasonContributeCode | null> {
  return getCode(nodeId, env);
}