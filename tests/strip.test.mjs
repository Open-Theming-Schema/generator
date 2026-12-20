// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// The maintainers' tool that makes a target's stripped stock sheet, run on made-up stock sheets with the
// cinnamon and gtk targets' rules.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { strip, strippedFile, colourLiterals } from '../tools/strip-stock-css.mjs';
import { parse, render } from '../src/template.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rulesFile = join(root, 'templates', 'cinnamon', 'stock', 'strip.json');
const rules = JSON.parse(readFileSync(rulesFile, 'utf8'));

const STOCK = `stage {
  color: white; }

.panel {
  background-color: rgba(0, 0, 0, 0.8);
  border: 2px solid #333337;
  border-top: none;
  border-bottom: solid red;
  border-radius: 8px;
  padding: 6px 9px;
  box-shadow: inset 0 0 0 1px #3584e4;
  text-shadow: 0 1px black; }

.menu {
  background: #222226 url("menu.svg") no-repeat;
  -arrow-background-color: #2e2e33;
  -arrow-border-width: 1px;
  -arrow-border-color: #464649;
  -arrow-base: 24px; }

.osd { background: rgba(0, 0, 0, 0.5); color: #ffffff; spacing: 8px }

.slider {
  -slider-height: 4px;
  -slider-background-color: #1f1f23;
  -slider-active-background-color: #3584e4;
  -barlevel-overdrive-color: #c01c28;
  caret-color: white;
  selected-color: black;
  selection-background-color: #3584e4;
  -st-progress-color: #3584e4;
  -pie-border-color: #fff;
  icon-shadow: 0 1px black;
  background-gradient-start: #111;
  background-gradient-end: #222;
  background-gradient-direction: vertical; }
`;

