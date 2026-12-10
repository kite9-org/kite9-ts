import { Direction } from "@kite9/model";
import type { LinkProcessor } from "../../../links/LinkManager.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import { AbstractAlignedMergeGenerator } from "./AbstractAlignedMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { PERP_ALIGNED } from "../../directed/merge/priorities.js";

const LEFT_RIGHT: ReadonlySet<Direction> = new Set([Direction.LEFT, Direction.RIGHT]);
const UP_DOWN: ReadonlySet<Direction> = new Set([Direction.UP, Direction.DOWN]);
const NONE: ReadonlySet<Direction> = new Set();

/**
 * Perpendicular buddy merges: pair of groups sharing a common neighbour on the side
 * perpendicular to the axis (U/D when {@link MergePlane.X_FIRST_MERGE}, L/R when
 * {@link MergePlane.Y_FIRST_MERGE}). Does not run for {@link MergePlane.UNDIRECTED}.
 * Can span containers. Compound layout is along the axis (X_FIRST → L/R, Y_FIRST → U/D).
 *
 * @author robmoffat
 */
export class PerpendicularAlignedMergeGenerator extends AbstractAlignedMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper, false);
  }

  protected override getMyBestPriority(): number {
    return PERP_ALIGNED;
  }

  override getCode(): string {
    return "ContainerPerpAligned";
  }

  protected override processPossibleAligningGroups(g: Group, _d: Direction, lp: LinkProcessor): void {
    g.processAllLeavingLinks(true, g.linkManager.allMask(), lp);
  }

  protected override getAlignmentDirections(g1: Group): ReadonlySet<Direction | null> {
    const state = DirectedGroupAxis.getState(g1);
    switch (state) {
      case MergePlane.UNDIRECTED:
        return NONE;
      case MergePlane.X_FIRST_MERGE:
        return UP_DOWN;
      case MergePlane.Y_FIRST_MERGE:
        return LEFT_RIGHT;
    }
  }

  protected override processAlignedGroupsInAxis(
    alignedGroup: Group,
    _ms: DirectedMergeState,
    _axis: DirectedGroupAxis,
    mp: MergePlane,
    d: Direction | null,
    lp: LinkProcessor,
  ): void {
    const mask = DirectedLinkManager.createMask(mp, true, false, d);
    alignedGroup.processAllLeavingLinks(true, mask, lp);
  }
}
