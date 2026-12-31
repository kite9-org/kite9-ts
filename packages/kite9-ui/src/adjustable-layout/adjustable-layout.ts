/** Mutable layout — resize, margins, and future edit constraints. */

import type {
  BoxInsets,
  GridLayout,
  GridSize,
  GridVertex,
  LayoutData,
  LayoutPlacement,
  Point2D,
  RectangularConnectedSize,
  RouteLayout,
  Size,
} from "@kite9/model";
import {
  DEFAULT_CORNER_RADIUS,
  contentColSpan,
  contentRowSpan,
  hubAnchorPoint,
  orthogonalPathD,
  resolveRouteToPoints,
  vertexPoint as gridVertexPoint,
  verticesToPoints,
} from "./route-path.js";

/** Legacy route shape when routes used grid-edge vertices. */
type LegacyRoute = {
  points?: Point2D[];
  vertices?: GridVertex[];
  cornerRadius?: number;
  labels?: Record<string, Point2D>;
};

/** Internal paint shape: pixel polyline (+ optional labels). */
type PaintRoute = {
  points: Point2D[];
  cornerRadius?: number;
  labels: Record<string, Point2D>;
  startId?: string;
  endId?: string;
  /** Single-axis track targets — kept so paint can rematerialize after measure. */
  vertices?: GridVertex[];
};

/**
 * Prefer model `route: GridVertex[]`; also accept legacy `points` / `vertices`.
 * Initial points use cell-based hub anchors; {@link AdjustableLayout.rematerializeRoutes}
 * replaces them with painted-host anchors after DOM layout.
 */
function normalizeRoutes(
  grid: GridSize,
  routes: Record<string, RouteLayout | LegacyRoute>,
  placements: Record<string, LayoutPlacement>,
  marginFor: (hostId: string) => BoxInsets | undefined,
): Record<string, PaintRoute> {
  const out: Record<string, PaintRoute> = {};
  for (const [id, raw] of Object.entries(routes)) {
    const model = raw as RouteLayout;
    if (model.route && model.route.length >= 1) {
      const start =
        hubAnchorPoint(grid, placements, model.startId, marginFor) ?? {
          x: 0,
          y: 0,
        };
      const end =
        hubAnchorPoint(grid, placements, model.endId, marginFor) ?? {
          ...start,
        };
      const startPl = placements[model.startId];
      const endPl = placements[model.endId];
      out[id] = {
        points: resolveRouteToPoints(grid, model.route, start, end, {
          startEdge:
            startPl && "edge" in startPl ? startPl.edge : undefined,
          endEdge: endPl && "edge" in endPl ? endPl.edge : undefined,
        }),
        ...(model.cornerRadius !== undefined
          ? { cornerRadius: model.cornerRadius }
          : {}),
        labels: {},
        startId: model.startId,
        endId: model.endId,
        vertices: model.route,
      };
      continue;
    }
    const route = raw as LegacyRoute;
    if (route.points && route.points.length >= 2) {
      out[id] = {
        points: route.points,
        ...(route.cornerRadius !== undefined
          ? { cornerRadius: route.cornerRadius }
          : {}),
        labels: route.labels ?? {},
      };
      continue;
    }
    if (route.vertices && route.vertices.length >= 1) {
      out[id] = {
        points: verticesToPoints(grid, route.vertices),
        ...(route.cornerRadius !== undefined
          ? { cornerRadius: route.cornerRadius }
          : {}),
        labels: route.labels ?? {},
        vertices: route.vertices,
      };
      continue;
    }
  }
  return out;
}

type CellPlacement = Extract<LayoutPlacement, { col: number; row: number }>;

function isCellPlacement(p: LayoutPlacement): p is CellPlacement {
  return "col" in p && "row" in p;
}

/** Normalize LayoutData.placements (array) into an id→placement map for editing. */
function placementsToMap(
  placements: LayoutData["placements"],
): Record<string, LayoutPlacement> {
  const out: Record<string, LayoutPlacement> = {};
  for (const p of placements) out[p.id] = p;
  return out;
}

function mapToPlacements(
  map: Record<string, LayoutPlacement>,
): LayoutPlacement[] {
  return Object.values(map);
}

