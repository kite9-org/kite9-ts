import { Direction, type DiagramElement } from "@kite9/model";
import type { DiagramElementFactory } from "../../../../common/elements/factory/DiagramElementFactory.js";
import { LogicException } from "../../../../logging/LogicException.js";
import type { ContradictionHandler } from "../../links/ContradictionHandler.js";
import { AbstractGroupingStrategy } from "../basic/AbstractGroupingStrategy.js";
import type { Group } from "../basic/group/Group.js";
import type { BasicMergeState } from "../basic/merge/BasicMergeState.js";
import { MergePlane } from "./MergePlane.js";
import type { MergeScorer } from "./MergeScorer.js";
import { DirectedGroupAxis } from "./group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "./group/DirectedLinkManager.js";
import type { DirectedMergeState } from "./merge/DirectedMergeState.js";

/**
 * This class encapsulates the rules about directional merging.
 *
 * When groups have directional edges, they will need to be merged in both axes.  The DirectedGroupTypeState
 * stores the state of this.
 *
 * If directional merging is going on (X_FIRST, Y_FIRST), groups need to exhaust the single directed merges in a given
 * direction first, before beginning the single directed merges in the other direction.
 *
 * If all single directed merges are exhausted, groups may buddy merge.  That is, where two groups
 * have a common neighbour in the same direction, they can merge together, which means that the common neighbour
 * now has a single group to merge with.
 *
 * Where groups don't have directed edges leaving them (UNDIRECTED), they can merge happily with any group not doing X_FIRST or Y_FIRST
 * merging.
 *
 * When all the directed edges are consumed and merged into single X_FIRST and Y_FIRST groups, those
 * are themselves merged together into a compound group (UNDIRECTED).
 *
 * About Axis / Perpendicular:
 *
 * Let's say we are doing Y-first merge.  The axis is vertical.  The axis part of the merge is about creating columns through the diagram
 * where things are aligned.   The perpendicular part is then about grouping those columns together.
 * The requirements are different in each case.  Axis merging is all about creating columns, so it's more interested in single directed merges.
 * However, perpendicular is all about keeping containers together, so priorities are based on whether you are completing a container or not.
 *
 * @author robmoffat
 */
export abstract class AbstractRuleBasedGroupingStrategy extends AbstractGroupingStrategy {
  // different types of merges get different priorities (decade ladder).
  static AXIS_SINGLE_NEIGHBOUR = 0;
  static AXIS_ALIGNED = 10;
  static AXIS_MULTI_NEIGHBOUR = 20;
  static PERP_SINGLE_NEIGHBOUR = 30;
  static PERP_ALIGNED = 40;
  static PERP_MULTI_NEIGHBOUR = 50;
  static AXIS_ALIGNED_UNSURE = 60;
  static PERP_ALIGNED_UNSURE = 70;
  static UNDIRECTED_SINGLE_NEIGHBOUR = 80;
  static UNDIRECTED_ALIGNED = 90;
  static UNDIRECTED_MULTI_NEIGHBOUR = 100;
  static CONTAINER_NEIGHBOUR = 110;

  constructor(
    top: DiagramElement,
    elements: number,
    ch: ContradictionHandler,
    ef: DiagramElementFactory<unknown>,
  ) {
    super(top, elements, ch, ef);
  }

  override canGroupsMerge(
    a: Group,
    b: Group,
    ms: BasicMergeState,
    alignedGroupIn: Group | null,
    alignedSide: Direction | null,
  ): number {
    const alignedGroup = alignedGroupIn != null ? this.getWorkingGroup(alignedGroupIn) : null;
    const out = super.canGroupsMerge(a, b, ms, alignedGroup, alignedSide);
    if (out === AbstractGroupingStrategy.INVALID_MERGE) {
      return out;
    }
    const plane = DirectedGroupAxis.getMergePlane(a, b);
    if (plane == null || this.alreadyMerged(a, plane) || this.alreadyMerged(b, plane)) {
      // means that the groups are now incompatible.
      return AbstractGroupingStrategy.INVALID_MERGE;
    }
    // After a leaf joins an X_FIRST (or Y_FIRST) parent, it stays live for the
    // other axis. Prefer merging with that parent when it already neighbours the
    // partner — otherwise leaf↔leaf (e.g. B–Y-right) races the parent merge
    // (B–midchain) at the same priority and splits the glyph.
    if (
      this.axisParentAlreadyNeighbours(a, b, plane) ||
      this.axisParentAlreadyNeighbours(b, a, plane)
    ) {
      return AbstractGroupingStrategy.INVALID_MERGE;
    }

    // if there is a contradiction, record it and quit
    const hasContradiction = this.checkContradiction(a, b, plane);
    if (hasContradiction) {
      return AbstractGroupingStrategy.ILLEGAL_PRIORITY;
    }

    // figure out if the axis is horizontal or vertical first.
    let horizontalMergesFirst = true;
    if (
      DirectedGroupAxis.getType(a).state === MergePlane.Y_FIRST_MERGE ||
      DirectedGroupAxis.getType(b).state === MergePlane.Y_FIRST_MERGE ||
      plane === MergePlane.Y_FIRST_MERGE
    ) {
      horizontalMergesFirst = false;
    }
    const dms = ms as DirectedMergeState;
    let best = AbstractGroupingStrategy.ILLEGAL_PRIORITY;
    for (const scorer of this.getScorers(dms)) {
      if (scorer.minimumPossibleScore() >= best) break;
      const p = scorer.score(a, b, dms, alignedGroup, alignedSide, plane, horizontalMergesFirst);
      if (p != null && p < best) best = p;
    }
    return best;
  }

  private alreadyMerged(b: Group, plane: MergePlane): boolean {
    if (plane === MergePlane.X_FIRST_MERGE) {
      return b.axis.getParentGroup(false) != null;
    } else if (plane === MergePlane.Y_FIRST_MERGE) {
      return b.axis.getParentGroup(true) != null;
    } else {
      return false;
    }
  }

  /**
   * True when `leaf`'s parent on the opposite axis of `plane` already links to
   * `other` — the partner should merge with that parent instead of the leaf.
   */
  private axisParentAlreadyNeighbours(leaf: Group, other: Group, plane: MergePlane): boolean {
    const axis = leaf.axis as DirectedGroupAxis;
    const parent =
      plane === MergePlane.Y_FIRST_MERGE
        ? axis.vertParentGroup
        : plane === MergePlane.X_FIRST_MERGE
          ? axis.horizParentGroup
          : null;
    return parent != null && parent !== other && parent.getLink(other) != null;
  }

  /** Scorers in ascending {@link MergeScorer.minimumPossibleScore} order. */
  protected abstract getScorers(ms: DirectedMergeState): MergeScorer[];

  getWorkingGroup(groupIn: Group | null): Group | null {
    if (groupIn == null) return null;
    let group: Group = groupIn;
    let parent: Group | null = null;
    do {
      if (parent != null) {
        group = parent;
      }
      const axis = group.axis as DirectedGroupAxis;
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

  private checkContradiction(a: Group, b: Group, axis: MergePlane): boolean {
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
}
