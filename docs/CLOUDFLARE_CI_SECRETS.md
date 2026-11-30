# Cloudflare CI secrets

**Status:** Canonical — ops reference for GitHub Actions deploy workflows  
**Audience:** Repository admins, release engineering

Production promotion is operator-owned. Follow [`PRODUCTION_RELEASE_RUNBOOK.md`](PRODUCTION_RELEASE_RUNBOOK.md); release preflight and regression workflows do not receive production deployment credentials. Auth failures must be resolved before the coordinated release window.

---

## Operator Token

Supply `CLOUDFLARE_API_TOKEN` from the operator secret manager only for approved Cloudflare operations. Do not restore independent Worker and Pages deploy workflows or use the legacy package deploy aliases to bypass audited artifacts.

---

## Minimum token permissions

Create or edit the token at [Cloudflare dashboard → My Profile → API Tokens](https://dash.cloudflare.com/profile/api-tokens).

| Permission | Scope | Why |
|------------|-------|-----|
| **Account → Cloudflare Pages → Edit** | Target account | Pages deploy |
| **Account → Workers Scripts → Edit** | Target account | Worker deploy |
| **Zone → Workers Routes → Edit** | `humanity.llc` zone | Worker route reconciliation (`[[routes]]` in `wrangler.toml`; without it deploy uploads then fails listing `/zones/:id/workers/routes` with auth 10000) |
| **Account → D1 → Edit** | Target account | Remote migrations |
| **User → User Details → Read** | User | Wrangler membership lookup (`/memberships`) |

Error `Authentication error [code: 10000]` on `/memberships` usually means the token lacks **User Details Read** or account scope is wrong.

Error `Authentication failed (status: 400) [code: 9106]` means the token value in GitHub Actions is invalid, expired, or not saved under the secret name **`CLOUDFLARE_API_TOKEN`** (re-create the repo secret after rotating in Cloudflare; workflow_dispatch does not pick up dashboard-only changes).

---

## Verification

Verify account scope and access through the authorized release preflight and runbook steps. Never deploy production solely to test a token. Local tests and previews do not require production credentials.

---

## Post-deploy verify (WAF / GitHub Actions)

**Symptom:** `Deploy Pages` uploads succeed but **Post-deploy landing copy verify** fails with `GET / failed: 403 Forbidden` from GitHub Actions. Local `curl https://humanity.llc/` returns 200.

**Cause:** Cloudflare bot management / WAF on the custom domain blocks datacenter IPs (GitHub Actions runners).

**CI behavior (code):** Post-deploy scripts use `worker/scripts/ci-production-fetch.mjs`:

1. `User-Agent: humanity-llc-ci-deploy-verify/1`
2. Optional header `X-HC-Deploy-Verify: <secret>` when `HC_CI_VERIFY_SECRET` is set in GitHub Actions secrets
3. Fallback to `HC_CI_PAGES_ORIGIN` (`https://humanity-llc.pages.dev`) when the custom domain returns 403

The Pages preview host serves the same static deploy and is not subject to the same custom-domain bot rules.

### Optional: verify humanity.llc directly from CI

1. Generate a long random secret; add **`HC_CI_VERIFY_SECRET`** in GitHub → Settings → Secrets → Actions.
2. In Cloudflare → **Security** → **WAF** → **Custom rules**, add a **Skip** rule (evaluate first):

   - **Expression:** `(http.request.headers["x-hc-deploy-verify"][0] eq "<your-secret>")`
   - **Action:** Skip all remaining custom rules (or Skip → Bot Fight Mode / Super Bot Fight Mode as needed)

3. Re-run the authorized production smoke from the runbook, without redeploying; verification should hit `humanity.llc` without fallback warning.

---

## Related

- Investigation history: [`archive/GITHUB_CI_FAILURE_INVESTIGATION.md`](archive/GITHUB_CI_FAILURE_INVESTIGATION.md)
- Build stamp drift: [`SITE_BUILD_VERSIONING.md`](SITE_BUILD_VERSIONING.md) — run `npm run site:build-meta` when bumping `DEVICE_SHELL_ASSET_VERSION`
