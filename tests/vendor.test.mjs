// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// A target's own vendor sub-group: `{{ vendor.<target>.<token> or <role> }}` reads the vendor token when the
// sheet gives it, and the role otherwise. The engine refuses any other read of the vendor group.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget, sheetView } from '../src/target.mjs';
import { parse, render, TemplateError } from '../src/template.mjs';
import { makeSheet, rgb } from './helpers.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

// A sheet with an accent and a visited link, and, when `vendor` is given, vendor tokens in base.
const sheetWith = (vendor) => {
  const light = { accent: { $type: 'color', default: { $value: rgb('#2563eb') }, visited: { $value: rgb('#7c3aed') } } };
  const dark = { accent: { $type: 'color', default: { $value: rgb('#60a5fa') } } };
  return readSheet(makeSheet({ base: vendor ? { vendor } : {}, light, dark }));
};
const execute = { demo: { 'badge-execute': { $type: 'color', $value: rgb('#123456') } } };

// Builds a target named demo with one template, and returns its output and what --explain would list.
function buildDemo(source, sheet) {
  const dir = mkdtempSync(join(tmpdir(), 'otheme-test-'));
  try {
    const manifest = { name: 'demo', description: 'A test target.', outputLicense: 'MIT', files: [{ template: 't.css', output: '{{ $scheme }}.css' }] };
    writeFileSync(join(dir, 'target.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, 't.css'), source);
    const view = sheetView(sheet);
    const files = buildTarget(loadTarget(dir), sheet, ['light', 'dark'], view);
    return { file: (p) => files.find((f) => f.path === p).contents, used: view.explain() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const from = (used) => Object.fromEntries(used.map((u) => [u.path, u.from]));

test('or: the vendor token when the sheet gives it, else the role resolved with its fallback', () => {
  const src = '{{ vendor.demo.badge-execute or accent.visited | hex }}\n';
  const given = buildDemo(src, sheetWith(execute));
  assert.equal(given.file('light.css'), '#123456\n');
  assert.equal(given.file('dark.css'), '#123456\n');
  assert.deepEqual(from(given.used), { 'vendor.demo.badge-execute': { light: 'sheet', dark: 'sheet' } });

  const absent = buildDemo(src, sheetWith());
  assert.equal(absent.file('light.css'), '#7c3aed\n');
  // The dark scheme gives no accent.visited: the role's own fallback, accent.default, is followed.
  assert.equal(absent.file('dark.css'), '#60a5fa\n');
  assert.deepEqual(from(absent.used), {
    'accent.visited': { light: 'sheet', dark: 'fallback accent.default' },
    'vendor.demo.badge-execute': { light: 'absent, accent.visited used instead', dark: 'absent, accent.visited used instead' },
  });
});

test('or works with in and light-dark', () => {
  const { file } = buildDemo('{{ vendor.demo.badge-execute or accent.visited | in dark }} {{ vendor.demo.badge-execute or accent.visited | light-dark }}\n', sheetWith());
  assert.equal(file('light.css'), '#60a5fa light-dark(#7c3aed, #60a5fa)\n');
});

test('or: the vendor token must have the role\'s type', () => {
  const vendor = { demo: { 'badge-execute': { $type: 'dimension', $value: { value: 4, unit: 'px' } } } };
  assert.throws(() => buildDemo('{{ vendor.demo.badge-execute or accent.visited }}\n', sheetWith(vendor)), /vendor\.demo\.badge-execute is a dimension, and accent\.visited, its fallback, a color/);
});

test('or is written <vendor token path> or <role path>', () => {
  const p = (src) => () => parse(src, 't.css');
  assert.throws(p('{{ accent.default or accent.visited }}'), (e) => e instanceof TemplateError && /the path before or must be a vendor token, not accent\.default/.test(e.message));
  assert.throws(p('{{ vendor.demo.a or vendor.demo.b }}'), /the path after or must be a schema role, not vendor\.demo\.b/);
  assert.throws(p('{{ vendor.demo.a or }}'), /or is written: <vendor token path> or <role path>/);
  assert.throws(p('{{ vendor.demo.a or accent.default or accent.visited }}'), /or is written/);
  assert.throws(p('{{ vendor.demo.a? or accent.default }}'), /or joins two token paths/);
  // Rendered with the reader's own sheet, outside a target, it reads the same way.
  assert.equal(render(parse('{{ vendor.demo.badge-execute or accent.visited }}', 't'), sheetWith(execute), 'light'), '#123456');
  assert.equal(render(parse('{{ vendor.demo.badge-execute or accent.visited }}', 't'), sheetWith(), 'light'), '#7c3aed');
});

test('a target reads only its own vendor sub-group, only with or, and only a schema role after it', () => {
  const sheet = sheetWith({ ...execute, 'other-app': { width: { $type: 'color', $value: rgb('#000000') } } });
  const refused = (src, pattern) => assert.throws(() => buildDemo(src, sheet), (e) => e instanceof TemplateError && pattern.test(e.message));
  refused('{{ vendor.other-app.width or accent.default }}', /demo\/t\.css:1: the target demo may read only its own vendor sub-group, vendor\.demo\., not vendor\.other-app\.width/);
  refused('{{ vendor.demo.badge-execute }}', /a vendor token needs a schema role to fall back to: write \{\{ vendor\.demo\.badge-execute or <role> \}\}/);
  refused('{{ vendor.other-app.width }}', /a vendor token needs a schema role to fall back to/);
  refused('{{ vendor.demo.badge-execute or own-token }}', /own-token is not a schema role; the path after or must be one/);
  refused('{{ accent.default | at 0.5 over vendor.demo.badge-execute }}', /at \.\.\. over reads a role, not the vendor token vendor\.demo\.badge-execute/);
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

test('trilium: the execute badge reads vendor.trilium.badge-execute when the sheet gives it', () => {
  const sheet = halonWithExecute();
  const view = sheetView(sheet);
  const css = buildTarget(loadTarget(findTarget('trilium')), sheet, ['light', 'dark'], view)[0].contents;
  assert.match(css, /^ {4}--theme-vendor-trilium-badge-execute: #b45309;$/m);
  assert.match(css, /^ {8}--theme-vendor-trilium-badge-execute: #fbbf24;$/m);
  assert.match(css, /--badge-execute-background-color: var\(--theme-vendor-trilium-badge-execute\) !important;/);
  const used = from(view.explain());
  assert.deepEqual(used['vendor.trilium.badge-execute'], { light: 'sheet', dark: 'sheet' });
  assert.equal(used['accent.visited'], undefined, 'accent.visited is not read when the vendor token is given');
});

test('trilium: without the vendor token, the execute badge reads accent.visited', () => {
  const sheet = readSheet(JSON.parse(readFileSync(join(fixtures, 'halon', 'halon.otheme.json'), 'utf8')), 'halon');
  const view = sheetView(sheet);
  const css = buildTarget(loadTarget(findTarget('trilium')), sheet, ['light', 'dark'], view)[0].contents;
  const visited = (scheme) => render(parse('{{ accent.visited }}', 't'), sheet, scheme);
  assert.match(css, new RegExp(`^ {4}--theme-vendor-trilium-badge-execute: ${visited('light')};$`, 'm'));
  assert.match(css, new RegExp(`^ {8}--theme-vendor-trilium-badge-execute: ${visited('dark')};$`, 'm'));
  const used = from(view.explain());
  assert.equal(used['vendor.trilium.badge-execute'].light, 'absent, accent.visited used instead');
  assert.equal(used['accent.visited'].light, 'sheet');
});
