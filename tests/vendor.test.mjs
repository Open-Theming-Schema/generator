// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// A target's own vendor tokens: the manifest's `vendor` field declares each one with a $type and a fallback
// role, and a template reads it by its path, vendor.<target>.<key>. The engine resolves it as an optional
// role: the sheet's value, else the fallback, resolved the normal way. Any other read of the vendor group,
// or of a token that is not a schema role, is refused.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget, sheetView, TargetError } from '../src/target.mjs';
import { parse, render, TemplateError } from '../src/template.mjs';
import { makeSheet, rgb } from './helpers.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

// A sheet with an accent and, in the light scheme only, a visited link; `base` adds tokens to base.
const sheetWith = (base = {}) => {
  const light = { accent: { $type: 'color', default: { $value: rgb('#2563eb') }, visited: { $value: rgb('#7c3aed') } } };
  const dark = { accent: { $type: 'color', default: { $value: rgb('#60a5fa') } } };
  return readSheet(makeSheet({ base, light, dark }));
};
const execute = { vendor: { demo: { 'badge-execute': { $type: 'color', $value: rgb('#123456') } } } };
const DECLARED = { 'badge-execute': { $type: 'color', fallback: 'accent.visited', description: 'A test badge.' } };

// A target folder named demo, with the given vendor field (none when undefined) and one template.
function demo(source, vendor = DECLARED) {
  const dir = mkdtempSync(join(tmpdir(), 'otheme-test-'));
  const manifest = { name: 'demo', description: 'A test target.', outputLicense: 'MIT', files: [{ template: 't.css', output: '{{ $scheme }}.css' }] };
  if (vendor !== null) manifest.vendor = vendor;
  writeFileSync(join(dir, 'target.json'), JSON.stringify(manifest));
  writeFileSync(join(dir, 't.css'), source);
  return dir;
}
// Builds the demo target, and returns its output and what --explain would list.
function buildDemo(source, sheet, vendor) {
  const dir = demo(source, vendor);
  try {
    const view = sheetView(sheet);
    const files = buildTarget(loadTarget(dir), sheet, ['light', 'dark'], view);
    return { file: (p) => files.find((f) => f.path === p).contents, used: view.explain() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const from = (used) => Object.fromEntries(used.map((u) => [u.path, u.from]));

test('a declared vendor token: the sheet\'s value, else its fallback role resolved with the role\'s own fallback', () => {
  const src = '{{ vendor.demo.badge-execute | hex }}\n';
  const given = buildDemo(src, sheetWith(execute));
  assert.equal(given.file('light.css'), '#123456\n');
  assert.equal(given.file('dark.css'), '#123456\n');
  assert.deepEqual(from(given.used), { 'vendor.demo.badge-execute': { light: 'sheet', dark: 'sheet' } });
  assert.equal(given.used[0].vendor, true);
  assert.equal(given.used[0].role, false);

  const absent = buildDemo(src, sheetWith());
  assert.equal(absent.file('light.css'), '#7c3aed\n');
  // The dark scheme gives no accent.visited: the role's own fallback, accent.default, is followed.
  assert.equal(absent.file('dark.css'), '#60a5fa\n');
  assert.deepEqual(from(absent.used), { 'vendor.demo.badge-execute': { light: 'fallback accent.visited', dark: 'fallback accent.default' } });
});

test('a declared vendor token works with in and light-dark', () => {
  const { file } = buildDemo('{{ vendor.demo.badge-execute | in dark }} {{ vendor.demo.badge-execute | light-dark }}\n', sheetWith());
  assert.equal(file('light.css'), '#60a5fa light-dark(#7c3aed, #60a5fa)\n');
});

test('a sheet\'s vendor value of another type than the declared one is an error', () => {
  const base = { vendor: { demo: { 'badge-execute': { $type: 'dimension', $value: { value: 4, unit: 'px' } } } } };
  assert.throws(() => buildDemo('{{ vendor.demo.badge-execute }}\n', sheetWith(base)), /vendor\.demo\.badge-execute is a dimension in the sheet, and the target declares it a color/);
});

test('the manifest\'s vendor field: each token has a $type, a fallback that is a schema role of that type, and a description', () => {
  const refused = (vendor, pattern) => {
    const dir = demo('x\n', vendor);
    try {
      assert.throws(() => loadTarget(dir), (e) => e instanceof TargetError && pattern.test(e.message));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  refused([], /vendor must be an object/);
  refused({ a: { $type: 'color', description: 'x' } }, /vendor\.a: fallback is required/);
  refused({ a: { fallback: 'accent.visited', description: 'x' } }, /vendor\.a: \$type is required/);
  refused({ a: { $type: 'color', fallback: 'accent.visited' } }, /vendor\.a: description is required/);
  refused({ a: { $type: 'color', fallback: 'accent.nope', description: 'x' } }, /vendor\.a: its fallback accent\.nope is not a role of schema 0\.1/);
  refused({ a: { $type: 'dimension', fallback: 'accent.visited', description: 'x' } }, /vendor\.a is a dimension, and its fallback accent\.visited a color/);
  refused({ a: { $type: 'color', fallback: 'accent.visited', description: 'x', $value: 1 } }, /vendor\.a: unknown field \$value/);
  refused({ 'a b': { $type: 'color', fallback: 'accent.visited', description: 'x' } }, /a b is not a token name/);
  const dir = demo('x\n');
  try {
    assert.deepEqual(loadTarget(dir).vendor, { 'vendor.demo.badge-execute': { type: 'color', fallback: 'accent.visited', description: 'A test badge.' } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a target reads only schema roles and the vendor tokens its own manifest declares', () => {
  const sheet = sheetWith({
    vendor: { ...execute.vendor, 'other-app': { width: { $type: 'color', $value: rgb('#000000') } } },
    'own-token': { $type: 'color', $value: rgb('#7c3aed') },
  });
  const refused = (src, pattern, vendor) =>
    assert.throws(() => buildDemo(src, sheet, vendor), (e) => e instanceof TemplateError && pattern.test(e.message));
  refused('{{ vendor.other-app.width }}', /demo\/t\.css:1: vendor\.other-app\.width is not a vendor token the demo target's manifest declares/);
  refused('{{ vendor.demo.other }}', /vendor\.demo\.other is not a vendor token the demo target's manifest declares/);
  refused('{{ own-token }}', /own-token is not a schema role; a target reads schema roles and the vendor tokens its manifest declares/);
  // A declared vendor token is not a background for at ... over: that is a schema role.
  refused('{{ accent.default | at 0.5 over vendor.demo.badge-execute }}', /at \.\.\. over reads a schema role, not vendor\.demo\.badge-execute/);
  // Without a vendor field, a target declares no vendor token.
  refused('{{ vendor.demo.badge-execute }}', /vendor\.demo\.badge-execute is not a vendor token the demo target's manifest declares/, null);
});

test('the or form is gone', () => {
  assert.throws(() => parse('{{ vendor.demo.badge-execute or accent.visited }}', 't'), /is not a token path or a variable/);
});

// The Halon fixture with vendor.trilium.badge-execute set in each scheme.
function halonWithExecute() {
  const doc = JSON.parse(readFileSync(join(fixtures, 'halon', 'halon.otheme.json'), 'utf8'));
  const set = (ctx, hex) => {
    const part = doc.modifiers.scheme.contexts[ctx][0];
    part.vendor = { trilium: { 'badge-execute': { $type: 'color', $value: rgb(hex) } } };
  };
  set('light', '#b45309');
  set('dark', '#fbbf24');
  return readSheet(doc, 'halon with vendor.trilium.badge-execute');
}

test('trilium: its manifest declares vendor.trilium.badge-execute, falling back to accent.visited', () => {
  assert.equal(loadTarget(findTarget('trilium')).vendor['vendor.trilium.badge-execute'].fallback, 'accent.visited');
});

test('trilium: the execute badge reads vendor.trilium.badge-execute when the sheet gives it', () => {
  const sheet = halonWithExecute();
  const view = sheetView(sheet);
  const css = buildTarget(loadTarget(findTarget('trilium')), sheet, ['light', 'dark'], view)[0].contents;
  assert.match(css, /^ {4}--theme-vendor-trilium-badge-execute: #b45309;$/m);
  assert.match(css, /^ {8}--theme-vendor-trilium-badge-execute: #fbbf24;$/m);
  assert.match(css, /--badge-execute-background-color: var\(--theme-vendor-trilium-badge-execute\) !important;/);
  assert.deepEqual(from(view.explain())['vendor.trilium.badge-execute'], { light: 'sheet', dark: 'sheet' });
});

test('trilium: without the vendor token, the execute badge reads accent.visited', () => {
  const sheet = readSheet(JSON.parse(readFileSync(join(fixtures, 'halon', 'halon.otheme.json'), 'utf8')), 'halon');
  const view = sheetView(sheet);
  const css = buildTarget(loadTarget(findTarget('trilium')), sheet, ['light', 'dark'], view)[0].contents;
  const visited = (scheme) => render(parse('{{ accent.visited }}', 't'), sheet, scheme);
  assert.match(css, new RegExp(`^ {4}--theme-vendor-trilium-badge-execute: ${visited('light')};$`, 'm'));
  assert.match(css, new RegExp(`^ {8}--theme-vendor-trilium-badge-execute: ${visited('dark')};$`, 'm'));
  assert.deepEqual(from(view.explain())['vendor.trilium.badge-execute'], { light: 'fallback accent.visited', dark: 'fallback accent.visited' });
});
