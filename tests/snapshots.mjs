// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// The snapshot cases: a fixture sheet, and the folder that holds what each target writes for it. Used by
// snapshot.test.mjs, which compares, and by update-snapshots.mjs, which rewrites the folders.

import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSheet } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget } from '../src/target.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export const targets = ['qt', 'steam', 'lightdm', 'trilium', 'lmms', 'firefox', 'vscode', 'tilix', 'base16', 'cinnamon', 'gtk'];

export const cases = [
  { name: 'halon', sheet: join(fixtures, 'halon', 'halon.otheme.json'), expected: join(fixtures, 'halon', 'expected') },
  {
    name: 'white-blue',
    sheet: join(fixtures, 'schema-examples', 'white-blue.otheme.json'),
    expected: join(fixtures, 'schema-examples', 'expected', 'white-blue'),
  },
];

// Every scheme of the case's sheet, built for one target: a list of { path, contents }.
export function build(c, target) {
  const sheet = loadSheet(c.sheet);
  return buildTarget(loadTarget(findTarget(target)), sheet, sheet.schemes);
}
