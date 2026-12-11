import { WebPlugin } from '@capacitor/core';
import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

import type {
  BridgeCameraCall,
  BridgeCreateOptions,
  BridgeEvent,
  BridgeIcon,
  BridgeMarker,
  BridgeMarkersCall,
  GoogleMapsBridge,
} from './bridge';
import type {
  CameraPosition,
  LatLng,
  LatLngBounds,
  MapOptions,
  MapType,
} from './definitions';

const DEFAULT_CAMERA_ANIMATION = 500;

interface WebMarker {
  state: BridgeMarker;
  element: google.maps.marker.AdvancedMarkerElement;
  animation?: number;
  /** Inside a cluster. */
  hidden?: boolean;
}

interface WebMap {
  map: google.maps.Map;
  container: HTMLElement;
  icons: Map<string, BridgeIcon>;
  markers: Map<string, WebMarker>;
  events: Set<string>;
  listeners: google.maps.MapsEventListener[];
  traffic?: google.maps.TrafficLayer;
  infoWindow?: google.maps.InfoWindow;
  infoWindowMarker?: string;
  programmaticMove: boolean;
  moving: boolean;
  moveFrame: number;
  cameraFrame: number;
}

let loadedKey: string | undefined;

export class GoogleMapsWeb extends WebPlugin implements GoogleMapsBridge {
  private readonly maps = new Map<string, WebMap>();

  async create(options: BridgeCreateOptions): Promise<void> {
    const element = options.element;
    if (!element) {
      throw new Error('The web needs the map element.');
    }
    if (this.maps.has(options.id)) {
      throw new Error(`A map with id "${options.id}" already exists.`);
    }
    if (loadedKey === undefined) {
      loadedKey = options.apiKey ?? '';
      setOptions({ key: loadedKey, v: 'weekly' });
    }
    const [{ Map: MapClass }] = await Promise.all([
      importLibrary('maps'),
      importLibrary('marker'),
    ]);
    const container = document.createElement('div');
    container.style.cssText = 'position:absolute;inset:0;';
    if (getComputedStyle(element).position === 'static') {
      element.style.position = 'relative';
    }
    element.appendChild(container);
    const config = options.options;
    if (config.styles?.length) {
      console.warn(
        '@wawjs/capacitor-google-maps: JSON styles are ignored on the web, where markers need a Map ID. Style the map in the Google Cloud console.',
      );
    }
    const camera = config.camera ?? {};
    const map = new MapClass(container, {
      center: camera.target ?? { lat: 0, lng: 0 },
      zoom: camera.zoom ?? 2,
      heading: camera.bearing ?? 0,
      tilt: camera.tilt ?? 0,
      mapId: config.mapId || 'DEMO_MAP_ID',
      colorScheme: colorScheme(config.colorScheme),
      clickableIcons: true,
      disableDefaultUI: true,
      ...mapOptions(config),
    });
    const state: WebMap = {
      map,
      container,
      icons: new Map(),
      markers: new Map(),
      events: new Set(),
      listeners: [],
      programmaticMove: false,
      moving: false,
      moveFrame: 0,
      cameraFrame: 0,
    };
    this.maps.set(options.id, state);
    this.applyLayers(state, config);
    this.listen(options.id, state);
    await new Promise<void>(resolve =>
      google.maps.event.addListenerOnce(map, 'idle', () => resolve()),
    );
  }

  async destroy(options: { id: string }): Promise<void> {
    const state = this.maps.get(options.id);
    if (!state) {
      return;
    }
    this.maps.delete(options.id);
    cancelAnimationFrame(state.moveFrame);
    cancelAnimationFrame(state.cameraFrame);
    state.listeners.forEach(listener => listener.remove());
    state.infoWindow?.close();
    state.traffic?.setMap(null);
    for (const marker of state.markers.values()) {
      cancelAnimationFrame(marker.animation ?? 0);
      marker.element.map = null;
    }
    google.maps.event.clearInstanceListeners(state.map);
    state.container.remove();
  }

  async setLayout(): Promise<void> {
    // The web map lives inside its element; there is no layout to follow.
  }

