// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// The acceptance test: for Halon's sheet, each target writes what Halon's own build wrote, byte for byte,
// except the banner lines listed in fixtures/halon/exceptions.json. See fixtures/halon/README.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSheet } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget } from '../src/target.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'halon');
const sheet = loadSheet(join(fixtures, 'halon.otheme.json'));
const exceptions = JSON.parse(readFileSync(join(fixtures, 'exceptions.json'), 'utf8'));

const listFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(dir, join(d.parentPath, d.name)))
    .sort();

for (const name of ['qt', 'steam']) {
  test(`${name}: equal to Halon's build, both schemes`, async (t) => {
    const expectedDir = join(fixtures, 'expected', name);
    const built = buildTarget(loadTarget(findTarget(name)), sheet, ['light', 'dark']);
    assert.deepEqual(built.map((f) => f.path).sort(), listFiles(expectedDir), 'the files written');
    for (const { path, contents } of built) {
      await t.test(path, () => {
        const expected = readFileSync(join(expectedDir, path), 'utf8');
        const skip = exceptions[`${name}/${path}`];
        if (!skip) return assert.equal(contents, expected);
        const got = contents.split('\n');
        const want = expected.split('\n');
        assert.equal(got.length, want.length, 'line count');
        for (let i = 0; i < want.length; i++) {
          if (!skip.includes(i + 1)) assert.equal(got[i], want[i], `line ${i + 1}`);
        }
      });
    }
  });

  test(`${name}: one scheme writes that scheme's files and the shared ones`, () => {
    const target = loadTarget(findTarget(name));
    const all = buildTarget(target, sheet, ['light', 'dark']);
    for (const scheme of ['light', 'dark']) {
      for (const f of buildTarget(target, sheet, [scheme])) {
        assert.equal(f.contents, all.find((a) => a.path === f.path).contents, `${scheme}: ${f.path}`);
      }
    }
  });
}

test('every exception names a file the targets write', () => {
  for (const key of Object.keys(exceptions)) {
    const [name, ...rest] = key.split('/');
    const built = buildTarget(loadTarget(findTarget(name)), sheet, sheet.schemes);
    assert.ok(built.some((f) => f.path === rest.join('/')), key);
  }
});
