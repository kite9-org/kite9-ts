/**
 * Same-container ordering: constrain each shared container by its own port
 * sides. A diagram-level compound can span several glyphs whose ports want
 * opposite polarities; one whole-group LEFT/RIGHT split cannot satisfy both.
 */

import { Direction, Layout, reverseDirection, type Rectangular } from "@kite9/model";
import {
  canAdjacentSides,
  canOppositeSides,
  compassRoles,
  hasRole,
  orientationFor,
  singleCompassRole,
} from "../../grouping/basic/group/container-orientation.js";
import type {
  ContainerOrientation,
  ContainerRole,
  Group,
} from "../../grouping/basic/group/Group.js";
import {
  leafContainer,
  type LeafGroup,
} from "../../grouping/basic/group/LeafGroup.js";
import {
  LayoutPurpose,
  type CompoundGroup,
} from "../../grouping/basic/group/CompoundGroup.js";
import { collectLeaves, isHorizontalLayout } from "../layer/layer-functions.js";

export type ContainerOrderingSlice = {
  container: Rectangular;
  leavesA: LeafGroup[];
  leavesB: LeafGroup[];
  layout: Layout;
};

function layoutForDirection(d: Direction): Layout {
  switch (d) {
    case Direction.LEFT:
      return Layout.LEFT;
    case Direction.RIGHT:
      return Layout.RIGHT;
    case Direction.UP:
      return Layout.UP;
    case Direction.DOWN:
      return Layout.DOWN;
  }
}

function sideTowardPort(port: Direction, portOnB: boolean): Layout {
  const dir = portOnB ? port : reverseDirection(port);
  return layoutForDirection(dir ?? port);
}

function leafOnContainer(leaf: LeafGroup, container: Rectangular): boolean {
  return leafContainer(leaf) === container || orientationFor(leaf, container) != null;
}

function rolesOnContainer(
  leaves: readonly LeafGroup[],
  container: Rectangular,
): ContainerOrientation {
  const roles: ContainerRole[] = [];
  for (const leaf of leaves) {
    const o = orientationFor(leaf, container);
    if (o == null) continue;
    roles.push(...o.roles);
  }
  return {
    container,
    roles: roles.length > 0 ? [...new Set(roles)] : ["body"],
    total: leaves.length,
    count: leaves.length,
    order: null,
  };
}

