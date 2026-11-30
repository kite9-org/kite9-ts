/**
 * Directed-kind functional checks (arrows + planarization with expected baselines).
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
    kind: "directed",
  });
}
