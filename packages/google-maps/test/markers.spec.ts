import { describe, expect, it } from 'vitest';

import type { Marker } from '../src/definitions';
import { MarkerDisplay, resolveLayout } from '../src/display';
import { MarkerStore } from '../src/markers';

const base = 'https://localhost/';
const marker = (id: string, lat = 1, extra: Partial<Marker> = {}): Marker => ({
  id,
  position: { lat, lng: 2 },
  ...extra,
});

/** A store and its display without clustering or spreading: every change comes out as one call. */
function setup() {
  const store = new MarkerStore('m');
  const display = new MarkerDisplay('m', base);
  const layout = resolveLayout({ sameSpot: false });
  const send = (duration = 0) => display.build(store, layout, 10, duration);
  return { store, send };
}

describe('MarkerStore and MarkerDisplay', () => {
  it('adds markers with defaults and sends each icon once', () => {
    const { store, send } = setup();
    const icon = { svg: '<svg/>', size: { width: 20, height: 20 } };
    store.add([marker('a', 1, { icon }), marker('b', 2, { icon })]);
    const call = send();
    expect(call.add).toHaveLength(2);
    expect(Object.keys(call.icons)).toHaveLength(1);
    expect(call.add[0]).toMatchObject({
      zIndex: 0,
      opacity: 1,
      visible: true,
      anchorX: 0.5,
      anchorY: 1,
      offsetX: 0,
      offsetY: 0,
    });
    store.add([marker('c', 3, { icon })]);
    const next = send();
    expect(next.add.map(m => m.id)).toEqual(['c']);
    expect(Object.keys(next.icons)).toHaveLength(0);
    expect(next.add[0].icon).toBe(call.add[0].icon);
  });

  it('rejects duplicate and unknown ids without changing anything', () => {
    const { store } = setup();
    store.add([marker('a')]);
    expect(() => store.add([marker('b'), marker('a')])).toThrow(/already/);
    expect(store.get('b')).toBeUndefined();
    expect(() =>
      store.update([{ id: 'a', opacity: 0.5 }, { id: 'x' }]),
    ).toThrow(/no marker/);
    expect(store.get('a')?.opacity).toBeUndefined();
  });

  it('rejects invalid positions and reserved ids', () => {
    const { store } = setup();
    expect(() => store.add([marker('a', 91)])).toThrow(/position/);
    expect(() => store.add([{ id: '', position: { lat: 0, lng: 0 } }])).toThrow(
      /id/,
    );
    expect(() => store.add([marker('\u0001x')])).toThrow(/U\+0001/);
  });

  it('merges updates and keeps fields that are undefined', () => {
    const { store, send } = setup();
    store.add([marker('a', 1, { title: 'A', data: { n: 1 } })]);
    send();
    store.update([{ id: 'a', position: { lat: 5, lng: 6 }, title: undefined }]);
    const call = send(300);
    expect(call.animationDuration).toBe(300);
    expect(call.update[0]).toMatchObject({ lat: 5, lng: 6, title: 'A' });
    expect(store.get('a')?.data).toEqual({ n: 1 });
  });

  it('diffs a whole set and keeps the order of markers that stay', () => {
    const { store, send } = setup();
    store.add([marker('a'), marker('b'), marker('c')]);
    send();
    store.set([marker('d'), marker('b', 9), marker('a')]);
    const call = send();
    expect(call.remove).toEqual(['c']);
    expect(call.update.map(m => m.id)).toEqual(['b']);
    expect(call.add.map(m => m.id)).toEqual(['d']);
    expect(store.all().map(m => m.id)).toEqual(['a', 'b', 'd']);
  });

  it('sends nothing when only data changed, but keeps the new data', () => {
    const { store, send } = setup();
    store.add([marker('a', 1, { data: 1 })]);
    send();
    store.set([marker('a', 1, { data: 2 })]);
    expect(MarkerDisplay.isEmpty(send())).toBe(true);
    expect(store.get('a')?.data).toBe(2);
  });

  it('keeps a dragged position', () => {
    const { store, send } = setup();
    store.add([marker('a')]);
    send();
    store.moved('a', { lat: 7, lng: 8 });
    expect(send().update[0]).toMatchObject({ lat: 7, lng: 8 });
    // A set with the original position moves it back.
    store.set([marker('a')]);
    expect(send().update[0]).toMatchObject({ lat: 1, lng: 2 });
  });

  it('removes and clears', () => {
    const { store, send } = setup();
    store.add([marker('a'), marker('b')]);
    send();
    store.remove(['a', 'x']);
    expect(send().remove).toEqual(['a']);
    store.clear();
    expect(send().remove).toEqual(['b']);
    expect(store.all()).toEqual([]);
  });

  it('changes its version only when clustering could change', () => {
    const { store } = setup();
    store.add([marker('a')]);
    const version = store.version;
    store.update([{ id: 'a', title: 'x' }]);
    expect(store.version).toBe(version);
    store.update([{ id: 'a', cluster: false }]);
    expect(store.version).toBe(version + 1);
  });
});
