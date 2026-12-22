// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// The sheet reader. A sheet is one self-contained resolver document (spec 0.1, section 2). The reader
// combines its sources in resolutionOrder for one scheme, merges them token by token, gives each token
// the $type of its nearest group, resolves every {group.token} alias, and checks each value against its
// type. Every token is exposed by its dotted path: schema roles, the vendor group and a style's own tokens.
// An optional role the sheet leaves out is reached through its fallback chain, from the schema's role list in
// roles/, and then the generator's shared default in templates/defaults.json. An alias and lookup() reach a
// role the same way.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCHEMA_VERSIONS = ['0.1'];
const MARKER = 'org.open-theming-schema';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROLES = join(ROOT, 'roles');

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isToken = (x) => isObject(x) && '$value' in x;

export class SheetError extends Error {}

// The schema's role list for one version, copied into roles/<version>.json: { path: role }.
const roleLists = new Map();
export function roleList(version) {
  if (!roleLists.has(version)) {
    let doc;
    try {
      doc = JSON.parse(readFileSync(join(ROLES, `${version}.json`), 'utf8'));
    } catch (e) {
      throw new SheetError(
        `the generator reads schema ${version} but has no role list for it at roles/${version}.json (${e.code ?? e.message})`,
      );
    }
    if (doc.schema !== version || !Array.isArray(doc.roles)) {
      throw new SheetError(`roles/${version}.json is not the role list of schema ${version}`);
    }
    roleLists.set(version, Object.fromEntries(doc.roles.map((r) => [r.path, r])));
  }
  return roleLists.get(version);
}

// Merges b over a. Groups merge; a token, or anything else, is replaced whole.
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (isObject(v) && isObject(out[k]) && !isToken(v) && !isToken(out[k])) out[k] = merge(out[k], v);
    else out[k] = v;
  }
  return out;
}

// Flattens a merged tree to { 'a.b.c': { type, value } }, with $type inherited from the nearest group.
function flatten(tree, type, prefix, out) {
  for (const [k, v] of Object.entries(tree)) {
    if (k.startsWith('$') || !isObject(v)) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (isToken(v)) out[path] = { type: v.$type ?? type, value: v.$value };
    else flatten(v, v.$type ?? type, path, out);
  }
  return out;
}

const aliasOf = (value) => {
  const m = typeof value === 'string' && /^\{([^{}]+)\}$/.exec(value);
  return m ? m[1] : null;
};

const unitValue = (value, unit) =>
  isObject(value) && typeof value.value === 'number' && value.unit === unit;

// Checks a resolved value against its type and returns the value the engine works with.
export function typed(path, type, value) {
  const fail = (what) => {
    throw new SheetError(`${path}: ${what}`);
  };
  switch (type) {
    case 'color': {
      if (!isObject(value) || value.colorSpace !== 'srgb') fail('not an srgb colour');
      const c = value.components;
      if (!Array.isArray(c) || c.length !== 3 || c.some((n) => typeof n !== 'number' || n < 0 || n > 1)) {
        fail('colour components must be three numbers from 0 to 1');
      }
      const alpha = value.alpha ?? 1;
      if (typeof alpha !== 'number' || alpha < 0 || alpha > 1) fail('colour alpha must be a number from 0 to 1');
      return { r: c[0], g: c[1], b: c[2], alpha };
    }
    case 'dimension':
      if (!unitValue(value, 'px')) fail('a dimension is { "value": n, "unit": "px" }');
      return { value: value.value, unit: 'px' };
    case 'duration':
      if (!unitValue(value, 'ms')) fail('a duration is { "value": n, "unit": "ms" }');
      return { value: value.value, unit: 'ms' };
    case 'number':
      if (typeof value !== 'number') fail('a number is a plain JSON number');
      return value;
    case 'fontFamily': {
      const list = typeof value === 'string' ? [value] : value;
      if (!Array.isArray(list) || list.length === 0 || list.some((n) => typeof n !== 'string')) {
        fail('a font family is a font name or an array of font names');
      }
      return list;
    }
    case undefined:
      return fail('has no $type, on the token or on a group above it');
    default:
      return fail(`type ${type} is not one this reader knows`);
  }
}

