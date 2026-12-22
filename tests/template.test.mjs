// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSheet } from '../src/sheet.mjs';
import { parse, render, TemplateError } from '../src/template.mjs';
import { makeSheet, sample, rgb } from './helpers.mjs';

const sheet = readSheet(sample());
const r = (src, scheme = 'light', s = sheet) => render(parse(src, 't.css'), s, scheme);
const fails = (src, pattern, scheme = 'light') => assert.throws(() => r(src, scheme), (e) => e instanceof TemplateError && pattern.test(e.message));

test('default text forms', () => {
  assert.equal(r('{{ surface.default }}'), '#ffffff');
  assert.equal(r('{{ accent.focus-ring }}'), 'rgba(37, 99, 235, 0.15)');
  assert.equal(r('{{ metrics.radius.small }}'), '4px');
  assert.equal(r('{{ metrics.duration.fast }}'), '120ms');
  assert.equal(r('{{ font.line-height.body }}'), '1.55');
  assert.equal(r('{{ font.interface }}'), '"Noto Sans", sans-serif');
  assert.equal(r('{{ font.monospace }}'), 'monospace');
  assert.equal(r('{{ vendor.some-app.width }}'), '248px');
  assert.equal(r('{{ own-token }}'), '#7c3aed');
});

test('an alias resolves in the scheme being written', () => {
  assert.equal(r('{{ surface.navigation }}', 'light'), '#f1f5f9');
  assert.equal(r('{{ surface.navigation }}', 'dark'), '#060b14');
});

test('variables', () => {
  assert.equal(r('{{ $style }}/{{ $scheme }}', 'dark'), 'Test Style/dark');
});

test('filter hex', () => {
  assert.equal(r('{{ accent.default | hex }}'), '#2563eb');
  assert.equal(r('{{ accent.focus-ring | hex }}'), '#2563eb26');
  // The opacity multiplies the colour's own alpha; a colour left opaque stays #rrggbb.
  assert.equal(r('{{ accent.default | hex 0.85 }}'), '#2563ebd9');
  assert.equal(r('{{ accent.default | hex 1 }}'), '#2563eb');
  assert.equal(r('{{ accent.focus-ring | hex 0.5 }}'), '#2563eb13');
  fails('{{ accent.default | hex 2 }}', /filter hex needs an opacity from 0 to 1/);
  fails('{{ accent.default | hex 0.5 0.5 }}', /filter hex takes at most one opacity/);
});

test('filter rgba', () => {
  assert.equal(r('{{ accent.default | rgba }}'), 'rgba(37, 99, 235, 1.00)');
  assert.equal(r('{{ accent.default | rgba 0.85 }}'), 'rgba(37, 99, 235, 0.85)');
  assert.equal(r('{{ accent.focus-ring | rgba 0.5 }}'), 'rgba(37, 99, 235, 0.07)');
});

test('filter rgba-byte', () => {
  assert.equal(r('{{ accent.default | rgba-byte }}'), 'rgba(37, 99, 235, 255)');
  assert.equal(r('{{ accent.default | rgba-byte 0.6 }}'), 'rgba(37, 99, 235, 153)');
  assert.equal(r('{{ accent.focus-ring | rgba-byte }}'), 'rgba(37, 99, 235, 38)');
  assert.equal(r('{{ accent.focus-ring | rgba-byte 0.5 }}'), 'rgba(37, 99, 235, 19)');
  fails('{{ accent.default | rgba-byte 2 }}', /filter rgba-byte needs an opacity from 0 to 1/);
  fails('{{ metrics.radius.small | rgba-byte }}', /filter rgba-byte takes a colour, not a dimension/);
});

test('filter argb', () => {
  assert.equal(r('{{ accent.default | argb }}'), '#ff2563eb');
  assert.equal(r('{{ accent.default | argb 0.3 }}'), '#4d2563eb');
});

test('filter upper', () => {
  assert.equal(r('{{ accent.default | hex | upper }}'), '#2563EB');
  assert.equal(r('{{ $scheme | upper }}', 'dark'), 'DARK');
  fails('{{ accent.default | upper x }}', /filter upper takes no arguments/);
});

test('filter value', () => {
  assert.equal(r('{{ metrics.radius.small | value }}'), '4');
  assert.equal(r('{{ metrics.duration.fast | value }}'), '120');
  assert.equal(r('{{ font.line-height.body | value }}'), '1.55');
});

test('filter at ... over', () => {
  // (37, 99, 235) at half over (241, 245, 249): (139, 172, 242).
  assert.equal(r('{{ accent.default | at 0.5 over surface.secondary }}'), '#8bacf2');
  assert.equal(r('{{ accent.default | at 1 over surface.secondary }}'), '#2563eb');
  assert.equal(r('{{ accent.default | at 0 over surface.secondary }}'), '#f1f5f9');
  // A translucent colour is drawn at its own alpha times the opacity.
  assert.equal(r('{{ accent.focus-ring | at 1 over surface.default }}'), '#dee8fc');
  // It chains: the result is a colour.
  assert.equal(r('{{ accent.default | at 0.5 over surface.secondary | argb }}'), '#ff8bacf2');
});

test('filter light-dark', () => {
  assert.equal(r('{{ accent.default | light-dark }}', null), 'light-dark(#2563eb, #60a5fa)');
  assert.equal(r('{{ own-token | light-dark }}', null), '#7c3aed');
  assert.equal(r('{{ accent.default | rgba 0.5 | light-dark }}', null), 'light-dark(rgba(37, 99, 235, 0.50), rgba(96, 165, 250, 0.50))');
});

