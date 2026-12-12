export interface LatLng {
  lat: number;
  lng: number;
}

export interface LatLngBounds {
  southwest: LatLng;
  northeast: LatLng;
}

export interface Size {
  /** Width in CSS pixels (points on iOS). */
  width: number;
  /** Height in CSS pixels (points on iOS). */
  height: number;
}

/**
 * A point inside an icon, as fractions of its size: `{ x: 0, y: 0 }` is the top left corner, `{ x: 0.5, y: 1 }` the
 * middle of the bottom edge.
 */
export interface Anchor {
  x: number;
  y: number;
}

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type MapType = 'normal' | 'satellite' | 'hybrid' | 'terrain' | 'none';

export type ColorScheme = 'light' | 'dark' | 'system';

export interface CameraPosition {
  target: LatLng;
  zoom: number;
  /** Direction the camera faces, in degrees clockwise from north. */
  bearing: number;
  /** Angle from the nadir, in degrees. */
  tilt: number;
}

export interface AnimationOptions {
  /** Duration in milliseconds. Default: the platform's own duration. */
  duration?: number;
}

export interface CameraUpdate extends Partial<CameraPosition> {
  /** Animate the move. `true` uses the platform's default duration. Default: `false`. */
  animate?: boolean | AnimationOptions;
}

export interface FitBoundsOptions {
  /** Space in CSS pixels kept free around the bounds. Default: `0`. */
  padding?: number;
  animate?: boolean | AnimationOptions;
}

/** One rule of a JSON map style, as Google documents it for all three platforms. */
export interface MapStyleRule {
  featureType?: string;
  elementType?: string;
  stylers: Record<string, string | number | boolean>[];
}

export interface GestureOptions {
  /** Default: `true`. */
  scroll?: boolean;
  /** Default: `true`. */
  zoom?: boolean;
  /** Default: `true`. */
  rotate?: boolean;
  /** Default: `true`. */
  tilt?: boolean;
}

export interface ControlOptions {
  /** Zoom buttons (Android and web). Default: `false`. */
  zoom?: boolean;
  /** Compass shown when the map is rotated (Android and iOS). Default: `true`. */
  compass?: boolean;
  /** Button that moves the camera to the user's location (Android and iOS). Default: `true`. */
  myLocationButton?: boolean;
  /** Map type and full screen buttons on the web. Default: `false`. */
  mapType?: boolean;
}

export interface MapOptions {
  /** Where the camera starts. Default: zoom 2 over `{ lat: 0, lng: 0 }`. */
  camera?: Partial<CameraPosition>;
  /** Default: `'normal'`. */
  mapType?: MapType;
  /**
   * A Map ID from the Google Cloud console (cloud styling, vector maps). On the web it is required for SVG and pin
   * icons to use advanced markers; without it the plugin uses `DEMO_MAP_ID`.
   */
  mapId?: string;
  /** JSON style rules. Ignored on the web when a Map ID is used: style the map in the cloud console instead. */
  styles?: MapStyleRule[];
  /** Default: `'light'`. */
  colorScheme?: ColorScheme;
  minZoom?: number;
  maxZoom?: number;
  /** Space in CSS pixels the map keeps free for UI drawn over it (controls, camera centering). */
  padding?: Padding;
  gestures?: GestureOptions;
  controls?: ControlOptions;
  /**
   * Show the user's location. The app asks for the location permission first (for example with
   * `@capacitor/geolocation`). Default: `false`.
   */
  myLocation?: boolean;
  /** Default: `false`. */
  traffic?: boolean;
  /** Default: `true`. */
  buildings?: boolean;
  /** Default: `false`. */
  indoor?: boolean;
}

export interface CreateMapOptions<T = unknown> {
  /** A unique id for the map. Creating a second map with the same id fails. */
  id: string;
  /**
   * The element the map fills. It must have a size. On Android and iOS the native map is drawn under the WebView
   * where this element is, so the element and the elements behind it must be transparent: the plugin makes the
   * element's ancestors transparent while the map exists (see `transparentAncestors`).
   */
  element: HTMLElement;
  /**
   * The Google Maps API key for the web and iOS. Android reads its key from `AndroidManifest.xml` (see the README).
   */
  apiKey?: string;
  options?: MapOptions;
  /**
   * Make the element's ancestors (`html` and `body` included) transparent while the map exists, so the native map
   * under the WebView shows through. Their inline background is restored on `destroy()`. Default: `true`.
   */
  transparentAncestors?: boolean;
  /** Clustering and markers on the same spot. Can be changed later with `setMarkerLayout()`. */
  markerLayout?: MarkerLayoutOptions<T>;
}

