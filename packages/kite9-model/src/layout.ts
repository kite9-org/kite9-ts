/** Layout snapshot types (grid tracks, element placements, link routes). */

import type { Direction } from "./position/Direction.js";

export type Size = { w: number; h: number };

export type Point2D = { x: number; y: number };

/** CSS-box insets (`margin-top` / …) outside the content `size`. */
export type BoxInsets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/** Cell occupied by a rectangular after RHD. Pixel size lives on {@link RectangularConnectedSize}. */
export type RectangularConnectedLayoutPlacement = {
  id: string;
  col: number;
  row: number;
  colEnd?: number;
  rowEnd?: number;
};

/** Authored or measured box for a rectangular, filled by templating after placement. */
export type RectangularConnectedSize = {
  id: string;
  size?: Size;
  margin?: BoxInsets;
};

export type PortOrHubLayoutPlacement = {
  id: string; // for hubs (default ports that aren't declared in the template) an id is generated
  onId: string; // the ID of the element that this port is on
  edge: Direction;
  along: number;
  type: "pixels" | "percentage";
};

/** Where an element sits after layout — content cell, edge track, or host-side anchor. */
export type LayoutPlacement =
  | RectangularConnectedLayoutPlacement
  | PortOrHubLayoutPlacement;

/**
 * Target a single grid track. Paint moves perpendicular onto it from the
 * current point (hub or previous vertex).
 * - `{ xi }` — column index ∈ `0..colSizes.length-1` (paint at **column centre**),
 *   or `colSizes.length` for the rightmost edge
 * - `{ yi }` — row index ∈ `0..rowSizes.length-1` (paint at **row centre**),
 *   or `rowSizes.length` for the bottom edge
 * - `{ track }` — optional debug label matching compaction PNG ids (`v3`, `h2s:one.u`)
 */
export type GridVertex =
  | { xi: number; yi?: never; track?: string }
  | { yi: number; xi?: never; track?: string };

/**
 * Connection route in diagram pixel space (orthogonal polyline).
 * Prefer compaction RI waypoints remapped into the painted grid.
 */
export type RouteLayout = {
  startId: string; // port or hub id
  endId: string; // port or hub id
  /** Paint corner radius in px; consumers may default when omitted. */
  cornerRadius?: number;
  route: GridVertex[];
};

/** Content-cell counts from RHD. Pixel tracks live on {@link GridSize}. */
export type GridLayout = {
  contentCols: number;
  contentRows: number;
};

/** Pixel tracks and floors. Filled by templating after placement. */
export type GridSize = {
  contentColSizes: number[];
  contentRowSizes: number[];
  colSizes: number[];
  rowSizes: number[];
  minWidth?: number;
  minHeight?: number;
  /** Floor for a content column when no occupant is larger (px). */
  minCol: number;
  /** Floor for a content row when no occupant is larger (px). */
  minRow: number;
};

/**
 * Layout and/or routes marked this connection contradicting.
 * `rendered` is whether it is still drawn.
 */
export type ConnectionContradiction = {
  rendered: boolean;
};

/**
 * One leaf’s cell in the ordered-layer grid (debug / positions view).
 * Coordinates are 0-based layer indices (`unit: "layer"`).
 */
export type PlacementLeaf = {
  /** Label drawn on the positions PNG (`g3(A-und)`). */
  label: string;
  groupNumber: number;
  /** Temporary hub id when present (`A-und`). */
  connectedId: string | null;
  /** Paint element id (`A`). */
  containerId: string | null;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
};

/** Ordered or unordered leaf labels in one H or V layer. */
export type PlacementLayer = {
  index: number;
  labels: string[];
};

/** One compound group’s directed layout decision (LEFT/RIGHT or UP/DOWN). */
export type PlacementCompoundLayout = {
  groupNumber: number;
  layout: string | null;
  layoutPurpose: string | null;
  layoutRequired: boolean;
  position: string;
  a: number;
  b: number;
  aLabel: string;
  bLabel: string;
};

/** One scored polarity considered for a layer decision. */
export type PlacementLayerOption = {
  layout: string;
  /** LayoutEvaluator crossing cost (lower is better). */
  score: number;
  /** Same as score when evaluated; omitted when skipped. */
  exitScore?: number;
  /** True when ranks(A) ∩ ranks(B) was empty for this axis. */
  skipped?: boolean;
};

/** Which compound child owns a score-matrix interior row. */
export type PlacementMatrixSide = "a" | "b";

/**
 * One row of a layer score matrix (Above / interior position / Below).
 * `links` aligns with {@link PlacementScoreMatrix.keys}.
 */
export type PlacementMatrixRow = {
  key: "above" | "below" | string;
  /** Display label for the Pos column (`Above` / `Below` / `0` / …). */
  label: string;
  /** Contents cell (`Above` / `V0: g0(…)` / …). */
  contents: string;
  /** Compound side for row colour; null for Above/Below. */
  side: PlacementMatrixSide | null;
  /** Undirected `numberOfLinks` from this row to each key (diagonal 0). */
  links: number[];
};

