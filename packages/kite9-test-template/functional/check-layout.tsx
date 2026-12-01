/** One-liner functional layout check in Chromium via Playwright. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LayoutData } from "@kite9/model";
import { expect, test, type Page } from "@playwright/test";
import { Window } from "happy-dom";
import { render, type ComponentChild } from "preact";
import type { FunctionalKind } from "./functional-kind.ts";
import { isFunctionalKind } from "./functional-kind.ts";
import type { FunctionalLayoutRun } from "./functional-layout-run.ts";
import {
  defaultLayoutChecks,
  type LayoutChecks,
} from "./layout-checks.ts";
import type { PerformanceMetrics } from "./test-result.ts";
import { writeTestResult } from "./test-result.ts";
import {
  expectedDir,
  outputsDir,
  writeLayoutArtifacts,
  type ArtifactPaths,
} from "./write-artifacts.tsx";

export type CheckLayoutOptions = {
  /** Required: package that owns outputs/ and expected/. */
  packageRoot: string;
  /** Override suite folder (default: calling `*.spec.tsx` basename). */
  suite?: string;
  /** Functional suite kind (default: `grid` when not inferred). */
  kind?: FunctionalKind;
  /** Override {@link LayoutChecks} defaults. */
  checks?: Partial<LayoutChecks>;
  /**
   * Compare against `{kind}/expected/<name>.json`.
   * Default: true for `display`, `grid`, `routes`, and `directed`.
   */
  compareExpected?: boolean;
  /** Skip until supported. */
  skip?: string;
  metrics?: PerformanceMetrics;
};

declare global {
  interface Window {
    __kite9Ready?: boolean;
    __runFunctionalLayout?: (
      html: string,
      checks?: Partial<LayoutChecks>,
    ) => FunctionalLayoutRun;
  }
}

function suiteFromCaller(): string {
  const stack = new Error().stack ?? "";
  for (const line of stack.split("\n")) {
    const m = line.match(/([^/\\]+)\.spec\.tsx?/);
    if (m?.[1]) return m[1];
  }
  throw new Error(
    "checkLayout: could not infer suite from caller; pass { suite }",
  );
}

function kindFromCaller(): FunctionalKind {
  const stack = new Error().stack ?? "";
  for (const line of stack.split("\n")) {
    const m = line.match(
      /[\\/](display|layout|thorough|performance|grid|routes|directed)[\\/][^/\\]+\.spec\.tsx?/,
    );
    if (m?.[1] && isFunctionalKind(m[1])) return m[1];
  }
  return "grid";
}

function htmlFromJsx(diagram: ComponentChild): string {
  const win = new Window();
  const g = globalThis as typeof globalThis & {
    window: Window;
    document: Document;
  };
  const prevWindow = g.window;
  const prevDocument = g.document;
  g.window = win as unknown as Window;
  g.document = win.document as unknown as Document;
  try {
    const wrap = win.document.createElement("div");
    render(diagram, wrap as unknown as Element);
    const el = wrap.firstElementChild;
    if (!el) throw new Error("checkLayout: JSX did not produce a root element");
    return el.outerHTML;
  } finally {
    g.window = prevWindow;
    g.document = prevDocument;
  }
}

function loadExpected(dir: string, file: string): LayoutData {
  const full = path.isAbsolute(file) ? file : path.join(dir, file);
  if (!existsSync(full)) {
    throw new Error(`checkLayout: expected layout missing: ${full}`);
  }
  return JSON.parse(readFileSync(full, "utf8")) as LayoutData;
}

/**
 * Drop non-baseline fields before equality: optional route `track` labels
 * (compaction ids) and RHD `debug` placement payload.
 */
function stripForExpectedCompare(layout: LayoutData): LayoutData {
  const { debug: _debug, ...rest } = layout;
  if (!rest.routes) return rest;
  const routes: LayoutData["routes"] = {};
  for (const [id, r] of Object.entries(rest.routes)) {
    routes[id] = {
      ...r,
      route: r.route.map((v) => {
        if ("xi" in v && typeof v.xi === "number") {
          return { xi: v.xi };
        }
        return { yi: (v as { yi: number }).yi };
      }),
    };
  }
  return { ...rest, routes };
}

