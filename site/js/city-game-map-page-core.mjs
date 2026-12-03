/**
 * Boot city board pages — snapshot board, M4 list↔pin interaction, season banner.
 * @see docs/CITY_GAME_MAP_DASHBOARD.md
 */
import { applyDebriefBoardCta } from "./city-game-debrief-board-core.mjs";
import { resolveBoardContextView } from "./city-game-board-context-core.mjs";
import { discoveryPinIndexRelForSeason } from "./discovery-pin-projection-core.mjs";
import { renderMapBoard, showMapBoardError } from "./city-game-map-board-core.mjs";
import { bootCityGameMapInteraction, setHighlightNode } from "./city-game-map-interaction.mjs";
import { bootCityGameMapSnapshot } from "./city-game-map-snapshot.mjs?v=3";
import { resolvePlayPageSeason } from "./city-game-season-resolve.mjs";
import { bootCityGameSeasonBanners } from "./city-game-season-banner-core.mjs";
import { bootMapFirstVisitBanner } from "./city-game-map-first-visit-banner-core.mjs";
import {
  leafletMarkerData,
  ROLE_COLORS,
  FACTION_COLORS,
  markerClassFor,
} from "./city-game-geo-map-core.mjs";
import {
  seasonMapVisibility,
  nodeRowStaticVisibility,
  seasonRumoredNodeIds,
  COOPERATIVE_BOARD_ROLES,
} from "./city-game-map-board-core.mjs";
import { wakeTheCityVectorStyle, VECTOR_ATTRIBUTION } from "./city-game-map-vector-style.mjs";

/**
 * @param {Document | HTMLElement} [root]
 */
export async function bootCityGameMapPage(root = document) {
  const mount = root.getElementById("city-game-map-root");

  /** @type {Record<string, unknown> | null} */
  let season = null;
  /** @type {{ seasonId: string; jsonUrl: string } | null} */
  let resolved = null;

  try {
    resolved = await resolvePlayPageSeason(mount ?? undefined);
    const res = await fetch(resolved.jsonUrl, { cache: "no-store" });
    if (!res.ok) throw new Error(`season fetch ${res.status}`);
    season = await res.json();

    bootMapFirstVisitBanner(root, season);

    /** @type {import("./discovery-pin-projection-core.mjs").DiscoveryPinIndex | null} */
    let pinIndex = null;
    const pinIndexUrl = discoveryPinIndexRelForSeason(season);
    try {
      const pinRes = await fetch(pinIndexUrl, { cache: "no-store" });
      if (pinRes.ok) pinIndex = await pinRes.json();
    } catch {
      pinIndex = null;
    }

    const contextView = resolveBoardContextView(season, { pinIndex });

    if (mount instanceof HTMLElement) {
      const result = renderMapBoard(mount, season, contextView);
      if (!result.ok) {
        console.warn("[city-game-map-page] map layout", result.issues);
        await bootCityGameSeasonBanners(root);
        return { ok: false, season, contextView: null };
      }

      const boardRoot = mount.querySelector(".city-game-map-board");
      if (boardRoot instanceof HTMLElement) {
        bootCityGameMapInteraction(boardRoot, season);
        bootLeafletMap(boardRoot, season);
        bootCityGameMapSnapshot(
          boardRoot,
          contextView.snapshot.season_id || String(resolved?.seasonId ?? "")
        );
        applyDebriefBoardCta(boardRoot, season);
      }
    }

    await bootCityGameSeasonBanners(root);
    return { ok: true, season, contextView };
  } catch (err) {
    console.warn("[city-game-map-page]", err);
    if (mount) showMapBoardError(mount, "City board could not load.");
    await bootCityGameSeasonBanners(root);
    return { ok: false, season: null };
  }
}

/**
 * Initialize the Leaflet geographic map inside the rendered board.
 * Marker taps delegate to setHighlightNode so the selection panel shows
 * the node's live state, actions, and progression — the same flow as
 * tapping a node row in the list.
 * Visibility follows seasonMapVisibility / nodeRowStaticVisibility:
 *   - "public": marker shown normally
 *   - "clue": marker shown as rumored/mystery (dashed outline)
 *   - "omitted": marker not rendered
 * Faction ownership from the live snapshot recolors relay-gate markers.
 * @param {HTMLElement} boardRoot
 * @param {Record<string, unknown>} season
 */
