/** Node-side artifact writers for Playwright functional runs. */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LayoutData } from "@kite9/model";
import { renderToString } from "preact-render-to-string";

export type ArtifactPaths = {
  /** Package root that owns `outputs/` and `test/functional/{kind}/`. */
  packageRoot: string;
};

/** Always `outputs/{kind}/{suite}/{name}/`. */
export function outputsDir(
  paths: ArtifactPaths,
  kind: string,
  suite: string,
  name: string,
): string {
  return path.join(paths.packageRoot, "outputs", kind, suite, name);
}

/** Baselines live in `test/functional/{kind}/expected/{name}.json`. */
export function expectedDir(
  paths: ArtifactPaths,
  kind: string,
): string {
  return path.join(
    paths.packageRoot,
    "test/functional",
    kind,
    "expected",
  );
}

/**
 * Browser viewer: actual + expected side by side when a baseline exists.
 * `layoutJsonUrl` should be a Vite-resolvable path when the HTML is served
 * outside the Vite root (e.g. `/@fs/.../name-layout.json`).
 */
export type BuildViewHtmlOpts = {
  layoutJsonUrl?: string;
  /** Suite folder — enables Accept & next on the preview server. */
  suite?: string;
  /**
   * When false, this kind/test does not compare layout JSON baselines
   * (no Accept, no Expected panel).
   */
  compareExpected?: boolean;
  /** When false, hide the Accept button (baseline already matches). */
  canAccept?: boolean;
  /**
   * Positions viewer URL when the PNG exists.
   * Pass `null` to omit the link (PNG missing).
   */
  positionsViewUrl?: string | null;
};

const VIEW_DIR = path.dirname(fileURLToPath(import.meta.url));

const VIEW_CSS = readFileSync(path.join(VIEW_DIR, "view.css"), "utf8");

/** Absolute Vite `/@fs` URL — results middleware skips transformIndexHtml. */
const VIEW_BOOT_FS = `/@fs${path
  .resolve(VIEW_DIR, "view-boot.ts")
  .split(path.sep)
  .join("/")}`;

type ViewPageProps = {
  name: string;
  kind: string;
  inputHtml: string;
  layoutJsonUrl: string;
  expectedUrl: string;
  sourceUrl?: string;
  positionsViewUrl?: string;
  suite?: string;
  compareExpected: boolean;
  canAccept: boolean;
  resultsUrl: string;
};

/** Short entry script; logic lives in {@link ./view-boot.ts}. */
function viewEntryScript(props: {
  layoutJsonUrl: string;
  expectedUrl: string;
  resultsUrl: string;
  compareExpected: boolean;
  sourceUrl?: string;
}): string {
  const config = {
    expectedUrl: props.expectedUrl,
    resultsUrl: props.resultsUrl,
    compareExpected: props.compareExpected,
    ...(props.sourceUrl ? { sourceUrl: props.sourceUrl } : {}),
  };
  // fetch + /@fs: preview results HTML is served without transformIndexHtml
  // (avoids html-proxy MIME errors), so bare imports never reach Vite resolve.
  return `
const actualLayout = await fetch(${JSON.stringify(props.layoutJsonUrl)}).then(async (r) => {
  if (!r.ok) throw new Error("Failed to load layout JSON: " + r.status);
  return r.json();
});
const { bootCompareView } = await import(${JSON.stringify(VIEW_BOOT_FS)});
await bootCompareView(actualLayout, ${JSON.stringify(config)});
`;
}

function AcceptBar(props: {
  kind: string;
  suite: string;
  name: string;
  compareExpected: boolean;
  canAccept: boolean;
  positionsViewUrl?: string;
}) {
  const navAttrs = {
    "data-kind": props.kind,
    "data-suite": props.suite,
    "data-name": props.name,
  };
  return (
    <div class="actions">
      {props.compareExpected ? (
        props.canAccept ? (
          <button type="button" class="accept-next" id="accept-next" {...navAttrs}>
            Accept & next
          </button>
        ) : (
          <span class="accept-done">Baseline matches actual</span>
        )
      ) : null}
      <button type="button" class="skip-next" id="skip-next" {...navAttrs}>
        Next
      </button>
      <button
        type="button"
        class="toggle-grid"
        id="toggle-grid"
        aria-pressed="false"
        title="Show layout track lines"
      >
        Grid
      </button>
      {props.positionsViewUrl ? (
        <a class="artifact-link" href={props.positionsViewUrl}>
          Positions
        </a>
      ) : null}
      <span class="accept-status" id="accept-status" hidden />
    </div>
  );
}