type LegacyPlacement = LayoutPlacement & { size?: Size; margin?: BoxInsets };
type LegacyGrid = GridLayout &
  Partial<GridSize> & {
    gutter?: number;
  };

/**
 * Paint snapshots written before sizing was split still carry track pixels
 * and element size on `grid` / `placements`. Lift those so the results view
 * can paint an unaccepted baseline.
 */
function withSizing(data: LayoutData): LayoutData {
  if (data.sizing) {
    return { ...data, contradictions: data.contradictions ?? {} };
  }
  const grid = data.grid as LegacyGrid;
  const placements = data.placements as LegacyPlacement[];
  const elements: RectangularConnectedSize[] = [];
  const positioned: LayoutPlacement[] = [];
  for (const p of placements) {
    if ("col" in p && (p.size || p.margin)) {
      elements.push({
        id: p.id,
        ...(p.size ? { size: p.size } : {}),
        ...(p.margin ? { margin: p.margin } : {}),
      });
    }
    if ("col" in p) {
      const { size: _size, margin: _margin, ...cell } = p;
      positioned.push(cell);
    } else {
      positioned.push(p);
    }
  }
  const colSizes = grid.colSizes ?? [];
  const rowSizes = grid.rowSizes ?? [];
  return {
    grid: {
      contentCols: grid.contentCols,
      contentRows: grid.contentRows,
    },
    placements: positioned,
    sizing: {
      grid: {
        contentColSizes: grid.contentColSizes ?? [...colSizes],
        contentRowSizes: grid.contentRowSizes ?? [...rowSizes],
        colSizes,
        rowSizes,
        minCol: grid.minCol ?? 40,
        minRow: grid.minRow ?? 40,
        ...(grid.minWidth != null ? { minWidth: grid.minWidth } : {}),
        ...(grid.minHeight != null ? { minHeight: grid.minHeight } : {}),
      },
      elements,
    },
    contradictions: data.contradictions ?? {},
    ...(data.routes ? { routes: data.routes } : {}),
  };
}

function colSpan(p: CellPlacement): { start: number; end: number; count: number } {
  const start = p.col;
  const end = p.colEnd ?? p.col;
  return { start, end, count: end - start + 1 };
}

function rowSpan(p: CellPlacement): { start: number; end: number; count: number } {
  const start = p.row;
  const end = p.rowEnd ?? p.row;
  return { start, end, count: end - start + 1 };
}

function syncPhysicalContentTracks(grid: GridSize): void {
  for (let c = 0; c < grid.contentColSizes.length; c++) {
    syncContentAxis(
      grid.colSizes,
      contentColSpan(grid, c + 1),
      grid.contentColSizes[c]!,
    );
  }
  for (let r = 0; r < grid.contentRowSizes.length; r++) {
    syncContentAxis(
      grid.rowSizes,
      contentRowSpan(grid, r + 1),
      grid.contentRowSizes[r]!,
    );
  }
}

/** Write logical content size into one or more physical tracks (preserve mid-lane zeros). */
function syncContentAxis(
  sizes: number[],
  span: { start: number; count: number },
  total: number,
): void {
  const { start, count } = span;
  if (start < 0 || start >= sizes.length) return;
  if (count <= 1) {
    sizes[start] = total;
    return;
  }
  let sum = 0;
  let flex = 0;
  for (let i = 0; i < count; i++) {
    const s = sizes[start + i] ?? 0;
    sum += s;
    if (s > 0) flex += s;
  }
  if (flex <= 0) {
    sizes[start] = total;
    return;
  }
  const scale = total / flex;
  let written = 0;
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx >= sizes.length) break;
    if (i === count - 1) {
      sizes[idx] = Math.max(0, total - written);
    } else if ((sizes[idx] ?? 0) > 0) {
      const next = sizes[idx]! * scale;
      sizes[idx] = next;
      written += next;
    }
  }
  void sum;
}

/**
 * Editable view of {@link LayoutData}. Deep-clones on construction so
 * fixture imports stay immutable.
 */
export class AdjustableLayout {
  grid: GridLayout;
  sizing: NonNullable<LayoutData["sizing"]>;
  contradictions: LayoutData["contradictions"];
  /** Mutable id→placement map (serialized back to an array in {@link toJSON}). */
  placements: Record<string, LayoutPlacement>;
  /** Pixel polylines for paint (from GridVertex routes or legacy points). */
  routes: Record<string, PaintRoute>;
  /** Original model routes (preserved on round-trip). */
  private modelRoutes: Record<string, RouteLayout>;

