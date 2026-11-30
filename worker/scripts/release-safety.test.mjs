import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { auditRelease, verifyManifest } from './release-safety.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'humanity-release-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(name, contents = 'fixture') {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
  for (const name of ['index.html', '404.html', '_headers', '_redirects', 'build/index.html',
    'images/landing/physical-world.svg', 'images/landing/signal-war.svg', 'discover/index.html', 'create/index.html',
    'play/cedar-rapids/index.html', 'play/cedar-rapids/map/index.html', 'js/city-game-season-banner-core.mjs', 'js/build-meta.mjs',
    'styles.css', 'assets/red_qr_transparent_bg.png']) put(`pages/${name}`);
  put('worker/index.js', 'const secret = env.CITY_GAME_SITE_CODES;');
  const approval = { sourceSha: 'a'.repeat(40), seasonId: 'season_01', rootProfileId: 'A'.repeat(24),
    startsAt: '2027-01-01T10:00:00Z', endsAt: '2027-02-01T10:00:00Z' };
  const season = { season_id: approval.seasonId, season_root_profile_id: approval.rootProfileId, status: 'active',
    window: { starts_at: approval.startsAt, ends_at: approval.endsAt }, nodes: [
      { node_id: 'node_01', object_id: 'obj_test', qr_id: 'qr_test', scan_url: `https://humanity.llc/c/${approval.rootProfileId}?q=qr_test` },
    ] };
  const writeSeason = () => put('pages/data/city-game-cr-season-01.json', JSON.stringify(season));
  writeSeason();
  put('pages/data/city-game-seasons-index.json', JSON.stringify({ seasons: [{ season_id: approval.seasonId,
    season_root_profile_id: approval.rootProfileId, status: 'active', json_url: '/data/city-game-cr-season-01.json' }] }));
  const inputs = { pages: join(root, 'pages'), worker: join(root, 'worker'), approval, sourceSha: approval.sourceSha,
    configText: '[vars]\nCITY_GAME_ENABLED = "1"\n# CITY_GAME_SITE_CODES = "comment"', env: {}, now: Date.parse('2027-01-01') };
  return { root, put, season, writeSeason, inputs, audit: () => auditRelease(inputs) };
}

test('manifest pins both artifacts, config and file inventory', t => {
  const f = fixture(t);
  const manifest = f.audit();
  verifyManifest(manifest, f.audit());
  f.put('pages/build/index.html', 'changed');
  assert.throws(() => verifyManifest(manifest, f.audit()), /differs/);
  f.put('pages/build/index.html');
  f.put('worker/index.js', 'changed');
  assert.throws(() => verifyManifest(manifest, f.audit()), /differs/);
  f.put('worker/index.js', 'const secret = env.CITY_GAME_SITE_CODES;');
  f.put('pages/extra.html');
  assert.throws(() => verifyManifest(manifest, f.audit()), /differs/);
});

for (const [path, content, expected] of [
  ['pages/.env', 'x', /Private Pages path/], ['pages/dev/screenshot.png', 'x', /Private Pages path/],
  ['pages/data/fixtures/export.csv', 'x', /Private Pages path/], ['pages/code.map', 'x', /Private Pages path/],
  ['pages/_worker.js', 'x', /Private Pages path/], ['pages/img.png', Buffer.from('xxCR-TEST-ONLYxx\0 CR-TEST-ONLY\0'), /Credential signature/],
  ['worker/output.js', '"CR-TEST-ONLY"', /Credential signature/],
  ['worker/output.js', 'const data = {contribute_codes: {}};', /Private game config/],
  ['worker/data.json', '{"private_key_base58":"example"}', /Private field/],
  ['pages/data/example.json', '{"nested":{"contribute_codes":{}}}', /Private game config/],
  ['pages/data/discovery-fake.json', '{"origin":"http://127.0.0.1:8787"}', /Local URL/],
]) {
  test(`rejects ${path} without printing values`, t => {
    const f = fixture(t);
    f.put(path, content);
    assert.throws(f.audit, error => expected.test(error.message) && !error.message.includes('CR-'));
  });
}