  async setOptions(options: {
    id: string;
    options: MapOptions;
  }): Promise<void> {
    const state = this.state(options.id);
    state.map.setOptions(mapOptions(options.options));
    this.applyLayers(state, options.options);
  }

  async setCamera(call: BridgeCameraCall): Promise<void> {
    const state = this.state(call.id);
    const target: google.maps.CameraOptions = {};
    if (call.camera.target) {
      target.center = call.camera.target;
    }
    if (call.camera.zoom !== undefined) {
      target.zoom = call.camera.zoom;
    }
    if (call.camera.bearing !== undefined) {
      target.heading = call.camera.bearing;
    }
    if (call.camera.tilt !== undefined) {
      target.tilt = call.camera.tilt;
    }
    await this.moveCamera(
      state,
      target,
      call.duration < 0 ? 0 : call.duration || DEFAULT_CAMERA_ANIMATION,
    );
  }

  async getCamera(options: { id: string }): Promise<CameraPosition> {
    return cameraOf(this.state(options.id).map);
  }

  async fitBounds(options: {
    id: string;
    bounds: LatLngBounds;
    padding: number;
    duration: number;
  }): Promise<void> {
    const state = this.state(options.id);
    state.programmaticMove = true;
    state.map.fitBounds(boundsLiteral(options.bounds), options.padding);
    await new Promise<void>(resolve =>
      google.maps.event.addListenerOnce(state.map, 'idle', () => resolve()),
    );
  }

  async getBounds(options: { id: string }): Promise<LatLngBounds> {
    return boundsOf(this.state(options.id).map);
  }

  async applyMarkers(call: BridgeMarkersCall): Promise<void> {
    const state = this.state(call.id);
    for (const [key, icon] of Object.entries(call.icons)) {
      state.icons.set(key, icon);
    }
    for (const id of call.remove) {
      const marker = state.markers.get(id);
      if (marker) {
        cancelAnimationFrame(marker.animation ?? 0);
        marker.element.map = null;
        state.markers.delete(id);
        if (state.infoWindowMarker === id) {
          state.infoWindow?.close();
        }
      }
    }
    for (const spec of call.add) {
      this.addMarker(call.id, state, spec);
    }
    for (const spec of call.update) {
      const marker = state.markers.get(spec.id);
      if (marker) {
        this.updateMarker(call.id, state, marker, spec, call.animationDuration);
      }
    }
    for (const [ids, hidden] of [
      [call.hide, true],
      [call.show, false],
    ] as const) {
      for (const id of ids) {
        const marker = state.markers.get(id);
        if (marker) {
          marker.hidden = hidden;
          marker.element.map = isShown(marker) ? state.map : null;
          if (hidden && state.infoWindowMarker === id) {
            state.infoWindow?.close();
          }
        }
      }
    }
  }

  async setEvents(options: { id: string; events: string[] }): Promise<void> {
    this.state(options.id).events = new Set(options.events);
  }

  private state(id: string): WebMap {
    const state = this.maps.get(id);
    if (!state) {
      throw new Error(`There is no map with id "${id}".`);
    }
    return state;
  }

  private emit(state: WebMap, event: BridgeEvent): void {
    if (state.events.has(event.type)) {
      this.notifyListeners('mapEvent', event);
    }
  }

