/**
 * Routes-kind functional checks (former `@kite9/routes` suite).
 * Uses preview package root; kind fixed as `routes`.
 * Baselines live under `routes/expected/`.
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
    kind: "routes",
  });
}
