// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Release files: the facts about a style's release that are not colours or metrics, such as an add-on id or
// a version. A release file sits beside the sheet and is read by the generator only; the sheet does not name
// it. See the README for its shape.
//
//   {
//     "author": "...", "description": "...", "license": "...",
//     "targets": { "firefox": { "id": "...", "version": "..." }, "vscode": { ... } }
//   }

import { readFileSync } from 'node:fs';

export class ReleaseError extends Error {}

// The keys of the general part, which every target may read.
export const GENERAL_KEYS = ['author', 'description', 'license'];
export const KEY = /^[A-Za-z0-9_-]+$/;

// Reads and checks a release file's shape. Which keys a target part may hold is checked against the
// target's manifest when the target is built.
export function readRelease(doc, label = 'release file') {
  const fail = (msg) => {
    throw new ReleaseError(`${label}: ${msg}`);
  };
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) fail('must be a JSON object');
  for (const k of Object.keys(doc)) {
    if (k === 'targets') continue;
    if (!GENERAL_KEYS.includes(k)) fail(`unknown key ${k}; the keys are ${GENERAL_KEYS.join(', ')} and targets`);
    if (typeof doc[k] !== 'string') fail(`${k} must be a string`);
  }
  const targets = doc.targets ?? {};
  if (targets === null || typeof targets !== 'object' || Array.isArray(targets)) fail('targets must be an object of target parts');
  for (const [name, part] of Object.entries(targets)) {
    if (part === null || typeof part !== 'object' || Array.isArray(part)) fail(`targets.${name} must be an object`);
    for (const [k, v] of Object.entries(part)) {
      if (typeof v !== 'string') fail(`targets.${name}.${k} must be a string`);
    }
  }
  const general = Object.fromEntries(GENERAL_KEYS.filter((k) => k in doc).map((k) => [k, doc[k]]));
  return { label, general, targets };
}

export function loadRelease(file) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new ReleaseError(`${file}: ${e.message}`);
  }
  return readRelease(doc, file);
}
