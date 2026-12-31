/**
 * Preview-hosted functional checks (former `@kite9/layout` display/layout/thorough/performance).
 * Pipeline: `@kite9/layout` + `@kite9/routes` via Chromium boot.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkLayout as checkLayoutBase,
  checkLayoutHtml as checkLayoutHtmlBase,
  type CheckLayoutOptions as BaseCheckLayoutOptions,
} from "../../../src/functional/check-layout.js";
import type { ComponentChild } from "preact";
import {
  isFunctionalKind,
  type FunctionalKind,
} from "../../../src/functional/functional-kind.js";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

export type CheckLayoutOptions = Omit<
  BaseCheckLayoutOptions,
  "packageRoot" | "kind" | "measureTime"
> & {
  /** Override the kind inferred from the calling spec's parent folder. */
  kind?: FunctionalKind;
};

function kindFromCaller(): FunctionalKind {
  for (const line of (new Error().stack ?? "").split("\n")) {
    const kind = line.match(/[\\/]([^/\\]+)[\\/][^/\\]+\.spec\.tsx?\b/)?.[1];
    if (kind && isFunctionalKind(kind)) return kind;
  }
  return "grid";
}

function withDefaults(options: CheckLayoutOptions): BaseCheckLayoutOptions {
  const kind = options.kind ?? kindFromCaller();
  const compareByDefault =
    kind === "display" ||
    kind === "grid" ||
    kind === "routes" ||
    kind === "directed" ||
    kind === "prioritisation";
  return {
    ...options,
    packageRoot: PACKAGE_ROOT,
    kind,
    compareExpected: options.compareExpected ?? compareByDefault,
    measureTime: kind === "performance",
    checks: {
      allowContainedOverlap:
        kind === "grid" || kind === "routes" || kind === "directed" || kind === "prioritisation",
      ...options.checks,
    },
  };
}

export function checkLayout(
  name: string,
  diagram: ComponentChild,
  options: CheckLayoutOptions = {},
): void {
  checkLayoutBase(name, diagram, withDefaults(options));
}

export function checkLayoutHtml(
  name: string,
  inputHtml: string,
  options: CheckLayoutOptions = {},
): void {
  checkLayoutHtmlBase(name, inputHtml, withDefaults(options));
}
