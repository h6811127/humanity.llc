// Local E2E dummy fixture — no production codes or secrets.
// Values come from the local seed (worker/.local/city-game-seed.json).
// Targets a real relay-capture node (season automation.relay_capture_nodes).
export const WORKER_ORIGIN =
  process.env.CITY_GAME_WORKER_ORIGIN || "http://127.0.0.1:8791";
export const PAGES_ORIGIN =
  process.env.CITY_GAME_PAGES_ORIGIN || "http://127.0.0.1:8788";
export const SEASON_ROOT_PROFILE =
  process.env.CITY_GAME_TEST_PROFILE || "2Tjj5DwnADgmSjHkfFZQPtJi";
export const TEST_NODE_ID = "node_05";
export const TEST_OBJECT_ID = "obj_cr_node_05_bridge";
export const TEST_QR_ID = process.env.CITY_GAME_TEST_QR || "qr_A4UUHMk1iJhQDkKJ";
