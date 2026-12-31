/**
 * Four-purpose ladder for directed merge priorities (lower = preferred).
 *
 * **Canonical source** for numeric bases, display names (`MERGE_PRIORITY_BASES` /
 * `mergePriorityLabel`), and docs — do not re-list values elsewhere; link here.
 *
 * LAYERS scores along-axis directed merges and same-side neighbour fusion
 * along the construction axis. LAYER_ORDERING scores construction-axis
 * same-side stacks and cross-axis directed links. CONTAINER_BOUNDS /
 * CONTAINER_ORDERING score remaining live container merges. Scores are
 * exact bases, except {@link CONTAINER_PERP_SIDE}, which adds
 * {@link CONTAINER_PERP_SIDE_MODIFIER} for each compass role on the
 * shared live containers.
 */

/** Last-resort / unscored merge option (matches {@link AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY}). */
export const ILLEGAL_PRIORITY = 1000;

/** LAYERS — mutual directed nearest neighbour along the plane axis. */
export const AXIS_SINGLE_NEIGHBOUR = 0;
/** LAYERS — edge nodes beside each other along the join axis, fused into one layer. */
export const AXIS_CONTAINER_NEIGHBOUR = 1;
/**
 * LAYERS — opposite construction-axis sides of a live container with an empty
 * body, spanning one layer across the container.
 */
export const AXIS_CONTAINER_OPPOSITE_SIDES = 2;
/** LAYERS — compatible directed multi along the axis. */
export const AXIS_MULTI_NEIGHBOUR = 10;
/** LAYER_ORDERING — same construction-axis side on a shared live container. */
export const CONTAINER_SIDE_PERFECT = 20;
/** LAYER_ORDERING — cross-axis directed link (mutual nearest single or compatible multi). */
export const PERP_LINKED = 30;
/** CONTAINER_ORDERING — undirected A↔B link on a shared live container. */
export const CONTAINER_UNDIRECTED = 50;
/** CONTAINER_ORDERING — unlinked body and residual inner contents on a shared live container. */
export const CONTAINER_NEIGHBOUR = 60;
/** CONTAINER_BOUNDS / ORDERING — merge one construction-axis side to its content. */
export const CONTAINER_AXIS_SIDE = 70;
/** CONTAINER_BOUNDS / ORDERING — attach the perpendicular sides. */
export const CONTAINER_PERP_SIDE = 80;
/**
 * Added once per compass role on each shared live container when scoring
 * {@link CONTAINER_PERP_SIDE}. Body adds nothing.
 */
export const CONTAINER_PERP_SIDE_MODIFIER = {
  down: 1,
  left: 2,
  right: 3,
  up: 4,
} as const;
/**
 * Construction-axis same-side pair that still leaves a live group on a
 * perpendicular side of a container the pair also meets.
 */
export const CONTAINER_SIDE_PERP_LINKS = 120;
/** X∪Y same-leaves combine after both planes finish. */
export const AXIS_COMBINE = 130;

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
  { name: "AXIS_CONTAINER_NEIGHBOUR", value: AXIS_CONTAINER_NEIGHBOUR },
  { name: "AXIS_CONTAINER_OPPOSITE_SIDES", value: AXIS_CONTAINER_OPPOSITE_SIDES },
  { name: "AXIS_MULTI_NEIGHBOUR", value: AXIS_MULTI_NEIGHBOUR },
  { name: "CONTAINER_SIDE_PERFECT", value: CONTAINER_SIDE_PERFECT },
  { name: "PERP_LINKED", value: PERP_LINKED },
  { name: "CONTAINER_UNDIRECTED", value: CONTAINER_UNDIRECTED },
  { name: "CONTAINER_NEIGHBOUR", value: CONTAINER_NEIGHBOUR },
  { name: "CONTAINER_AXIS_SIDE", value: CONTAINER_AXIS_SIDE },
  { name: "CONTAINER_PERP_SIDE", value: CONTAINER_PERP_SIDE },
  { name: "CONTAINER_SIDE_PERP_LINKS", value: CONTAINER_SIDE_PERP_LINKS },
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

/**
 * Purpose for a classified merge kind. `AXIS_COMBINE` and unknown illegal
 * scores are handled by the caller; illegal kinds should be classified first.
 * Container merges whose two ends have the same container ids are
 * `CONTAINER_ORDERING`; any difference is `CONTAINER_BOUNDS`. Compound
 * purpose `LAYERS` is written only when that compound fuses a layer.
 */
export function layoutPurposeForMergeKind(kind: number):
  | "LAYERS"
  | "LAYER_ORDERING"
  | "CONTAINER_BOUNDS"
  | "CONTAINER_ORDERING" {
  const base = mergePriorityBase(kind);
  if (
    base === AXIS_SINGLE_NEIGHBOUR ||
    base === AXIS_CONTAINER_NEIGHBOUR ||
    base === AXIS_CONTAINER_OPPOSITE_SIDES ||
    base === AXIS_MULTI_NEIGHBOUR
  ) {
    return "LAYERS";
  }
  if (
    base === PERP_LINKED ||
    base === CONTAINER_SIDE_PERFECT ||
    base === CONTAINER_SIDE_PERP_LINKS
  ) {
    return "LAYER_ORDERING";
  }
  if (base === CONTAINER_AXIS_SIDE || base === CONTAINER_PERP_SIDE) {
    return "CONTAINER_BOUNDS";
  }
  return "CONTAINER_ORDERING";
}

/** Human-readable label (e.g. `CONTAINER_UNDIRECTED (50)`). */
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