// The shared defaults in templates/defaults.json, for one schema version: { path: { type, value } }.
// Every entry must be an optional role of that version with no fallback, and not a colour.
export const DEFAULTS = join(ROOT, 'templates', 'defaults.json');
export function loadDefaults(version, file = DEFAULTS) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new SheetError(`${file}: ${e.message}`);
  }
  if (doc.schema !== version) return {};
  const roles = roleList(version);
  const out = {};
  for (const [path, value] of Object.entries(doc.defaults ?? {})) {
    const role = roles[path];
    const fail = (msg) => {
      throw new SheetError(`${file}: ${path}: ${msg}`);
    };
    if (!role) fail(`not a role of schema ${version}`);
    if (role.core) fail('a core role; a sheet must give it');
    if (role.fallback) fail(`has the fallback ${role.fallback}, so it needs no default`);
    if (role.$type === 'color') fail('a colour role; colours get no default');
    try {
      out[path] = { type: role.$type, value: typed(path, role.$type, value) };
    } catch (e) {
      fail(e.message);
    }
  }
  return out;
}

// Resolves the aliases in a flat map, for one scheme. Returns { own, reach }: `own` is { path: { type, value } }
// for every token the sheet gives, and reach(path) is the value a reader takes for a path (see lookup below).
// An alias reaches its target with reach() too, so an alias to an optional role the sheet leaves out takes
// that role's fallback or default. Throws on a missing target, a type mismatch or a cycle, fallbacks included.
function resolveAll(flat, roles, defaults) {
  const own = {};
  const walk = (path, trail) => {
    if (path in own) return own[path];
    if (trail.includes(path)) throw new SheetError(`alias cycle: ${[...trail, path].join(' -> ')}`);
    const tok = flat[path];
    const target = aliasOf(tok.value);
    let res;
    if (target) {
      const to = reach(target, [...trail, path]);
      if (!to) {
        throw new SheetError(
          target in roles
            ? `${path}: alias target ${target} is a role the sheet leaves out, and no fallback or default gives it a value`
            : `${path}: alias target ${target} does not exist`,
        );
      }
      if (to.type !== tok.type) throw new SheetError(`${path} (${tok.type}) aliases ${target} (${to.type})`);
      res = { type: tok.type, value: to.value };
    } else {
      res = { type: tok.type, value: typed(path, tok.type, tok.value) };
    }
    own[path] = res;
    return res;
  };
  // The sheet's value of a path; else, for an optional role, the first value along its fallback chain; else the
  // shared default of the role the chain ends at. `trail` is the chain of tokens being resolved, for cycles.
  const reach = (path, trail = []) => {
    for (let at = path, steps = trail; ; ) {
      if (at in flat) {
        const res = walk(at, steps);
        return at === path ? { ...res, from: 'sheet' } : { ...res, from: 'fallback', via: at };
      }
      if (steps.includes(at)) throw new SheetError(`alias cycle: ${[...steps, at].join(' -> ')}`);
      const next = roles[at]?.fallback;
      if (!next) return defaults[at] ? { ...defaults[at], from: 'default' } : undefined;
      steps = [...steps, at];
      at = next;
    }
  };
  for (const p of Object.keys(flat)) walk(p, []);
  return { own, reach };
}

