import type { Marker, MarkerUpdate } from './definitions';

export class MarkerError extends Error {
  constructor(
    message: string,
    readonly code: 'DUPLICATE_MARKER' | 'UNKNOWN_MARKER' | 'INVALID_MARKER',
  ) {
    super(message);
  }
}

/** Ids the plugin uses for its own markers (clusters) start with this; app ids may not. */
export const RESERVED_PREFIX = '\u0001';

/**
 * The markers of one map as the app set them. Every change is checked first, so a call either changes everything or
 * nothing. `version` changes whenever something clustering and spreading depend on changes: the set of markers,
 * a position, `visible` or `cluster`.
 */
export class MarkerStore<T = unknown> {
  private readonly markers = new Map<string, Marker<T>>();
  version = 0;

  constructor(private readonly mapId: string) {}

  get(id: string): Marker<T> | undefined {
    return this.markers.get(id);
  }

  /** In the order they were added. */
  all(): Marker<T>[] {
    return [...this.markers.values()];
  }

  /** Records the position a marker was dragged to. */
  moved(id: string, position: { lat: number; lng: number }): void {
    const marker = this.markers.get(id);
    if (marker) {
      this.put({ ...marker, position: { ...position } });
    }
  }

  add(markers: Marker<T>[]): void {
    const ids = new Set<string>();
    for (const marker of markers) {
      validate(marker);
      if (this.markers.has(marker.id) || ids.has(marker.id)) {
        throw new MarkerError(
          `A marker with id "${marker.id}" is already on map "${this.mapId}".`,
          'DUPLICATE_MARKER',
        );
      }
      ids.add(marker.id);
    }
    for (const marker of markers) {
      this.put(copyMarker(marker));
    }
  }

  update(updates: MarkerUpdate<T>[]): void {
    const next = new Map<string, Marker<T>>();
    for (const update of updates) {
      const current = next.get(update.id) ?? this.markers.get(update.id);
      if (!current) {
        throw new MarkerError(
          `There is no marker with id "${update.id}" on map "${this.mapId}".`,
          'UNKNOWN_MARKER',
        );
      }
      const merged = merge(current, update);
      validate(merged);
      next.set(merged.id, merged);
    }
    for (const marker of next.values()) {
      this.put(marker);
    }
  }

  remove(ids: string[]): void {
    for (const id of new Set(ids)) {
      if (this.markers.delete(id)) {
        this.version++;
      }
    }
  }

  /** Makes the store hold exactly `markers`. Markers that stay keep their place in the order. */
  set(markers: Marker<T>[]): void {
    const ids = new Set<string>();
    for (const marker of markers) {
      validate(marker);
      if (ids.has(marker.id)) {
        throw new MarkerError(
          `The marker id "${marker.id}" is used twice.`,
          'DUPLICATE_MARKER',
        );
      }
      ids.add(marker.id);
    }
    for (const id of [...this.markers.keys()]) {
      if (!ids.has(id)) {
        this.markers.delete(id);
        this.version++;
      }
    }
    for (const marker of markers) {
      const current = this.markers.get(marker.id);
      // An unchanged marker keeps its object, so nothing is sent for it.
      if (!current || !sameMarker(current, marker)) {
        this.put(copyMarker(marker));
      }
    }
  }

  clear(): void {
    this.remove([...this.markers.keys()]);
  }

  private put(marker: Marker<T>): void {
    const current = this.markers.get(marker.id);
    if (
      !current ||
      current.position.lat !== marker.position.lat ||
      current.position.lng !== marker.position.lng ||
      (current.visible ?? true) !== (marker.visible ?? true) ||
      (current.cluster ?? true) !== (marker.cluster ?? true)
    ) {
      this.version++;
    }
    this.markers.set(marker.id, marker);
  }
}

function merge<T>(current: Marker<T>, update: MarkerUpdate<T>): Marker<T> {
  const merged: Marker<T> = { ...current };
  for (const [key, value] of Object.entries(update)) {
    if (value !== undefined) {
      (merged as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return copyMarker(merged);
}

function copyMarker<T>(marker: Marker<T>): Marker<T> {
  return { ...marker, position: { ...marker.position } };
}

function validate(marker: Marker<unknown>): void {
  if (typeof marker?.id !== 'string' || marker.id === '') {
    throw new MarkerError(
      'Every marker needs a non-empty string id.',
      'INVALID_MARKER',
    );
  }
  if (marker.id.startsWith(RESERVED_PREFIX)) {
    throw new MarkerError(
      `Marker ids may not start with U+0001 ("${marker.id.slice(1)}").`,
      'INVALID_MARKER',
    );
  }
  const { lat, lng } = marker.position ?? {};
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90
  ) {
    throw new MarkerError(
      `Marker "${marker.id}" has no valid position.`,
      'INVALID_MARKER',
    );
  }
}

/** Whether `b` is the same marker as `a`, `data` included (compared by reference). */
function sameMarker<T>(a: Marker<T>, b: Marker<T>): boolean {
  return (
    a.data === b.data &&
    a.cluster === b.cluster &&
    a.position.lat === b.position.lat &&
    a.position.lng === b.position.lng &&
    JSON.stringify(a.icon ?? null) === JSON.stringify(b.icon ?? null) &&
    a.title === b.title &&
    a.snippet === b.snippet &&
    a.zIndex === b.zIndex &&
    a.opacity === b.opacity &&
    a.rotation === b.rotation &&
    a.flat === b.flat &&
    a.draggable === b.draggable &&
    a.visible === b.visible
  );
}