function bootLeafletMap(boardRoot, season) {
  const container = boardRoot.querySelector("#city-game-map-leaflet");
  if (!(container instanceof HTMLElement)) return;
  if (typeof window === "undefined" || typeof window.L === "undefined") return;

  const mapVisibility = seasonMapVisibility(season);
  const rumored = seasonRumoredNodeIds(season);

  const allMarkerData = leafletMarkerData(season);
  const markerData = allMarkerData.filter((m) => {
    const row = season.nodes && Array.isArray(season.nodes)
      ? season.nodes.find((n) => n?.node_id === m.node_id)
      : null;
    const vis = row ? nodeRowStaticVisibility(season, row) : "public";
    if (vis === "omitted") return false;
    return true;
  });
  if (!markerData.length) return;

  const centerLat =
    markerData.reduce((sum, m) => sum + m.lat, 0) / markerData.length;
  const centerLng =
    markerData.reduce((sum, m) => sum + m.lng, 0) / markerData.length;

  const map = L.map(container, { zoomControl: true, touchZoom: true }).setView(
    [centerLat, centerLng],
    12.8
  );

  // Expose map instance for test measurement (center/zoom assertions).
  window._leafletMapInstance = map;

  addBasemapLayer(map, container);

  /** @type {Map<string, L.Marker>} */
  const markers = new Map();

  function addMarker(m) {
    const row = season.nodes && Array.isArray(season.nodes)
      ? season.nodes.find((n) => n?.node_id === m.node_id)
      : null;
    const vis = row ? nodeRowStaticVisibility(season, row) : "public";
    const isClue = vis === "clue";

    // Faction HQ sanctuaries use faction color; other roles use role color.
    let fillColor = ROLE_COLORS[m.role] || "#6b7280";
    if (m.role === "sanctuary" && m.faction && FACTION_COLORS[m.faction]) {
      fillColor = FACTION_COLORS[m.faction];
    }
    const isProvisional = m.status === "provisional";
    const badge = String(m.role ?? "").charAt(0).toUpperCase();
    const markerClasses = [
      "city-game-map-marker",
      `city-game-map-marker--role-${m.role}`,
      `city-game-map-marker--status-${m.status}`,
    ];
    if (isClue) markerClasses.push("city-game-map-marker--rumored");
    if (isProvisional) markerClasses.push("city-game-map-marker--provisional");
    const iconHtml = `
      <div class="${markerClasses.join(" ")}" data-badge="${escapeHtml(badge)}" style="box-sizing:border-box;">
        <div class="city-game-map-marker-dot" style="background:${fillColor};"></div>
        <span class="city-game-map-marker-node-id" style="display:none">${m.node_id}</span>
      </div>`;
    const icon = L.divIcon({
      className: "",
      html: iconHtml,
      iconSize: [44, 44],
      iconAnchor: [22, 44],
      popupAnchor: [0, -44],
    });
    const marker = L.marker([m.lat, m.lng], { icon }).addTo(map);
    marker._leaflet_node_id = m.node_id;
    marker.on("click", () => {
      setHighlightNode(boardRoot, m.node_id);
    });
    markers.set(m.node_id, marker);
  }
  for (const m of markerData) addMarker(m);

  // Store markers on boardRoot for snapshot-driven updates
  boardRoot._leafletMarkers = markers;

  // React to live snapshot updates: recolor relay markers by faction hold
  boardRoot.addEventListener("city-game-map-leaflet-update", (event) => {
    const snap = event.detail;
    if (snap && typeof snap === "object") {
      if (Array.isArray(snap.nodes)) {
        // Use the server's fog-filtered inventory, not the public config's coordinates alone.
        const visible = new Set(snap.nodes.map(node => node.node_id));
        for (const candidate of allMarkerData) {
          if (candidate.role !== "relay_gate") continue;
          const marker = markers.get(candidate.node_id);
          if (visible.has(candidate.node_id)) {
            if (!marker) addMarker(candidate);
          } else if (marker) {
            marker.remove();
            markers.delete(candidate.node_id);
          }
        }
      }
      updateLeafletMarkersFromSnapshot(boardRoot, snap);
    }
  });

  // Expose map instance for programmatic access
  boardRoot.dataset.leafletMap = "ready";
}

