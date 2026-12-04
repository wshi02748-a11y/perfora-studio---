import type { Point } from "./geometry.ts";
import { area, grouped, simple, type Shape } from "./shapes.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const numberPattern = "[-+]?(?:\\d*\\.\\d+|\\d+\\.?)(?:[eE][-+]?\\d+)?";

function numbers(value = "") {
  return [...value.matchAll(new RegExp(numberPattern, "g"))].map((match) =>
    Number(match[0]),
  );
}

function clean(points: Point[]) {
  const out: Point[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const previous = out.at(-1);
    if (!previous || Math.hypot(previous.x - point.x, previous.y - point.y) > 1e-7)
      out.push(point);
  }
  if (
    out.length > 2 &&
    Math.hypot(out[0].x - out.at(-1)!.x, out[0].y - out.at(-1)!.y) <= 1e-7
  )
    out.pop();
  return out;
}

function limit(points: Point[], maximum: number) {
  if (points.length <= maximum) return points;
  return Array.from({ length: maximum }, (_, index) => {
    const at = Math.floor((index * points.length) / maximum);
    return points[Math.min(points.length - 1, at)];
  });
}

function transform(element: SVGGraphicsElement, points: Point[]) {
  const matrix = element.getScreenCTM();
  if (!matrix) return [];
  return points.map((point) => {
    const result = new DOMPoint(point.x, point.y).matrixTransform(matrix);
    return { x: result.x, y: result.y };
  });
}

function linearPath(d: string) {
  const tokens = d.match(
    new RegExp(`[a-zA-Z]|${numberPattern}`, "g"),
  );
  if (!tokens?.length) return null;
  const points: Point[] = [];
  let command = "";
  let index = 0;
  let x = 0;
  let y = 0;
  let start = { x: 0, y: 0 };
  const isCommand = (value: string) => /^[a-zA-Z]$/.test(value);
  const nextNumber = () => {
    if (index >= tokens.length || isCommand(tokens[index])) return null;
    return Number(tokens[index++]);
  };
  while (index < tokens.length) {
    if (isCommand(tokens[index])) command = tokens[index++];
    if (!/[MmLlHhVvZz]/.test(command)) return null;
    if (/[Zz]/.test(command)) {
      x = start.x;
      y = start.y;
      command = "";
      continue;
    }
    if (/[Hh]/.test(command)) {
      const value = nextNumber();
      if (value === null) return null;
      x = command === "h" ? x + value : value;
      points.push({ x, y });
      continue;
    }
    if (/[Vv]/.test(command)) {
      const value = nextNumber();
      if (value === null) return null;
      y = command === "v" ? y + value : value;
      points.push({ x, y });
      continue;
    }
    const px = nextNumber();
    const py = nextNumber();
    if (px === null || py === null) return null;
    const relative = command === command.toLowerCase();
    x = relative ? x + px : px;
    y = relative ? y + py : py;
    points.push({ x, y });
    if (/[Mm]/.test(command)) {
      start = { x, y };
      command = relative ? "l" : "L";
    }
  }
  return clean(points);
}

function copyAttribute(source: Element, target: Element, name: string) {
  const value = source.getAttribute(name);
  if (value !== null) target.setAttribute(name, value);
}