  private constructor(data: LayoutData) {
    const ready = withSizing(data);
    if (!ready.sizing) {
      throw new Error("AdjustableLayout requires LayoutData.sizing");
    }
    this.grid = ready.grid;
    this.sizing = ready.sizing;
    this.contradictions = ready.contradictions;
    this.placements = placementsToMap(ready.placements);
    this.modelRoutes = data.routes ?? {};
    this.routes = normalizeRoutes(
      this.sizing.grid,
      data.routes ?? {},
      this.placements,
      (id) => this.marginOf(id),
    );
  }

  /** Deep-clone `data` into a mutable session layout. */
  static from(data: LayoutData): AdjustableLayout {
    const cloned = JSON.parse(JSON.stringify(data)) as LayoutData;
    return new AdjustableLayout(cloned);
  }

  clone(): AdjustableLayout {
    return AdjustableLayout.from(this.toJSON());
  }

  toJSON(): LayoutData {
    return JSON.parse(
      JSON.stringify({
        grid: this.grid,
        placements: mapToPlacements(this.placements),
        sizing: this.sizing,
        contradictions: this.contradictions,
        ...(Object.keys(this.modelRoutes).length > 0
          ? { routes: this.modelRoutes }
          : {}),
      }),
    ) as LayoutData;
  }

  static occupiedSize(p: { size?: Size; margin?: BoxInsets }): Size {
    const s = p.size ?? { w: 0, h: 0 };
    const m = p.margin;
    if (!m) return { ...s };
    return {
      w: s.w + m.left + m.right,
      h: s.h + m.top + m.bottom,
    };
  }

  resizeElement(id: string, size: Size): boolean {
    const placement = this.placements[id];
    if (!placement || !isCellPlacement(placement)) return false;
    this.ensureElement(id).size = { ...size };
    this.recomputeTracksForPlacement(placement);
    return true;
  }

  setMargin(id: string, margin: BoxInsets): boolean {
    const placement = this.placements[id];
    if (!placement || !isCellPlacement(placement)) return false;
    this.ensureElement(id).margin = { ...margin };
    this.recomputeTracksForPlacement(placement);
    return true;
  }

  clearMargin(id: string): boolean {
    const placement = this.placements[id];
    if (!placement || !isCellPlacement(placement)) return false;
    const el = this.elementOf(id);
    if (el) delete el.margin;
    this.recomputeTracksForPlacement(placement);
    return true;
  }

  /**
   * Ensure placement size is at least `min` (does not shrink). Alias of
   * {@link growToAtLeast} — used by ancestor-fit during nested resize.
   */
  growToFit(id: string, min: Size): boolean {
    return this.growToAtLeast(id, min);
  }

  /** Ensure placement size is at least `min` (does not shrink). */
  growToAtLeast(id: string, min: Size): boolean {
    const placement = this.placements[id];
    if (!placement || !isCellPlacement(placement)) return false;
    const cur = this.elementOf(id)?.size ?? { w: 0, h: 0 };
    const next = {
      w: Math.max(cur.w, min.w),
      h: Math.max(cur.h, min.h),
    };
    if (this.elementOf(id)?.size && next.w === cur.w && next.h === cur.h) {
      return true;
    }
    return this.resizeElement(id, next);
  }

  /** Recompute tracks for the cell placement with `id`. */
  recomputeTracks(id: string): boolean {
    const placement = this.placements[id];
    if (!placement || !isCellPlacement(placement)) return false;
    this.recomputeTracksForPlacement(placement);
    return true;
  }

  /** Pixel position of a grid-edge vertex under current track sizes. */
  vertexPoint(v: GridVertex): Point2D {
    return gridVertexPoint(this.sizing.grid, v);
  }

  /** Orthogonal polyline for a route id (empty if missing / too short). */
  routePolyline(id: string): Point2D[] {
    const route = this.routes[id];
    if (!route?.points?.length) return [];
    return route.points;
  }

