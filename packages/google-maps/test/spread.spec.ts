import { describe, expect, it } from 'vitest';

import type { Marker } from '../src/definitions';
import { MarkerDisplay, resolveLayout } from '../src/display';
import { countLabel } from '../src/icons';
import { MarkerStore } from '../src/markers';
import { sameSpotGroups, shiftedPosition, spreadOffsets } from '../src/spread';

/** About 0.5 m north of `lat` (1 degree of latitude is about 111 km). */
const halfMeter = 0.5 / 111320;

describe('sameSpotGroups', () => {
  it('groups points closer than the distance, and only those', () => {
    const groups = sameSpotGroups(
      [
        { lat: 48.67, lng: 26.58 },
        { lat: 48.67 + halfMeter, lng: 26.58 },
        { lat: 48.68, lng: 26.58 },
        { lat: 48.67, lng: 26.58 },
      ],
      1,
    );
    expect(groups).toEqual([[0, 1, 3]]);
  });

  it('chains points that are each close to the next', () => {
    const points = [0, 1, 2].map(i => ({
      lat: 10 + i * 1.6 * halfMeter,
      lng: 20,
    }));
    expect(sameSpotGroups(points, 1)).toEqual([[0, 1, 2]]);
  });

  it('uses meters at high latitudes too', () => {
    // At 70 degrees a degree of longitude is about 38 km: 0.00002 degrees is about 0.76 m.
    const near = sameSpotGroups(
      [
        { lat: 70, lng: 10 },
        { lat: 70, lng: 10.00002 },
      ],
      1,
    );
    expect(near).toEqual([[0, 1]]);
    const far = sameSpotGroups(
      [
        { lat: 70, lng: 10 },
        { lat: 70, lng: 10.00004 },
      ],
      1,
    );
    expect(far).toEqual([]);
  });
});

describe('spreadOffsets', () => {
  it('puts two markers side by side', () => {
    const [a, b] = spreadOffsets(2, 28);
    expect(a.y).toBeCloseTo(0);
    expect(b.y).toBeCloseTo(0);
    expect(Math.abs(a.x - b.x)).toBeCloseTo(28, 0);
  });

  it('keeps markers at least about the spacing apart, however many', () => {
    for (const count of [3, 5, 8, 9, 20, 60]) {
      const offsets = spreadOffsets(count, 28);
      expect(offsets).toHaveLength(count);
      let closest = Infinity;
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          closest = Math.min(
            closest,
            Math.hypot(
              offsets[i].x - offsets[j].x,
              offsets[i].y - offsets[j].y,
            ),
          );
        }
      }
      expect(closest).toBeGreaterThan(28 * 0.75);
    }
  });
});

describe('shiftedPosition', () => {
  it('moves by pixels at the zoom', () => {
    const start = { lat: 0, lng: 0 };
    // At zoom 0 the world is 256 pixels wide: 64 pixels are 90 degrees.
    expect(shiftedPosition(start, { x: 64, y: 0 }, 0).lng).toBeCloseTo(90);
    expect(shiftedPosition(start, { x: 0, y: 0 }, 5)).toEqual(start);
  });
});

describe('spreading on the map', () => {
  const marker = (id: string, lat = 48.67): Marker => ({
    id,
    position: { lat, lng: 26.58 },
  });

  it('offsets markers on one spot and keeps their positions', () => {
    const store = new MarkerStore('m');
    const display = new MarkerDisplay('m', 'https://localhost/');
    const layout = resolveLayout(undefined);
    store.add([marker('a'), marker('b'), marker('c', 48.7)]);
    const call = display.build(store, layout, 15, 0);
    const [a, b, c] = call.add;
    expect(a.lat).toBe(48.67);
    expect(b.lat).toBe(48.67);
    expect(Math.abs(a.offsetX - b.offsetX)).toBeCloseTo(40, 0);
    expect(c).toMatchObject({ offsetX: 0, offsetY: 0 });

    // Moving b away ends the spread of both.
    store.update([{ id: 'b', position: { lat: 48.69, lng: 26.58 } }]);
    const next = display.build(store, layout, 15, 0);
    expect(next.update.map(m => [m.id, m.offsetX])).toEqual([
      ['a', 0],
      ['b', 0],
    ]);
  });

  it('can be turned off', () => {
    const store = new MarkerStore('m');
    const display = new MarkerDisplay('m', 'https://localhost/');
    store.add([marker('a'), marker('b')]);
    const call = display.build(
      store,
      resolveLayout({ sameSpot: false }),
      15,
      0,
    );
    expect(call.add.every(m => m.offsetX === 0 && m.offsetY === 0)).toBe(true);
  });
});

describe('countLabel', () => {
  it('shortens large counts', () => {
    expect([7, 999, 1000, 1299, 9999, 12345].map(countLabel)).toEqual([
      '7',
      '999',
      '1k',
      '1.2k',
      '9.9k',
      '12k',
    ]);
  });
});
