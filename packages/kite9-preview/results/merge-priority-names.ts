/**
 * Decade-ladder merge priorities from
 * {@link AbstractRuleBasedGroupingStrategy} (+ container ±0/1/2).
 * Used by the positions-view decision table.
 */
export const MERGE_PRIORITY_BASE_NAMES: Readonly<Record<number, string>> = {
  0: "AXIS_SINGLE_NEIGHBOUR",
  10: "AXIS_ALIGNED",
  20: "AXIS_MULTI_NEIGHBOUR",
  30: "PERP_SINGLE_NEIGHBOUR",
  40: "PERP_ALIGNED",
  50: "PERP_MULTI_NEIGHBOUR",
  60: "AXIS_ALIGNED_UNSURE",
  70: "PERP_ALIGNED_UNSURE",
  80: "UNDIRECTED_SINGLE_NEIGHBOUR",
  90: "UNDIRECTED_ALIGNED",
  100: "UNDIRECTED_MULTI_NEIGHBOUR",
  110: "CONTAINER_NEIGHBOUR",
  1000: "ILLEGAL_PRIORITY",
};

/** Human-readable label for a merge priority score (e.g. `AXIS_ALIGNED+1 (11)`). */
export function mergePriorityLabel(score: number | null | undefined): string {
  if (score == null) return "—";
  if (score >= 1000) {
    return `ILLEGAL_PRIORITY (${score})`;
  }
  const bases = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110];
  let base = 0;
  for (const b of bases) {
    if (score >= b) base = b;
  }
  const name = MERGE_PRIORITY_BASE_NAMES[base] ?? `PRIORITY_${base}`;
  const adj = score - base;
  if (adj === 0) return `${name} (${score})`;
  const sign = adj > 0 ? `+${adj}` : `${adj}`;
  return `${name}${sign} (${score})`;
}
