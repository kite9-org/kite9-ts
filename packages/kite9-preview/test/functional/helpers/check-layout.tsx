/**
 * Preview-hosted functional checks (former `@kite9/layout` display/layout/thorough/performance).
 * Pipeline: `@kite9/grid` + `@kite9/routes` via Chromium boot.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkLayout as checkLayoutBase,
  checkLayoutHtml as checkLayoutHtmlBase,
  type CheckLayoutOptions,
} from "@kite9/test-template/functional/check-layout.tsx";
import type { ComponentChild } from "preact";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

export type { CheckLayoutOptions };

type Opts = Omit<CheckLayoutOptions, "packageRoot">;

function withDefaults(options: Opts = {}): CheckLayoutOptions {
  return {
    ...options,
    packageRoot: PACKAGE_ROOT,
    nestKindInOutputs: options.nestKindInOutputs ?? true,
  };
}

export function checkLayout(
  name: string,
  diagram: ComponentChild,
  options: Opts = {},
): void {
  checkLayoutBase(name, diagram, withDefaults(options));
}

export function checkLayoutHtml(
  name: string,
  inputHtml: string,
  options: Opts = {},
): void {
  checkLayoutHtmlBase(name, inputHtml, withDefaults(options));
}
