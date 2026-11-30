/**
 * Canonical landing copy contract — single source of truth for Vitest + post-deploy verify.
 * Do not change without updating worker/tests/landing-copy-contract.test.ts and running
 * `npm run verify:landing`.
 *
 * @see docs/PRODUCT_POSITIONING_AND_LOOP_STRATEGY.md § Front door strategy
 * @see docs/SYSTEM_INVARIANTS.md § Landing homepage
 */

/** Bump when hero framing or structure changes intentionally. */
export const LANDING_COPY_CONTRACT_VERSION = 18;

export const LANDING_STYLES_CACHE_BUST = "164";

export const LANDING_REQUIRED_SNIPPETS = [
  "Make the physical world interactive.",
  "general-purpose creator platform to create, publish and discover interactive physical-world experiences.",
  "Explore experiences",
  "Build with Humanity",
  'href="/discover/"',
  'href="/build/"',
  "Flagship demonstration",
  "Limited beta: Wake the City",
  "A world of possibilities",
  "Technology that respects people",
  "Bring your next experience to life with Humanity",
  "Opening a place is not logged by default",
  "Season availability: check the board",
  "Configured game node names and coordinates are not verified physical locations.",
  "Explore pilot deployments",
  'href="/data-policy.html"',
  'href="/shop/"',
  'href="/create/"',
  'href="/play/cedar-rapids/"',
  "Built for participation, not surveillance",
  'id="hp-content"',
  `styles.css?v=${LANDING_STYLES_CACHE_BUST}`,
];

/** Reverted matrix copy — must never return on `/`. */
export const LANDING_FORBIDDEN_SNIPPETS = [
  "Public programmable objects",
  "Check what's true right now before you knock, pick up, or show up.",
  "Browse the live public layer",
  "Places near me",
  'id="landing-entry-shelves"',
  'id="landing-places"',
  'id="public-networks-search"',
  'id="public-networks-results"',
  'id="landing-live-object-carriers"',
  'id="landing-try-live-object"',
  'id="landing-start-object-cta"',
  "public-networks-portal.mjs",
  'src="/dev/',
  "Live state<br />on real objects.",
  'class="hc-emphasis-card__cta landing-hero-btn-primary"',
  "One use · status plate",
  "Three ways in",
  "Live status on something",
  "Live status on you",
  "Play the city game",
  "Wear live status",
  "Create public networks in the physical world",
  "today\u2019s signed state",
  "An internet for physical places and objects.",
  'id="launch-doors"',
  "landing-launch-doors-list",
  "Start here",
  "Explore a live place",
  "Wear a live object",
  'id="founder-note-title"',
  "Why humanity.llc?",
  'id="landing-merch-preview-title"',
  "landing-final-cta",
  "<h1>Find public networks</h1>",
  "Listed networks",
  "Search public networks",
  "Search live places and boards",
  "Community-run networks",
  "Open public networks that expose live places",
  "Public live boards",
  "Current public truth on real doors, tags, and places",
  "what's happening around town this season",
  "custom products",
  'class="landing-carriers-carousel"',
  "swiper",
  "carousel",
  "Humanity\u2019s Most Wanted",
  "Most Wanted",
  "landing-showcase.mjs",
];

/** Narrative sections must appear in document order. */
export const LANDING_SECTION_ORDER_MARKERS = [
  "<h1>Make the physical world interactive.</h1>",
  'id="hp-world"',
  'id="hp-action"',
  'id="hp-applications"',
  'id="hp-build"',
  'id="hp-trust"',
];