/**
 * Link-count matrix used to score A-before-B vs B-before-A on one axis.
 * `keys` order is edge-lo, interior `"0"`…, edge-hi: V uses `above`/`below`
 * (UI `A`/`B`); H uses `left`/`right` (UI `L`/`R`).
 */
export type PlacementScoreMatrix = {
  keys: string[];
  rows: PlacementMatrixRow[];
};

/**
 * One leaf’s live rank after a layout decision.
 * `x` / `y` are the H / V layer positions at that moment.
 */
export type PlacementDecisionLeafPos = {
  groupNumber: number;
  x: number;
  y: number;
};

/** One before-edge a placement decision tried to add on its axis. */
export type PlacementConstraintAttempt = {
  /** Unordered layer index that must come first. */
  from: number;
  /** Unordered layer index that must come after `from`. */
  to: number;
  /** True when this decision newly inserted the edge. False when it would cycle. */
  applied: boolean;
};

/**
 * One polarity choice made during queue-driven layer placement, in order.
 * Option scores are LayoutEvaluator crossing costs (lower better).
 */
export type PlacementLayerDecision = {
  /** 0-based chronology (prescribed phase then queue order). */
  order: number;
  groupNumber: number;
  axis: "H" | "V";
  /**
   * Merge plane of the compound (`X_FIRST_MERGE`, `Y_FIRST_MERGE`,
   * `UNDIRECTED`). Omitted on older snapshots.
   */
  mergePlane?: string | null;
  /** Chosen LEFT|RIGHT|UP|DOWN. */
  chosen: string;
  /**
   * Distinct glyph/container IDs on compound side A (alphabetical).
   * From each leaf’s owning rectangular (`leafContainer`).
   */
  sideA: string[];
  /** Distinct glyph/container IDs on compound side B (alphabetical). */
  sideB: string[];
  /**
   * Leaf labels this decision constrains on side A (`g0(A--dl1)`), sorted by
   * group number. `PERP_LINKED` lists only the cross-axis endpoints.
   * Omitted on older snapshots.
   */
  leavesA?: string[];
  /** Leaf labels this decision constrains on side B. */
  leavesB?: string[];
  /** Attempted polarities in try order (up to four when layout is open). */
  options: PlacementLayerOption[];
  /** Horizontal-axis score matrix when that axis has A/B layer content. */
  hMatrix?: PlacementScoreMatrix | null;
  /** Vertical-axis score matrix when that axis has A/B layer content. */
  vMatrix?: PlacementScoreMatrix | null;
  layoutPurpose: string | null;
  /**
   * Merge-option priority that created this compound (`null` if unknown /
   * built without a merge option). Decade ladder + container ±0/1/2.
   */
  mergePriority?: number | null;
  /**
   * {@link NetworkedItem} size — links into already-completed groups when
   * polled from MostNetworkedFirst. Null for phase-1 prescribed decisions.
   */
  networkSize: number | null;
  /** Compound/leaf size used as the queue's secondary priority key. */
  groupSize: number;
  /**
   * Leaves of A∪B that still share a live (h,v) cell with the other side,
   * counted before applying this polarity.
   */
  leafOverlap: number;
  /**
   * Distinct unordered-H ranks (columns) where both A and B have at least one
   * leaf, counted before applying this polarity.
   */
  columnOverlap: number;
  /**
   * True when layout constraints were not applied for this decision.
   */
  layoutSkipped?: boolean;
  /**
   * Why apply was skipped. `no-leaf-overlap` when the sides share no live
   * cell; from CONTAINER_BOUNDS that skip is lifted when the trial reduces
   * sibling container overlaps. `worse-container-overlap` when a
   * CONTAINER_BOUNDS or CONTAINER_ORDERING trial adds or increases those
   * overlaps.
   */
  layoutSkipReason?: "no-leaf-overlap" | "worse-container-overlap";
  /**
   * Before this decision: every required A-layer already sits strictly before
   * the matching B-layer on the decision axis (B before A for LEFT/UP).
   * Measured on the same layer pairs `applyLayout` would constrain.
   */
  existingOrderCorrect?: boolean;
  /**
   * Before this decision: at least one required before-edge would cycle with
   * constraints already on the layer graph. Omitted for `LAYERS`.
   */
  inducesCycle?: boolean;
  /**
   * Unordered layer indices on each cycle a required before-edge would close.
   * Each list walks the existing path and returns to the first layer.
   * Empty when {@link inducesCycle} is false. Indices are on {@link axis}.
   */
  cycleLayers?: number[][];
  /**
   * Newly added before-edges for this decision, including container lift.
   * Each pair is `[fromLayer, toLayer]` on {@link axis}, using the same
   * 0-based unordered layer indices as the positions tables.
   * Edges that were already present, or skipped because they would cycle,
   * are omitted.
   */
  addedConstraints?: [number, number][];
  /**
   * Before-edges this decision tried to add, including container lift.
   * Already-present edges are omitted. `applied` is false when the edge
   * would cycle. Indices are 0-based unordered layers on {@link axis}.
   */
  constraintAttempts?: PlacementConstraintAttempt[];
  /** Shared-rank cut: min(shared), max(shared)+1 when not skipped. */
  rankStart?: number | null;
  rankEnd?: number | null;
  /**
   * Purpose-specific container membership: BOUNDS sides are disjoint,
   * ORDERING ends share the same containers. Omitted for LAYERS and
   * LAYER_ORDERING.
   */
  containerMembershipOk?: boolean;
  /** Short membership result, e.g. `different containers` / `same containers`. */
  containerMembership?: string;
  /**
   * True when sibling container boxes overlap after this decision.
   * Recorded only for CONTAINER_BOUNDS and CONTAINER_ORDERING.
   */
  siblingOverlap?: boolean;
  /** Overlapping sibling container ids, and foreign leaf labels when known. */
  siblingOverlapIds?: string[];
  /**
   * Sibling container pairs whose boxes overlapped before this decision.
   * Recorded only for CONTAINER_BOUNDS and CONTAINER_ORDERING.
   */
  siblingOverlapsBefore?: PlacementSiblingOverlap[];
  /**
   * Sibling container pairs after applying the chosen direction. When the
   * container check rolls that apply back, this is still the trial result.
   * Recorded only for CONTAINER_BOUNDS and CONTAINER_ORDERING.
   */
  siblingOverlapsAfter?: PlacementSiblingOverlap[];
  /** True for a CONTAINER_BOUNDS sibling-separation repair row. */
  containerRepair?: boolean;
  /** Repair outcome: `repaired` or `overlap remains`. */
  repairOutcome?: string;
  /**
   * Leaf ranks after this decision, including a skip that left the layers
   * unchanged. Omitted on older snapshots.
   */
  leafPositions?: PlacementDecisionLeafPos[];
};

