import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

import type { BridgeEvent, BridgeLayout, GoogleMapsBridge } from './bridge';
import type {
  AnimationOptions,
  CameraPosition,
  CameraUpdate,
  CreateMapOptions,
  FitBoundsOptions,
  GoogleMapInstance,
  LatLng,
  LatLngBounds,
  MapEvents,
  MapListener,
  MapOptions,
  Marker,
  MarkerLayoutOptions,
  MarkerUpdate,
  UpdateMarkersOptions,
} from './definitions';
import { CLUSTER_PREFIX, MarkerDisplay, resolveLayout } from './display';
import type { ResolvedLayout } from './display';
import { LayoutTracker, makeAncestorsTransparent } from './layout';
import { MarkerStore } from './markers';
import { shiftedPosition } from './spread';

const DEFAULT_MARKER_ANIMATION = 300;
/** Space around a cluster's markers when tapping it zooms to them. */
const CLUSTER_PADDING = 48;

type Handler = (event: never) => void;

const maps = new Map<string, GoogleMap<unknown>>();
let eventHandle: Promise<PluginListenerHandle> | undefined;

/** Android and iOS draw the map natively under the WebView; the web and Electron use the Maps JavaScript API. */
export function isNativeMap(): boolean {
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios';
}

/** `-1`: no animation, `0`: the platform's default duration, more: milliseconds. */
export function durationOf(
  animate: boolean | AnimationOptions | undefined,
  fallback: number,
): number {
  if (!animate) {
    return -1;
  }
  if (animate === true) {
    return fallback;
  }
  const duration = animate.duration;
  return typeof duration === 'number' && duration >= 0
    ? Math.round(duration)
    : fallback;
}

export class GoogleMap<T = unknown> implements GoogleMapInstance<T> {
  private readonly markers: MarkerStore<T>;
  private readonly display: MarkerDisplay<T>;
  private layout: ResolvedLayout<T> = resolveLayout(undefined);
  /** The camera's zoom, kept from `cameraIdle`. */
  private zoom?: number;
  private readonly handlers = new Map<string, Set<Handler>>();
  private tracker?: LayoutTracker;
  private restoreBackgrounds?: () => void;
  private eventsSent = '';
  private eventsQueued = false;
  private destroyed = false;

  private constructor(
    private readonly bridge: GoogleMapsBridge,
    readonly id: string,
  ) {
    this.markers = new MarkerStore<T>(id);
    this.display = new MarkerDisplay<T>(id, document.baseURI);
  }

  static async create<T>(
    bridge: GoogleMapsBridge,
    options: CreateMapOptions<T>,
  ): Promise<GoogleMap<T>> {
    const { id, element } = options;
    if (typeof id !== 'string' || id === '') {
      throw new Error('GoogleMap.create() needs an id.');
    }
    if (!(element instanceof HTMLElement)) {
      throw new Error('GoogleMap.create() needs an element.');
    }
    if (maps.has(id)) {
      throw new Error(`A map with id "${id}" already exists.`);
    }
    const map = new GoogleMap<T>(bridge, id);
    map.layout = resolveLayout(options.markerLayout);
    maps.set(id, map as GoogleMap<unknown>);
    try {
      eventHandle ??= bridge.addListener('mapEvent', dispatch);
      await eventHandle;
      if (isNativeMap()) {
        if (options.transparentAncestors !== false) {
          map.restoreBackgrounds = makeAncestorsTransparent(element);
        }
        const tracker = new LayoutTracker(element, layout =>
          map.sendLayout(layout),
        );
        map.tracker = tracker;
        await bridge.create({
          id,
          apiKey: options.apiKey,
          options: options.options ?? {},
          layout: tracker.current(),
        });
        // The element may have moved while the native map was being created, and layouts sent before the map
        // existed were dropped: send the current one.
        tracker.measure(true);
      } else {
        await bridge.create({
          id,
          apiKey: options.apiKey,
          options: options.options ?? {},
          element,
        });
      }
      map.zoom = (await bridge.getCamera({ id })).zoom;
      map.queueEvents();
    } catch (error) {
      map.cleanUp();
      throw error;
    }
    return map;
  }