  private listen(mapId: string, state: WebMap): void {
    const map = state.map;
    const add = (name: string, handler: (event: never) => void) =>
      state.listeners.push(map.addListener(name, handler));
    add(
      'click',
      (event: google.maps.MapMouseEvent | google.maps.IconMouseEvent) => {
        const position = event.latLng?.toJSON();
        if (!position) {
          return;
        }
        if ('placeId' in event && event.placeId) {
          this.emit(state, {
            mapId,
            type: 'poiClick',
            position,
            placeId: event.placeId,
            name: '',
          });
        } else {
          this.emit(state, { mapId, type: 'click', position });
        }
      },
    );
    add('contextmenu', (event: google.maps.MapMouseEvent) => {
      const position = event.latLng?.toJSON();
      if (position) {
        this.emit(state, { mapId, type: 'longClick', position });
      }
    });
    add('dragstart', () => {
      state.programmaticMove = false;
      this.startMove(mapId, state, true);
    });
    add('bounds_changed', () => {
      this.startMove(mapId, state, !state.programmaticMove);
      if (!state.moveFrame) {
        state.moveFrame = requestAnimationFrame(() => {
          state.moveFrame = 0;
          this.emit(state, {
            mapId,
            type: 'cameraMove',
            camera: cameraOf(map),
          });
        });
      }
    });
    add('idle', () => {
      state.moving = false;
      state.programmaticMove = false;
      this.emit(state, {
        mapId,
        type: 'cameraIdle',
        camera: cameraOf(map),
        bounds: boundsOf(map),
      });
    });
  }

  private startMove(mapId: string, state: WebMap, gesture: boolean): void {
    if (!state.moving) {
      state.moving = true;
      this.emit(state, { mapId, type: 'cameraMoveStart', gesture });
    }
  }

  private applyLayers(state: WebMap, options: MapOptions): void {
    if (options.traffic !== undefined) {
      if (options.traffic && !state.traffic) {
        state.traffic = new google.maps.TrafficLayer();
        state.traffic.setMap(state.map);
      } else if (!options.traffic && state.traffic) {
        state.traffic.setMap(null);
        state.traffic = undefined;
      }
    }
  }

