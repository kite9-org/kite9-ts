import type { Group } from "./basic/group/Group.js";

/**
 * Result of grouping: the live merge hierarchy (typically a single root group).
 */
export abstract class GroupResult {
  abstract groups(): Iterable<Group>;
}
