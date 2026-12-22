// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Templates: text in a target's own language with placeholders. A template cannot run code. It can only
// insert a token, pass it through a fixed set of filters, and keep or drop a block by scheme.
//
//   {{ surface.default }}                        a token, in its default text form
//   {{ accent.default | at 0.5 over surface.secondary | argb }}
//   {{ $style }}  {{ $scheme }}                  the sheet's name; the scheme being written
//   {{ $release.author }}  {{ $release.target.version }}   a release value, or the target's generic one
//   {{#scheme dark}} ... {{/scheme}}             kept only when writing that scheme
//   {{ syntax.type? }}                           optional: when the sheet has no value, the line is left out
//   {{ surface.root | in dark }}                 the token in a named scheme, whatever scheme is being written
//   {{ vendor.trilium.badge-execute or accent.visited | hex }}
//                                                the vendor token if the sheet gives it, else the role
//   {{! a comment }}                             writes nothing; a line holding only comments is dropped

import { hexText, rgbaText, rgbaByteText, argbText, over, text } from './values.mjs';

export class TemplateError extends Error {}

const PATH = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
const OPACITY = /^(?:0|1|0?\.\d+|1\.0+)$/;
// A release value: a key of the release file's general part, or of the current target's part.
export const RELEASE = /^\$release\.((?:target\.)?[A-Za-z0-9_-]+)$/;