test('filter in', () => {
  assert.equal(r('{{ surface.default | in dark }}', null), '#16213a');
  assert.equal(r('{{ surface.default | in dark }}', 'light'), '#16213a');
  assert.equal(r('{{ surface.default | in light }}', 'dark'), '#ffffff');
  // An alias, and the path an at filter names, resolve in the named scheme too.
  assert.equal(r('{{ surface.navigation | in dark }}', null), '#060b14');
  assert.equal(r('{{ accent.default | in dark | at 0.5 over surface.default }}', null), r('{{ accent.default | at 0.5 over surface.default }}', 'dark'));
});

test('filter alpha', () => {
  assert.equal(r('{{ accent.focus-ring | alpha }}'), '0.15');
  assert.equal(r('{{ accent.focus-ring | alpha }}', 'dark'), '0.28');
  assert.equal(r('{{ accent.default | alpha }}'), '1.00');
});

test('filter uri', () => {
  assert.equal(r('{{ accent.default | hex | uri }}'), '%232563eb');
  assert.equal(r('{{ accent.focus-ring | uri }}'), 'rgba(37%2C%2099%2C%20235%2C%200.15)');
  assert.equal(r('{{ metrics.radius.small | uri }}'), '4px');
});

test('a file written once reads plain tokens in the default scheme', () => {
  assert.equal(r('{{ surface.default }}', null), '#ffffff');
});

test('scheme blocks', () => {
  const src = 'a{{#scheme light}}L{{/scheme}}{{#scheme dark}}D{{ surface.default }}{{/scheme}}b';
  assert.equal(r(src, 'light'), 'aLb');
  assert.equal(r(src, 'dark'), 'aD#16213ab');
  // A block for a scheme the sheet does not have is left out.
  assert.equal(r('a{{#scheme sepia}}S{{/scheme}}b', 'light'), 'ab');
  const doc = makeSheet({ light: { a: { $type: 'color', b: { $value: rgb('#000000') } } } });
  delete doc.modifiers.scheme.contexts.dark;
  assert.equal(r('x{{#scheme dark}}-Dark{{/scheme}}', 'light', readSheet(doc)), 'x');
});

test('comments write nothing, and a line of only comments is dropped', () => {
  assert.equal(r('{{! SPDX-License-Identifier: MIT }}\nbody\n'), 'body\n');
  assert.equal(r('a {{! note }}b\n'), 'a b\n');
  assert.equal(r('x\n  {{! one }} {{! two }}\ny'), 'x\ny');
});

test('errors name the template, the line and the placeholder', () => {
  fails('ok\n{{ no.such.token }}', /^t\.css:2: unknown token path no\.such\.token, in \{\{ no\.such\.token \}\}$/);
  fails('\n\n{{ accent.default | shout }}', /^t\.css:3: unknown filter shout, in \{\{ accent\.default \| shout \}\}$/);
  fails('{{ accent.default | at 0.5 surface.default }}', /t\.css:1: filter at is written: at <opacity> over <token path>/);
  fails('{{ accent.default | at 2 over surface.default }}', /needs an opacity from 0 to 1/);
  fails('{{ accent.default | at 0.5 over accent.focus-ring }}', /background must be opaque/);
  fails('{{ accent.default | at 0.5 over metrics.radius.small }}', /is a dimension, not a colour/);
  fails('{{ accent.default | at 0.5 over no.such }}', /unknown token path no\.such/);
  fails('{{ metrics.radius.small | hex }}', /filter hex takes a colour, not a dimension/);
  fails('{{ accent.default | value }}', /filter value takes a dimension, duration or number, not a color/);
  fails('{{ metrics.radius.small | value 2 }}', /filter value takes no arguments/);
  fails('{{ accent.default | rgba 0.5 0.5 }}', /at most one opacity/);
  fails('{{ accent.default | light-dark | hex }}', /light-dark must be the last filter/);
  fails('{{ accent.default | hex | in dark }}', /in must be the first filter/);
  fails('{{ accent.default | in dark | light-dark }}', /in and light-dark cannot be used together/);
  fails('{{ accent.default | in }}', /filter in is written: in <scheme>/);
  fails('{{ accent.default | in sepia }}', /the sheet has no sepia scheme/);
  fails('{{ $style | in dark }}', /in reads a token path, not a variable/);
  fails('{{ metrics.radius.small | alpha }}', /filter alpha takes a colour, not a dimension/);
  fails('{{ accent.default | uri x }}', /filter uri takes no arguments/);
  fails('{{ }}', /the placeholder is empty/);
  fails('{{ accent.default | }}', /a filter is empty/);
  fails('{{ not a path }}', /is not a token path or a variable/);
  fails('{{ $nope }}', /is not a token path or a variable/);
  fails('{{ $scheme }}', /\$scheme is not set/, null);
  fails('x {{ accent.default', /t\.css:1: a placeholder opens with \{\{ and never closes/);
  fails('{{#scheme dark}}x', /never closed/);
  fails('x{{/scheme}}', /with no \{\{#scheme\}\} before it/);
  fails('{{#scheme dark}}{{#scheme light}}{{/scheme}}{{/scheme}}', /do not nest/);
  fails('{{#scheme}}x{{/scheme}}', /needs a scheme name/);
  fails('{{#each x}}{{/each}}', /unknown block/);
  fails('{{#scheme dark}}x{{/scheme}}', /a scheme block needs a file written per scheme/, null);
});

test('light-dark needs both schemes', () => {
  const doc = makeSheet({ light: { a: { $type: 'color', b: { $value: rgb('#000000') } } } });
  delete doc.modifiers.scheme.contexts.dark;
  assert.throws(() => r('{{ a.b | light-dark }}', null, readSheet(doc)), /light-dark needs a dark scheme/);
});
