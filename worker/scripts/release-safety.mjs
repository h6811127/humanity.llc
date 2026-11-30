import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const requiredPages = [
  'index.html', '404.html', '_headers', '_redirects', 'build/index.html',
  'images/landing/physical-world.svg', 'images/landing/signal-war.svg',
  'discover/index.html', 'create/index.html', 'play/cedar-rapids/index.html',
  'play/cedar-rapids/map/index.html', 'data/city-game-cr-season-01.json',
  'data/city-game-seasons-index.json', 'js/city-game-season-banner-core.mjs', 'js/build-meta.mjs',
  'styles.css', 'assets/red_qr_transparent_bg.png',
];
const privatePath = /(^|\/)(?:\.[^/]+|node_modules|test-results|playwright-report|homepage-review|coverage|backups?|screenshots?|captures?|fixtures?|tests?|functions|_worker\.js|_routes\.json|[^/]*(?:-seed|site-codes|qr-pack)[^/]*)(\/|$)|\.(?:map|sqlite[\w-]*|db|sql|pem|key|p12|zip|tar|gz|log)$/i;
const secretText = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{12,}|whsec_[A-Za-z0-9]{12,}|AKIA[A-Z0-9]{16}|CR-[A-Z0-9]{4,6}-[A-Z0-9]{4,6})\b/;
const secretKey = /^(?:contribute[_-]?codes|site[_-]?codes?|(?:owner|operator|signing)[_-]?(?:private|secret)[_-]?key|private[_-]?key(?:[_-]?base58)?|secret[_-]?key(?:[_-]?base58)?|mnemonic)$/i;
const overrideKey = /^(?:CITY_GAME_(?:LOCAL|TEST)_[A-Z0-9_]+|CITY_GAME_SITE_CODES|D1_TARGET|HC_DEV_[A-Z0-9_]+|SCAN_(?:RESOLVER|PAGES_JS)_ORIGIN)$/;
const credentialVariable = /^(?:CLOUDFLARE_API_TOKEN|OPERATOR_AUDIT_TOKEN|HC_CI_VERIFY_SECRET|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|PRINTIFY_API_TOKEN|STEWARD_VAPID_PRIVATE_KEY|FULFILLMENT_PII_ENCRYPTION_KEY)$/;
const localUrl = /(?:https?:)?\/\/(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|[^/\s]+\.(?:local|test))(?=[:/\s"'`]|$)/i;

// Review paths only: diagnostics must never echo file contents or credential values.
function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(path, label) {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch { throw new Error(`Unreadable JSON: ${label}`); }
}

function checkObject(value, name, rejectLocalUrls) {
  if (typeof value === 'string') {
    requireThat(!rejectLocalUrls || !localUrl.test(value), `Local URL: ${name}`);
  } else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      requireThat(!secretKey.test(key) && !overrideKey.test(key) && !credentialVariable.test(key), `Private field: ${name}`);
      checkObject(entry, name, rejectLocalUrls);
    }
  }
}

