// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// The snapshot cases: a fixture sheet, optionally a release file and the targets that read one, and the
// folder that holds what each target writes for it. Used by snapshot.test.mjs, which compares, and by
// update-snapshots.mjs, which rewrites the folders.

import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSheet } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget, sheetView } from '../src/target.mjs';
import { loadRelease } from '../src/release.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export const targets = ['qt', 'steam', 'lightdm', 'trilium', 'lmms', 'firefox', 'vscode', 'tilix', 'base16', 'cinnamon', 'gtk'];

export const cases = [
  { name: 'halon', sheet: join(fixtures, 'halon', 'halon.otheme.json'), expected: join(fixtures, 'halon', 'expected') },
  {
    name: 'white-blue',
    sheet: join(fixtures, 'schema-examples', 'white-blue.otheme.json'),
    expected: join(fixtures, 'schema-examples', 'expected', 'white-blue'),
  },
  {
    name: 'halon with its release file',
    sheet: join(fixtures, 'halon', 'halon.otheme.json'),
    release: join(fixtures, 'halon', 'halon.release.json'),
    targets: ['firefox', 'vscode', 'base16'],
    expected: join(fixtures, 'halon', 'expected-release'),
  },
];

// Every scheme of the case's sheet, built for one target: a list of { path, contents }.
export function build(c, target, schemes) {
  const sheet = loadSheet(c.sheet);
  const release = c.release ? loadRelease(c.release) : null;
  return buildTarget(loadTarget(findTarget(target)), sheet, schemes ?? sheet.schemes, sheetView(sheet), release);
}
