import { Direction, reverseDirection, type Rectangular } from "@kite9/model";
import { isDiagram } from "../../../../../common/elements/TypeGuards.js";
import type {
  ContainerOrientation,
  ContainerOrientationDirection,
  Group,
} from "./Group.js";

/** Undirected hub / bareleaf / `-und` attachment on a container. */
export function undirectedOrientation(container: Rectangular): ContainerOrientation {
  return { container, direction: null, order: null, total: 1, count: 1 };
}

/** Compact log fragment: `c: id side: d ord: n count/total` (no count for mixed). */
export function formatOrientation(
  o: ContainerOrientation,
  opts?: { skipDiagram?: boolean },
): string {
  if (opts?.skipDiagram && isDiagram(o.container)) return "";
  let s = `c: ${o.container.getID()}`;
  if (o.direction != null) s += ` side: ${o.direction}`;
  if (o.order != null) s += ` ord: ${o.order}`;
  // Mixed joins differing roles; count/total are not a meaningful bucket ratio.
  if (o.direction !== "mixed") s += ` ${o.count}/${o.total}`;
  return s;
}

/** One or more orientations as `[(…),(…)]` (empty string if none). */
export function formatOrientations(
  orientations: ReadonlyArray<ContainerOrientation>,
  opts?: { skipDiagram?: boolean },
): string {
  const parts = orientations
    .map((o) => formatOrientation(o, opts))
    .filter((s) => s.length > 0)
    .map((s) => `(${s})`);
  if (parts.length === 0) return "";
  return `[${parts.join(",")}]`;
}

function kindKey(d: ContainerOrientationDirection): string {
  if (d === "body") return "body";
  if (d === "mixed") return "mixed";
  if (d == null) return "null";
  return "side";
}

/** side ↔ body ↔ null (not same-kind, not mixed). */
export function canCrossKind(
  a: ContainerOrientationDirection,
  b: ContainerOrientationDirection,
): boolean {
  const ka = kindKey(a);
  const kb = kindKey(b);
  if (ka === kb || ka === "mixed" || kb === "mixed") return false;
  const set = new Set([ka, kb]);
  return (
    (set.has("side") && set.has("body")) ||
    (set.has("side") && set.has("null")) ||
    (set.has("body") && set.has("null"))
  );
}

/** LEFT↔RIGHT or UP↔DOWN. */
export function canOppositeSides(
  a: ContainerOrientationDirection,
  b: ContainerOrientationDirection,
): boolean {
  return isCompassDirection(a) && isCompassDirection(b) && reverseDirection(a) === b;
}

/**
 * Distinct non-opposite compass sides (L-shape: UP+RIGHT, etc.).
 * Opposite pairs are {@link canOppositeSides}; same side is ordered-neighbour.
 */
export function canAdjacentSides(
  a: ContainerOrientationDirection,
  b: ContainerOrientationDirection,
): boolean {
  return (
    isCompassDirection(a) &&
    isCompassDirection(b) &&
    a !== b &&
    reverseDirection(a) !== b
  );
}

/** Bucket-complete completion partners: cross-kind, opposite, or adjacent compass sides. */
export function canCompletePair(
  a: ContainerOrientationDirection,
  b: ContainerOrientationDirection,
): boolean {
  return canCrossKind(a, b) || canOppositeSides(a, b) || canAdjacentSides(a, b);
}

export function orientationFor(
  g: Group,
  container: Rectangular,
): ContainerOrientation | null {
  return g.containerOrientations.find((o) => o.container === container) ?? null;
}

export function containersOf(g: Group): Rectangular[] {
  return g.containerOrientations.map((o) => o.container);
}

export function isBucketComplete(o: ContainerOrientation): boolean {
  return o.total === o.count;
}

export function isCompassDirection(
  d: ContainerOrientationDirection,
): d is Direction {
  return d === Direction.UP || d === Direction.DOWN || d === Direction.LEFT || d === Direction.RIGHT;
}

export function directionsDiffer(
  a: ContainerOrientationDirection,
  b: ContainerOrientationDirection,
): boolean {
  return a !== b;
}

export function withOrientation(
  o: ContainerOrientation,
  patch: Partial<Omit<ContainerOrientation, "container">>,
): ContainerOrientation {
  return {
    container: o.container,
    direction: patch.direction !== undefined ? patch.direction : o.direction,
    order: patch.order !== undefined ? patch.order : o.order,
    total: patch.total !== undefined ? patch.total : o.total,
    count: patch.count !== undefined ? patch.count : o.count,
  };
}

/**
 * Union orientations from a and b for still-incomplete containers.
 * Same direction → merge count/order; differing kinds → mixed.
 */
export function mergeOrientations(
  a: Group,
  b: Group,
  incompleteContainers: ReadonlySet<Rectangular> | ((c: Rectangular) => boolean),
): ContainerOrientation[] {
  const keep =
    typeof incompleteContainers === "function"
      ? incompleteContainers
      : (c: Rectangular) => incompleteContainers.has(c);

  const byId = new Map<Rectangular, ContainerOrientation>();

  const consider = (o: ContainerOrientation): void => {
    if (!keep(o.container)) return;
    const existing = byId.get(o.container);
    if (existing == null) {
      byId.set(o.container, { ...o });
      return;
    }
    if (existing.direction === o.direction) {
      const orders =
        existing.order != null && o.order != null
          ? Math.min(existing.order, o.order)
          : existing.order ?? o.order;
      byId.set(o.container, {
        container: o.container,
        direction: existing.direction,
        order: orders,
        total: Math.max(existing.total, o.total),
        count: existing.count + o.count,
      });
    } else {
      byId.set(o.container, {
        container: o.container,
        direction: "mixed",
        order: null,
        total: Math.max(existing.total, o.total),
        count: existing.count + o.count,
      });
    }
  };

  for (const o of a.containerOrientations) consider(o);
  for (const o of b.containerOrientations) consider(o);
  return [...byId.values()];
}

/** Refresh `total` for live peers sharing the same container+direction bucket. */
export function refreshBucketTotals(
  liveGroups: Iterable<Group>,
  container: Rectangular,
  direction: ContainerOrientationDirection,
): void {
  const peers: Group[] = [];
  for (const g of liveGroups) {
    const o = orientationFor(g, container);
    if (o != null && o.direction === direction) peers.push(g);
  }
  const total = peers.length;
  const ordered = peers
    .map((g) => ({ g, o: orientationFor(g, container)! }))
    .filter((x) => x.o.order != null)
    .sort((x, y) => x.o.order! - y.o.order!);

  let nextOrder = 0;
  for (const { g, o } of ordered) {
    replaceOrientation(g, withOrientation(o, { total, order: nextOrder++ }));
  }
  for (const g of peers) {
    const o = orientationFor(g, container)!;
    if (o.order == null) {
      replaceOrientation(g, withOrientation(o, { total }));
    }
  }
}

export function replaceOrientation(g: Group, next: ContainerOrientation): void {
  const idx = g.containerOrientations.findIndex((o) => o.container === next.container);
  if (idx < 0) {
    g.containerOrientations = [...g.containerOrientations, next];
  } else {
    const copy = [...g.containerOrientations];
    copy[idx] = next;
    g.containerOrientations = copy;
  }
}

export function stripContainer(g: Group, container: Rectangular): void {
  g.containerOrientations = g.containerOrientations.filter((o) => o.container !== container);
}

export function sharedIncompleteContainer(
  a: Group,
  b: Group,
): ContainerOrientation | null {
  for (const oa of a.containerOrientations) {
    const ob = orientationFor(b, oa.container);
    if (ob != null) return oa;
  }
  return null;
}
