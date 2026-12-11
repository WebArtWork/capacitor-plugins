import type { LatLng, LatLngBounds } from './definitions';

/** A point to cluster: its index in the caller's list and its position. */
export interface ClusterInput {
  lat: number;
  lng: number;
}

/** A cluster, or a single point when `count` is 1. */
export interface ClusterNode {
  /** Web Mercator, from 0 to 1 across the world. */
  x: number;
  y: number;
  count: number;
  /** Indexes of the points inside, in ascending order. The first one names the cluster. */
  members: number[];
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface ClusterSettings {
  /** CSS pixels. */
  radius: number;
  minMarkers: number;
  maxZoom: number;
}

/** Google's world is 256 CSS pixels wide at zoom 0. */
const TILE_SIZE = 256;

export function projectX(lng: number): number {
  return lng / 360 + 0.5;
}

export function projectY(lat: number): number {
  const sin = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - (0.25 * Math.log((1 + sin) / (1 - sin))) / Math.PI;
  return y < 0 ? 0 : y > 1 ? 1 : y;
}

export function unprojectLng(x: number): number {
  return (x - 0.5) * 360;
}

export function unprojectLat(y: number): number {
  const angle = ((180 - y * 360) * Math.PI) / 180;
  return (360 * Math.atan(Math.exp(angle))) / Math.PI - 90;
}

/**
 * Hierarchical greedy clustering, as in Supercluster: the clusters of a zoom are built from those of the next zoom
 * in, so zooming in only ever splits a cluster and zooming out only ever merges. A level is computed the first time
 * it is asked for and kept until the points change. Every platform gets the same clusters, because this runs in
 * JavaScript.
 */
export class ClusterIndex {
  private readonly levels = new Map<number, ClusterNode[]>();

  constructor(
    points: ClusterInput[],
    private readonly settings: ClusterSettings,
  ) {
    this.levels.set(
      settings.maxZoom + 1,
      points.map((point, index) => ({
        x: projectX(point.lng),
        y: projectY(point.lat),
        count: 1,
        members: [index],
        south: point.lat,
        west: point.lng,
        north: point.lat,
        east: point.lng,
      })),
    );
  }

  /** The clusters and single points at `zoom` (rounded down). Above `maxZoom` every point is single. */
  at(zoom: number): ClusterNode[] {
    const level = Math.max(
      0,
      Math.min(this.settings.maxZoom + 1, Math.floor(zoom)),
    );
    let known = level;
    while (!this.levels.has(known)) {
      known++;
    }
    for (let z = known - 1; z >= level; z--) {
      const below = this.levels.get(z + 1) ?? [];
      this.levels.set(z, this.cluster(below, z));
    }
    return this.levels.get(level) ?? [];
  }

  private cluster(nodes: ClusterNode[], zoom: number): ClusterNode[] {
    const radius = this.settings.radius / (TILE_SIZE * Math.pow(2, zoom));
    const radius2 = radius * radius;
    const grid = new Map<number, number[]>();
    const cellOf = (value: number) => Math.floor(value / radius);
    nodes.forEach((node, index) => {
      const key = cellKey(cellOf(node.x), cellOf(node.y));
      const cell = grid.get(key);
      if (cell) {
        cell.push(index);
      } else {
        grid.set(key, [index]);
      }
    });
    const done = new Uint8Array(nodes.length);
    const result: ClusterNode[] = [];
    for (let i = 0; i < nodes.length; i++) {
      if (done[i]) {
        continue;
      }
      done[i] = 1;
      const node = nodes[i];
      const cx = cellOf(node.x);
      const cy = cellOf(node.y);
      const near: number[] = [];
      let count = node.count;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const j of grid.get(cellKey(cx + dx, cy + dy)) ?? []) {
            if (done[j]) {
              continue;
            }
            const other = nodes[j];
            const ox = other.x - node.x;
            const oy = other.y - node.y;
            if (ox * ox + oy * oy <= radius2) {
              near.push(j);
              count += other.count;
            }
          }
        }
      }
      if (near.length === 0 || count < this.settings.minMarkers) {
        result.push(node);
        continue;
      }
      near.sort((a, b) => a - b);
      const merged: ClusterNode = { ...node, members: [...node.members] };
      let wx = node.x * node.count;
      let wy = node.y * node.count;
      for (const j of near) {
        done[j] = 1;
        const other = nodes[j];
        wx += other.x * other.count;
        wy += other.y * other.count;
        merged.members.push(...other.members);
        merged.south = Math.min(merged.south, other.south);
        merged.west = Math.min(merged.west, other.west);
        merged.north = Math.max(merged.north, other.north);
        merged.east = Math.max(merged.east, other.east);
      }
      merged.count = count;
      merged.x = wx / count;
      merged.y = wy / count;
      merged.members.sort((a, b) => a - b);
      result.push(merged);
    }
    return result;
  }
}

export function positionOf(node: ClusterNode): LatLng {
  return { lat: unprojectLat(node.y), lng: unprojectLng(node.x) };
}

export function boundsOf(node: ClusterNode): LatLngBounds {
  return {
    southwest: { lat: node.south, lng: node.west },
    northeast: { lat: node.north, lng: node.east },
  };
}

/** A number key for a grid cell. Two cells can share a key at very high zooms; that only adds candidates, which the distance check filters. */
function cellKey(x: number, y: number): number {
  return (x + 1) * 67108864 + (y + 1);
}
