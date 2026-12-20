// SPDX-FileCopyrightText: Open Theming Schema contributors
// SPDX-License-Identifier: MPL-2.0

// Values as the engine passes them between filters, and the default text form of each type.
//
// A value is { type, value }: color { r, g, b, alpha } with channels from 0 to 1, dimension and duration
// { value, unit }, number, fontFamily (an array of names), or text (a string, the result of a filter
// that writes text).

const byte = (n) => Math.round(n * 255);
const hex2 = (n) => n.toString(16).padStart(2, '0');
const alphaText = (a) => a.toFixed(2);

// The colour's channels as whole bytes, and its alpha to two places: the precision a written colour has.
export const channels = (c) => [byte(c.r), byte(c.g), byte(c.b)];

// #rrggbb when opaque, rgba(r, g, b, a.aa) when translucent.
export function colourText(c) {
  if (c.alpha >= 1) return '#' + channels(c).map(hex2).join('');
  return `rgba(${channels(c).join(', ')}, ${alphaText(c.alpha)})`;
}

// #rrggbb when opaque, #rrggbbaa when translucent; the alpha is the colour's own times `opacity`.
export function hexText(c, opacity = 1) {
  const out = '#' + channels(c).map(hex2).join('');
  const alpha = c.alpha * opacity;
  return alpha >= 1 ? out : out + hex2(byte(alpha));
}

// rgba(r, g, b, a.aa), always; the alpha is the colour's own times `opacity`.
export function rgbaText(c, opacity = 1) {
  return `rgba(${channels(c).join(', ')}, ${alphaText(c.alpha * opacity)})`;
}

// rgba(r, g, b, A), with the alpha a whole number from 0 to 255, as Qt style sheets read it; the alpha is the
// colour's own times `opacity`.
export function rgbaByteText(c, opacity = 1) {
  return `rgba(${channels(c).join(', ')}, ${byte(c.alpha * opacity)})`;
}

// #aarrggbb, alpha first and always present; the alpha is the colour's own times `opacity`.
export function argbText(c, opacity = 1) {
  return '#' + [byte(c.alpha * opacity), ...channels(c)].map(hex2).join('');
}

// The colour drawn at `opacity` over an opaque background, as an opaque colour. The inputs are taken at
// the precision a written colour has (whole bytes, alpha to two places), so the result is the same as
// blending the written colours.
export function over(c, opacity, background) {
  const k = Number(alphaText(c.alpha)) * opacity;
  const top = channels(c);
  const under = channels(background);
  const [r, g, b] = top.map((v, i) => Math.round(v * k + under[i] * (1 - k)) / 255);
  return { r, g, b, alpha: 1 };
}

// A family name is quoted when it holds a space, as CSS font stacks write it.
const family = (name) => (/\s/.test(name) ? `"${name}"` : name);

// The default text form of a value.
export function text({ type, value }) {
  switch (type) {
    case 'color':
      return colourText(value);
    case 'dimension':
    case 'duration':
      return `${value.value}${value.unit}`;
    case 'number':
      return String(value);
    case 'fontFamily':
      return value.map(family).join(', ');
    case 'text':
      return value;
    default:
      throw new Error(`no text form for type ${type}`);
  }
}
