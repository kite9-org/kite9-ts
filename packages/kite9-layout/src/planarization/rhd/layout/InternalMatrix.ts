import type { Group } from "../grouping/basic/group/Group.js";
import { isLeafGroup } from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import type { LinkDetail } from "../links/LinkManager.js";
import type { LayerPos } from "./LayerPlacementContext.js";

function leafPos(
  g: Group,
  getPos: (leaf: LeafGroup) => LayerPos,
): LayerPos {
  if (isLeafGroup(g)) return getPos(g);
  return { x: 0, y: 0 };
}

/**
 * Tracks A↔B (internal) leaf-link Manhattan distance under a hypothetical
 * polarity so placement prefers close connections when ExitMatrix is empty.
 */
export class InternalMatrix {
  private _total = 0;
  private _isEmpty = true;

  get total(): number {
    return this._total;
  }

  get isEmpty(): boolean {
    return this._isEmpty;
  }

  addLink(
    originatingGroup: Group,
    destinationGroup: Group,
    ld: LinkDetail,
    getPos: (leaf: LeafGroup) => LayerPos,
  ): void {
    const o = leafPos(originatingGroup, getPos);
    const d = leafPos(destinationGroup, getPos);
    const manhattan = Math.abs(d.x - o.x) + Math.abs(d.y - o.y);
    this._total = Math.fround(this._total + ld.numberOfLinks * manhattan);
    this._isEmpty = false;
  }

  toString(): string {
    return `InternalMatrix[total=${this._total}]`;
  }
}
