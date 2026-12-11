import type { PluginListenerHandle } from '@capacitor/core';

import type {
  CameraPosition,
  LatLng,
  LatLngBounds,
  MapOptions,
} from './definitions';

/** A rectangle in CSS pixels, in document coordinates (it does not change when the page itself scrolls). */
export interface BridgeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the map element is, sent to Android and iOS whenever it changes. The native side places the map under the
 * WebView at `map`, clipped to `clip`, follows the WebView's own scrolling by itself, and decides on every touch
 * without JavaScript: a touch goes to the map when it is inside `clip` and outside every rectangle in `occluders`
 * (HTML drawn over the map).
 */
export interface BridgeLayout {
  visible: boolean;
  map: BridgeRect;
  /** The part of the map not cut off by scrolling ancestors. */
  clip: BridgeRect;
  occluders: BridgeRect[];
}

/**
 * An icon image, sent once per map and then referred to by its key. The native side renders it once and shares it
 * between markers.
 */
export interface BridgeIcon {
  /**
   * `url`: http, https or data URL. `asset`: a file of the app's web assets, as a path from the web root. `svg`: SVG
   * markup in `source`.
   */
  kind: 'url' | 'asset' | 'svg';
  source: string;
  /** In CSS pixels; when missing, the native side uses the image's own size. */
  width?: number;
  height?: number;
}

export interface BridgeMarker {
  id: string;
  lat: number;
  lng: number;
  /** A key of `BridgeMarkersCall.icons` or of an earlier call. Missing: the default pin. */
  icon?: string;
  anchorX: number;
  anchorY: number;
  /**
   * Draw the icon this many CSS pixels away from its position (right and down), at every zoom. Used to spread
   * markers on the same spot. The native side moves the anchor by the offset divided by the icon's size.
   */
  offsetX: number;
  offsetY: number;
  title?: string;
  snippet?: string;
  zIndex: number;
  opacity: number;
  rotation: number;
  flat: boolean;
  draggable: boolean;
  visible: boolean;
}

export interface BridgeMarkersCall {
  id: string;
  /** New icons used by `add` or `update`. */
  icons: Record<string, BridgeIcon>;
  add: BridgeMarker[];
  /** Full marker states: the native side applies every field. */
  update: BridgeMarker[];
  remove: string[];
  /**
   * Markers to hide because they are in a cluster, and markers to show again. Applied after `add`, `update` and
   * `remove`. A hidden marker stays on the map, so showing it again is cheap. A marker is drawn when its own
   * `visible` is `true` and it is not hidden.
   */
  hide: string[];
  show: string[];
  /** Animate position changes in `update` for this many milliseconds. `0`: no animation. */
  animationDuration: number;
}

export interface BridgeCameraCall {
  id: string;
  camera: Partial<CameraPosition>;
  /** `-1`: no animation, `0`: the platform's default duration, more: milliseconds. */
  duration: number;
}

export interface BridgeCreateOptions {
  id: string;
  apiKey?: string;
  options: MapOptions;
  /** Native only. */
  layout?: BridgeLayout;
  /** Web only: the element the map fills. */
  element?: HTMLElement;
}

/** An event of a map, sent by every platform as the `mapEvent` plugin event. */
export interface BridgeEvent {
  mapId: string;
  type: string;
  position?: LatLng;
  markerId?: string;
  gesture?: boolean;
  camera?: CameraPosition;
  bounds?: LatLngBounds;
  placeId?: string;
  name?: string;
  message?: string;
}

/** The methods every platform implements (`WawjsGoogleMaps`). */
export interface GoogleMapsBridge {
  create(options: BridgeCreateOptions): Promise<void>;
  destroy(options: { id: string }): Promise<void>;
  /** Native only. */
  setLayout(options: { id: string; layout: BridgeLayout }): Promise<void>;
  setOptions(options: { id: string; options: MapOptions }): Promise<void>;
  setCamera(options: BridgeCameraCall): Promise<void>;
  getCamera(options: { id: string }): Promise<CameraPosition>;
  fitBounds(options: {
    id: string;
    bounds: LatLngBounds;
    padding: number;
    duration: number;
  }): Promise<void>;
  getBounds(options: { id: string }): Promise<LatLngBounds>;
  applyMarkers(options: BridgeMarkersCall): Promise<void>;
  /** The event types JavaScript listens to; the others are not sent. */
  setEvents(options: { id: string; events: string[] }): Promise<void>;
  addListener(
    eventName: 'mapEvent',
    listener: (event: BridgeEvent) => void,
  ): Promise<PluginListenerHandle>;
}
