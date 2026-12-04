/**
 * Grid-kind functional checks (former `@kite9/grid` suite).
 * Uses preview package root; kind inferred as `grid` from this folder.
 */

import {
  checkLayout as checkLayoutBase,
  type CheckLayoutOptions,
} from "../helpers/check-layout.tsx";
import type { ComponentChild } from "preact";

export function checkLayout(
  name: string,
  diagram: ComponentChild,
  options: Omit<CheckLayoutOptions, "packageRoot" | "kind"> = {},
): void {
  checkLayoutBase(name, diagram, {
    ...options,
    kind: "grid",
  });
}
