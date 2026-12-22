// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Release files: the release facts a style gives beside its sheet, read by the generator only, and the
// generic values a target writes without one. Also: a style name holding a double quote or a backslash
// gives valid JSON in every target that writes the name into JSON.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet, loadSheet, roleList } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget, sheetView, TargetError, TemplateError } from '../src/target.mjs';
import { readRelease, loadRelease, ReleaseError } from '../src/release.mjs';
import { parse, render } from '../src/template.mjs';
import { coreOnly, sample } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const bin = join(here, '..', 'bin', 'otheme.mjs');
const halonSheet = join(here, 'fixtures', 'halon', 'halon.otheme.json');
const halonRelease = join(here, 'fixtures', 'halon', 'halon.release.json');
const run = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });
const jsonc = (s) => JSON.parse(s.replace(/^\/\/.*\n/gm, ''));

const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'otheme-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const build = (sheet, name, release = null, schemes = sheet.schemes) => {
  const files = buildTarget(loadTarget(findTarget(name)), sheet, schemes, sheetView(sheet), release);
  return { files, file: (p) => files.find((f) => f.path === p).contents };
};

// A sheet that gives only the core roles, under the given name.
const named = (name) => {
  const doc = coreOnly(roleList('0.1'));
  doc.name = name;
  return readSheet(doc);
};

test('a release file: the general part and the target parts, and the errors in its shape', () => {
  const r = readRelease({ author: 'A', description: 'D', license: 'MIT', targets: { firefox: { version: '2' } } });
  assert.deepEqual(r.general, { author: 'A', description: 'D', license: 'MIT' });
  assert.deepEqual(r.targets, { firefox: { version: '2' } });
  const cases = [
    [[], /must be a JSON object/],
    [{ name: 'x' }, /unknown key name; the keys are author, description, license and targets/],
    [{ author: 1 }, /author must be a string/],
    [{ targets: [] }, /targets must be an object/],
    [{ targets: { firefox: 'x' } }, /targets\.firefox must be an object/],
    [{ targets: { firefox: { version: 2 } } }, /targets\.firefox\.version must be a string/],
  ];
  for (const [doc, pattern] of cases) {
    assert.throws(() => readRelease(doc), (e) => e instanceof ReleaseError && pattern.test(e.message), JSON.stringify(doc));
  }
});

test('a target part is checked against the target it names, whichever target is built', () => {
  const sheet = loadSheet(halonSheet);
  const cases = [
    [{ targets: { firefox: { publisher: 'x' } } }, /targets\.firefox\.publisher: the firefox target reads no release value publisher; it reads id, version/],
    [{ targets: { qt: { version: '1' } } }, /targets\.qt\.version: the qt target reads no release value version; it reads none/],
    [{ targets: { nope: { version: '1' } } }, /targets\.nope: there is no target nope/],
  ];
  for (const name of ['firefox', 'qt']) {
    for (const [doc, pattern] of cases) {
      assert.throws(() => build(sheet, name, readRelease(doc)), (e) => e instanceof ReleaseError && pattern.test(e.message), `${name}: ${JSON.stringify(doc)}`);
    }
  }
});

