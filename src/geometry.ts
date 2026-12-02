import {
  groupArea, groupGap, interiorGap,
  validMorph,
  groupInterpolator,
  simple,
  type Morph,
} from "./shapes.ts";
import {
  influenced,
  prepare,
  validControl,
  type Control,
} from "./controllers.ts";
export type Point = { x: number; y: number };
export type Design = {
  version: 2;
  morph?: Morph;
  controllers: Control[];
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
    validPoint(d.a) &&
    validPoint(d.b) &&
    Array.isArray(d.last) &&
    d.last.length === 2 &&
    d.last.every(validPoint) &&
    Math.hypot(d.last[0].x - d.last[1].x, d.last[0].y - d.last[1].y) > 1e-10
  );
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
  if (cols * rows > 20000)
    return fail("阵列超过 20,000 个候选孔，请增大中心距或缩小面板。");
  let { a, b } = d;
  if (Math.hypot(a.x - b.x, a.y - b.y) <= 1e-8) [a, b] = d.last;
  const vx = (b.x - a.x) * w,
    vy = (b.y - a.y) * h,
    L = vx * vx + vy * vy;
  const fields = prepare(d.controllers, w, h);
  const m = d.morph;
  if (m && m.mode !== "base" && m.mix > 0 && (m.base.extra?.length ?? 0) !== (m.target.extra?.length ?? 0))
    return fail("形状过渡需要两端的子路径数量一致，请补齐路径或选择「仅起始形状」。");
  const usePoly =
    m &&
    !(
      m.base.kind === "circle" &&
      !m.base.extra?.length &&
      ((m.target.kind === "circle" && !m.target.extra?.length) || m.mode === "base" || m.mix === 0)
    );
  if (usePoly && rows * cols > 4000)
    return fail("自定义轮廓最多支持 4000 个候选孔，请增大中心距。");
  const shape = usePoly ? groupInterpolator(m) : null;
  if (shape && rows * cols * shape(0.5).flat().length ** 2 > 9000000)
    return fail("轮廓节点与孔数过多，请简化曲线或增大中心距。");
  const cached = new Map<number, { paths: Point[][]; area: number; gap: number }>();
  const toRadians = (degrees: number) => (degrees % 360) * Math.PI / 180;
  const angle = toRadians(d.gridAngle ?? 0);
  const cs = Math.cos(angle), sn = Math.sin(angle);
  const centerX = w / 2 + (d.offsetX ?? 0), centerY = h / 2 - (d.offsetZ ?? 0);
  const step = toRadians(d.stepAngle ?? 0);
  const shiftColumn = d.shiftBy === "column";
  const offsetAt = (index: number) =>
    (d.shiftMode === "alternate" ? index % 2 : index) * (d.stepOffset ?? 0);
  let area = 0;
  for (let j = 0; j < rows; j++) {
    const offset =
        d.layout === "stagger" && rows > 1 ? ((j % 2 ? 1 : -1) * p) / 4 : 0,
      rowX = offset + (shiftColumn ? 0 : offsetAt(j)),
      rowY = (j - (rows - 1) / 2) * dy;
    for (let i = 0; i < cols; i++) {
      const localX = (i - (cols - 1) / 2) * p + rowX,
        localY = rowY - (shiftColumn ? offsetAt(i) : 0),
        x = centerX + cs * localX + sn * localY,
        y = centerY - sn * localX + cs * localY,
        t = clamp(((x - a.x * w) * vx + (y - a.y * h) * vy) / L, 0, 1),
        r = influenced(d.min + (d.max - d.min) * t, { x, y }, fields) / 2;
      if (shape && m) {
        const u =
          m.mode === "base" ? 0 : m.mode === "uniform" ? m.mix : t * m.mix;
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
        const orientation = angle + step * (d.rotateBy === "column" ? i : j);
        const cos = Math.cos(orientation), sin = Math.sin(orientation);
        const rings = profile.paths.map(path => path.map((v) => ({
          x: x + (v.x * cos + v.y * sin) * r,
          y: y + (-v.x * sin + v.y * cos) * r,
        })));
        if (
          rings.some(poly => poly.some(
            (v) => Math.min(v.x, w - v.x, v.y, h - v.y) < d.margin - 1e-9,
          ))
        )
          continue;
        const id = j * cols + i;
        z.holes.push({ x, y, r, id, poly: rings[0], ...(rings.length > 1 ? {rings} : {}) });
        if (Number.isFinite(profile.gap)) {
          const g = profile.gap * r;
          z.gap = Math.min(z.gap ?? Infinity, g);
          if (g < d.web - 1e-9) z.conflicts.add(id);
        }
        area += profile.area * r * r;
        continue;
      }
      if (Math.min(x, w - x, y, h - y) + 1e-9 < d.margin + r) continue;
      z.holes.push({ x, y, r, id: j * cols + i });
      area += Math.PI * r * r;
    }
  }
  if (!z.holes.length) return fail("没有可容纳的完整孔，请减小留白或孔径。");
  const root = tree([...z.holes]);
  for (const hole of z.holes) {
    const g = nearest(hole, root);
    if (!Number.isFinite(g)) continue;
    z.gap = Math.min(z.gap ?? Infinity, g);
    if ((hole.poly && g <= 1e-9) || g < d.web - 1e-9) z.conflicts.add(hole.id);
  }
  z.open = (100 * area) / (w * h);
  if (z.conflicts.size)
    z.issue = `${z.conflicts.size} 个孔的净距不足，请调整中心距或孔径。`;
  return z;
}
