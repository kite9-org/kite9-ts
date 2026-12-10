import { Direction, Layout, reverseLayout } from "@kite9/model";
import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { GroupAxis } from "../../basic/group/GroupAxis.js";
import type { CompoundGroup } from "../../basic/group/CompoundGroup.js";
import type { Group } from "../../basic/group/Group.js";
import { MergePlane } from "../merge/MergePlane.js";

export class DirectedGroupAxis implements GroupAxis {
  state: MergePlane = MergePlane.UNDIRECTED;

  active = true;

  horizParentGroup: CompoundGroup | null = null;
  vertParentGroup: CompoundGroup | null = null;

  constructor(
    readonly log: Kite9Log,
    readonly g: Group,
  ) {}

  toString(): string {
    return this.state.toString();
  }

  getParentGroup(horizontal: boolean): CompoundGroup | null {
    return horizontal ? this.horizParentGroup : this.vertParentGroup;
  }

  isReadyToPosition(completedGroups: ReadonlySet<Group>): boolean {
    const hready = this.horizParentGroup == null || completedGroups.has(this.horizParentGroup);
    const vready = this.vertParentGroup == null || completedGroups.has(this.vertParentGroup);
    return hready && vready;
  }

  /**
   * Given two groups and the layout between them, this works out what type the merge should be.
   * Effectively, this controls whether two groups are allowed to merge with one another.  If it returns null,
   * the merge isn't allowed.
   */
  static getMergePlane(a: Group, b: Group): MergePlane | null {
    switch (DirectedGroupAxis.getState(a)) {
      case MergePlane.X_FIRST_MERGE:
        switch (DirectedGroupAxis.getState(b)) {
          case MergePlane.X_FIRST_MERGE:
          case MergePlane.UNDIRECTED:
            return MergePlane.X_FIRST_MERGE;
          case MergePlane.Y_FIRST_MERGE:
            return null;
        }
        break;
      case MergePlane.Y_FIRST_MERGE:
        switch (DirectedGroupAxis.getState(b)) {
          case MergePlane.Y_FIRST_MERGE:
          case MergePlane.UNDIRECTED:
            return MergePlane.Y_FIRST_MERGE;
          case MergePlane.X_FIRST_MERGE:
            return null;
        }
        break;
      case MergePlane.UNDIRECTED:
        switch (DirectedGroupAxis.getState(b)) {
          case MergePlane.X_FIRST_MERGE:
            return MergePlane.X_FIRST_MERGE;
          case MergePlane.Y_FIRST_MERGE:
            return MergePlane.Y_FIRST_MERGE;
          case MergePlane.UNDIRECTED: {
            const ld = a.getLink(b);
            switch (ld?.direction) {
              case Direction.UP:
              case Direction.DOWN:
                return MergePlane.Y_FIRST_MERGE;
              case Direction.LEFT:
              case Direction.RIGHT:
                return MergePlane.X_FIRST_MERGE;
              default:
                return MergePlane.UNDIRECTED;
            }
          }
        }
    }
    throw new LogicException("Unknown merge plane");
  }

  /**
   * Only allows the merge if the neighbour is in the right state
   */
  static compatibleNeighbour(originatingGroup: Group, destinationGroup: Group): boolean {
    return DirectedGroupAxis.getMergePlane(originatingGroup, destinationGroup) != null;
  }

  static inState(group: Group, ...okStates: unknown[]): boolean {
    for (const s of okStates) {
      if (DirectedGroupAxis.getState(group) === s) {
        return true;
      }
    }
    return false;
  }

  static getState(group: Group): MergePlane {
    return (group.axis as DirectedGroupAxis).state;
  }

  /** True when this group's merge plane owns left/right placement. */
  static ownsHorizontal(group: Group): boolean {
    return DirectedGroupAxis.getState(group) !== MergePlane.Y_FIRST_MERGE;
  }

  /** True when this group's merge plane owns up/down placement. */
  static ownsVertical(group: Group): boolean {
    return DirectedGroupAxis.getState(group) !== MergePlane.X_FIRST_MERGE;
  }

  static getLayoutFor(inGroup: Group, g: Group | null): Layout | null {
    if (inGroup.layout == null) {
      return null;
    }
    switch (inGroup.layout) {
      case Layout.LEFT:
      case Layout.RIGHT:
        return DirectedGroupAxis.ownsHorizontal(inGroup)
          ? DirectedGroupAxis.layoutSide(inGroup, g)
          : null;
      case Layout.UP:
      case Layout.DOWN:
        return DirectedGroupAxis.ownsVertical(inGroup)
          ? DirectedGroupAxis.layoutSide(inGroup, g)
          : null;
      default:
        // HORIZONTAL, VERTICAL:
        return inGroup.layout;
    }
  }

  private static layoutSide(inGroup: Group, g: Group | null): Layout | null {
    const cg = inGroup as CompoundGroup;
    if (cg.b === g) {
      return cg.layout;
    } else if (cg.a === g) {
      return reverseLayout(cg.layout);
    } else {
      throw new LogicException();
    }
  }

  static getType(g: Group): DirectedGroupAxis {
    return g.axis as DirectedGroupAxis;
  }
}
