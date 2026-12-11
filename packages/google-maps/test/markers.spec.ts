import { describe, expect, it } from 'vitest';

import type { Marker } from '../src/definitions';
import { MarkerStore } from '../src/markers';

const base = 'https://localhost/';
const marker = (id: string, lat = 1, extra: Partial<Marker> = {}): Marker => ({
  id,
  position: { lat, lng: 2 },
  ...extra,
});

describe('MarkerStore', () => {
  it('adds markers with defaults and sends each icon once', () => {
    const store = new MarkerStore('m', base);
    const icon = { svg: '<svg/>', size: { width: 20, height: 20 } };
    const call = store.add([
      marker('a', 1, { icon }),
      marker('b', 1, { icon }),
    ]);
    expect(call.add).toHaveLength(2);
    expect(Object.keys(call.icons)).toHaveLength(1);
    expect(call.add[0]).toMatchObject({
      zIndex: 0,
      opacity: 1,
      visible: true,
      anchorX: 0.5,
      anchorY: 1,
    });
    const next = store.add([marker('c', 1, { icon })]);
    expect(Object.keys(next.icons)).toHaveLength(0);
    expect(next.add[0].icon).toBe(call.add[0].icon);
  });

  it('rejects duplicate and unknown ids without changing anything', () => {
    const store = new MarkerStore('m', base);
    store.add([marker('a')]);
    expect(() => store.add([marker('b'), marker('a')])).toThrow(/already/);
    expect(store.get('b')).toBeUndefined();
    expect(() =>
      store.update([{ id: 'a', opacity: 0.5 }, { id: 'x' }], 0),
    ).toThrow(/no marker/);
    expect(store.get('a')?.opacity).toBeUndefined();
  });

  it('rejects invalid positions', () => {
    const store = new MarkerStore('m', base);
    expect(() => store.add([marker('a', 91)])).toThrow(/position/);
    expect(() => store.add([{ id: '', position: { lat: 0, lng: 0 } }])).toThrow(
      /id/,
    );
  });

  it('merges updates and keeps fields that are undefined', () => {
    const store = new MarkerStore('m', base);
    store.add([marker('a', 1, { title: 'A', data: { n: 1 } })]);
    const call = store.update(
      [{ id: 'a', position: { lat: 5, lng: 6 }, title: undefined }],
      300,
    );
    expect(call.animationDuration).toBe(300);
    expect(call.update[0]).toMatchObject({ lat: 5, lng: 6, title: 'A' });
    expect(store.get('a')?.data).toEqual({ n: 1 });
  });

  it('diffs a whole set', () => {
    const store = new MarkerStore('m', base);
    store.add([marker('a'), marker('b'), marker('c')]);
    const call = store.set([marker('a'), marker('b', 9), marker('d')], 0);
    expect(call.remove).toEqual(['c']);
    expect(call.update.map(m => m.id)).toEqual(['b']);
    expect(call.add.map(m => m.id)).toEqual(['d']);
    expect(
      store
        .all()
        .map(m => m.id)
        .sort(),
    ).toEqual(['a', 'b', 'd']);
  });

  it('does not send a marker whose data alone changed', () => {
    const store = new MarkerStore('m', base);
    store.add([marker('a', 1, { data: 1 })]);
    const call = store.set([marker('a', 1, { data: 2 })], 0);
    expect(call.update).toHaveLength(0);
    expect(store.get('a')?.data).toBe(2);
  });

  it('keeps a dragged position', () => {
    const store = new MarkerStore('m', base);
    store.add([marker('a')]);
    store.moved('a', { lat: 3, lng: 4 });
    expect(store.get('a')?.position).toEqual({ lat: 3, lng: 4 });
    // The app's list still has the old position: the marker goes back to it.
    expect(store.set([marker('a')], 0).update.map(m => m.lat)).toEqual([1]);
  });

  it('removes and clears', () => {
    const store = new MarkerStore('m', base);
    store.add([marker('a'), marker('b')]);
    expect(store.remove(['a', 'a', 'x']).remove).toEqual(['a']);
    expect(store.clear().remove).toEqual(['b']);
    expect(store.all()).toEqual([]);
  });
});
