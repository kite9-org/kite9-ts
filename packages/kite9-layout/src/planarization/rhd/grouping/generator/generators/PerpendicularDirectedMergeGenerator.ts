import { Direction } from "@kite9/model";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { CONTAINER_LINKED } from "../../directed/merge/priorities.js";

/**
 * Cross-axis directed nearest-neighbour merges: U/D when
 * {@link MergePlane.X_FIRST_MERGE}, L/R when {@link MergePlane.Y_FIRST_MERGE}.
 * Gated on a shared live container.
 */
export class PerpendicularDirectedMergeGenerator extends AbstractMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  generate(poll: Group): void {
    const state = DirectedGroupAxis.getState(poll);
    if (state === MergePlane.X_FIRST_MERGE || state === MergePlane.UNDIRECTED) {
      this.generateMergesInDirection(poll, false, MergePlane.X_FIRST_MERGE);
    }
    if (state === MergePlane.Y_FIRST_MERGE || state === MergePlane.UNDIRECTED) {
      this.generateMergesInDirection(poll, true, MergePlane.Y_FIRST_MERGE);
    }
  }

  private generateMergesInDirection(poll: Group, horizontal: boolean, mp: MergePlane): void {
    const dlm = poll.linkManager as DirectedLinkManager;
    const mask = horizontal
      ? DirectedLinkManager.createMask(mp, true, false, Direction.LEFT, Direction.RIGHT)
      : DirectedLinkManager.createMask(mp, true, true, Direction.UP, Direction.DOWN);
    for (const g of dlm.subsetGroup(mask)) {
      const mergeMp = DirectedGroupAxis.getMergePlane(poll, g) ?? mp;
      if (this.ms.getCommonLiveContainers(poll, g, mergeMp).length === 0) continue;
      this.addMergeOption(poll, g);
    }
  }

  protected override getMyBestPriority(): number {
    return CONTAINER_LINKED;
  }

  override getCode(): string {
    return "PerpendicularNeighbour";
  }
}
