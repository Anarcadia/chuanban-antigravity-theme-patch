import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkHostVersions, readMacHostVersions, MIN_INSIDERS_BUILD } from '../core/host-compatibility.mjs';

const min = '2.34.0';
const meetsStable = (version, minimum) => {
  const a = version.split('.').map(Number);
  const b = minimum.split('.').map(Number);
  const i = a.findIndex((part, index) => part !== b[index]);
  return i < 0 || a[i] > b[i];
};
const check = (hosts, channel, build = MIN_INSIDERS_BUILD) =>
  checkHostVersions(hosts, channel, min, build, meetsStable);

test('stable keeps its existing minimum and cannot borrow Insiders support', () => {
  assert.equal(check({ stable: '2.34.0' }, 'stable').compatible, true);
  assert.equal(check({ stable: '2.33.9', insiders: '1.0.20261203010653' }, 'auto').blocker.channel, 'stable');
});

test('timestamp build boundary is inclusive, without weakening stable', () => {
  for (const [build, compatible] of [
    ['20261203010652', false], ['20261203010653', true], ['20261203010654', true]
  ]) {
    assert.equal(check({ insiders: '1.0.' + build }, 'insiders').compatible, compatible);
  }
  assert.equal(check({ stable: '1.0.20261203010654' }, 'stable').compatible, false);
});

test('coinstalled clients are checked independently; explicit channel ignores the other', () => {
  const hosts = { stable: '2.37.0', insiders: '1.0.20261202050546' };
  assert.equal(check(hosts, 'auto').blocker.channel, 'insiders');
  assert.equal(check(hosts, 'stable').compatible, true);
  assert.equal(check(hosts, 'insiders').compatible, false);
  assert.equal(check({ ...hosts, insiders: '1.0.20261203010653' }, 'auto').compatible, true);
});

test('unknown or malformed Insiders versions do not satisfy an explicit build floor', () => {
  for (const version of [null, '2.37.0', '1.0.2026120301065', '1.0.20261203010653-suffix']) {
    assert.equal(check({ insiders: version }, 'insiders').compatible, false);
  }
  assert.equal(check({}, 'insiders').compatible, false);
  assert.equal(check({ stable: '2.37.0' }, 'auto').compatible, true);
  assert.equal(check({ insiders: '1.0.20261203010653' }, 'insiders', 'bad-floor').compatible, false);
  assert.equal(check({ insiders: '1.0.20261203010653' }, 'insiders', null).compatible, false);
});

test('macOS probe returns separate versions and keeps a malformed installed bundle unknown', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chuanban-hosts-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, version] of [
    ['Antigravity.app', '2.37.0'],
    ['Antigravity - Insiders.app', '1.0.20261203010653']
  ]) {
    const contents = path.join(root, name, 'Contents');
    fs.mkdirSync(contents, { recursive: true });
    fs.writeFileSync(path.join(contents, 'Info.plist'), `<key>CFBundleShortVersionString</key><string>${version}</string>`);
  }
  assert.deepEqual(readMacHostVersions({ applicationDirs: [root] }), {
    stable: '2.37.0', insiders: '1.0.20261203010653'
  });
  fs.writeFileSync(path.join(root, 'Antigravity - Insiders.app', 'Contents', 'Info.plist'), '<plist/>');
  assert.deepEqual(readMacHostVersions({ applicationDirs: [root] }), { stable: '2.37.0', insiders: null });
});
