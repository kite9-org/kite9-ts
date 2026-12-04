/** Functional test suite kinds (all hosted by `@kite9/preview`). */

export const FUNCTIONAL_KINDS = [
  "display",
  "layout",
  "thorough",
  "performance",
  "grid",
  "routes",
  "directed",
] as const;

export type FunctionalKind = (typeof FUNCTIONAL_KINDS)[number];

export function isFunctionalKind(s: string): s is FunctionalKind {
  return (FUNCTIONAL_KINDS as readonly string[]).includes(s);
}
