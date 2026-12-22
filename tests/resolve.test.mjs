// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Resolving a role: the sheet's own value, then the role's fallback chain (spec section 3.3), then the
// generator's shared default in templates/defaults.json. Also: every target builds from a sheet that gives
// only the core roles, and from the schema's white-blue example.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet, loadSheet, roleList, SCHEMA_VERSIONS } from '../src/sheet.mjs';
import { findTarget, loadTarget, buildTarget, sheetView, loadDefaults, DEFAULTS } from '../src/target.mjs';
import { parse, render } from '../src/template.mjs';
import { makeSheet, coreOnly, rgb } from './helpers.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const TARGETS = ['qt', 'steam', 'lightdm', 'trilium', 'lmms', 'firefox', 'vscode', 'tilix', 'base16', 'cinnamon', 'gtk'];
const COLOUR_GROUPS_WITHOUT_DEFAULTS = ['shell', 'syntax', 'chart'];

const build = (sheet, name, schemes = ['light', 'dark']) => {
  const view = sheetView(sheet);
  const files = buildTarget(loadTarget(findTarget(name)), sheet, schemes, view);
  return { files, used: view.explain(), file: (p) => files.find((f) => f.path === p).contents };
};
// A colour role's text in one scheme of a sheet.
const text = (sheet, scheme, path) => render(parse(`{{ ${path} }}`, 't'), sheet, scheme);
// Where each used token's value came from, when it is the same in both schemes.
const sources = (used) => Object.fromEntries(used.map((u) => [u.path, [...new Set(Object.values(u.from))].join(' | ')]));

test('every schema version the generator reads has a role list', () => {
  for (const version of SCHEMA_VERSIONS) {
    let roles;
    assert.doesNotThrow(() => {
      roles = roleList(version);
    }, `the generator reads schema ${version} but has no role list for it at roles/${version}.json`);
    assert.ok(Object.keys(roles).length > 0, `roles/${version}.json lists no roles`);
  }
  assert.throws(() => roleList('9.9'), /has no role list for it at roles\/9\.9\.json/);
});

test('each fallback chain ends at a core role of the same type', () => {
  for (const version of SCHEMA_VERSIONS) {
    const roles = roleList(version);
    for (const role of Object.values(roles).filter((r) => r.fallback)) {
      assert.equal(role.core, false, `${role.path}: a core role has no fallback`);
      const seen = [role.path];
      let at = role;
      while (at.fallback) {
        assert.ok(!seen.includes(at.fallback), `${role.path}: fallback cycle`);
        seen.push(at.fallback);
        at = roles[at.fallback];
        assert.ok(at, `${role.path}: fallback ${seen.at(-1)} is not a role`);
        assert.equal(at.$type, role.$type, `${role.path}: fallback ${at.path} has another type`);
      }
      assert.equal(at.core, true, `${role.path}: chain ends at ${at.path}, not a core role`);
    }
  }
});

test('an optional role the sheet leaves out takes its fallback; the sheet\'s own value wins', () => {
  const light = {
    surface: { $type: 'color', 'navigation-hover': { $value: rgb('#e2e8f0') } },
    accent: { $type: 'color', default: { $value: rgb('#2563eb') }, visited: { $value: rgb('#7c3aed') } },
  };
  const s = readSheet(makeSheet({ light, dark: light }));
  assert.deepEqual(s.lookup('light', 'surface.selected'), { ...s.get('light', 'surface.navigation-hover'), from: 'fallback', via: 'surface.navigation-hover' });
  assert.equal(s.lookup('light', 'accent.visited').from, 'sheet');
  assert.equal(s.get('light', 'surface.selected'), undefined, 'get reads only what the sheet gives');
  assert.equal(s.lookup('light', 'metrics.row.height').from, 'default', 'no fallback and not given: the shared default');
  assert.equal(s.lookup('light', 'syntax.type'), undefined, 'a colour with no fallback and not given');
});

