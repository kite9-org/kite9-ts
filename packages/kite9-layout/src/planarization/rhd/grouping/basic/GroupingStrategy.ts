import type { GroupLinkNode } from "@kite9/model";
import type { GroupResult } from "../GroupResult.js";
import type { CompoundGroup } from "./group/CompoundGroup.js";
import type { ContainerOrientation, Group } from "./group/Group.js";
import type { LeafGroup } from "./group/LeafGroup.js";
import type { MergeOption } from "./merge/MergeOption.js";

/**
 * Owns leaf/compound construction and the merge loop. {@link GroupPhase} walks
 * the diagram and calls {@link createLeafGroup} on a strategy instance.
 *
 * @author robmoffat
 */
export interface GroupingStrategy {
  /** Leaves created so far (filled by {@link GroupPhase} via {@link createLeafGroup}). */
  readonly allGroups: Set<LeafGroup>;

  group(): GroupResult;

  /**
   * Leaf Groups represent a flat plane of objects to lay out on the diagram.  This means that
   * if you want to lay out a container and also some of its contents, the container must be given
   * ports, which are therefore at the same "level" as the contents.
   *
   * Requires a {@link ContainerOrientation} (use `undirectedOrientation` for hubs / `-und` / bareleaf).
   */
  createLeafGroup(
    gln: GroupLinkNode,
    orientation: ContainerOrientation,
  ): LeafGroup;

  /**
   * We combine leaf groups together in a compound hierarchy.
   * `size` defaults to `a.size + b.size`.
   */
  createCompoundGroup(
    a: Group,
    b: Group,
    treatAsLeaf: boolean,
    mo: MergeOption | null,
    size?: number,
  ): CompoundGroup;
}
