import type { Point } from "./geometry.ts";
export type Kind = "point" | "line" | "curve";
export type ControlChannel = "size" | "density" | "angle" | "shape";
export type Control = {
  id: string;
  kind: Kind;
  nodes: Point[];
  target: number;
  radius: number;
  channel?: ControlChannel;
};
export const names = { point: "点", line: "线", curve: "曲线" };
export const channelNames: Record<ControlChannel, string> = {
  size: "尺寸",
  density: "密度",
  angle: "角度",
  shape: "形状",
};
export const channels: ControlChannel[] = ["size", "density", "angle", "shape"];
export const controlChannel = (control: Control): ControlChannel =>
  control.channel ?? "size";
export function validTarget(channel: ControlChannel, value: number) {
  if (!Number.isFinite(value)) return false;
  if (channel === "size") return value >= 0.01 && value <= 10000;
  if (channel === "density" || channel === "shape")
    return value >= 0 && value <= 1;
  return value >= -3600 && value <= 3600;
}
export function validControl(c: any) {
  const channel: ControlChannel = c?.channel ?? "size";
  return (
    c &&
    typeof c.id === "string" &&
    c.id.length > 0 &&
    Object.hasOwn(names, c.kind) &&
    channels.includes(channel) &&
    validTarget(channel, c.target) &&
    Number.isFinite(c.radius) &&
    c.radius >= 0.01 &&
    c.radius <= 10000 &&
    Array.isArray(c.nodes) &&
    c.nodes.length <= 128 &&
    (c.kind === "point"
      ? c.nodes.length === 1
      : c.kind === "line"
        ? c.nodes.length === 2
        : c.nodes.length >= 3) &&
    c.nodes.every(
      (p: Point) =>
        p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        p.x >= 0 &&
        p.x <= 1 &&
        p.y >= 0 &&
        p.y <= 1,
    ) &&
    new Set(c.nodes.map((p: Point) => `${p.x},${p.y}`)).size === c.nodes.length
  );
}
const mid = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
export function segment(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y,
    v = x * x + y * y,
    t = v
      ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / v))
      : 0;
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t);
}
// Convert interpolating Catmull–Rom spans to cubic Béziers. Bound the deviation by
// testing both control points against the finite chord before de Casteljau splitting.
export function pathMM(nodes: Point[], kind: Kind, w: number, h: number) {
  const ps = nodes.map((p) => ({ x: p.x * w, y: p.y * h }));
  if (kind !== "curve" || ps.length < 3) return ps;
  const out = [ps[0]];
  function split(a: Point, b: Point, c: Point, d: Point, depth: number) {
    if (depth >= 16 || Math.max(segment(b, a, d), segment(c, a, d)) <= 0.05) {
      out.push(d);
      return;
    }
    const ab = mid(a, b),
      bc = mid(b, c),
      cd = mid(c, d),
      l = mid(ab, bc),
      r = mid(bc, cd),
      m = mid(l, r);
    split(a, ab, l, m, depth + 1);
    split(m, r, cd, d, depth + 1);
  }
  for (let i = 0; i + 1 < ps.length; i++) {
    const a = ps[i],
      b = ps[i + 1],
      u = ps[i - 1] || a,
      v = ps[i + 2] || b;
    split(
      a,
      { x: a.x + (b.x - u.x) / 6, y: a.y + (b.y - u.y) / 6 },
      { x: b.x - (v.x - a.x) / 6, y: b.y - (v.y - a.y) / 6 },
      b,
      0,
    );
  }
  return out;
}
export function prepare(
  cs: Control[],
  w: number,
  h: number,
  channel?: ControlChannel,
) {
  return [...cs]
    .filter((control) => !channel || controlChannel(control) === channel)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((c) => {
      const path = pathMM(c.nodes, c.kind, w, h);
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity;
      for (const p of path) {
        left = Math.min(left, p.x);
        right = Math.max(right, p.x);
        top = Math.min(top, p.y);
        bottom = Math.max(bottom, p.y);
      }
      return {
        c,
        path,
        left: left - c.radius,
        right: right + c.radius,
        top: top - c.radius,
        bottom: bottom + c.radius,
      };
    });
}
export function influenced(
  base: number,
  p: Point,
  cs: ReturnType<typeof prepare>,
) {
  let sum = 0,
    weighted = 0,
    strong = 0;
  for (const { c, path, left, right, top, bottom } of cs) {
    if (p.x < left || p.x > right || p.y < top || p.y > bottom) continue;
    let dist = Math.hypot(p.x - path[0].x, p.y - path[0].y);
    for (let i = 1; i < path.length; i++)
      dist = Math.min(dist, segment(p, path[i - 1], path[i]));
    if (dist >= c.radius) continue;
    const t = 1 - dist / c.radius,
      weight = t * t * (3 - 2 * t);
    sum += weight;
    weighted += weight * c.target;
    strong = Math.max(strong, weight);
  }
  return sum ? base + (weighted / sum - base) * strong : base;
}