/**
 * Markers close together on screen join a cluster: one icon with their count. Clusters are computed by the plugin
 * in JavaScript, the same way on every platform, and only change when the markers or the whole-number zoom change.
 */
export interface ClusterOptions<T = unknown> {
  /** Markers closer than this on screen, in CSS pixels, form a cluster. Default: `60`. */
  radius?: number;
  /** The fewest markers that form a cluster. Default: `2`. */
  minMarkers?: number;
  /** The highest zoom with clusters. Above it every marker shows on its own. Default: `16`. */
  maxZoom?: number;
  /** Tapping a cluster zooms the map to its markers. Default: `true`. */
  zoomOnClick?: boolean;
  /** Fill of the default cluster icon. Default: `'#1A73E8'`. */
  color?: string;
  /** Color of the count on the default cluster icon. Default: `'#FFFFFF'`. */
  textColor?: string;
  /**
   * The icon of a cluster, instead of the default circle with the count. Called again whenever a cluster changes;
   * icons that come out the same are rendered once.
   */
  icon?: (cluster: MarkerCluster<T>) => MarkerIcon;
  /** Default: `1000`, above markers with a lower `zIndex`. */
  zIndex?: number;
}

export interface MarkerCluster<T = unknown> {
  /** The centre of its markers. */
  position: LatLng;
  count: number;
  bounds: LatLngBounds;
  markers: Marker<T>[];
}

/**
 * Markers on the same spot (closer than `distance` meters) are spread around it on screen, so each one can be seen
 * and tapped. Only the drawing moves, by a fixed number of pixels at every zoom: positions and events stay real.
 */
export interface SameSpotOptions {
  /** Markers closer than this, in meters, are on the same spot. Default: `1`. */
  distance?: number;
  /** About how far apart the spread markers are, in CSS pixels. Default: `40`. */
  spacing?: number;
}

export interface MarkerLayoutOptions<T = unknown> {
  /** Default: off. `true` uses the default options. */
  clustering?: boolean | ClusterOptions<T>;
  /** Default: on. `false` lets markers on the same spot cover each other. */
  sameSpot?: boolean | SameSpotOptions;
}

/**
 * An image by URL: `https:` or `http:`, a `data:` URL, or a file of the app (`/assets/pin.svg`, `assets/pin.png`).
 * SVG files and `data:image/svg+xml` URLs are rendered as SVG.
 */
export interface UrlIcon {
  url: string;
  /** Size on screen. Default: the image's own size (for SVG, its `width` and `height`, else 32 by 32). */
  size?: Size;
  /** Default: `{ x: 0.5, y: 1 }`. */
  anchor?: Anchor;
}

/** An SVG document as text, for example `'<svg xmlns="http://www.w3.org/2000/svg" ...>...</svg>'`. */
export interface SvgIcon {
  svg: string;
  /** Size on screen. Default: the SVG's `width` and `height`, else its `viewBox`, else 32 by 32. */
  size?: Size;
  /** Default: `{ x: 0.5, y: 1 }`. */
  anchor?: Anchor;
}

/** A map pin drawn by the plugin. It looks the same on every platform. */
export interface PinIcon {
  pin: {
    /** Fill color. Default: `'#EA4335'`. */
    background?: string;
    /** Outline color. Default: a darker shade of the fill. */
    border?: string;
    /** Color of the dot or the glyph. Default: `'#FFFFFF'` with a glyph, else a darker shade of the fill. */
    glyphColor?: string;
    /** One or two characters shown in the pin instead of the dot, for example `'A'` or `'7'`. */
    glyph?: string;
    /** Default: `1` (27 by 43 CSS pixels). */
    scale?: number;
  };
}

export type MarkerIcon = UrlIcon | SvgIcon | PinIcon;

export interface Marker<T = unknown> {
  /** The app's id for the marker. Unique on its map. */
  id: string;
  position: LatLng;
  /** Default: the platform's red pin. */
  icon?: MarkerIcon;
  /** Shown in the info window when the marker is tapped. */
  title?: string;
  /** Second line of the info window. */
  snippet?: string;
  zIndex?: number;
  /** From `0` to `1`. Default: `1`. */
  opacity?: number;
  /** Degrees clockwise. Default: `0`. */
  rotation?: number;
  /** Lie flat on the map (rotates and tilts with it) instead of facing the camera. Default: `false`. */
  flat?: boolean;
  /** Default: `false`. */
  draggable?: boolean;
  /** Default: `true`. */
  visible?: boolean;
  /** Can join a cluster when clustering is on. Default: `true`. */
  cluster?: boolean;
  /** Any data of the app. It stays in JavaScript and comes back with the marker's events. */
  data?: T;
}

