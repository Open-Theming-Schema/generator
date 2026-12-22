// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sample } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const bin = join(here, '..', 'bin', 'otheme.mjs');
const halon = join(here, 'fixtures', 'halon', 'halon.otheme.json');
const run = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'otheme-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

// A target folder with one template, for error cases.
function target(dir, manifest, templates) {
  const t = join(dir, 'target');
  mkdirSync(t);
  writeFileSync(join(t, 'target.json'), JSON.stringify(manifest));
  for (const [name, body] of Object.entries(templates)) writeFileSync(join(t, name), body);
  return t;
}
const manifest = (files) => ({ name: 'demo', description: 'A test target.', outputLicense: 'MIT', files });

test('build writes, and --check passes on what it wrote', (t) => {
  const out = scratch(t);
  let res = run('build', '--sheet', halon, '--target', 'steam', '--scheme', 'dark', '--out', out);
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(readdirSync(out).sort(), ['friends.custom.css', 'libraryroot.custom.css', 'scheme-dark.css', 'webkit.css']);
  res = run('build', '--sheet', halon, '--target', 'steam', '--scheme', 'dark', '--out', out, '--check');
  assert.equal(res.status, 0, res.stderr);
});

test('--check writes nothing and fails on a changed or missing file', (t) => {
  const out = scratch(t);
  run('build', '--sheet', halon, '--target', 'steam', '--scheme', 'light', '--out', out);
  writeFileSync(join(out, 'webkit.css'), 'changed');
  rmSync(join(out, 'scheme-light.css'));
  const res = run('build', '--sheet', halon, '--target', 'steam', '--scheme', 'light', '--out', out, '--check');
  assert.equal(res.status, 1);
  assert.match(res.stderr, /webkit\.css: differs/);
  assert.match(res.stderr, /scheme-light\.css: missing/);
  assert.equal(readFileSync(join(out, 'webkit.css'), 'utf8'), 'changed');
  assert.deepEqual(readdirSync(out).sort(), ['friends.custom.css', 'libraryroot.custom.css', 'webkit.css']);
});

test('a template error writes nothing and names the template, line and placeholder', (t) => {
  const dir = scratch(t);
  const out = join(dir, 'out');
  const tgt = target(dir, manifest([{ template: 'a.css', output: 'a.css', per: 'build' }, { template: 'b.css', output: '{{ $scheme }}-b.css' }]), {
    'a.css': 'fine {{ accent.default }}\n',
    'b.css': 'one\ntwo {{ accent.nope }}\n',
  });
  const res = run('build', '--sheet', halon, '--target', tgt, '--out', out);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /demo\/b\.css:2: accent\.nope is not a schema role; a target reads schema roles and the vendor tokens its manifest declares, in \{\{ accent\.nope \}\}/);
  assert.throws(() => readdirSync(out), /ENOENT/);
});

test('output paths take the style name and the scheme', (t) => {
  const dir = scratch(t);
  const out = join(dir, 'out');
  const tgt = target(dir, manifest([{ template: 'a.txt', output: '{{ $style }}/{{ $scheme }}.txt' }]), {
    'a.txt': '{{ surface.default }}\n',
  });
  const res = run('build', '--sheet', halon, '--target', tgt, '--out', out);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(readFileSync(join(out, 'Halon', 'dark.txt'), 'utf8'), '#16213a\n');
  assert.equal(readFileSync(join(out, 'Halon', 'light.txt'), 'utf8'), '#ffffff\n');
});

test('manifest errors', (t) => {
  const dir = scratch(t);
  const cases = [
    [{ ...manifest([{ template: 'a', output: 'a' }]), extra: 1 }, /unknown field extra/],
    [manifest([{ template: 'missing', output: 'a' }]), /template missing does not exist/],
    [manifest([{ template: '../x', output: 'a' }]), /outside the target folder/],
    [manifest([{ template: 'a', output: '../a' }]), /outside the output folder/],
    [manifest([{ template: 'a', output: 'same', per: 'build' }, { template: 'a', output: 'same', per: 'build' }]), /files\[1\] and files\[0\] both write same/],
    [manifest([{ template: 'a', output: 'a' }]), /writes a for more than one scheme/],
    [manifest([{ template: 'a', output: 'a', per: 'week' }]), /per must be/],
    [{ ...manifest([{ template: 'a', output: 'a' }]), needs: ['icons'] }, /needs icons/],
    [{ ...manifest([]) }, /files must be a non-empty list/],
  ];
  for (const [i, [m, pattern]] of cases.entries()) {
    const sub = join(dir, String(i));
    mkdirSync(sub);
    const res = run('build', '--sheet', halon, '--target', target(sub, m, { a: 'x' }), '--out', join(sub, 'out'));
    assert.equal(res.status, 1, JSON.stringify(m));
    assert.match(res.stderr, pattern);
  }
});

test('plain errors for bad arguments, an unknown target and a sheet of another version', (t) => {
  const dir = scratch(t);
  assert.match(run('build', '--sheet', halon, '--out', dir).stderr, /--target is required/);
  assert.match(run('build', '--sheet', halon, '--target', 'qt', '--out', dir, '--scheme', 'sepia').stderr, /--scheme must be/);
  assert.match(run('build', '--sheet', halon, '--target', 'nope', '--out', dir).stderr, /no target nope/);
  const doc = sample();
  doc.sets.base.$extensions['org.open-theming-schema'].schema = '9.9';
  writeFileSync(join(dir, 'new.otheme.json'), JSON.stringify(doc));
  const res = run('build', '--sheet', join(dir, 'new.otheme.json'), '--target', 'qt', '--out', join(dir, 'out'));
  assert.equal(res.status, 1);
  assert.match(res.stderr, /written to schema "9\.9"; this generator reads schema 0\.1/);
  assert.equal(run('--help').status, 0);
});

test('--explain lists each token a target used and where its value came from', (t) => {
  const out = scratch(t);
  const whiteBlue = join(here, 'fixtures', 'schema-examples', 'white-blue.otheme.json');
  const res = run('build', '--sheet', whiteBlue, '--target', 'qt', '--out', out, '--explain');
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /^qt: the tokens it used, and where each value came from$/m);
  assert.match(res.stdout, /^ {2}accent\.default +sheet$/m);
  assert.match(res.stdout, /^ {2}surface\.selected +fallback surface\.navigation-hover$/m);
  assert.match(res.stdout, /^ {2}metrics\.title-bar\.height +default$/m);
  const halonRes = run('build', '--sheet', halon, '--target', 'steam', '--out', out, '--explain', '--check');
  assert.match(halonRes.stdout, /^ {2}accent\.visited +sheet$/m);
});