  setOptions(options: MapOptions): Promise<void> {
    return this.bridge.setOptions({ id: this.id, options });
  }

  setCamera(update: CameraUpdate): Promise<void> {
    const { animate, ...camera } = update;
    return this.bridge.setCamera({
      id: this.id,
      camera,
      duration: durationOf(animate, 0),
    });
  }

  getCamera(): Promise<CameraPosition> {
    return this.bridge.getCamera({ id: this.id });
  }

  fitBounds(
    bounds: LatLngBounds,
    options: FitBoundsOptions = {},
  ): Promise<void> {
    return this.bridge.fitBounds({
      id: this.id,
      bounds,
      padding: Math.max(0, options.padding ?? 0),
      duration: durationOf(options.animate, 0),
    });
  }

  getBounds(): Promise<LatLngBounds> {
    return this.bridge.getBounds({ id: this.id });
  }

  addMarkers(markers: Marker<T>[]): Promise<void> {
    return this.apply(() => this.markers.add(markers), 0);
  }

  updateMarkers(
    updates: MarkerUpdate<T>[],
    options: UpdateMarkersOptions = {},
  ): Promise<void> {
    return this.apply(
      () => this.markers.update(updates),
      markerDuration(options),
    );
  }

  removeMarkers(ids: string[]): Promise<void> {
    return this.apply(() => this.markers.remove(ids), 0);
  }

  setMarkers(
    markers: Marker<T>[],
    options: UpdateMarkersOptions = {},
  ): Promise<void> {
    return this.apply(() => this.markers.set(markers), markerDuration(options));
  }

  clearMarkers(): Promise<void> {
    return this.apply(() => this.markers.clear(), 0);
  }

  setMarkerLayout(options: MarkerLayoutOptions<T>): Promise<void> {
    return this.apply(() => {
      this.layout = resolveLayout(options, this.layout);
      this.queueEvents();
    }, 0);
  }

  getMarker(id: string): Marker<T> | undefined {
    const marker = this.markers.get(id);
    return marker && { ...marker, position: { ...marker.position } };
  }

  getMarkers(): Marker<T>[] {
    return this.markers
      .all()
      .map(marker => ({ ...marker, position: { ...marker.position } }));
  }

