import {
  defaultMorph,
  groupArea, groupGap, interiorGap,
  validMorph,
  groupInterpolator,
  simple,
  type Morph,
} from "./shapes.ts";
import {
  channels,
  influenced,
  prepare,
  validControl,
  type Control,
  type ControlChannel,
} from "./controllers.ts";
import {
  boundaryArea,
  circleFits,
  pointInPolygon,
  polygonFits,
  rectangleBoundary,
  signedArea,
  toMillimetres,
  validCanvasPath,
  validCanvasRegion,
  type CanvasRegion,
} from "./canvas.ts";
export type Point = { x: number; y: number };
export type ArrayMode =
  | "grid"
  | "random"
  | "path"
  | "spiral"
  | "concentric"
  | "fibonacci"
  | "cross"
  | "rosette"
  | "voronoi"
  | "streamline"
  | "free"
  | "ai";
export type Design = {
  version: 2;
  morph?: Morph;
  controllers: Control[];
  controllerRandom?: Partial<Record<ControlChannel, number>>;
  controllerNoiseSeed?: number;
  color: string;
  width: number;
  height: number;
  margin: number;
  pitch: number;
  rowPitch?: number;
  offsetX?: number;
  offsetZ?: number;
  gridAngle?: number;
  stepOffset?: number;
  shiftBy?: "row" | "column";
  shiftMode?: "cumulative" | "alternate";
  stepAngle?: number;
  rotateBy?: "row" | "column";
  arrayMode?: ArrayMode;
  arrayCount?: number;
  arraySeed?: number;
  patternAmount?: number;
  patternTurns?: number;
  freePoints?: Point[];
  aiPrompt?: string;
  boardBoundary?: Point[];
  keepouts?: CanvasRegion[];
  keepoutClearance?: number;
  min: number;
  max: number;
  web: number;
  layout: "square" | "stagger";
  a: Point;
  b: Point;
  last: [Point, Point];
};
export type Hole = {
  x: number;
  y: number;
  r: number;
  id: number;
  poly?: Point[];
  rings?: Point[][];
};
export type Result = {
  holes: Hole[];
  outline: Point[];
  keepouts: CanvasRegion[];
  conflicts: Set<number>;
  gap: number | null;
  open: number;
  issue: string;
};
export const initial: Design = {
  version: 2,
  controllers: [],
  color: "#F7BB3B",
  width: 200,
  height: 120,
  margin: 1,
  pitch: 8,
  min: 2,
  max: 6,
  web: 1,
  layout: "square",
  a: { x: 0.15, y: 0.73 },
  b: { x: 0.85, y: 0.27 },
  last: [
    { x: 0.15, y: 0.73 },
    { x: 0.85, y: 0.27 },
  ],
};
export const clamp = (n: number, a: number, b: number) =>
  Math.max(a, Math.min(b, n));
export const validPoint = (p: any) =>
  p &&
  Number.isFinite(p.x) &&
  Number.isFinite(p.y) &&
  p.x >= 0 &&
  p.x <= 1 &&
  p.y >= 0 &&
  p.y <= 1;
