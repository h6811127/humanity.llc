/**
 * Wake the City — custom MapLibre vector basemap style.
 * Palette approved in the vector prototype: welcoming, colorful tactical city game.
 *
 * Land #EDF0E7 · Parks #B5D5AF · Water #72BACC · Roads #D4CFBF · Labels #314453
 *
 * Consumed by the geographic map (city-game-map-page-core.mjs) via the
 * maplibre-gl-leaflet layer. Layers are independently styled (land, parks,
 * water, buildings, roads, labels) against OpenFreeMap's OpenMapTiles schema.
 */

export const VECTOR_ATTRIBUTION = "© OpenFreeMap · © OpenStreetMap contributors";

export const VECTOR_TILE_SOURCE = "https://tiles.openfreemap.org/planet";
export const VECTOR_GLYPHS_URL =
  "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

const PALETTE = {
  land: "#EDF0E7",
  park: "#B5D5AF",
  parkDeep: "#A9CDA3",
  water: "#72BACC",
  waterLabel: "#3F7E8C",
  road: "#D4CFBF",
  roadMid: "#CBC5B1",
  roadMajor: "#C4BDA6",
  building: "#E3DFD2",
  buildingOutline: "#D9D4C4",
  label: "#314453",
};

const ROAD_WIDTH = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 16, b];

/**
 * Returns a fresh MapLibre StyleSpecification for the Wake the City basemap.
 * @returns {Record<string, unknown>}
 */
export function wakeTheCityVectorStyle() {
  return {
    version: 8,
    name: "Wake the City — tactical",
    glyphs: VECTOR_GLYPHS_URL,
    sources: {
      openmaptiles: { type: "vector", url: VECTOR_TILE_SOURCE },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": PALETTE.land } },

      // Parks & green space
      {
        id: "park",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "park",
        paint: { "fill-color": PALETTE.park, "fill-opacity": 0.9 },
      },
      {
        id: "landuse-green",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "landuse",
        filter: [
          "in",
          ["get", "class"],
          ["literal", ["park", "recreation_ground", "grass", "cemetery", "pitch", "village_green"]],
        ],
        paint: { "fill-color": PALETTE.park, "fill-opacity": 0.75 },
      },
      {
        id: "landcover-green",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood", "forest"]]],
        paint: { "fill-color": PALETTE.parkDeep, "fill-opacity": 0.6 },
      },

      // Water
      { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water",
        paint: { "fill-color": PALETTE.water } },
      { id: "waterway", type: "line", source: "openmaptiles", "source-layer": "waterway",
        paint: { "line-color": PALETTE.water, "line-width": ROAD_WIDTH(0.4, 3) } },

      // Buildings (street zoom)
      { id: "building", type: "fill", source: "openmaptiles", "source-layer": "building", minzoom: 13,
        paint: {
          "fill-color": PALETTE.building,
          "fill-outline-color": PALETTE.buildingOutline,
          "fill-opacity": 0.85,
        } },

      // Roads — subdued warm gray, understated
      {
        id: "road-minor",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["minor", "service", "track", "path"]]],
        paint: { "line-color": PALETTE.road, "line-width": ROAD_WIDTH(0.6, 3) },
      },
      {
        id: "road-mid",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["tertiary", "secondary"]]],
        paint: { "line-color": PALETTE.roadMid, "line-width": ROAD_WIDTH(1, 4.5) },
      },
      {
        id: "road-major",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["primary", "trunk", "motorway"]]],
        paint: { "line-color": PALETTE.roadMajor, "line-width": ROAD_WIDTH(1.4, 7) },
      },

      // Selective major street names (navigate Cedar Rapids, keep clutter down)
      {
        id: "street-names",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "transportation_name",
        minzoom: 12,
        filter: [
          "all",
          ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]],
          ["has", "name"],
        ],
        layout: {
          "symbol-placement": "line",
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 17, 12],
          "symbol-spacing": 320,
          "text-letter-spacing": 0.01,
          "text-rotation-alignment": "map",
          "text-pitch-alignment": "viewport",
          "text-max-angle": 40,
        },
        paint: {
          "text-color": PALETTE.label,
          "text-halo-color": PALETTE.land,
          "text-halo-width": 1.4,
          "text-opacity": 0.85,
        },
      },

      // Neighborhood / district labels (orientation)
      {
        id: "neighbourhood-labels",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["suburb", "quarter", "neighbourhood", "hamlet"]]],
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10, 15, 12],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.12,
        },
        paint: {
          "text-color": PALETTE.label,
          "text-halo-color": PALETTE.land,
          "text-halo-width": 1.2,
          "text-opacity": 0.7,
        },
      },

      // City / town names
      {
        id: "place-labels",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village"]]],
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Bold"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 10, 12, 15, 15],
          "text-letter-spacing": 0.02,
        },
        paint: {
          "text-color": PALETTE.label,
          "text-halo-color": PALETTE.land,
          "text-halo-width": 1.4,
          "text-opacity": 0.92,
        },
      },

      // Water body names
      {
        id: "water-labels",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "water_name",
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
        },
        paint: {
          "text-color": PALETTE.waterLabel,
          "text-halo-color": PALETTE.water,
          "text-halo-width": 1,
        },
      },
    ],
  };
}
