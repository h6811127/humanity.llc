/**
 * Geographic map layer for Wake the City — Leaflet-based interactive map.
 * Separates node identity/gameplay logic from physical location data.
 *
 * Location statuses:
 *   - verified: coordinate confirmed against a real landmark; shown on map with solid marker
 *   - provisional: approximate coordinate (block-level); shown on map with outlined marker + "approx." badge
 *   - unassigned: no coordinate data; not shown on map, accessible via node list only
 *
 * Reusable across cities: all city-specific data lives in the season config `geo` field.
 * No Cedar Rapids-specific UI logic.
 */

const DEFAULT_CENTER = [41.97, -91.67];
const DEFAULT_ZOOM = 13;

/**
 * Leaflet circle-marker fill colors by node role, for visual distinction on the map.
 * Reusable across cities — roles are part of the shared gameplay schema.
 */
/**
 * Leaflet circle-marker fill colors by node role, for visual distinction on the map.
 * Reusable across cities — roles are part of the shared gameplay schema.
 */
export const ROLE_COLORS = {
  relay_gate: "#dc2626",      // red — capture point
  sanctuary: "#16a34a",       // green — regroup / faction HQ
  lore_archive: "#7c3aed",    // purple — story / fragments
  temp_drop: "#eab308",       // yellow — clue / transient
  witness: "#0891b2",         // teal — sunset / scarcity
  route_splitter: "#6b7280",  // gray — route decision
  finale: "#b45309",          // orange-dark — world event
  care_loop: "#4ade80",       // light green — care / safety
  mobile_lore: "#db2777",     // pink — mobile-only lore
};

/**
 * Faction accent colors for sanctuary markers that are faction HQs.
 */
/**
 * Faction accent colors for sanctuary markers that are faction HQs.
 */
export const FACTION_COLORS = {
  red: "#dc2626",
  blue: "#2563eb",
  green: "#16a34a",
  yellow: "#eab308",
};

/**
 * Marker CSS class for a given role + location status.
 * @param {string} role
 * @param {string} status
 * @param {string|undefined} faction
 * @returns {string}
 */
export function markerClassFor(role, status, faction) {
  const base = `city-game-map-marker city-game-map-marker--role-${role} city-game-map-marker--status-${status}`;
  if (faction) return `${base} city-game-map-marker--faction-${faction}`;
  return base;
}

/**
 * @param {Record<string, unknown>} season
 * @param {string} nodeId
 * @returns {{ status: string; latitude: number | null; longitude: number | null; precision: string | null; source: string | null } | null}
 */
export function resolveNodeGeo(season, nodeId) {
  const row =
    season.nodes && Array.isArray(season.nodes)
      ? season.nodes.find((n) => n?.node_id === nodeId)
      : null;
  if (!row) return null;
  const geo = row.geo && typeof row.geo === "object" ? row.geo : {};
  return {
    status: String(geo.location_status ?? "unassigned").trim(),
    latitude:
      typeof geo.latitude === "number" ? geo.latitude : null,
    longitude:
      typeof geo.longitude === "number" ? geo.longitude : null,
    precision:
      typeof geo.precision === "string" ? geo.precision.trim() : null,
    source:
      typeof geo.source === "string" ? geo.source.trim() : null,
  };
}

/**
 * @param {Record<string, unknown>} season
 * @returns {Array<{node_id: string; label: string; role: string; district: string; faction: string|undefined; geo: ReturnType<typeof resolveNodeGeo>}>}
 */
export function nodesWithGeo(season) {
  const rows = Array.isArray(season.nodes) ? season.nodes : [];
  return rows
    .map((row) => {
      const geo = resolveNodeGeo(season, row.node_id);
      return {
        node_id: row.node_id,
        label: row.label,
        role: row.role,
        district: row.district,
        faction: row.faction || undefined,
        geo,
      };
    })
    .filter((n) => n.geo && (n.geo.status === "verified" || n.geo.status === "provisional"));
}

/**
 * @param {Record<string, unknown>} season
 * @returns {Array<{node_id: string; label: string; role: string; district: string}>}
 */
export function nodesWithoutGeo(season) {
  const rows = Array.isArray(season.nodes) ? season.nodes : [];
  return rows
    .map((row) => {
      const geo = resolveNodeGeo(season, row.node_id);
      return {
        node_id: row.node_id,
        label: row.label,
        role: row.role,
        district: row.district,
        geo,
      };
    })
    .filter((n) => !n.geo || n.geo.status === "unassigned");
}

/**
 * Returns Leaflet marker-ready data for all mappable nodes.
 * Caller is responsible for creating Leaflet markers in its own init code.
 * @param {Record<string, unknown>} season
 * @returns {Array<{lat:number; lng:number; node_id:string; label:string; role:string; district:string; faction:string|undefined; status:string; precision:string|null; source:string|null}>}
 */
export function leafletMarkerData(season) {
  return nodesWithGeo(season).map((n) => ({
    lat: n.geo.latitude,
    lng: n.geo.longitude,
    node_id: n.node_id,
    label: n.label,
    role: n.role,
    district: n.district,
    faction: n.faction,
    status: n.geo.status,
    precision: n.geo.precision,
    source: n.geo.source,
  }));
}

/**
 * @param {Record<string, unknown>} season
 * @returns {string}
 */
export function buildLeafletMapContainerHtml() {
  return `<div class="city-game-map-leaflet" id="city-game-map-leaflet" style="height: 45vh; width: 100%; border-radius: 8px;"></div>`;
}

/**
 * @param {Record<string, unknown>} season
 * @returns {string}
 */
export function buildUnassignedNodeListHtml(season) {
  const unassigned = nodesWithoutGeo(season);
  if (!unassigned.length) return "";
  const items = unassigned
    .map((n) => {
      const label = String(n.label ?? n.node_id);
      const role = String(n.role ?? "");
      const district = String(n.district ?? "");
      return `<li class="city-game-map-node-row city-game-map-node-row--unassigned" data-node-id="${n.node_id}" data-district="${district}" data-role="${role}">
  <div class="city-game-map-node-identity">
    <span class="city-game-map-node-title">${label}</span>
    <span class="city-game-map-node-meta">${district} · ${role}</span>
  </div>
  <span class="city-game-map-node-live-hint">No map location assigned — listed by district</span>
</li>`;
    })
    .join("");
  return `<section class="city-game-map-unassigned-section" aria-labelledby="city-game-map-unassigned-title">
  <h3 class="group-label" id="city-game-map-unassigned-title">Places without map location</h3>
  <ul class="city-game-map-unassigned-list">${items}</ul>
</section>`;
}