// Reads a sheet from a parsed object. `label` names it in errors, usually the file name. `defaults` are the
// shared defaults, { path: { type, value } }; left out, those of templates/defaults.json.
export function readSheet(doc, label = 'the sheet', { defaults } = {}) {
  if (!isObject(doc)) throw new SheetError(`${label}: not a JSON object`);
  const version = doc.sets?.base?.$extensions?.[MARKER]?.schema;
  if (version === undefined) {
    throw new SheetError(
      `${label}: no schema version marker at sets.base.$extensions["${MARKER}"].schema; it is not a sheet this generator reads`,
    );
  }
  if (!SCHEMA_VERSIONS.includes(version)) {
    throw new SheetError(
      `${label}: written to schema ${JSON.stringify(version)}; this generator reads schema ${SCHEMA_VERSIONS.join(', ')}`,
    );
  }
  const roles = roleList(version);
  defaults ??= loadDefaults(version);
  if (typeof doc.name !== 'string' || doc.name === '') throw new SheetError(`${label}: the sheet has no name`);
  const scheme = doc.modifiers?.scheme;
  if (!isObject(scheme?.contexts)) throw new SheetError(`${label}: the sheet has no modifiers.scheme.contexts`);
  if (!Array.isArray(doc.resolutionOrder)) throw new SheetError(`${label}: the sheet has no resolutionOrder`);

  const schemes = Object.keys(scheme.contexts);
  const defaultScheme = scheme.default ?? 'light';
  if (!schemes.includes(defaultScheme)) throw new SheetError(`${label}: the default scheme ${defaultScheme} has no context`);

  const sourcesFor = (name) => {
    const list = [];
    for (const item of doc.resolutionOrder) {
      const m = /^#\/(sets|modifiers)\/([^/]+)$/.exec(item?.$ref ?? '');
      if (!m) throw new SheetError(`${label}: unsupported resolutionOrder item ${JSON.stringify(item)}`);
      if (m[1] === 'sets') {
        const set = doc.sets?.[m[2]];
        if (!Array.isArray(set?.sources)) throw new SheetError(`${label}: set ${m[2]} has no sources`);
        list.push(...set.sources);
      } else {
        const mod = doc.modifiers?.[m[2]];
        const ctx = m[2] === 'scheme' ? name : mod?.default;
        if (!Array.isArray(mod?.contexts?.[ctx])) throw new SheetError(`${label}: no context ${ctx} in modifier ${m[2]}`);
        list.push(...mod.contexts[ctx]);
      }
    }
    return list;
  };

  const cache = new Map();
  const resolved = (name) => {
    if (!schemes.includes(name)) throw new SheetError(`${label}: the sheet has no ${name} scheme`);
    if (!cache.has(name)) {
      let tree = {};
      for (const src of sourcesFor(name)) tree = merge(tree, src);
      try {
        cache.set(name, resolveAll(flatten(tree, undefined, '', {}), roles, defaults));
      } catch (e) {
        if (e instanceof SheetError) throw new SheetError(`${label} (${name}): ${e.message}`);
        throw e;
      }
    }
    return cache.get(name);
  };
  const tokens = (name) => resolved(name).own;

  // One token in one scheme as the spec's reader sees it: the sheet's own value; or, for an optional role the
  // sheet leaves out, the value of its fallback chain (spec section 3.3); or the shared default. Returns
  // { type, value, from } with from 'sheet', 'fallback' or 'default', and for a fallback `via`, the role the
  // value was taken from; or undefined.
  const lookup = (name, path) => {
    const { reach } = resolved(name);
    try {
      return reach(path);
    } catch (e) {
      if (e instanceof SheetError) throw new SheetError(`${label} (${name}): ${path}: ${e.message}`);
      throw e;
    }
  };

  return {
    name: doc.name,
    version,
    schemes,
    defaultScheme,
    // { path: role } of the schema version the sheet is written to.
    roles,
    // { path: { type, value } } for one scheme, every alias resolved.
    tokens,
    // One token the sheet itself gives, in one scheme, or undefined.
    get: (scheme, path) => tokens(scheme)[path],
    lookup,
  };
}

export function loadSheet(file) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new SheetError(`${file}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`);
  }
  return readSheet(doc, file);
}
