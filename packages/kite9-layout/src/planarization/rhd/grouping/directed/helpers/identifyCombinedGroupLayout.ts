import {
  Direction,
  Layout,
  reverseDirection,
  type BiDirectional,
  type Connected,
  type Rectangular,
} from "@kite9/model";
import { LogicException } from "../../../../../logging/LogicException.js";
import { GroupPhase } from "../../../GroupPhase.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../../basic/group/CompoundGroup.js";
import {
  canAdjacentSides,
  isCompassDirection,
  mergeOrientations,
  orientationFor,
  withOrientation,
} from "../../basic/group/container-orientation.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type ContainerOrientation,
  type Group,
} from "../../basic/group/Group.js";
import { leafContainer, type LeafGroup } from "../../basic/group/LeafGroup.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import { DIRECTED_LEAVERS_MASK } from "./axisCombineReady.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";

/** Leaf, or compound already marked aligned — can participate in a single layer. */
function isLayerCapable(g: Group): boolean {
  return !isCompoundGroup(g) || g.aligned;
}

/**
 * `aligned=true` only when both children are layer-capable, and any provided
 * orientations are single-leaf buckets (1/1, not mixed/body).
 */
export function canSetAligned(
  a: Group,
  b: Group,
  oa?: ContainerOrientation,
  ob?: ContainerOrientation,
): boolean {
  if (!isLayerCapable(a) || !isLayerCapable(b)) return false;
  if (
    oa != null &&
    (oa.direction === "mixed" || oa.direction === "body" || oa.count !== 1 || oa.total !== 1)
  ) {
    return false;
  }
  if (
    ob != null &&
    (ob.direction === "mixed" || ob.direction === "body" || ob.count !== 1 || ob.total !== 1)
  ) {
    return false;
  }
  return true;
}

/** Reduce directed polarity to an axis so placement can choose L/R or U/D. */
export function toAxisLayout(layout: Layout): Layout {
  switch (layout) {
    case Layout.LEFT:
    case Layout.RIGHT:
    case Layout.HORIZONTAL:
      return Layout.HORIZONTAL;
    case Layout.UP:
    case Layout.DOWN:
    case Layout.VERTICAL:
      return Layout.VERTICAL;
    default:
      return layout;
  }
}

/**
 * Buddy hub side is perpendicular to A↔B layout:
 * L/R alignedSide → vertical buddy; U/D → horizontal buddy.
 */
export function axisLayoutFromAlignedSide(side: Direction): Layout | null {
  switch (side) {
    case Direction.LEFT:
    case Direction.RIGHT:
      return Layout.VERTICAL;
    case Direction.UP:
    case Direction.DOWN:
      return Layout.HORIZONTAL;
    default:
      return null;
  }
}

type CandidateLayout = {
  dueToA: LeafGroup;
  dueToB: LeafGroup;
  type: "link" | "container";
  aligned: boolean;
  layout: Layout;
  setPoint: LayoutSetPoint;
  connections?: Iterable<BiDirectional<Connected>>;
  container?: Rectangular;
  /** Clear side facing on `container` when this candidate wins. */
  clearFacingOnWin?: boolean;
};

function collectLeaves(g: Group, out: LeafGroup[] = []): LeafGroup[] {
  if (isLeafGroup(g)) {
    out.push(g);
    return out;
  }
  if (isCompoundGroup(g)) {
    collectLeaves(g.a, out);
    collectLeaves(g.b, out);
  }
  return out;
}

function isCompassLayout(l: Layout): boolean {
  return (
    l === Layout.LEFT ||
    l === Layout.RIGHT ||
    l === Layout.UP ||
    l === Layout.DOWN
  );
}

function isVerticalLayout(l: Layout): boolean {
  return l === Layout.UP || l === Layout.DOWN || l === Layout.VERTICAL;
}

function isHorizontalLayout(l: Layout): boolean {
  return l === Layout.LEFT || l === Layout.RIGHT || l === Layout.HORIZONTAL;
}

