import type { Rectangular } from "@kite9/model";
import type { GroupPhase } from "../../GroupPhase.js";
import {
  canCompletePair,
  isBucketComplete,
  orientationFor,
} from "../basic/group/container-orientation.js";
import type { Group } from "../basic/group/Group.js";
import type { BasicMergeState } from "../basic/merge/BasicMergeState.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import { MergePlane, mergePlaneMatches } from "../directed/MergePlane.js";
import { DirectedGroupAxis } from "../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorBasedGroupingStrategy } from "./GeneratorBasedGroupingStrategy.js";

/**
 * Bucket-complete container neighbours: cross-kind (side ↔ body ↔ null),
 * opposite compass sides (L↔R, U↔D), or adjacent L-shape sides (UP+RIGHT, …),
 * when each partner has `total === count`.
 */
export class ContainerCompletionGenerator extends AbstractMergeGenerator {
  dontDo: Map<Rectangular, Set<Group>> = new Map();

  constructor(gp: GroupPhase, ms: BasicMergeState, grouper: GeneratorBasedGroupingStrategy) {
    super(gp, ms, grouper);
  }

  override containerIsLive(c: Rectangular): void {
    super.containerIsLive(c);
    this.dontDo.set(c, new Set<Group>());
  }

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    const csi = this.ms.getStateFor(c)!;
    const myDontDo = this.dontDo.get(c)!;
    const ready: Group[] = [];

    for (const group of csi.contents) {
      if (!mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) continue;
      myDontDo.add(group);
      const o = orientationFor(group, c);
      if (o == null || o.direction === "mixed") continue;
      if (!isBucketComplete(o)) continue;
      ready.push(group);
    }

    for (let i = 0; i < ready.length; i++) {
      for (let j = i + 1; j < ready.length; j++) {
        const ga = ready[i]!;
        const gb = ready[j]!;
        const oa = orientationFor(ga, c)!;
        const ob = orientationFor(gb, c)!;
        if (!canCompletePair(oa.direction, ob.direction)) continue;
        this.addMergeOption(ga, gb, null, null);
      }
    }
  }

  protected override getMyBestPriority(): number {
    return AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR;
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      if (this.ms.isContainerLive(c)) {
        if (this.dontDo.get(c)?.has(poll)) return;
        if (!this.dontDo.has(c)) this.dontDo.set(c, new Set());
        const state = DirectedGroupAxis.getState(poll);
        switch (state) {
          case MergePlane.UNKNOWN:
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
            break;
          case MergePlane.X_FIRST_MERGE:
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
            break;
          case MergePlane.Y_FIRST_MERGE:
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
            break;
        }
      } else if (this.dontDo.has(c)) {
        this.dontDo.delete(c);
      }
    }
  }

  override getCode(): string {
    return "ContainerCompletion";
  }
}
