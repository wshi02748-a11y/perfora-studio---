import type { Point } from "./geometry.ts";
export const shapes = {
  circle: "圆形",
  hex: "六边形",
  rect: "矩形",
  diamond: "菱形",
  triangle: "三角形",
  slot: "长圆槽",
  chevron: "折角",
  cross: "十字",
  star: "五角星",
  petal: "尖瓣",
  custom: "手绘轮廓",
};
export type Contour = {
  kind: keyof typeof shapes;
  points?: Point[];
  bends?: (Point | null)[];
};
export type Shape = Contour & { extra?: Contour[] };
export function parts({extra = [], ...first}: Shape): Contour[] {
  return [first, ...extra];
}
export function grouped(contours: Contour[]): Shape {
  const [first, ...extra] = contours;
  return extra.length ? { ...first, extra } : first;
}
export function pathData(rings: Point[][]) {
  return rings.map(ring => `M${pointsText(ring)}Z`).join(" ");
}
export type Morph = {
  base: Shape;
  target: Shape;
  mode: "base" | "gradient" | "uniform";
  mix: number;
};
export const defaultMorph: Morph = {
  base: { kind: "circle" },
  target: { kind: "hex" },
  mode: "base",
  mix: 1,
};
const pair = (x: number, y: number) => ({ x, y }),
  dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y),
  lerp = (a: Point, b: Point, t: number) =>
    pair(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const pointsText = (ps: Point[]) =>
  ps.map((p) => `${p.x},${p.y}`).join(" ");
const regular = (n: number, ang: number, inner = 1) =>
  Array.from({ length: n }, (_, i) => {
    const a = ang + (i * 2 * Math.PI) / n,
      r = i % 2 ? inner : 1;
    return pair(r * Math.cos(a), r * Math.sin(a));
  });
const signed = (ps: Point[]) =>
  ps.reduce((a, p, i) => {
    const q = ps[(i + 1) % ps.length];
    return a + p.x * q.y - q.x * p.y;
  }, 0) / 2;
export const area = (ps: Point[]) => Math.abs(signed(ps));
const orient = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const eps = 1e-10;
function hit(a: Point, b: Point, c: Point, d: Point) {
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) - eps ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) - eps ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) - eps ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y) - eps
  )
    return false;
  const sign = (x: number) => (x > eps ? 1 : x < -eps ? -1 : 0);
  return (
    sign(orient(a, b, c)) * sign(orient(a, b, d)) <= 0 &&
    sign(orient(c, d, a)) * sign(orient(c, d, b)) <= 0
  );
}
export function simple(ps: Point[]) {
  const n = ps.length;
  if (n < 3 || area(ps) < 1e-7) return false;
  for (let i = 0; i < n; i++) {
    const a = ps[i],
      b = ps[(i + 1) % n],
      prev = ps[(i + n - 1) % n];
    if (
      dist(a, b) < 1e-7 ||
      (Math.abs(orient(prev, a, b)) < eps &&
        (prev.x - a.x) * (b.x - a.x) + (prev.y - a.y) * (b.y - a.y) > 0)
    )
      return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (hit(a, b, ps[j], ps[(j + 1) % n])) return false;
    }
  }
  return true;
}
export function normalized(ps: Point[]) {
  const xs = ps.map((p) => p.x),
    ys = ps.map((p) => p.y),
    cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const rr = Math.max(...ps.map((p) => Math.hypot(p.x - cx, p.y - cy))) || 1;
  let out = ps.map((p) => pair((p.x - cx) / rr, (p.y - cy) / rr));
  if (signed(out) < 0) out.reverse();
  return out;
}
export function flatten(ps: Point[], bends?: (Point | null)[]) {
  if (!bends?.some(Boolean)) return ps;
  const out: Point[] = [];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i],
      b = ps[(i + 1) % ps.length],
      c = bends[i];
    out.push(a);
    if (!c) continue;
    const n = Math.max(
      2,
      Math.ceil(
        Math.sqrt(Math.hypot(a.x - 2 * c.x + b.x, a.y - 2 * c.y + b.y) / 0.012),
      ),
    );
    for (let j = 1; j < n; j++) {
      const t = j / n;
      out.push(lerp(lerp(a, c, t), lerp(c, b, t), t));
    }
  }
  return out;
}
export function outline(s: Shape): Point[] {
  switch (s.kind) {
    case "custom":
      return normalized(flatten(s.points!, s.bends));
    case "circle":
      return regular(32, -Math.PI / 2);
    case "rect": return normalized([pair(-1,-.62),pair(1,-.62),pair(1,.62),pair(-1,.62)]);
    case "diamond":
      return regular(4, -Math.PI / 2);
    case "hex":
      return regular(6, 0);
    case "triangle":
      return normalized(regular(3, -Math.PI / 2));
    case "star":
      return regular(10, -Math.PI / 2, 0.46);
    case "petal": {
      const upper = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return pair(-1 + 2 * t, -Math.sin(Math.PI * t) * .38);
      });
      const lower = Array.from({ length: 7 }, (_, i) => {
        const t = (i + 1) / 8;
        return pair(1 - 2 * t, Math.sin(Math.PI * t) * .38);
      });
      return normalized([...upper, ...lower]);
    }
    case "cross":
      return normalized(
        [
          [-0.32, -1],
          [0.32, -1],
          [0.32, -0.32],
          [1, -0.32],
          [1, 0.32],
          [0.32, 0.32],
          [0.32, 1],
          [-0.32, 1],
          [-0.32, 0.32],
          [-1, 0.32],
          [-1, -0.32],
          [-0.32, -0.32],
        ].map(([x, y]) => pair(x, y)),
      );
    case "chevron":
      return normalized(
        [
          [-1, -0.65],
          [0, -0.1],
          [1, -0.65],
          [1, 0.05],
          [0, 0.7],
          [-1, 0.05],
        ].map(([x, y]) => pair(x, y)),
      );
    case "slot":
      return normalized(
        [0, 1].flatMap((k) =>
          Array.from({ length: 13 }, (_, i) => {
            const a = (i / 12 + k - 0.5) * Math.PI;
            return pair(
              (k ? -0.65 : 0.65) + 0.35 * Math.cos(a),
              0.35 * Math.sin(a),
            );
          }),
        ),
      );
  }
}
const ok = (s: any) =>
  s &&
  Object.hasOwn(shapes, s.kind) &&
  (s.kind !== "custom" ||
    (Array.isArray(s.points) &&
      s.points.length >= 3 &&
      s.points.length <= 32 &&
      s.points.every(
        (p: Point) =>
          p &&
          Number.isFinite(p.x) &&
          Number.isFinite(p.y) &&
          Math.abs(p.x) <= 1.001 &&
          Math.abs(p.y) <= 1.001,
      ) &&
      (!s.bends ||
        (Array.isArray(s.bends) &&
          s.bends.length === s.points.length &&
          s.bends.every(
            (p: Point | null) =>
              p === null ||
              (p &&
                Number.isFinite(p.x) &&
                Number.isFinite(p.y) &&
                Math.abs(p.x) <= 1.001 &&
                Math.abs(p.y) <= 1.001),
          ))) &&
      simple(flatten(s.points, s.bends))));