test('the manifest declares the release values a target reads, with their generic values', (t) => {
  const dir = scratch(t);
  let n = 0;
  const target = (release, files, templates) => {
    const d = join(dir, String(n++));
    mkdirSync(d);
    const m = { name: 'demo', description: 'A test target.', outputLicense: 'MIT', release, files };
    writeFileSync(join(d, 'target.json'), JSON.stringify(m));
    for (const [name, body] of Object.entries(templates)) writeFileSync(join(d, name), body);
    return d;
  };
  const file = [{ template: 'a', output: 'a', per: 'build' }];
  const bad = [
    [{ name: 'x' }, /release: unknown key name/],
    [{ author: 1 }, /release\.author must be a generic value/],
    [{ target: { version: ['1'] } }, /release\.target\.version must be a generic value/],
    [{ author: '{{ $release.license }}' }, /release\.author: a generic value cannot read a release value/],
    [{ author: '{{ nope | nope }}' }, /unknown filter nope/],
  ];
  for (const [release, pattern] of bad) {
    assert.throws(() => loadTarget(target(release, file, { a: 'x' })), (e) => e instanceof TargetError && pattern.test(e.message), JSON.stringify(release));
  }
  const sheet = readSheet(sample());
  const demo = (release, body) => buildTarget(loadTarget(target(release, file, { a: body })), sheet, ['light'], sheetView(sheet));
  assert.throws(() => demo({}, '{{ $release.author }}'), (e) => e instanceof TemplateError && /does not declare the release value author/.test(e.message));
  assert.throws(() => demo({ target: {} }, '{{ $release.target.id? }}'), (e) => e instanceof TemplateError && /does not declare the release value target\.id/.test(e.message));
  assert.throws(() => demo({ author: null }, '{{ $release.author }}'), (e) => e instanceof TemplateError && /no release value author/.test(e.message));
  assert.equal(demo({ author: 'By {{ $style }}' }, '{{ $release.author }}')[0].contents, 'By Test Style');
  assert.equal(demo({ author: null }, 'a\n{{ $release.author? }}\nb\n')[0].contents, 'a\nb\n');
});

test('a release value: in placeholders, optional, and not with in or light-dark', () => {
  const sheet = readSheet(sample());
  const values = { 'target.version': '2.0', author: 'A "B"' };
  const release = { get: (key) => values[key] };
  const r = (src) => render(parse(src, 't'), sheet, 'light', release);
  assert.equal(r('{{ $release.target.version }}'), '2.0');
  assert.equal(r('{{ $release.author | json }}'), 'A \\"B\\"');
  assert.equal(r('x\n"id": "{{ $release.target.id? }}",\ny\n'), 'x\ny\n');
  assert.throws(() => parse('{{ $release.target.version | in dark }}', 't'), /in reads a token path, not a variable/);
  assert.throws(() => parse('{{ $release.author | light-dark }}', 't'), /light-dark reads a token path, not a release value/);
  assert.throws(() => parse('{{ $release.a.b }}', 't'), /not a token path or a variable/);
});

test('filter json escapes text for a JSON string', () => {
  const sheet = readSheet(sample());
  const r = (src) => render(parse(src, 't'), sheet, 'light');
  assert.equal(r('{{ $style | json }}'), 'Test Style');
  assert.equal(r('{{ surface.default | json }}'), '#ffffff');
  const odd = sample();
  odd.name = 'A "quoted" \\ name\n';
  assert.equal(render(parse('{{ $style | json }}', 't'), readSheet(odd), 'light'), 'A \\"quoted\\" \\\\ name\\n');
  assert.throws(() => parse('{{ $style | json 1 }}', 't'), /filter json takes no arguments/);
});

test('firefox: no add-on id without a release file; the release file\'s id, version and description with one', () => {
  const sheet = loadSheet(halonSheet);
  const plain = JSON.parse(build(sheet, 'firefox').file('manifest.json'));
  assert.equal(plain.browser_specific_settings, undefined);
  assert.equal(plain.version, '1.0');
  assert.equal(plain.description, 'Halon, a light and a dark scheme built from its token sheet.');
  const released = JSON.parse(build(sheet, 'firefox', loadRelease(halonRelease)).file('manifest.json'));
  assert.deepEqual(released.browser_specific_settings, { gecko: { id: 'halon@halon.theme' } });
  assert.equal(released.version, '1.0.3');
  assert.match(released.description, /^Slate and blue/);
  // A release file with only a version keeps the generic description and writes no id.
  const versionOnly = JSON.parse(build(sheet, 'firefox', readRelease({ targets: { firefox: { version: '3' } } })).file('manifest.json'));
  assert.equal(versionOnly.version, '3');
  assert.equal(versionOnly.browser_specific_settings, undefined);
  assert.equal(versionOnly.description, plain.description);
});

