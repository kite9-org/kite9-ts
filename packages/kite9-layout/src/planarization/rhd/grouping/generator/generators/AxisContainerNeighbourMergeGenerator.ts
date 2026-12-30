import type { Rectangular } from "@kite9/model";
import {
  orientationFor,
  singleCompassRole,
} from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane, mergePlaneMatches } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { containerOtherSides } from "../../directed/rules/predicates.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { AXIS_CONTAINER_NEIGHBOUR } from "../../directed/merge/priorities.js";

/**
 * Edge nodes beside each other along the plane’s join axis: top/bottom
 * edges on X-first, left/right edges on Y-first. Floor
 * {@link AXIS_CONTAINER_NEIGHBOUR}.
 */
export class AxisContainerNeighbourMergeGenerator extends AbstractMergeGenerator {
  alreadyDone: Map<Rectangular, Map<MergePlane, Set<Group>>> = new Map();

  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  override containerIsLive(c: Rectangular, mp: MergePlane): void {
    super.containerIsLive(c, mp);
    let byPlane = this.alreadyDone.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.alreadyDone.set(c, byPlane);
    }
    byPlane.set(mp, new Set());
  }

  private alreadyDoneSet(c: Rectangular, mp: MergePlane): Set<Group> {
    let byPlane = this.alreadyDone.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.alreadyDone.set(c, byPlane);
    }
    let set = byPlane.get(mp);
    if (set == null) {
      set = new Set();
      byPlane.set(mp, set);
    }
    return set;
  }

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(
      this.log.go()
        ? null
        : "Generating " + this.getCode() + " options for " + c + " in axis " + mp,
    );
    const myAlreadyDone = this.alreadyDoneSet(c, mp);
    const csi = this.ms.getStateFor(c, mp);
    if (csi == null) return;

    for (const group of csi.contents) {
      if (mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) {
        myAlreadyDone.add(group);
      }
    }

    const sides = new Set(containerOtherSides(c, mp));
    for (const [side, bucket] of csi.sideBuckets) {
      if (!sides.has(side)) continue;
      const items = [...bucket].filter((g) => {
        if (!mergePlaneMatches(mp, DirectedGroupAxis.getState(g))) return false;
        const o = orientationFor(g, c);
        return o != null && singleCompassRole(o) === side;
      });
      const ordered = items
        .filter((g) => orientationFor(g, c)!.order != null)
        .sort(
          (a, b) => orientationFor(a, c)!.order! - orientationFor(b, c)!.order!,
        );
      const unordered = items.filter((g) => orientationFor(g, c)!.order == null);

      let prev: Group | null = null;
      for (const current of ordered) {
        if (prev != null) {
          this.addMergeOption(prev, current);
        }
        prev = current;
      }
      for (let i = 0; i < unordered.length; i++) {
        for (let j = i + 1; j < unordered.length; j++) {
          this.addMergeOption(unordered[i]!, unordered[j]!);
        }
      }
    }
  }

  protected override getMyBestPriority(): number {
    return AXIS_CONTAINER_NEIGHBOUR;
  }

  private isLiveForPlane(c: Rectangular, mp: MergePlane): boolean {
    return this.ms.isContainerLive(c, mp);
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      const state = DirectedGroupAxis.getState(poll);
      switch (state) {
        case MergePlane.UNDIRECTED: {
          if (
            this.isLiveForPlane(c, MergePlane.UNDIRECTED) &&
            !this.alreadyDone.get(c)?.get(MergePlane.UNDIRECTED)?.has(poll)
          ) {
            this.generateForContainer(c, MergePlane.UNDIRECTED);
          }
          if (
            this.isLiveForPlane(c, MergePlane.X_FIRST_MERGE) &&
            !this.alreadyDone.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)
          ) {
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          if (
            this.isLiveForPlane(c, MergePlane.Y_FIRST_MERGE) &&
            !this.alreadyDone.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)
          ) {
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
        }
        case MergePlane.X_FIRST_MERGE:
          if (
            this.ms.isContainerLive(c, MergePlane.X_FIRST_MERGE) &&
            !this.alreadyDone.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)
          ) {
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          break;
        case MergePlane.Y_FIRST_MERGE:
          if (
            this.ms.isContainerLive(c, MergePlane.Y_FIRST_MERGE) &&
            !this.alreadyDone.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)
          ) {
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
      }
    }
  }

  override getCode(): string {
    return "AxisContainerNeighbour";
  }
}