  private async moveCamera(
    state: WebMap,
    target: google.maps.CameraOptions,
    duration: number,
  ): Promise<void> {
    cancelAnimationFrame(state.cameraFrame);
    state.programmaticMove = true;
    if (duration <= 0) {
      state.map.moveCamera(target);
      return;
    }
    const from = cameraOf(state.map);
    const to = {
      lat: target.center ? latOf(target.center) : from.target.lat,
      lng: target.center ? lngOf(target.center) : from.target.lng,
      zoom: target.zoom ?? from.zoom,
      heading: target.heading ?? from.bearing,
      tilt: target.tilt ?? from.tilt,
    };
    const lngDelta = ((((to.lng - from.target.lng) % 360) + 540) % 360) - 180;
    const headingDelta =
      ((((to.heading - from.bearing) % 360) + 540) % 360) - 180;
    const start = performance.now();
    await new Promise<void>(resolve => {
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        state.map.moveCamera({
          center: {
            lat: from.target.lat + (to.lat - from.target.lat) * e,
            lng: from.target.lng + lngDelta * e,
          },
          zoom: from.zoom + (to.zoom - from.zoom) * e,
          heading: from.bearing + headingDelta * e,
          tilt: from.tilt + (to.tilt - from.tilt) * e,
        });
        if (t < 1) {
          state.cameraFrame = requestAnimationFrame(step);
        } else {
          state.cameraFrame = 0;
          resolve();
        }
      };
      state.cameraFrame = requestAnimationFrame(step);
    });
  }

  private addMarker(mapId: string, state: WebMap, spec: BridgeMarker): void {
    const element = new google.maps.marker.AdvancedMarkerElement({
      position: { lat: spec.lat, lng: spec.lng },
    });
    const marker: WebMarker = { state: spec, element };
    state.markers.set(spec.id, marker);
    element.addEventListener('gmp-click', () => {
      this.emit(state, { mapId, type: 'markerClick', markerId: spec.id });
      const current = marker.state;
      if (current.title || current.snippet) {
        this.openInfoWindow(mapId, state, marker);
      }
    });
    element.addListener('dragstart', () =>
      this.emitDrag(mapId, state, marker, 'markerDragStart'),
    );
    element.addListener('drag', () =>
      this.emitDrag(mapId, state, marker, 'markerDrag'),
    );
    element.addListener('dragend', () => {
      const position = positionOf(element);
      if (position) {
        marker.state = { ...marker.state, ...position };
      }
      this.emitDrag(mapId, state, marker, 'markerDragEnd');
    });
    this.applyMarker(mapId, state, marker, spec, true);
  }

  private updateMarker(
    mapId: string,
    state: WebMap,
    marker: WebMarker,
    spec: BridgeMarker,
    duration: number,
  ): void {
    const previous = marker.state;
    const moved = previous.lat !== spec.lat || previous.lng !== spec.lng;
    this.applyMarker(mapId, state, marker, spec, previous.icon !== spec.icon);
    if (!moved) {
      return;
    }
    cancelAnimationFrame(marker.animation ?? 0);
    if (duration <= 0) {
      marker.element.position = { lat: spec.lat, lng: spec.lng };
      return;
    }
    const from = positionOf(marker.element) ?? {
      lat: previous.lat,
      lng: previous.lng,
    };
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      marker.element.position = {
        lat: from.lat + (spec.lat - from.lat) * t,
        lng: from.lng + (spec.lng - from.lng) * t,
      };
      marker.animation = t < 1 ? requestAnimationFrame(step) : undefined;
    };
    marker.animation = requestAnimationFrame(step);
  }

  private applyMarker(
    mapId: string,
    state: WebMap,
    marker: WebMarker,
    spec: BridgeMarker,
    iconChanged: boolean,
  ): void {
    const element = marker.element;
    marker.state = spec;
    element.title = spec.title ?? '';
    element.zIndex = spec.zIndex;
    element.gmpDraggable = spec.draggable;
    if (iconChanged || !element.content) {
      element.content = this.content(mapId, state, spec);
    }
    const content = element.content as HTMLElement | null;
    if (content) {
      content.style.opacity = String(spec.opacity);
      content.style.transform = transformOf(spec);
      content.style.transformOrigin = `${spec.anchorX * 100}% ${spec.anchorY * 100}%`;
    }
    element.map = isShown(marker) ? state.map : null;
  }

  private content(
    mapId: string,
    state: WebMap,
    spec: BridgeMarker,
  ): HTMLElement {
    const icon = spec.icon ? state.icons.get(spec.icon) : undefined;
    if (!icon) {
      return new google.maps.marker.PinElement().element;
    }
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    image.style.display = 'block';
    if (icon.width && icon.height) {
      image.width = icon.width;
      image.height = icon.height;
    }
    image.src = imageSource(icon);
    image.onerror = () => {
      const marker = state.markers.get(spec.id);
      if (!marker || marker.element.content !== image) {
        return;
      }
      marker.element.content = new google.maps.marker.PinElement().element;
      this.emit(state, {
        mapId,
        type: 'iconError',
        markerId: spec.id,
        message: `The icon could not be loaded: ${icon.kind === 'svg' ? 'SVG markup' : icon.source.slice(0, 200)}`,
      });
    };
    return image;
  }

  private openInfoWindow(
    mapId: string,
    state: WebMap,
    marker: WebMarker,
  ): void {
    const content = document.createElement('div');
    if (marker.state.title) {
      const title = document.createElement('strong');
      title.textContent = marker.state.title;
      content.appendChild(title);
    }
    if (marker.state.snippet) {
      const snippet = document.createElement('div');
      snippet.textContent = marker.state.snippet;
      content.appendChild(snippet);
    }
    const id = marker.state.id;
    content.addEventListener('click', () =>
      this.emit(state, { mapId, type: 'infoWindowClick', markerId: id }),
    );
    state.infoWindow ??= new google.maps.InfoWindow();
    state.infoWindow.setContent(content);
    state.infoWindow.open({ map: state.map, anchor: marker.element });
    state.infoWindowMarker = id;
  }

  private emitDrag(
    mapId: string,
    state: WebMap,
    marker: WebMarker,
    type: string,
  ): void {
    const position = positionOf(marker.element);
    if (position) {
      this.emit(state, { mapId, type, markerId: marker.state.id, position });
    }
  }
}

