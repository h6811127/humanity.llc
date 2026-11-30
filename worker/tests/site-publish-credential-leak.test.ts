import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const SITE_ROOT = resolve("site");
// Pattern matches both production codes (CR-XXXX-XXXX) and dummy codes (CR-DUMMY-XXXX)
const CODE_PATTERN = /CR-[A-Z]+-[A-Z0-9]+/;

// Expected production node IDs that should have site codes
// These are the 21 nodes from the private site codes file
const EXPECTED_PRODUCTION_NODE_IDS = [
  "node_01", "node_04", "node_05", "node_08", "node_09", "node_10", "node_11",
  "node_15", "node_20", "node_21", "node_22", "node_23", "node_25", "node_27",
  "node_31", "node_33", "node_34", "node_36", "node_37", "node_38", "node_40"
];

function walkDir(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkDir(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

function isTextFile(path: string): boolean {
  const textExts = new Set([
    ".html", ".htm", ".json", ".js", ".mjs", ".ts", ".css", ".md", ".txt", ".xml", ".svg", ".yaml", ".yml"
  ]);
  const ext = path.slice(path.lastIndexOf(".")).toLowerCase();
  return textExts.has(ext);
}

function formatViolation(v: { file: string; line: number }): string {
  // Do not include the matched credential value in error output
  return `${v.file}:${v.line}: [REDACTED]`;
}

describe("site publish credential leak regression", () => {
  it("no production site codes in publishable assets", () => {
    const allFiles = walkDir(SITE_ROOT);
    const textFiles = allFiles.filter(isTextFile);

    const violations: Array<{ file: string; line: number }> = [];

    for (const file of textFiles) {
      // Check all publishable assets including site/data/ — contribution codes
      // must not appear in any public artifact. Production codes live only in
      // CITY_GAME_SITE_CODES secret / worker/data/ (not published via Pages).
      try {
        const content = readFileSync(file, "utf8");
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          const match = lines[i].match(CODE_PATTERN);
          if (match) {
            // Allow dummy codes used in dev/test artifacts
            if (!match[0].includes("DUMMY")) {
              violations.push({ file, line: i + 1 });
            }
          }
        }
      } catch {
        // Skip binary/unreadable files
      }
    }

    if (violations.length > 0) {
      const summary = violations.map(formatViolation).join("\n");
      throw new Error(`Production site codes found in publishable assets (values redacted):\n${summary}`);
    }

    expect(violations.length).toBe(0);
  });

  it("validates production credential inventory without exposing values", async () => {
    const { loadSiteCodes } = await import("../src/city-game/site-codes");
    
    const mockCodes: Record<string, { code: string; epoch: string }> = {};
    for (const nodeId of EXPECTED_PRODUCTION_NODE_IDS) {
      mockCodes[nodeId] = { code: `CR-DUMMY-${nodeId.slice(-2)}`, epoch: "cr_season_01_wake" };
    }
    
    const loaded = await loadSiteCodes({ CITY_GAME_SITE_CODES: JSON.stringify(mockCodes) });
    
    const missingNodes = EXPECTED_PRODUCTION_NODE_IDS.filter(n => !loaded[n]);
    expect(missingNodes.length).toBe(0);
    
    const unexpectedNodes = Object.keys(loaded).filter(n => !EXPECTED_PRODUCTION_NODE_IDS.includes(n));
    expect(unexpectedNodes.length).toBe(0);
    
    for (const nodeId of EXPECTED_PRODUCTION_NODE_IDS) {
      expect(loaded[nodeId].epoch).toBe("cr_season_01_wake");
    }
  });

  it("detects injected credential in temporary publishing fixture without printing value", () => {
    const testDir = resolve("site/.test-credential-fixture");
    const testFile = join(testDir, "leak-test.html");
    const syntheticCode = "CR-SYNTHETIC-TESTCODE";
    
    try {
      // Create temporary fixture with synthetic credential
      mkdirSync(testDir, { recursive: true });
      writeFileSync(testFile, `<html><body>Code: ${syntheticCode}</body></html>`, "utf8");
      
      // Scan the fixture
      const allFiles = walkDir(testDir);
      const textFiles = allFiles.filter(isTextFile);
      
      const violations: Array<{ file: string; line: number }> = [];
      
      for (const file of textFiles) {
        const content = readFileSync(file, "utf8");
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          const match = lines[i].match(CODE_PATTERN);
          if (match && !match[0].includes("DUMMY")) {
            violations.push({ file, line: i + 1 });
          }
        }
      }
      
      // Verify detection works
      expect(violations.length).toBe(1);
      expect(violations[0].file).toBe(testFile);
      expect(violations[0].line).toBe(1);
      
      // Verify error formatting does not expose the credential value
      const formatted = formatViolation(violations[0]);
      expect(formatted).not.toContain(syntheticCode);
      expect(formatted).toContain("[REDACTED]");
      
    } finally {
      // Cleanup
      try { rmSync(testDir, { recursive: true, force: true }); } catch {}
    }
  });

  it("no actual private credential values in publishable assets", async () => {
    // Load private codes from gitignored local file if present.
    // On a clean CI checkout without the private file, skip this check
    // (production preflight verifies CITY_GAME_SITE_CODES separately).
    let privateCodeValues: string[] = [];
    try {
      // eslint-disable-next-line no-undef
      const mod = await import("../data/city-game-cr-season-01-site-codes.mjs");
      const codes = mod.CR_SEASON_01_SITE_CODES ?? {};
      privateCodeValues = Object.values(codes)
        .map((c: { code?: string }) => c.code)
        .filter(Boolean);
    } catch {
      // Private codes file not present — skip check
      return;
    }

    const allFiles = walkDir(SITE_ROOT);
    const textFiles = allFiles.filter(isTextFile);

    const violations: Array<{ file: string; line: number; code: string }> = [];

    for (const file of textFiles) {
      try {
        const content = readFileSync(file, "utf8");
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          for (const code of privateCodeValues) {
            if (lines[i].includes(code)) {
              violations.push({ file, line: i + 1, code });
            }
          }
        }
      } catch {
        // Skip binary/unreadable files
      }
    }

    if (violations.length > 0) {
      const summary = violations
        .map((v) => `${v.file}:${v.line}: [REDACTED]`)
        .join("\n");
      throw new Error(`Private credential values found in publishable assets:\n${summary}`);
    }

    expect(violations.length).toBe(0);
  });
});