function sanitizedSvg(source: SVGSVGElement) {
  const root = document.createElementNS(SVG_NS, "svg");
  for (const name of ["viewBox", "width", "height", "preserveAspectRatio"])
    copyAttribute(source, root, name);
  if (!root.getAttribute("viewBox")) {
    const width = Number.parseFloat(source.getAttribute("width") || "100");
    const height = Number.parseFloat(source.getAttribute("height") || "100");
    root.setAttribute(
      "viewBox",
      `0 0 ${Number.isFinite(width) && width > 0 ? width : 100} ${
        Number.isFinite(height) && height > 0 ? height : 100
      }`,
    );
  }
  root.setAttribute("width", "800");
  root.setAttribute("height", "800");
  root.style.cssText =
    "position:fixed;left:-10000px;top:-10000px;width:800px;height:800px;opacity:0;pointer-events:none";

  const geometryAttributes: Record<string, string[]> = {
    path: ["d", "transform"],
    polygon: ["points", "transform"],
    polyline: ["points", "transform"],
    rect: ["x", "y", "width", "height", "rx", "ry", "transform"],
    circle: ["cx", "cy", "r", "transform"],
    ellipse: ["cx", "cy", "rx", "ry", "transform"],
  };
  const walk = (node: Element, parent: SVGElement) => {
    for (const child of node.children) {
      const tag = child.localName.toLowerCase();
      if (tag === "g") {
        const group = document.createElementNS(SVG_NS, "g");
        copyAttribute(child, group, "transform");
        parent.append(group);
        walk(child, group);
        continue;
      }
      const attributes = geometryAttributes[tag];
      if (!attributes) continue;
      if (tag === "path") {
        const d = child.getAttribute("d") || "";
        const subpaths = d.match(/[Mm][^Mm]*/g) ?? [];
        for (const subpath of subpaths) {
          if (!/[Zz]/.test(subpath)) continue;
          const element = document.createElementNS(SVG_NS, "path");
          element.setAttribute("d", subpath);
          copyAttribute(child, element, "transform");
          element.dataset.importGeometry = "path";
          parent.append(element);
        }
        continue;
      }
      const element = document.createElementNS(SVG_NS, tag);
      for (const attribute of attributes) copyAttribute(child, element, attribute);
      element.dataset.importGeometry = tag;
      parent.append(element);
    }
  };
  walk(source, root);
  return root;
}

function polygonPoints(element: SVGGraphicsElement) {
  const values = numbers(element.getAttribute("points") || "");
  return Array.from({ length: Math.floor(values.length / 2) }, (_, index) => ({
    x: values[index * 2],
    y: values[index * 2 + 1],
  }));
}

function rectPoints(element: SVGGraphicsElement, maximum: number) {
  const x = Number(element.getAttribute("x") || 0);
  const y = Number(element.getAttribute("y") || 0);
  const width = Number(element.getAttribute("width") || 0);
  const height = Number(element.getAttribute("height") || 0);
  const radiusX = Math.min(
    width / 2,
    Math.max(0, Number(element.getAttribute("rx") || element.getAttribute("ry") || 0)),
  );
  const radiusY = Math.min(
    height / 2,
    Math.max(0, Number(element.getAttribute("ry") || element.getAttribute("rx") || 0)),
  );
  if (!(width > 0 && height > 0)) return [];
  if (!(radiusX > 0 && radiusY > 0))
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  const perCorner = Math.max(2, Math.floor(maximum / 4));
  const corners = [
    { x: x + width - radiusX, y: y + radiusY, start: -Math.PI / 2 },
    { x: x + width - radiusX, y: y + height - radiusY, start: 0 },
    { x: x + radiusX, y: y + height - radiusY, start: Math.PI / 2 },
    { x: x + radiusX, y: y + radiusY, start: Math.PI },
  ];
  return corners.flatMap((corner) =>
    Array.from({ length: perCorner }, (_, index) => {
      const angle = corner.start + (Math.PI / 2) * (index / perCorner);
      return {
        x: corner.x + Math.cos(angle) * radiusX,
        y: corner.y + Math.sin(angle) * radiusY,
      };
    }),
  );
}

function ellipsePoints(element: SVGGraphicsElement, maximum: number) {
  const circle = element.localName === "circle";
  const cx = Number(element.getAttribute("cx") || 0);
  const cy = Number(element.getAttribute("cy") || 0);
  const rx = Number(element.getAttribute(circle ? "r" : "rx") || 0);
  const ry = Number(element.getAttribute(circle ? "r" : "ry") || 0);
  if (!(rx > 0 && ry > 0)) return [];
  const count = Math.max(12, Math.min(maximum, 64));
  return Array.from({ length: count }, (_, index) => {
    const angle = (index * Math.PI * 2) / count;
    return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry };
  });
}