function inventory(root, kind) {
  const result = {};
  function walk(path, name) {
    const stat = lstatSync(path);
    requireThat(stat.isDirectory() || stat.isFile(), `Non-regular ${kind} entry: ${name || '.'}`);
    if (name) {
      requireThat(!privatePath.test(name) && !(kind === 'Pages' && /^dev(?:\/|$)/i.test(name)), `Private ${kind} path: ${name}`);
      requireThat(!/[^\x20-\x7e]|[\\]/.test(name), `Unsafe ${kind} path: ${name}`);
    }
    if (stat.isDirectory()) {
      for (const child of readdirSync(path).sort()) walk(join(path, child), name ? `${name}/${child}` : child);
      return;
    }
    const bytes = readFileSync(path);
    requireThat(!secretText.test(bytes.toString('latin1')), `Credential signature: ${kind}/${name}`);
    // Worker runtime modules may name the secret binding. They must never embed its values.
    const text = bytes.toString('utf8');
    requireThat(!/\bcontribute_codes["']?\s*:\s*\{/.test(text), `Private game config: ${name}`);
    if (kind === 'Pages') requireThat(!/["']CITY_GAME_SITE_CODES["']\s*:/.test(text), `Private game config: ${name}`);
    if (/\.json$/i.test(name)) checkObject(readJson(path, name), name, kind === 'Worker' || /^data\/(?:city-game-|discovery-)/.test(name));
    Object.defineProperty(result, name, { value: createHash('sha256').update(bytes).digest('hex'), enumerable: true });
  }
  requireThat(lstatSync(root).isDirectory(), `Missing ${kind} artifact directory`);
  walk(root, '');
  requireThat(Object.keys(result).length > 0, `Empty ${kind} artifact`);
  return result;
}

export function auditRelease({ pages, worker, approval, configText, env, sourceSha, now }) {
  requireThat(/^[0-9a-f]{40}$/.test(sourceSha) && approval.sourceSha === sourceSha, 'Approval must pin the checked-out release SHA');
  for (const key of Object.keys(env)) {
    requireThat(!overrideKey.test(key) && !/^(?:WRANGLER_(?:LOCAL|DEV|ENV)|CLOUDFLARE_ENV)/.test(key), `Release shell override: ${key}`);
  }
  for (const line of configText.split(/\r?\n/).filter(line => !/^\s*#/.test(line))) {
    for (const [, key] of line.matchAll(/\b([A-Z][A-Z0-9_]+)["']?\s*=/g)) {
      requireThat(!overrideKey.test(key) && !credentialVariable.test(key), `Forbidden plaintext Worker config binding: ${key}`);
    }
  }
  requireThat(!secretText.test(configText), 'Credential signature: Worker config');
  const pagesFiles = inventory(pages, 'Pages');
  const workerFiles = inventory(worker, 'Worker');
  requireThat(Object.keys(workerFiles).some(name => /\.(?:js|mjs)$/.test(name)), 'Worker bundle has no JavaScript entry');
  for (const name of requiredPages) requireThat(Object.hasOwn(pagesFiles, name) && lstatSync(join(pages, name)).size > 0, `Missing required Pages asset: ${name}`);

  const season = readJson(join(pages, 'data/city-game-cr-season-01.json'), 'Cedar Rapids season');
  const index = readJson(join(pages, 'data/city-game-seasons-index.json'), 'season index');
  const { seasonId, rootProfileId, startsAt, endsAt } = approval;
  requireThat(typeof seasonId === 'string' && /^[a-z0-9_]+$/.test(seasonId) && season.season_id === seasonId, 'Season ID does not match approval');
  requireThat(typeof rootProfileId === 'string' && /^[1-9A-HJ-NP-Za-km-z]{16,64}$/.test(rootProfileId) && season.season_root_profile_id === rootProfileId, 'Season root does not match approval');
  requireThat(season.status === 'active' && season.window?.starts_at === startsAt && season.window?.ends_at === endsAt &&
    Number.isFinite(Date.parse(startsAt)) && Date.parse(startsAt) < Date.parse(endsAt) && Date.parse(endsAt) > now, 'Season window is invalid, expired, or differs from approval');
  const rows = index.seasons?.filter(row => row.season_id === seasonId);
  requireThat(rows?.length === 1 && rows[0].season_root_profile_id === rootProfileId && rows[0].status === season.status &&
    rows[0].json_url === '/data/city-game-cr-season-01.json', 'Generated season index does not match approved binding');
  const ids = new Set(), qrIds = new Set(), objectIds = new Set();
  requireThat(Array.isArray(season.nodes) && season.nodes.length > 0, 'Season has no nodes');
  for (const node of season.nodes) {
    requireThat(/^node_\d+$/.test(node.node_id) && !ids.has(node.node_id) && typeof node.object_id === 'string' && node.object_id.length &&
      !objectIds.has(node.object_id) && /^qr_[A-Za-z0-9_-]+$/.test(node.qr_id) && !qrIds.has(node.qr_id), 'Missing or duplicate node binding');
    ids.add(node.node_id);
    qrIds.add(node.qr_id);
    objectIds.add(node.object_id);
    let url;
    try { url = new URL(node.scan_url); } catch { throw new Error('Invalid node scan URL'); }
    requireThat(url.origin === 'https://humanity.llc' && !url.username && !url.password && !url.hash &&
      url.pathname === `/c/${rootProfileId}` && url.search === `?q=${node.qr_id}`, 'Node scan URL does not match production root and QR');
  }
  return { version: 1, sourceSha, seasonId, rootProfileId, startsAt, endsAt,
    workerConfigSha256: createHash('sha256').update(configText).digest('hex'), pages: pagesFiles, worker: workerFiles };
}

function main() {
  const [mode, pagesArg, workerArg, approvalArg, manifestArg, ...rest] = process.argv.slice(2);
  requireThat(['seal', 'verify'].includes(mode) && pagesArg && workerArg && approvalArg && manifestArg && !rest.length,
    'Usage: node worker/scripts/release-safety.mjs seal|verify PAGES_DIR WORKER_DIR APPROVAL_JSON MANIFEST_JSON');
  const [pages, worker, approvalPath, manifestPath] = [pagesArg, workerArg, approvalArg, manifestArg].map(path => resolve(path));
  const inside = (root, path) => { const rel = relative(root, path); return !rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)); };
  requireThat(!inside(pages, worker) && !inside(worker, pages) && [approvalPath, manifestPath].every(path => !inside(pages, path) && !inside(worker, path)), 'Use separate artifact directories and keep review metadata outside them');
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const root = git('rev-parse', '--show-toplevel');
  requireThat(resolve(process.cwd()) === resolve(root) && [pages, worker, approvalPath, manifestPath].every(path => !inside(root, path)), 'Run from the clean checkout root; keep artifacts and review metadata outside it');
  const sourceSha = git('rev-parse', 'HEAD');
  requireThat(!git('status', '--porcelain', '--untracked-files=all'), 'Release checkout must be clean; assemble artifacts in a separate disposable build checkout');
  for (const dir of ['.', 'worker']) {
    requireThat(!readdirSync(dir).some(name => /^(?:\.dev\.vars|\.env)(?:\.|$)/.test(name) && name !== '.env.example' && name !== '.dev.vars.example'), 'Local dotenv or dev vars file exists in the release checkout');
  }
  requireThat(!existsSync('worker/data/city-game-cr-season-01-site-codes.mjs'), 'Local site-code module exists in the release checkout');
  requireThat(existsSync('worker/migrations/0040_player_credentials.sql') &&
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?player_credentials\b/i.test(git('show', 'HEAD:worker/migrations/0040_player_credentials.sql')), 'Combined candidate must commit migration 0040 for player enrollment');
  const configText = git('show', 'HEAD:worker/wrangler.toml');
  const manifest = auditRelease({ pages, worker, approval: readJson(approvalPath, 'approval record'), configText, env: process.env, sourceSha, now: Date.now() });
  const seasonPath = 'data/city-game-cr-season-01.json';
  requireThat(execFileSync('git', ['show', `HEAD:site/${seasonPath}`]).equals(readFileSync(join(pages, seasonPath))), 'Staged season JSON must match the committed Worker registry input');
  if (mode === 'seal') writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  else verifyManifest(readJson(manifestPath, 'release manifest'), manifest);
  console.log(`Release ${mode} passed: ${sourceSha}, ${Object.keys(manifest.pages).length} Pages and ${Object.keys(manifest.worker).length} Worker files`);
}

export function verifyManifest(expected, actual) {
  requireThat(JSON.stringify(expected) === JSON.stringify(actual), 'Release manifest differs from the audited bytes or release inputs');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); } catch (error) {
    console.error(`Release safety: ${error.code ? 'artifact or manifest filesystem operation failed' : error.message}`);
    process.exitCode = 1;
  }
}
