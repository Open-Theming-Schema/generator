// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet, loadSheet } from '../src/sheet.mjs';
import { makeSheet, sample, rgb } from './helpers.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('reads the name, the schemes and the default scheme', () => {
  const s = readSheet(sample());
  assert.equal(s.name, 'Test Style');
  assert.deepEqual(s.schemes, ['light', 'dark']);
  assert.equal(s.defaultScheme, 'light');
});

test('a scheme context overrides the base, and an alias follows the scheme being read', () => {
  const s = readSheet(sample());
  assert.deepEqual(s.get('light', 'surface.navigation').value, s.get('light', 'surface.secondary').value);
  assert.deepEqual(s.get('dark', 'surface.navigation').value, s.get('dark', 'surface.secondary').value);
  assert.notDeepEqual(s.get('light', 'surface.navigation').value, s.get('dark', 'surface.navigation').value);
});

test('exposes schema roles, vendor tokens and a style\'s own tokens by path', () => {
  const s = readSheet(sample());
  assert.equal(s.get('light', 'accent.default').type, 'color');
  assert.deepEqual(s.get('light', 'vendor.some-app.width'), { type: 'dimension', value: { value: 248, unit: 'px' } });
  assert.equal(s.get('dark', 'own-token').type, 'color');
  assert.equal(s.get('light', 'no.such.token'), undefined);
});

test('a token takes the $type of its nearest group, and its own $type wins', () => {
  const s = readSheet(sample());
  assert.equal(s.get('light', 'metrics.radius.small').type, 'dimension');
  assert.equal(s.get('light', 'metrics.duration.fast').type, 'duration');
  assert.equal(s.get('light', 'font.line-height.body').type, 'number');
  assert.deepEqual(s.get('light', 'font.monospace').value, ['monospace']);
});

test('refuses a sheet with no version marker', () => {
  const doc = sample();
  delete doc.sets.base.$extensions;
  assert.throws(() => readSheet(doc, 'x.otheme.json'), /x\.otheme\.json: no schema version marker/);
});

test('refuses a schema version it does not read', () => {
  assert.throws(() => readSheet(makeSheet({ version: '0.2' })), /written to schema "0\.2"; this generator reads schema 0\.1/);
});

test('an alias to a missing token is an error', () => {
  const doc = makeSheet({ base: { surface: { $type: 'color', root: { $value: '{surface.none}' } } } });
  assert.throws(() => readSheet(doc).tokens('light'), /surface\.root: alias target surface\.none does not exist/);
});

test('an alias cycle is an error', () => {
  const doc = makeSheet({
    base: { surface: { $type: 'color', a: { $value: '{surface.b}' }, b: { $value: '{surface.a}' } } },
  });
  assert.throws(() => readSheet(doc).tokens('light'), /alias cycle/);
});

test('an alias to a token of another type is an error', () => {
  const doc = makeSheet({
    base: {
      surface: { $type: 'color', root: { $value: '{metrics.x}' } },
      metrics: { $type: 'dimension', x: { $value: { value: 1, unit: 'px' } } },
    },
  });
  assert.throws(() => readSheet(doc).tokens('light'), /surface\.root \(color\) aliases metrics\.x \(dimension\)/);
});

test('a value that does not fit its type is an error naming the token', () => {
  const bad = (tree) => () => readSheet(makeSheet({ base: tree })).tokens('light');
  assert.throws(bad({ a: { $type: 'color', b: { $value: '#ffffff' } } }), /a\.b: not an srgb colour/);
  assert.throws(bad({ a: { $type: 'dimension', b: { $value: { value: 1, unit: 'em' } } } }), /a\.b: a dimension/);
  assert.throws(bad({ a: { $type: 'number', b: { $value: '1' } } }), /a\.b: a number/);
  assert.throws(bad({ a: { b: { $value: 1 } } }), /a\.b: has no \$type/);
  assert.throws(bad({ a: { $type: 'shadow', b: { $value: 1 } } }), /type shadow is not one this reader knows/);
  assert.throws(bad({ a: { $type: 'color', b: { $value: rgb('#ffffff', 2) } } }), /alpha/);
});

test('asking for a scheme the sheet does not have is an error', () => {
  assert.throws(() => readSheet(sample()).tokens('sepia'), /has no sepia scheme/);
});

test('reads the schema repository\'s example sheet and Halon\'s sheet (smoke test)', () => {
  const files = [
    ...readdirSync(join(fixtures, 'schema-examples')).filter((f) => f.endsWith('.otheme.json')).map((f) => join(fixtures, 'schema-examples', f)),
    join(fixtures, 'halon', 'halon.otheme.json'),
  ];
  for (const file of files) {
    const s = loadSheet(file);
    for (const scheme of s.schemes) {
      const tokens = s.tokens(scheme);
      assert.ok(tokens['surface.default'], `${file} ${scheme}: surface.default`);
      assert.equal(tokens['surface.default'].type, 'color');
    }
  }
});

test('a missing file is a plain error', () => {
  assert.throws(() => loadSheet('/no/such/sheet.otheme.json'), /no such file/);
});