function clearFacing(out: CompoundGroup, container: Rectangular): void {
  out.containerOrientations = out.containerOrientations.map((o) =>
    o.container === container ? withOrientation(o, { direction: null, order: null }) : o,
  );
}

function firstLeafInContainer(
  leaves: readonly LeafGroup[],
  c: Rectangular,
): LeafGroup | null {
  for (const leaf of leaves) {
    if (leafContainer(leaf) === c) return leaf;
  }
  return null;
}

function sharedLeafContainers(
  aLeaves: readonly LeafGroup[],
  bLeaves: readonly LeafGroup[],
): Set<Rectangular> {
  const aContainers = new Set<Rectangular>();
  for (const leaf of aLeaves) {
    const c = leafContainer(leaf);
    if (c != null) aContainers.add(c);
  }
  const shared = new Set<Rectangular>();
  for (const leaf of bLeaves) {
    const c = leafContainer(leaf);
    if (c != null && aContainers.has(c)) shared.add(c);
  }
  return shared;
}

/** Opposite compass on the same axis, or compass incompatible with H/V. */
function layoutsDisagree(a: Layout, b: Layout): boolean {
  if (a === b) return false;
  if (isCompassLayout(a) && isCompassLayout(b)) {
    const da = GroupPhase.getDirectionForLayout(a);
    const db = GroupPhase.getDirectionForLayout(b);
    return reverseDirection(da) === db;
  }
  if (isCompassLayout(a) && (b === Layout.HORIZONTAL || b === Layout.VERTICAL)) {
    return toAxisLayout(a) !== b;
  }
  if (isCompassLayout(b) && (a === Layout.HORIZONTAL || a === Layout.VERTICAL)) {
    return toAxisLayout(b) !== a;
  }
  if (
    (a === Layout.HORIZONTAL && b === Layout.VERTICAL) ||
    (a === Layout.VERTICAL && b === Layout.HORIZONTAL)
  ) {
    return true;
  }
  return false;
}

function collectLinkCandidates(
  out: CompoundGroup,
  aLeafSet: ReadonlySet<LeafGroup>,
  bLeafSet: ReadonlySet<LeafGroup>,
): CandidateLayout[] {
  const candidates: CandidateLayout[] = [];
  const seen = new Set<string>();

  const consider = (ld: LinkDetail | null): void => {
    if (ld == null || ld.direction == null) return;
    ld.processLowestLevel({
      process: (origin, dest, ld3) => {
        if (!isLeafGroup(origin) || !isLeafGroup(dest)) return;
        if (ld3.direction == null) return;

        let dueToA = origin;
        let dueToB = dest;
        let dir = ld3.direction;
        if (bLeafSet.has(origin) && aLeafSet.has(dest)) {
          dueToA = dest;
          dueToB = origin;
          const rev = reverseDirection(dir);
          if (rev == null) return;
          dir = rev;
        } else if (!(aLeafSet.has(origin) && bLeafSet.has(dest))) {
          return;
        }

        const layout = GroupPhase.getLayoutForDirection(dir);
        if (layout == null) return;

        const key = `${dueToA.groupNumber}|${dueToB.groupNumber}|${layout}`;
        if (seen.has(key)) return;
        seen.add(key);

        candidates.push({
          dueToA,
          dueToB,
          type: "link",
          aligned: canSetAligned(out.a, out.b),
          layout,
          setPoint: LayoutSetPoint.FIXED_ON_CREATION,
          connections: ld3.connections,
        });
      },
    });
  };

  consider(out.internalLinkA);
  consider(out.internalLinkB);

  // Leaf managers may still hold directed cut edges before full roll-up.
  for (const leaf of aLeafSet) {
    for (const ld of leaf.linkManager.subset(DIRECTED_LEAVERS_MASK)) {
      consider(ld);
    }
  }

  return candidates;
}