/**
 * Add the geographic basemap. Prefer the custom MapLibre vector style when
 * WebGL2 and the maplibre-gl-leaflet plugin are both available; otherwise fall
 * back to OSM raster tiles. Only the base layer differs — Leaflet markers,
 * popups, selection, and snapshot recoloring are untouched.
 * @param {import("leaflet").Map} map
 * @param {HTMLElement} container
 * @returns {"vector" | "raster"}
 */
const OSM_RASTER_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_RASTER_ATTRIBUTION = "© OpenStreetMap contributors";
const VECTOR_LOAD_TIMEOUT_MS = 8000;
const VECTOR_MAX_EARLY_ERRORS = 2;

/**
 * Read the ?basemap= query parameter for forced basemap selection.
 * Values: "raster" (Leaflet-only, no MapLibre), "vector" (force vector), or null (auto-detect).
 * Used for local diagnostic comparison — no UA detection, no browser-specific hacks.
 * @returns {"raster" | "vector" | null}
 */
export function forcedBasemap() {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("basemap");
  if (value === "raster" || value === "vector") return value;
  return null;
}

/**
 * Add the geographic basemap. When ?basemap=raster is set, use Leaflet's
 * standard raster TileLayer only — completely bypass MapLibre initialization
 * and the maplibre-gl-leaflet adapter. When ?basemap=vector is set, force
 * the vector path even if auto-detection would skip it. Otherwise auto-detect.
 * Only the base layer differs — Leaflet markers, popups, selection, and
 * snapshot recoloring are untouched in either mode.
 * @param {import("leaflet").Map} map
 * @param {HTMLElement} container
 * @returns {"vector" | "raster"}
 */
export function addBasemapLayer(map, container) {
  const forced = forcedBasemap();

  // Forced raster diagnostic mode: Leaflet only, no MapLibre at all.
  if (forced === "raster") {
    return addRasterBasemap(map, container);
  }

  // Forced vector mode: attempt vector even if auto-detect would decline.
  if (forced === "vector") {
    try {
      const layer = L.maplibreGL({
        style: wakeTheCityVectorStyle(),
        attribution: VECTOR_ATTRIBUTION,
      }).addTo(map);
      if (container instanceof HTMLElement) {
        container.dataset.basemap = "vector";
        container._basemapLayer = layer;
      }
      watchVectorBasemap(map, container, layer);
      return "vector";
    } catch (err) {
      console.warn("[city-game-map-page] forced vector basemap failed; using raster fallback", err);
    }
    return addRasterBasemap(map, container);
  }

  // Auto-detect (default): prefer vector when WebGL2 + plugin are available.
  if (supportsVectorBasemap()) {
    try {
      const layer = L.maplibreGL({
        style: wakeTheCityVectorStyle(),
        attribution: VECTOR_ATTRIBUTION,
      }).addTo(map);
      if (container instanceof HTMLElement) {
        container.dataset.basemap = "vector";
        container._basemapLayer = layer;
      }
      watchVectorBasemap(map, container, layer);
      return "vector";
    } catch (err) {
      console.warn("[city-game-map-page] vector basemap failed; using raster fallback", err);
    }
  }
  return addRasterBasemap(map, container);
}

/**
 * Add the OSM raster basemap and mark the container as raster.
 * @param {import("leaflet").Map} map
 * @param {HTMLElement} container
 * @returns {"raster"}
 */
function addRasterBasemap(map, container) {
  L.tileLayer(OSM_RASTER_URL, {
    maxZoom: 19,
    attribution: OSM_RASTER_ATTRIBUTION,
  }).addTo(map);
  if (container instanceof HTMLElement) {
    container.dataset.basemap = "raster";
    container._basemapLayer = null;
  }
  return "raster";
}

/**
 * Watch a freshly added vector basemap. If MapLibre emits repeated tile/style
 * errors before any source content loads, or no vector tile content arrives
 * within the timeout, swap the layer for the OSM raster basemap so the map is
 * never left blank. Markers and controls are untouched.
 * @param {import("leaflet").Map} map
 * @param {HTMLElement} container
 * @param {any} layer
 */