test('vscode: generic name and version and no publisher or licence without a release file; the release file\'s with one', () => {
  const sheet = loadSheet(halonSheet);
  const plain = JSON.parse(build(sheet, 'vscode').file('package.json'));
  assert.equal(plain.name, 'color-theme');
  assert.equal(plain.version, '1.0.0');
  assert.equal(plain.publisher, undefined);
  assert.equal(plain.license, undefined);
  const released = JSON.parse(build(sheet, 'vscode', loadRelease(halonRelease)).file('package.json'));
  assert.equal(released.name, 'halon-theme');
  assert.equal(released.publisher, 'halon');
  assert.equal(released.version, '1.0.0');
  assert.equal(released.license, 'GPL-3.0-or-later');
});

test('base16: the author is the release file\'s, or generic text', () => {
  const sheet = loadSheet(halonSheet);
  assert.match(build(sheet, 'base16').file('Halon.yaml'), /^author: "The authors of Halon"$/m);
  assert.match(build(sheet, 'base16', loadRelease(halonRelease)).file('Halon.yaml'), /^author: "The Halon authors"$/m);
});

test('a style name holding a double quote and a backslash gives valid JSON in firefox, vscode and tilix', () => {
  const name = 'Say "Hi" \\ there';
  const sheet = named(name);
  const firefox = JSON.parse(build(sheet, 'firefox').file('manifest.json'));
  assert.equal(firefox.name, name);
  assert.equal(firefox.description, `${name}, a light and a dark scheme built from its token sheet.`);
  const vscode = build(sheet, 'vscode');
  const pkg = JSON.parse(vscode.file('package.json'));
  assert.equal(pkg.displayName, name);
  assert.deepEqual(pkg.contributes.themes.map((t) => t.label), [`${name} Light`, `${name} Dark`]);
  assert.equal(jsonc(vscode.file('themes/dark-color-theme.json')).name, `${name} Dark`);
  const tilix = build(sheet, 'tilix');
  const dark = JSON.parse(tilix.files.find((f) => f.path.endsWith('-Dark.json')).contents);
  assert.equal(dark.name, `${name} Dark`);
  assert.equal(dark.comment, `${name} dark scheme, built from its token sheet`);
  // base16 is YAML, whose double-quoted strings take the same escapes.
  const yaml = build(sheet, 'base16').files.find((f) => !f.path.endsWith('-Dark.yaml')).contents;
  assert.match(yaml, /^name: "Say \\"Hi\\" \\\\ there"$/m);
  assert.match(yaml, /^author: "The authors of Say \\"Hi\\" \\\\ there"$/m);
});

test('a release value holding a double quote gives valid JSON', () => {
  const sheet = loadSheet(halonSheet);
  const release = readRelease({ description: 'The "best" one', targets: { vscode: { publisher: 'a\\b' } } });
  const pkg = JSON.parse(build(sheet, 'vscode', release).file('package.json'));
  assert.equal(pkg.description, 'The "best" one');
  assert.equal(pkg.publisher, 'a\\b');
});

test('otheme build --release reads the release file, and names its errors', (t) => {
  const dir = scratch(t);
  const out = join(dir, 'out');
  let res = run('build', '--sheet', halonSheet, '--target', 'firefox', '--release', halonRelease, '--out', out);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).browser_specific_settings.gecko.id, 'halon@halon.theme');
  const bad = join(dir, 'bad.release.json');
  writeFileSync(bad, JSON.stringify({ targets: { firefox: { name: 'x' } } }));
  res = run('build', '--sheet', halonSheet, '--target', 'qt', '--release', bad, '--out', join(dir, 'qt'));
  assert.equal(res.status, 1);
  assert.match(res.stderr, /bad\.release\.json: targets\.firefox\.name: the firefox target reads no release value name/);
  writeFileSync(bad, '{ not json');
  res = run('build', '--sheet', halonSheet, '--target', 'firefox', '--release', bad, '--out', join(dir, 'ff'));
  assert.equal(res.status, 1);
  assert.match(res.stderr, /bad\.release\.json: /);
});
