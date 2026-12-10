import type { Group } from "../../basic/group/Group.js";
import { AbstractBasicGroupingStrategy } from "../../basic/AbstractBasicGroupingStrategy.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import {
  directedLeavesCoveredByCompound,
  directedLeaversMask,
} from "../../directed/helpers/directedLeafCoverage.js";
import { DirectedMergeOption } from "../../directed/merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { AXIS_COMBINE } from "../../directed/merge/priorities.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";

/** Same leaves → same shape key (hash + leafList). */
function shapeIndex(g: Group): string {
  return `${g.hashCode()}|${g.leafList}`;
}

function hasUnincludedDirectedLinks(g: Group): boolean {
  return g.linkManager.subset(directedLeaversMask()).length > 0;
}

/**
 * True when directed work for this group is exhausted enough for X∪Y NON-LAYOUT combine:
 * - the group itself has no unincluded directed leavers, and
 * - every directed leaf in the immediate containers of this group's leaves
 *   (plus nested containers under those) is already in this group's leaf set.
 */
export function completedDirectionalMerge(
  ms: DirectedMergeState,
  combined: Group,
): boolean {
  if (hasUnincludedDirectedLinks(combined)) return false;
  return directedLeavesCoveredByCompound(
    combined,
    ms.leafContainerByOrdinal,
    ms.directedLeafOrdinalsByContainer,
    ms.leafByOrdinal,
  );
}

/**
 * Other-plane live compound with the same leaves, when both sides have finished
 * directed work (for X∪Y combine).
 */
export function findAxisCombinePartner(
  ms: DirectedMergeState,
  a: Group,
): Group | null {
  if (!completedDirectionalMerge(ms, a)) return null;
  const key = shapeIndex(a);
  const aPlane = DirectedGroupAxis.getState(a);
  for (const g of ms.groups()) {
    if (g === a) continue;
    if (shapeIndex(g) !== key) continue;
    if (DirectedGroupAxis.getState(g) === aPlane) continue;
    if (!completedDirectionalMerge(ms, g)) continue;
    return g;
  }
  return null;
}

/**
 * Propose X∪Y NON-LAYOUT combine when both same-leaf twins have finished directed work.
 * Priority {@link AXIS_COMBINE} (after perp unsure). Sets
 * {@link DirectedMergeOption.overrideMergePlane} to UNDIRECTED explicitly.
 */
export class AxisCombineMergeGenerator extends AbstractMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  generate(poll: Group): void {
    if (!poll.live) return;
    const partner = findAxisCombinePartner(this.ms, poll);
    if (partner == null || partner === poll || !partner.live) return;
    this.log.send(
      this.log.go() ? null : "Generating " + this.getCode() + " options for " + poll,
    );
    const mo = new DirectedMergeOption(
      poll,
      partner,
      this.ms.nextMergeOptionNumber(),
      AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY,
      null,
      null,
      MergePlane.UNDIRECTED,
    );
    this.grouper.addMergeOption(mo, this.getMyBestPriority(), this.ms);
  }

  protected override getMyBestPriority(): number {
    return AXIS_COMBINE;
  }

  override getCode(): string {
    return "AxisCombine";
  }
}