/** The fields of a marker to change. A field set to `undefined` keeps its value. */
export type MarkerUpdate<T = unknown> = Pick<Marker<T>, 'id'> &
  Partial<Omit<Marker<T>, 'id'>>;

export interface UpdateMarkersOptions {
  /** Animate position changes. */
  animate?: boolean | AnimationOptions;
}

export interface MapClickEvent {
  position: LatLng;
}

export interface CameraMoveStartEvent {
  /** `true` when the user moved the map, `false` when the app did. */
  gesture: boolean;
}

export interface CameraEvent {
  camera: CameraPosition;
}

export interface CameraIdleEvent {
  camera: CameraPosition;
  bounds: LatLngBounds;
}

export interface MarkerEvent<T = unknown> {
  marker: Marker<T>;
}

export interface MarkerDragEvent<T = unknown> {
  marker: Marker<T>;
  position: LatLng;
}

export interface PoiClickEvent {
  position: LatLng;
  placeId: string;
  name: string;
}

export interface ClusterClickEvent<T = unknown> {
  cluster: MarkerCluster<T>;
}

export interface IconErrorEvent {
  /** The marker that shows the default pin because its icon could not be loaded. */
  markerId: string;
  message: string;
}

export interface MapEvents<T = unknown> {
  click: MapClickEvent;
  longClick: MapClickEvent;
  cameraMoveStart: CameraMoveStartEvent;
  /** Fires at most once per frame while the camera moves. */
  cameraMove: CameraEvent;
  cameraIdle: CameraIdleEvent;
  markerClick: MarkerEvent<T>;
  /** A cluster was tapped. With `zoomOnClick` (the default) the map also zooms to its markers. */
  clusterClick: ClusterClickEvent<T>;
  markerDragStart: MarkerDragEvent<T>;
  markerDrag: MarkerDragEvent<T>;
  markerDragEnd: MarkerDragEvent<T>;
  infoWindowClick: MarkerEvent<T>;
  poiClick: PoiClickEvent;
  myLocationButtonClick: Record<string, never>;
  iconError: IconErrorEvent;
}

export type MapEventName = keyof MapEvents;

export interface MapListener {
  remove(): void;
}

/** A map created with `GoogleMap.create()`. `T` is the type of the markers' `data`. */
export interface GoogleMapInstance<T = unknown> {
  readonly id: string;
  setOptions(options: MapOptions): Promise<void>;
  /** Resolves when the camera arrives (after the animation, if any). */
  setCamera(update: CameraUpdate): Promise<void>;
  getCamera(): Promise<CameraPosition>;
  fitBounds(bounds: LatLngBounds, options?: FitBoundsOptions): Promise<void>;
  getBounds(): Promise<LatLngBounds>;
  /** Adds markers in one call. Rejects when an id is already on the map; nothing is added then. */
  addMarkers(markers: Marker<T>[]): Promise<void>;
  /** Changes markers in one call. Rejects when an id is not on the map; nothing changes then. */
  updateMarkers(
    updates: MarkerUpdate<T>[],
    options?: UpdateMarkersOptions,
  ): Promise<void>;
  /** Removes markers in one call. Unknown ids are ignored. */
  removeMarkers(ids: string[]): Promise<void>;
  /**
   * Makes the map show exactly these markers: adds the new ids, updates the changed ones and removes the rest, in
   * one call.
   */
  setMarkers(
    markers: Marker<T>[],
    options?: UpdateMarkersOptions,
  ): Promise<void>;
  clearMarkers(): Promise<void>;
  getMarker(id: string): Marker<T> | undefined;
  getMarkers(): Marker<T>[];
  /** Turns clustering and the spreading of markers on the same spot on or off, or changes their options. */
  setMarkerLayout(options: MarkerLayoutOptions<T>): Promise<void>;
  on<K extends keyof MapEvents<T>>(
    event: K,
    handler: (event: MapEvents<T>[K]) => void,
  ): MapListener;
  /**
   * Measures the element again. The plugin follows size, position and scroll changes by itself; call this after a
   * change it cannot see, such as a CSS transform animation.
   */
  refreshLayout(): void;
  /** Removes the map and its listeners. */
  destroy(): Promise<void>;
}

/** The plugin's entry point: `GoogleMap.create(...)`. */
export interface GoogleMapApi {
  create<T = unknown>(
    options: CreateMapOptions<T>,
  ): Promise<GoogleMapInstance<T>>;
}
