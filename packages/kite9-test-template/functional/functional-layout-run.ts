import type { LayoutData } from "@kite9/model";

/** Unit-square RHD leaf placements (same walk as the positions PNG). */
export type PositionsData = {
  unit: "square";
  leaves: Array<{
    label: string;
    groupNumber: number;
    connectedId: string | null;
    containerId: string | null;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  }>;
};

/** Result of a Chromium functional layout run (`__runFunctionalLayout`). */
export type FunctionalLayoutRun = {
  layout: LayoutData;
  /** RHD leaf positions JSON — optional debug (layout engine). */
  positions?: PositionsData;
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
