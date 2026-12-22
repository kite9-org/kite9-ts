import type { Direction } from "@kite9/model";
import type { LinkProcessor } from "../../../links/LinkManager.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import type { MergePlane } from "../../directed/merge/MergePlane.js";
import type { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import { AbstractAlignedMergeGenerator } from "./AbstractAlignedMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { UNDIRECTED_ALIGNED } from "../../directed/merge/priorities.js";

const NULL: ReadonlySet<Direction | null> = new Set([null]);

/**
 * Undirected in-container buddy merges: a pair of groups sharing a common neighbour
 * with no directed side (`alignedSide` is null). Live-container only (`liveOnly`).
 *
 * @author robmoffat
 */
export class ContainerUndirectedAlignedMergeGenerator extends AbstractAlignedMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper, true);
  }

  protected override getMyBestPriority(): number {
    return UNDIRECTED_ALIGNED;
  }

  override getCode(): string {
    return "ContainerUndirectedAligned";
  }

  protected override processPossibleAligningGroups(g: Group, _d: Direction, lp: LinkProcessor): void {
    g.processAllLeavingLinks(true, g.linkManager.allMask(), lp);
  }

  protected override getAlignmentDirections(_g1: Group): ReadonlySet<Direction | null> {
    return NULL;
  }

  protected override processAlignedGroupsInAxis(
    alignedGroup: Group,
    _ms: DirectedMergeState,
    _axis: DirectedGroupAxis,
    mp: MergePlane,
    d: Direction | null,
    lp: LinkProcessor,
  ): void {
    const mask = DirectedLinkManager.createMask(mp, false, false, d);
    alignedGroup.processAllLeavingLinks(true, mask, lp);
  }
}
