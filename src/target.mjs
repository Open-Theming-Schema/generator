// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Targets: a folder with a manifest, target.json, and the templates it names. See the README for the
// manifest's fields. Building a target renders every file in memory first, so an error writes nothing.

import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, normalize, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, render, checkReads, TemplateError, RELEASE } from './template.mjs';
import { roleList, typed, SCHEMA_VERSIONS } from './sheet.mjs';
import { GENERAL_KEYS, KEY, ReleaseError } from './release.mjs';

export const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates');

export class TargetError extends Error {}

const FIELDS = ['name', 'description', 'outputLicense', 'needs', 'release', 'vendor', 'files'];
const VENDOR_FIELDS = ['$type', 'fallback', 'description'];
const VENDOR_KEY = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
const FILE_FIELDS = ['template', 'output', 'per', 'schemes', 'with'];
const SCHEME = /^[a-z][a-z0-9-]*$/;

// Finds a target by name (a folder under templates/) or by path to its folder.
export function findTarget(nameOrPath) {
  const byName = /^[a-z0-9][a-z0-9-]*$/.test(nameOrPath) ? join(TEMPLATES, nameOrPath) : null;
  const dir = byName && existsSync(join(byName, 'target.json')) ? byName : resolve(nameOrPath);
  if (!existsSync(join(dir, 'target.json'))) {
    throw new TargetError(`no target ${nameOrPath}: no target.json under ${byName ?? dir}`);
  }
  return dir;
}

export function loadTarget(dir) {
  const file = join(dir, 'target.json');
  let m;
  try {
    m = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new TargetError(`${file}: ${e.message}`);
  }
  const fail = (msg) => {
    throw new TargetError(`${file}: ${msg}`);
  };
  for (const k of Object.keys(m)) if (!FIELDS.includes(k)) fail(`unknown field ${k}`);
  for (const k of ['name', 'description', 'outputLicense']) {
    if (typeof m[k] !== 'string' || m[k] === '') fail(`${k} must be a non-empty string`);
  }
  const needs = m.needs ?? [];
  if (!Array.isArray(needs)) fail('needs must be a list');
  // PROVISIONAL: no target reads external inputs yet, so a target that needs one is refused.
  if (needs.length) fail(`this target needs ${needs.join(', ')}, and this version of the generator supplies no external inputs`);
  const release = checkReleaseField(m.release ?? {}, fail);
  const vendor = checkVendorField(m.name, m.vendor ?? {}, fail);
  if (!Array.isArray(m.files) || m.files.length === 0) fail('files must be a non-empty list');
  const files = m.files.map((f, i) => {
    const at = `files[${i}]`;
    if (f === null || typeof f !== 'object') fail(`${at} must be an object`);
    for (const k of Object.keys(f)) if (!FILE_FIELDS.includes(k)) fail(`${at}: unknown field ${k}`);
    const templates = typeof f.template === 'string' ? [f.template] : f.template;
    if (!Array.isArray(templates) || templates.length === 0 || templates.some((t) => typeof t !== 'string' || t === '')) {
      fail(`${at}: template must be a path or a list of paths`);
    }
    for (const t of templates) {
      const full = normalize(join(dir, t));
      if (isAbsolute(t) || !full.startsWith(normalize(dir) + sep)) fail(`${at}: template ${t} is outside the target folder`);
      if (!existsSync(full)) fail(`${at}: template ${t} does not exist`);
    }
    if (typeof f.output !== 'string' || f.output === '') fail(`${at}: output must be a path`);
    const per = f.per ?? 'scheme';
    if (per !== 'scheme' && per !== 'build') fail(`${at}: per must be "scheme" or "build"`);
    // PROVISIONAL: `schemes` limits a per-scheme file to the schemes it names; `with` writes a file only when
    // every scheme it names is being built.
    const list = (k) => {
      if (f[k] === undefined) return null;
      if (!Array.isArray(f[k]) || f[k].length === 0 || f[k].some((s) => typeof s !== 'string' || !SCHEME.test(s))) {
        fail(`${at}: ${k} must be a non-empty list of scheme names`);
      }
      return f[k];
    };
    const only = list('schemes');
    if (only && per !== 'scheme') fail(`${at}: schemes is for a file written per scheme`);
    return { templates, output: f.output, per, only, with: list('with'), at };
  });
  return { dir, file, name: m.name, description: m.description, outputLicense: m.outputLicense, release, vendor, files };
}

