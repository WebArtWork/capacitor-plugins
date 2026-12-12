import type { BridgeIcon } from './bridge';
import type { Anchor, MarkerIcon } from './definitions';

export const DEFAULT_ANCHOR: Anchor = { x: 0.5, y: 1 };

export interface ResolvedIcon {
  key: string;
  icon: BridgeIcon;
  anchor: Anchor;
}

const PIN_WIDTH = 27;
const PIN_HEIGHT = 43;
const PIN_PATH =
  'M13.5 1C6.6 1 1 6.6 1 13.5c0 4.6 2.1 9 4.7 12.9C8.6 30.9 13.5 42 13.5 42s4.9-11.1 7.8-15.6C23.9 22.5 26 18.1 26 13.5 26 6.6 20.4 1 13.5 1z';

/**
 * Turns an icon of the API into what the platforms render, and a key that is the same for the same image. `base` is
 * the document's base URL: relative URLs and URLs on its origin are files of the app, which the native side reads
 * from its web assets.
 */
export function resolveIcon(icon: MarkerIcon, base: string): ResolvedIcon {
  let bridgeIcon: BridgeIcon;
  let anchor: Anchor = DEFAULT_ANCHOR;
  if ('pin' in icon) {
    const scale = positive(icon.pin.scale) ?? 1;
    bridgeIcon = {
      kind: 'svg',
      source: pinSvg(icon.pin),
      width: round(PIN_WIDTH * scale),
      height: round(PIN_HEIGHT * scale),
    };
  } else if ('svg' in icon) {
    bridgeIcon = { kind: 'svg', source: icon.svg, ...sizeOf(icon.size) };
    anchor = icon.anchor ?? DEFAULT_ANCHOR;
  } else {
    bridgeIcon = { ...sourceOf(icon.url, base), ...sizeOf(icon.size) };
    anchor = icon.anchor ?? DEFAULT_ANCHOR;
  }
  return {
    key: iconKey(bridgeIcon),
    icon: bridgeIcon,
    anchor: { x: clamp01(anchor.x), y: clamp01(anchor.y) },
  };
}

export function sourceOf(
  url: string,
  base: string,
): Pick<BridgeIcon, 'kind' | 'source'> {
  if (/^data:/i.test(url)) {
    return { kind: 'url', source: url };
  }
  let parsed: URL;
  try {
    parsed = new URL(url, base);
  } catch {
    return { kind: 'url', source: url };
  }
  if (parsed.origin === new URL(base).origin) {
    return {
      kind: 'asset',
      source: decodeURIComponent(parsed.pathname).replace(/^\/+/, ''),
    };
  }
  return { kind: 'url', source: parsed.href };
}

export function iconKey(icon: BridgeIcon): string {
  const text = `${icon.kind}\u0000${icon.width ?? ''}\u0000${icon.height ?? ''}\u0000${icon.source}`;
  return `i${hash(text, 0x811c9dc5)}${hash(text, 0x01000193)}`;
}

/** The SVG of a pin icon. Only attributes every SVG renderer of the platforms supports. */
export function pinSvg(pin: {
  background?: string;
  border?: string;
  glyphColor?: string;
  glyph?: string;
}): string {
  const background = color(pin.background) ?? '#EA4335';
  const border = color(pin.border) ?? darker(background);
  const glyph = (pin.glyph ?? '').trim();
  const glyphColor =
    color(pin.glyphColor) ?? (glyph ? '#FFFFFF' : darker(background));
  const centre = glyph
    ? `<text x="13.5" y="18" font-family="Arial, Helvetica, sans-serif" font-size="${glyph.length > 1 ? 11 : 14}" font-weight="bold" text-anchor="middle" fill="${glyphColor}">${escapeXml(glyph)}</text>`
    : `<circle cx="13.5" cy="13.5" r="4.5" fill="${glyphColor}"/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PIN_WIDTH}" height="${PIN_HEIGHT}" viewBox="0 0 ${PIN_WIDTH} ${PIN_HEIGHT}">` +
    `<path d="${PIN_PATH}" fill="${background}" stroke="${border}" stroke-width="1"/>` +
    centre +
    '</svg>'
  );
}

/** The default cluster icon: a circle with a lighter ring and the count, larger for bigger clusters. */
export function clusterIcon(
  count: number,
  fill = '#1A73E8',
  text = '#FFFFFF',
): { svg: string; size: { width: number; height: number }; anchor: Anchor } {
  const size = count < 10 ? 34 : count < 100 ? 40 : count < 1000 ? 46 : 52;
  const label = countLabel(count);
  const fontSize = label.length <= 2 ? 14 : label.length === 3 ? 13 : 12;
  const half = size / 2;
  const background = color(fill) ?? '#1A73E8';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${half}" cy="${half}" r="${half}" fill="${background}" fill-opacity="0.3"/>` +
    `<circle cx="${half}" cy="${half}" r="${half - 5}" fill="${background}" stroke="#FFFFFF" stroke-width="1.5"/>` +
    `<text x="${half}" y="${round(half + fontSize * 0.36)}" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="bold" text-anchor="middle" fill="${color(text) ?? '#FFFFFF'}">${label}</text>` +
    '</svg>';
  return {
    svg,
    size: { width: size, height: size },
    anchor: { x: 0.5, y: 0.5 },
  };
}

/** `7`, `999`, `1.2k`, `12k`. */
export function countLabel(count: number): string {
  if (count < 1000) {
    return String(count);
  }
  if (count < 10000) {
    return `${(Math.floor(count / 100) / 10).toString()}k`;
  }
  return `${Math.floor(count / 1000)}k`;
}

/** A `#rrggbb` color a third darker, or a neutral dark gray when `value` is not a hex color. */
export function darker(value: string): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (!match) {
    return '#5F6368';
  }
  let hex = match[1];
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map(c => c + c)
      .join('');
  }
  const channel = (offset: number) =>
    Math.round(parseInt(hex.slice(offset, offset + 2), 16) * 0.67)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(2)}${channel(4)}`.toUpperCase();
}

function color(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? escapeXml(trimmed) : undefined;
}

function sizeOf(
  size: { width: number; height: number } | undefined,
): Pick<BridgeIcon, 'width' | 'height'> {
  const width = positive(size?.width);
  const height = positive(size?.height);
  return width !== undefined && height !== undefined
    ? { width: round(width), height: round(height) }
    : {};
}

function positive(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hash(text: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}
