import { describe, expect, it } from 'vitest';

import { darker, iconKey, pinSvg, resolveIcon, sourceOf } from '../src/icons';

const base = 'https://localhost/';

describe('sourceOf', () => {
  it('keeps data URLs as they are', () => {
    const url = 'data:image/svg+xml;base64,PHN2Zy8+';
    expect(sourceOf(url, base)).toEqual({ kind: 'url', source: url });
  });

  it('treats relative and same-origin URLs as app files', () => {
    expect(sourceOf('assets/pin.svg', base)).toEqual({
      kind: 'asset',
      source: 'assets/pin.svg',
    });
    expect(sourceOf('/assets/a%20b.png', base)).toEqual({
      kind: 'asset',
      source: 'assets/a b.png',
    });
    expect(sourceOf('https://localhost/icons/x.svg?v=2', base)).toEqual({
      kind: 'asset',
      source: 'icons/x.svg',
    });
    expect(sourceOf('pin.svg', 'capacitor://localhost/app/')).toEqual({
      kind: 'asset',
      source: 'app/pin.svg',
    });
  });

  it('keeps URLs on other origins', () => {
    expect(sourceOf('https://cdn.example.com/pin.png', base)).toEqual({
      kind: 'url',
      source: 'https://cdn.example.com/pin.png',
    });
  });
});

describe('resolveIcon', () => {
  it('gives the same key for the same image and size', () => {
    const a = resolveIcon(
      { url: 'assets/pin.svg', size: { width: 32, height: 40 } },
      base,
    );
    const b = resolveIcon(
      {
        url: '/assets/pin.svg',
        size: { width: 32, height: 40 },
        anchor: { x: 0, y: 0 },
      },
      base,
    );
    expect(a.key).toBe(b.key);
    expect(a.anchor).toEqual({ x: 0.5, y: 1 });
    expect(b.anchor).toEqual({ x: 0, y: 0 });
  });

  it('gives a different key for a different size', () => {
    const a = resolveIcon(
      { svg: '<svg/>', size: { width: 32, height: 32 } },
      base,
    );
    const b = resolveIcon(
      { svg: '<svg/>', size: { width: 48, height: 48 } },
      base,
    );
    expect(a.key).not.toBe(b.key);
  });

  it('drops an invalid size and clamps the anchor', () => {
    const icon = resolveIcon(
      {
        svg: '<svg/>',
        size: { width: 0, height: 10 },
        anchor: { x: 2, y: -1 },
      },
      base,
    );
    expect(icon.icon.width).toBeUndefined();
    expect(icon.anchor).toEqual({ x: 1, y: 0 });
  });

  it('turns a pin into scaled SVG', () => {
    const icon = resolveIcon(
      { pin: { background: '#3366FF', glyph: 'A', scale: 2 } },
      base,
    );
    expect(icon.icon.kind).toBe('svg');
    expect(icon.icon.width).toBe(54);
    expect(icon.icon.height).toBe(86);
    expect(icon.icon.source).toContain('fill="#3366FF"');
    expect(icon.icon.source).toContain('>A</text>');
  });
});

describe('pinSvg', () => {
  it('escapes the glyph and colors', () => {
    const svg = pinSvg({ glyph: '<&>', background: '"red"' });
    expect(svg).toContain('&lt;&amp;&gt;');
    expect(svg).toContain('fill="&quot;red&quot;"');
  });

  it('draws a dot without a glyph', () => {
    expect(pinSvg({})).toContain('<circle');
  });
});

describe('darker', () => {
  it('darkens hex colors', () => {
    expect(darker('#ffffff')).toBe('#ABABAB');
    expect(darker('#fff')).toBe('#ABABAB');
    expect(darker('red')).toBe('#5F6368');
  });
});

describe('iconKey', () => {
  it('depends on every field', () => {
    const icon = { kind: 'svg' as const, source: '<svg/>' };
    expect(iconKey(icon)).not.toBe(iconKey({ ...icon, kind: 'url' }));
    expect(iconKey(icon)).not.toBe(iconKey({ ...icon, width: 1, height: 1 }));
  });
});