  /**
   * SVG path `d` for a route, with corner radius from the route or `radius`.
   * Returns null when the route has fewer than two points.
   */
  routePathD(id: string, radius?: number): string | null {
    const route = this.routes[id];
    if (!route?.points || route.points.length < 2) return null;
    const r = radius ?? route.cornerRadius ?? DEFAULT_CORNER_RADIUS;
    return orthogonalPathD(route.points, r);
  }

  /**
   * Rebuild paint polylines from stored single-axis vertices using fresh
   * terminal anchors (typically measured from painted hosts / sockets).
   * Call after DOM layout when placements omit fixed `size`.
   */
  rematerializeRoutes(
    anchorForId: (id: string) => Point2D | null,
  ): void {
    for (const route of Object.values(this.routes)) {
      if (!route.vertices?.length || !route.startId || !route.endId) continue;
      const start =
        anchorForId(route.startId) ??
        hubAnchorPoint(
          this.sizing.grid,
          this.placements,
          route.startId,
          (id) => this.marginOf(id),
        ) ?? {
          x: 0,
          y: 0,
        };
      const end =
        anchorForId(route.endId) ??
        hubAnchorPoint(
          this.sizing.grid,
          this.placements,
          route.endId,
          (id) => this.marginOf(id),
        ) ?? {
          ...start,
        };
      const startPl = this.placements[route.startId];
      const endPl = this.placements[route.endId];
      route.points = resolveRouteToPoints(
        this.sizing.grid,
        route.vertices,
        start,
        end,
        {
          startEdge:
            startPl && "edge" in startPl ? startPl.edge : undefined,
          endEdge: endPl && "edge" in endPl ? endPl.edge : undefined,
        },
      );
    }
  }

  private elementOf(id: string): RectangularConnectedSize | undefined {
    return this.sizing.elements.find((e) => e.id === id);
  }

  private ensureElement(id: string): RectangularConnectedSize {
    const existing = this.elementOf(id);
    if (existing) return existing;
    const created: RectangularConnectedSize = { id };
    this.sizing.elements.push(created);
    return created;
  }

  private marginOf(id: string): BoxInsets | undefined {
    return this.elementOf(id)?.margin;
  }

  private maxWidthInContentCol(col: number): number {
    let max = this.sizing.grid.minCol;
    for (const p of Object.values(this.placements)) {
      if (!isCellPlacement(p)) continue;
      const el = this.elementOf(p.id);
      if (!el?.size) continue;
      const cs = colSpan(p);
      if (cs.count === 1 && cs.start === col) {
        max = Math.max(max, AdjustableLayout.occupiedSize(el).w);
      }
    }
    return max;
  }

  private maxHeightInContentRow(row: number): number {
    let max = this.sizing.grid.minRow;
    for (const p of Object.values(this.placements)) {
      if (!isCellPlacement(p)) continue;
      const el = this.elementOf(p.id);
      if (!el?.size) continue;
      const rs = rowSpan(p);
      if (rs.count === 1 && rs.start === row) {
        max = Math.max(max, AdjustableLayout.occupiedSize(el).h);
      }
    }
    return max;
  }

  /**
   * 1-based content indices in `[start, end]` that host a single-cell
   * placement (sized or content-sized). Nested padding tracks only appear
   * under multi-span containers — keep them fixed when redistributing.
   */
  private leafContentIndices(
    axis: "col" | "row",
    start: number,
    end: number,
  ): number[] {
    const hits = new Set<number>();
    for (const p of Object.values(this.placements)) {
      if (!isCellPlacement(p)) continue;
      const span = axis === "col" ? colSpan(p) : rowSpan(p);
      if (span.count === 1 && span.start >= start && span.start <= end) {
        hits.add(span.start);
      }
    }
    return [...hits].sort((a, b) => a - b);
  }