test('strip: no colour property and no colour value survives; the geometry does', () => {
  const out = strip(STOCK, rules);
  for (const prop of rules.remove) {
    assert.doesNotMatch(out, new RegExp(`(?<![-\\w])${prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`), prop);
  }
  assert.doesNotMatch(out, /#[0-9a-f]{3,8}\b|rgba?\(|\b(white|black|red)\b/i);
  for (const kept of ['border-radius: 8px;', 'padding: 6px 9px;', '-arrow-border-width: 1px;', '-arrow-base: 24px;', 'spacing: 8px', '-slider-height: 4px;']) {
    assert.ok(out.includes(kept), kept);
  }
  // Border shorthands keep their width, or none; one with no width gets 1px.
  assert.ok(out.includes('border: 2px solid transparent;'));
  assert.ok(out.includes('border-top: none;'));
  assert.ok(out.includes('border-bottom: 1px solid transparent;'));
  // The background shorthand keeps only its image, or goes.
  assert.ok(out.includes('background-image: url("menu.svg");'));
  assert.doesNotMatch(out, /(?<![-\w])background\s*:/);
  // Every selector is still there.
  for (const selector of ['stage {', '.panel {', '.menu {', '.osd {', '.slider {']) assert.ok(out.includes(selector), selector);
});

test('strip: the file opens with template comments naming the program, version and licence, which write nothing', () => {
  const file = strippedFile(STOCK, rules, '9.9.9');
  assert.match(file, /^\{\{! Cinnamon 9\.9\.9, share\/cinnamon\/theme\/cinnamon\.css,/);
  assert.match(file, /\{\{! SPDX-License-Identifier: GPL-2\.0-or-later \}\}\n/);
  assert.equal(render(parse(file, 'stock.css'), null, 'light'), strip(STOCK, rules));
  assert.throws(() => strippedFile('a { b: {{ c }} }', rules, '1'), /holds \{\{ or \}\}/);
});

test('strip: the command writes the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'otheme-strip-'));
  try {
    writeFileSync(join(dir, 'stock.css'), STOCK);
    const out = join(dir, 'out.css');
    execFileSync(process.execPath, [join(root, 'tools', 'strip-stock-css.mjs'), '--rules', rulesFile, '--version', '9.9.9', '--out', out, join(dir, 'stock.css')]);
    assert.equal(readFileSync(out, 'utf8'), strippedFile(STOCK, rules, '9.9.9'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const gtkRulesFile = join(root, 'templates', 'gtk', 'stock', 'strip.json');
const gtkRules = JSON.parse(readFileSync(gtkRulesFile, 'utf8'));

const GTK = `/* Base States: #ffffff */
@define-color theme_bg_color #f6f5f4;
* { padding: 0; -GtkTextView-error-underline-color: #cc0000; outline-color: alpha(currentColor,0.3); outline-style: dashed; outline-offset: -3px; outline-width: 1px; -gtk-secondary-caret-color: #3584e4; }

.background { color: #2e3436; background-color: #f6f5f4; }

button { min-height: 24px; border: 1px solid #cdc7c2; border-top-color: #000; border-radius: 5px; background-image: linear-gradient(to top, #edebe9 2px, #f6f5f4); box-shadow: inset 0 1px white; }

.osd button.color { padding: 4px; }

check { -gtk-icon-source: none; background-image: -gtk-icontheme("object-select-symbolic"); }

switch slider { background: -gtk-icontheme("pan-down-symbolic") no-repeat; min-width: 24px; }

radio { -gtk-icon-source: url("assets/radio-checked.png"); }

.osd { background: rgba(0, 0, 0, 0.5); filter: opacity(0.5); }

entry:focus { outline: 1px solid #3584e4; }

notebook { border-image: none; border-image-slice: 1; text-shadow: 0 1px black; -gtk-icon-shadow: none; }
`;

test('strip, gtk rules: comments, @define-color, paint and painted images go; geometry, icon theme images and selectors stay', () => {
  const out = strip(GTK, gtkRules);
  assert.deepEqual(colourLiterals(out), []);
  assert.doesNotMatch(out, /\/\*|@define-color|linear-gradient|assets\/|filter|outline-(width|offset|color)|border-image|text-shadow|-gtk-icon-shadow/);
  for (const kept of [
    'padding: 0;',
    'outline-style: dashed;',
    'min-height: 24px;',
    'border: 1px solid transparent;',
    'border-radius: 5px;',
    '.osd button.color { padding: 4px; }',
    'background-image: -gtk-icontheme("object-select-symbolic");',
    'min-width: 24px;',
    'outline: 1px solid;',
  ]) {
    assert.ok(out.includes(kept), kept);
  }
  // The background shorthand keeps its icon theme image, with its semicolon, and goes when it paints.
  assert.ok(out.includes('switch slider { background-image: -gtk-icontheme("pan-down-symbolic"); min-width'));
  assert.match(out, /\.osd \{\s+\}/);
});

test('strip: a colour literal that survives the rules fails the tool, naming the value', () => {
  assert.deepEqual(colourLiterals('a { border-image: #fff; }\nb#abc { padding: 1px; }'), [': #fff']);
  assert.deepEqual(colourLiterals('colorswatch#add-color-button { border-radius: 5px; }'), []);
  assert.throws(() => strippedFile('a { -foo-colour: rgba(0, 0, 0, 0.5); }', gtkRules, '1'), /a colour literal survived stripping:\n {2}: rgba\(0, 0, 0, 0\.5\)/);
});

test('strip: --file names the file in the header in place of the rules\' file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'otheme-strip-'));
  try {
    writeFileSync(join(dir, 'stock.css'), GTK);
    const out = join(dir, 'out.css');
    execFileSync(process.execPath, [join(root, 'tools', 'strip-stock-css.mjs'), '--rules', gtkRulesFile, '--version', '9.9.9', '--file', 'resource /x/gtk.css', '--out', out, join(dir, 'stock.css')]);
    const file = readFileSync(out, 'utf8');
    assert.match(file, /^\{\{! GTK 9\.9\.9, resource \/x\/gtk\.css, with/);
    assert.match(file, /\{\{! SPDX-License-Identifier: LGPL-2\.1-or-later \}\}\n/);
    assert.equal(file, strippedFile(GTK, gtkRules, '9.9.9', 'resource /x/gtk.css'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
