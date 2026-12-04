import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { coords, nearest, SnapButton, SnapMark, useSnap, type Target } from "./Snap";
import type { PointerEvent as PE } from "react";
import {
  clamp,
  changePoint,
  type Design,
  type Point,
  type Result,
} from "./geometry";
import {
  channelNames,
  controlChannel,
  names,
  pathMM,
  validTarget,
  type ControlChannel,
  type Kind,
  type Control,
} from "./controllers";
import { Icon } from "./icons";
import { pathData } from "./shapes";
import {
  rectangleBoundary,
  roundedRectangle,
  validCanvasPath,
  type CanvasEditState,
  type CanvasRegion,
} from "./canvas";
export type Tool = Kind | "select" | "pan" | "ruler" | "zoom" | "base" | "free";
type Props = {
  d: Design;
  r: Result;
  tool: Tool;
  setTool: (t: Tool) => void;
  selected: string | null;
  select: (id: string | null) => void;
  edit: (d: Design) => void;
  begin: () => void;
  end: () => void;
  message: (s: string) => void;
  help: boolean;
  closeHelp: () => void;
  defaults: { target: number; radius: number; channel: ControlChannel };
  showRange: boolean;
  revision: number;
  canvasEdit: CanvasEditState | null;
  setCanvasEdit: (state: CanvasEditState | null) => void;
};
type Drag = {
  id: number;
  start: Point;
  pan: Point;
  design: Design;
  obj?: string;
  index?: number;
  base?: "a" | "b";
  freeIndex?: number;
  canvasMode?: "node" | "move" | "rounded";
  canvasTarget?: "boundary" | string;
  canvasIndex?: number;
  canvasPoints?: Point[];
  canvasAnchor?: number;
  canvasStart?: Point;
  targets: Target[];
  anchor?: number;
};
const channelColors: Record<ControlChannel, string> = {
  size: "#f7bb3b",
  density: "#35cbe0",
  angle: "#b59bff",
  shape: "#73df9a",
};
const hints: Record<Tool, string> = {
  select: "单击选择控制器 · 拖动节点或线身",
  pan: "拖动画布平移",
  zoom: "单击放大 · Alt + 单击缩小",
  ruler: "单击两点测量距离",
  point: "单击板内放置控制点",
  line: "依次单击线段的两个端点",
  curve: "单击添加节点 · Enter 或双击完成 · Esc 取消",
  base: "拖动 A / B 调整基础线性渐变",
  free: "单击添加点位 · 拖动调整 · Alt + 单击删除",
};
const canvasHints: Record<CanvasEditState["tool"], string> = {
  nodes: "拖动黄色节点调整当前外边界或禁孔区域",
  move: "拖动区域填充整体移动，所有节点保持相对位置",
  pen: "单击放点 · 点击首点、双击或按 Enter 闭合 · Esc 取消",
  rounded: "在主图板内拖出圆角矩形",
};
export function Board(p: Props) {
  const { d, r, tool } = p;
  const snap = useSnap("board");
  const host = useRef<HTMLDivElement>(null),
    svg = useRef<SVGSVGElement>(null),
    drag = useRef<Drag | null>(null),
    [size, S] = useState({ w: 700, h: 700 }),
    [z, Z] = useState(1),
    [pan, P] = useState({ x: 0, y: 0 }),
    [draft, D] = useState<Point[]>([]),
    [canvasDraft, CanvasDraft] = useState<Point[]>([]),
    [canvasRounded, CanvasRounded] = useState<{
      start: Point;
      current: Point;
    } | null>(null),
    [hover, H] = useState<Point | null>(null),
    [measure, M] = useState<Point[]>([]);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) =>
      S({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    o.observe(host.current!);
    return () => o.disconnect();
  }, []);
  const w = Number.isFinite(d.width) && d.width > 0 ? d.width : 180,
    h = Number.isFinite(d.height) && d.height > 0 ? d.height : 180,
    s = Math.max(0.001, Math.min((size.w - 40) / w, (size.h - 94) / h)) * z,
    ox = (size.w - w * s) / 2 + pan.x,
    oy = (size.h - h * s) / 2 + pan.y;
  const outline = r.outline.length
    ? r.outline
    : [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ];
  const boundaryPoints = d.boardBoundary ?? rectangleBoundary();
  const activeRegion =
    (d.keepouts ?? []).find(
      (region) => region.id === p.canvasEdit?.selected,
    ) ?? d.keepouts?.[0];
  const activeCanvasPoints =
    p.canvasEdit?.tab === "boundary"
      ? boundaryPoints
      : activeRegion?.points ?? [];
  const activeCanvasTarget =
    p.canvasEdit?.tab === "boundary" ? "boundary" : activeRegion?.id ?? "";
  const screenOutline = outline
    .map((point) => `${ox + point.x * s},${oy + point.y * s}`)
    .join(" ");
  const xy = (n: Point) => ({ x: ox + n.x * w * s, y: oy + n.y * h * s });
  const targets = useMemo(() => {
    if (drag.current) return drag.current.targets;
    const all: Target[] = [];
    for (const c of d.controllers) for (const n of c.nodes)
      all.push({ ...n, owner: c.id, label: "控制节点" });
    for (const [i,n] of (d.freePoints ?? []).entries())
      all.push({ ...n, owner: `free-${i}`, label: "自由点位" });
    for (const [i, n] of (d.boardBoundary ?? []).entries())
      all.push({ ...n, owner: `boundary-${i}`, label: "外边界节点" });
    for (const region of d.keepouts ?? [])
      for (const [i, n] of region.points.entries())
        all.push({ ...n, owner: `keepout-${region.id}-${i}`, label: "禁孔边界节点" });
    if (tool === "base") for (const k of ["a","b"] as const)
      all.push({ ...d[k], owner: k, label: `渐变端点 ${k.toUpperCase()}` });
    for (const x of [0, .5, 1]) for (const y of [0, .5, 1])
      all.push({ x, y, label: x === .5 && y === .5 ? "板中心" : x === .5 || y === .5 ? "边中点" : "板角" });
    for (const h1 of r.holes) all.push({ x: h1.x / w, y: h1.y / h, label: "孔心" });
    return all;
  }, [d, r.holes, tool, w, h, drag.current]);
  function resolve(n: Point, alt: boolean, allow?: (t: Target) => boolean) {
    const hit = snap.enabled && !alt ? nearest(n, drag.current?.targets ?? targets, s*w, s*h, allow) : null;
    snap.mark(hit);
    return hit ? coords(hit) : n;
  }
  const raw = (e: { clientX: number; clientY: number }) => {
    const b = svg.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const norm = (q: Point) => ({
    x: (q.x - ox) / (s * w),
    y: (q.y - oy) / (s * h),
  });
  const fit = () => {
    P({ x: 0, y: 0 });
    Z(1);
  };
  function zoom(f: number, x = size.w / 2, y = size.h / 2) {
    snap.mark(null);
    const n = clamp(z * f, 0.2, 10),
      k = n / z;
    P({
      x: (pan.x + size.w / 2 - x) * k + x - size.w / 2,
      y: (pan.y + size.h / 2 - y) * k + y - size.h / 2,
    });
    Z(n);
  }
  useEffect(() => {
    const el = host.current!;
    function wh(e: WheelEvent) {
      if ((e.target as Element).closest(".help")) return;
      e.preventDefault();
      const q = raw(e);
      zoom(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002), q.x, q.y);
    }
    el.addEventListener("wheel", wh, { passive: false });
    return () => el.removeEventListener("wheel", wh);
  });
  useEffect(() => {
    D([]);
    CanvasDraft([]);
    CanvasRounded(null);
    H(null);
    M([]);
    snap.mark(null);
  }, [tool, p.revision]);
  useEffect(() => {
    CanvasDraft([]);
    CanvasRounded(null);
    H(null);
    snap.mark(null);
  }, [
    p.canvasEdit?.tab,
    p.canvasEdit?.tool,
    p.canvasEdit?.selected,
  ]);
  useEffect(() => {
    fit();
  }, [p.revision]);
  function create(kind: Kind, nodes: Point[]) {
    if (
      !validTarget(p.defaults.channel, p.defaults.target) ||
      !Number.isFinite(p.defaults.radius) ||
      p.defaults.radius < 0.01 ||
      p.defaults.radius > 10000
    ) {
      p.message("请先设置有效的孔径和半径");
      return;
    }
    if (d.controllers.length >= 64) {
      p.message("最多支持 64 个控制器");
      return;
    }
    const c: Control = {
      id: crypto.randomUUID(),
      kind,
      nodes,
      target: p.defaults.target,
      radius: p.defaults.radius,
      channel: p.defaults.channel,
    };
    p.edit({ ...d, controllers: [...d.controllers, c] });
    p.select(c.id);
    D([]);
    p.setTool("select");
  }
  function finish() {
    if (p.canvasEdit?.tool === "pen") {
      finishCanvasPath();
      return;
    }
    if (tool !== "curve") return;
    if (draft.length < 3) {
      p.message("曲线至少需要三个不同的节点");
      return;
    }
    create("curve", draft);
  }
  function canvasDesign(
    source: Design,
    target: "boundary" | string,
    points: Point[],
  ) {
    if (target === "boundary") return { ...source, boardBoundary: points };
    return {
      ...source,
      keepouts: (source.keepouts ?? []).map((region) =>
        region.id === target ? { ...region, points } : region,
      ),
    };
  }
  function finishCanvasPath() {
    const state = p.canvasEdit;
    if (!state || state.tool !== "pen") return;
    if (!validCanvasPath(canvasDraft)) {
      p.message("闭合路径至少需要 3 个节点，且不能自交");
      return;
    }
    if (state.tab === "boundary") {
      p.edit({ ...d, boardBoundary: canvasDraft });
      p.setCanvasEdit({ ...state, tool: "nodes" });
    } else {
      if ((d.keepouts?.length ?? 0) >= 32) {
        p.message("禁孔区域最多支持 32 个");
        return;
      }
      const id = crypto.randomUUID();
      const region: CanvasRegion = {
        id,
        name: `禁孔区域 ${String((d.keepouts?.length ?? 0) + 1).padStart(2, "0")}`,
        kind: "custom",
        points: canvasDraft,
      };
      p.edit({ ...d, keepouts: [...(d.keepouts ?? []), region] });
      p.setCanvasEdit({ ...state, tool: "nodes", selected: id });
    }
    CanvasDraft([]);
    H(null);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as Element)?.closest("input,textarea,select,[role=dialog]") ||
        document.querySelector("[role=dialog]")
      )
        return;
      if (e.key === "Escape") {
        if (p.canvasEdit) {
          if (canvasDraft.length || canvasRounded) {
            CanvasDraft([]);
            CanvasRounded(null);
            H(null);
          } else p.setCanvasEdit(null);
          return;
        }
        D([]);
        M([]);
        p.setTool("select");
      }
      if (
        e.key === "Enter" &&
        (tool === "curve" || p.canvasEdit?.tool === "pen")
      ) {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function down(e: PE<SVGSVGElement>) {
    if (e.button !== 0 && e.button !== 1) return;
    e.currentTarget.focus();
    const q = raw(e), target = e.target as Element;
    let n = norm(q);
    const capture = (extra: Partial<Drag>) => {
      drag.current = { id: e.pointerId, start: q, pan, design: d, targets, ...extra };
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    if (e.button === 1 || tool === "pan") {
      snap.mark(null);
      capture({});
      e.preventDefault();
      return;
    }
    if (tool === "zoom") {
      zoom(e.altKey ? 0.8 : 1.25, q.x, q.y);
      return;
    }
    if (tool === "ruler") {
      n = resolve(n, e.altKey);
      M(measure.length === 1 ? [...measure, n] : [n]);
      return;
    }
    if (p.canvasEdit) {
      const state = p.canvasEdit;
      const node = target
        .closest("[data-canvas-edit-node]")
        ?.getAttribute("data-canvas-edit-node");
      const path = target
        .closest("[data-canvas-edit-path]")
        ?.getAttribute("data-canvas-edit-path");
      if (state.tool === "nodes" && node != null && activeCanvasTarget) {
        p.begin();
        capture({
          canvasMode: "node",
          canvasTarget: activeCanvasTarget,
          canvasIndex: Number(node),
          canvasPoints: activeCanvasPoints,
        });
        return;
      }
      if (state.tool === "nodes" && path) {
        p.setCanvasEdit({
          ...state,
          tab: path === "boundary" ? "boundary" : "keepout",
          selected: path === "boundary" ? state.selected : path,
        });
        return;
      }
      if (state.tool === "move" && path) {
        const points =
          path === "boundary"
            ? boundaryPoints
            : d.keepouts?.find((region) => region.id === path)?.points;
        if (!points?.length) return;
        const anchor = points.reduce((best, point, index) => {
          const a = points[best];
          const da = Math.hypot((a.x - n.x) * w, (a.y - n.y) * h);
          const dp = Math.hypot((point.x - n.x) * w, (point.y - n.y) * h);
          return dp < da ? index : best;
        }, 0);
        p.setCanvasEdit({
          ...state,
          tab: path === "boundary" ? "boundary" : "keepout",
          selected: path === "boundary" ? state.selected : path,
        });
        p.begin();
        capture({
          canvasMode: "move",
          canvasTarget: path,
          canvasPoints: points,
          canvasAnchor: anchor,
        });
        return;
      }
      n = resolve(
        { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) },
        e.altKey,
      );
      if (state.tool === "pen") {
        if (
          canvasDraft.length >= 3 &&
          Math.hypot(
            (n.x - canvasDraft[0].x) * w * s,
            (n.y - canvasDraft[0].y) * h * s,
          ) <= 10
        ) {
          finishCanvasPath();
          return;
        }
        if (canvasDraft.length >= 128) {
          p.message("每条边界最多支持 128 个节点");
          return;
        }
        if (
          canvasDraft.some(
            (point) =>
              Math.hypot((point.x - n.x) * w * s, (point.y - n.y) * h * s) <
              2,
          )
        )
          return;
        CanvasDraft([...canvasDraft, n]);
        H(n);
        return;
      }
      if (state.tool === "rounded") {
        CanvasRounded({ start: n, current: n });
        capture({ canvasMode: "rounded", canvasStart: n });
        return;
      }
      return;
    }
    if (tool === "free") {
      const free = target.closest("[data-free]")?.getAttribute("data-free");
      if (free != null) {
        const index = Number(free);
        if (e.altKey) {
          p.edit({ ...d, freePoints: (d.freePoints ?? []).filter((_, i) => i !== index) });
        } else {
          p.begin();
          capture({ freeIndex: index });
        }
        return;
      }
      n = resolve(n, e.altKey);
      if (n.x >= 0 && n.x <= 1 && n.y >= 0 && n.y <= 1) {
        if ((d.freePoints?.length ?? 0) >= 4000) p.message("自由画布最多支持 4,000 个点位");
        else p.edit({ ...d, freePoints: [...(d.freePoints ?? []), n] });
      }
      return;
    }
    if (tool === "select" || tool === "base") {
      const obj = target.closest("[data-object]")?.getAttribute("data-object"),
        index = target.closest("[data-node]")?.getAttribute("data-node"),
        base = target.closest("[data-base]")?.getAttribute("data-base") as
          "a" | "b" | null;
      if (base || obj) {
        p.select(obj ?? null);
        p.begin();
        const cn = d.controllers.find(c => c.id === obj)?.nodes;
        const distance = (v: Point) => Math.hypot((v.x-n.x)*w, (v.y-n.y)*h);
        capture({
          obj: obj ?? undefined,
          anchor: cn?.reduce((a,v,i) => distance(v)<distance(cn[a]) ? i : a, 0),
          index: index != null ? Number(index) : undefined,
          base: base ?? undefined,
        });
      } else {
        p.select(null);
      }
      return;
    }
    n = resolve(n, e.altKey);
    if (n.x < 0 || n.x > 1 || n.y < 0 || n.y > 1) {
      p.message("请在虚线板框内放置控制器");
      return;
    }
    if (tool === "point") {
      create("point", [n]);
      return;
    }
    if (
      draft.some(
        (v) => Math.hypot((v.x - n.x) * w * s, (v.y - n.y) * h * s) < 2,
      )
    )
      return;
    if (draft.length >= 128) {
      p.message("每条曲线最多 128 个节点");
      return;
    }
    if (tool === "line" && draft.length) {
      create("line", [draft[0], n]);
      return;
    }
    D([...draft, n]);
    H(n);
  }
  function move(e: PE) {
    const q = raw(e),
      n = norm(q),
      g = drag.current;
    if (!g) {
      if (
        p.canvasEdit?.tool === "pen" ||
        p.canvasEdit?.tool === "rounded"
      )
        H(
          resolve(
            { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) },
            e.altKey,
          ),
        );
      else if (["point", "line", "curve", "ruler"].includes(tool))
        H(resolve(n, e.altKey));
      return;
    }
    if (e.pointerId !== g.id) return;
    if (g.canvasMode === "rounded" && g.canvasStart) {
      const current = resolve(
        { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) },
        e.altKey,
      );
      CanvasRounded({ start: g.canvasStart, current });
      H(current);
      return;
    }
    if (
      g.canvasMode === "node" &&
      g.canvasTarget &&
      g.canvasPoints &&
      g.canvasIndex !== undefined
    ) {
      const origin = g.canvasPoints[g.canvasIndex];
      if (!origin) return;
      const dx = (q.x - g.start.x) / (s * w),
        dy = (q.y - g.start.y) / (s * h),
        owner =
          g.canvasTarget === "boundary"
            ? `boundary-${g.canvasIndex}`
            : `keepout-${g.canvasTarget}-${g.canvasIndex}`;
      const dest = resolve(
        {
          x: clamp(origin.x + dx, 0, 1),
          y: clamp(origin.y + dy, 0, 1),
        },
        e.altKey,
        (target) => target.owner !== owner,
      );
      const points = g.canvasPoints.map((point, index) =>
        index === g.canvasIndex
          ? { x: clamp(dest.x, 0, 1), y: clamp(dest.y, 0, 1) }
          : point,
      );
      if (validCanvasPath(points))
        p.edit(canvasDesign(g.design, g.canvasTarget, points));
      return;
    }
    if (
      g.canvasMode === "move" &&
      g.canvasTarget &&
      g.canvasPoints?.length &&
      g.canvasAnchor !== undefined
    ) {
      const points = g.canvasPoints,
        anchor = points[g.canvasAnchor];
      if (!anchor) return;
      const dx = clamp(
          (q.x - g.start.x) / (s * w),
          -Math.min(...points.map((point) => point.x)),
          1 - Math.max(...points.map((point) => point.x)),
        ),
        dy = clamp(
          (q.y - g.start.y) / (s * h),
          -Math.min(...points.map((point) => point.y)),
          1 - Math.max(...points.map((point) => point.y)),
        ),
        own = (target: Target) =>
          g.canvasTarget === "boundary"
            ? target.owner?.startsWith("boundary-")
            : target.owner?.startsWith(`keepout-${g.canvasTarget}-`),
        dest = resolve(
          { x: anchor.x + dx, y: anchor.y + dy },
          e.altKey,
          (target) => {
            if (own(target)) return false;
            const sx = target.x - anchor.x,
              sy = target.y - anchor.y;
            return points.every(
              (point) =>
                point.x + sx >= 0 &&
                point.x + sx <= 1 &&
                point.y + sy >= 0 &&
                point.y + sy <= 1,
            );
          },
        ),
        sx = clamp(
          dest.x - anchor.x,
          -Math.min(...points.map((point) => point.x)),
          1 - Math.max(...points.map((point) => point.x)),
        ),
        sy = clamp(
          dest.y - anchor.y,
          -Math.min(...points.map((point) => point.y)),
          1 - Math.max(...points.map((point) => point.y)),
        ),
        moved = points.map((point) => ({
          x: point.x + sx,
          y: point.y + sy,
        }));
      p.edit(canvasDesign(g.design, g.canvasTarget, moved));
      return;
    }
    if (!g.obj && !g.base && g.freeIndex === undefined) {
      P({ x: g.pan.x + q.x - g.start.x, y: g.pan.y + q.y - g.start.y });
      return;
    }
    const dx = (q.x - g.start.x) / (s * w),
      dy = (q.y - g.start.y) / (s * h);
    if (g.base) {
      const b = g.design[g.base];
      p.edit(
        changePoint(g.design, g.base, resolve({
          x: clamp(b.x + dx, 0, 1),
          y: clamp(b.y + dy, 0, 1),
        }, e.altKey, t => t.owner !== g.base)),
      );
      return;
    }
    if (g.freeIndex !== undefined) {
      const origin = g.design.freePoints?.[g.freeIndex];
      if (!origin) return;
      const dest = resolve({
        x: clamp(origin.x + dx, 0, 1),
        y: clamp(origin.y + dy, 0, 1),
      }, e.altKey, t => t.owner !== `free-${g.freeIndex}`);
      p.edit({
        ...g.design,
        freePoints: (g.design.freePoints ?? []).map((v, i) => i === g.freeIndex ? dest : v),
      });
      return;
    }
    p.edit({
      ...g.design,
      controllers: g.design.controllers.map((c) => {
        if (c.id !== g.obj) return c;
        const nodes = c.nodes.filter(
            (_, i) => g.index === undefined || i === g.index,
          ),
          xx = clamp(
            dx,
            -Math.min(...nodes.map((v) => v.x)),
            1 - Math.max(...nodes.map((v) => v.x)),
          ),
          yy = clamp(
            dy,
            -Math.min(...nodes.map((v) => v.y)),
            1 - Math.max(...nodes.map((v) => v.y)),
          );
        const anchor = c.nodes[g.index ?? g.anchor ?? 0];
        const dest = resolve({ x: anchor.x + xx, y: anchor.y + yy }, e.altKey, t => {
          if (t.owner === c.id || (g.index !== undefined && c.nodes.some((v,i) =>
            i !== g.index && Math.hypot(v.x-t.x,v.y-t.y)<1e-10))) return false;
          return nodes.every(v => {
            const x = v.x+(t.x-anchor.x), y = v.y+(t.y-anchor.y);
            return x >= 0 && x <= 1 && y >= 0 && y <= 1;
          });
        });
        const moved = c.nodes.map((v, i) =>
          g.index === undefined || i === g.index
            ? v === anchor ? dest : { x: v.x + (dest.x-anchor.x), y: v.y + (dest.y-anchor.y) }
            : v,
        );
        if (new Set(moved.map((v) => `${v.x},${v.y}`)).size < moved.length)
          return c;
        return { ...c, nodes: moved };
      }),
    });
  }
  function up() {
    const g = drag.current;
    if (
      g?.canvasMode === "node" ||
      g?.canvasMode === "move" ||
      g?.obj ||
      g?.base ||
      g?.freeIndex !== undefined
    )
      p.end();
    if (g?.canvasMode === "rounded" && canvasRounded && p.canvasEdit) {
      const points = roundedRectangle(
        canvasRounded.start.x * w,
        canvasRounded.start.y * h,
        canvasRounded.current.x * w,
        canvasRounded.current.y * h,
        p.canvasEdit.radius,
        w,
        h,
      );
      if (!validCanvasPath(points)) {
        p.message("圆角矩形尺寸过小，请重新拖动");
      } else if (p.canvasEdit.tab === "boundary") {
        p.edit({ ...g.design, boardBoundary: points });
        p.setCanvasEdit({ ...p.canvasEdit, tool: "nodes" });
      } else if ((g.design.keepouts?.length ?? 0) >= 32) {
        p.message("禁孔区域最多支持 32 个");
      } else {
        const id = crypto.randomUUID();
        const region: CanvasRegion = {
          id,
          name: `禁孔区域 ${String(
            (g.design.keepouts?.length ?? 0) + 1,
          ).padStart(2, "0")}`,
          kind: "roundedRect",
          points,
        };
        p.edit({
          ...g.design,
          keepouts: [...(g.design.keepouts ?? []), region],
        });
        p.setCanvasEdit({
          ...p.canvasEdit,
          tool: "nodes",
          selected: id,
        });
      }
    }
    CanvasRounded(null);
    drag.current = null;
    snap.mark(null);
  }
  const pp = (points: Point[], k: Kind) =>
    pathMM(points, k, w, h)
      .map((v) => `${ox + v.x * s},${oy + v.y * s}`)
      .join(" ");
  const drawingKind =
    tool === "point" || tool === "line" || tool === "curve" ? tool : null;
  const ghost =
    drawingKind &&
    hover &&
    hover.x >= 0 &&
    hover.x <= 1 &&
    hover.y >= 0 &&
    hover.y <= 1
      ? [
          ...draft,
          ...(draft.length &&
          draft.at(-1)!.x === hover.x &&
          draft.at(-1)!.y === hover.y
            ? []
            : [hover]),
        ]
      : draft;
  const selected = d.controllers.find((c) => c.id === p.selected);
  const overlay = drawingKind
    ? ghost.length
      ? {
          kind: drawingKind,
          nodes: ghost,
          radius: p.defaults.radius,
          channel: p.defaults.channel,
        }
      : null
    : selected;
  const overlayChannel = overlay?.channel ?? "size";
  const rangeColor = channelColors[overlayChannel];
  const show =
    !p.canvasEdit &&
    p.showRange &&
    overlay &&
    Number.isFinite(overlay.radius) &&
    overlay.radius > 0;
  const m = measure.length === 1 && hover ? [measure[0], hover] : measure;
  const screenPoints = (points: Point[]) =>
    points.map((point) => `${xy(point).x},${xy(point).y}`).join(" ");
  const canvasGhost =
    p.canvasEdit?.tool === "pen" && canvasDraft.length
      ? [
          ...canvasDraft,
          ...(hover &&
          (hover.x !== canvasDraft.at(-1)?.x ||
            hover.y !== canvasDraft.at(-1)?.y)
            ? [hover]
            : []),
        ]
      : canvasDraft;
  const roundedPreview = canvasRounded
    ? roundedRectangle(
        canvasRounded.start.x * w,
        canvasRounded.start.y * h,
        canvasRounded.current.x * w,
        canvasRounded.current.y * h,
        p.canvasEdit?.radius ?? 0,
        w,
        h,
      )
    : [];
  const button = (t: Tool, icon: string, label: string) => (
    <button
      title={label}
      aria-label={label}
      aria-pressed={tool === t}
      onClick={() => p.setTool(t)}
    >
      <Icon id={icon} size={15} />
    </button>
  );
  return (
    <div className="drawing" ref={host}>
      <div className="drawingLabel">
        俯视图 <span>/ TOP</span>
      </div>
      <svg
        className={
          "stage " +
          tool +
          (p.canvasEdit
            ? ` canvas-edit canvas-${p.canvasEdit.tool}`
            : "")
        }
        ref={svg}
        tabIndex={0}
        aria-label="交互画布"
        onPointerDown={down}
        onPointerLeave={() => {
          if (!drag.current) { H(null); snap.mark(null); }
        }}
        onPointerMove={move}
        onPointerUp={up}
        onLostPointerCapture={up}
        onPointerCancel={up}
        onDoubleClick={finish}
      >
        <rect
          data-plate=""
          x={ox}
          y={oy}
          width={w * s}
          height={h * s}
          fill="transparent"
          stroke="none"
        />
        <defs>
          <clipPath id="plate-clip">
            <polygon points={screenOutline} />
          </clipPath>
        </defs>
        <g transform={`translate(${ox} ${oy}) scale(${s})`}>
          <polygon
            data-board-outline=""
            points={outline.map((point) => `${point.x},${point.y}`).join(" ")}
            fill="#1d1d1f"
            stroke="#525256"
            strokeWidth={1 / s}
            strokeDasharray={`${5 / s} ${4 / s}`}
          />
          {r.holes.map((v) =>
            v.rings ? <path key={v.id} data-shaped-hole="" d={pathData(v.rings)} fillRule="evenodd"
              fill={r.conflicts.has(v.id) ? "#f45c63" : d.color}/> : v.poly ? (
              <polygon
                key={v.id}
                data-shaped-hole=""
                points={v.poly.map((p) => `${p.x},${p.y}`).join(" ")}
                fill={r.conflicts.has(v.id) ? "#f45c63" : d.color}
              />
            ) : (
              <circle
                key={v.id}
                cx={v.x}
                cy={v.y}
                r={v.r}
                fill={r.conflicts.has(v.id) ? "#f45c63" : d.color}
              />
            ),
          )}
          {r.keepouts.map((region, index) => (
            <g key={region.id} data-keepout={region.id} pointerEvents="none">
              <polygon
                points={region.points.map((point) => `${point.x},${point.y}`).join(" ")}
                fill="#ff6d52"
                fillOpacity=".13"
                stroke="#ff9b6e"
                strokeWidth={1 / s}
                strokeDasharray={`${5 / s} ${3 / s}`}
              />
              <title>{region.name ?? `禁孔区域 ${index + 1}`}</title>
            </g>
          ))}
        </g>{" "}
        {show && overlay && (
          <g
            data-range={overlay.kind}
            data-radius={overlay.radius}
            data-channel={overlayChannel}
            pointerEvents="none"
            clipPath="url(#plate-clip)"
            aria-hidden="true"
          >
            {overlay.nodes.length === 1 ? (
              <circle
                cx={xy(overlay.nodes[0]).x}
                cy={xy(overlay.nodes[0]).y}
                r={overlay.radius * s}
                fill={rangeColor}
                fillOpacity=".20"
                stroke={rangeColor}
                strokeWidth="1.25"
                strokeDasharray="5 3"
              />
            ) : (
              <>
                <defs>
                  <mask
                    id="range-edge"
                    maskUnits="userSpaceOnUse"
                    x={0}
                    y={0}
                    width={size.w}
                    height={size.h}
                  >
                    <rect width={size.w} height={size.h} fill="white" />
                    <polyline
                      points={pp(overlay.nodes, overlay.kind)}
                      fill="none"
                      stroke="black"
                      strokeWidth={Math.max(
                        0.001,
                        overlay.radius * s * 2 - 2.5,
                      )}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </mask>
                </defs>
                <polyline
                  data-band=""
                  points={pp(overlay.nodes, overlay.kind)}
                  fill="none"
                  stroke={rangeColor}
                  strokeOpacity=".20"
                  strokeWidth={overlay.radius * s * 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={pp(overlay.nodes, overlay.kind)}
                  fill="none"
                  stroke={rangeColor}
                  strokeWidth={overlay.radius * s * 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  mask="url(#range-edge)"
                />
              </>
            )}
          </g>
        )}{" "}
        {p.canvasEdit && (
          <g className="canvasEditOverlay">
            <polygon
              data-canvas-edit-path="boundary"
              className={
                p.canvasEdit.tab === "boundary"
                  ? "canvasEditPath active boundary"
                  : "canvasEditPath boundary"
              }
              points={screenPoints(boundaryPoints)}
              fill="#f6bd54"
              fillOpacity={p.canvasEdit.tool === "move" ? 0.08 : 0.025}
              stroke="#f6bd54"
              strokeOpacity={p.canvasEdit.tab === "boundary" ? 1 : 0.55}
              strokeWidth={p.canvasEdit.tab === "boundary" ? 2 : 1.2}
              strokeDasharray="7 4"
              pointerEvents={
                p.canvasEdit.tool === "move" ||
                p.canvasEdit.tool === "nodes"
                  ? "all"
                  : "none"
              }
            />
            {(d.keepouts ?? []).map((region) => {
              const active =
                p.canvasEdit?.tab === "keepout" &&
                region.id === activeRegion?.id;
              return (
                <polygon
                  key={region.id}
                  data-canvas-edit-path={region.id}
                  className={
                    active
                      ? "canvasEditPath active keepout"
                      : "canvasEditPath keepout"
                  }
                  points={screenPoints(region.points)}
                  fill="#ff765a"
                  fillOpacity={
                    p.canvasEdit?.tool === "move"
                      ? active
                        ? 0.2
                        : 0.12
                      : active
                        ? 0.11
                        : 0.055
                  }
                  stroke={active ? "#ffc067" : "#ff8e72"}
                  strokeWidth={active ? 2 : 1.2}
                  strokeDasharray={active ? "none" : "6 4"}
                  pointerEvents={
                    p.canvasEdit?.tool === "move" ||
                    p.canvasEdit?.tool === "nodes"
                      ? "all"
                      : "none"
                  }
                />
              );
            })}
            {p.canvasEdit.tool === "nodes" &&
              activeCanvasPoints.map((point, index) => (
                <g
                  key={`${activeCanvasTarget}-${index}`}
                  data-canvas-edit-node={index}
                  transform={`translate(${xy(point).x} ${xy(point).y})`}
                  className="canvasEditNode"
                >
                  <circle r={11} fill="transparent" />
                  <circle
                    r={4.8}
                    fill="#ffc04f"
                    stroke="#fff5d6"
                    strokeWidth={1.4}
                    pointerEvents="none"
                  />
                </g>
              ))}
            {p.canvasEdit.tool === "pen" && canvasDraft.length > 0 && (
              <g className="canvasDraft" pointerEvents="none">
                <polyline
                  points={screenPoints(canvasGhost)}
                  fill="none"
                  stroke="#ffc04f"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  strokeLinejoin="round"
                />
                {canvasDraft.map((point, index) => (
                  <circle
                    key={index}
                    data-canvas-draft-node={index}
                    cx={xy(point).x}
                    cy={xy(point).y}
                    r={index === 0 ? 5.5 : 3.8}
                    fill={index === 0 ? "#ff8f4f" : "#ffc04f"}
                    stroke="white"
                    strokeWidth={1.2}
                  />
                ))}
              </g>
            )}
            {p.canvasEdit.tool === "rounded" &&
              roundedPreview.length > 0 && (
                <polygon
                  className="canvasRoundedPreview"
                  points={screenPoints(roundedPreview)}
                  fill="#ffc04f"
                  fillOpacity=".15"
                  stroke="#ffc04f"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  pointerEvents="none"
                />
              )}
          </g>
        )}{" "}
        {d.controllers.map((c, i) => {
          let selected = c.id === p.selected;
          const channel = controlChannel(c);
          return (
            <g
              key={c.id}
              data-object={c.id}
              className="ctrl"
              opacity={p.canvasEdit ? 0.18 : selected ? 1 : 0.65}
              pointerEvents={p.canvasEdit ? "none" : undefined}
            >
              <title>
                {channelNames[channel]} · {names[c.kind]}控制器 {i + 1}
              </title>
              {c.kind !== "point" && (
                <>
                  <polyline
                    points={pp(c.nodes, c.kind)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                  />
                  <polyline
                    points={pp(c.nodes, c.kind)}
                    fill="none"
                    stroke={selected ? "#fff" : "#ddd"}
                    strokeWidth={selected ? 1.8 : 1.1}
                    strokeDasharray="5 4"
                  />
                </>
              )}
              {c.nodes.map((v, j) => (
                <g
                  key={j}
                  data-node={j}
                  transform={`translate(${xy(v).x} ${xy(v).y})`}
                >
                  <circle r={9} fill="transparent" />
                  <circle
                    r={selected ? 4.5 : 3.3}
                    fill={selected ? channelColors[channel] : "#242424"}
                    stroke="white"
                    strokeWidth={1.4}
                  />
                </g>
              ))}
            </g>
          );
        })}
        {d.arrayMode === "free" && (d.freePoints ?? []).map((v, i) => (
          <g key={`free-${i}`} data-free={i}
            transform={`translate(${xy(v).x} ${xy(v).y})`} className="freePoint"
            opacity={p.canvasEdit ? .18 : 1}
            pointerEvents={p.canvasEdit ? "none" : undefined}>
            <circle r={tool === "free" ? 8 : 5} fill="transparent"/>
            <circle r={3.5} fill="#7ce4c0" stroke="#102b23" strokeWidth={1.2}/>
          </g>
        ))}
        {tool === "base" && (
          <>
            <polyline
              points={pp([d.a, d.b], "line")}
              stroke="#bca6ff"
              fill="none"
              strokeDasharray="5 4"
            />
            {(["a", "b"] as const).map((k) => (
              <g
                key={k}
                data-base={k}
                transform={`translate(${xy(d[k]).x} ${xy(d[k]).y})`}
              >
                <circle r={10} fill="#69519c" stroke="white" />
                <text dy={4} textAnchor="middle" fill="white">
                  {k.toUpperCase()}
                </text>
              </g>
            ))}
          </>
        )}
        {draft.length > 0 && (
          <g pointerEvents="none">
            <polyline
              fill="none"
              points={pp(
                hover ? [...draft, hover] : draft,
                tool === "curve" ? "curve" : "line",
              )}
              stroke="#f8c14e"
              strokeWidth="2"
              strokeDasharray="5 3"
            />
            {draft.map((v, i) => (
              <circle
                key={i}
                cx={xy(v).x}
                cy={xy(v).y}
                r={4}
                fill="#edb034"
                stroke="white"
              />
            ))}
          </g>
        )}
        {tool === "ruler" && m.length > 0 && (
          <g pointerEvents="none">
            {m.map((v, i) => (
              <circle key={i} cx={xy(v).x} cy={xy(v).y} r={4} fill="#9cdbff" />
            ))}
            {m.length === 2 && (
              <>
                <polyline points={pp(m, "line")} stroke="#9cdbff" fill="none" />
                <text
                  data-testid="measurement"
                  x={(xy(m[0]).x + xy(m[1]).x) / 2}
                  y={(xy(m[0]).y + xy(m[1]).y) / 2 - 6}
                  fill="white"
                  stroke="#141414"
                  strokeWidth="3"
                  paintOrder="stroke"
                >
                  {Math.hypot(
                    (m[1].x - m[0].x) * w,
                    (m[1].y - m[0].y) * h,
                  ).toFixed(2)}{" "}
                  mm
                </text>
              </>
            )}
          </g>
        )}
        {snap.enabled && snap.hit && <SnapMark at={xy(snap.hit)} label={snap.hit.label}/>}
      </svg>
      {show && overlay && (
        <div
          className="rangeBadge"
          style={{ borderColor: rangeColor, color: rangeColor }}
        >
          <i style={{ background: rangeColor }} />
          影响范围 · R {Number(overlay.radius.toFixed(3))} mm
        </div>
      )}
      <div className="navtools">
        {button("select", "pointer", "选择")}
        {button("pan", "hand", "平移")}
        <SnapButton snap={snap}/>
        <button aria-label="缩小" title="缩小" onClick={() => zoom(0.8)}>
          <Icon id="minus" size={14} />
        </button>
        <input
          className="zoomRange"
          type="range"
          min={20}
          max={1000}
          step={1}
          value={Math.round(z * 100)}
          aria-label="画布缩放滑块"
          onChange={(e) => zoom(e.target.valueAsNumber / (100 * z))}
        />
        <span>{Math.round(z * 100)}%</span>
        <button aria-label="放大" title="放大" onClick={() => zoom(1.25)}>
          <Icon id="plus" size={14} />
        </button>
        <button aria-label="适应窗口" title="适应窗口" onClick={fit}>
          <Icon id="fit" size={14} />
        </button>
      </div>
      {(p.canvasEdit || tool !== "select") && (
        <div className="hint">
          {p.canvasEdit
            ? tool === "pan"
              ? "拖动画布平移 · 选择工具可返回边界编辑"
              : tool === "zoom"
                ? "单击放大 · Alt + 单击缩小 · 选择工具可返回边界编辑"
                : tool === "ruler"
                  ? "单击两点测量距离 · 选择工具可返回边界编辑"
                  : canvasHints[p.canvasEdit.tool]
            : hints[tool]}
          {!p.canvasEdit && tool === "curve" && draft.length >= 3 && (
            <button onClick={finish}>完成</button>
          )}
          {p.canvasEdit?.tool === "pen" && canvasDraft.length >= 3 && (
            <button onClick={finishCanvasPath}>闭合路径</button>
          )}
        </div>
      )}
      {p.help && (
        <div className="help">
          <div>
            <b>✧　30 秒快速上手</b>
            <button
              title="关闭快速上手"
              aria-label="关闭快速上手"
              onClick={p.closeHelp}
            >
              <Icon id="close" size={14} />
            </button>
          </div>
          <p>
            <i>1</i>
            <span>
              <strong>添加渐变控制器</strong>
              在右侧选「点」「线」或「曲线」，再到板框内放置节点。
            </span>
          </p>
          <p>
            <i>2</i>
            <span>
              <strong>导出实际尺寸图纸</strong>检查净距后，从右上角导出 SVG 或
              DXF。
            </span>
          </p>
          <small>R 标尺　 Z 缩放　 Esc 退出工具</small>
        </div>
      )}
      <div className={"stats " + (r.issue ? "bad" : "")}>
        <span>
          总点数 <b data-testid="count">{r.holes.length}</b>
        </span>
        <span>
          开孔率{" "}
          <b>
            {r.gap !== null &&
            (r.gap < 0 ||
              (r.gap <= 1e-9 && r.conflicts.size > 0 && r.holes[0]?.poly))
              ? "—"
              : r.open.toFixed(1) + "%"}
          </b>
        </span>
        <span>
          净距 <b>{r.gap === null ? "—" : Number(r.gap.toFixed(3)) + " mm"}</b>
        </span>
      </div>
      {r.issue && (
        <div className="errorbanner" role="status">
          {r.issue}
        </div>
      )}
    </div>
  );
}
