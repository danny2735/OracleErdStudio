import { ErdRelation, ErdTable } from '../model/types';

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface RoutedEdgeGeometry {
  relationId: string;
  startSide: Side;
  endSide: Side;
  points: Point[];
  svgPath: string;
  labelX: number;
  labelY: number;
}

const OBSTACLE_PAD = 20;
const SELF_PAD = 8;
const STUB_LEN = 28;
const CORNER_RADIUS = 12;

/**
 * Exact Liang-Barsky segment vs axis-aligned rectangle intersection test.
 * Returns true if the open/closed segment AB intersects the interior of rect.
 */
export function segmentIntersectsRect(a: Point, b: Point, r: Rect, eps = 0.5): boolean {
  const minX = r.x + eps;
  const maxX = r.x + r.w - eps;
  const minY = r.y + eps;
  const maxY = r.y + r.h - eps;
  if (minX >= maxX || minY >= maxY) return false;

  const dx = b.x - a.x;
  const dy = b.y - a.y;

  let t0 = 0;
  let t1 = 1;

  const checks: [number, number][] = [
    [-dx, a.x - minX],
    [dx, maxX - a.x],
    [-dy, a.y - minY],
    [dy, maxY - a.y],
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }

  return t0 <= t1;
}

function pointInsideRect(p: Point, r: Rect): boolean {
  return p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
}

function expandRect(r: Rect, pad: number): Rect {
  return {
    id: r.id,
    x: r.x - pad,
    y: r.y - pad,
    w: r.w + pad * 2,
    h: r.h + pad * 2,
  };
}

function sideNormal(side: Side): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}

