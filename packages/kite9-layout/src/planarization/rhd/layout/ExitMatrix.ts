import { Layout } from "@kite9/model";
import { LogicException } from "../../../logging/LogicException.js";
import type { Group } from "../grouping/basic/group/Group.js";
import { isLeafGroup } from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import type { LinkDetail } from "../links/LinkManager.js";
import type { LayerPos } from "./LayerPlacementContext.js";

/** Numeric values are the Kotlin ordinals, used as matrix indices. */
export enum RelativeSide {
  FACING,
  MIDDLE,
  OPPOSITE,
}

/** Relative order of destination vs origin on one axis. */
export enum DPos {
  BEFORE,
  OVERLAP,
  AFTER,
}

function compareRank(dest: number, origin: number): DPos {
  if (dest === origin) return DPos.OVERLAP;
  return dest < origin ? DPos.BEFORE : DPos.AFTER;
}

function leafPos(
  g: Group,
  getPos: (leaf: LeafGroup) => LayerPos,
): LayerPos {
  if (isLeafGroup(g)) return getPos(g);
  // Lowest-level processors should pass leaves; fall back to origin.
  return { x: 0, y: 0 };
}

/**
 * Tracks links leaving a group so we can score polarity (above/below or
 * left/right) via overlap counts — layer ranks, not RoutableHandler2D.
 */
export class ExitMatrix {
  private counts: number[][];
  private _isEmpty = true;

  constructor(counts?: number[][], empty?: boolean) {
    if (counts !== undefined) {
      this.counts = counts;
      this._isEmpty = empty ?? true;
    } else {
      this.counts = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
    }
  }

  get isEmpty(): boolean {
    return this._isEmpty;
  }

  private getCount(x: number, y: number): number {
    return this.counts[y]![x]!;
  }

  private incrCount(x: DPos, y: DPos, v: number): void {
    const row = this.counts[y]!;
    row[x] = Math.fround(row[x]! + v);
  }

  toString(): string {
    let sb = "ExitMatrix[";
    for (const row of this.counts) {
      sb += row.map((it) => `${it} `).join("") + " / ";
    }
    sb += "]";
    return sb;
  }

  addLink(
    originatingGroup: Group,
    destinationGroup: Group,
    ld: LinkDetail,
    getPos: (leaf: LeafGroup) => LayerPos,
  ): void {
    const oPos = leafPos(originatingGroup, getPos);
    const dPos = leafPos(destinationGroup, getPos);
    const xCompare = compareRank(dPos.x, oPos.x);
    const yCompare = compareRank(dPos.y, oPos.y);
    this.incrCount(xCompare, yCompare, ld.numberOfLinks);
    this._isEmpty = false;
  }

  getLinkCount(d: Layout | null, rs: RelativeSide, rank: number): number {
    const rsRank = rs as number;
    switch (d) {
      case Layout.UP:
        return this.getCount(rank + 1, rsRank);
      case Layout.DOWN:
        return this.getCount(rank + 1, 2 - rsRank);
      case Layout.LEFT:
        return this.getCount(rsRank, rank + 1);
      case Layout.RIGHT:
        return this.getCount(2 - rsRank, rank + 1);
      default:
        throw new LogicException("Not sure what to return");
    }
  }
}
