import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  CREATE_TEMPLATE_HERO,
  createHeroCopyForTemplate,
} from "../../site/js/create-template-copy.mjs";
import {
  OBJECT_PUBLIC_SNAPSHOT_LIMIT,
  OBJECT_STREAMS_LIMIT,
} from "../src/resolver/trust-copy";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("landing messaging (Step 3)", () => {
  it("landing meta and OG frame the mission and platform vision", () => {
    const html = readFileSync(join(root, "site/index.html"), "utf8");
    expect(html).toContain("Make the physical world interactive · Humanity");
    expect(html).toContain("Humanity is building a general-purpose creator platform");
    expect(html).not.toContain("Physical objects with programmable social state");
    expect(html).not.toContain("Live public objects. Not identity, not social media");
  });

  it("landing leads with the mission and keeps privacy copy qualified", () => {
    const html = readFileSync(join(root, "site/index.html"), "utf8");
    expect(html).toContain("<h1>Make the physical world interactive.</h1>");
    expect(html).toContain("Explore experiences");
    expect(html).toContain('href="/discover/"');
    expect(html).toContain("Build with Humanity");
    expect(html).toContain('href="/build/"');
    expect(html).not.toContain("Current public truth on real doors, tags, and places");
    expect(html).not.toContain("what's happening around town this season");
    expect(html).not.toContain('id="landing-entry-shelves"');
    expect(html).not.toContain('id="landing-places"');
    expect(html).not.toContain("Public live boards");
    expect(html).not.toContain("Search live places and boards");
    expect(html).not.toContain('id="landing-live-object-carriers"');
    expect(html).toContain('href="/shop/"');
    expect(html).not.toContain('id="landing-try-live-object"');
    expect(html).not.toContain('id="landing-start-object-cta"');
    expect(html).toContain('href="/create/"');
    expect(html).toContain("Opening a place is not logged by default");
    expect(html).toContain("We do not build scan trails or dossiers");
    expect(html).not.toContain("Nothing is tracked by default");
    expect(html).not.toContain("<h1>Find public networks</h1>");
    expect(html).not.toContain("Listed networks");
    expect(html).not.toContain("An internet for physical places and objects.");
    expect(html).not.toContain('id="launch-doors"');
    expect(html).not.toContain("Live state<br />on real objects.");
    expect(html).not.toContain("One use · status plate");
  });

  it("landing leaves the discovery portal on its own route", () => {
    const html = readFileSync(join(root, "site/index.html"), "utf8");
    expect(html).not.toContain("public-networks-portal.css");
    expect(html).not.toContain("public-networks-portal.mjs");
    expect(html).not.toContain("landing-try-live-object.mjs");
    expect(html).not.toContain("landing-showcase.mjs");
  });

  it("landing title reflects the mission, not the discovery index", () => {
    const html = readFileSync(join(root, "site/index.html"), "utf8");
    expect(html).toContain("<title>Make the physical world interactive · Humanity</title>");
    expect(html).not.toContain("humanity.llc · Find public networks");
    expect(html).not.toContain('id="founder-note-title"');
  });

  it("create page exposes hero ids for template copy sync", () => {
    const html = readFileSync(join(root, "site/create/index.html"), "utf8");
    expect(html).toContain('id="create-hero-title"');
    expect(html).toContain('id="create-hero-lead"');
    expect(html).toContain("Change it later on What opens without reprinting the QR");
  });

  it("create meta describes steward paths only (no player play door)", () => {
    const html = readFileSync(join(root, "site/create/index.html"), "utf8");
    expect(html).toContain("Create your @handle");
    expect(html).toContain("deploy live status on something");
    expect(html).toContain("customize live wear");
    expect(html).not.toMatch(/play the city game/i);
    expect(html).toContain("/create/?intent=game\">Organize a live season</a>");
  });
});

describe("public marketing clarity (AI step 5)", () => {
  it("landing and create copy avoid AI language", () => {
    const landing = readFileSync(join(root, "site/index.html"), "utf8");
    const create = readFileSync(join(root, "site/create/index.html"), "utf8");
    const publicCopy = `${landing}\n${create}`;

    expect(landing).toContain("Bring your next experience to life with Humanity");
    expect(publicCopy).not.toMatch(/\bAI\b|artificial intelligence|AI profiles|we have AI/i);
  });

  it("scan limit strings describe signed state without AI-as-product language", () => {
    const limits = `${OBJECT_STREAMS_LIMIT}\n${OBJECT_PUBLIC_SNAPSHOT_LIMIT}`;

    expect(limits).toContain("steward-signed public copy");
    expect(limits).toContain("Signed snapshot repeats steward-published fields only");
    expect(limits).not.toMatch(/\bAI\b|model answers|generated answers/i);
  });
});

describe("create-template-copy", () => {
  it("status plate lead recommends Live add under root", () => {
    const copy = createHeroCopyForTemplate("status_plate");
    expect(copy.lead).toMatch(/Live/i);
    expect(CREATE_TEMPLATE_HERO.status_plate.title).toBe("Make a QR sign");
  });

  it("general template emphasizes @handle control line", () => {
    expect(createHeroCopyForTemplate("general").title).toBe("Pick your @handle");
    expect(createHeroCopyForTemplate(undefined).title).toBe("Pick your @handle");
    expect(createHeroCopyForTemplate("general").lead).toMatch(/control line/i);
    expect(createHeroCopyForTemplate("general").lead).not.toMatch(/\bnetwork\b/i);
    expect(createHeroCopyForTemplate("general").lead).not.toMatch(/signed qr/i);
  });
});