function ViewPage(props: ViewPageProps) {
  const mount = { __html: props.inputHtml };
  return (
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{props.name}</title>
        <style dangerouslySetInnerHTML={{ __html: VIEW_CSS }} />
      </head>
      <body>
        <a class="back" href={`/results/?kind=${props.kind}`}>
          ← all results
        </a>
        <h1>{props.name}</h1>
        {props.suite ? (
          <AcceptBar
            kind={props.kind}
            suite={props.suite}
            name={props.name}
            compareExpected={props.compareExpected}
            canAccept={props.canAccept}
            positionsViewUrl={props.positionsViewUrl}
          />
        ) : null}
        <div class="workspace">
          <div class="diagrams">
            <section class="panel actual">
              <h2>Actual</h2>
              <div class="mount" id="mount-actual" dangerouslySetInnerHTML={mount} />
            </section>
            {props.compareExpected ? (
              <section class="panel expected" id="expected-panel">
                <h2>Expected</h2>
                <div
                  class="mount"
                  id="mount-expected"
                  dangerouslySetInnerHTML={mount}
                />
                <p class="expected-missing" id="expected-missing" hidden>
                  No expected baseline yet.
                </p>
              </section>
            ) : null}
          </div>
          <div class="side">
            <section class="panel source" id="source-panel" hidden>
              <h2>Source</h2>
              <pre class="source-pre" id="source-pre" />
            </section>
            <section class="panel layout-json" id="layout-json-panel">
              <h2>Layout JSON</h2>
              <pre class="source-pre" id="layout-json-pre" />
            </section>
          </div>
        </div>
        <script
          type="module"
          dangerouslySetInnerHTML={{
            __html: viewEntryScript({
              layoutJsonUrl: props.layoutJsonUrl,
              expectedUrl: props.expectedUrl,
              resultsUrl: props.resultsUrl,
              compareExpected: props.compareExpected,
              sourceUrl: props.sourceUrl,
            }),
          }}
        />
      </body>
    </html>
  );
}

export function buildViewHtml(
  name: string,
  inputHtml: string,
  kind: string,
  layoutJsonUrlOrOpts: string | BuildViewHtmlOpts = `./${name}-layout.json`,
): string {
  const opts: BuildViewHtmlOpts =
    typeof layoutJsonUrlOrOpts === "string"
      ? { layoutJsonUrl: layoutJsonUrlOrOpts }
      : layoutJsonUrlOrOpts;
  const layoutJsonUrl = opts.layoutJsonUrl ?? `./${name}-layout.json`;
  const suite = opts.suite;
  const compareExpected = opts.compareExpected !== false;
  const canAccept = compareExpected && opts.canAccept !== false && !!suite;
  const sourceUrl = suite ? `/source/${kind}/${suite}/${name}` : undefined;
  const positionsViewUrl =
    opts.positionsViewUrl === null
      ? undefined
      : (opts.positionsViewUrl ??
        (suite ? `/positions-view/${kind}/${suite}/${name}` : undefined));
  return (
    "<!doctype html>\n" +
    renderToString(
      <ViewPage
        name={name}
        kind={kind}
        inputHtml={inputHtml}
        layoutJsonUrl={layoutJsonUrl}
        expectedUrl={`/expected/${kind}/${name}`}
        sourceUrl={sourceUrl}
        positionsViewUrl={positionsViewUrl}
        suite={suite}
        compareExpected={compareExpected}
        canAccept={canAccept}
        resultsUrl={`/results/?kind=${kind}`}
      />,
    )
  );
}

export function writeLayoutArtifacts(
  paths: ArtifactPaths,
  kind: string,
  suite: string,
  name: string,
  inputHtml: string,
  layoutData: LayoutData,
  opts: { compareExpected?: boolean } = {},
): string {
  const dir = outputsDir(paths, kind, suite, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${name}-input.html`), inputHtml, "utf8");
  writeFileSync(
    path.join(dir, `${name}-layout.json`),
    `${JSON.stringify(layoutData, null, 2)}\n`,
    "utf8",
  );
  writeFileSync(
    path.join(dir, `${name}.html`),
    buildViewHtml(name, inputHtml, kind, {
      layoutJsonUrl: `./${name}-layout.json`,
      suite,
      compareExpected: opts.compareExpected,
    }),
    "utf8",
  );
  return dir;
}
