// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// A small sheet for unit tests: base and the two scheme contexts are given as plain token trees.

export const rgb = (hex, alpha) => {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return { colorSpace: 'srgb', components: n, hex, ...(alpha === undefined ? {} : { alpha }) };
};

export function makeSheet({ base = {}, light = {}, dark = {}, version = '0.1', name = 'Test Style' } = {}) {
  return {
    version: '2025.10',
    name,
    sets: {
      base: {
        $extensions: { 'org.open-theming-schema': { schema: version } },
        sources: [base],
      },
    },
    modifiers: { scheme: { contexts: { light: [light], dark: [dark] }, default: 'light' } },
    resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/scheme' }],
  };
}

// A sheet with a few tokens of each type, used by the template tests.
export const sample = () =>
  makeSheet({
    base: {
      surface: { $type: 'color', navigation: { $value: '{surface.secondary}' } },
      metrics: {
        $type: 'dimension',
        radius: { small: { $value: { value: 4, unit: 'px' } } },
        duration: { $type: 'duration', fast: { $value: { value: 120, unit: 'ms' } } },
      },
      font: {
        $type: 'fontFamily',
        interface: { $value: ['Noto Sans', 'sans-serif'] },
        monospace: { $value: 'monospace' },
        'line-height': { body: { $type: 'number', $value: 1.55 } },
      },
      vendor: { 'some-app': { width: { $type: 'dimension', $value: { value: 248, unit: 'px' } } } },
    },
    light: {
      surface: { $type: 'color', default: { $value: rgb('#ffffff') }, secondary: { $value: rgb('#f1f5f9') } },
      accent: { $type: 'color', default: { $value: rgb('#2563eb') }, 'focus-ring': { $value: rgb('#2563eb', 0.15) } },
      'own-token': { $type: 'color', $value: rgb('#7c3aed') },
    },
    dark: {
      surface: { $type: 'color', default: { $value: rgb('#16213a') }, secondary: { $value: rgb('#060b14') } },
      accent: { $type: 'color', default: { $value: rgb('#60a5fa') }, 'focus-ring': { $value: rgb('#60a5fa', 0.28) } },
      'own-token': { $type: 'color', $value: rgb('#7c3aed') },
    },
  });

// A sheet that gives only the core roles of schema 0.1, every one a colour of its own, the same in both
// schemes.
export function coreOnly(roles) {
  const base = {};
  let n = 0;
  for (const role of Object.values(roles).filter((r) => r.core)) {
    const [group, ...rest] = role.path.split('.');
    base[group] ??= { $type: role.$type };
    n++;
    const hex = '#' + [n * 5, 255 - n * 3, (n * 37) % 256].map((v) => v.toString(16).padStart(2, '0')).join('');
    base[group][rest.join('.')] = { $value: rgb(hex) };
  }
  return makeSheet({ base, name: 'Core Only' });
}