test('the shared defaults: only optional roles with no fallback, no colours, values of the role\'s type', () => {
  const defaults = loadDefaults('0.1');
  const roles = roleList('0.1');
  assert.ok(Object.keys(defaults).length > 0);
  for (const [path, d] of Object.entries(defaults)) {
    assert.equal(roles[path].core, false, path);
    assert.equal(roles[path].fallback, undefined, path);
    assert.notEqual(d.type, 'color', path);
    assert.equal(d.type, roles[path].$type, path);
  }
  const dir = mkdtempSync(join(tmpdir(), 'otheme-test-'));
  try {
    const bad = (defaults, pattern) => {
      const file = join(dir, 'defaults.json');
      writeFileSync(file, JSON.stringify({ schema: '0.1', defaults }));
      assert.throws(() => loadDefaults('0.1', file), pattern);
    };
    bad({ 'surface.root': rgb('#ffffff') }, /surface\.root: a core role/);
    bad({ 'surface.selected': rgb('#ffffff') }, /has the fallback surface\.navigation-hover/);
    bad({ 'syntax.type': rgb('#ffffff') }, /a colour role; colours get no default/);
    bad({ 'metrics.nope': { value: 1, unit: 'px' } }, /not a role of schema 0\.1/);
    bad({ 'metrics.row.height': { value: 1, unit: 'em' } }, /metrics\.row\.height: .*a dimension/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.ok(DEFAULTS.endsWith(join('templates', 'defaults.json')));
});

// The White-blue example sheet with extra base tokens laid over it.
const whiteBlueWith = (extra) => {
  const doc = JSON.parse(readFileSync(join(fixtures, 'schema-examples', 'white-blue.otheme.json'), 'utf8'));
  doc.sets.base.sources.push(extra);
  return readSheet(doc, 'white-blue');
};
const colourAlias = (key, target) => ({ vendor: { demo: { [key]: { $type: 'color', $value: `{${target}}` } } } });

test('white-blue: an alias to an optional role the sheet leaves out takes the role\'s fallback, in each scheme', () => {
  const s = whiteBlueWith(colourAlias('tint', 'accent.visited'));
  for (const scheme of ['light', 'dark']) {
    assert.equal(s.get(scheme, 'accent.visited'), undefined, 'white-blue gives no accent.visited');
    const { type, value } = s.lookup(scheme, 'accent.visited');
    assert.deepEqual(s.get(scheme, 'vendor.demo.tint'), { type, value }, scheme);
    assert.deepEqual(s.get(scheme, 'vendor.demo.tint'), s.get(scheme, 'accent.default'), scheme);
  }
});

test('white-blue: an alias follows a fallback chain whose next role is also left out', () => {
  // terminal.magenta falls back to accent.visited, which falls back to accent.default.
  const s = whiteBlueWith(colourAlias('tint', 'terminal.magenta'));
  for (const scheme of ['light', 'dark']) {
    assert.equal(s.lookup(scheme, 'terminal.magenta').via, 'accent.default', scheme);
    assert.deepEqual(s.get(scheme, 'vendor.demo.tint'), s.get(scheme, 'accent.default'), scheme);
  }
});

test('white-blue: an alias to an optional role with no fallback takes the shared default; a colour gets none', () => {
  const s = whiteBlueWith({ vendor: { demo: { gap: { $type: 'dimension', $value: '{metrics.space.4}' } } } });
  assert.deepEqual(s.get('light', 'vendor.demo.gap'), loadDefaults('0.1')['metrics.space.4']);
  assert.throws(
    () => whiteBlueWith(colourAlias('tint', 'syntax.type')).tokens('light'),
    /vendor\.demo\.tint: alias target syntax\.type is a role the sheet leaves out, and no fallback or default gives it a value/,
  );
});

test('an alias to a path that is neither in the sheet nor a schema role is still an error', () => {
  assert.throws(
    () => whiteBlueWith(colourAlias('tint', 'accent.nowhere')).tokens('light'),
    /white-blue \(light\): vendor\.demo\.tint: alias target accent\.nowhere does not exist/,
  );
});

test('an alias cycle through a fallback is still an error', () => {
  // accent.visited is left out and falls back to accent.default, which aliases it.
  const doc = JSON.parse(readFileSync(join(fixtures, 'schema-examples', 'white-blue.otheme.json'), 'utf8'));
  doc.sets.base.sources[0].accent.default.$value = '{accent.visited}';
  assert.throws(() => readSheet(doc).tokens('light'), /alias cycle: (.* -> )?accent\.default -> accent\.visited -> accent\.default$/);
});

test('a target reads a vendor token that aliases a left-out role, and --explain names the sheet', () => {
  const s = whiteBlueWith(colourAlias('tint', 'accent.visited'));
  const view = sheetView(s);
  assert.deepEqual(view.get('light', 'vendor.demo.tint'), s.get('light', 'accent.default'));
  assert.deepEqual(view.get('light', 'accent.visited'), s.get('light', 'accent.default'));
  assert.deepEqual(view.explain().map((u) => [u.path, u.from.light]), [
    ['accent.visited', 'fallback accent.default'],
    ['vendor.demo.tint', 'sheet'],
  ]);
});

test('an optional placeholder leaves out its line when the sheet has no value', () => {
  const s = readSheet(makeSheet({ light: { a: { $type: 'color', b: { $value: rgb('#000000') } } } }));
  const r = (src) => render(parse(src, 't.css'), s, 'light');
  assert.equal(r('x\n  --b: {{ a.b? }};\n  --c: {{ a.c? }};\ny\n'), 'x\n  --b: #000000;\ny\n');
  assert.equal(r('{{ a.c? | hex }} first\nsecond'), 'second');
  assert.throws(() => r('{{ $style? }}'), /only a token path or a release value can be optional/);
  assert.throws(() => r('{{ a.c }}'), /unknown token path a\.c/);
});

for (const name of TARGETS) {
  test(`${name}: every token it uses is a schema role or its own vendor token, and each resolves for a sheet that gives only the core roles`, () => {
    const sheet = readSheet(coreOnly(roleList('0.1')), 'core-only');
    const { used } = build(sheet, name);
    const roles = roleList('0.1');
    for (const u of used) {
      if (u.path.startsWith('vendor.')) {
        // Only a vendor token its own manifest declares: the core-only sheet gives none, so its fallback is used.
        assert.ok(u.path.startsWith(`vendor.${name}.`), `${name} reads ${u.path}, another program's vendor token`);
        assert.ok(u.vendor, `${name} reads ${u.path}, which its manifest does not declare`);
        for (const how of Object.values(u.from)) assert.match(how, /^(fallback [a-z0-9.-]+|default)$/, u.path);
        continue;
      }
      assert.ok(u.role, `${name} reads ${u.path}, which is not a schema role`);
      for (const [scheme, how] of Object.entries(u.from)) {
        if (how.startsWith('absent')) {
          assert.ok(COLOUR_GROUPS_WITHOUT_DEFAULTS.includes(roles[u.path].group), `${scheme}: ${u.path} is absent`);
        } else if (roles[u.path].core) assert.equal(how, 'sheet', `${scheme}: ${u.path}`);
        else assert.ok(how === 'default' || how.startsWith('fallback '), `${scheme}: ${u.path} came from ${how}`);
      }
    }
  });
}

test('white-blue: both targets build in both schemes from the sheet, its fallbacks and the defaults', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const qt = build(sheet, 'qt');
  const steam = build(sheet, 'steam');

  // The sheet: its accent, and in steam its 35px rows.
  for (const scheme of ['White-Blue', 'White-Blue-Dark']) assert.match(qt.file(`${scheme}.qss`), /#00acff/);
  assert.match(steam.file('libraryroot.custom.css'), /--theme-accent-default: #00acff;/);
  assert.match(steam.file('libraryroot.custom.css'), /height: 35px !important;/);

  // The fallbacks: the selected row and the visited link.
  for (const t of [qt, steam]) assert.equal(sources(t.used)['accent.visited'], 'fallback accent.default');
  assert.equal(sources(qt.used)['surface.selected'], 'fallback surface.navigation-hover');
  // White-blue's surface.navigation-hover is #00acff in both schemes.
  assert.match(qt.file('White-Blue.qss'), /selection-background-color: #00acff;/);

  // Text on a selected row and on a hovered menu item is the sheet's on-fill white, not the accent.
  assert.equal(sources(qt.used)['text.on-selected'], 'sheet');
  assert.equal(sources(qt.used)['text.on-navigation-hover'], 'sheet');
  for (const scheme of ['White-Blue', 'White-Blue-Dark']) {
    const qss = qt.file(`${scheme}.qss`);
    const rule = (selector) => qss.slice(qss.indexOf(`\n${selector} {`)).split('}')[0];
    assert.match(rule('QAbstractItemView::item:selected'), /^    color: #ffffff;/m);
    assert.doesNotMatch(rule('QAbstractItemView::item:selected'), /^    color: #00acff;/m);
    assert.match(rule('QAbstractItemView'), /selection-color: #ffffff;/);
    assert.match(rule('QMenu::item:selected'), /^    color: #ffffff;/m);
  }
  // In steam, text on a hovered row or tab takes the same role.
  assert.equal(sources(steam.used)['text.on-navigation-hover'], 'sheet');
  const friends = steam.file('friends.custom.css');
  assert.match(friends, /--theme-text-on-navigation-hover: #ffffff;/);
  assert.match(friends.slice(friends.indexOf('\n.friend:hover {')), /^\.friend:hover \{[^}]*color: var\(--theme-text-on-navigation-hover\)/m);
  for (const s of ['light', 'dark']) {
    for (const arrow of ['branch-open-selected', 'branch-closed-selected']) {
      assert.match(qt.file(`assets/${s}/${arrow}.svg`), /stroke="#ffffff"/);
    }
  }

  // The shared defaults: the title bar and the small radius, which white-blue does not give.
  assert.equal(sources(qt.used)['metrics.title-bar.height'], 'default');
  assert.match(qt.file('White-Blue.qss'), /min-height: 34px;/);
  assert.equal(sources(steam.used)['metrics.radius.small'], 'default');
  assert.match(steam.file('libraryroot.custom.css'), /4px/);

  // The colour groups with no default are left out, with their lines.
  assert.doesNotMatch(steam.file('libraryroot.custom.css'), /--theme-syntax-|--theme-shell-/);
});

test('white-blue: lightdm writes both schemes in one file, with the sheet\'s values, its fallbacks and the defaults', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const lightdm = build(sheet, 'lightdm');
  const tokens = lightdm.file('tokens.css');
  const block = (selector) => tokens.slice(tokens.indexOf(`${selector} {`)).split('}')[0];

  // The sheet's accent in both schemes, and in the select arrow, percent-encoded.
  for (const selector of [':root', ':root[data-scheme="dark"]', ':root[data-scheme="light"]', ':root:not([data-scheme="light"])']) {
    assert.match(block(selector), /--theme-accent-default: #00acff;/, selector);
    assert.match(block(selector), /stroke='%2300acff'/, selector);
  }

  // Text on a hovered icon button is the hover text role, white on white-blue's blue.
  assert.equal(sources(lightdm.used)['text.on-navigation-hover'], 'sheet');
  assert.match(tokens, /--theme-text-on-navigation-hover: #ffffff;/);
  const style = lightdm.file('style.css');
  assert.match(style.slice(style.indexOf('\n.icon-button:hover {')), /^\.icon-button:hover \{[^}]*color: var\(--theme-text-on-navigation-hover\)/m);

  // The shared defaults: the spacing scale and the durations, which white-blue does not give.
  for (const path of ['metrics.space.8', 'metrics.duration.fast', 'metrics.duration.slow']) assert.equal(sources(lightdm.used)[path], 'default', path);
  assert.match(tokens, /--theme-metrics-duration-slow: 300ms;/);
  assert.match(lightdm.file('index.html'), /<title>White Blue<\/title>/);
});

test('white-blue: trilium sets Trilium\'s variables from the sheet, its fallbacks and the defaults', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const trilium = build(sheet, 'trilium');
  const css = trilium.file('White-Blue.css');
  assert.match(css, /#appTheme=White Blue/);
  assert.match(css, /--theme-accent-default: #00acff;/);
  assert.match(css, /--main-background-color: var\(--theme-surface-default\) !important;/);

  // Text on the hover fill takes the hover text role: white on white-blue's blue.
  assert.equal(sources(trilium.used)['text.on-navigation-hover'], 'sheet');
  assert.match(css, /--theme-text-on-navigation-hover: #ffffff;/);
  for (const name of ['--hover-item-text-color', '--active-item-text-color', '--launcher-pane-vert-button-hover-color', '--right-pane-item-hover-color']) {
    assert.match(css, new RegExp(`${name}: var\\(--theme-text-on-navigation-hover\\) !important;`), name);
  }
  // The selected note in the tree is on the content surface, so it keeps the heading text under the pointer.
  assert.match(css, /span\.fancytree-node\.fancytree-active:hover \{\n    color: var\(--theme-text-heading\) !important;/);

  // The fallback: white-blue gives no vendor.trilium.badge-execute, so the execute badge reads
  // accent.visited, which white-blue leaves to accent.default.
  assert.equal(sources(trilium.used)['vendor.trilium.badge-execute'], 'fallback accent.default');
  assert.match(css, /--badge-execute-background-color: var\(--theme-vendor-trilium-badge-execute\) !important;/);
  // The shared defaults: spacing and corners, which white-blue does not give.
  for (const path of ['metrics.space.1', 'metrics.radius.small']) assert.equal(sources(trilium.used)[path], 'default', path);
});

test('trilium: the dark scheme is a media query, and the popup shadow opacity is the card shadow\'s alpha', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const css = build(sheet, 'trilium').file('Halon.css');
  const media = css.indexOf('@media (prefers-color-scheme: dark) {');
  const [light, dark] = ['light', 'dark'].map((s) => text(sheet, s, 'surface.root'));
  assert.notEqual(light, dark);
  assert.match(css.slice(0, media), new RegExp(`--theme-surface-root: ${light};`));
  assert.match(css.slice(media).split('}')[0], new RegExp(`--theme-surface-root: ${dark};`));
  const alpha = (s) => render(parse('{{ shadow.card | alpha }}', 't'), sheet, s);
  assert.match(css.slice(0, media), new RegExp(`--dropdown-shadow-opacity: ${alpha('light')} !important;`));
  assert.match(css.slice(media).split('}')[0], new RegExp(`--dropdown-shadow-opacity: ${alpha('dark')} !important;`));
});

test('lightdm: each block of tokens.css holds its own scheme', () => {
  // White-blue's two schemes give the same colours, so this reads Halon's sheet.
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const tokens = build(sheet, 'lightdm').file('tokens.css');
  const block = (selector) => tokens.slice(tokens.indexOf(`${selector} {`)).split('}')[0];
  const [light, dark] = ['light', 'dark'].map((s) => text(sheet, s, 'surface.root'));
  assert.notEqual(light, dark);
  assert.match(block(':root'), new RegExp(`--theme-surface-root: ${light};`));
  assert.match(block(':root[data-scheme="light"]'), new RegExp(`--theme-surface-root: ${light};`));
  assert.match(block(':root[data-scheme="dark"]'), new RegExp(`--theme-surface-root: ${dark};`));
  assert.match(block(':root:not([data-scheme="light"])'), new RegExp(`--theme-surface-root: ${dark};`));
});

test('halon: surface.selected and accent.visited come from its own sheet, the row text roles from heading text', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const used = sources(build(sheet, 'qt').used);
  assert.equal(used['surface.selected'], 'sheet');
  assert.equal(used['accent.visited'], 'sheet');
  // Halon gives neither text role for a hovered or selected row, so both fall back to text.heading.
  const fallbacks = { 'text.on-navigation-hover': 'fallback text.heading', 'text.on-selected': 'fallback text.heading' };
  for (const [path, how] of Object.entries(fallbacks)) assert.equal(used[path], how, path);
  const others = Object.entries(used).filter(([path]) => !(path in fallbacks));
  assert.ok(!others.some(([, how]) => how === 'default' || how.startsWith('fallback')), 'Halon gives every other role the targets use');
});

test('white-blue: lmms writes one style sheet per scheme, and leaves out the clip colours it has no syntax roles for', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const lmms = build(sheet, 'lmms');
  assert.deepEqual(lmms.files.map((f) => f.path).sort(), ['White-Blue-Dark/style.css', 'White-Blue/style.css']);
  const css = lmms.file('White-Blue/style.css');
  assert.match(css, /White Blue for LMMS, light scheme/);
  assert.match(css, /qproperty-highlight: #00acff;/);
  // Qt reads an rgba() alpha from 0 to 255.
  assert.match(css, /qproperty-markedSemitoneColor: rgba\(0, 172, 255, 36\);/);
  // The automation clip reads accent.visited, which white-blue leaves to accent.default.
  assert.equal(sources(lmms.used)['accent.visited'], 'fallback accent.default');
  assert.match(css, /lmms--gui--AutomationClipView \{\n\tbackground-color: #00acff;/);
  // White-blue gives no syntax colours, so the other clip kinds keep LMMS's own.
  assert.doesNotMatch(css, /lmms--gui--(Midi|Sample|Pattern)ClipView \{\n\tbackground-color/);
  for (const path of ['syntax.string', 'syntax.number', 'syntax.type']) assert.equal(sources(lmms.used)[path], 'absent, its line left out', path);
  for (const path of ['metrics.radius.small', 'font.size.label']) assert.equal(sources(lmms.used)[path], 'default', path);
});

test('lmms: piano keys read the light scheme for white keys and the dark scheme for black keys, in both schemes', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const lmms = build(sheet, 'lmms');
  const white = text(sheet, 'light', 'surface.default');
  const black = text(sheet, 'dark', 'surface.root');
  for (const path of ['Halon/style.css', 'Halon-Dark/style.css']) {
    const css = lmms.file(path);
    assert.match(css, new RegExp(`qproperty-whiteKeyInactiveBackground: ${white};`), path);
    assert.match(css, new RegExp(`qproperty-blackKeyInactiveBackground: ${black};`), path);
  }
  // The darker band of the song editor is the content surface mixed part way to the navigation surface.
  const band = (scheme) => render(parse('{{ surface.navigation | at 0.55 over surface.default }}', 't'), sheet, scheme);
  assert.match(lmms.file('Halon/style.css'), new RegExp(`qproperty-darkerColor: ${band('light')};`));
  assert.match(lmms.file('Halon-Dark/style.css'), new RegExp(`qproperty-darkerColor: ${band('dark')};`));
});

test('white-blue: firefox writes one add-on holding both schemes, with the sheet\'s values, its fallbacks and the defaults', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const firefox = build(sheet, 'firefox');
  assert.deepEqual(firefox.files.map((f) => f.path).sort(), ['icon.svg', 'manifest.json', 'userChrome.css']);
  const manifest = JSON.parse(firefox.file('manifest.json'));
  assert.equal(manifest.name, 'White Blue');
  assert.equal(manifest.theme.properties.color_scheme, 'light');
  assert.equal(manifest.dark_theme.properties.color_scheme, 'dark');
  assert.equal(manifest.theme.colors.icons_attention, '#00acff');
  assert.equal(manifest.theme.colors.button_background_active, 'rgba(0, 172, 255, 0.25)');
  // Text on the address bar and on a highlighted popup row is the hover text role: white on white-blue's blue.
  assert.equal(sources(firefox.used)['text.on-navigation-hover'], 'sheet');
  for (const key of ['toolbar_field_text', 'toolbar_field_text_focus', 'popup_highlight_text']) {
    assert.equal(manifest.theme.colors[key], '#ffffff', key);
  }
  // The icon is drawn from the light scheme.
  assert.match(firefox.file('icon.svg'), /<rect width="64" height="64" rx="10" fill="#00acff"\/>/);
  // userChrome.css: the sheet's row height, and the shared default for the title bar it does not give.
  const css = firefox.file('userChrome.css');
  assert.match(css, /--theme-metrics-row-height: 35px;/);
  assert.equal(sources(firefox.used)['metrics.title-bar.height'], 'default');
  assert.match(css, /--theme-metrics-title-bar-height: 34px;/);
  assert.doesNotMatch(css, /#[0-9a-f]{6}|rgba?\(/, 'userChrome.css names no colour');
});

test('firefox: "theme" reads the light scheme and "dark_theme" the dark one, whatever scheme is built', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const [light, dark] = ['light', 'dark'].map((s) => text(sheet, s, 'surface.navigation'));
  assert.notEqual(light, dark);
  for (const schemes of [['light'], ['dark'], ['light', 'dark']]) {
    const manifest = JSON.parse(build(sheet, 'firefox', schemes).file('manifest.json'));
    assert.equal(manifest.theme.colors.frame, light, schemes.join());
    assert.equal(manifest.dark_theme.colors.frame, dark, schemes.join());
  }
});

// A VS Code theme file is JSON with comments: the banner's line comments are stripped before parsing.
const jsonc = (s) => JSON.parse(s.replace(/^\/\/.*\n/gm, ''));

test('white-blue: vscode writes a manifest and one theme per scheme, leaving out the syntax colours it has no roles for', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const vscode = build(sheet, 'vscode');
  assert.deepEqual(vscode.files.map((f) => f.path).sort(), ['package.json', 'themes/dark-color-theme.json', 'themes/light-color-theme.json']);
  const manifest = JSON.parse(vscode.file('package.json'));
  assert.equal(manifest.displayName, 'White Blue');
  assert.deepEqual(manifest.contributes.themes.map((t) => [t.label, t.uiTheme, t.path]), [
    ['White Blue Light', 'vs', './themes/light-color-theme.json'],
    ['White Blue Dark', 'vs-dark', './themes/dark-color-theme.json'],
  ]);
  const theme = jsonc(vscode.file('themes/light-color-theme.json'));
  assert.equal(theme.name, 'White Blue Light');
  assert.equal(theme.type, 'light');
  assert.equal(theme.colors.focusBorder, '#00acff');
  // An opacity gives #rrggbbaa, the only translucent form VS Code reads.
  assert.equal(theme.colors['button.hoverBackground'], '#00acffd9');
  // A selected row is surface.selected, a fallback to the navigation hover, with text.on-selected on it.
  assert.equal(sources(vscode.used)['surface.selected'], 'fallback surface.navigation-hover');
  assert.equal(theme.colors['list.activeSelectionBackground'], '#00acff');
  assert.equal(theme.colors['list.activeSelectionForeground'], '#ffffff');
  assert.equal(theme.colors['list.hoverForeground'], '#ffffff');
  // White-blue gives no syntax colours: those lines are left out and VS Code keeps its own.
  for (const path of ['syntax.type', 'syntax.string', 'syntax.number']) {
    assert.equal(sources(vscode.used)[path], 'absent, its line left out', path);
  }
  assert.ok(!('symbolIcon.classForeground' in theme.colors));
  // It gives no terminal colours either: each takes its fallback, so all sixteen ANSI colours are written.
  assert.equal(sources(vscode.used)['terminal.black'], 'fallback text.on-light');
  assert.equal(sources(vscode.used)['terminal.bright-white'], 'fallback text.secondary');
  assert.equal(theme.colors['terminal.ansiRed'], '#00acff');
  assert.equal(Object.keys(theme.colors).filter((k) => /^terminal\.ansi/.test(k)).length, 16);
  assert.equal(theme.colors['terminal.background'], '#ffffff');
  const strings = theme.tokenColors.find((t) => t.scope.includes('string'));
  assert.deepEqual(strings.settings, {});
  assert.equal(theme.semanticTokenColors.keyword, '#00acff');
  assert.ok(!('string' in theme.semanticTokenColors));
});

test('vscode: highlights read the accent at a stronger opacity in the dark scheme', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const vscode = build(sheet, 'vscode');
  const [light, dark] = ['light', 'dark'].map((s) => jsonc(vscode.file(`themes/${s}-color-theme.json`)));
  const hex = (scheme, path, opacity) => render(parse(`{{ ${path} | hex ${opacity} }}`, 't'), sheet, scheme);
  assert.equal(light.colors['editor.wordHighlightBackground'], hex('light', 'accent.default', '0.06'));
  assert.equal(dark.colors['editor.wordHighlightBackground'], hex('dark', 'accent.default', '0.12'));
  assert.equal(light.colors['editor.findMatchBorder'], '#00000000');
  assert.equal(dark.colors['editor.findMatchBorder'], text(sheet, 'dark', 'accent.default'));
  // Halon gives the terminal and syntax roles, so every ANSI colour and syntax colour is written.
  assert.equal(dark.colors['terminal.ansiMagenta'], text(sheet, 'dark', 'terminal.magenta'));
  assert.equal(light.semanticTokenColors.string, text(sheet, 'light', 'syntax.string'));
  // A disabled control is the body text at half opacity over the content surface.
  const half = render(parse('{{ text.body | at 0.5 over surface.default }}', 't'), sheet, 'light');
  assert.equal(light.colors.disabledForeground, half);
});

test('tilix: one scheme file per scheme, in upper-case hex, its palette the terminal roles', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const tilix = build(sheet, 'tilix');
  assert.deepEqual(tilix.files.map((f) => f.path).sort(), ['Halon-Dark.json', 'Halon.json']);
  const upper = (scheme, path) => text(sheet, scheme, path).toUpperCase();
  const dark = JSON.parse(tilix.file('Halon-Dark.json'));
  assert.equal(dark.name, 'Halon Dark');
  assert.equal(dark['background-color'], upper('dark', 'surface.default'));
  assert.equal(dark['badge-color'], upper('dark', 'accent.visited'));
  const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  const roles = [...names, ...names.map((n) => `bright-${n}`)].map((n) => `terminal.${n}`);
  assert.deepEqual(dark.palette, roles.map((path) => upper('dark', path)));
  assert.equal(JSON.parse(tilix.file('Halon.json')).palette[4], upper('light', 'terminal.blue'));
});

// Tilix needs all sixteen palette colours: each scheme file must parse as JSON with exactly sixteen.
const tilixPalettes = (sheet) => {
  const tilix = build(sheet, 'tilix');
  return tilix.files.map((f) => {
    const scheme = JSON.parse(f.contents);
    assert.equal(scheme.palette.length, 16, f.path);
    for (const c of scheme.palette) assert.match(c, /^#[0-9A-F]{6}$/, f.path);
    return scheme.palette;
  });
};
const TERMINAL = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

test('tilix: Halon gives valid JSON with sixteen palette colours, all from its own terminal roles', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  assert.equal(tilixPalettes(sheet).length, 2);
  const { used } = build(sheet, 'tilix');
  for (const u of used.filter((x) => x.path.startsWith('terminal.'))) assert.equal(sources([u])[u.path], 'sheet', u.path);
});

test('white-blue: tilix writes valid JSON with sixteen palette colours, from the terminal roles\' fallbacks', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const tilix = build(sheet, 'tilix');
  const light = JSON.parse(tilix.file('White-Blue.json'));
  assert.equal(light.name, 'White Blue');
  assert.equal(light['cursor-background-color'], '#00ACFF');
  assert.equal(light['highlight-foreground-color'], '#FFFFFF');
  assert.equal(sources(tilix.used)['accent.visited'], 'fallback accent.default');
  for (const palette of tilixPalettes(sheet)) {
    assert.deepEqual(palette, ['#222222', ...Array(6).fill('#00ACFF'), '#222222', '#222222', ...Array(6).fill('#00ACFF'), '#222222']);
  }
  const from = sources(tilix.used);
  assert.equal(from['terminal.black'], 'fallback text.on-light');
  assert.equal(from['terminal.red'], 'fallback status.danger');
  assert.equal(from['terminal.magenta'], 'fallback accent.default');
  assert.equal(from['terminal.cyan'], 'fallback status.info');
  assert.equal(from['terminal.white'], 'fallback text.secondary');
  assert.equal(from['terminal.bright-red'], 'fallback status.danger');
});

test('tilix: a sheet missing only terminal.bright-white gives valid JSON, its bright white the white', () => {
  const doc = JSON.parse(readFileSync(join(fixtures, 'halon', 'halon.otheme.json'), 'utf8'));
  let removed = 0;
  const parts = [...doc.sets.base.sources, ...Object.values(doc.modifiers.scheme.contexts).flat()];
  for (const part of parts) {
    if (part.terminal && 'bright-white' in part.terminal) {
      delete part.terminal['bright-white'];
      removed++;
    }
  }
  assert.ok(removed > 0, 'the fixture gives terminal.bright-white');
  const sheet = readSheet(doc, 'halon without bright-white');
  for (const palette of tilixPalettes(sheet)) {
    assert.equal(palette[15], palette[7]);
  }
  const from = sources(build(sheet, 'tilix').used);
  assert.equal(from['terminal.bright-white'], 'fallback terminal.white');
  for (const n of TERMINAL) assert.equal(from[`terminal.${n}`], 'sheet', n);
});

// A base16 scheme file as { key: value }, its palette flattened: each line is `key: "value"`, the palette's
// sixteen indented under `palette:`.
const base16 = (yaml) =>
  Object.fromEntries([...yaml.matchAll(/^ *([A-Za-z0-9]+): "([^"]*)"$/gm)].map((m) => [m[1], m[2]]));
const SLOTS = [...Array(16).keys()].map((i) => `base0${i.toString(16).toUpperCase()}`);
const BASE16_ROLES = [
  'surface.default', 'surface.secondary', 'surface.selected', 'text.tertiary',
  'text.secondary', 'text.body', 'text.heading', 'text.heading',
  'terminal.red', 'status.warning', 'terminal.yellow', 'terminal.green',
  'terminal.cyan', 'terminal.blue', 'terminal.magenta', 'terminal.red',
];

test('base16: one scheme file per scheme, its sixteen colours read from roles every sheet has', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const b16 = build(sheet, 'base16');
  assert.deepEqual(b16.files.map((f) => f.path).sort(), ['Halon-Dark.yaml', 'Halon.yaml']);
  for (const [path, scheme, name] of [['Halon.yaml', 'light', 'Halon'], ['Halon-Dark.yaml', 'dark', 'Halon Dark']]) {
    const s = base16(b16.file(path));
    assert.equal(s.system, 'base16');
    assert.equal(s.name, name);
    assert.equal(s.variant, scheme);
    assert.deepEqual(SLOTS.map((slot) => s[slot]), BASE16_ROLES.map((role) => text(sheet, scheme, role)));
    for (const slot of SLOTS) assert.match(s[slot], /^#[0-9a-f]{6}$/);
  }
  // The six hues are Halon's own terminal colours; it reads no other optional colour group.
  assert.equal(sources(b16.used)['terminal.magenta'], 'sheet');
  assert.deepEqual(b16.used.filter((u) => /^(syntax|shell|chart)\./.test(u.path)), []);
});

test('base16: a translucent colour is written as the opaque colour it shows on the default surface', () => {
  const doc = JSON.parse(readFileSync(join(fixtures, 'halon', 'halon.otheme.json'), 'utf8'));
  // Halon's light terminal.red at half opacity: #dc2626 over its default surface, #ffffff.
  doc.modifiers.scheme.contexts.light[0].terminal.red.$value = rgb('#dc2626', 0.5);
  const sheet = readSheet(doc, 'halon with a translucent red');
  const s = base16(build(sheet, 'base16').file('Halon.yaml'));
  assert.equal(s.base08, '#ee9393');
  assert.equal(s.base0F, '#ee9393');
  for (const slot of SLOTS) assert.match(s[slot], /^#[0-9a-f]{6}$/, slot);
});

test('white-blue: base16 writes all sixteen colours, from the sheet and its fallbacks', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const b16 = build(sheet, 'base16');
  const light = base16(b16.file('White-Blue.yaml'));
  assert.equal(light.name, 'White Blue');
  for (const slot of SLOTS) assert.match(light[slot], /^#[0-9a-f]{6}$/);
  assert.equal(light.base00, '#ffffff');
  assert.equal(light.base05, '#222222');
  assert.equal(sources(b16.used)['surface.selected'], 'fallback surface.navigation-hover');
  // No terminal colours: each hue takes its fallback, and the yellow is the orange.
  assert.equal(sources(b16.used)['terminal.red'], 'fallback status.danger');
  assert.equal(sources(b16.used)['terminal.magenta'], 'fallback accent.default');
  assert.equal(sources(b16.used)['terminal.yellow'], 'fallback status.warning');
  assert.equal(light.base0A, light.base09);
  assert.equal(base16(b16.file('White-Blue-Dark.yaml')).variant, 'dark');
});

// The cinnamon target's stripped stock sheet, without the template comments that open it.
const cinnamonStock = () =>
  readFileSync(join(fixtures, '..', '..', 'templates', 'cinnamon', 'stock', 'cinnamon-6.8.6.css'), 'utf8').replace(/^(\{\{![^\n]*\}\}\n)+/, '');

test('cinnamon: each cinnamon.css is the stripped stock sheet, unchanged, then the style\'s rules', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const cinnamon = build(sheet, 'cinnamon');
  const stock = cinnamonStock();
  assert.ok(stock.startsWith('stage {'));
  for (const [path, scheme] of [['Halon/cinnamon/cinnamon.css', 'light'], ['Halon-Dark/cinnamon/cinnamon.css', 'dark']]) {
    const css = cinnamon.file(path);
    const at = css.indexOf(stock);
    assert.ok(at > 0, `${path} holds the stripped stock sheet`);
    assert.match(css.slice(0, at), /GNU General Public License, version 2 or later/);
    // Every colour in the file is in the style's part.
    assert.doesNotMatch(stock, /#[0-9a-f]{3,8}\b|rgba?\(|\b(color|background-color|box-shadow)\s*:/i);
    assert.match(css.slice(at + stock.length), new RegExp(`#panel \\{\\n    background-color: ${text(sheet, scheme, 'shell.default')};`));
  }
  assert.match(cinnamon.file('Halon/cinnamon/checkbox.svg'), new RegExp(`fill="${text(sheet, 'light', 'accent.default')}"`));
});

test('white-blue: cinnamon writes a theme folder per scheme, and leaves out the shell lines it has no roles for', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const cinnamon = build(sheet, 'cinnamon');
  const paths = cinnamon.files.map((f) => f.path);
  for (const dir of ['White-Blue', 'White-Blue-Dark']) {
    assert.ok(paths.includes(join(dir, 'cinnamon', 'cinnamon.css')), dir);
    assert.equal(paths.filter((p) => p.startsWith(join(dir, 'cinnamon')) && p.endsWith('.svg')).length, 14, dir);
  }
  const css = cinnamon.file(join('White-Blue', 'cinnamon', 'cinnamon.css'));
  assert.match(css, /White Blue, light scheme, for Cinnamon/);
  assert.match(cinnamon.file(join('White-Blue', 'cinnamon', 'checkbox.svg')), /fill="#00acff"/);
  // White-blue gives no shell colours: the panel keeps no colour of its own, and no stock one either.
  for (const path of ['shell.default', 'shell.hover', 'shell.card']) assert.equal(sources(cinnamon.used)[path], 'absent, its line left out', path);
  assert.match(css, /#panel \{\n    color: #222222;/);
  // The shared defaults: the small icon size and the radii, which white-blue does not give.
  for (const path of ['metrics.icon.small', 'metrics.radius.small', 'font.size.control']) assert.equal(sources(cinnamon.used)[path], 'default', path);
});

// The gtk target's stripped stock sheets, without the template comments that open each.
const gtkStock = (name) =>
  readFileSync(join(fixtures, '..', '..', 'templates', 'gtk', 'stock', `${name}.css`), 'utf8').replace(/^(\{\{![^\n]*\}\}\n)+/, '');

test('gtk: each base sheet is a stripped GTK stock sheet, unchanged, after a banner naming its licence', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const gtk = build(sheet, 'gtk');
  for (const [base, stock] of [
    ['adwaita3-light', 'gtk-3.24.52-light'],
    ['adwaita3-dark', 'gtk-3.24.52-dark'],
    ['default4-light', 'gtk-4.22.4-light'],
    ['default4-dark', 'gtk-4.22.4-dark'],
  ]) {
    const css = gtk.file(`Halon/shared/base/${base}.css`);
    const text = gtkStock(stock);
    assert.ok(text.length > 100000, stock);
    assert.ok(css.endsWith(text), `${base} ends with ${stock}`);
    assert.match(css.slice(0, css.length - text.length), /GNU Lesser General Public License, version 2\.1 or later/);
    // No colour in any declaration's value, and no colour property or named colour.
    assert.doesNotMatch(text, /:[^;{}]*(#[0-9a-fA-F]{3,8}\b|(?<![-\w])rgba?\()|@define-color|(?<![-\w.#&])(color|background-color|box-shadow)\s*:/, stock);
  }
});

test('gtk: each theme folder holds the files its entry files import; the light folder also holds the dark variant', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const gtk = build(sheet, 'gtk');
  const paths = gtk.files.map((f) => f.path);
  assert.equal(paths.length, 39);
  assert.match(gtk.file('Halon/gtk-3.0/gtk.css'), /url\("\.\.\/shared\/_tokens-light\.css"\)/);
  assert.match(gtk.file('Halon/gtk-3.0/gtk-dark.css'), /url\("\.\.\/shared\/_tokens-dark\.css"\)/);
  assert.match(gtk.file('Halon-Dark/gtk-4.0/gtk.css'), /url\("\.\.\/shared\/_tokens-dark\.css"\)/);
  // The dark folder holds only the dark scheme's files, and the same text as the light folder's copies.
  assert.deepEqual(paths.filter((p) => p.startsWith('Halon-Dark/') && /-light\./.test(p)), []);
  for (const p of paths.filter((p) => p.startsWith('Halon-Dark/shared/'))) {
    assert.equal(gtk.file(p), gtk.file(p.replace('Halon-Dark/', 'Halon/')), p);
  }
  assert.equal(gtk.file('Halon-Dark/index.theme').match(/^GtkTheme=(.*)$/m)[1], 'Halon-Dark');
  // Every colour the rules name is one the token files define, or one of GTK's own names they set.
  const defined = new Set([...gtk.file('Halon/shared/_tokens-light.css').matchAll(/@define-color (\S+)/g)].map((m) => m[1]));
  for (const f of ['_components.css', '_adwaita-map.css']) {
    for (const [, name] of gtk.file(`Halon/shared/${f}`).matchAll(/@(theme-[a-z-]+)/g)) assert.ok(defined.has(name), `${f}: @${name}`);
  }
  assert.match(gtk.file('Halon/shared/_tokens-dark.css'), new RegExp(`@define-color theme-accent-default +${text(sheet, 'dark', 'accent.default')};`));
  assert.match(gtk.file('Halon/shared/icons/check-dark.svg'), new RegExp(`stroke="${text(sheet, 'dark', 'text.on-fill')}"`));
});

// The files a GTK or Cinnamon theme names by @import or url(), each resolved from the file that names it:
// [{ from, ref, path }]. data: URIs are left out.
const references = (files) =>
  files.flatMap(({ path, contents }) =>
    !path.endsWith('.css')
      ? []
      : [...contents.matchAll(/@import\s+url\(\s*"([^"]+)"\s*\)|url\(\s*["']?([^"')]+)["']?\s*\)/g)]
          .map((m) => m[1] ?? m[2])
          .filter((ref) => !ref.startsWith('data:'))
          .map((ref) => ({ from: path, ref, path: normalize(join(dirname(path), ref)) })),
  );

// A sheet with the light scheme only.
const lightOnly = () => {
  const doc = JSON.parse(readFileSync(join(fixtures, 'halon', 'halon.otheme.json'), 'utf8'));
  delete doc.modifiers.scheme.contexts.dark;
  return readSheet(doc);
};

test('gtk and cinnamon: every @import and url() in a built theme names a file the build writes', () => {
  const halon = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const builds = [
    ['halon, both schemes', halon, ['light', 'dark']],
    ['halon, light only', halon, ['light']],
    ['halon, dark only', halon, ['dark']],
    ['a sheet with one scheme', lightOnly(), ['light']],
  ];
  for (const [label, sheet, schemes] of builds) {
    assert.deepEqual(sheet.schemes.filter((s) => schemes.includes(s)), schemes, label);
    const files = [...build(sheet, 'gtk', schemes).files, ...build(sheet, 'cinnamon', schemes).files];
    const written = new Set(files.map((f) => f.path));
    const refs = references(files);
    assert.ok(refs.length > 20, `${label}: the themes name files`);
    for (const r of refs) assert.ok(written.has(r.path), `${label}: ${r.from} names ${r.ref}, which the build does not write`);
    // A build writes the folder of each scheme it builds, and no other; a folder holds a dark variant only
    // when the dark scheme is built.
    const folders = [...new Set(files.map((f) => f.path.split('/')[0]))].sort();
    assert.deepEqual(folders, schemes.map((s) => (s === 'dark' ? 'Halon-Dark' : 'Halon')).sort(), label);
    const dark = [...written].filter((p) => /dark/.test(p.slice(p.indexOf('/'))));
    if (!schemes.includes('dark')) assert.deepEqual(dark, [], `${label}: no dark file`);
  }
});

test('a style name with a space makes file and folder names with a hyphen', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  for (const name of ['qt', 'lmms', 'tilix', 'base16', 'trilium', 'cinnamon', 'gtk']) {
    const paths = build(sheet, name).files.map((f) => f.path);
    assert.ok(paths.every((p) => !p.includes(' ')), `${name}: ${paths.find((p) => p.includes(' '))}`);
    assert.ok(paths.some((p) => p.includes('White-Blue')), name);
  }
  const gtk = build(sheet, 'gtk');
  assert.equal(gtk.file('White-Blue-Dark/index.theme').match(/^GtkTheme=(.*)$/m)[1], 'White-Blue-Dark');
  assert.equal(gtk.file('White-Blue/index.theme').match(/^Name=(.*)$/m)[1], 'White Blue');
});

test('gtk and cinnamon write one theme folder between them, with no file in common', () => {
  const sheet = loadSheet(join(fixtures, 'halon', 'halon.otheme.json'));
  const gtk = new Set(build(sheet, 'gtk').files.map((f) => f.path));
  for (const { path } of build(sheet, 'cinnamon').files) {
    assert.ok(!gtk.has(path), path);
    assert.ok(gtk.has(join(path.split('/')[0], 'index.theme')), `${path}: gtk writes its folder's index.theme`);
  }
});

test('white-blue: gtk leaves out the shell and syntax colours it has no roles for, and takes the rest from fallbacks and defaults', () => {
  const sheet = loadSheet(join(fixtures, 'schema-examples', 'white-blue.otheme.json'));
  const gtk = build(sheet, 'gtk');
  const tokens = gtk.file(join('White-Blue', 'shared', '_tokens-light.css'));
  for (const path of ['shell.default', 'shell.hover', 'shell.card', 'syntax.type', 'syntax.string', 'syntax.number']) {
    assert.equal(sources(gtk.used)[path], 'absent, its line left out', path);
    assert.doesNotMatch(tokens, new RegExp(`theme-${path.replace('.', '-')} `), path);
  }
  assert.equal(sources(gtk.used)['surface.selected'], 'fallback surface.navigation-hover');
  assert.equal(sources(gtk.used)['accent.visited'], 'fallback accent.default');
  for (const path of ['metrics.radius.small', 'metrics.focus-ring.width', 'font.size.control']) assert.equal(sources(gtk.used)[path], 'default', path);
  assert.match(gtk.file(join('White-Blue-Dark', 'gtk-3.0', 'gtk.css')), /url\("\.\.\/shared\/base\/adwaita3-dark\.css"\)/);
});
