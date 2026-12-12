import type { BridgeIcon, BridgeMarker, BridgeMarkersCall } from './bridge';
import type { Marker, MarkerUpdate } from './definitions';
import { DEFAULT_ANCHOR, resolveIcon } from './icons';

export class MarkerError extends Error {
  constructor(
    message: string,
    readonly code: 'DUPLICATE_MARKER' | 'UNKNOWN_MARKER' | 'INVALID_MARKER',
  ) {
    super(message);
  }
}

/**
 * The markers of one map as JavaScript knows them, and the icons the native side already has. Every change is
 * checked here first and sent as one `applyMarkers` call, so a call either changes everything or nothing.
 */
export class MarkerStore<T = unknown> {
  private readonly markers = new Map<string, Marker<T>>();
  private readonly sentIcons = new Set<string>();

  constructor(
    private readonly mapId: string,
    private readonly base: string,
  ) {}

  get(id: string): Marker<T> | undefined {
    return this.markers.get(id);
  }

  all(): Marker<T>[] {
    return [...this.markers.values()];
  }

  /** Records the position a marker was dragged to. */
  moved(id: string, position: { lat: number; lng: number }): void {
    const marker = this.markers.get(id);
    if (marker) {
      this.markers.set(id, { ...marker, position: { ...position } });
    }
  }

  add(markers: Marker<T>[]): BridgeMarkersCall {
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
    const call = this.emptyCall(0);
    for (const marker of markers) {
      const copy = copyMarker(marker);
      this.markers.set(copy.id, copy);
      call.add.push(this.toBridge(copy, call.icons));
    }
    return call;
  }

  update(updates: MarkerUpdate<T>[], duration: number): BridgeMarkersCall {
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
    const call = this.emptyCall(duration);
    for (const marker of next.values()) {
      this.markers.set(marker.id, marker);
      call.update.push(this.toBridge(marker, call.icons));
    }
    return call;
  }

  remove(ids: string[]): BridgeMarkersCall {
    const call = this.emptyCall(0);
    for (const id of new Set(ids)) {
      if (this.markers.delete(id)) {
        call.remove.push(id);
      }
    }
    return call;
  }

  /** The call that makes the map show exactly `markers`. Markers that did not change are not sent. */
  set(markers: Marker<T>[], duration: number): BridgeMarkersCall {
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
    const call = this.emptyCall(duration);
    for (const id of [...this.markers.keys()]) {
      if (!ids.has(id)) {
        this.markers.delete(id);
        call.remove.push(id);
      }
    }
    for (const marker of markers) {
      const copy = copyMarker(marker);
      const current = this.markers.get(copy.id);
      this.markers.set(copy.id, copy);
      if (!current) {
        call.add.push(this.toBridge(copy, call.icons));
      } else if (!sameForNative(current, copy)) {
        call.update.push(this.toBridge(copy, call.icons));
      }
    }
    return call;
  }

  clear(): BridgeMarkersCall {
    return this.remove([...this.markers.keys()]);
  }

  private emptyCall(duration: number): BridgeMarkersCall {
    return {
      id: this.mapId,
      icons: {},
      add: [],
      update: [],
      remove: [],
      animationDuration: duration,
    };
  }

  private toBridge(
    marker: Marker<T>,
    icons: Record<string, BridgeIcon>,
  ): BridgeMarker {
    let icon: string | undefined;
    let anchor = DEFAULT_ANCHOR;
    if (marker.icon) {
      const resolved = resolveIcon(marker.icon, this.base);
      icon = resolved.key;
      anchor = resolved.anchor;
      if (!this.sentIcons.has(icon)) {
        this.sentIcons.add(icon);
        icons[icon] = resolved.icon;
      }
    }
    return {
      id: marker.id,
      lat: marker.position.lat,
      lng: marker.position.lng,
      icon,
      anchorX: anchor.x,
      anchorY: anchor.y,
      title: marker.title,
      snippet: marker.snippet,
      zIndex: marker.zIndex ?? 0,
      opacity: clamp(marker.opacity ?? 1, 0, 1),
      rotation: marker.rotation ?? 0,
      flat: marker.flat ?? false,
      draggable: marker.draggable ?? false,
      visible: marker.visible ?? true,
    };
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

/** Whether two markers look the same on the map (`data` never reaches the native side). */
function sameForNative<T>(a: Marker<T>, b: Marker<T>): boolean {
  return (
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