/** Live rank box of the leaves inside one container. */
export type PlacementContainerBox = {
  id: string;
  parentId: string | null;
  minH: number;
  maxH: number;
  minV: number;
  maxV: number;
};

/** One overlapping sibling-container pair after placement. */
export type PlacementSiblingOverlap = {
  a: string;
  b: string;
  parentId: string | null;
};

/**
 * RHD placement debug: unit-square leaves, ordered/unordered layers, and
 * directed layout tables. Set on {@link LayoutData.debug} by `@kite9/layout`
 * (carried through `@kite9/routes`); preview only displays it. Omitted from
 * expected baselines.
 */
export type PlacementDebug = {
  /** Leaves use ordered-layer cell coordinates (col/row indices). */
  unit: "layer";
  leaves: PlacementLeaf[];
  /**
   * Same sets as {@link unorderedHorizontalLayers}, sorted left→right by
   * compound LEFT/RIGHT. Leaf cells use compound axis layers for cols.
   */
  orderedHorizontalLayers: PlacementLayer[];
  /**
   * Same sets as {@link unorderedVerticalLayers}, sorted top→bottom by
   * compound UP/DOWN. Leaf cells use compound axis layers for rows.
   */
  orderedVerticalLayers: PlacementLayer[];
  /**
   * Indented compound-group tree after grouping / createLayers, before
   * polarity placement (same format as the `NGA ` log).
   */
  layoutBeforeLog: string;
  /**
   * Indented compound-group tree after placement (same lines as the `NGA `
   * log from `layoutRhd` / `formatGroupTree`).
   */
  layoutResultLog: string;
  /** Compounds with layout LEFT or RIGHT. */
  leftRightLayouts: PlacementCompoundLayout[];
  /** Compounds with layout UP or DOWN. */
  upDownLayouts: PlacementCompoundLayout[];
  /** Unordered leaf sets connected by UP/DOWN links (perpendicular axis). */
  unorderedHorizontalLayers: PlacementLayer[];
  /** Unordered leaf sets connected by LEFT/RIGHT links (perpendicular axis). */
  unorderedVerticalLayers: PlacementLayer[];
  /** Polarity decisions in purpose order, then queue order within a purpose. */
  layerDecisions: PlacementLayerDecision[];
  /** Container boxes after placement. */
  containerBoxes?: PlacementContainerBox[];
  /** Sibling container pairs whose boxes still overlap after placement. */
  siblingOverlaps?: PlacementSiblingOverlap[];
};

/**
 * Position snapshot from RHD, plus optional sizing (templating) and routes.
 * `contradictions` is always present; an empty record means every connection
 * was consistent. Written by `@kite9/layout` then merged by `@kite9/routes`.
 */
export type LayoutData = {
  grid: GridLayout;
  placements: LayoutPlacement[];
  sizing?: {
    grid: GridSize;
    elements: RectangularConnectedSize[];
  };
  contradictions: Record<string, ConnectionContradiction>;
  /** Omitted until `@kite9/routes` writes them. */
  routes?: Record<string, RouteLayout>;
  /** RHD placement layers / leaves — not part of expected baselines. */
  debug?: PlacementDebug;
};