export function rowSpacing(d: Design) {
  return d.rowPitch ?? (d.layout === "square" ? d.pitch : d.pitch * Math.sqrt(3) / 2);
}
export const arrayModes: ArrayMode[] = [
  "random", "grid", "path", "spiral", "concentric", "fibonacci",
  "cross", "rosette", "voronoi", "streamline", "free", "ai",
];
export function isDesign(d: any): d is Design {
  return (
    !!d &&
    d.version === 2 &&
    (d.morph === undefined || validMorph(d.morph)) &&
    /^#[0-9a-f]{6}$/i.test(d.color) &&
    Array.isArray(d.controllers) &&
    d.controllers.length <= 64 &&
    d.controllers.every(validControl) &&
    new Set(d.controllers.map((c: Control) => c.id)).size ===
      d.controllers.length &&
    (d.controllerRandom === undefined ||
      (d.controllerRandom &&
        typeof d.controllerRandom === "object" &&
        Object.entries(d.controllerRandom).every(
          ([key, value]) =>
            channels.includes(key as ControlChannel) &&
            Number.isFinite(value) &&
            (value as number) >= 0 &&
            (value as number) <= 100,
        ))) &&
    (d.controllerNoiseSeed === undefined ||
      (Number.isFinite(d.controllerNoiseSeed) &&
        d.controllerNoiseSeed >= 0 &&
        d.controllerNoiseSeed <= 0xffffffff)) &&
    ["width", "height", "margin", "pitch", "min", "max", "web"].every(
      (k) => typeof d[k] === "number" && Number.isFinite(d[k]),
    ) &&
    ["square", "stagger"].includes(d.layout) &&
    ["rowPitch", "offsetX", "offsetZ", "gridAngle", "stepAngle", "stepOffset"].every(
      k => d[k] === undefined || Number.isFinite(d[k]),
    ) &&
    (d.rotateBy === undefined || ["row", "column"].includes(d.rotateBy)) &&
    (d.shiftBy === undefined || ["row", "column"].includes(d.shiftBy)) &&
    (d.shiftMode === undefined || ["cumulative", "alternate"].includes(d.shiftMode)) &&
    (d.arrayMode === undefined || arrayModes.includes(d.arrayMode)) &&
    ["arrayCount", "arraySeed", "patternAmount", "patternTurns"].every(
      k => d[k] === undefined || Number.isFinite(d[k]),
    ) &&
    (d.freePoints === undefined ||
      (Array.isArray(d.freePoints) && d.freePoints.length <= 4000 && d.freePoints.every(validPoint))) &&
    (d.aiPrompt === undefined || (typeof d.aiPrompt === "string" && d.aiPrompt.length <= 200)) &&
    (d.boardBoundary === undefined || validCanvasPath(d.boardBoundary)) &&
    (d.keepouts === undefined ||
      (Array.isArray(d.keepouts) &&
        d.keepouts.length <= 32 &&
        d.keepouts.every(validCanvasRegion) &&
        new Set(d.keepouts.map((r: CanvasRegion) => r.id)).size === d.keepouts.length)) &&
    (d.keepoutClearance === undefined ||
      (Number.isFinite(d.keepoutClearance) && d.keepoutClearance >= 0 && d.keepoutClearance <= 10000)) &&
    validPoint(d.a) &&
    validPoint(d.b) &&
    Array.isArray(d.last) &&
    d.last.length === 2 &&
    d.last.every(validPoint) &&
    Math.hypot(d.last[0].x - d.last[1].x, d.last[0].y - d.last[1].y) > 1e-10
  );
}

