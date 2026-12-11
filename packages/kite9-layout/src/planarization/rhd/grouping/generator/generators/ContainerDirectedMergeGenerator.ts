import { Direction, Layout, type Rectangular } from "@kite9/model";
import { orientationFor } from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane, mergePlaneMatches } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { AXIS_SINGLE_NEIGHBOUR } from "../../directed/merge/priorities.js";

/**
 * Same-kind merges inside a live container: ordered `"body"` chains and same-side
 * peers (with or without placement `order` — unordered `-dlN` stubs included).
 * Floor AXIS_SINGLE_NEIGHBOUR.
 */
export class ContainerDirectedMergeGenerator extends AbstractMergeGenerator {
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

  /** Contents on the active plane CSI (undirected XOR XY — no cross-mode union). */
  private planeContents(c: Rectangular, mp: MergePlane): Iterable<Group> {
    return this.ms.getStateFor(c, mp)?.contents ?? new Set<Group>();
  }

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(
      this.log.go()
        ? null
        : "Generating " + this.getCode() + " options for " + c + " in axis " + mp,
    );
    const myAlreadyDone = this.alreadyDoneSet(c, mp);
    const buckets = new Map<string, Group[]>();

    const layout = c.getLayout();
    const bodyOnPlane =
      (mp === MergePlane.X_FIRST_MERGE &&
        (layout === Layout.LEFT || layout === Layout.RIGHT || layout === Layout.HORIZONTAL)) ||
      (mp === MergePlane.Y_FIRST_MERGE &&
        (layout === Layout.UP || layout === Layout.DOWN || layout === Layout.VERTICAL));

    for (const group of this.planeContents(c, mp)) {
      if (!mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) continue;
      myAlreadyDone.add(group);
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
      const side = o.direction as Direction;
      const sideOnPlane =
        mp === MergePlane.UNDIRECTED
          ? true // all compass sides in undirected mode
          : mp === MergePlane.Y_FIRST_MERGE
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
      const alignedSide = key === "body" ? null : (key as unknown as Direction);
      const ordered = items
        .filter((g) => orientationFor(g, c)!.order != null)
        .sort(
          (a, b) => orientationFor(a, c)!.order! - orientationFor(b, c)!.order!,
        );
      const unordered = items.filter((g) => orientationFor(g, c)!.order == null);

      let prev: Group | null = null;
      for (const current of ordered) {
        if (prev != null) {
          this.addMergeOption(prev, current, null, alignedSide);
        }
        prev = current;
      }
      for (let i = 0; i < unordered.length; i++) {
        for (let j = i + 1; j < unordered.length; j++) {
          this.addMergeOption(unordered[i]!, unordered[j]!, null, alignedSide);
        }
      }
    }
  }

  protected override getMyBestPriority(): number {
    return AXIS_SINGLE_NEIGHBOUR;
  }

  private isLiveForPlane(c: Rectangular, mp: MergePlane): boolean {
    return this.ms.isContainerLive(c, mp);
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      const state = DirectedGroupAxis.getState(poll);
      switch (state) {
        case MergePlane.UNDIRECTED: {
          if (this.isLiveForPlane(c, MergePlane.UNDIRECTED)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.UNDIRECTED)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.UNDIRECTED);
          }
          if (this.isLiveForPlane(c, MergePlane.X_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          if (this.isLiveForPlane(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
        }
        case MergePlane.X_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.X_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          break;
        case MergePlane.Y_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
      }
    }
  }

  override getCode(): string {
    return "ContainerDirected";
  }
}