// The manifest's `vendor` field: the tokens of the target's own vendor sub-group that a style may set, each
// written as an optional role is in the schema's role list, with a `$type`, a `fallback` (a schema role of the
// same type in every schema version the generator reads) and a `description`. Returns
// { 'vendor.<target name>.<key>': { type, fallback, description } }.
function checkVendorField(target, v, fail) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) fail('vendor must be an object');
  const out = {};
  for (const [key, d] of Object.entries(v)) {
    const at = `vendor.${key}`;
    if (!VENDOR_KEY.test(key)) fail(`${at}: ${key} is not a token name`);
    if (d === null || typeof d !== 'object' || Array.isArray(d)) fail(`${at} must be an object`);
    for (const k of Object.keys(d)) if (!VENDOR_FIELDS.includes(k)) fail(`${at}: unknown field ${k}`);
    for (const k of VENDOR_FIELDS) {
      if (typeof d[k] !== 'string' || d[k] === '') fail(`${at}: ${k} is required and must be a non-empty string`);
    }
    for (const version of SCHEMA_VERSIONS) {
      const role = roleList(version)[d.fallback];
      if (!role) fail(`${at}: its fallback ${d.fallback} is not a role of schema ${version}`);
      if (role.$type !== d.$type) fail(`${at} is a ${d.$type}, and its fallback ${d.fallback} a ${role.$type}`);
    }
    out[`vendor.${target}.${key}`] = { type: d.$type, fallback: d.fallback, description: d.description };
  }
  return out;
}

// PROVISIONAL: the manifest's `release` field names the release values the target reads, each with its
// generic value: a template (which can hold {{ $style }}), or null for none. Returns { key: generic }, with
// the target part's keys as `target.<key>`.
function checkReleaseField(r, fail) {
  if (r === null || typeof r !== 'object' || Array.isArray(r)) fail('release must be an object');
  const generic = (k, v) => {
    if (v !== null && typeof v !== 'string') fail(`release.${k} must be a generic value (a template) or null`);
    if (v === null) return v;
    let parts;
    try {
      parts = parse(v, `release.${k}`);
    } catch (e) {
      fail(e.message);
    }
    if (parts.some((p) => p.kind === 'value' && RELEASE.test(p.expr.head))) fail(`release.${k}: a generic value cannot read a release value`);
    return v;
  };
  const out = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === 'target') {
      if (v === null || typeof v !== 'object' || Array.isArray(v)) fail('release.target must be an object');
      for (const [tk, tv] of Object.entries(v)) {
        if (!KEY.test(tk)) fail(`release.target: ${tk} is not a key name`);
        out[`target.${tk}`] = generic(`target.${tk}`, tv);
      }
    } else if (GENERAL_KEYS.includes(k)) out[k] = generic(k, v);
    else fail(`release: unknown key ${k}; the keys are ${GENERAL_KEYS.join(', ')} and target`);
  }
  return out;
}

// The release values a build of `target` reads: the release file's, where it gives them, else the target's
// generic ones. Checks every target part of the release file against the target it names: a key that target
// does not declare, or a target that does not exist, is an error. Returns { get(key, scheme) }.
export function releaseFor(target, release, view) {
  const declared = (t) => Object.keys(t.release).filter((k) => k.startsWith('target.')).map((k) => k.slice(7));
  for (const [name, part] of Object.entries(release?.targets ?? {})) {
    let other = name === target.name ? target : null;
    if (!other) {
      const dir = /^[a-z0-9][a-z0-9-]*$/.test(name) ? join(TEMPLATES, name) : null;
      if (!dir || !existsSync(join(dir, 'target.json'))) throw new ReleaseError(`${release.label}: targets.${name}: there is no target ${name}`);
      other = loadTarget(dir);
    }
    const keys = declared(other);
    for (const k of Object.keys(part)) {
      if (!keys.includes(k)) {
        const has = keys.length ? `; it reads ${keys.join(', ')}` : '; it reads none';
        throw new ReleaseError(`${release.label}: targets.${name}.${k}: the ${name} target reads no release value ${k}${has}`);
      }
    }
  }
  const given = { ...(release?.general ?? {}) };
  for (const [k, v] of Object.entries(release?.targets?.[target.name] ?? {})) given[`target.${k}`] = v;
  const generics = new Map();
  return {
    get(key, scheme) {
      if (key in given) return given[key];
      const g = target.release[key];
      if (g === null || g === undefined) return undefined;
      if (!generics.has(key)) generics.set(key, parse(g, `${target.name}/target.json release.${key}`));
      return render(generics.get(key), view, scheme);
    },
  };
}

// Fails when a template reads a release value its target does not declare.
function checkReleaseReads(target, parts) {
  for (const p of parts) {
    if (p.kind !== 'value' || !RELEASE.test(p.expr.head)) continue;
    const key = RELEASE.exec(p.expr.head)[1];
    if (!(key in target.release)) {
      throw new TemplateError(`${p.where}: the target does not declare the release value ${key} in target.json, in {{${p.inner}}}`);
    }
  }
  return parts;
}