function mapOptions(options: MapOptions): google.maps.MapOptions {
  const result: google.maps.MapOptions = {};
  if (options.mapType) {
    result.mapTypeId = mapTypeId(options.mapType);
  }
  if (options.minZoom !== undefined) {
    result.minZoom = options.minZoom;
  }
  if (options.maxZoom !== undefined) {
    result.maxZoom = options.maxZoom;
  }
  if (options.gestures) {
    const {
      scroll = true,
      zoom = true,
      rotate = true,
      tilt = true,
    } = options.gestures;
    result.gestureHandling = scroll || zoom ? 'greedy' : 'none';
    result.scrollwheel = zoom;
    result.headingInteractionEnabled = rotate;
    result.tiltInteractionEnabled = tilt;
  } else if (result.gestureHandling === undefined) {
    result.gestureHandling = 'greedy';
  }
  if (options.controls) {
    result.zoomControl = options.controls.zoom ?? false;
    result.mapTypeControl = options.controls.mapType ?? false;
    result.fullscreenControl = options.controls.mapType ?? false;
  }
  return result;
}

function mapTypeId(type: MapType): string {
  switch (type) {
    case 'satellite':
      return 'satellite';
    case 'hybrid':
      return 'hybrid';
    case 'terrain':
      return 'terrain';
    default:
      return 'roadmap';
  }
}

function colorScheme(
  scheme: MapOptions['colorScheme'],
): google.maps.ColorScheme {
  switch (scheme) {
    case 'dark':
      return google.maps.ColorScheme.DARK;
    case 'system':
      return google.maps.ColorScheme.FOLLOW_SYSTEM;
    default:
      return google.maps.ColorScheme.LIGHT;
  }
}

function cameraOf(map: google.maps.Map): CameraPosition {
  const center = map.getCenter()?.toJSON() ?? { lat: 0, lng: 0 };
  return {
    target: center,
    zoom: map.getZoom() ?? 0,
    bearing: map.getHeading() ?? 0,
    tilt: map.getTilt() ?? 0,
  };
}

function boundsOf(map: google.maps.Map): LatLngBounds {
  const bounds = map.getBounds()?.toJSON();
  if (!bounds) {
    const center = cameraOf(map).target;
    return { southwest: center, northeast: center };
  }
  return {
    southwest: { lat: bounds.south, lng: bounds.west },
    northeast: { lat: bounds.north, lng: bounds.east },
  };
}

function boundsLiteral(bounds: LatLngBounds): google.maps.LatLngBoundsLiteral {
  return {
    south: bounds.southwest.lat,
    west: bounds.southwest.lng,
    north: bounds.northeast.lat,
    east: bounds.northeast.lng,
  };
}

function latOf(value: google.maps.LatLng | google.maps.LatLngLiteral): number {
  return typeof value.lat === 'function' ? value.lat() : value.lat;
}

function lngOf(value: google.maps.LatLng | google.maps.LatLngLiteral): number {
  return typeof value.lng === 'function' ? value.lng() : value.lng;
}

function positionOf(
  element: google.maps.marker.AdvancedMarkerElement,
): LatLng | undefined {
  const position = element.position;
  if (!position) {
    return undefined;
  }
  return { lat: latOf(position), lng: lngOf(position) };
}

/**
 * Advanced markers put the content's bottom centre on the position. This moves the anchor point there instead, and
 * rotates around it.
 */
export function transformOf(
  spec: Pick<
    BridgeMarker,
    'anchorX' | 'anchorY' | 'rotation' | 'offsetX' | 'offsetY'
  >,
): string {
  const x = (0.5 - spec.anchorX) * 100;
  const y = (1 - spec.anchorY) * 100;
  const offset =
    spec.offsetX || spec.offsetY
      ? `translate(${spec.offsetX}px, ${spec.offsetY}px) `
      : '';
  const rotate = spec.rotation ? ` rotate(${spec.rotation}deg)` : '';
  return `${offset}translate(${x}%, ${y}%)${rotate}`;
}

function isShown(marker: WebMarker): boolean {
  return marker.state.visible && !marker.hidden;
}

export function imageSource(icon: BridgeIcon): string {
  switch (icon.kind) {
    case 'svg':
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon.source)}`;
    case 'asset':
      return `/${icon.source}`;
    default:
      return icon.source;
  }
}
