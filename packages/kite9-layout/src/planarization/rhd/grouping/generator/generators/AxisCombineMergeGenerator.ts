import { LayoutSetPoint, type CompoundGroup } from "../../basic/group/CompoundGroup.js";
import type { Group } from "../../basic/group/Group.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { AXIS_COMBINE } from "../../directed/merge/priorities.js";
import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";

/**
 * Propose X∪Y NON-LAYOUT combine when both same-leaf twins have finished directed work.
 * Priority {@link AXIS_COMBINE} (after perp unsure).
 */
export class AxisCombineMergeGenerator extends AbstractMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  generate(poll: Group): void {
    if (!poll.live) return;
    const partner = this.ms.findAxisCombinePartner(poll);
    if (partner == null || partner === poll || !partner.live) return;
    this.log.send(
      this.log.go() ? null : "Generating " + this.getCode() + " options for " + poll,
    );
    this.addMergeOption(poll, partner, null, null);
  }

  protected override getMyBestPriority(): number {
    return AXIS_COMBINE;
  }

  override getCode(): string {
    return "AxisCombine";
  }
}

/**
 * Configure an already-created compound as X∪Y NON-LAYOUT: same leaves on both planes,
 * no polarity / layout required. Child deactivation / parents: removeOldGroups undirected
 * branch → setBothParents.
 */
export function configureAxisCombineGroup(out: CompoundGroup, log: Kite9Log): void {
  const axis = out.axis as DirectedGroupAxis;
  const lm = out.linkManager as DirectedLinkManager;
  axis.isHorizontal = false;
  axis.isVertical = false;
  axis.state = MergePlane.UNDIRECTED;
  axis.isLayoutRequired = false;
  // H+V axis combine: no polarity — leave layout null at FIXED_ON_CREATION.
  out.setLayout(null, LayoutSetPoint.FIXED_ON_CREATION, false);

  log.send(
    log.go()
      ? null
      : `Compound Group ${out.groupNumber} created: \n\t${out.a}\n\t${out.b}\n\t NON-LAYOUT aligned=${out.aligned}\n\taxis:${out.axis}\n\tlinks:`,
    lm.links,
  );
}
