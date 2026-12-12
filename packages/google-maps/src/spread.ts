import { projectX, projectY, unprojectLat, unprojectLng } from './cluster';

export interface Offset {
  x: number;
  y: number;
}

/** The Earth's circumference at the equator in meters (WGS 84), the width of the Mercator world. */
const EARTH = 40075016.686;
/** Grid cells are sized for this latitude, so a cell is never smaller than the distance anywhere below it. */
const MAX_LAT = 85;

/**
 * Groups of points closer than `distance` meters, each a list of indexes in ascending order. A point near two others
 * joins both into one group. Groups of one are left out.
 */
export function sameSpotGroups(
  points: { lat: number; lng: number }[],
  distance: number,
): number[][] {
  if (points.length < 2 || !(distance > 0)) {
    return [];
  }
  const cell = distance / (EARTH * Math.cos((MAX_LAT * Math.PI) / 180));
  const xs = points.map(p => projectX(p.lng));
  const ys = points.map(p => projectY(p.lat));
  const parent = points.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const grid = new Map<string, number[]>();
  for (let i = 0; i < points.length; i++) {
    const cx = Math.floor(xs[i] / cell);
    const cy = Math.floor(ys[i] / cell);
    // Meters per world unit shrink towards the poles: the limit is the distance at this point's latitude.
    const limit =
      distance /
      (EARTH * Math.max(Math.cos((points[i].lat * Math.PI) / 180), 1e-6));
    const limit2 = limit * limit;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          const ox = xs[j] - xs[i];
          const oy = ys[j] - ys[i];
          if (ox * ox + oy * oy <= limit2) {
            parent[find(j)] = find(i);
          }
        }
      }
    }
    const key = `${cx},${cy}`;
    const list = grid.get(key);
    if (list) {
      list.push(i);
    } else {
      grid.set(key, [i]);
    }
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < points.length; i++) {
    const root = find(i);
    const group = groups.get(root);
    if (group) {
      group.push(i);
    } else {
      groups.set(root, [i]);
    }
  }
  return [...groups.values()].filter(group => group.length > 1);
}

/**
 * Screen offsets in CSS pixels for `count` markers on one spot, about `spacing` apart: a ring for up to 8, a
 * sunflower spiral for more, so no two overlap however many there are.
 */
export function spreadOffsets(count: number, spacing: number): Offset[] {
  const offsets: Offset[] = [];
  if (count <= 1) {
    return count === 1 ? [{ x: 0, y: 0 }] : offsets;
  }
  if (count <= 8) {
    const radius = Math.max(
      spacing / (2 * Math.sin(Math.PI / count)),
      spacing * 0.5,
    );
    // Two markers sit side by side, three form a triangle with a point at the bottom, and so on.
    const start = -Math.PI / 2 + Math.PI / count;
    for (let i = 0; i < count; i++) {
      const angle = start + (2 * Math.PI * i) / count;
      offsets.push(point(radius * Math.cos(angle), radius * Math.sin(angle)));
    }
    return offsets;
  }
  const golden = Math.PI * (3 - Math.sqrt(5));
  const scale = spacing / 1.6;
  for (let i = 0; i < count; i++) {
    const radius = scale * Math.sqrt(i + 1.5);
    const angle = i * golden - Math.PI / 2;
    offsets.push(point(radius * Math.cos(angle), radius * Math.sin(angle)));
  }
  return offsets;
}

/**
 * The position under the icon of a marker drawn `offset` pixels away from `position` at `zoom`: where the user sees
 * it, for example where they dropped it.
 */
export function shiftedPosition(
  position: { lat: number; lng: number },
  offset: Offset,
  zoom: number,
): { lat: number; lng: number } {
  const world = 256 * Math.pow(2, zoom);
  const x = projectX(position.lng) + offset.x / world;
  const y = projectY(position.lat) + offset.y / world;
  const lng = unprojectLng(x);
  return {
    lat: unprojectLat(y),
    lng: ((((lng + 180) % 360) + 360) % 360) - 180,
  };
}

function point(x: number, y: number): Offset {
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}
