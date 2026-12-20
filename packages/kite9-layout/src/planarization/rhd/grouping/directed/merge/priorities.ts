/**
 * Decade ladder for directed merge priorities (lower = preferred).
 *
 * **Canonical source** for numeric bases, display names (`MERGE_PRIORITY_BASES` /
 * `mergePriorityLabel`), and docs — do not re-list values elsewhere; link here.
 *
 * Container modifiers from {@link ContainerMergeType} are added on top of these
 * bases (except {@link AXIS_SINGLE_NEIGHBOUR}, which stays at 0):
 * `WITHIN_LIVE_CONTAINER` +0, `JOINING_EXTRA_CONTAINERS` +1, `NO_LIVE_CONTAINER` +2.
 *
 * Evolved from the Kotlin `AbstractRuleBasedGroupingStrategy` companion
 * (0…8 integer ladder) into decades so axis / perp / undirected / residual
 * can share a decade with multiple scorers.
 */

/** Last-resort / unscored merge option (matches {@link AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY}). */
export const ILLEGAL_PRIORITY = 1000;

export const AXIS_SINGLE_NEIGHBOUR = 0;
export const AXIS_ALIGNED = 10;
export const AXIS_MULTI_NEIGHBOUR = 20;
export const PERP_SINGLE_NEIGHBOUR = 30;
export const PERP_ALIGNED = 40;
export const PERP_MULTI_NEIGHBOUR = 50;
export const AXIS_ALIGNED_UNSURE = 60;
export const PERP_ALIGNED_UNSURE = 70;
/** X∪Y same-leaves combine after directed/perp work (queue, not insert side-effect). */
export const AXIS_COMBINE = 80;
export const UNDIRECTED_SINGLE_NEIGHBOUR = 90;
export const UNDIRECTED_ALIGNED = 100;
/** Reserved decade (no scorer emits this yet). */
export const UNDIRECTED_MULTI_NEIGHBOUR = 110;
export const CONTAINER_NEIGHBOUR = 120;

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
  { name: "AXIS_ALIGNED", value: AXIS_ALIGNED },
  { name: "AXIS_MULTI_NEIGHBOUR", value: AXIS_MULTI_NEIGHBOUR },
  { name: "PERP_SINGLE_NEIGHBOUR", value: PERP_SINGLE_NEIGHBOUR },
  { name: "PERP_ALIGNED", value: PERP_ALIGNED },
  { name: "PERP_MULTI_NEIGHBOUR", value: PERP_MULTI_NEIGHBOUR },
  { name: "AXIS_ALIGNED_UNSURE", value: AXIS_ALIGNED_UNSURE },
  { name: "PERP_ALIGNED_UNSURE", value: PERP_ALIGNED_UNSURE },
  { name: "AXIS_COMBINE", value: AXIS_COMBINE },
  { name: "UNDIRECTED_SINGLE_NEIGHBOUR", value: UNDIRECTED_SINGLE_NEIGHBOUR },
  { name: "UNDIRECTED_ALIGNED", value: UNDIRECTED_ALIGNED },
  { name: "UNDIRECTED_MULTI_NEIGHBOUR", value: UNDIRECTED_MULTI_NEIGHBOUR },
  { name: "CONTAINER_NEIGHBOUR", value: CONTAINER_NEIGHBOUR },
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

/** Largest base ≤ `score` (for container ±0/1/2 decoding). */
export function mergePriorityBase(score: number): number {
  let base = MERGE_PRIORITY_BASE_VALUES[0] ?? 0;
  for (const b of MERGE_PRIORITY_BASE_VALUES) {
    if (score >= b) base = b;
  }
  return base;
}

/** Human-readable label (e.g. `UNDIRECTED_ALIGNED+2 (102)`). */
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
  const adj = score - base;
  if (adj === 0) return `${name} (${score})`;
  const sign = adj > 0 ? `+${adj}` : `${adj}`;
  return `${name}${sign} (${score})`;
}
