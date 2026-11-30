import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  postDeployMerchScript,
  postDeployMerchTarget,
} from "../scripts/merch-funnel-rollout-post-deploy.mjs";

const repoRoot = join(import.meta.dirname, "../..");

describe("merch-funnel-rollout-post-deploy", () => {
  it("maps --pages, --worker, and --all to rollout steps", () => {
    expect(postDeployMerchTarget(["node", "script", "--all"])).toBe("all");
    expect(postDeployMerchTarget(["node", "script", "--pages"])).toBe("pages");
    expect(postDeployMerchTarget(["node", "script", "--worker"])).toBe("worker");
    expect(postDeployMerchTarget(["node", "script"])).toBeNull();
    expect(postDeployMerchScript("pages")).toBe("merch-funnel:rollout:step2");
    expect(postDeployMerchScript("worker")).toBe("merch-funnel:rollout:step3");
  });

  it("package.json exposes post-deploy script", () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
    expect(pkg.scripts["merch-funnel:rollout:post-deploy"]).toContain(
      "merch-funnel-rollout-post-deploy.mjs"
    );
  });

  it("requires merch verification after each ordered promotion", () => {
    const runbook = readFileSync(
      join(repoRoot, "docs/PRODUCTION_RELEASE_RUNBOOK.md"),
      "utf8"
    );
    expect(runbook).toMatch(/wrangler versions deploy[\s\S]*merch-funnel:rollout:post-deploy -- --worker[\s\S]*wrangler pages deploy[\s\S]*merch-funnel:rollout:post-deploy -- --pages/);
  });
});
