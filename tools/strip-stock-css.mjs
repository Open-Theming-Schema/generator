#!/usr/bin/env node
// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// A maintainers' tool, not part of the engine: makes a target's stripped stock sheet from a program's own
// stock style sheet. It takes the paint out (colours, shadows, gradients) and keeps the geometry (selectors,
// sizes, paddings, radii, image names), and writes the result with a header naming the program, its version
// and its licence. Re-run it when the program changes its sheet, and commit the result in the target folder.
//
//   node tools/strip-stock-css.mjs --rules <rules.json> --version <program version> [--file <name>] \
//     --out <file> <stock.css>
//
// The rules file says what to strip, so one tool serves every program; see templates/cinnamon/stock/strip.json
// and templates/gtk/stock/strip.json. Its fields, applied in this order:
//   program, file, license, copyright   named in the header; --file names the file in place of `file`
//   comments                            true: every /* comment */ removed
//   atRules                             at-rules removed whole, such as "define-color" for "@define-color a #fff;"
//   remove                              properties removed whole, declaration and all
//   background                          "image": the background shorthand reduced to its image (one of `images`),
//                                       as background-image, or removed when it has none.
//                                       "unpainted-image": the same, with its semicolon, and a background or
//                                       background-image whose value names one of `painted` removed whole.
//                                       Absent: left alone
//   images                              the functions whose image the background shorthand keeps; default ["url"]
//   painted                             for "unpainted-image", the functions that paint, such as "linear-gradient"
//   dropUrls                            a declaration whose value names url() of a path starting with one of these
//                                       is removed whole, such as "assets/" for images the target does not ship
//   colourless                          shorthands kept with their colour literals (#hex, rgb(), rgba()) taken out
//   borders                             border shorthands reduced to their width: "border: 1px solid transparent",
//                                       or "border: none" when the value says none (1px when it names no width)
// A property name counts only where no -, letter, digit, _, ., # or & comes before it, so a longer name or a
// selector such as .color is left alone. The result must hold no colour literal (#hex, rgb() or rgba()) in a
// declaration's value: when one survives, the tool fails and lists the values that hold one.

import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = (list) => list.map(escape).join('|');
const PROPERTY = '(?<![-\\w.#&])';
const COLOUR = /#[0-9a-fA-F]{3,8}\b|(?<![-\w])rgba?\(/;

// The stripping pass. `rules` holds the fields above but the header's.
export function strip(css, rules) {
  if (rules.comments) css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (rules.atRules?.length) css = css.replace(new RegExp(`@(${names(rules.atRules)})[^;]+;`, 'g'), '');
  if (rules.remove?.length) {
    css = css.replace(new RegExp(`${PROPERTY}(${names(rules.remove)})\\s*:\\s*[^;}]*;?`, 'g'), '');
  }
  const image = new RegExp(`(${names(rules.images ?? ['url'])})\\([^)]*\\)`);
  if (rules.background === 'image') {
    css = css.replace(new RegExp(`${PROPERTY}background\\s*:\\s*([^;}]+)`, 'g'), (m, val) => {
      const img = val.match(image);
      return img ? `background-image: ${img[0]}` : '';
    });
  } else if (rules.background === 'unpainted-image') {
    const painted = new RegExp(`(${names(rules.painted ?? [])})\\s*\\(`);
    css = css.replace(new RegExp(`${PROPERTY}background-image\\s*:\\s*([^;}]+);?`, 'g'), (m, val) =>
      painted.test(val) ? '' : m,
    );
    css = css.replace(new RegExp(`${PROPERTY}background\\s*:\\s*([^;}]+);?`, 'g'), (m, val) => {
      if (painted.test(val)) return '';
      const img = val.match(image);
      return img ? `background-image: ${img[0]};` : '';
    });
  } else if (rules.background !== undefined) {
    throw new Error(`unknown background rule ${rules.background}`);
  }
  if (rules.dropUrls?.length) {
    css = css.replace(new RegExp(`${PROPERTY}[-a-z]+\\s*:\\s*[^;}]*url\\("?(${names(rules.dropUrls)})[^;}]*;?`, 'g'), '');
  }
  if (rules.colourless?.length) {
    css = css.replace(new RegExp(`${PROPERTY}(${names(rules.colourless)})\\s*:\\s*([^;}]+)`, 'g'), (m, prop, val) =>
      `${prop}: ` + val.replace(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g, '').replace(/\s+/g, ' ').trim(),
    );
  }
  if (rules.borders?.length) {
    css = css.replace(new RegExp(`${PROPERTY}(${names(rules.borders)})\\s*:\\s*([^;}]+)`, 'g'), (m, prop, val) => {
      if (/\bnone\b/.test(val)) return `${prop}: none`;
      const w = val.match(/\d+(?:\.\d+)?(?:px|em|pt)/);
      return `${prop}: ${w ? w[0] : '1px'} solid transparent`;
    });
  }
  return css;
}

// The declaration values of a sheet that hold a colour literal, each from its colon; none for a stripped sheet.
export function colourLiterals(css) {
  return (css.match(new RegExp(`:[^;{}]*(${COLOUR.source})[^;{}]*`, 'g')) ?? []).map((m) => m.trim());
}

// The header, as template comments that write nothing, and the stripped sheet after it.
export function strippedFile(css, rules, version, file = rules.file) {
  if (css.includes('{{') || css.includes('}}')) {
    throw new Error('the stock sheet holds {{ or }}, which a template would read as a placeholder');
  }
  const stripped = strip(css, rules);
  const left = colourLiterals(stripped);
  if (left.length) {
    throw new Error(`a colour literal survived stripping:\n${left.map((l) => `  ${l.slice(0, 110)}`).join('\n')}`);
  }
  const header = [
    `${rules.program} ${version}, ${file}, with its colours, shadows and gradients stripped by`,
    `tools/strip-stock-css.mjs. Do not edit: re-run the tool on the program's own sheet.`,
    `SPDX-FileCopyrightText: ${rules.copyright}`,
    `SPDX-License-Identifier: ${rules.license}`,
  ];
  return header.map((l) => `{{! ${l} }}\n`).join('') + stripped;
}

const main = () => {
  const { values, positionals } = parseArgs({
    options: { rules: { type: 'string' }, version: { type: 'string' }, file: { type: 'string' }, out: { type: 'string' } },
    allowPositionals: true,
  });
  if (!values.rules || !values.version || !values.out || positionals.length !== 1) {
    console.error(
      'usage: node tools/strip-stock-css.mjs --rules <rules.json> --version <version> [--file <name>] --out <file> <stock.css>',
    );
    process.exit(2);
  }
  const rules = JSON.parse(readFileSync(values.rules, 'utf8'));
  try {
    writeFileSync(values.out, strippedFile(readFileSync(positionals[0], 'utf8'), rules, values.version, values.file ?? rules.file));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  console.log(`wrote ${values.out}`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
