import type { Group } from "../../basic/group/Group.js";
import { AbstractBasicGroupingStrategy } from "../../basic/AbstractBasicGroupingStrategy.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { isAxisCombineReady } from "../../directed/helpers/axisCombineReady.js";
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

function axisCombineReady(ms: DirectedMergeState, g: Group): boolean {
  return isAxisCombineReady(
    g,
    ms.sideContainersByOrdinal,
    ms.sideLeafOrdinalsByContainer,
  );
}

/**
 * Other-plane live compound with the same leaves, when both sides are
 * {@link isAxisCombineReady} (for X∪Y combine).
 */
export function findAxisCombinePartner(
  ms: DirectedMergeState,
  a: Group,
): Group | null {
  if (!axisCombineReady(ms, a)) return null;
  const key = shapeIndex(a);
  const aPlane = DirectedGroupAxis.getState(a);
  for (const g of ms.groups()) {
    if (g === a) continue;
    if (shapeIndex(g) !== key) continue;
    if (DirectedGroupAxis.getState(g) === aPlane) continue;
    if (!axisCombineReady(ms, g)) continue;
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
