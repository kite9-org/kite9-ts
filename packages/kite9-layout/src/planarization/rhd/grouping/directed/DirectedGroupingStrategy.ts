import type { GroupingStrategy } from "../basic/GroupingStrategy.js";
import type { Group } from "../basic/group/Group.js";

/**
 * Directed (axis-aware) grouping: X/Y planes, scorers, and working-group resolution.
 */
export interface DirectedGroupingStrategy extends GroupingStrategy {
  /**
   * Given a group that may have been merged, return the currently active version.
   */
  getWorkingGroup(group: Group | null): Group | null;
}
