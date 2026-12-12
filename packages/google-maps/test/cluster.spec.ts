import { describe, expect, it } from 'vitest';

import {
  ClusterIndex,
  boundsOf,
  positionOf,
  projectX,
  projectY,
  unprojectLat,
  unprojectLng,
} from '../src/cluster';
import type { ClusterInput } from '../src/cluster';
import type { Marker } from '../src/definitions';
import { CLUSTER_PREFIX, MarkerDisplay, resolveLayout } from '../src/display';
import { MarkerStore } from '../src/markers';

const settings = { radius: 60, minMarkers: 2, maxZoom: 16 };

/** A point `px` CSS pixels east of 48.67, 26.58 at `zoom`. */
function east(px: number, zoom: number): ClusterInput {
  const world = 256 * Math.pow(2, zoom);
  return {
    lat: 48.67,
    lng: unprojectLng(projectX(26.58) + px / world),
  };
}

/** Deterministic points spread over a region, like a city's shops. */
function city(count: number): ClusterInput[] {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, () => ({
    lat: 48.6 + random() * 0.15,
    lng: 26.5 + random() * 0.2,
  }));
}

describe('projection', () => {
  it('round-trips latitude and longitude', () => {
    for (const lat of [-80, -45, 0, 12.5, 48.67, 85]) {
      expect(unprojectLat(projectY(lat))).toBeCloseTo(lat, 9);
    }
    expect(unprojectLng(projectX(26.58))).toBeCloseTo(26.58, 9);
  });
});

describe('ClusterIndex', () => {
  it('clusters points closer than the radius on screen', () => {
    const zoom = 12;
    const index = new ClusterIndex([east(0, zoom), east(40, zoom)], settings);
    const nodes = index.at(zoom);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].count).toBe(2);
    expect(nodes[0].members).toEqual([0, 1]);
  });

  it('leaves points farther than the radius apart', () => {
    const zoom = 12;
    const index = new ClusterIndex([east(0, zoom), east(80, zoom)], settings);
    expect(index.at(zoom).map(node => node.count)).toEqual([1, 1]);
    // One zoom out the same points are 40 pixels apart.
    expect(index.at(zoom - 1).map(node => node.count)).toEqual([2]);
  });

  it('never clusters above maxZoom', () => {
    const index = new ClusterIndex([east(0, 17), east(1, 17)], settings);
    expect(index.at(17)).toHaveLength(2);
    expect(index.at(16.9)).toHaveLength(1);
  });

  it('respects minMarkers', () => {
    const zoom = 10;
    const points = [east(0, zoom), east(10, zoom)];
    const index = new ClusterIndex(points, { ...settings, minMarkers: 3 });
    expect(index.at(zoom)).toHaveLength(2);
  });

  it('keeps every point exactly once at every zoom, and only merges when zooming out', () => {
    const points = city(2000);
    const index = new ClusterIndex(points, settings);
    let previous = Infinity;
    for (let zoom = 17; zoom >= 0; zoom--) {
      const nodes = index.at(zoom);
      const members = nodes.flatMap(node => node.members).sort((a, b) => a - b);
      expect(members).toEqual(points.map((_, i) => i));
      expect(nodes.reduce((sum, node) => sum + node.count, 0)).toBe(
        points.length,
      );
      expect(nodes.length).toBeLessThanOrEqual(previous);
      previous = nodes.length;
    }
    expect(index.at(0)).toHaveLength(1);
  });

  it('gives a cluster its centre and the bounds of its points', () => {
    const points = [
      { lat: 48, lng: 26 },
      { lat: 48.001, lng: 26.002 },
    ];
    const [node] = new ClusterIndex(points, settings).at(10);
    const centre = positionOf(node);
    expect(centre.lat).toBeCloseTo(48.0005, 4);
    expect(centre.lng).toBeCloseTo(26.001, 6);
    expect(boundsOf(node)).toEqual({
      southwest: { lat: 48, lng: 26 },
      northeast: { lat: 48.001, lng: 26.002 },
    });
  });

  it('clusters 5,000 points fast', () => {
    const index = new ClusterIndex(city(5000), settings);
    const start = performance.now();
    index.at(8);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('clusters on the map', () => {
  const marker = (id: string, point: ClusterInput): Marker => ({
    id,
    position: { lat: point.lat, lng: point.lng },
  });

  it('hides members, adds a cluster marker, and opens it when zooming in', () => {
    const store = new MarkerStore('m');
    const display = new MarkerDisplay('m', 'https://localhost/');
    const layout = resolveLayout({ clustering: true, sameSpot: false });
    store.add([
      marker('a', east(0, 12)),
      marker('b', east(30, 12)),
      marker('c', east(2000, 12)),
    ]);
    const first = display.build(store, layout, 12.4, 0);
    const clusterId = `${CLUSTER_PREFIX}a`;
    expect(first.add.map(m => m.id)).toEqual([clusterId, 'a', 'b', 'c']);
    expect(first.hide).toEqual(['a', 'b']);
    expect(first.add[0]).toMatchObject({ anchorX: 0.5, anchorY: 0.5 });
    expect(display.clusters.get(clusterId)?.count).toBe(2);

    // Same whole-number zoom: nothing to send.
    expect(MarkerDisplay.isEmpty(display.build(store, layout, 12.9, 0))).toBe(
      true,
    );

    const opened = display.build(store, layout, 14, 0);
    expect(opened.remove).toEqual([clusterId]);
    expect(opened.show.sort()).toEqual(['a', 'b']);
    expect(opened.add).toEqual([]);
  });

  it('leaves out markers with cluster: false or visible: false', () => {
    const store = new MarkerStore('m');
    const display = new MarkerDisplay('m', 'https://localhost/');
    const layout = resolveLayout({ clustering: true, sameSpot: false });
    store.add([
      marker('a', east(0, 12)),
      { ...marker('b', east(10, 12)), cluster: false },
      { ...marker('c', east(20, 12)), visible: false },
    ]);
    const call = display.build(store, layout, 12, 0);
    expect(call.hide).toEqual([]);
    expect(display.clusters.size).toBe(0);
  });

  it('uses the app icon for clusters', () => {
    const store = new MarkerStore('m');
    const display = new MarkerDisplay('m', 'https://localhost/');
    const layout = resolveLayout<unknown>({
      clustering: {
        icon: cluster => ({ pin: { glyph: String(cluster.count) } }),
      },
    });
    store.add([marker('a', east(0, 12)), marker('b', east(1, 12))]);
    const call = display.build(store, layout, 12, 0);
    const icon = call.icons[call.add[0].icon ?? ''];
    expect(icon.source).toContain('>2</text>');
  });
});