export function rawPoints(s: Contour) {
  return s.kind === "custom" ? s.points! : outline(s);
}
export function rawRings(s: Shape) {
  return parts(s).map(c => flatten(rawPoints(c), c.bends));
}
export function ringsOf(s: Shape) {
  if (!s.extra?.length) return [outline(s)];
  const rings = rawRings(s), all = rings.flat();
  const xs = all.map(p => p.x), ys = all.map(p => p.y);
  const cx = (Math.min(...xs)+Math.max(...xs))/2, cy = (Math.min(...ys)+Math.max(...ys))/2;
  const radius = Math.max(...all.map(p => Math.hypot(p.x-cx,p.y-cy))) || 1;
  return rings.map(ring => {
    const points = ring.map(p => pair((p.x-cx)/radius,(p.y-cy)/radius));
    return signed(points) < 0 ? points.reverse() : points;
  });
}
function validShape(s: Shape) {
  if (!ok(s)) return false;
  if (s.extra === undefined) return true;
  return Array.isArray(s.extra) && s.extra.length <= 15 &&
    s.extra.every(c => ok(c) && !Object.hasOwn(c, "extra")) && interiorGap(rawRings(s)) > 1e-9;
}
export function validMorph(m: any) {
  return (
    m &&
    validShape(m.base) &&
    validShape(m.target) &&
    ["base", "uniform", "gradient"].includes(m.mode) &&
    Number.isFinite(m.mix) &&
    m.mix >= 0 &&
    m.mix <= 1
  );
}
// Preserve the corners of both end contours by merging their normalized perimeter breakpoints.
function walk(ps: Point[]) {
  const knots = [0];
  for (let i = 0; i < ps.length; i++)
    knots.push(knots[i] + dist(ps[i], ps[(i + 1) % ps.length]));
  const k = knots.map((v) => v / knots.at(-1)!);
  return {
    k: k.slice(0, -1),
    at: (u: number) => {
      u = ((u % 1) + 1) % 1;
      let i = 0;
      while (i < ps.length - 1 && u >= k[i + 1]) i++;
      return lerp(
        ps[i],
        ps[(i + 1) % ps.length],
        (u - k[i]) / (k[i + 1] - k[i]),
      );
    },
  };
}
export function interpolator(m: Morph) {
  return interpolatePair(outline(m.base), outline(m.target));
}
export function groupInterpolator(m: Morph) {
  const base = ringsOf(m.base), target = ringsOf(m.target);
  if (m.mode === "base" || m.mix === 0 || base.length !== target.length) return () => base;
  const pairs = base.map((ring,i) => interpolatePair(ring,target[i]));
  return (t: number) => pairs.map(fn => fn(t));
}
function interpolatePair(a: Point[], b: Point[]) {
  const aw = walk(a),
    bw = walk(b);
  let shift = 0,
    best = Infinity;
  for (const offset of bw.k) {
    let cost = 0;
    for (let i = 0; i < 32; i++)
      cost += dist(aw.at(i / 32), bw.at(i / 32 + offset)) ** 2;
    if (cost < best) {
      best = cost;
      shift = offset;
    }
  }
  const ks = [...aw.k, ...bw.k.map((v) => (v - shift + 1) % 1)]
      .sort((x, y) => x - y)
      .filter((v, i, l) => !i || v - l[i - 1] > 1e-8)
      .filter((v) => v < 1 - 1e-8),
    pairs = ks.map((v) => [aw.at(v), bw.at(v + shift)]);
  return (t: number) =>
    t <= 0 ? a : t >= 1 ? b : pairs.map(([a, b]) => lerp(a, b, t));
}
function inside(p: Point, ps: Point[]) {
  let inn = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    let a = ps[i],
      b = ps[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inn = !inn;
  }
  return inn;
}
function ptSq(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y,
    t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)),
    );
  return (p.x - a.x - t * x) ** 2 + (p.y - a.y - t * y) ** 2;
}
export function polygonGap(a: Point[], b: Point[]) {
  if (inside(a[0], b) || inside(b[0], a)) return 0;
  return boundaryGap(a,b);
}
function boundaryGap(a: Point[], b: Point[]) {
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    const p = a[i],
      q = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const x = b[j],
        y = b[(j + 1) % b.length];
      const dx = Math.max(
          0,
          Math.min(p.x, q.x) - Math.max(x.x, y.x),
          Math.min(x.x, y.x) - Math.max(p.x, q.x),
        ),
        dy = Math.max(
          0,
          Math.min(p.y, q.y) - Math.max(x.y, y.y),
          Math.min(x.y, y.y) - Math.max(p.y, q.y),
        );
      if (dx * dx + dy * dy >= best) continue;
      if (!dx && !dy && hit(p, q, x, y)) return 0;
      best = Math.min(
        best,
        ptSq(p, x, y),
        ptSq(q, x, y),
        ptSq(x, p, q),
        ptSq(y, p, q),
      );
    }
  }
  return Math.sqrt(best);
}

export function interiorGap(rings: Point[][]) {
  let best = Infinity;
  for (let i=0;i<rings.length;i++) for (let j=0;j<i;j++)
    best = Math.min(best, boundaryGap(rings[i],rings[j]));
  return best;
}
function filled(p: Point, rings: Point[][]) {
  return rings.filter(r => inside(p,r)).length % 2 === 1;
}
export function groupArea(rings: Point[][]) {
  return rings.reduce((sum,r,i) => sum + area(r) *
    (filled(r[0],rings.filter((_,j) => j!==i)) ? -1 : 1),0);
}
export function groupGap(a: Point[][], b: Point[][]) {
  if (a.some(r => filled(r[0],b)) || b.some(r => filled(r[0],a))) return 0;
  let best = Infinity;
  for (const ra of a) for (const rb of b) best = Math.min(best,boundaryGap(ra,rb));
  return best;
}