  on<K extends keyof MapEvents<T>>(
    event: K,
    handler: (event: MapEvents<T>[K]) => void,
  ): MapListener {
    const type = event as string;
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as Handler);
    this.queueEvents();
    return {
      remove: () => {
        const current = this.handlers.get(type);
        if (current?.delete(handler as Handler) && current.size === 0) {
          this.handlers.delete(type);
          this.queueEvents();
        }
      },
    };
  }

  refreshLayout(): void {
    this.tracker?.measure(true);
  }

  async destroy(): Promise<void> {
    if (this.destroyed) {
      return;
    }
    this.cleanUp();
    await this.bridge.destroy({ id: this.id });
  }

  /** Handles an event of this map from the platform. */
  handle(event: BridgeEvent): void {
    let payload: unknown;
    switch (event.type) {
      case 'markerClick':
      case 'infoWindowClick': {
        if (event.markerId?.startsWith(CLUSTER_PREFIX)) {
          if (event.type === 'markerClick') {
            this.clusterClick(event.markerId);
          }
          return;
        }
        const marker = event.markerId && this.getMarker(event.markerId);
        if (!marker) {
          return;
        }
        payload = { marker };
        break;
      }
      case 'markerDragStart':
      case 'markerDrag':
      case 'markerDragEnd': {
        if (!event.markerId || !event.position) {
          return;
        }
        const position = this.dropped(event.markerId, event.position);
        if (event.type === 'markerDragEnd') {
          // The marker stays where it was dropped: that is its position from now on.
          this.markers.moved(event.markerId, position);
          this.sync();
        }
        const marker = this.getMarker(event.markerId);
        if (!marker) {
          return;
        }
        payload = { marker, position };
        break;
      }
      case 'click':
      case 'longClick':
        payload = { position: event.position };
        break;
      case 'cameraMoveStart':
        payload = { gesture: event.gesture ?? false };
        break;
      case 'cameraMove':
        payload = { camera: event.camera };
        break;
      case 'cameraIdle':
        if (event.camera) {
          this.zoom = event.camera.zoom;
          if (
            this.layout.clustering &&
            Math.floor(this.zoom) !== this.display.clusterZoom
          ) {
            this.sync();
          }
        }
        payload = { camera: event.camera, bounds: event.bounds };
        break;
      case 'poiClick':
        payload = {
          position: event.position,
          placeId: event.placeId,
          name: event.name,
        };
        break;
      case 'iconError':
        payload = { markerId: event.markerId, message: event.message };
        break;
      default:
        payload = {};
    }
    for (const handler of [...(this.handlers.get(event.type) ?? [])]) {
      try {
        handler(payload as never);
      } catch (error) {
        console.error(error);
      }
    }
  }

  /** Changes the markers (the change throws before anything happens when it is invalid), then sends the difference. */
  private async apply(change: () => void, duration: number): Promise<void> {
    if (this.destroyed) {
      throw new Error(`The map "${this.id}" was destroyed.`);
    }
    change();
    const call = this.display.build(
      this.markers,
      this.layout,
      this.zoom,
      duration,
    );
    if (!MarkerDisplay.isEmpty(call)) {
      await this.bridge.applyMarkers(call);
    }
  }

  /** Sends what changed without the app asking: clusters after a zoom, a spread after a drag. */
  private sync(): void {
    this.apply(() => undefined, 0).catch(error => console.error(error));
  }

  private clusterClick(id: string): void {
    const cluster = this.display.clusters.get(id);
    if (!cluster) {
      return;
    }
    for (const handler of [...(this.handlers.get('clusterClick') ?? [])]) {
      try {
        handler({ cluster } as never);
      } catch (error) {
        console.error(error);
      }
    }
    if (this.layout.clustering?.zoomOnClick) {
      this.fitBounds(cluster.bounds, {
        padding: CLUSTER_PADDING,
        animate: true,
      }).catch(() => undefined);
    }
  }

  /**
   * The position a spread marker was dragged to, as the user sees it: the native side reports the point its icon is
   * drawn away from, so the offset is added back at the current zoom.
   */
  private dropped(id: string, position: LatLng): LatLng {
    const offset = this.display.offsets.get(id);
    if (!offset || this.zoom === undefined) {
      return position;
    }
    return shiftedPosition(position, offset, this.zoom);
  }

  private sendLayout(layout: BridgeLayout): void {
    if (!this.destroyed) {
      this.bridge.setLayout({ id: this.id, layout }).catch(() => undefined);
    }
  }

  /** Sends the event types listened to, once per task however many listeners change. */
  private queueEvents(): void {
    if (this.eventsQueued) {
      return;
    }
    this.eventsQueued = true;
    queueMicrotask(() => {
      this.eventsQueued = false;
      const events = new Set(this.handlers.keys());
      // The plugin itself needs the zoom (clusters, spread markers being dragged) and taps on clusters.
      events.add('cameraIdle');
      if (this.layout.clustering) {
        events.add('markerClick');
      }
      events.delete('clusterClick');
      const sorted = [...events].sort();
      const text = sorted.join(',');
      if (!this.destroyed && text !== this.eventsSent) {
        this.eventsSent = text;
        this.bridge
          .setEvents({ id: this.id, events: sorted })
          .catch(() => undefined);
      }
    });
  }

  private cleanUp(): void {
    this.destroyed = true;
    this.tracker?.stop();
    this.tracker = undefined;
    this.restoreBackgrounds?.();
    this.restoreBackgrounds = undefined;
    this.handlers.clear();
    maps.delete(this.id);
  }
}

function markerDuration(options: UpdateMarkersOptions): number {
  return Math.max(0, durationOf(options.animate, DEFAULT_MARKER_ANIMATION));
}

function dispatch(event: BridgeEvent): void {
  maps.get(event.mapId)?.handle(event);
}
