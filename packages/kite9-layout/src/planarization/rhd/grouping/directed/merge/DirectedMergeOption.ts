import type { Direction } from "@kite9/model";
import type { Group } from "../../basic/group/Group.js";
import { MergeOption } from "../../basic/merge/MergeOption.js";
import type { BasicMergeState } from "../../basic/merge/BasicMergeState.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { MergePlane } from "./MergePlane.js";

const INT_MAX = 2147483647;

function cmp(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Directed merge candidate: buddy alignment, optional plane override, and queue metrics.
 */
export class DirectedMergeOption extends MergeOption {
  private alignmentGroupSize: number;
  private totalLinks = 0;
  private ordinalDistance = INT_MAX;
  private linkRank = 0;
  private linksIncluded = 0;
  private linksAligned = 0;
  /** size of the groups, in terms of contained items subsumed */
  private size: number;

  /** May be rewritten when working groups are resolved. */
  alignedGroup: Group | null;
  readonly alignedDirection: Direction | null;
  /**
   * Plane force from the proposer. Only {@link MergePlane.UNDIRECTED} (axis-combine)
   * or `null` (derive via {@link mergePlane}).
   */
  readonly overrideMergePlane: MergePlane | null;

  constructor(
    a: Group,
    b: Group,
    number: number,
    priority: number,
    alignedGroup: Group | null,
    alignedDirection: Direction | null,
    overrideMergePlane: MergePlane | null = null,
  ) {
    super(a, b, number, priority);
    this.alignedGroup = alignedGroup;
    this.alignedDirection = alignedDirection;
    this.overrideMergePlane = overrideMergePlane;
    this.alignmentGroupSize = alignedGroup?.size ?? INT_MAX;
    this.size = this.mk.a.size + this.mk.b.size;
  }

  mergePlane(): MergePlane {
    return (
      this.overrideMergePlane ??
      DirectedGroupAxis.getMergePlane(this.mk.a, this.mk.b) ??
      MergePlane.UNDIRECTED
    );
  }

  override compareTo(other: MergeOption): number {
    if (!(other instanceof DirectedMergeOption)) {
      return super.compareTo(other);
    }
    if (this.priority !== other.priority) {
      return cmp(this.priority, other.priority);
    }
    // Flat metric ties (no MergeType bucket — scorers own decade separation).
    if (other.linkRank !== this.linkRank) {
      return -cmp(this.linkRank, other.linkRank);
    }
    if (this.alignmentGroupSize !== other.alignmentGroupSize) {
      return cmp(this.alignmentGroupSize, other.alignmentGroupSize);
    }
    if (this.linksAligned !== other.linksAligned) {
      return -cmp(this.linksAligned, other.linksAligned);
    }
    if (other.linksIncluded !== this.linksIncluded) {
      return -cmp(this.linksIncluded, other.linksIncluded);
    }
    if (this.totalLinks !== other.totalLinks) {
      return cmp(this.totalLinks, other.totalLinks);
    }
    if (this.ordinalDistance !== other.ordinalDistance) {
      return cmp(this.ordinalDistance, other.ordinalDistance);
    }
    if (other.size !== this.size) {
      return cmp(this.size, other.size);
    }
    return cmp(this.number, other.number);
  }

  override toString(): string {
    return (
      "[DMO: " +
      this.number +
      " " +
      this.mk.a.groupNumber +
      "(" +
      this.mk.a.size +
      ")  " +
      this.mk.b.groupNumber +
      "(" +
      this.mk.b.size +
      "): mp=" + this.mergePlane() +
      " i=" +
      this.linksIncluded +
      " a=" +
      this.linksAligned +
      " t=" +
      this.totalLinks +
      " ags=" +
      this.alignmentGroupSize +
      " od=" +
      this.ordinalDistance +
      ", p=" +
      this.priority +
      " aligned=" +
      this.alignedGroup +
      " ad=" +
      this.alignedDirection +
      " lr=" +
      this.linkRank +
      "]"
    );
  }

  /** Refresh link/size metrics used for within-priority queue ordering. */
  calculateMergeOptionMetrics(_ms: BasicMergeState): void {
    this.totalLinks = 0;
    this.linksAligned = 0;
    this.linksIncluded = 0;
    this.linkRank = 0;
    const a = this.mk.a;
    const b = this.mk.b;
    this.linkCount(a, b);
    this.linkCount(b, a);
    this.size = a.size + b.size;
    this.ordinalDistance = Math.abs(a.groupOrdinal - b.groupOrdinal);
    this.alignmentGroupSize = this.alignedGroup?.size ?? INT_MAX;
  }

  private linkCount(group: Group, cand: Group): void {
    const ldC = group.getLink(cand);
    if (ldC != null) {
      this.linksIncluded = Math.fround(this.linksIncluded + ldC.numberOfLinks / 2);
      if (ldC.direction != null) {
        this.linkRank = ldC.linkRank;
      }
    }
    this.totalLinks = Math.fround(this.totalLinks + group.linkManager.linkCount);
    if (this.alignedGroup != null) {
      const ldA = group.getLink(this.alignedGroup);
      if (ldA != null) {
        this.linksAligned = Math.fround(this.linksAligned + ldA.numberOfLinks);
      }
    }
  }
}
