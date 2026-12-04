import type { BiDirectional, Connected, Direction, Layout } from "@kite9/model";
import { isDiagram } from "../../../../../common/elements/TypeGuards.js";
import type { Hints } from "../../../../../common/hints/DistanceFunctions.js";
import type { LinkProcessor } from "../../../links/LinkManager.js";
import type { GroupLinkNode } from "../../GroupLinkNode.js";
import { AbstractGroup } from "./AbstractGroup.js";
import type { ContainerOrientation, Group } from "./Group.js";
import { getAxisLayout, leafContainer, type LeafGroup } from "./LeafGroup.js";

const EMPTY_HINTS: Hints = new Map();

/**
 * Represents a single vertex (glyph, context) within the diagram
 */
export abstract class AbstractLeafGroup extends AbstractGroup implements LeafGroup {
  readonly kind = "leaf" as const;
  readonly height: number = 0;
  readonly groupOrdinal: number;
  readonly size: number = 1;
  layout: Layout | null;

  constructor(
    readonly connected: GroupLinkNode,
    groupNumber: number,
    hc: number,
    orientation: ContainerOrientation | null = null,
  ) {
    super(groupNumber, hc);
    this.groupOrdinal = groupNumber;
    this.layout = getAxisLayout(leafContainer(this).getContainer());
    this.containerOrientation = orientation;
  }

  toString(): string {
    const o = this.containerOrientation;
    let orient = "";
    if (o != null) {
      if (!isDiagram(o.container)) orient += `c: ${o.container.getID()},`;
      if (o.direction != null) orient += `side: ${o.direction},`;
    }
    return (
      "[" + this.groupNumber + this.connected + "(" + orient + this.axis + ")]"
    );
  }

  contains(lg: Group): boolean {
    return this === lg;
  }

  processLowestLevelLinks(lp: LinkProcessor): void {
    this.processAllLeavingLinks(false, this.linkManager.allMask(), lp);
  }

  sortLink(
    d: Direction | null,
    otherGroup: Group,
    linkValue: number,
    ordering: boolean,
    linkRank: number,
    c: Iterable<BiDirectional<Connected>>,
  ): void {
    this.linkManager.sortLink(d, otherGroup, linkValue, ordering, linkRank, c);
  }

  get hints(): Hints {
    return EMPTY_HINTS;
  }

  addLeafGroupOrdinalsToSet(s: Set<number>): void {
    s.add(this.groupNumber);
  }
}