async function runInBrowser(
  page: Page,
  inputHtml: string,
  checks: Partial<LayoutChecks>,
): Promise<FunctionalLayoutRun> {
  await page.goto("/functional");
  await page.waitForFunction(() => window.__kite9Ready === true);
  return page.evaluate(
    ({ html, checks: c }) => {
      const run = window.__runFunctionalLayout;
      if (!run) throw new Error("__runFunctionalLayout missing — boot failed");
      return run(html, c);
    },
    { html: inputHtml, checks },
  );
}

function writeInputOnly(
  paths: ArtifactPaths,
  kind: FunctionalKind,
  suite: string,
  name: string,
  inputHtml: string,
): string {
  const dir = outputsDir(paths, kind, suite, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${name}-input.html`), inputHtml, "utf8");
  return dir;
}

function registerLayoutTest(
  name: string,
  getHtml: () => string,
  options: CheckLayoutOptions,
): void {
  const suite = options.suite ?? suiteFromCaller();
  const kind = options.kind ?? kindFromCaller();
  const compareExpected =
    options.compareExpected ??
    (kind === "display" ||
      kind === "grid" ||
      kind === "routes" ||
      kind === "directed");
  const checks = { ...defaultLayoutChecks(kind), ...options.checks };
  const paths: ArtifactPaths = {
    packageRoot: options.packageRoot,
  };
  const expectedRoot = expectedDir(paths, kind);

  if (options.skip) {
    test.skip(name, () => {
      // kept for traceability
    });
    return;
  }

  test(name, async ({ page }) => {
    let dir: string | undefined;
    let inputHtml = "";
    try {
      inputHtml = getHtml();
      const started = Date.now();
      const run = await runInBrowser(page, inputHtml, checks);
      const layoutData = run.layout;
      dir = writeLayoutArtifacts(
        paths,
        kind,
        suite,
        name,
        inputHtml,
        layoutData,
      );

      if (run.positions) {
        writeFileSync(
          path.join(dir, `${name}-positions.json`),
          `${JSON.stringify(run.positions, null, 2)}\n`,
          "utf8",
        );
      }
      if (run.positionsPngBase64) {
        writeFileSync(
          path.join(dir, `${name}-positions.png`),
          Buffer.from(run.positionsPngBase64, "base64"),
        );
      }
      if (run.compactionPngBase64) {
        writeFileSync(
          path.join(dir, `${name}-compaction.png`),
          Buffer.from(run.compactionPngBase64, "base64"),
        );
      }
      if (run.logText != null) {
        writeFileSync(path.join(dir, `${name}-log.txt`), run.logText, "utf8");
      }

      await page.locator("#mount").screenshot({
        path: path.join(dir, `${name}.png`),
      });

      const metrics: PerformanceMetrics | undefined =
        kind === "performance"
          ? { totalMs: Date.now() - started, ...options.metrics }
          : options.metrics;

      if (run.checkError) {
        throw new Error(run.checkError);
      }

      if (compareExpected) {
        const expectedFile = path.join(expectedRoot, `${name}.json`);
        if (!existsSync(expectedFile)) {
          throw new Error(
            `No expected layout for ${name} — Accept from http://127.0.0.1:5174/results/ (pnpm --filter @kite9/preview start) or add test/functional/${kind}/expected/${name}.json`,
          );
        }
        expect(stripForExpectedCompare(layoutData)).toEqual(
          stripForExpectedCompare(loadExpected(expectedRoot, `${name}.json`)),
        );
      }
      writeTestResult(dir, kind, suite, name, "passed", undefined, metrics);
    } catch (e) {
      const failDir =
        dir ??
        (inputHtml
          ? writeInputOnly(paths, kind, suite, name, inputHtml)
          : outputsDir(paths, kind, suite, name));
      writeTestResult(
        failDir,
        kind,
        suite,
        name,
        "failed",
        e instanceof Error ? e.message : String(e),
        options.metrics,
      );
      throw e;
    }
  });
}

/**
 * Register a Playwright `test` that lays out JSX `diagram` in Chromium.
 */
export function checkLayout(
  name: string,
  diagram: ComponentChild,
  options: CheckLayoutOptions,
): void {
  registerLayoutTest(name, () => htmlFromJsx(diagram), options);
}

/**
 * Same as {@link checkLayout} but with a pre-built light-DOM HTML fragment.
 */
export function checkLayoutHtml(
  name: string,
  inputHtml: string,
  options: CheckLayoutOptions,
): void {
  registerLayoutTest(name, () => inputHtml, options);
}
