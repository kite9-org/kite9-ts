import { Direction, reverseDirection, type Rectangular } from "@kite9/model";
import { isDiagram } from "../../../../../common/elements/TypeGuards.js";
import type { ContainerOrientation, ContainerRole, Group } from "./Group.js";

const ROLE_ORDER: readonly ContainerRole[] = [
  Direction.LEFT,
  Direction.RIGHT,
  Direction.UP,
  Direction.DOWN,
  "body",
];

/** Stable unique role list. */
export function normalizeRoles(
  roles: Iterable<ContainerRole>,
): ContainerRole[] {
  const set = new Set(roles);
  return ROLE_ORDER.filter((role) => set.has(role));
}

export function rolesEqual(
  a: readonly ContainerRole[],
  b: readonly ContainerRole[],
): boolean {
  return a.length === b.length && a.every((role, i) => role === b[i]);
}

export function unionRoles(
  a: readonly ContainerRole[],
  b: readonly ContainerRole[],
): ContainerRole[] {
  return normalizeRoles([...a, ...b]);
}

export function hasRole(o: ContainerOrientation, role: ContainerRole): boolean {
  return o.roles.includes(role);
}

export function isBodyOnly(o: ContainerOrientation): boolean {
  return o.roles.length === 1 && o.roles[0] === "body";
}

/** The only compass role, when the group occupies exactly one side and no body. */
export function singleCompassRole(o: ContainerOrientation): Direction | null {
  if (o.roles.length !== 1) return null;
  const role = o.roles[0]!;
  return isCompassDirection(role) ? role : null;
}

export function compassRoles(o: ContainerOrientation): Direction[] {
  return o.roles.filter(isCompassDirection);
}

/** Build one container attachment. `role` may be a single role or a set. */
export function containerOrientation(
  container: Rectangular,
  role: ContainerRole | readonly ContainerRole[],
  opts?: { order?: number | null; total?: number; count?: number },
): ContainerOrientation {
  const roles = normalizeRoles(Array.isArray(role) ? role : [role]);
  return {
    container,
    roles,
    order: opts?.order ?? null,
    total: opts?.total ?? 1,
    count: opts?.count ?? 1,
  };
}

/** Undirected hub / bareleaf / `-und` attachment on a container. */
export function undirectedOrientation(container: Rectangular): ContainerOrientation {
  return containerOrientation(container, "body");
}

/** Compact log fragment: `c: id sides: left,body ord: n count/total`. */
export function formatOrientation(
  o: ContainerOrientation,
  opts?: { skipDiagram?: boolean },
): string {
  if (opts?.skipDiagram && isDiagram(o.container)) return "";
  let s = `c: ${o.container.getID()}`;
  if (o.roles.length > 0) s += ` sides: ${o.roles.join(",")}`;
  if (o.order != null) s += ` ord: ${o.order}`;
  if (o.roles.length === 1) s += ` ${o.count}/${o.total}`;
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

/** LEFT↔RIGHT or UP↔DOWN. */
export function canOppositeSides(
  a: Direction | null,
  b: Direction | null,
): boolean {
  return a != null && b != null && reverseDirection(a) === b;
}

/**
 * Distinct non-opposite compass sides (L-shape: UP+RIGHT, etc.).
 * Opposite pairs are {@link canOppositeSides}; same side is ordered-neighbour.
 */
export function canAdjacentSides(
  a: Direction | null,
  b: Direction | null,
): boolean {
  return a != null && b != null && a !== b && reverseDirection(a) !== b;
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

export function isCompassDirection(d: ContainerRole | null | undefined): d is Direction {
  return d === Direction.UP || d === Direction.DOWN || d === Direction.LEFT || d === Direction.RIGHT;
}

export function withOrientation(
  o: ContainerOrientation,
  patch: Partial<Omit<ContainerOrientation, "container">>,
): ContainerOrientation {
  return {
    container: o.container,
    roles: patch.roles !== undefined ? normalizeRoles(patch.roles) : o.roles,
    order: patch.order !== undefined ? patch.order : o.order,
    total: patch.total !== undefined ? patch.total : o.total,
    count: patch.count !== undefined ? patch.count : o.count,
  };
}

/**
 * Union orientations from a and b for still-incomplete containers.
 * Matching role sets merge count/order; differing sets keep the union.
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
      byId.set(o.container, { ...o, roles: normalizeRoles(o.roles) });
      return;
    }
    const same = rolesEqual(existing.roles, normalizeRoles(o.roles));
    const orders =
      same && existing.order != null && o.order != null
        ? Math.min(existing.order, o.order)
        : same
          ? (existing.order ?? o.order)
          : null;
    byId.set(o.container, {
      container: o.container,
      roles: unionRoles(existing.roles, o.roles),
      order: orders,
      total: Math.max(existing.total, o.total),
      count: existing.count + o.count,
    });
  };

  for (const o of a.containerOrientations) consider(o);
  for (const o of b.containerOrientations) consider(o);
  return [...byId.values()];
}

/** Refresh `total` for live peers sharing the same container role bucket. */
export function refreshBucketTotals(
  liveGroups: Iterable<Group>,
  container: Rectangular,
  role: ContainerRole,
): void {
  const peers: Group[] = [];
  for (const g of liveGroups) {
    const o = orientationFor(g, container);
    if (o != null && hasRole(o, role)) peers.push(g);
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
