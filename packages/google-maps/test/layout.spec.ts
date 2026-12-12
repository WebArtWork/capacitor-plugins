import { describe, expect, it } from 'vitest';

import { intersect, isEmpty, samplePoints, toDocument } from '../src/layout';
import { durationOf } from '../src/map';

describe('layout helpers', () => {
  it('intersects rectangles', () => {
    const r = intersect(
      { left: 0, top: 0, right: 100, bottom: 100 },
      { left: 50, top: -10, right: 200, bottom: 40 },
    );
    expect(r).toEqual({ left: 50, top: 0, right: 100, bottom: 40 });
    expect(
      isEmpty(intersect(r, { left: 200, top: 0, right: 300, bottom: 10 })),
    ).toBe(true);
  });

  it('converts to document coordinates', () => {
    expect(
      toDocument({ left: 10.04, top: 20, right: 110, bottom: 70.06 }, 0, 500),
    ).toEqual({
      x: 10,
      y: 520,
      width: 100,
      height: 50.1,
    });
  });

  it('samples a bounded grid', () => {
    const small = samplePoints({ left: 0, top: 0, right: 24, bottom: 24 });
    expect(small).toHaveLength(4);
    const large = samplePoints({ left: 0, top: 0, right: 1200, bottom: 2400 });
    expect(large.length).toBeLessThanOrEqual(560);
    expect(
      large.every(([x, y]) => x > 0 && x < 1200 && y > 0 && y < 2400),
    ).toBe(true);
    expect(samplePoints({ left: 0, top: 0, right: 0, bottom: 10 })).toEqual([]);
  });
});

describe('durationOf', () => {
  it('maps animation options to a duration', () => {
    expect(durationOf(undefined, 300)).toBe(-1);
    expect(durationOf(false, 300)).toBe(-1);
    expect(durationOf(true, 300)).toBe(300);
    expect(durationOf({}, 300)).toBe(300);
    expect(durationOf({ duration: 120.4 }, 300)).toBe(120);
  });
});