test('rejects symlinks and missing required assets', t => {
  const f = fixture(t);
  const url = join(f.root, 'pages/images/landing/physical-world.svg');
  rmSync(url);
  assert.throws(f.audit, /Missing required Pages asset/);
  symlinkSync(join(f.root, 'worker/index.js'), url);
  assert.throws(f.audit, /Non-regular Pages entry/);
});

test('rejects development overrides in shell and Worker config', t => {
  const f = fixture(t);
  f.inputs.env.CITY_GAME_LOCAL_NODE_CAP = '60';
  assert.throws(f.audit, /Release shell override/);
  delete f.inputs.env.CITY_GAME_LOCAL_NODE_CAP;
  f.inputs.env.SCAN_PAGES_JS_ORIGIN = 'http://127.0.0.1:8788';
  assert.throws(f.audit, /Release shell override/);
  delete f.inputs.env.SCAN_PAGES_JS_ORIGIN;
  f.inputs.configText += '\nvars = { "CITY_GAME_LOCAL_PLAY_OPEN" = "1" }';
  assert.throws(f.audit, /Forbidden plaintext Worker config binding/);
});

test('rejects wrong release SHA, root, scan origin, and expired window', t => {
  const f = fixture(t);
  f.inputs.sourceSha = 'b'.repeat(40);
  assert.throws(f.audit, /Approval must pin/);
  f.inputs.sourceSha = f.inputs.approval.sourceSha;
  f.season.season_root_profile_id = 'B'.repeat(24);
  f.writeSeason();
  assert.throws(f.audit, /root does not match/);
  f.season.season_root_profile_id = f.inputs.approval.rootProfileId;
  f.season.nodes[0].scan_url = f.season.nodes[0].scan_url.replace('humanity.llc', 'unapproved.example');
  f.writeSeason();
  assert.throws(f.audit, /scan URL does not match/);
  f.inputs.now = Date.parse('2028-01-01');
  assert.throws(f.audit, /expired/);
});

test('schema gate rejects 0023 alone and accepts the rebuilt schema and enrollment shape', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const sql = read('./release-schema-check.sql');
  const migrations = ['0001_initial', '0006_live_control_challenges', '0012_steward_hosted', '0022_child_objects',
    '0023_child_object_qr', '0030_game_contribute_buckets', '0031_game_season_metering',
    '0035_relationship_edges', '0036_relationship_edges_unlock_kind'].map(name => read(`../migrations/${name}.sql`)).join('\n');
  const run = input => Object.fromEntries(execFileSync('sqlite3', ['-bail', ':memory:'], { input, encoding: 'utf8' }).trim().split('\n').map(line => line.split('|')));
  const before = run(`${migrations}\n${sql}`);
  assert.equal(before.qr_child_scope, '0');
  assert.equal(before.required_tables, '0');
  assert.equal(before.player_season_uniqueness, '0');
  const enrollmentFixture = 'CREATE TABLE player_credentials (public_key_base58 TEXT, season_id TEXT, UNIQUE (public_key_base58, season_id));';
  const after = run(`${migrations}\n${read('./child-object-qr-schema-rebuild.sql')}\n${enrollmentFixture}\n${sql}`);
  assert.equal(Object.keys(after).length, 7);
  assert.deepEqual([...new Set(Object.values(after))], ['1']);
});

test('repository CI has no independent production deployment entry points', () => {
  const workflows = new URL('../../.github/workflows/', import.meta.url);
  for (const name of readdirSync(workflows).filter(name => /\.ya?ml$/.test(name))) {
    const text = readFileSync(new URL(name, workflows), 'utf8');
    assert.doesNotMatch(text, /wrangler\s+(?:deploy|rollback|pages\s+deploy|versions\s+deploy|d1\s+migrations\s+apply)\b|npm\s+run\s+(?:deploy|pages:deploy|worker:deploy|worker:migrate:remote)(?=\s|$)/m, name);
  }
});