function rectCenter(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/**
 * Chooses the best exit side on parent and entry side on child across all 4 sides
 * (top, right, bottom, left) based on relative geometry and clear sightlines.
 */
function chooseBestSides(
  parent: Rect,
  child: Rect,
  otherObstacles: Rect[]
): { startSide: Side; endSide: Side } {
  const pc = rectCenter(parent);
  const cc = rectCenter(child);
  const dx = cc.x - pc.x;
  const dy = cc.y - pc.y;

  // Check if horizontally or vertically separated cleanly
  const horizontalGap =
    dx >= 0
      ? child.x - (parent.x + parent.w)
      : parent.x - (child.x + child.w);
  const verticalGap =
    dy >= 0
      ? child.y - (parent.y + parent.h)
      : parent.y - (child.y + child.h);

  const horizStart: Side = dx >= 0 ? 'right' : 'left';
  const horizEnd: Side = dx >= 0 ? 'left' : 'right';
  const vertStart: Side = dy >= 0 ? 'bottom' : 'top';
  const vertEnd: Side = dy >= 0 ? 'top' : 'bottom';

  // Build candidate side pairs prioritized by geometry
  const candidates: Array<{ startSide: Side; endSide: Side; baseCost: number }> = [];

  if (verticalGap > 24 && horizontalGap < verticalGap * 0.85) {
    // Primarily stacked vertically -> prefer bottom/top
    candidates.push({ startSide: vertStart, endSide: vertEnd, baseCost: 0 });
    candidates.push({ startSide: horizStart, endSide: horizEnd, baseCost: 35 });
  } else if (horizontalGap > 24) {
    // Primarily side-by-side -> prefer right/left
    candidates.push({ startSide: horizStart, endSide: horizEnd, baseCost: 0 });
    candidates.push({ startSide: vertStart, endSide: vertEnd, baseCost: 35 });
  } else if (Math.abs(dy) > Math.abs(dx) * 0.9) {
    candidates.push({ startSide: vertStart, endSide: vertEnd, baseCost: 0 });
    candidates.push({ startSide: horizStart, endSide: horizEnd, baseCost: 25 });
  } else {
    candidates.push({ startSide: horizStart, endSide: horizEnd, baseCost: 0 });
    candidates.push({ startSide: vertStart, endSide: vertEnd, baseCost: 25 });
  }

  // Also allow mixed corner pairs (e.g. top -> left or right -> top) when direct sides are blocked
  candidates.push({ startSide: vertStart, endSide: horizEnd, baseCost: 40 });
  candidates.push({ startSide: horizStart, endSide: vertEnd, baseCost: 40 });

  const sampleAnchor = (r: Rect, side: Side): Point => {
    const c = rectCenter(r);
    if (side === 'left') return { x: r.x, y: c.y };
    if (side === 'right') return { x: r.x + r.w, y: c.y };
    if (side === 'top') return { x: c.x, y: r.y };
    return { x: c.x, y: r.y + r.h };
  };

  let best = candidates[0];
  let bestScore = Infinity;

  for (const cand of candidates) {
    const a = sampleAnchor(parent, cand.startSide);
    const b = sampleAnchor(child, cand.endSide);
    const na = sideNormal(cand.startSide);
    const nb = sideNormal(cand.endSide);
    const aStub = { x: a.x + na.x * STUB_LEN, y: a.y + na.y * STUB_LEN };
    const bStub = { x: b.x + nb.x * STUB_LEN, y: b.y + nb.y * STUB_LEN };

    const dist = Math.hypot(bStub.x - aStub.x, bStub.y - aStub.y);
    let penalty = cand.baseCost;

    for (const obs of otherObstacles) {
      if (segmentIntersectsRect(aStub, bStub, obs)) {
        penalty += 450;
      }
    }
    if (segmentIntersectsRect(aStub, bStub, expandRect(parent, 2))) penalty += 300;
    if (segmentIntersectsRect(aStub, bStub, expandRect(child, 2))) penalty += 300;

    const score = dist + penalty;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return { startSide: best.startSide, endSide: best.endSide };
}

/**
 * Computes spread anchor coordinate along a rectangle side when `count` edges share that side.
 */
function computeAnchorPoint(rect: Rect, side: Side, slotIndex: number, totalSlots: number): Point {
  const isHorizSide = side === 'top' || side === 'bottom';
  const length = isHorizSide ? rect.w : rect.h;
  const minMargin = isHorizSide ? Math.min(36, length * 0.18) : Math.min(44, length * 0.22);
  const usable = Math.max(0, length - minMargin * 2);

  let offset: number;
  if (totalSlots <= 1) {
    offset = length / 2;
  } else {
    // Spread evenly with comfortable spacing (at least 26px when space allows, centered)
    const desiredSpacing = Math.min(44, usable / (totalSlots - 1));
    const span = desiredSpacing * (totalSlots - 1);
    const startOffset = (length - span) / 2;
    offset = startOffset + slotIndex * desiredSpacing;
  }

  switch (side) {
    case 'left':
      return { x: rect.x, y: rect.y + offset };
    case 'right':
      return { x: rect.x + rect.w, y: rect.y + offset };
    case 'top':
      return { x: rect.x + offset, y: rect.y };
    case 'bottom':
      return { x: rect.x + offset, y: rect.y + rect.h };
  }
}

/**
 * Visibility-graph A* shortest path between pStart and pEnd avoiding all obstacle rects.
 * Allows clean diagonal & straight segments that wrap smoothly around blocking tables.
 */
function findObstacleAvoidingPath(
  pStart: Point,
  pEnd: Point,
  obstacles: Rect[]
): Point[] {
  const isSegmentClear = (a: Point, b: Point): boolean => {
    for (const obs of obstacles) {
      if (segmentIntersectsRect(a, b, obs)) return false;
    }
    return true;
  };

  // Fast path: straight/diagonal line is completely unobstructed
  if (isSegmentClear(pStart, pEnd)) {
    return [pStart, pEnd];
  }

  // Collect visibility graph vertices: pStart, pEnd, and outer corners of every obstacle
  const vertices: Point[] = [pStart, pEnd];
  const cornerMargin = 4;

  for (const obs of obstacles) {
    const corners: Point[] = [
      { x: obs.x - cornerMargin, y: obs.y - cornerMargin },
      { x: obs.x + obs.w + cornerMargin, y: obs.y - cornerMargin },
      { x: obs.x - cornerMargin, y: obs.y + obs.h + cornerMargin },
      { x: obs.x + obs.w + cornerMargin, y: obs.y + obs.h + cornerMargin },
    ];
    for (const c of corners) {
      // Exclude corners trapped inside another obstacle
      const trapped = obstacles.some((other) => pointInsideRect(c, other));
      if (!trapped) vertices.push(c);
    }
  }

  const n = vertices.length;
  const gScore = new Float64Array(n).fill(Infinity);
  const fScore = new Float64Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);

  gScore[0] = 0;
  fScore[0] = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);

  for (let step = 0; step < n; step++) {
    // Pick open node with smallest fScore
    let current = -1;
    let bestF = Infinity;
    for (let i = 0; i < n; i++) {
      if (!closed[i] && fScore[i] < bestF) {
        bestF = fScore[i];
        current = i;
      }
    }
    if (current === -1 || current === 1) break;
    closed[current] = 1;

    const u = vertices[current];
    for (let vIdx = 0; vIdx < n; vIdx++) {
      if (closed[vIdx] || vIdx === current) continue;
      const v = vertices[vIdx];
      if (!isSegmentClear(u, v)) continue;

      const tentativeG = gScore[current] + Math.hypot(v.x - u.x, v.y - u.y) + 8; // small bend penalty
      if (tentativeG < gScore[vIdx]) {
        cameFrom[vIdx] = current;
        gScore[vIdx] = tentativeG;
        fScore[vIdx] = tentativeG + Math.hypot(pEnd.x - v.x, pEnd.y - v.y);
      }
    }
  }

  // Reconstruct path if goal reached
  if (cameFrom[1] !== -1) {
    const result: Point[] = [];
    let cur = 1;
    while (cur !== -1) {
      result.push(vertices[cur]);
      cur = cameFrom[cur];
    }
    result.reverse();
    return result;
  }

  // Fallback: route cleanly above or below the global bounding box of blocking obstacles
  let minY = Infinity;
  let maxY = -Infinity;
  for (const obs of obstacles) {
    if (segmentIntersectsRect(pStart, pEnd, obs)) {
      minY = Math.min(minY, obs.y - 16);
      maxY = Math.max(maxY, obs.y + obs.h + 16);
    }
  }
  const midY = (pStart.y + pEnd.y) / 2;
  const detourY = Math.abs(midY - minY) <= Math.abs(midY - maxY) ? minY : maxY;
  return [pStart, { x: pStart.x, y: detourY }, { x: pEnd.x, y: detourY }, pEnd];
}