  /**
   * Grow/shrink multi-span content tracks to `need`, preferring leaf-occupied
   * tracks so nested padding chrome stays put.
   */
  private distributeSpanNeed(
    sizes: number[],
    start: number,
    end: number,
    need: number,
    leafIndices: number[],
    floorOf: (index1: number) => number,
  ): void {
    let span = 0;
    for (let i = start; i <= end; i++) {
      span += sizes[i - 1] ?? 0;
    }
    const delta = need - span;
    if (Math.abs(delta) < 1e-6) return;

    const all: number[] = [];
    for (let i = start; i <= end; i++) all.push(i);
    const targets = leafIndices.length > 0 ? leafIndices : all;
    if (targets.length === 0) return;

    if (delta > 0) {
      const each = delta / targets.length;
      for (const t of targets) {
        sizes[t - 1] = (sizes[t - 1] ?? 0) + each;
      }
      return;
    }

    // Shrink flex tracks, not below leaf floors (padding stays fixed).
    let remaining = -delta;
    // Even pass first, then drain leftovers onto tracks with room.
    const each = remaining / targets.length;
    for (const t of targets) {
      const cur = sizes[t - 1] ?? 0;
      const floor = floorOf(t);
      const take = Math.min(Math.max(0, cur - floor), each);
      sizes[t - 1] = cur - take;
      remaining -= take;
    }
    for (const t of targets) {
      if (remaining <= 1e-6) break;
      const cur = sizes[t - 1] ?? 0;
      const floor = floorOf(t);
      const take = Math.min(Math.max(0, cur - floor), remaining);
      sizes[t - 1] = cur - take;
      remaining -= take;
    }
  }

  /**
   * Update tracks spanned by a cell placement from current placement sizes.
   * Preserves gutter / outer pad tracks already in `colSizes` / `rowSizes`.
   * Multi-span growth prefers leaf-occupied content tracks so nested padding
   * chrome is not inflated. Content-sized placements (no `size`) leave
   * measured tracks alone.
   */
  private recomputeTracksForPlacement(placement: CellPlacement): void {
    const grid = this.sizing.grid;
    const sized = this.elementOf(placement.id);
    if (!sized?.size) return;
    const cs = colSpan(placement);
    const rs = rowSpan(placement);

    if (cs.count === 1) {
      grid.contentColSizes[cs.start - 1] = this.maxWidthInContentCol(cs.start);
    } else {
      this.distributeSpanNeed(
        grid.contentColSizes,
        cs.start,
        cs.end,
        AdjustableLayout.occupiedSize(sized).w,
        this.leafContentIndices("col", cs.start, cs.end),
        (c) => this.maxWidthInContentCol(c),
      );
    }

    if (rs.count === 1) {
      grid.contentRowSizes[rs.start - 1] = this.maxHeightInContentRow(rs.start);
    } else {
      this.distributeSpanNeed(
        grid.contentRowSizes,
        rs.start,
        rs.end,
        AdjustableLayout.occupiedSize(sized).h,
        this.leafContentIndices("row", rs.start, rs.end),
        (r) => this.maxHeightInContentRow(r),
      );
    }

    syncPhysicalContentTracks(grid);
    if (this.enforceAuthoredMins()) {
      syncPhysicalContentTracks(grid);
    }
  }

  /**
   * Keep physical grid at least {@link GridSize.minWidth} /
   * {@link GridSize.minHeight} (CSS min-width / min-height on the diagram).
   * Extra is split across content tracks so gutters/pads stay fixed.
   * Call after {@link syncPhysicalContentTracks} so `colSizes`/`rowSizes` match
   * current content tracks. Returns true when content tracks grew.
   */
  private enforceAuthoredMins(): boolean {
    const grid = this.sizing.grid;
    let changed = false;
    if (grid.minWidth != null && grid.minWidth > 0) {
      const sum = grid.colSizes.reduce((a, b) => a + b, 0);
      if (sum < grid.minWidth) {
        growContentTracks(grid.contentColSizes, grid.minWidth - sum);
        changed = true;
      }
    }
    if (grid.minHeight != null && grid.minHeight > 0) {
      const sum = grid.rowSizes.reduce((a, b) => a + b, 0);
      if (sum < grid.minHeight) {
        growContentTracks(grid.contentRowSizes, grid.minHeight - sum);
        changed = true;
      }
    }
    return changed;
  }
}

/** Split `extra` px across content tracks (integer-ish, leftover on the last). */
function growContentTracks(sizes: number[], extra: number): void {
  if (extra <= 0 || sizes.length === 0) return;
  const each = Math.floor(extra / sizes.length);
  let rem = extra - each * sizes.length;
  for (let i = 0; i < sizes.length; i++) {
    sizes[i] = (sizes[i] ?? 0) + each + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  }
}
