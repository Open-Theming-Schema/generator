// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Rewrites the snapshots from what the generator writes now: node tests/update-snapshots.mjs
// Run it only when a change to the output is meant, and read the diff before committing it.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { cases, targets, build } from './snapshots.mjs';

for (const c of cases) {
  for (const target of c.targets ?? targets) {
    const dir = join(c.expected, target);
    const files = build(c, target);
    rmSync(dir, { recursive: true, force: true });
    for (const { path, contents } of files) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), contents);
    }
    console.log(`${c.name} ${target}: wrote ${files.length} files`);
  }
}
