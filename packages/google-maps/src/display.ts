import type { BridgeMarker, BridgeMarkersCall } from './bridge';
import { ClusterIndex, boundsOf, positionOf } from './cluster';
import type {
  ClusterOptions,
  Marker,
  MarkerCluster,
  MarkerIcon,
  MarkerLayoutOptions,
  SameSpotOptions,
} from './definitions';
import { DEFAULT_ANCHOR, clusterIcon, resolveIcon } from './icons';
import type { ResolvedIcon } from './icons';
import { RESERVED_PREFIX } from './markers';
import type { MarkerStore } from './markers';
import { sameSpotGroups, spreadOffsets } from './spread';
import type { Offset } from './spread';

export const CLUSTER_PREFIX = `${RESERVED_PREFIX}cluster:`;

export interface ResolvedClustering<T> {
  radius: number;
  minMarkers: number;
  maxZoom: number;
  zoomOnClick: boolean;
  color?: string;
  textColor?: string;
  icon?: (cluster: MarkerCluster<T>) => MarkerIcon;
  zIndex: number;
}

export interface ResolvedSameSpot {
  distance: number;
  spacing: number;
}

export interface ResolvedLayout<T> {
  clustering?: ResolvedClustering<T>;
  sameSpot?: ResolvedSameSpot;
}

/** Fills in the defaults: clustering off, same-spot spreading on. */
export function resolveLayout<T>(
  options: MarkerLayoutOptions<T> | undefined,
  current: ResolvedLayout<T> = { sameSpot: resolveSameSpot(true) },
): ResolvedLayout<T> {
  if (!options) {
    return current;
  }
  return {
    clustering:
      options.clustering === undefined
        ? current.clustering
        : resolveClustering(options.clustering),
    sameSpot:
      options.sameSpot === undefined
        ? current.sameSpot
        : resolveSameSpot(options.sameSpot),
  };
}

function resolveClustering<T>(
  value: boolean | ClusterOptions<T>,
): ResolvedClustering<T> | undefined {
  if (value === false) {
    return undefined;
  }
  const options = value === true ? {} : value;
  return {
    radius: positive(options.radius) ?? 60,
    minMarkers: Math.max(2, Math.round(positive(options.minMarkers) ?? 2)),
    maxZoom: Math.round(finite(options.maxZoom) ?? 16),
    zoomOnClick: options.zoomOnClick ?? true,
    color: options.color,
    textColor: options.textColor,
    icon: options.icon,
    zIndex: finite(options.zIndex) ?? 1000,
  };
}

function resolveSameSpot(
  value: boolean | SameSpotOptions,
): ResolvedSameSpot | undefined {
  if (value === false) {
    return undefined;
  }
  const options = value === true ? {} : value;
  return {
    distance: positive(options.distance) ?? 1,
    spacing: positive(options.spacing) ?? 40,
  };
}

interface Built {
  bridge: BridgeMarker;
  icon?: ResolvedIcon;
}

/**
 * What the native side shows for one map, and the call that brings it there. The app's markers are always on the
 * native map (members of a cluster are hidden, not removed, so a cluster opens without sending them again); clusters
 * are extra markers with reserved ids; markers on the same spot get screen offsets. Each build compares the wanted
 * state with what was sent and sends only the difference.
 */
export class MarkerDisplay<T> {
  /** The clusters on the map, by their marker id. */
  clusters = new Map<string, MarkerCluster<T>>();
  /** Screen offsets of spread markers, by marker id. */
  offsets = new Map<string, Offset>();
  /** The whole-number zoom the clusters were built for, if clustering is on. */
  clusterZoom?: number;

  private readonly sent = new Map<string, BridgeMarker>();
  private hidden = new Set<string>();
  private readonly sentIcons = new Set<string>();
  private readonly built = new WeakMap<Marker<T>, Built>();
  private readonly resolvedIcons = new WeakMap<MarkerIcon, ResolvedIcon>();
  private index?: { key: string; index: ClusterIndex };

  constructor(
    private readonly mapId: string,
    private readonly base: string,
  ) {}

