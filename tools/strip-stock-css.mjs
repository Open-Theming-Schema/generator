#!/usr/bin/env node
// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// A maintainers' tool, not part of the engine: makes a target's stripped stock sheet from a program's own
// stock style sheet. It takes the paint out (colours, shadows, gradients) and keeps the geometry (selectors,
// sizes, paddings, radii, image names), and writes the result with a header naming the program, its version
// and its licence. Re-run it when the program changes its sheet, and commit the result in the target folder.
//
//   node tools/strip-stock-css.mjs --rules <rules.json> --version <program version> --out <file> <stock.css>
//
// The rules file says what to strip, so one tool serves every program; see templates/cinnamon/stock/strip.json.
// Its fields:
//   program, file, license, copyright   named in the header
//   remove                              properties removed whole, declaration and all
//   borders                             border shorthands reduced to their width: "border: 1px solid transparent",
//                                       or "border: none" when the value says none (1px when it names no width)
//   background                          "image": the background shorthand reduced to its url(), as
//                                       background-image, or removed when it has none; absent: left alone

import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = (list) => list.map(escape).join('|');

// The stripping pass. `rules` holds remove, borders and background, as above.
export function strip(css, rules) {
  if (rules.remove?.length) {
    css = css.replace(new RegExp(`(?<![-\\w])(${names(rules.remove)})\\s*:\\s*[^;}]*;?`, 'g'), '');
  }
  if (rules.borders?.length) {
    css = css.replace(new RegExp(`(?<![-\\w])(${names(rules.borders)})\\s*:\\s*([^;}]+)`, 'g'), (m, prop, val) => {
      if (/\bnone\b/.test(val)) return `${prop}: none`;
      const w = val.match(/\d+(?:\.\d+)?(?:px|em|pt)/);
      return `${prop}: ${w ? w[0] : '1px'} solid transparent`;
    });
  }
  if (rules.background === 'image') {
    css = css.replace(/(?<![-\w])background\s*:\s*([^;}]+)/g, (m, val) => {
      const url = val.match(/url\([^)]*\)/);
      return url ? `background-image: ${url[0]}` : '';
    });
  }
  return css;
}

// The header, as template comments that write nothing, and the stripped sheet after it.
export function strippedFile(css, rules, version) {
  if (css.includes('{{') || css.includes('}}')) {
    throw new Error('the stock sheet holds {{ or }}, which a template would read as a placeholder');
  }
  const header = [
    `${rules.program} ${version}, ${rules.file}, with its colours, shadows and gradients stripped by`,
    `tools/strip-stock-css.mjs. Do not edit: re-run the tool on the program's own sheet.`,
    `SPDX-FileCopyrightText: ${rules.copyright}`,
    `SPDX-License-Identifier: ${rules.license}`,
  ];
  return header.map((l) => `{{! ${l} }}\n`).join('') + strip(css, rules);
}

const main = () => {
  const { values, positionals } = parseArgs({
    options: { rules: { type: 'string' }, version: { type: 'string' }, out: { type: 'string' } },
    allowPositionals: true,
  });
  if (!values.rules || !values.version || !values.out || positionals.length !== 1) {
    console.error('usage: node tools/strip-stock-css.mjs --rules <rules.json> --version <version> --out <file> <stock.css>');
    process.exit(2);
  }
  const rules = JSON.parse(readFileSync(values.rules, 'utf8'));
  writeFileSync(values.out, strippedFile(readFileSync(positionals[0], 'utf8'), rules, values.version));
  console.log(`wrote ${values.out}`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