function containerCandidateFromOrientations(
  out: CompoundGroup,
  plane: MergePlane,
  container: Rectangular,
  oa: ContainerOrientation,
  ob: ContainerOrientation,
  dueToA: LeafGroup,
  dueToB: LeafGroup,
): CandidateLayout | null {
  const sa = oa.direction;
  const sb = ob.direction;
  const aligned = canSetAligned(out.a, out.b, oa, ob);

  if (sa === "body" && sb === "body") {
    const layout = container.getLayout();
    if (layout === Layout.HORIZONTAL || layout === Layout.VERTICAL) {
      return {
        dueToA,
        dueToB,
        type: "container",
        aligned,
        layout,
        setPoint: LayoutSetPoint.AXIS_FORCED,
        container,
      };
    }
    if (
      layout === Layout.LEFT ||
      layout === Layout.RIGHT ||
      layout === Layout.UP ||
      layout === Layout.DOWN
    ) {
      return {
        dueToA,
        dueToB,
        type: "container",
        aligned,
        layout,
        setPoint: LayoutSetPoint.FIXED_ON_CREATION,
        container,
        clearFacingOnWin: true,
      };
    }
    return null;
  }

  if (isCompassDirection(sa) && isCompassDirection(sb)) {
    if (sa === sb) {
      const axis = axisLayoutFromAlignedSide(sa);
      if (axis == null) return null;
      return {
        dueToA,
        dueToB,
        type: "container",
        aligned,
        layout: axis,
        setPoint: LayoutSetPoint.AXIS_FORCED,
        container,
      };
    }
    if (reverseDirection(sa) === sb) {
      const polarity = GroupPhase.getLayoutForDirection(sb);
      if (polarity == null) return null;
      return {
        dueToA,
        dueToB,
        type: "container",
        aligned,
        layout: polarity,
        setPoint: LayoutSetPoint.FIXED_ON_CREATION,
        container,
        clearFacingOnWin: true,
      };
    }
    if (canAdjacentSides(sa, sb)) {
      // L-shape: plane-relevant side; reverse if that side is on a.
      let relevant: Direction | null = null;
      let onB = false;
      if (plane === MergePlane.Y_FIRST_MERGE) {
        if (sa === Direction.UP || sa === Direction.DOWN) relevant = sa;
        else if (sb === Direction.UP || sb === Direction.DOWN) {
          relevant = sb;
          onB = true;
        }
      } else if (plane === MergePlane.X_FIRST_MERGE) {
        if (sa === Direction.LEFT || sa === Direction.RIGHT) relevant = sa;
        else if (sb === Direction.LEFT || sb === Direction.RIGHT) {
          relevant = sb;
          onB = true;
        }
      }
      if (relevant == null) return null;
      const polarityDir = onB ? relevant : reverseDirection(relevant);
      const polarity = GroupPhase.getLayoutForDirection(polarityDir);
      if (polarity == null) return null;
      return {
        dueToA,
        dueToB,
        type: "container",
        aligned: false,
        layout: polarity,
        setPoint: LayoutSetPoint.FIXED_ON_CREATION,
        container,
        clearFacingOnWin: true,
      };
    }
    return null;
  }

  if (isCompassDirection(sb) && sa == null) {
    const polarity = GroupPhase.getLayoutForDirection(sb);
    if (polarity == null) return null;
    return {
      dueToA,
      dueToB,
      type: "container",
      aligned: canSetAligned(out.a, out.b, undefined, ob),
      layout: polarity,
      setPoint: LayoutSetPoint.FIXED_ON_CREATION,
      container,
      clearFacingOnWin: true,
    };
  }
  if (isCompassDirection(sa) && sb == null) {
    const polarity = GroupPhase.getLayoutForDirection(reverseDirection(sa));
    if (polarity == null) return null;
    return {
      dueToA,
      dueToB,
      type: "container",
      aligned: canSetAligned(out.a, out.b, oa, undefined),
      layout: polarity,
      setPoint: LayoutSetPoint.FIXED_ON_CREATION,
      container,
      clearFacingOnWin: true,
    };
  }

  // Remaining port versus a mixed/body remainder: polarity follows the port.
  if (isCompassDirection(sb) && isRemainderDirection(sa)) {
    const polarity = GroupPhase.getLayoutForDirection(sb);
    if (polarity == null) return null;
    return {
      dueToA,
      dueToB,
      type: "container",
      aligned: false,
      layout: polarity,
      setPoint: LayoutSetPoint.FIXED_ON_CREATION,
      container,
      clearFacingOnWin: true,
    };
  }
  if (isCompassDirection(sa) && isRemainderDirection(sb)) {
    const polarity = GroupPhase.getLayoutForDirection(reverseDirection(sa));
    if (polarity == null) return null;
    return {
      dueToA,
      dueToB,
      type: "container",
      aligned: false,
      layout: polarity,
      setPoint: LayoutSetPoint.FIXED_ON_CREATION,
      container,
      clearFacingOnWin: true,
    };
  }

  return null;
}

