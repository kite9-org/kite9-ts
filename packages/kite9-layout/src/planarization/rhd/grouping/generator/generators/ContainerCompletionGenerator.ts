import type { Rectangular } from "@kite9/model";
import {
  canCompletePair,
  isBucketComplete,
  orientationFor,
} from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane, mergePlaneMatches } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { AXIS_SINGLE_NEIGHBOUR } from "../../directed/merge/priorities.js";

/**
 * Bucket-complete container neighbours: cross-kind (side ↔ body ↔ null),
 * opposite compass sides (L↔R, U↔D), or adjacent L-shape sides (UP+RIGHT, …),
 * when each partner has `total === count`.
 */
export class ContainerCompletionGenerator extends AbstractMergeGenerator {
  dontDo: Map<Rectangular, Map<MergePlane, Set<Group>>> = new Map();

  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  override containerIsLive(c: Rectangular, mp: MergePlane): void {
    super.containerIsLive(c, mp);
    let byPlane = this.dontDo.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.dontDo.set(c, byPlane);
    }
    byPlane.set(mp, new Set());
  }

  private dontDoSet(c: Rectangular, mp: MergePlane): Set<Group> {
    let byPlane = this.dontDo.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.dontDo.set(c, byPlane);
    }
    let set = byPlane.get(mp);
    if (set == null) {
      set = new Set();
      byPlane.set(mp, set);
    }
    return set;
  }

  private planeContents(c: Rectangular, mp: MergePlane): Iterable<Group> {
    const primary = this.ms.getStateFor(c, mp)?.contents ?? new Set<Group>();
    if (mp === MergePlane.UNDIRECTED) return primary;
    const undirected =
      this.ms.getStateFor(c, MergePlane.UNDIRECTED)?.contents ?? new Set<Group>();
    if (undirected.size === 0) return primary;
    const out = new Set(primary);
    for (const g of undirected) out.add(g);
    return out;
  }

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    const myDontDo = this.dontDoSet(c, mp);
    const ready: Group[] = [];

    for (const group of this.planeContents(c, mp)) {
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
    return AXIS_SINGLE_NEIGHBOUR;
  }

  private isLiveForPlane(c: Rectangular, mp: MergePlane): boolean {
    return (
      this.ms.isContainerLive(c, mp) ||
      (mp !== MergePlane.UNDIRECTED && this.ms.isContainerLive(c, MergePlane.UNDIRECTED))
    );
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      const state = DirectedGroupAxis.getState(poll);
      switch (state) {
        case MergePlane.UNDIRECTED: {
          if (this.isLiveForPlane(c, MergePlane.X_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          if (this.isLiveForPlane(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
        }
        case MergePlane.X_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.X_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          break;
        case MergePlane.Y_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
      }
    }
  }

  override getCode(): string {
    return "ContainerCompletion";
  }
}
