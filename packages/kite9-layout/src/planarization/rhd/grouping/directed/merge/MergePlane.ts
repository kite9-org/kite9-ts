/**
 * This enum makes sure that compound groups can only join correctly
 * with other compound groups. e.g. X or Y axis merging with their same
 * type.  "Undirected" means that there is no ongoing type of merge so you
 * can combine with any other group.
 */
export enum MergePlane {
  X_FIRST_MERGE = "X_FIRST_MERGE",
  Y_FIRST_MERGE = "Y_FIRST_MERGE",
  UNDIRECTED = "UNDIRECTED",
}

/**
 * All merge planes for iteration. Undirected first so leaves are live before
 * empty X/Y planes complete/promote during init.
 */
export const ALL_MERGE_PLANES: readonly MergePlane[] = [
  MergePlane.UNDIRECTED,
  MergePlane.X_FIRST_MERGE,
  MergePlane.Y_FIRST_MERGE,
];

/** Kotlin `MergePlane.matches(state)`. */
export function mergePlaneMatches(self: MergePlane, state: MergePlane): boolean {
  if (self === MergePlane.X_FIRST_MERGE) {
    if (state === MergePlane.Y_FIRST_MERGE) {
      return false;
    }
  } else if (self === MergePlane.Y_FIRST_MERGE) {
    if (state === MergePlane.X_FIRST_MERGE) {
      return false;
    }
  }
  return true;
}