function uniqueLeafContainers(leaves: readonly LeafGroup[]): Rectangular[] {
  const out: Rectangular[] = [];
  const seen = new Set<Rectangular>();
  for (const leaf of leaves) {
    const c = leafContainer(leaf);
    if (seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out;
}

function sharedLeafContainers(a: Group, b: Group): Rectangular[] {
  const right = new Set(uniqueLeafContainers(collectLeaves(b)));
  return uniqueLeafContainers(collectLeaves(a)).filter((c) => right.has(c));
}

function portLayouts(
  oa: ContainerOrientation,
  ob: ContainerOrientation,
): Layout[] {
  const sa = singleCompassRole(oa);
  const sb = singleCompassRole(ob);
  if (canOppositeSides(sa, sb) && sb != null) {
    return [sideTowardPort(sb, true)];
  }
  if (canAdjacentSides(sa, sb) && sa != null && sb != null) {
    return [sideTowardPort(sa, false), sideTowardPort(sb, true)];
  }
  const layouts: Layout[] = [];
  for (const side of compassRoles(ob)) {
    if (hasRole(oa, side)) continue;
    layouts.push(sideTowardPort(side, true));
  }
  for (const side of compassRoles(oa)) {
    if (hasRole(ob, side)) continue;
    layouts.push(sideTowardPort(side, false));
  }
  return layouts;
}

function layoutFitsAxis(layout: Layout, axisLayout: Layout): boolean {
  return isHorizontalLayout(layout) === isHorizontalLayout(axisLayout);
}

function onAxisLayouts(layouts: Layout[], axisLayout: Layout): Layout[] {
  return layouts.filter((layout) => layoutFitsAxis(layout, axisLayout));
}

function agreedPortLayout(layouts: Layout[], axisLayout: Layout): Layout | null {
  const onAxis = onAxisLayouts(layouts, axisLayout);
  if (onAxis.length === 0) return null;
  const first = onAxis[0]!;
  return onAxis.every((layout) => layout === first) ? first : null;
}

function leavesWithRole(
  leaves: readonly LeafGroup[],
  container: Rectangular,
  role: Direction,
): LeafGroup[] {
  return leaves.filter((leaf) => {
    const o = orientationFor(leaf, container);
    return o != null && hasRole(o, role);
  });
}

/**
 * When one side occupies both ends of the axis, park the other side between
 * those ends: UP above a left/right port above DOWN, or LEFT before an
 * up/down port before RIGHT.
 */
function sandwichSlices(
  container: Rectangular,
  onA: LeafGroup[],
  onB: LeafGroup[],
  axisLayout: Layout,
): ContainerOrderingSlice[] {
  const horiz = isHorizontalLayout(axisLayout);
  const start = horiz ? Direction.LEFT : Direction.UP;
  const end = horiz ? Direction.RIGHT : Direction.DOWN;
  const startLayout = horiz ? Layout.RIGHT : Layout.DOWN;
  const aStart = leavesWithRole(onA, container, start);
  const aEnd = leavesWithRole(onA, container, end);
  const bStart = leavesWithRole(onB, container, start);
  const bEnd = leavesWithRole(onB, container, end);
  const slices: ContainerOrderingSlice[] = [];
  if (aStart.length > 0 && aEnd.length > 0 && (bStart.length === 0 || bEnd.length === 0)) {
    slices.push({
      container,
      leavesA: aStart,
      leavesB: onB,
      layout: startLayout,
    });
    slices.push({
      container,
      leavesA: onB,
      leavesB: aEnd,
      layout: startLayout,
    });
  } else if (bStart.length > 0 && bEnd.length > 0 && (aStart.length === 0 || aEnd.length === 0)) {
    slices.push({
      container,
      leavesA: bStart,
      leavesB: onA,
      layout: startLayout,
    });
    slices.push({
      container,
      leavesA: onA,
      leavesB: bEnd,
      layout: startLayout,
    });
  }
  return slices;
}

/**
 * Per shared container, keep only that container's leaves and the port
 * polarity that belongs on `axisLayout`. Falls back to `axisLayout` when the
 * container has no compass ports.
 */
export function containerOrderingSlices(
  gg: CompoundGroup,
  axisLayout: Layout,
): ContainerOrderingSlice[] | null {
  if (gg.effectivePurpose() !== LayoutPurpose.CONTAINER_ORDERING) return null;
  const shared = sharedLeafContainers(gg.a, gg.b);
  if (shared.length === 0) return null;

  const leavesA = collectLeaves(gg.a);
  const leavesB = collectLeaves(gg.b);
  const slices: ContainerOrderingSlice[] = [];
  for (const container of shared) {
    const onA = leavesA.filter((leaf) => leafOnContainer(leaf, container));
    const onB = leavesB.filter((leaf) => leafOnContainer(leaf, container));
    if (onA.length === 0 || onB.length === 0) continue;
    const ports = portLayouts(
      rolesOnContainer(onA, container),
      rolesOnContainer(onB, container),
    );
    const port = agreedPortLayout(ports, axisLayout);
    if (port != null) {
      slices.push({
        container,
        leavesA: onA,
        leavesB: onB,
        layout: port,
      });
      continue;
    }
    if (onAxisLayouts(ports, axisLayout).length > 0) {
      slices.push(...sandwichSlices(container, onA, onB, axisLayout));
      continue;
    }
    slices.push({
      container,
      leavesA: onA,
      leavesB: onB,
      layout: axisLayout,
    });
  }
  return slices.length > 0 ? slices : null;
}
