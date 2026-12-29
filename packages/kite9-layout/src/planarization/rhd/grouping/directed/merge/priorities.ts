/**
 * Three-stage decade ladder for directed merge priorities (lower = preferred).
 *
 * **Canonical source** for numeric bases, display names (`MERGE_PRIORITY_BASES` /
 * `mergePriorityLabel`), and docs — do not re-list values elsewhere; link here.
 *
 * Stage 1 (layers) scores along-axis directed merges. Stage 2 scores cross-axis
 * directed links when either group is in a live container. Stage 3 scores only
 * when the pair shares a live container. Scores are exact bases — no container nudge.
 */

/** Last-resort / unscored merge option (matches {@link AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY}). */
export const ILLEGAL_PRIORITY = 1000;

/** Stage 1 — mutual directed nearest neighbour along the plane axis. */
export const AXIS_SINGLE_NEIGHBOUR = 0;
/** Stage 1 — compatible directed multi along the axis. */
export const AXIS_MULTI_NEIGHBOUR = 10;
/** Stage 2 — cross-axis directed link (mutual nearest single or compatible multi). */
export const PERP_LINKED = 20;
/** Stage 3 — same compass side on a shared live container. */
export const CONTAINER_SAME_SIDE = 30;
/** Stage 3 — undirected A↔B link on a shared live container. */
export const CONTAINER_UNDIRECTED = 40;
/** Stage 3 — unlinked body and residual inner contents on a shared live container. */
export const CONTAINER_CONTENTS = 50;
/** Stage 3 — assemble finished body with sides, and join sides to each other. */
export const CONTAINER_SIDES = 60;
/** X∪Y same-leaves combine after both planes finish. */
export const AXIS_COMBINE = 70;

/** One ladder rung: stable name + base score. */
export type MergePriorityBase = {
  readonly name: string;
  readonly value: number;
};

/**
 * Ordered bases (ascending). Keep in sync with the named exports above —
 * each row references the const so values cannot drift from names.
 */
export const MERGE_PRIORITY_BASES: readonly MergePriorityBase[] = [
  { name: "AXIS_SINGLE_NEIGHBOUR", value: AXIS_SINGLE_NEIGHBOUR },
  { name: "AXIS_MULTI_NEIGHBOUR", value: AXIS_MULTI_NEIGHBOUR },
  { name: "PERP_LINKED", value: PERP_LINKED },
  { name: "CONTAINER_SAME_SIDE", value: CONTAINER_SAME_SIDE },
  { name: "CONTAINER_UNDIRECTED", value: CONTAINER_UNDIRECTED },
  { name: "CONTAINER_CONTENTS", value: CONTAINER_CONTENTS },
  { name: "CONTAINER_SIDES", value: CONTAINER_SIDES },
  { name: "AXIS_COMBINE", value: AXIS_COMBINE },
  { name: "ILLEGAL_PRIORITY", value: ILLEGAL_PRIORITY },
];

/** Base score → canonical name (for tables / debug). */
export const MERGE_PRIORITY_BASE_NAMES: Readonly<Record<number, string>> =
  Object.fromEntries(MERGE_PRIORITY_BASES.map((b) => [b.value, b.name]));

/** Ascending base values excluding {@link ILLEGAL_PRIORITY}. */
export const MERGE_PRIORITY_BASE_VALUES: readonly number[] =
  MERGE_PRIORITY_BASES.filter((b) => b.value < ILLEGAL_PRIORITY).map(
    (b) => b.value,
  );

/** Exact base when `score` is a known rung; otherwise the largest base ≤ `score`. */
export function mergePriorityBase(score: number): number {
  const exact = MERGE_PRIORITY_BASE_NAMES[score];
  if (exact != null) return score;
  let base = MERGE_PRIORITY_BASE_VALUES[0] ?? 0;
  for (const b of MERGE_PRIORITY_BASE_VALUES) {
    if (score >= b) base = b;
  }
  return base;
}

/** Human-readable label (e.g. `CONTAINER_UNDIRECTED (40)`). */
export function mergePriorityLabel(
  score: number | null | undefined,
): string {
  if (score == null) return "—";
  if (score >= ILLEGAL_PRIORITY) {
    return `ILLEGAL_PRIORITY (${score})`;
  }
  const base = mergePriorityBase(score);
  const name =
    MERGE_PRIORITY_BASE_NAMES[base] ?? `PRIORITY_${base}`;
  return `${name} (${score})`;
}
