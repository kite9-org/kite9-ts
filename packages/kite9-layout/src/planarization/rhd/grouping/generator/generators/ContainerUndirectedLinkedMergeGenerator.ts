import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { UNDIRECTED_SINGLE_NEIGHBOUR } from "../../directed/merge/priorities.js";

/**
 * Pairwise merges for undirected links that stay inside a container
 * (mask: undirected, in-container, no direction). Does not branch on MergePlane.
 *
 * @author robmoffat
 */
export class ContainerUndirectedLinkedMergeGenerator extends AbstractMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  generate(group: Group): void {
    this.log.send(this.log.go() ? null : "Generating " + this.getCode() + " options for " + group);
    const mask = DirectedLinkManager.createMask(null, false, true, null);
    for (const destinationGroup of group.linkManager.subsetGroup(mask)) {
      this.addMergeOption(group, destinationGroup, null, null);
    }
  }

  public override getMyBestPriority(): number {
    return UNDIRECTED_SINGLE_NEIGHBOUR;
  }

  override getCode(): string {
    return "ContainerUndirected";
  }
}