// Splits a template into text and placeholder parts, each placeholder with its line.
export function parse(source, label) {
  const parts = [];
  let i = 0;
  let line = 1;
  const lineAt = (from, to) => {
    for (let k = from; k < to; k++) if (source[k] === '\n') line++;
  };
  while (i < source.length) {
    const open = source.indexOf('{{', i);
    if (open === -1) {
      parts.push({ kind: 'text', text: source.slice(i) });
      break;
    }
    const close = source.indexOf('}}', open + 2);
    lineAt(i, open);
    if (close === -1) throw new TemplateError(`${label}:${line}: a placeholder opens with {{ and never closes`);
    const inner = source.slice(open + 2, close);
    const at = line;
    const start = i;
    const end = close + 2;
    if (inner.startsWith('!')) {
      // A line that holds only comments is dropped, newline and all.
      const lineStart = source.lastIndexOf('\n', open - 1) + 1;
      let lineEnd = source.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = source.length;
      const rest = source.slice(lineStart, lineEnd).replace(/\{\{![\s\S]*?\}\}/g, '');
      if (rest.trim() === '' && !source.slice(lineStart, lineEnd).includes('\n')) {
        if (lineStart > start) parts.push({ kind: 'text', text: source.slice(start, lineStart) });
        lineAt(open, lineEnd);
        i = lineEnd < source.length ? lineEnd + 1 : lineEnd;
        if (lineEnd < source.length) line++;
        continue;
      }
      parts.push({ kind: 'text', text: source.slice(start, open) });
      lineAt(open, end);
      i = end;
      continue;
    }
    parts.push({ kind: 'text', text: source.slice(start, open) });
    const raw = inner.trim();
    const where = `${label}:${at}`;
    const m = /^([#/])scheme(?:\s+(\S+))?$/.exec(raw);
    if (m && m[1] === '#') {
      if (!m[2]) throw new TemplateError(`${where}: {{#scheme}} needs a scheme name, in {{${inner}}}`);
      parts.push({ kind: 'open', scheme: m[2], where, inner });
    } else if (m && m[1] === '/') {
      if (m[2]) throw new TemplateError(`${where}: {{/scheme}} takes no name, in {{${inner}}}`);
      parts.push({ kind: 'close', where, inner });
    } else if (/^[#/]/.test(raw)) {
      throw new TemplateError(`${where}: unknown block in {{${inner}}}; the only block is {{#scheme <name>}}`);
    } else {
      parts.push({ kind: 'value', expr: parseExpr(raw, where, inner), where, inner });
    }
    lineAt(open, end);
    i = end;
  }
  // Blocks pair up and do not nest.
  let openBlock = null;
  for (const p of parts) {
    if (p.kind === 'open') {
      if (openBlock) throw new TemplateError(`${p.where}: scheme blocks do not nest, in {{${p.inner}}}`);
      openBlock = p;
    } else if (p.kind === 'close') {
      if (!openBlock) throw new TemplateError(`${p.where}: {{/scheme}} with no {{#scheme}} before it`);
      openBlock = null;
    }
  }
  if (openBlock) throw new TemplateError(`${openBlock.where}: {{#scheme ${openBlock.scheme}}} is never closed`);
  return parts;
}

const opacity = (word, filter) => {
  if (word === undefined || !OPACITY.test(word)) {
    throw new Error(`filter ${filter} needs an opacity from 0 to 1, such as 0.5`);
  }
  return Number(word);
};

// The filters: name -> { parse(args) -> parsed, apply(value, parsed, ctx) -> value }.
const FILTERS = {
  // The opacity argument is PROVISIONAL.
  hex: {
    parse: (args) => {
      if (args.length > 1) throw new Error('filter hex takes at most one opacity');
      return args.length ? opacity(args[0], 'hex') : 1;
    },
    apply: (v, o) => ({ type: 'text', value: hexText(colour(v, 'hex'), o) }),
  },
  rgba: {
    parse: (args) => {
      if (args.length > 1) throw new Error('filter rgba takes at most one opacity');
      return args.length ? opacity(args[0], 'rgba') : 1;
    },
    apply: (v, o) => ({ type: 'text', value: rgbaText(colour(v, 'rgba'), o) }),
  },
  // PROVISIONAL: rgba() with the alpha as a whole number from 0 to 255, as Qt style sheets read it.
  'rgba-byte': {
    parse: (args) => {
      if (args.length > 1) throw new Error('filter rgba-byte takes at most one opacity');
      return args.length ? opacity(args[0], 'rgba-byte') : 1;
    },
    apply: (v, o) => ({ type: 'text', value: rgbaByteText(colour(v, 'rgba-byte'), o) }),
  },
  argb: {
    parse: (args) => {
      if (args.length > 1) throw new Error('filter argb takes at most one opacity');
      return args.length ? opacity(args[0], 'argb') : 1;
    },
    apply: (v, o) => ({ type: 'text', value: argbText(colour(v, 'argb'), o) }),
  },
  value: {
    parse: (args) => none('value', args),
    apply: (v) => {
      if (v.type === 'dimension' || v.type === 'duration') return { type: 'number', value: v.value.value };
      if (v.type === 'number') return v;
      throw new Error(`filter value takes a dimension, duration or number, not a ${v.type}`);
    },
  },
  at: {
    parse: (args) => {
      if (args.length !== 3 || args[1] !== 'over' || !PATH.test(args[2])) {
        throw new Error('filter at is written: at <opacity> over <token path>');
      }
      return { opacity: opacity(args[0], 'at'), path: args[2] };
    },
    apply: (v, a, ctx) => {
      const under = ctx.lookup(a.path);
      if (under.type !== 'color') throw new Error(`filter at: ${a.path} is a ${under.type}, not a colour`);
      if (under.value.alpha < 1) throw new Error(`filter at: ${a.path} is translucent; the background must be opaque`);
      return { type: 'color', value: over(colour(v, 'at'), a.opacity, under.value) };
    },
  },
  // PROVISIONAL: the colour's alpha, to two places, as text.
  alpha: {
    parse: (args) => none('alpha', args),
    apply: (v) => ({ type: 'text', value: colour(v, 'alpha').alpha.toFixed(2) }),
  },
  // PROVISIONAL: the value's text, percent-encoded for use inside a URL, such as a data: URI.
  uri: {
    parse: (args) => none('uri', args),
    apply: (v) => ({ type: 'text', value: encodeURIComponent(text(v)) }),
  },
  // PROVISIONAL: the value's text escaped for use inside a JSON string, such as a style name holding a
  // double quote. The same text is valid inside a YAML double-quoted string.
  json: {
    parse: (args) => none('json', args),
    apply: (v) => ({ type: 'text', value: JSON.stringify(text(v)).slice(1, -1) }),
  },
  // PROVISIONAL: the value's text in upper case, such as #2563EB from hex | upper.
  upper: {
    parse: (args) => none('upper', args),
    apply: (v) => ({ type: 'text', value: text(v).toUpperCase() }),
  },
  // PROVISIONAL: the value's text with each run of white space made one hyphen, for a file or folder name,
  // such as White-Blue from White Blue.
  dashed: {
    parse: (args) => none('dashed', args),
    apply: (v) => ({ type: 'text', value: text(v).replace(/\s+/g, '-') }),
  },
  // PROVISIONAL: reads the token in the named scheme. Applied by evaluate, as the first filter.
  in: {
    parse: (args) => {
      if (args.length !== 1 || !/^[a-z][a-z0-9-]*$/.test(args[0])) throw new Error('filter in is written: in <scheme>');
      return args[0];
    },
    apply: () => {
      throw new Error('unreachable');
    },
  },
  'light-dark': {
    parse: (args) => none('light-dark', args),
    // Applied by evaluate, which needs the whole chain before it.
    apply: () => {
      throw new Error('unreachable');
    },
  },
};

export const FILTER_NAMES = Object.keys(FILTERS);

function none(name, args) {
  if (args.length) throw new Error(`filter ${name} takes no arguments`);
  return null;
}

function colour(v, filter) {
  if (v.type !== 'color') throw new Error(`filter ${filter} takes a colour, not a ${v.type}`);
  return v.value;
}

function parseExpr(raw, where, inner) {
  const fail = (msg) => {
    throw new TemplateError(`${where}: ${msg}, in {{${inner}}}`);
  };
  const [first, ...rest] = raw.split('|').map((s) => s.trim());
  if (first === '') fail('the placeholder is empty');
  // PROVISIONAL: `<vendor path> or <role path>`, the vendor token if the sheet gives it, else the role.
  let or = null;
  let lead = first;
  const words = first.split(/\s+/);
  if (words.includes('or')) {
    if (words.length !== 3 || words[1] !== 'or') fail('or is written: <vendor token path> or <role path>');
    if (!PATH.test(words[0]) || !PATH.test(words[2])) fail('or joins two token paths');
    if (!words[0].startsWith('vendor.')) fail(`the path before or must be a vendor token, not ${words[0]}`);
    if (words[2].startsWith('vendor.')) fail(`the path after or must be a schema role, not ${words[2]}`);
    lead = words[0];
    or = words[2];
  }
  // A path ending in ? is optional: when the sheet has no value for it, the line is left out.
  const optional = lead.endsWith('?');
  const head = optional ? lead.slice(0, -1) : lead;
  if (optional && !PATH.test(head) && !RELEASE.test(head)) fail(`only a token path or a release value can be optional, not ${first}`);
  if (!(head === '$style' || head === '$scheme' || RELEASE.test(head) || PATH.test(head))) fail(`${head} is not a token path or a variable`);
  const filters = rest.map((f) => {
    const [name, ...args] = f.split(/\s+/).filter(Boolean);
    if (!name) fail('a filter is empty');
    const def = FILTERS[name];
    if (!def) fail(`unknown filter ${name}`);
    try {
      return { name, args: def.parse(args) };
    } catch (e) {
      return fail(e.message);
    }
  });
  const ld = filters.findIndex((f) => f.name === 'light-dark');
  if (ld !== -1 && ld !== filters.length - 1) fail('light-dark must be the last filter');
  const inAt = filters.findIndex((f) => f.name === 'in');
  if (inAt > 0) fail('in must be the first filter');
  if (inAt === 0 && ld !== -1) fail('in and light-dark cannot be used together');
  if (inAt === 0 && head.startsWith('$')) fail('in reads a token path, not a variable');
  if (ld !== -1 && RELEASE.test(head)) fail('light-dark reads a token path, not a release value');
  return { head, or, optional, filters };
}

// The token paths a placeholder reads: { head, or, over: [paths of at ... over] }, or null for a variable.
function reads(expr) {
  if (expr.head.startsWith('$')) return null;
  return { head: expr.head, or: expr.or, over: expr.filters.filter((f) => f.name === 'at').map((f) => f.args.path) };
}

// Checks what a target's parsed template reads from the vendor group: a vendor token only in the target's
// own sub-group, vendor.<target>., and only with `or` and a schema role to fall back to. `roles` is
// { path: role } of the sheet's schema version.
export function checkVendorReads(parts, target, roles) {
  const own = `vendor.${target}.`;
  for (const p of parts) {
    if (p.kind !== 'value') continue;
    const r = reads(p.expr);
    if (!r) continue;
    const fail = (msg) => {
      throw new TemplateError(`${p.where}: ${msg}, in {{${p.inner}}}`);
    };
    for (const path of r.over) {
      if (path.startsWith('vendor.')) fail(`at ... over reads a role, not the vendor token ${path}`);
    }
    if (r.or) {
      if (!r.head.startsWith(own)) fail(`the target ${target} may read only its own vendor sub-group, ${own}, not ${r.head}`);
      if (!roles[r.or]) fail(`${r.or} is not a schema role; the path after or must be one`);
    } else if (r.head.startsWith('vendor.')) {
      fail(`a vendor token needs a schema role to fall back to: write {{ ${r.head} or <role> }}`);
    }
  }
}

// Thrown when an optional path has no value: render leaves out the line that holds it.
class Absent extends Error {}

// One placeholder's value in one scheme. `ctx` = { sheet, scheme (null when the file is not written per
// scheme), release }.
function evaluate(expr, ctx, scheme) {
  const last = expr.filters.at(-1);
  if (last?.name === 'light-dark') {
    const chain = { ...expr, filters: expr.filters.slice(0, -1) };
    for (const s of ['light', 'dark']) {
      if (!ctx.sheet.schemes.includes(s)) throw new Error(`light-dark needs a ${s} scheme, and the sheet has none`);
    }
    const light = text(evaluate(chain, ctx, 'light'));
    const dark = text(evaluate(chain, ctx, 'dark'));
    return { type: 'text', value: light === dark ? light : `light-dark(${light}, ${dark})` };
  }
  if (expr.filters[0]?.name === 'in') {
    const named = expr.filters[0].args;
    if (!ctx.sheet.schemes.includes(named)) throw new Error(`the sheet has no ${named} scheme`);
    return evaluate({ ...expr, filters: expr.filters.slice(1) }, ctx, named);
  }
  const lookup = (path) => {
    const tok = ctx.sheet.get(scheme, path);
    if (!tok) throw new Error(`unknown token path ${path}`);
    return tok;
  };
  let v;
  if (expr.head === '$style') v = { type: 'text', value: ctx.sheet.name };
  else if (expr.head === '$scheme') {
    if (!ctx.scheme) throw new Error('$scheme is not set: this file is not written per scheme');
    v = { type: 'text', value: ctx.scheme };
  } else if (expr.or) {
    // The vendor token when the sheet gives it, else the role, resolved as any role is.
    v = ctx.sheet.getOr ? ctx.sheet.getOr(scheme, expr.head, expr.or) : ctx.sheet.get(scheme, expr.head) ?? lookup(expr.or);
    if (!v) throw new Error(`unknown token path ${expr.or}`);
  } else if (RELEASE.test(expr.head)) {
    const key = RELEASE.exec(expr.head)[1];
    const value = ctx.release?.get(key, ctx.scheme);
    if (value === undefined) {
      if (expr.optional) throw new Absent();
      throw new Error(`no release value ${key}: the release file does not give it, and the target has no generic value for it`);
    }
    v = { type: 'text', value };
  } else if (expr.optional) {
    v = ctx.sheet.get(scheme, expr.head);
    if (!v) throw new Absent();
  } else v = lookup(expr.head);
  for (const f of expr.filters) v = FILTERS[f.name].apply(v, f.args, { lookup });
  return v;
}

// Renders parsed parts. `scheme` is the scheme being written, or null for a file written once. `release`,
// when given, answers get(key, scheme) with a release value's text, or undefined when there is none.
export function render(parts, sheet, scheme, release) {
  // A file written once reads plain tokens in the sheet's default scheme.
  const reading = scheme ?? sheet.defaultScheme;
  let out = '';
  let keep = true;
  // True from an absent optional placeholder to the end of its line: the line is left out.
  let dropping = false;
  for (const p of parts) {
    try {
      if (p.kind === 'text') {
        if (!keep) continue;
        if (!dropping) out += p.text;
        else if (p.text.includes('\n')) {
          out += p.text.slice(p.text.indexOf('\n') + 1);
          dropping = false;
        }
      } else if (p.kind === 'open') {
        if (!scheme) throw new Error('a scheme block needs a file written per scheme');
        // A block for a scheme the sheet does not have is never kept, so a one-scheme sheet builds.
        keep = p.scheme === scheme;
      } else if (p.kind === 'close') {
        keep = true;
      } else if (keep && !dropping) {
        out += text(evaluate(p.expr, { sheet, scheme, release }, reading));
      }
    } catch (e) {
      if (e instanceof Absent) {
        out = out.slice(0, out.lastIndexOf('\n') + 1);
        dropping = true;
        continue;
      }
      if (e instanceof TemplateError) throw e;
      throw new TemplateError(`${p.where}: ${e.message}, in {{${p.inner}}}`);
    }
  }
  return out;
}