type Candidate = {
  localX: number;
  localY: number;
  i: number;
  j: number;
  id: number;
  angle?: number;
  scale?: number;
};
function random(seed: number) {
  let n = (Math.round(seed) || 1) >>> 0;
  return () => {
    n += 0x6d2b79f5;
    let t = n;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noise01(id: number, x: number, y: number, seed: number, salt: number) {
  let n =
    (Math.imul((id + 1) ^ (seed >>> 0), 0x45d9f3b) ^
      Math.imul(Math.round(x * 1000) + salt, 0x27d4eb2d) ^
      Math.imul(Math.round(y * 1000) - salt, 0x165667b1)) >>>
    0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function inferredMode(prompt = ""): ArrayMode {
  if (/随机|散点|自然/.test(prompt)) return "random";
  if (/路径|曲线|沿线/.test(prompt)) return "path";
  if (/螺旋/.test(prompt)) return "spiral";
  if (/同心|圆环/.test(prompt)) return "concentric";
  if (/斐波那契|向日葵|黄金角/.test(prompt)) return "fibonacci";
  if (/交叉|菱形|斜线/.test(prompt)) return "cross";
  if (/圆花|花窗|玫瑰窗|万花筒|纹样|rosette/i.test(prompt)) return "rosette";
  if (/石头|石纹|胞状|泰森|voronoi/i.test(prompt)) return "voronoi";
  if (/流线|波浪|水波/.test(prompt)) return "streamline";
  return "fibonacci";
}
function candidates(d: Design, w: number, h: number): Candidate[] {
  const p = d.pitch, dy = rowSpacing(d), mode = d.arrayMode ?? "grid";
  if (mode === "free")
    return (d.freePoints ?? []).map((q, id) => ({
      localX: (q.x - .5) * w, localY: (q.y - .5) * h, i: id, j: 0, id,
    }));
  if (mode === "ai") {
    const count = Number(d.aiPrompt?.match(/\d+/)?.[0]);
    return candidates({
      ...d,
      arrayMode: inferredMode(d.aiPrompt),
      ...(Number.isFinite(count) ? { arrayCount: clamp(count, 1, 4000) } : {}),
    }, w, h);
  }
  const cols = Math.max(1, Math.floor(w / p + 1e-10));
  const rows = Math.max(1, Math.floor(h / dy + 1e-10));
  const estimate = Math.min(4000, cols * rows);
  const wanted = Math.round(
    clamp(d.arrayCount ?? estimate, 1, mode === "voronoi" ? 500 : 4000),
  );
  const amount = clamp((d.patternAmount ?? 28) / 100, 0, 1);
  const turns = clamp(d.patternTurns ?? 2.5, .1, 20);
  const grid = () => {
    const out: Candidate[] = [];
    for (let j = 0; j < rows; j++) {
      const offset =
          d.layout === "stagger" && rows > 1 ? ((j % 2 ? 1 : -1) * p) / 4 : 0,
        rowX = offset + (d.shiftBy === "column" ? 0 :
          (d.shiftMode === "alternate" ? j % 2 : j) * (d.stepOffset ?? 0)),
        rowY = (j - (rows - 1) / 2) * dy;
      for (let i = 0; i < cols; i++)
        out.push({
          localX: (i - (cols - 1) / 2) * p + rowX,
          localY: rowY - (d.shiftBy === "column" ?
            (d.shiftMode === "alternate" ? i % 2 : i) * (d.stepOffset ?? 0) : 0),
          i, j, id: j * cols + i,
        });
    }
    return out;
  };
  if (mode === "grid") return grid();
  if (mode === "cross")
    return grid().map(q => ({
      ...q,
      localX: (q.localX + q.localY) / Math.SQRT2,
      localY: (q.localY - q.localX) / Math.SQRT2,
    }));
  if (mode === "streamline")
    return grid().map(q => ({
      ...q,
      localY: q.localY +
        Math.sin((q.localX / Math.max(w, 1) * turns + q.j * .13) * Math.PI * 2) *
        Math.min(dy * .48, h * amount * .14),
    }));
  if (mode === "rosette") {
    const petals = Math.round(clamp(d.arrayCount ?? 16, 8, 20));
    const layers = Math.round(clamp(d.patternTurns ?? 2, 1, 3));
    const satellite = clamp((d.patternAmount ?? 58) / 100, 0, 1);
    const spacing = Math.max(.01, p);
    const rowStep = spacing * Math.sqrt(3) / 2;
    const outerRadius = spacing * .3;
    const xLimit = w / 2 + outerRadius;
    const yLimit = h / 2 + outerRadius;
    const minRow = Math.floor(-yLimit / rowStep) - 1;
    const maxRow = Math.ceil(yLimit / rowStep) + 1;
    const minColumn = Math.floor(-xLimit / spacing) - 1;
    const maxColumn = Math.ceil(xLimit / spacing) + 1;
    const centers: { x: number; y: number; row: number }[] = [];
    for (let row = minRow; row <= maxRow; row++) {
      const shift = Math.abs(row) % 2 ? spacing / 2 : 0;
      for (let column = minColumn; column <= maxColumn; column++) {
        const x = column * spacing + shift;
        const y = row * rowStep;
        if (
          x >= -xLimit &&
          x <= xLimit &&
          y >= -yLimit &&
          y <= yLimit
        )
          centers.push({ x, y, row });
      }
    }
    const out: Candidate[] = [];
    const seen = new Set<string>();
    const add = (
      x: number,
      y: number,
      radialAngle: number,
      scale: number,
      ring: number,
    ) => {
      const key = `${Math.round(x * 1000000)},${Math.round(y * 1000000)}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        localX: x,
        localY: y,
        i: out.length,
        j: ring,
        id: out.length,
        // Hole polygons use an inverted screen Y rotation. Negating the
        // geometric angle keeps every pointed petal aimed away from its flower.
        angle: -radialAngle,
        scale,
      });
    };
    const addFlower = (
      cx: number,
      cy: number,
      radius: number,
      count: number,
      ringCount: number,
      scale: number,
      phase: number,
    ) => {
      for (let ring = 0; ring < ringCount; ring++) {
        const ringPetals =
          ring === 0 && ringCount > 1
            ? Math.max(6, Math.round(count / 2))
            : count;
        const rr =
          radius *
          (ringCount === 1
            ? 1
            : .34 + (.66 * ring) / Math.max(1, ringCount - 1));
        const offset =
          phase + (ring % 2 ? Math.PI / ringPetals : 0);
        for (let index = 0; index < ringPetals; index++) {
          const a = offset + (index * Math.PI * 2) / ringPetals;
          add(
            cx + Math.cos(a) * rr,
            cy + Math.sin(a) * rr,
            a,
            scale * (ring === ringCount - 1 ? 1 : .68),
            ring,
          );
        }
      }
    };
    for (const center of centers)
      addFlower(
        center.x,
        center.y,
        outerRadius,
        petals,
        layers,
        1,
        Math.abs(center.row) % 2 ? Math.PI / petals : 0,
      );
    if (satellite > 1e-6) {
      const smallPetals = Math.max(6, Math.round(petals * .45));
      const smallRadius = spacing * (.075 + .095 * satellite);
      const smallScale = .34 + .32 * satellite;
      const offsets = [
        { x: spacing / 2, y: 0 },
        { x: spacing / 4, y: rowStep / 2 },
        { x: -spacing / 4, y: rowStep / 2 },
      ];
      for (const center of centers)
        for (const [index, offset] of offsets.entries()) {
          const x = center.x + offset.x;
          const y = center.y + offset.y;
          if (
            x < -xLimit - smallRadius ||
            x > xLimit + smallRadius ||
            y < -yLimit - smallRadius ||
            y > yLimit + smallRadius
          )
            continue;
          addFlower(
            x,
            y,
            smallRadius,
            smallPetals,
            1,
            smallScale,
            index % 2 ? Math.PI / smallPetals : 0,
          );
        }
    }
    return out;
  }
  if (mode === "path")
    return Array.from({ length: wanted }, (_, i) => {
      const t = wanted === 1 ? .5 : i / (wanted - 1);
      return {
        localX: (t - .5) * Math.max(0, w - p),
        localY: Math.sin(t * turns * Math.PI * 2) * h * amount * .42,
        i, j: 0, id: i,
      };
    });
  const maxR = Math.max(0, Math.min(w, h) / 2 - p / 2);
  if (mode === "spiral")
    return Array.from({ length: wanted }, (_, i) => {
      const t = wanted === 1 ? 0 : i / (wanted - 1), a = t * turns * Math.PI * 2;
      return { localX: Math.cos(a) * maxR * t, localY: Math.sin(a) * maxR * t, i, j: 0, id: i };
    });
  if (mode === "fibonacci")
    return Array.from({ length: wanted }, (_, i) => {
      const a = i * Math.PI * (3 - Math.sqrt(5));
      const r = maxR * Math.sqrt((i + .5) / wanted);
      return { localX: Math.cos(a) * r, localY: Math.sin(a) * r, i, j: 0, id: i };
    });
  if (mode === "concentric") {
    const out: Candidate[] = [{ localX: 0, localY: 0, i: 0, j: 0, id: 0 }];
    for (let ring = 1; out.length < wanted && ring * p <= maxR + 1e-9; ring++) {
      const r = ring * p, n = Math.max(6, Math.round(2 * Math.PI * r / p));
      for (let i = 0; i < n && out.length < wanted; i++) {
        const a = i * Math.PI * 2 / n;
        out.push({ localX: Math.cos(a) * r, localY: Math.sin(a) * r, i, j: ring, id: out.length });
      }
    }
    return out;
  }
  const rng = random(d.arraySeed ?? 7), out: Candidate[] = [];
  const minDistance = p * (mode === "voronoi" ? .72 : .82);
  for (let attempt = 0; out.length < wanted && attempt < wanted * 80; attempt++) {
    const x = (rng() - .5) * Math.max(0, w - p);
    const y = (rng() - .5) * Math.max(0, h - p);
    if (out.every(q => Math.hypot(q.localX - x, q.localY - y) >= minDistance))
      out.push({ localX: x, localY: y, i: out.length, j: 0, id: out.length });
  }
  return out;
}

function clipHalfPlane(poly: Point[], nx: number, ny: number, limit: number) {
  if (!poly.length) return poly;
  const out: Point[] = [];
  const value = (p: Point) => p.x * nx + p.y * ny - limit;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const va = value(a), vb = value(b);
    const insideA = va <= 1e-8, insideB = vb <= 1e-8;
    if (insideA) out.push(a);
    if (insideA !== insideB) {
      const t = va / (va - vb);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }
  return out;
}

function lineIntersection(a: Point, av: Point, b: Point, bv: Point) {
  const det = av.x * bv.y - av.y * bv.x;
  if (Math.abs(det) < 1e-10) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = (dx * bv.y - dy * bv.x) / det;
  return { x: a.x + av.x * t, y: a.y + av.y * t };
}

function convexPolygon(points: Point[]) {
  let turn = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const c = points[(i + 2) % points.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) <= 1e-8) continue;
    if (!turn) turn = Math.sign(cross);
    else if (Math.sign(cross) !== turn) return false;
  }
  return !!turn;
}

function insetConvex(poly: Point[], distance: number) {
  if (poly.length < 3 || distance <= 1e-10) return poly;
  const points = signedArea(poly) < 0 ? [...poly].reverse() : poly;
  const lines = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    const vx = b.x - a.x, vy = b.y - a.y;
    const length = Math.hypot(vx, vy);
    if (length < 1e-10) return null;
    const normal = { x: -vy / length, y: vx / length };
    return {
      point: { x: a.x + normal.x * distance, y: a.y + normal.y * distance },
      vector: { x: vx, y: vy },
    };
  });
  if (lines.some((line) => !line)) return [];
  const out: Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    const previous = lines[(i + lines.length - 1) % lines.length]!;
    const current = lines[i]!;
    const hit = lineIntersection(
      previous.point,
      previous.vector,
      current.point,
      current.vector,
    );
    if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return [];
    out.push(hit);
  }
  if (
    out.length < 3 ||
    Math.abs(signedArea(out)) < 1e-7 ||
    !out.every((p) => pointInPolygon(p, points)) ||
    !simple(out)
  )
    return [];
  if (!convexPolygon(out)) return [];
  return out;
}

function voronoiCell(seed: Point, seeds: Point[], bounds: Point[]) {
  let cell = bounds;
  for (const other of seeds) {
    if (other === seed) continue;
    const nx = other.x - seed.x, ny = other.y - seed.y;
    if (nx * nx + ny * ny < 1e-12) continue;
    cell = clipHalfPlane(
      cell,
      nx,
      ny,
      (other.x * other.x +
        other.y * other.y -
        seed.x * seed.x -
        seed.y * seed.y) /
        2,
    );
    if (cell.length < 3) return [];
  }
  return cell;
}
export function changePoint(d: Design, k: "a" | "b", p: Point): Design {
  const n = { ...d, [k]: p };
  if (Math.hypot(n.a.x - n.b.x, n.a.y - n.b.y) > 1e-8) n.last = [n.a, n.b];
  return n;
}
// Exact nearest edge clearance: kd-tree bounding boxes use maximum radius, not just center distances.
type Tree = {
  h: Hole;
  l: Tree | null;
  t: Tree | null;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  r: number;
};
function tree(hs: Hole[], depth = 0): Tree | null {
  if (!hs.length) return null;
  const axis = depth % 2 ? "y" : "x";
  hs.sort((a, b) => a[axis] - b[axis]);
  const i = hs.length >> 1,
    h = hs[i],
    l = tree(hs.slice(0, i), depth + 1),
    t = tree(hs.slice(i + 1), depth + 1);
  const n = { h, l, t, x0: h.x, x1: h.x, y0: h.y, y1: h.y, r: h.r };
  for (const s of [l, t])
    if (s) {
      n.x0 = Math.min(n.x0, s.x0);
      n.x1 = Math.max(n.x1, s.x1);
      n.y0 = Math.min(n.y0, s.y0);
      n.y1 = Math.max(n.y1, s.y1);
      n.r = Math.max(n.r, s.r);
    }
  return n;
}
function bound(h: Hole, n: Tree) {
  return (
    Math.hypot(
      Math.max(0, n.x0 - h.x, h.x - n.x1),
      Math.max(0, n.y0 - h.y, h.y - n.y1),
    ) -
    h.r -
    n.r
  );
}
function nearest(h: Hole, n: Tree | null, best = Infinity): number {
  if (!n || bound(h, n) >= best) return best;
  if (
    h.id !== n.h.id &&
    Math.hypot(h.x - n.h.x, h.y - n.h.y) - h.r - n.h.r < best
  )
    best = Math.min(
      best,
      h.poly && n.h.poly
        ? groupGap(h.rings ?? [h.poly], n.h.rings ?? [n.h.poly])
        : Math.hypot(h.x - n.h.x, h.y - n.h.y) - h.r - n.h.r,
    );
  let a = n.l,
    b = n.t;
  if (a && b && bound(h, a) > bound(h, b)) [a, b] = [b, a];
  return nearest(h, b, nearest(h, a, best));
}
export function build(d: Design): Result {
  const z: Result = {
    holes: [],
    outline: [],
    keepouts: [],
    gap: null,
    conflicts: new Set(),
    open: 0,
    issue: "",
  };
  const fail = (s: string) => ({ ...z, issue: s });
  if (
    !isDesign(d) ||
    [d.width, d.height, d.pitch, d.min, d.max].some(
      (v) => v < 0.01 || v > 10000,
    ) ||
    d.margin < 0 ||
    d.web < 0
  )
    return fail("尺寸须在 0.01–10000 mm 内，留白和净距不可为负。");
  if (d.min > d.max) return fail("最小孔径不能大于最大孔径。");
  if (Math.abs(d.stepOffset ?? 0) > 10000) return fail("跨排偏移须在 ±10000 mm 内。");
  if (d.rowPitch !== undefined && (d.rowPitch < .01 || d.rowPitch > 10000))
    return fail("垂直间距须在 0.01–10000 mm 内。");
  const { width: w, height: h, pitch: p } = d,
    dy = rowSpacing(d),
    cols = Math.max(1, Math.floor(w / p + 1e-10)),
    rows = Math.max(1, Math.floor(h / dy + 1e-10));
  if ((d.arrayMode ?? "grid") === "grid" && cols * rows > 20000)
    return fail("阵列超过 20,000 个候选孔，请增大中心距或缩小面板。");
  z.outline = toMillimetres(d.boardBoundary ?? rectangleBoundary(), w, h);
  z.keepouts = (d.keepouts ?? []).map((region) => ({
    ...region,
    points: toMillimetres(region.points, w, h),
  }));
  const keepoutPaths = z.keepouts.map((region) => region.points);
  const keepoutClearance = d.keepoutClearance ?? 0;
  const plateArea = boundaryArea(z.outline);
  if (plateArea < 1e-7) return fail("外边界面积过小，请重新绘制。");
  const points = candidates(d, w, h);
  if (points.length > 20000)
    return fail("阵列超过 20,000 个候选孔，请减少点数。");
  if (!points.length)
    return fail(d.arrayMode === "free" ? "自由画布尚未放置点位。" : "当前排列没有生成点位。");
  const toRadians = (degrees: number) => (degrees % 360) * Math.PI / 180;
  const angle = toRadians(d.gridAngle ?? 0);
  const cs = Math.cos(angle), sn = Math.sin(angle);
  const centerX = w / 2 + (d.offsetX ?? 0), centerY = h / 2 - (d.offsetZ ?? 0);
  const transformed = points.map((candidate) => ({
    ...candidate,
    x: centerX + cs * candidate.localX + sn * candidate.localY,
    y: centerY - sn * candidate.localX + cs * candidate.localY,
  }));
  const sizeFields = prepare(d.controllers, w, h, "size");
  const densityFields = prepare(d.controllers, w, h, "density");
  const angleFields = prepare(d.controllers, w, h, "angle");
  const shapeFields = prepare(d.controllers, w, h, "shape");
  const noiseSeed = Math.round(d.controllerNoiseSeed ?? 17) >>> 0;
  const randomAmount = (channel: ControlChannel) =>
    clamp((d.controllerRandom?.[channel] ?? 0) / 100, 0, 1);
  const densityPoints = transformed.filter((candidate) => {
    let density = clamp(
      influenced(1, { x: candidate.x, y: candidate.y }, densityFields),
      0,
      1,
    );
    density = clamp(
      density +
        (noise01(candidate.id, candidate.x, candidate.y, noiseSeed, 101) * 2 - 1) *
          randomAmount("density"),
      0,
      1,
    );
    return (
      density >= 1 - 1e-12 ||
      noise01(candidate.id, candidate.x, candidate.y, noiseSeed, 211) <= density
    );
  });
  let area = 0;
  if ((d.arrayMode ?? "grid") === "voronoi") {
    const seeds = densityPoints.filter((seed) =>
      pointInPolygon({ x: seed.x, y: seed.y }, z.outline),
    );
    if (!seeds.length)
      return fail("泰森多边形没有落在外边界内，请调整点位数量、偏移或旋转。");
    const seedPoints = seeds.map((seed) => ({ x: seed.x, y: seed.y }));
    // A pure web/2 offset is exact along a shared edge but can become narrower
    // around three-cell junctions. A small miter allowance keeps the measured
    // Euclidean clearance at or above the requested manufacturing web.
    const cellInset = d.web * 0.7;
    const extension = cellInset + 1e-5;
    const bounds = convexPolygon(z.outline)
      ? z.outline
      : [
          { x: -extension, y: -extension },
          { x: w + extension, y: -extension },
          { x: w + extension, y: h + extension },
          { x: -extension, y: h + extension },
        ];
    for (let index = 0; index < seeds.length; index++) {
      const seed = seeds[index];
      const cell = voronoiCell(seedPoints[index], seedPoints, bounds);
      const poly = insetConvex(cell, cellInset);
      if (
        poly.length < 3 ||
        !polygonFits(
          poly,
          z.outline,
          d.margin,
          keepoutPaths,
          keepoutClearance,
        )
      )
        continue;
      const radius = Math.max(
        ...poly.map((point) => Math.hypot(point.x - seed.x, point.y - seed.y)),
      );
      z.holes.push({ x: seed.x, y: seed.y, r: radius, id: seed.id, poly });
      area += boundaryArea(poly);
    }
  } else {
    let { a, b } = d;
    if (Math.hypot(a.x - b.x, a.y - b.y) <= 1e-8) [a, b] = d.last;
    const vx = (b.x - a.x) * w,
      vy = (b.y - a.y) * h,
      L = vx * vx + vy * vy;
  const m =
    d.morph ??
    (shapeFields.length > 0 || randomAmount("shape") > 0
      ? defaultMorph
      : undefined);
  const shapeMayUseTarget =
    shapeFields.length > 0 ||
    randomAmount("shape") > 0 ||
    (!!m && m.mode !== "base" && m.mix > 0);
  if (
    m &&
    shapeMayUseTarget &&
    (m.base.extra?.length ?? 0) !== (m.target.extra?.length ?? 0)
  )
    return fail("形状过渡需要两端的子路径数量一致，请补齐路径或选择「仅起始形状」。");
  const plainCircle = (shape: Morph["base"]) =>
    shape.kind === "circle" && !shape.extra?.length;
  const usePoly =
    m &&
    (!plainCircle(m.base) ||
      (shapeMayUseTarget && !plainCircle(m.target)));
  if (usePoly && points.length > 4000)
    return fail("自定义轮廓最多支持 4000 个候选孔，请增大中心距。");
  // The global mode determines the base blend value below. Controllers must
  // still be able to move locally across the complete start → target interval,
  // including when the global shape mode is "base".
  const shape = usePoly
    ? groupInterpolator({ ...m, mode: "gradient", mix: 1 })
    : null;
  if (shape && points.length * shape(0.5).flat().length ** 2 > 9000000)
    return fail("轮廓节点与孔数过多，请简化曲线或增大中心距。");
  const cached = new Map<number, { paths: Point[][]; area: number; gap: number }>();
  const step = toRadians(d.stepAngle ?? 0);
    for (const candidate of densityPoints) {
      const { i, j, id, x, y } = candidate,
        t = clamp(((x - a.x * w) * vx + (y - a.y * h) * vy) / L, 0, 1),
        diameter = Math.max(
          0.01,
          influenced(
            d.min + (d.max - d.min) * t,
            { x, y },
            sizeFields,
          ) *
            (candidate.scale ?? 1) *
            (1 +
              (noise01(id, x, y, noiseSeed, 307) * 2 - 1) *
                randomAmount("size")),
        ),
        r = diameter / 2;
      if (shape && m) {
        const baseU =
          m.mode === "base" ? 0 : m.mode === "uniform" ? m.mix : t * m.mix;
        const u = clamp(
          influenced(baseU, { x, y }, shapeFields) +
            (noise01(id, x, y, noiseSeed, 401) * 2 - 1) *
              randomAmount("shape"),
          0,
          1,
        );
        const endpointIsCircle =
          (u <= 1e-10 && plainCircle(m.base)) ||
          (u >= 1 - 1e-10 && plainCircle(m.target));
        if (endpointIsCircle) {
          if (
            !circleFits(
              { x, y },
              r,
              z.outline,
              d.margin,
              keepoutPaths,
              keepoutClearance,
            )
          )
            continue;
          z.holes.push({ x, y, r, id });
          area += Math.PI * r * r;
          continue;
        }
        let profile = cached.get(u);
        if (!profile) {
          const paths = shape(u);
          const gap = interiorGap(paths);
          if (!paths.every(simple) || gap <= 1e-9)
            return {
              ...z,
              holes: [],
              issue: "过渡轮廓出现自交或退化，请调整目标节点或减小混合比例。",
            };
          profile = { paths, gap, area: groupArea(paths) };
          if (cached.size < 512) cached.set(u, profile);
        }
        const localAngle =
          influenced(0, { x, y }, angleFields) +
          (noise01(id, x, y, noiseSeed, 503) * 2 - 1) *
            randomAmount("angle") *
            180;
        const orientation =
          angle +
          (candidate.angle ?? 0) +
          step * (d.rotateBy === "column" ? i : j) +
          toRadians(localAngle);
        const cos = Math.cos(orientation), sin = Math.sin(orientation);
        const rings = profile.paths.map(path => path.map((v) => ({
          x: x + (v.x * cos + v.y * sin) * r,
          y: y + (-v.x * sin + v.y * cos) * r,
        })));
        if (!rings.every((poly) =>
          polygonFits(
            poly,
            z.outline,
            d.margin,
            keepoutPaths,
            keepoutClearance,
          ),
        ))
          continue;
        z.holes.push({ x, y, r, id, poly: rings[0], ...(rings.length > 1 ? {rings} : {}) });
        if (Number.isFinite(profile.gap)) {
          const g = profile.gap * r;
          z.gap = Math.min(z.gap ?? Infinity, g);
          if (g < d.web - 1e-9) z.conflicts.add(id);
        }
        area += profile.area * r * r;
        continue;
      }
      if (
        !circleFits(
          { x, y },
          r,
          z.outline,
          d.margin,
          keepoutPaths,
          keepoutClearance,
        )
      )
        continue;
      z.holes.push({ x, y, r, id });
      area += Math.PI * r * r;
    }
  }
  if (!z.holes.length) return fail("没有可容纳的完整孔，请减小留白或孔径。");
  const root = tree([...z.holes]);
  for (const hole of z.holes) {
    const g = nearest(hole, root);
    if (!Number.isFinite(g)) continue;
    z.gap = Math.min(z.gap ?? Infinity, g);
    if ((hole.poly && g <= 1e-8) || g < d.web - 1e-6) z.conflicts.add(hole.id);
  }
  z.open = (100 * area) / plateArea;
  if (z.conflicts.size)
    z.issue =
      (d.arrayMode ?? "grid") === "voronoi"
        ? `${z.conflicts.size} 个泰森单元的裂缝宽度不足，请增大最小孔间净距。`
        : `${z.conflicts.size} 个孔的净距不足，请调整中心距或孔径。`;
  return z;
}