// The shared defaults in templates/defaults.json, for one schema version: { path: { type, value } }.
// Every entry must be an optional role of that version with no fallback, and not a colour.
export const DEFAULTS = join(TEMPLATES, 'defaults.json');
export function loadDefaults(version, file = DEFAULTS) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new TargetError(`${file}: ${e.message}`);
  }
  if (doc.schema !== version) return {};
  const roles = roleList(version);
  const out = {};
  for (const [path, value] of Object.entries(doc.defaults ?? {})) {
    const role = roles[path];
    const fail = (msg) => {
      throw new TargetError(`${file}: ${path}: ${msg}`);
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

// What a target reads from a sheet: the sheet's own value, then the role's fallback chain, then the shared
// default. A vendor token the target's manifest declares is read the same way, its declared fallback first in
// its chain. Records where each value came from, for `otheme build --explain`.
export function sheetView(sheet, defaults = loadDefaults(sheet.version)) {
  const used = new Map();
  const vendor = {};
  const note = (path, scheme, how) => {
    if (!used.has(path)) used.set(path, new Map());
    used.get(path).set(scheme, how);
  };
  // The value of a path, or of the first path of its fallback chain that has one: { type, value, how }.
  const resolve = (scheme, path) => {
    const decl = vendor[path];
    const own = sheet.get(scheme, path);
    if (decl && own) {
      if (own.type !== decl.type) throw new Error(`${path} is a ${own.type} in the sheet, and the target declares it a ${decl.type}`);
      return { ...own, how: 'sheet' };
    }
    const start = decl ? decl.fallback : path;
    const found = sheet.lookup(scheme, start);
    if (found) {
      const via = found.from === 'fallback' ? found.via : decl ? start : null;
      return { type: found.type, value: found.value, how: via ? `fallback ${via}` : 'sheet' };
    }
    if (defaults[start]) return { ...defaults[start], how: 'default' };
    return undefined;
  };
  return {
    name: sheet.name,
    schemes: sheet.schemes,
    defaultScheme: sheet.defaultScheme,
    // The vendor tokens a target's manifest declares: { path: { type, fallback } }.
    declare(tokens) {
      Object.assign(vendor, tokens);
    },
    get(scheme, path) {
      const found = resolve(scheme, path);
      if (found) {
        note(path, scheme, found.how);
        return { type: found.type, value: found.value };
      }
      note(path, scheme, 'absent, its line left out');
      return undefined;
    },
    // [{ path, role (whether it is a schema role), vendor (whether it is a declared vendor token), from: { scheme: how } }],
    // sorted by path.
    explain: () =>
      [...used.keys()].sort().map((path) => ({
        path,
        role: path in sheet.roles,
        vendor: path in vendor,
        from: Object.fromEntries(used.get(path)),
      })),
  };
}

// Renders every file of a target for the given schemes. Returns [{ path, contents }], paths relative
// to the output folder. `view` is a sheetView of the sheet; pass one to read what the build used. `release`
// is a release file read by loadRelease, or null for the target's generic release values.
export function buildTarget(target, sheet, schemes, view = sheetView(sheet), release = null) {
  for (const s of schemes) if (!sheet.schemes.includes(s)) throw new TargetError(`the sheet has no ${s} scheme`);
  const values = releaseFor(target, release, view);
  view.declare(target.vendor);
  const cache = new Map();
  const parsed = (t) => {
    if (!cache.has(t)) {
      const parts = parse(readFileSync(join(target.dir, t), 'utf8'), `${target.name}/${t}`);
      checkReads(parts, target.name, sheet.roles, target.vendor);
      cache.set(t, checkReleaseReads(target, parts));
    }
    return cache.get(t);
  };
  const out = [];
  const seen = new Map();
  for (const f of target.files) {
    const pathParts = checkReleaseReads(target, parse(f.output, `${target.name}/target.json ${f.at}.output`));
    checkReads(pathParts, target.name, sheet.roles, target.vendor);
    for (const scheme of schemesFor(f, schemes)) {
      const path = render(pathParts, view, scheme, values);
      const norm = normalize(path);
      if (isAbsolute(path) || norm.startsWith('..') || norm === '.') {
        throw new TargetError(`${target.file}: ${f.at}: output ${path} is outside the output folder`);
      }
      if (seen.get(norm) === f.at) {
        throw new TargetError(`${target.file}: ${f.at} writes ${path} for more than one scheme; put {{ $scheme }} in its output, or set per to "build"`);
      }
      if (seen.has(norm)) throw new TargetError(`${target.file}: ${f.at} and ${seen.get(norm)} both write ${path}`);
      seen.set(norm, f.at);
      const contents = f.templates.map((t) => render(parsed(t), view, scheme, values)).join('');
      out.push({ path: norm, contents });
    }
  }
  return out;
}

// The schemes a file is written for, of those being built: null once for a file written per build, none when
// a scheme its `with` names is not being built.
function schemesFor(f, schemes) {
  if (f.with && !f.with.every((s) => schemes.includes(s))) return [];
  if (f.per !== 'scheme') return [null];
  return f.only ? schemes.filter((s) => f.only.includes(s)) : schemes;
}

export function writeFiles(outDir, files) {
  for (const { path, contents } of files) {
    const full = join(outDir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, contents);
  }
}

// The files in outDir that differ from what would be written: [{ path, why }].
export function checkFiles(outDir, files) {
  const stale = [];
  for (const { path, contents } of files) {
    const full = join(outDir, path);
    if (!existsSync(full) || !statSync(full).isFile()) stale.push({ path, why: 'missing' });
    else if (readFileSync(full, 'utf8') !== contents) stale.push({ path, why: 'differs' });
  }
  return stale;
}

export { TemplateError, ReleaseError };