function isRemainderDirection(
  d: ContainerOrientation["direction"],
): d is "body" | "mixed" {
  return d === "body" || d === "mixed";
}

function collectContainerCandidates(
  out: CompoundGroup,
  plane: MergePlane,
  aLeaves: readonly LeafGroup[],
  bLeaves: readonly LeafGroup[],
): CandidateLayout[] {
  const candidates: CandidateLayout[] = [];
  for (const c of sharedLeafContainers(aLeaves, bLeaves)) {
    const oa = orientationFor(out.a, c);
    const ob = orientationFor(out.b, c);
    if (oa == null || ob == null) continue;
    const dueToA = firstLeafInContainer(aLeaves, c);
    const dueToB = firstLeafInContainer(bLeaves, c);
    if (dueToA == null || dueToB == null) continue;
    const cand = containerCandidateFromOrientations(
      out,
      plane,
      c,
      oa,
      ob,
      dueToA,
      dueToB,
    );
    if (cand != null) candidates.push(cand);
  }
  return candidates;
}

/**
 * CL trumps DL → axis preference → CL clash check.
 * Returns survivors to apply (may be empty).
 */
function resolveCandidates(
  candidates: CandidateLayout[],
  plane: MergePlane,
  ms: DirectedMergeState,
): CandidateLayout[] {
  const containerCands = candidates.filter((c) => c.type === "container");
  const linkCands = candidates.filter((c) => c.type === "link");

  const survivingLinks: CandidateLayout[] = [];
  for (const link of linkCands) {
    const contradicted = containerCands.some((cl) =>
      layoutsDisagree(link.layout, cl.layout),
    );
    if (contradicted) {
      if (link.connections != null) {
        ms.contradictionHandler.setContradicting(link.connections, false);
      }
      continue;
    }
    survivingLinks.push(link);
  }

  let survivors = [...containerCands, ...survivingLinks];

  // Axis preference: drop cross-axis compass/H-V when plane is committed.
  if (plane === MergePlane.Y_FIRST_MERGE) {
    const vertical = survivors.filter((c) => isVerticalLayout(c.layout));
    if (vertical.length > 0) survivors = vertical;
  } else if (plane === MergePlane.X_FIRST_MERGE) {
    const horizontal = survivors.filter((c) => isHorizontalLayout(c.layout));
    if (horizontal.length > 0) survivors = horizontal;
  }

  // Hard CL clash: opposite container polarities on the same axis.
  const clSurvivors = survivors.filter((c) => c.type === "container");
  for (let i = 0; i < clSurvivors.length; i++) {
    for (let j = i + 1; j < clSurvivors.length; j++) {
      if (layoutsDisagree(clSurvivors[i]!.layout, clSurvivors[j]!.layout)) {
        throw new LogicException(
          `Container layout contradiction: ${clSurvivors[i]!.layout} vs ${clSurvivors[j]!.layout}`,
        );
      }
    }
  }

  return survivors;
}

