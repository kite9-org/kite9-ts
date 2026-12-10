import type { LayoutData, PlacementDebug } from "@kite9/model";

export type { PlacementDebug };

/** Result of a Chromium functional layout run (`__runFunctionalLayout`). */
export type FunctionalLayoutRun = {
  layout: LayoutData;
  /** From {@link LayoutData.debug} after layout (+ routes). */
  positions?: PlacementDebug;
  /** PNG base64 (no data: prefix) — optional debug (layout engine). */
  positionsPngBase64?: string;
  /** PNG base64 (no data: prefix) — optional debug (layout engine). */
  compactionPngBase64?: string;
  /** RHD log captured while this run was laid out. */
  logText?: string;
  /**
   * Layout completed but a constraint check failed.
   * Artifacts should still be written; the Playwright test then fails with this message.
   */
  checkError?: string;
};
