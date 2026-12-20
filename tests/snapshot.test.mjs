// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Snapshot tests: for each fixture sheet, each target writes exactly the files kept under the fixture's
// expected/ folder. A change to the output fails here until the snapshots are rewritten on purpose with
// node tests/update-snapshots.mjs. See fixtures/halon/README.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { loadSheet } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget } from '../src/target.mjs';
import { cases, targets, build } from './snapshots.mjs';

const listFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(dir, join(d.parentPath, d.name)))
    .sort();

const hint = 'if the change is meant, run node tests/update-snapshots.mjs';

for (const c of cases) {
  for (const name of targets) {
    test(`${c.name} ${name}: equal to the snapshot`, async (t) => {
      const expectedDir = join(c.expected, name);
      const built = build(c, name);
      assert.deepEqual(built.map((f) => f.path).sort(), listFiles(expectedDir), `the files written; ${hint}`);
      for (const { path, contents } of built) {
        await t.test(path, () => {
          assert.equal(contents, readFileSync(join(expectedDir, path), 'utf8'), hint);
        });
      }
    });

    test(`${c.name} ${name}: one scheme writes that scheme's files and the shared ones`, () => {
      const sheet = loadSheet(c.sheet);
      const target = loadTarget(findTarget(name));
      const all = buildTarget(target, sheet, sheet.schemes);
      for (const scheme of sheet.schemes) {
        for (const f of buildTarget(target, sheet, [scheme])) {
          assert.equal(f.contents, all.find((a) => a.path === f.path).contents, `${scheme}: ${f.path}`);
        }
      }
    });
  }
}