function pathPoints(element: SVGPathElement, maximum: number) {
  const d = element.getAttribute("d") || "";
  const exact = linearPath(d);
  if (exact?.length) return exact;
  const length = element.getTotalLength();
  if (!(length > 0)) return [];
  const count = Math.max(24, Math.min(512, maximum * 4));
  return Array.from({ length: count }, (_, index) => {
    const point = element.getPointAtLength((index * length) / count);
    return { x: point.x, y: point.y };
  });
}

export function parseSvgContours(
  sourceText: string,
  maximumNodes = 128,
  maximumContours = 32,
) {
  if (sourceText.length > 2_000_000)
    throw new Error("SVG 文件过大，请控制在 2 MB 以内。");
  const parsed = new DOMParser().parseFromString(sourceText, "image/svg+xml");
  if (
    parsed.querySelector("parsererror") ||
    parsed.documentElement.localName.toLowerCase() !== "svg"
  )
    throw new Error("无法解析 SVG，请确认文件格式正确。");
  const root = sanitizedSvg(parsed.documentElement as unknown as SVGSVGElement);
  document.body.append(root);
  try {
    const contours: Point[][] = [];
    for (const node of root.querySelectorAll<SVGGraphicsElement>(
      "[data-import-geometry]",
    )) {
      const kind = node.dataset.importGeometry;
      let points: Point[] = [];
      if (kind === "path")
        points = pathPoints(node as SVGPathElement, maximumNodes);
      else if (kind === "polygon" || kind === "polyline") {
        points = polygonPoints(node);
        if (
          kind === "polyline" &&
          points.length > 2 &&
          Math.hypot(
            points[0].x - points.at(-1)!.x,
            points[0].y - points.at(-1)!.y,
          ) > 1e-6
        )
          continue;
      } else if (kind === "rect") points = rectPoints(node, maximumNodes);
      else if (kind === "circle" || kind === "ellipse")
        points = ellipsePoints(node, maximumNodes);
      points = clean(limit(transform(node, points), maximumNodes));
      if (points.length >= 3 && simple(points)) contours.push(points);
      if (contours.length >= maximumContours) break;
    }
    if (!contours.length)
      throw new Error(
        "SVG 中没有可用的闭合路径。支持 path、polygon、闭合 polyline、rect、circle 和 ellipse。",
      );
    return contours.sort((a, b) => area(b) - area(a));
  } finally {
    root.remove();
  }
}

export function fitSvgToCanvas(
  contours: Point[][],
  width: number,
  height: number,
  padding = 0.05,
) {
  const all = contours.flat();
  const minX = Math.min(...all.map((point) => point.x));
  const maxX = Math.max(...all.map((point) => point.x));
  const minY = Math.min(...all.map((point) => point.y));
  const maxY = Math.max(...all.map((point) => point.y));
  const sourceWidth = maxX - minX;
  const sourceHeight = maxY - minY;
  if (!(sourceWidth > 1e-9 && sourceHeight > 1e-9))
    throw new Error("SVG 轮廓尺寸过小。");
  const usableWidth = width * Math.max(0.05, 1 - padding * 2);
  const usableHeight = height * Math.max(0.05, 1 - padding * 2);
  const scale = Math.min(usableWidth / sourceWidth, usableHeight / sourceHeight);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return contours.map((contour) =>
    contour.map((point) => ({
      x: 0.5 + ((point.x - centerX) * scale) / width,
      y: 0.5 + ((point.y - centerY) * scale) / height,
    })),
  );
}

export function svgContoursToShape(contours: Point[][]): Shape {
  const all = contours.flat();
  const minX = Math.min(...all.map((point) => point.x));
  const maxX = Math.max(...all.map((point) => point.x));
  const minY = Math.min(...all.map((point) => point.y));
  const maxY = Math.max(...all.map((point) => point.y));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const radius =
    Math.max(
      ...all.map((point) =>
        Math.hypot(point.x - centerX, point.y - centerY),
      ),
    ) || 1;
  return grouped(
    contours.slice(0, 16).map((contour) => ({
      kind: "custom" as const,
      points: limit(
        contour.map((point) => ({
          x: (point.x - centerX) / radius,
          y: (point.y - centerY) / radius,
        })),
        32,
      ),
    })),
  );
}
