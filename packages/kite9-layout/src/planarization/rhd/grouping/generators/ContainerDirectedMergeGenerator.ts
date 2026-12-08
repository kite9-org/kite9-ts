import { Direction, Layout, type Rectangular } from "@kite9/model";
import type { GroupPhase } from "../../GroupPhase.js";
import { orientationFor } from "../basic/group/container-orientation.js";
import type { Group } from "../basic/group/Group.js";
import type { BasicMergeState } from "../basic/merge/BasicMergeState.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import { MergePlane, mergePlaneMatches } from "../directed/MergePlane.js";
import { DirectedGroupAxis } from "../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorBasedGroupingStrategy } from "./GeneratorBasedGroupingStrategy.js";

/**
 * Same-kind consecutive merges inside a live container: ordered `"body"` chains and
 * same-side ports with placement `order`. Floor AXIS_SINGLE_NEIGHBOUR.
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

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(
      this.log.go()
        ? null
        : "Generating " + this.getCode() + " options for " + c + " in axis " + mp,
    );
    const csi = this.ms.getStateFor(c)!;
    const myDontDo = this.dontDo.get(c)!;
    const buckets = new Map<string, Group[]>();

    const layout = c.getLayout();
    const bodyOnPlane =
      (mp === MergePlane.X_FIRST_MERGE &&
        (layout === Layout.LEFT || layout === Layout.RIGHT || layout === Layout.HORIZONTAL)) ||
      (mp === MergePlane.Y_FIRST_MERGE &&
        (layout === Layout.UP || layout === Layout.DOWN || layout === Layout.VERTICAL));

    for (const group of csi.contents) {
      if (!mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) continue;
      myDontDo.add(group);
      const o = orientationFor(group, c);
      if (o == null) continue;
      if (o.direction === "body") {
        if (!bodyOnPlane || o.order == null) continue;
        const key = "body";
        let bucket = buckets.get(key);
        if (bucket == null) {
          bucket = [];
          buckets.set(key, bucket);
        }
        bucket.push(group);
        continue;
      }
      if (o.direction == null || o.direction === "mixed") continue;
      if (o.order == null) continue; // -dlN and unordered ports skip consecutive chains
      const side = o.direction as Direction;
      const sideOnPlane =
        mp === MergePlane.Y_FIRST_MERGE
          ? side === Direction.LEFT || side === Direction.RIGHT
          : side === Direction.UP || side === Direction.DOWN;
      if (!sideOnPlane) continue;
      const key = String(side);
      let bucket = buckets.get(key);
      if (bucket == null) {
        bucket = [];
        buckets.set(key, bucket);
      }
      bucket.push(group);
    }

    for (const [key, items] of buckets) {
      items.sort((a, b) => {
        const oa = orientationFor(a, c)!.order!;
        const ob = orientationFor(b, c)!.order!;
        return oa - ob;
      });
      let prev: Group | null = null;
      for (const current of items) {
        if (prev != null) {
          const alignedSide =
            key === "body" ? null : (key as unknown as Direction);
          this.addMergeOption(prev, current, null, alignedSide);
        }
        prev = current;
      }
    }
  }

  protected override getMyBestPriority(): number {
    return AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR;
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      if (this.ms.isContainerLive(c)) {
        if (this.dontDo.get(c)?.has(poll)) {
          return;
        }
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
    return "ContainerDirected";
  }
}
