import { Direction, type Rectangular } from "@kite9/model";
import type { GroupPhase } from "../../GroupPhase.js";
import type { Group } from "../basic/group/Group.js";
import type { BasicMergeState } from "../basic/merge/BasicMergeState.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import { MergePlane, mergePlaneMatches } from "../directed/MergePlane.js";
import { DirectedGroupAxis } from "../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorBasedGroupingStrategy } from "./GeneratorBasedGroupingStrategy.js";

/**
 * Directed-port merges inside a live container: same-side ordinal chains, plus a
 * 1:1 opposite pair when each facing side has exactly one directed group.
 * Plane-filters sides (Y_FIRST → L/R; X_FIRST → U/D). Done once per container
 * via `dontDo`.
 */
export class ContainerDirectedMergeGenerator extends AbstractMergeGenerator {
  dontDo: Map<Rectangular, Set<Group>> = new Map();

  constructor(gp: GroupPhase, ms: BasicMergeState, grouper: GeneratorBasedGroupingStrategy) {
    super(gp, ms, grouper);
  }

  override containerIsLive(c: Rectangular): void {
    super.containerIsLive(c);
    this.dontDo.set(c, new Set<Group>());
  }

  private sidesForPlane(mp: MergePlane): [Direction, Direction] {
    if (mp === MergePlane.Y_FIRST_MERGE) {
      return [Direction.LEFT, Direction.RIGHT];
    }
    return [Direction.UP, Direction.DOWN];
  }

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(
      this.log.go()
        ? null
        : "Generating " + this.getCode() + " options for " + c + " in axis " + mp,
    );
    const csi = this.ms.getStateFor(c)!;
    const myDontDo = this.dontDo.get(c)!;
    const [sideA, sideB] = this.sidesForPlane(mp);
    const buckets = new Map<Direction, Group[]>([
      [sideA, []],
      [sideB, []],
    ]);

    for (const group of csi.contents) {
      if (!mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) continue;
      myDontDo.add(group);
      const o = group.containerOrientation;
      if (o == null || o.container !== c || o.direction == null) continue;
      const bucket = buckets.get(o.direction);
      if (bucket == null) continue;
      bucket.push(group);
    }

    for (const [direction, items] of buckets) {
      items.sort((a, b) => a.groupOrdinal - b.groupOrdinal);
      let prev: Group | null = null;
      for (const current of items) {
        if (prev != null) {
          this.addMergeOption(prev, current, null, direction);
        }
        prev = current;
      }
    }

    const aItems = buckets.get(sideA)!;
    const bItems = buckets.get(sideB)!;
    if (aItems.length === 1 && bItems.length === 1) {
      // Mark with alignedSide so ContainerPriorityRule scores at CONTAINER_ALIGNED.
      this.addMergeOption(aItems[0]!, bItems[0]!, null, sideA);
    }
  }

  protected override getMyBestPriority(): number {
    return AbstractRuleBasedGroupingStrategy.CONTAINER_ALIGNED;
  }

  generate(poll: Group): void {
    for (const c of [...this.ms.getContainersFor(poll)!.keys()]) {
      if (this.ms.isContainerLive(c)) {
        if (this.dontDo.get(c)!.has(poll)) {
          return;
        }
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
    return "ContainerDirected";
  }
}
