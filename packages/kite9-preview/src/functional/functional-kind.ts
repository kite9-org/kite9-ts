/** Functional test suite kinds hosted by Preview. */

export const FUNCTIONAL_KINDS = [
  "display",
  "layout",
  "contradictions",
  "thorough",
  "performance",
  "grid",
  "routes",
  "directed",
  "prioritisation",
] as const;

export type FunctionalKind = (typeof FUNCTIONAL_KINDS)[number];

export function isFunctionalKind(s: string): s is FunctionalKind {
  return (FUNCTIONAL_KINDS as readonly string[]).includes(s);
}
