import type { BridgeLayout, BridgeRect } from './bridge';

/** Elements marked with this attribute always count as drawn over the map, even when a sample point misses them. */
export const OVERLAY_ATTRIBUTE = 'data-map-overlay';

const MIN_STEP = 16;
const MAX_SAMPLES = 500;
const POLL_INTERVAL = 500;

export interface ViewportRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function intersect(a: ViewportRect, b: ViewportRect): ViewportRect {
  return {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
}

export function isEmpty(rect: ViewportRect): boolean {
  return rect.right <= rect.left || rect.bottom <= rect.top;
}

/** A viewport rectangle in document coordinates, rounded to tenths of a CSS pixel. */
export function toDocument(
  rect: ViewportRect,
  scrollX: number,
  scrollY: number,
): BridgeRect {
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    x: r(rect.left + scrollX),
    y: r(rect.top + scrollY),
    width: r(Math.max(0, rect.right - rect.left)),
    height: r(Math.max(0, rect.bottom - rect.top)),
  };
}

/** Points to sample inside `rect`: a grid with at most `MAX_SAMPLES` points, at least `MIN_STEP` pixels apart. */
export function samplePoints(rect: ViewportRect): [number, number][] {
  const width = rect.right - rect.left;
  const height = rect.bottom - rect.top;
  if (width <= 0 || height <= 0) {
    return [];
  }
  const step = Math.max(MIN_STEP, Math.sqrt((width * height) / MAX_SAMPLES));
  const columns = Math.max(1, Math.ceil(width / step));
  const rows = Math.max(1, Math.ceil(height / step));
  const points: [number, number][] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      points.push([
        rect.left + ((column + 0.5) * width) / columns,
        rect.top + ((row + 0.5) * height) / rows,
      ]);
    }
  }
  return points;
}

/** Measures where the map element is, what clips it and what is drawn over it. */
export function measureLayout(element: HTMLElement): BridgeLayout {
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const box = element.getBoundingClientRect();
  const mapRect: ViewportRect = {
    left: box.left,
    top: box.top,
    right: box.right,
    bottom: box.bottom,
  };
  let clip = mapRect;
  for (
    let ancestor = element.parentElement;
    ancestor && ancestor !== document.documentElement;
    ancestor = ancestor.parentElement
  ) {
    const style = getComputedStyle(ancestor);
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const outer = ancestor.getBoundingClientRect();
      const left = outer.left + ancestor.clientLeft;
      const top = outer.top + ancestor.clientTop;
      clip = intersect(clip, {
        left,
        top,
        right: left + ancestor.clientWidth,
        bottom: top + ancestor.clientHeight,
      });
    }
    if (style.position === 'fixed') {
      break;
    }
  }
  clip = intersect(clip, {
    left: 0,
    top: 0,
    right: document.documentElement.clientWidth || window.innerWidth,
    bottom: window.innerHeight,
  });
  const style = getComputedStyle(element);
  const visible =
    element.isConnected &&
    style.visibility !== 'hidden' &&
    style.display !== 'none' &&
    !isEmpty(clip);
  return {
    visible,
    map: toDocument(mapRect, scrollX, scrollY),
    clip: toDocument(visible ? clip : mapRect, scrollX, scrollY),
    occluders: visible ? findOccluders(element, clip, scrollX, scrollY) : [],
  };
}

function findOccluders(
  element: HTMLElement,
  clip: ViewportRect,
  scrollX: number,
  scrollY: number,
): BridgeRect[] {
  const found = new Set<Element>();
  for (const [x, y] of samplePoints(clip)) {
    const top = document.elementFromPoint(x, y);
    if (top && top !== element) {
      found.add(top);
    }
  }
  document
    .querySelectorAll(`[${OVERLAY_ATTRIBUTE}]`)
    .forEach(marked => found.add(marked));
  const rects: BridgeRect[] = [];
  for (const occluder of found) {
    const box = occluder.getBoundingClientRect();
    const part = intersect(clip, {
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
    });
    if (!isEmpty(part)) {
      rects.push(toDocument(part, scrollX, scrollY));
    }
  }
  return rects;
}

/**
 * Follows the map element and reports its layout whenever it changes, at most once per frame: size changes
 * (ResizeObserver), DOM and style changes (MutationObserver), scrolling of inner elements, transitions, and a slow
 * poll for what none of those see.
 */
export class LayoutTracker {
  private frame = 0;
  private last = '';
  private readonly resizeObserver: ResizeObserver;
  private readonly mutationObserver: MutationObserver;
  private readonly poll: ReturnType<typeof setInterval>;
  private readonly schedule = () => {
    if (!this.frame) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.measure(false);
      });
    }
  };

  constructor(
    private readonly element: HTMLElement,
    private readonly report: (layout: BridgeLayout) => void,
  ) {
    this.resizeObserver = new ResizeObserver(this.schedule);
    this.resizeObserver.observe(element);
    this.mutationObserver = new MutationObserver(this.schedule);
    this.mutationObserver.observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
    for (const type of TRACKED_EVENTS) {
      window.addEventListener(type, this.schedule, {
        capture: true,
        passive: true,
      });
    }
    this.poll = setInterval(this.schedule, POLL_INTERVAL);
  }

  /** The layout now, without reporting it. */
  current(): BridgeLayout {
    const layout = measureLayout(this.element);
    this.last = JSON.stringify(layout);
    return layout;
  }

  /** Measures now and reports the layout if it changed, or always with `force`. */
  measure(force: boolean): void {
    const layout = measureLayout(this.element);
    const text = JSON.stringify(layout);
    if (force || text !== this.last) {
      this.last = text;
      this.report(layout);
    }
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    clearInterval(this.poll);
    this.resizeObserver.disconnect();
    this.mutationObserver.disconnect();
    for (const type of TRACKED_EVENTS) {
      window.removeEventListener(type, this.schedule, { capture: true });
    }
  }
}

const TRACKED_EVENTS = [
  'scroll',
  'resize',
  'orientationchange',
  'transitionend',
  'transitionrun',
  'animationend',
] as const;

interface SavedBackground {
  count: number;
  value: string;
  priority: string;
}

const savedBackgrounds = new Map<HTMLElement, SavedBackground>();

/**
 * Makes `element` and its ancestors transparent; the returned function restores their inline backgrounds once no
 * other map needs them transparent.
 */
export function makeAncestorsTransparent(element: HTMLElement): () => void {
  const nodes: HTMLElement[] = [];
  for (
    let node: HTMLElement | null = element;
    node;
    node = node.parentElement
  ) {
    nodes.push(node);
    const saved = savedBackgrounds.get(node);
    if (saved) {
      saved.count++;
    } else {
      savedBackgrounds.set(node, {
        count: 1,
        value: node.style.getPropertyValue('background'),
        priority: node.style.getPropertyPriority('background'),
      });
    }
    node.style.setProperty('background', 'transparent', 'important');
  }
  let restored = false;
  return () => {
    if (restored) {
      return;
    }
    restored = true;
    for (const node of nodes) {
      const saved = savedBackgrounds.get(node);
      if (!saved || --saved.count > 0) {
        continue;
      }
      savedBackgrounds.delete(node);
      if (saved.value) {
        node.style.setProperty('background', saved.value, saved.priority);
      } else {
        node.style.removeProperty('background');
      }
    }
  };
}