/**
 * Converts a polyline into a crisp SVG path with smooth quadratic corner rounding.
 */
function buildRoundedSvgPath(points: Point[], radius = CORNER_RADIUS): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const parts: string[] = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1 || len2 < 1) {
      parts.push(`L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`);
      continue;
    }

    const r = Math.min(radius, len1 * 0.4, len2 * 0.4);
    const p1x = curr.x + (v1x / len1) * r;
    const p1y = curr.y + (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    parts.push(`L ${p1x.toFixed(1)} ${p1y.toFixed(1)}`);
    parts.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`);
  }

  const last = points[points.length - 1];
  parts.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return parts.join(' ');
}

/**
 * Finds the midpoint of the longest interior segment for placing the cardinality badge cleanly.
 */
function computeLabelPosition(points: Point[]): Point {
  if (points.length < 2) return points[0] ?? { x: 0, y: 0 };

  // Prefer interior segments (between stubs) when available
  const startIdx = points.length >= 4 ? 1 : 0;
  const endIdx = points.length >= 4 ? points.length - 2 : points.length - 1;

  let bestLen = -1;
  let bestMid: Point = {
    x: (points[0].x + points[points.length - 1].x) / 2,
    y: (points[0].y + points[points.length - 1].y) / 2,
  };

  for (let i = startIdx; i < endIdx; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      bestMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }
  return bestMid;
}

/**
 * Computes obstacle-avoiding, 4-side spread routed geometry for all relations in an ERD.
 */
export function routeAllRelations(
  tables: ErdTable[],
  relations: ErdRelation[],
  measuredDims: Record<string, { width: number; height: number }>
): Record<string, RoutedEdgeGeometry> {
  const rectsById = new Map<string, Rect>();
  const allRects: Rect[] = [];

  for (const tbl of tables) {
    const m = measuredDims[tbl.id];
    const w = m?.width ?? 390;
    const h = m?.height ?? Math.max(120, 86 + tbl.columns.length * 29);
    const rect: Rect = { id: tbl.id, x: tbl.x, y: tbl.y, w, h };
    rectsById.set(tbl.id, rect);
    allRects.push(rect);
  }

  // Pass 1: Choose optimal startSide & endSide for each relation
  interface SideAssignment {
    rel: ErdRelation;
    parent: Rect;
    child: Rect;
    startSide: Side;
    endSide: Side;
    isSelfLoop: boolean;
  }

  const assignments: SideAssignment[] = [];
  // Track slots per (tableId + side) to spread multiple edge roots cleanly apart
  const sideBuckets = new Map<
    string,
    Array<{ relId: string; end: 'start' | 'end'; sortKey: number }>
  >();

  const addToBucket = (tableId: string, side: Side, relId: string, end: 'start' | 'end', sortKey: number) => {
    const key = `${tableId}:${side}`;
    let arr = sideBuckets.get(key);
    if (!arr) {
      arr = [];
      sideBuckets.set(key, arr);
    }
    arr.push({ relId, end, sortKey });
  };

  for (const rel of relations) {
    const parent = rectsById.get(rel.parentTableId);
    const child = rectsById.get(rel.childTableId);
    if (!parent || !child) continue;

    if (rel.parentTableId === rel.childTableId) {
      assignments.push({
        rel,
        parent,
        child,
        startSide: 'right',
        endSide: 'bottom',
        isSelfLoop: true,
      });
      addToBucket(parent.id, 'right', rel.id, 'start', parent.y + parent.h);
      addToBucket(child.id, 'bottom', rel.id, 'end', child.x + child.w);
      continue;
    }

    const otherObstacles = allRects
      .filter((r) => r.id !== parent.id && r.id !== child.id)
      .map((r) => expandRect(r, OBSTACLE_PAD));

    const { startSide, endSide } = chooseBestSides(parent, child, otherObstacles);
    assignments.push({ rel, parent, child, startSide, endSide, isSelfLoop: false });

    const pc = rectCenter(parent);
    const cc = rectCenter(child);
    // Sort bucket items by the opposite table's parallel coordinate to avoid crossings
    const startSort = startSide === 'top' || startSide === 'bottom' ? cc.x : cc.y;
    const endSort = endSide === 'top' || endSide === 'bottom' ? pc.x : pc.y;
    addToBucket(parent.id, startSide, rel.id, 'start', startSort);
    addToBucket(child.id, endSide, rel.id, 'end', endSort);
  }

  // Sort each side bucket cleanly
  const slotLookup = new Map<string, { index: number; total: number }>();
  for (const [bucketKey, items] of sideBuckets) {
    items.sort((a, b) => a.sortKey - b.sortKey);
    items.forEach((item, idx) => {
      slotLookup.set(`${item.relId}:${item.end}`, { index: idx, total: items.length });
    });
  }

  // Pass 2: Compute spread anchor points and obstacle-avoiding paths
  const routed: Record<string, RoutedEdgeGeometry> = {};

  for (const a of assignments) {
    const startSlot = slotLookup.get(`${a.rel.id}:start`) ?? { index: 0, total: 1 };
    const endSlot = slotLookup.get(`${a.rel.id}:end`) ?? { index: 0, total: 1 };

    if (a.isSelfLoop) {
      // Clean self-referencing loop wrapping neatly around bottom-right corner
      const p0: Point = {
        x: a.parent.x + a.parent.w,
        y: a.parent.y + a.parent.h * 0.62,
      };
      const p1: Point = { x: p0.x + 42, y: p0.y };
      const p2: Point = { x: p0.x + 42, y: a.parent.y + a.parent.h + 38 };
      const p3: Point = { x: a.parent.x + a.parent.w * 0.72, y: a.parent.y + a.parent.h + 38 };
      const p4: Point = { x: a.parent.x + a.parent.w * 0.72, y: a.parent.y + a.parent.h };
      const pts = [p0, p1, p2, p3, p4];
      routed[a.rel.id] = {
        relationId: a.rel.id,
        startSide: 'right',
        endSide: 'bottom',
        points: pts,
        svgPath: buildRoundedSvgPath(pts, 10),
        labelX: p1.x,
        labelY: (p1.y + p2.y) / 2,
      };
      continue;
    }

    const p0 = computeAnchorPoint(a.parent, a.startSide, startSlot.index, startSlot.total);
    const pEnd = computeAnchorPoint(a.child, a.endSide, endSlot.index, endSlot.total);

    const nStart = sideNormal(a.startSide);
    const nEnd = sideNormal(a.endSide);

    const p1: Point = { x: p0.x + nStart.x * STUB_LEN, y: p0.y + nStart.y * STUB_LEN };
    const p2: Point = { x: pEnd.x + nEnd.x * STUB_LEN, y: pEnd.y + nEnd.y * STUB_LEN };

    // Build obstacle set: all other tables with generous padding + source/target with tight padding
    const obstacles: Rect[] = [];
    for (const r of allRects) {
      if (r.id === a.parent.id || r.id === a.child.id) {
        const tight = expandRect(r, SELF_PAD);
        // Only include tight box if p1/p2 sit outside it
        if (!pointInsideRect(p1, tight) && !pointInsideRect(p2, tight)) {
          obstacles.push(tight);
        }
      } else {
        const padded = expandRect(r, OBSTACLE_PAD);
        if (!pointInsideRect(p1, padded) && !pointInsideRect(p2, padded)) {
          obstacles.push(padded);
        } else {
          // If a neighboring table is very close to stub, still avoid its actual card body
          obstacles.push(expandRect(r, 4));
        }
      }
    }

    const midPath = findObstacleAvoidingPath(p1, p2, obstacles);
    const fullPoints: Point[] = [p0, ...midPath, pEnd];
    const labelPos = computeLabelPosition(fullPoints);

    routed[a.rel.id] = {
      relationId: a.rel.id,
      startSide: a.startSide,
      endSide: a.endSide,
      points: fullPoints,
      svgPath: buildRoundedSvgPath(fullPoints, CORNER_RADIUS),
      labelX: labelPos.x,
      labelY: labelPos.y,
    };
  }

  return routed;
}
