#!/usr/bin/env node
/**
 * verify:docs — navigation link checker (tool-agnostic, dependency-free).
 *
 * Purpose: keep AGENTS.md a reliable router into the documentation corpus.
 * It validates that every relative Markdown link in AGENTS.md resolves to a
 * file that exists in the repository. It does NOT modify, move, or evaluate
 * documentation content — it only fails when navigation is broken.
 *
 * Usage: node worker/scripts/check-doc-links.mjs [file ...]
 * Defaults to AGENTS.md. Exit 0 = all links resolve; exit 1 = broken links.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["AGENTS.md"];

// Markdown inline links: [text](target). Ignore external, anchors, and
// absolute URLs. Strip any #fragment and surrounding <> / title.
const LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;

function normalizeTarget(raw) {
  let t = raw.trim();
  if (t.startsWith("<") && t.endsWith(">")) t = t.slice(1, -1);
  // Drop optional link title: "path.md "Some title""
  const spaceIdx = t.search(/\s/);
  if (spaceIdx > -1) t = t.slice(0, spaceIdx);
  // Strip fragment.
  const hash = t.indexOf("#");
  if (hash > -1) t = t.slice(0, hash);
  // Decode percent-encoding (e.g. %20 for spaces in filenames).
  try {
    t = decodeURIComponent(t);
  } catch {
    /* leave as-is on malformed input */
  }
  return t;
}

function isExternal(t) {
  return (
    t === "" ||
    t.startsWith("#") ||
    /^[a-z]+:\/\//i.test(t) ||
    t.startsWith("mailto:") ||
    t.startsWith("//")
  );
}

let broken = 0;
let checked = 0;

for (const rel of targets) {
  const file = resolve(root, rel);
  if (!existsSync(file)) {
    console.error(`✗ target file not found: ${rel}`);
    broken += 1;
    continue;
  }
  const src = readFileSync(file, "utf8");
  const base = dirname(file);
  let m;
  while ((m = LINK_RE.exec(src)) !== null) {
    const target = normalizeTarget(m[1]);
    if (isExternal(target)) continue;
    checked += 1;
    const resolved = resolve(base, target);
    if (!existsSync(resolved)) {
      const line = src.slice(0, m.index).split("\n").length;
      console.error(`✗ ${rel}:${line} → ${m[1]}`);
      broken += 1;
    }
  }
}

if (broken > 0) {
  console.error(`\nverify:docs FAILED — ${broken} broken link(s) across ${checked} checked.`);
  process.exit(1);
}
console.log(`verify:docs OK — ${checked} link(s) resolve.`);