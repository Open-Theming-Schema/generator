#!/usr/bin/env node
// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// otheme build --sheet <file.otheme.json> --target <name or folder> --scheme <light|dark|all> --out <dir>
//              [--release <file>] [--check] [--explain]

import { parseArgs } from 'node:util';
import { loadSheet, SheetError } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget, sheetView, writeFiles, checkFiles, TargetError, TemplateError } from '../src/target.mjs';
import { loadRelease, ReleaseError } from '../src/release.mjs';

const USAGE = `Usage:
  otheme build --sheet <file.otheme.json> --target <name or folder> --out <dir>
               [--scheme light|dark|all] [--release <file>] [--check] [--explain]

  --sheet   the token sheet to read
  --target  a target name under templates/ (such as qt or lightdm), or the path to a target folder
  --scheme  the scheme to write; all (the default) writes every scheme the sheet has
  --out     the folder to write into
  --release a release file: the style's author, description, licence, and per target values such
            as an add-on id and version; without it, each target writes generic values
  --check   write nothing; fail if a file in --out differs from what would be written
  --explain also list each token the target used, and where its value came from: the sheet,
            a fallback role, the generator's shared default, or absent (its line left out)`;

export function main(argv) {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        sheet: { type: 'string' },
        target: { type: 'string' },
        scheme: { type: 'string', default: 'all' },
        out: { type: 'string' },
        release: { type: 'string' },
        check: { type: 'boolean', default: false },
        explain: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (e) {
    return fail(`${e.message}\n\n${USAGE}`);
  }
  const { values, positionals } = args;
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (positionals.length !== 1 || positionals[0] !== 'build') return fail(USAGE);
  for (const k of ['sheet', 'target', 'out']) if (!values[k]) return fail(`--${k} is required\n\n${USAGE}`);
  if (!['light', 'dark', 'all'].includes(values.scheme)) return fail(`--scheme must be light, dark or all\n\n${USAGE}`);

  try {
    const sheet = loadSheet(values.sheet);
    const target = loadTarget(findTarget(values.target));
    const schemes = values.scheme === 'all' ? sheet.schemes : [values.scheme];
    const release = values.release ? loadRelease(values.release) : null;
    const view = sheetView(sheet);
    const files = buildTarget(target, sheet, schemes, view, release);
    if (values.explain) console.log(explainText(target.name, view.explain()));
    if (values.check) {
      const stale = checkFiles(values.out, files);
      for (const s of stale) console.error(`${s.path}: ${s.why}`);
      if (stale.length) return fail(`${stale.length} of ${files.length} files in ${values.out} are not what ${target.name} writes`);
      console.log(`${target.name}: ${files.length} files in ${values.out} are up to date`);
      return 0;
    }
    writeFiles(values.out, files);
    console.log(`${target.name}: wrote ${files.length} files to ${values.out}`);
    return 0;
  } catch (e) {
    if (e instanceof SheetError || e instanceof TargetError || e instanceof TemplateError || e instanceof ReleaseError) return fail(e.message);
    throw e;
  }
}

// One line per token: its path and where its value came from, per scheme when the schemes differ.
// PROVISIONAL: the option's name and this format.
export function explainText(name, used) {
  const width = Math.max(...used.map((u) => u.path.length));
  const lines = used.map(({ path, role, vendor, from }) => {
    const hows = [...new Set(Object.values(from))];
    const how = hows.length === 1 ? hows[0] : Object.entries(from).map(([s, h]) => `${s}: ${h}`).join('; ');
    const kind = role ? '' : vendor ? ' (a vendor token the target declares)' : ' (not a schema role)';
    return `  ${path.padEnd(width)}  ${how}${kind}`;
  });
  return [`${name}: the tokens it used, and where each value came from`, ...lines].join('\n');
}

function fail(message) {
  console.error(`otheme: ${message}`);
  return 1;
}

process.exitCode = main(process.argv.slice(2));
