import { Layout } from "@kite9/model";
import type { BiDirectional, Connected, Direction, Rectangular } from "@kite9/model";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { GroupLinkNode } from "../../GroupLinkNode.js";
import type { Group } from "./Group.js";

export interface LeafGroup extends Group {
  readonly kind: "leaf";

  readonly connected: GroupLinkNode;

  sortLink(
    d: Direction | null,
    otherGroup: Group,
    linkValue: number,
    ordering: boolean,
    linkRank: number,
    c: Iterable<BiDirectional<Connected>>,
  ): void;
}

/** Owning rectangular for a leaf — same as the old stored `container` field. */
export function leafContainer(g: LeafGroup): Rectangular {
  const c = g.connected.getContainer();
  if (c == null) {
    throw new LogicException(`Leaf ${g.groupNumber} connected has no container`);
  }
  return c;
}

export function getAxisLayout(container: Rectangular | null): Layout | null {
  const layout = container?.getLayout() ?? null;
  switch (layout) {
    case Layout.HORIZONTAL:
    case Layout.VERTICAL:
      return layout;
    default:
      return null;
  }
}