function watchVectorBasemap(map, container, layer) {
  const glMap =
    layer && typeof layer.getMaplibreMap === "function" ? layer.getMaplibreMap() : null;
  if (!glMap) return;

  let gotTiles = false;
  let earlyErrors = 0;

  const fallback = (reason) => {
    if (!(container instanceof HTMLElement) || container.dataset.basemap !== "vector") return;
    console.warn(`[city-game-map-page] vector basemap degraded (${reason}); using raster fallback`);
    try {
      map.removeLayer(layer);
    } catch {
      /* layer already detached */
    }
    addRasterBasemap(map, container);
  };

  // The maplibre-gl-leaflet adapter already synchronizes Leaflet -> MapLibre
  // cameras via its own _update handler on Leaflet move events (see
  // site/vendor/maplibre-gl-leaflet-0.1.4.js:_transformGL). Do not layer a
  // second camera controller on top — it conflicts with the adapter and the
  // coordinate order differs (Leaflet [lat,lng] vs MapLibre [lng,lat]).

  glMap.on("data", (event) => {
    if (event && event.dataType === "source" && event.sourceDataType === "content") {
      gotTiles = true;
    }
  });
  glMap.on("error", () => {
    earlyErrors += 1;
    if (!gotTiles && earlyErrors >= VECTOR_MAX_EARLY_ERRORS) fallback("tile/style load errors");
  });
  setTimeout(() => {
    if (!gotTiles) fallback("vector tiles did not load");
  }, VECTOR_LOAD_TIMEOUT_MS);
}

/**
 * Vector basemap requires WebGL2 (MapLibre GL v4) and the Leaflet GL plugin.
 * @returns {boolean}
 */
export function supportsVectorBasemap() {
  if (typeof window === "undefined") return false;
  if (typeof window.L === "undefined" || typeof window.L.maplibreGL !== "function") return false;
  if (typeof window.maplibregl === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!canvas.getContext("webgl2");
  } catch {
    return false;
  }
}

/**
 * Apply live snapshot data to Leaflet markers: recolor relay gates by faction
 * hold, update popup hints for held/compromised relays.
 * @param {HTMLElement} boardRoot
 * @param {Record<string, unknown>} snapshot
 */
export function updateLeafletMarkersFromSnapshot(boardRoot, snapshot) {
  const markers = boardRoot._leafletMarkers;
  if (!markers || !(markers instanceof Map)) return;
  const nodes = Array.isArray(snapshot.nodes) ? snapshot.nodes : [];
  const nodeById = Object.fromEntries(
    nodes.filter((row) => row?.node_id).map((row) => [row.node_id, row])
  );

  for (const [nodeId, marker] of markers) {
    const snap = nodeById[nodeId];
    if (!snap) continue;
    const role = snap.role ?? "";
    if (role !== "relay_gate") continue;

    const holdChip = Array.isArray(snap.chips)
      ? snap.chips.find((chip) => chip?.kind === "faction" && chip?.label === "Hold")
      : null;
    const heldByFaction = holdChip && typeof holdChip.value === "string"
      ? holdChip.value.toLowerCase().replace(" team", "").trim()
      : null;

    let fillColor = ROLE_COLORS.relay_gate;
    let extraClasses = [];
    if (heldByFaction && FACTION_COLORS[heldByFaction]) {
      fillColor = FACTION_COLORS[heldByFaction];
      extraClasses.push(`city-game-map-marker--faction-${heldByFaction}`);
      if (snap.map_mode === "care_pause" || snap.lifecycle === "paused") {
        extraClasses.push("city-game-map-marker--maintenance");
      }
      if (snap.lifecycle === "revoked") {
        extraClasses.push("city-game-map-marker--revoked");
      }
    } else {
      extraClasses.push("city-game-map-marker--unheld");
    }

    const iconEl = marker._icon;
    if (!(iconEl instanceof HTMLElement)) continue;
    const inner = iconEl.querySelector("div");
    const dot = iconEl.querySelector(".city-game-map-marker-dot");
    if (!(inner instanceof HTMLElement) || !(dot instanceof HTMLElement)) continue;

    // Rebuild class list with role/status/faction
    const classes = [
      "city-game-map-marker",
      `city-game-map-marker--role-${role}`,
      `city-game-map-marker--status-provisional`,
      ...extraClasses,
    ];
    inner.className = classes.join(" ");
    inner.setAttribute("data-badge", String(role ?? "").charAt(0).toUpperCase());
    dot.style.background = fillColor;
  }
}

/**
 * Minimal HTML escaper for popup text.
 * @param {string} s
 * @returns {string}
 */
function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
