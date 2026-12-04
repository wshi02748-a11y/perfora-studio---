import { area, simple } from "./shapes.ts";
import type { Point } from "./geometry.ts";

export type CanvasRegion = {
  id: string;
  name?: string;
  kind?: "custom" | "roundedRect" | "svg";
  points: Point[];
};

export type CanvasEditTab = "boundary" | "keepout";
export type CanvasEditTool = "nodes" | "move" | "pen" | "rounded";
export type CanvasEditState = {
  tab: CanvasEditTab;
  tool: CanvasEditTool;
  selected: string;
  radius: number;
};

const EPS = 1e-9;

export const rectangleBoundary = (): Point[] => [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function validCanvasPath(value: unknown): value is Point[] {
  if (!Array.isArray(value) || value.length < 3 || value.length > 128)
    return false;
  if (
    !value.every(
      (p) =>
        p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        p.x >= 0 &&
        p.x <= 1 &&
        p.y >= 0 &&
        p.y <= 1,
    )
  )
    return false;
  return simple(value);
}

export function validCanvasRegion(value: unknown): value is CanvasRegion {
  const r = value as CanvasRegion;
  return (
    !!r &&
    typeof r.id === "string" &&
    r.id.length > 0 &&
    r.id.length <= 100 &&
    (r.name === undefined ||
      (typeof r.name === "string" && r.name.length <= 80)) &&
    (r.kind === undefined ||
      r.kind === "custom" ||
      r.kind === "roundedRect" ||
      r.kind === "svg") &&
    validCanvasPath(r.points)
  );
}

export function toMillimetres(points: Point[], width: number, height: number) {
  return points.map((p) => ({ x: p.x * width, y: p.y * height }));
}

export function signedArea(points: Point[]) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function pointOnSegment(p: Point, a: Point, b: Point) {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  if (Math.abs(cross) > EPS) return false;
  return (
    p.x >= Math.min(a.x, b.x) - EPS &&
    p.x <= Math.max(a.x, b.x) + EPS &&
    p.y >= Math.min(a.y, b.y) - EPS &&
    p.y <= Math.max(a.y, b.y) + EPS
  );
}

export function pointInPolygon(point: Point, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i];
    if (pointOnSegment(point, a, b)) return true;
    if (
      (a.y > point.y) !== (b.y > point.y) &&
      point.x <
        ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

export function pointSegmentDistance(p: Point, a: Point, b: Point) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const length2 = vx * vx + vy * vy;
  if (length2 <= EPS) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / length2),
  );
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function pointBoundaryDistance(point: Point, polygon: Point[]) {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++)
    best = Math.min(
      best,
      pointSegmentDistance(point, polygon[i], polygon[(i + 1) % polygon.length]),
    );
  return best;
}

function orientation(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function properIntersection(a: Point, b: Point, c: Point, d: Point) {
  const abC = orientation(a, b, c), abD = orientation(a, b, d);
  const cdA = orientation(c, d, a), cdB = orientation(c, d, b);
  return (
    ((abC > EPS && abD < -EPS) || (abC < -EPS && abD > EPS)) &&
    ((cdA > EPS && cdB < -EPS) || (cdA < -EPS && cdB > EPS))
  );
}

function segmentsTouch(a: Point, b: Point, c: Point, d: Point) {
  if (properIntersection(a, b, c, d)) return true;
  return (
    pointOnSegment(a, c, d) ||
    pointOnSegment(b, c, d) ||
    pointOnSegment(c, a, b) ||
    pointOnSegment(d, a, b)
  );
}

export function polygonsTouch(a: Point[], b: Point[]) {
  if (a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a)))
    return true;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (
        segmentsTouch(
          a[i],
          a[(i + 1) % a.length],
          b[j],
          b[(j + 1) % b.length],
        )
      )
        return true;
  return false;
}

export function polygonBoundaryDistance(a: Point[], b: Point[]) {
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (
        segmentsTouch(
          a[i],
          a[(i + 1) % a.length],
          b[j],
          b[(j + 1) % b.length],
        )
      )
        return 0;
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    for (let j = 0; j < b.length; j++)
      best = Math.min(
        best,
        pointSegmentDistance(p, b[j], b[(j + 1) % b.length]),
      );
  }
  for (let i = 0; i < b.length; i++) {
    const p = b[i];
    for (let j = 0; j < a.length; j++)
      best = Math.min(
        best,
        pointSegmentDistance(p, a[j], a[(j + 1) % a.length]),
      );
  }
  return best;
}

export function polygonInside(inner: Point[], outer: Point[]) {
  if (!inner.every((p) => pointInPolygon(p, outer))) return false;
  for (let i = 0; i < inner.length; i++)
    for (let j = 0; j < outer.length; j++)
      if (
        properIntersection(
          inner[i],
          inner[(i + 1) % inner.length],
          outer[j],
          outer[(j + 1) % outer.length],
        )
      )
        return false;
  // A long edge can bridge a concavity without placing a vertex outside.
  return inner.every((a, i) => {
    const b = inner[(i + 1) % inner.length];
    return [0.25, 0.5, 0.75].every((t) =>
      pointInPolygon(
        { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        outer,
      ),
    );
  });
}

export function circleFits(
  center: Point,
  radius: number,
  boundary: Point[],
  margin: number,
  keepouts: Point[][],
  clearance: number,
) {
  if (
    !pointInPolygon(center, boundary) ||
    pointBoundaryDistance(center, boundary) + EPS < radius + margin
  )
    return false;
  for (const keepout of keepouts)
    if (
      pointInPolygon(center, keepout) ||
      pointBoundaryDistance(center, keepout) < radius + clearance - EPS
    )
      return false;
  return true;
}

export function polygonFits(
  polygon: Point[],
  boundary: Point[],
  margin: number,
  keepouts: Point[][],
  clearance: number,
) {
  if (
    !polygonInside(polygon, boundary) ||
    (margin > 0 &&
      polygonBoundaryDistance(polygon, boundary) < margin - EPS)
  )
    return false;
  for (const keepout of keepouts)
    if (
      polygonsTouch(polygon, keepout) ||
      (clearance > 0 &&
        polygonBoundaryDistance(polygon, keepout) < clearance - EPS)
    )
      return false;
  return true;
}

export function roundedRectangle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number,
  width: number,
  height: number,
  steps = 6,
) {
  const left = Math.min(x1, x2), right = Math.max(x1, x2);
  const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
  const r = Math.max(0, Math.min(radius, (right - left) / 2, (bottom - top) / 2));
  if (right - left < EPS || bottom - top < EPS) return [];
  if (r < EPS)
    return [
      { x: left / width, y: top / height },
      { x: right / width, y: top / height },
      { x: right / width, y: bottom / height },
      { x: left / width, y: bottom / height },
    ];
  const corners = [
    { x: right - r, y: top + r, start: -Math.PI / 2 },
    { x: right - r, y: bottom - r, start: 0 },
    { x: left + r, y: bottom - r, start: Math.PI / 2 },
    { x: left + r, y: top + r, start: Math.PI },
  ];
  const out: Point[] = [];
  for (const corner of corners)
    for (let i = 0; i <= steps; i++) {
      const angle = corner.start + (Math.PI / 2) * (i / steps);
      out.push({
        x: (corner.x + Math.cos(angle) * r) / width,
        y: (corner.y + Math.sin(angle) * r) / height,
      });
    }
  return out;
}

export function boundaryArea(points: Point[]) {
  return area(points);
}
