import { Direction } from "@kite9/model";
import { LogicException } from "../../../../../logging/LogicException.js";
import { AbstractBasicGroupingStrategy } from "../../basic/AbstractBasicGroupingStrategy.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../group/DirectedLinkManager.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import { AXIS_COMBINE } from "../merge/priorities.js";

/**
 * Given a group that may have been merged, return the currently active version.
 */
export function getWorkingGroup(groupIn: Group | null): Group | null {
  if (groupIn == null) return null;
  let group: Group = groupIn;
  let parent: Group | null = null;
  do {
    if (parent != null) {
      group = parent;
    }
    const axis = DirectedGroupAxis.getType(group);
    switch (axis.state) {
      case MergePlane.X_FIRST_MERGE:
        parent = axis.vertParentGroup;
        break;
      case MergePlane.Y_FIRST_MERGE:
        parent = axis.horizParentGroup;
        break;
      default:
        if (axis.horizParentGroup !== axis.vertParentGroup) {
          throw new LogicException("Not decided");
        }
        parent = axis.horizParentGroup;
    }
  } while (parent != null);
  return group;
}

function alreadyMerged(b: Group, plane: MergePlane): boolean {
  const axis = DirectedGroupAxis.getType(b);
  if (plane === MergePlane.X_FIRST_MERGE) {
    return axis.getParentGroup(false) != null;
  } else if (plane === MergePlane.Y_FIRST_MERGE) {
    return axis.getParentGroup(true) != null;
  } else {
    return false;
  }
}

/**
 * Live compound on `parent`'s own merge plane after later same-axis absorptions.
 * Kept leaves keep a pointer to the first opposite-axis parent; that parent may
 * already have been absorbed into a larger compound.
 */
function currentSameAxisParent(parent: Group): Group {
  let current = parent;
  for (;;) {
    const axis = DirectedGroupAxis.getType(current);
    const next =
      axis.state === MergePlane.X_FIRST_MERGE
        ? axis.horizParentGroup
        : axis.state === MergePlane.Y_FIRST_MERGE
          ? axis.vertParentGroup
          : null;
    if (next == null || next === current) return current;
    current = next;
  }
}

/**
 * True when `leaf`'s parent on the opposite axis of `plane` already links to
 * `other` — the partner should merge with that parent instead of the leaf.
 */
function axisParentAlreadyNeighbours(leaf: Group, other: Group, plane: MergePlane): boolean {
  const axis = DirectedGroupAxis.getType(leaf);
  const rawParent =
    plane === MergePlane.Y_FIRST_MERGE
      ? axis.vertParentGroup
      : plane === MergePlane.X_FIRST_MERGE
        ? axis.horizParentGroup
        : null;
  if (rawParent == null) return false;
  const parent = currentSameAxisParent(rawParent);
  return parent !== other && parent.getLink(other) != null;
}

function checkContradiction(a: Group, b: Group, axis: MergePlane): boolean {
  const directedEdgesOnly = DirectedLinkManager.createMask(
    axis,
    false,
    false,
    Direction.UP,
    Direction.DOWN,
    Direction.LEFT,
    Direction.RIGHT,
  );
  const blm = b.linkManager;
  const subset = a.linkManager.subset(directedEdgesOnly);
  for (const gald of subset) {
    const gbld = blm.get(gald.group!);
    if (gbld != null && gbld.direction != null && gbld.direction !== gald.direction) {
      return true;
    }
  }
  return false;
}

/**
 * Plane / contradiction gates before scorers run.
 * Returns an early priority (INVALID / ILLEGAL), or null to score.
 */
export function precheckDirectedMerge(
  a: Group,
  b: Group,
  basePriority: number,
): number | null {
  if (basePriority === AbstractBasicGroupingStrategy.INVALID_MERGE) {
    return basePriority;
  }
  const plane = DirectedGroupAxis.getMergePlane(a, b);
  if (plane == null || alreadyMerged(a, plane) || alreadyMerged(b, plane)) {
    return AbstractBasicGroupingStrategy.INVALID_MERGE;
  }
  if (
    axisParentAlreadyNeighbours(a, b, plane) ||
    axisParentAlreadyNeighbours(b, a, plane)
  ) {
    return AbstractBasicGroupingStrategy.INVALID_MERGE;
  }
  if (checkContradiction(a, b, plane)) {
    return AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY;
  }
  return null;
}

/**
 * Run filter-in scorers on a directed option; returns best (lowest) finite priority.
 */
export function scoreDirectedMergeOption(
  mo: DirectedMergeOption,
  ms: DirectedMergeState,
  scorers: readonly DirectedMergeScorer[],
): number {
  let best = AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY;
  for (const scorer of scorers) {
    if (scorer.minimumPossibleScore() >= best) break;
    const p = scorer.score(mo, ms);
    if (p != null && p < best) best = p;
  }
  return best;
}

/**
 * Full directed canGroupsMerge: precheck then score a transient option shell.
 * Prefer constructing a real {@link DirectedMergeOption} and calling
 * {@link precheckDirectedMerge} + {@link scoreDirectedMergeOption} at call sites.
 */
export function canGroupsMerge(
  mo: DirectedMergeOption,
  ms: DirectedMergeState,
  scorers: readonly DirectedMergeScorer[],
  basePriority: number,
): number {
  // Axis-combine options already validated by AxisCombineMergeGenerator;
  // getMergePlane is null for X↔Y so skip plane precheck.
  if (mo.overrideMergePlane === MergePlane.UNDIRECTED) {
    return AXIS_COMBINE;
  }
  const early = precheckDirectedMerge(mo.mk.a, mo.mk.b, basePriority);
  if (early != null) return early;
  return scoreDirectedMergeOption(mo, ms, scorers);
}