function applySurvivors(out: CompoundGroup, survivors: CandidateLayout[]): boolean {
  if (survivors.length === 0) return false;

  // Prefer FIXED compass polarity over AXIS_FORCED when both remain.
  const fixed = survivors.filter(
    (c) => c.setPoint === LayoutSetPoint.FIXED_ON_CREATION && isCompassLayout(c.layout),
  );
  const pool = fixed.length > 0 ? fixed : survivors;

  const layout = pool[0]!.layout;
  for (const c of pool) {
    if (c.layout !== layout && layoutsDisagree(c.layout, layout)) {
      throw new LogicException(
        `Unresolved layout candidates: ${c.layout} vs ${layout}`,
      );
    }
  }
  // Compatible H/V + compass: prefer compass.
  const compassInPool = pool.find((c) => isCompassLayout(c.layout));
  const chosenLayout = compassInPool?.layout ?? layout;
  const chosenSetPoint =
    pool.find((c) => c.layout === chosenLayout)?.setPoint ??
    LayoutSetPoint.FIXED_ON_CREATION;
  const aligned = pool.every((c) => c.aligned);

  out.setLayout(chosenLayout, chosenSetPoint, aligned);

  for (const c of pool) {
    if (c.clearFacingOnWin && c.container != null) {
      clearFacing(out, c.container);
    }
  }
  return true;
}

function getAxisLayoutForContainer(c: Rectangular | null): Layout | null {
  if (c == null) return null;
  let layoutDirection = c.getLayout();
  if (layoutDirection != null) {
    layoutDirection = toAxisLayout(layoutDirection);
  }
  return layoutDirection;
}

function getCommonContainer(out: CompoundGroup, ms: DirectedMergeState): Rectangular | null {
  const mp = DirectedGroupAxis.getState(out);
  const bSet = new Set(ms.containersFor(out.b));
  let common: Rectangular | null = null;
  for (const container of ms.containersFor(out.a)) {
    if (bSet.has(container) && ms.isContainerLive(container, mp)) {
      if (common?.getLayout() == null) {
        common = container;
      }
    }
  }
  return common;
}

/**
 * Decides layout via CandidateLayout pipeline:
 * leaf-cut directed links (DL) + shared-container orientations (CL),
 * CL trumps DL, merge-plane axis preference, then apply.
 */
export function identifyCombinedGroupLayout(
  out: CompoundGroup,
  ms: DirectedMergeState,
  mo?: DirectedMergeOption,
): void {
  if (mo != null && mo.overrideMergePlane === MergePlane.UNDIRECTED) {
    const outPlane = DirectedGroupAxis.getState(out);
    out.containerOrientations = mergeOrientations(out.a, out.b, (cont) =>
      ms.isContainerIncomplete(cont, outPlane),
    );
    out.setLayout(null, LayoutSetPoint.FIXED_ON_CREATION, false);
    return;
  }

  const outPlane = DirectedGroupAxis.getState(out);
  out.containerOrientations = mergeOrientations(out.a, out.b, (cont) =>
    ms.isContainerIncomplete(cont, outPlane),
  );

  const aLeaves = collectLeaves(out.a);
  const bLeaves = collectLeaves(out.b);
  const aLeafSet = new Set(aLeaves);
  const bLeafSet = new Set(bLeaves);

  const candidates: CandidateLayout[] = [
    ...collectLinkCandidates(out, aLeafSet, bLeafSet),
    ...collectContainerCandidates(out, outPlane, aLeaves, bLeaves),
  ];

  const survivors = resolveCandidates(candidates, outPlane, ms);
  if (applySurvivors(out, survivors)) {
    return;
  }

  if (out.layout == null && mo?.alignedDirection != null) {
    const buddyAxis = axisLayoutFromAlignedSide(mo.alignedDirection);
    if (buddyAxis != null) {
      out.setLayout(buddyAxis, LayoutSetPoint.AXIS_FORCED, false);
    }
  }

  if (out.layout == null) {
    const c = getCommonContainer(out, ms);
    const containerAxis = getAxisLayoutForContainer(c);
    if (c != null && containerAxis != null) {
      out.setLayout(
        containerAxis,
        LayoutSetPoint.AXIS_FORCED,
        canSetAligned(out.a, out.b),
      );
    }
  }
}