  build(
    store: MarkerStore<T>,
    layout: ResolvedLayout<T>,
    zoom: number | undefined,
    duration: number,
  ): BridgeMarkersCall {
    const call: BridgeMarkersCall = {
      id: this.mapId,
      icons: {},
      add: [],
      update: [],
      remove: [],
      hide: [],
      show: [],
      animationDuration: duration,
    };
    const all = store.all();
    const wanted = new Map<string, Built>();
    const hide = new Set<string>();
    this.clusters = new Map();
    this.clusterZoom = undefined;

    const clustering = layout.clustering;
    if (clustering && zoom !== undefined && Number.isFinite(zoom)) {
      this.clusterZoom = Math.floor(zoom);
      const candidates = all.filter(
        marker => marker.visible !== false && marker.cluster !== false,
      );
      const key = `${store.version}/${clustering.radius}/${clustering.minMarkers}/${clustering.maxZoom}`;
      if (this.index?.key !== key) {
        this.index = {
          key,
          index: new ClusterIndex(
            candidates.map(marker => marker.position),
            clustering,
          ),
        };
      }
      for (const node of this.index.index.at(zoom)) {
        if (node.count < 2) {
          continue;
        }
        const markers = node.members.map(i => candidates[i]);
        const cluster: MarkerCluster<T> = {
          position: positionOf(node),
          count: node.count,
          bounds: boundsOf(node),
          markers,
        };
        const id = CLUSTER_PREFIX + markers[0].id;
        this.clusters.set(id, cluster);
        wanted.set(id, this.clusterMarker(id, cluster, clustering));
        for (const marker of markers) {
          hide.add(marker.id);
        }
      }
    }

    this.offsets = new Map();
    if (layout.sameSpot) {
      const singles = all.filter(
        marker => marker.visible !== false && !hide.has(marker.id),
      );
      const groups = sameSpotGroups(
        singles.map(marker => marker.position),
        layout.sameSpot.distance,
      );
      for (const group of groups) {
        const offsets = spreadOffsets(group.length, layout.sameSpot.spacing);
        group.forEach((index, i) =>
          this.offsets.set(singles[index].id, offsets[i]),
        );
      }
    }

    for (const marker of all) {
      const built = this.markerOf(marker);
      const offset = this.offsets.get(marker.id);
      wanted.set(
        marker.id,
        offset
          ? {
              ...built,
              bridge: { ...built.bridge, offsetX: offset.x, offsetY: offset.y },
            }
          : built,
      );
    }

    for (const id of [...this.sent.keys()]) {
      if (!wanted.has(id)) {
        this.sent.delete(id);
        this.hidden.delete(id);
        call.remove.push(id);
      }
    }
    for (const [id, built] of wanted) {
      const previous = this.sent.get(id);
      if (previous && sameBridge(previous, built.bridge)) {
        continue;
      }
      if (built.icon && !this.sentIcons.has(built.icon.key)) {
        this.sentIcons.add(built.icon.key);
        call.icons[built.icon.key] = built.icon.icon;
      }
      (previous ? call.update : call.add).push(built.bridge);
      this.sent.set(id, built.bridge);
    }
    for (const id of hide) {
      if (!this.hidden.has(id)) {
        call.hide.push(id);
      }
    }
    for (const id of this.hidden) {
      if (!hide.has(id) && wanted.has(id)) {
        call.show.push(id);
      }
    }
    this.hidden = hide;
    return call;
  }

  /** Whether `call` changes anything. */
  static isEmpty(call: BridgeMarkersCall): boolean {
    return (
      !call.add.length &&
      !call.update.length &&
      !call.remove.length &&
      !call.hide.length &&
      !call.show.length
    );
  }

  private markerOf(marker: Marker<T>): Built {
    const cached = this.built.get(marker);
    if (cached) {
      return cached;
    }
    const icon = marker.icon ? this.resolve(marker.icon) : undefined;
    const anchor = icon?.anchor ?? DEFAULT_ANCHOR;
    const built: Built = {
      icon,
      bridge: {
        id: marker.id,
        lat: marker.position.lat,
        lng: marker.position.lng,
        icon: icon?.key,
        anchorX: anchor.x,
        anchorY: anchor.y,
        offsetX: 0,
        offsetY: 0,
        title: marker.title,
        snippet: marker.snippet,
        zIndex: marker.zIndex ?? 0,
        opacity: clamp(marker.opacity ?? 1, 0, 1),
        rotation: marker.rotation ?? 0,
        flat: marker.flat ?? false,
        draggable: marker.draggable ?? false,
        visible: marker.visible ?? true,
      },
    };
    this.built.set(marker, built);
    return built;
  }

  private clusterMarker(
    id: string,
    cluster: MarkerCluster<T>,
    options: ResolvedClustering<T>,
  ): Built {
    let icon: MarkerIcon | undefined;
    if (options.icon) {
      try {
        icon = options.icon(cluster);
      } catch (error) {
        console.error(error);
      }
    }
    const resolved = this.resolve(
      icon ?? clusterIcon(cluster.count, options.color, options.textColor),
    );
    return {
      icon: resolved,
      bridge: {
        id,
        lat: cluster.position.lat,
        lng: cluster.position.lng,
        icon: resolved.key,
        anchorX: resolved.anchor.x,
        anchorY: resolved.anchor.y,
        offsetX: 0,
        offsetY: 0,
        zIndex: options.zIndex,
        opacity: 1,
        rotation: 0,
        flat: false,
        draggable: false,
        visible: true,
      },
    };
  }

  private resolve(icon: MarkerIcon): ResolvedIcon {
    let resolved = this.resolvedIcons.get(icon);
    if (!resolved) {
      resolved = resolveIcon(icon, this.base);
      this.resolvedIcons.set(icon, resolved);
    }
    return resolved;
  }
}

function sameBridge(a: BridgeMarker, b: BridgeMarker): boolean {
  return (
    a.lat === b.lat &&
    a.lng === b.lng &&
    a.icon === b.icon &&
    a.anchorX === b.anchorX &&
    a.anchorY === b.anchorY &&
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY &&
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

function positive(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function finite(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
