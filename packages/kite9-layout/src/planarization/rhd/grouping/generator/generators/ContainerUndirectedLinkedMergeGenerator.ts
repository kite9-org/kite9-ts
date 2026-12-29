import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { CONTAINER_UNDIRECTED } from "../../directed/merge/priorities.js";

/**
 * Pairwise merges for undirected links that share a live container.
 */
export class ContainerUndirectedLinkedMergeGenerator extends AbstractMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  generate(group: Group): void {
    this.log.send(this.log.go() ? null : "Generating " + this.getCode() + " options for " + group);
    const mask = DirectedLinkManager.createMask(null, false, true, null);
    for (const destinationGroup of group.linkManager.subsetGroup(mask)) {
      const mp =
        DirectedGroupAxis.getMergePlane(group, destinationGroup) ??
        DirectedGroupAxis.getState(group) ??
        MergePlane.UNDIRECTED;
      if (this.ms.getCommonLiveContainers(group, destinationGroup, mp).length === 0) {
        continue;
      }
      this.addMergeOption(group, destinationGroup);
    }
  }

  public override getMyBestPriority(): number {
    return CONTAINER_UNDIRECTED;
  }

  override getCode(): string {
    return "ContainerUndirected";
  }
}
