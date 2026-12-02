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
import { names, pathMM, type Kind, type Control } from "./controllers";
import { Icon } from "./icons";
import { pathData } from "./shapes";
export type Tool = Kind | "select" | "pan" | "ruler" | "zoom" | "base";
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
  defaults: { target: number; radius: number };
  showRange: boolean;
  revision: number;
};
type Drag = {
  id: number;
  start: Point;
  pan: Point;
  design: Design;
  obj?: string;
  index?: number;
  base?: "a" | "b";
  targets: Target[];
  anchor?: number;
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
  const xy = (n: Point) => ({ x: ox + n.x * w * s, y: oy + n.y * h * s });
  const targets = useMemo(() => {
    if (drag.current) return drag.current.targets;
    const all: Target[] = [];
    for (const c of d.controllers) for (const n of c.nodes)
      all.push({ ...n, owner: c.id, label: "控制节点" });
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
    H(null);
    M([]);
    snap.mark(null);
  }, [tool, p.revision]);
  useEffect(() => {
    fit();
  }, [p.revision]);
  function create(kind: Kind, nodes: Point[]) {
    if (
      ![p.defaults.target, p.defaults.radius].every(
        (v) => Number.isFinite(v) && v >= 0.01 && v <= 10000,
      )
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
    };
    p.edit({ ...d, controllers: [...d.controllers, c] });
    p.select(c.id);
    D([]);
    p.setTool("select");
  }
  function finish() {
    if (tool !== "curve") return;
    if (draft.length < 3) {
      p.message("曲线至少需要三个不同的节点");
      return;
    }
    create("curve", draft);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as Element)?.closest("input,textarea,select,[role=dialog]") ||
        document.querySelector("[role=dialog]")
      )
        return;
      if (e.key === "Escape") {
        D([]);
        M([]);
        p.setTool("select");
      }
      if (e.key === "Enter" && tool === "curve") {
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
      if (["point", "line", "curve", "ruler"].includes(tool))
        H(resolve(n, e.altKey));
      return;
    }
    if (e.pointerId !== g.id) return;
    if (!g.obj && !g.base) {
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
    if (drag.current?.obj || drag.current?.base) p.end();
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
      ? { kind: drawingKind, nodes: ghost, radius: p.defaults.radius }
      : null
    : selected;
  const show =
    p.showRange &&
    overlay &&
    Number.isFinite(overlay.radius) &&
    overlay.radius > 0;
  const m = measure.length === 1 && hover ? [measure[0], hover] : measure;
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
        className={"stage " + tool}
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
          fill="#1d1d1f"
          stroke="#474749"
          strokeDasharray="5 4"
        />
        <g transform={`translate(${ox} ${oy}) scale(${s})`}>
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
        </g>{" "}
        {show && overlay && (
          <g
            data-range={overlay.kind}
            data-radius={overlay.radius}
            pointerEvents="none"
            clipPath="url(#plate-clip)"
            aria-hidden="true"
          >
            <defs>
              <clipPath id="plate-clip">
                <rect x={ox} y={oy} width={s * w} height={s * h} />
              </clipPath>
            </defs>
            {overlay.nodes.length === 1 ? (
              <circle
                cx={xy(overlay.nodes[0]).x}
                cy={xy(overlay.nodes[0]).y}
                r={overlay.radius * s}
                fill="#65dcff"
                fillOpacity=".20"
                stroke="#87e5ff"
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
                  stroke="#65dcff"
                  strokeOpacity=".20"
                  strokeWidth={overlay.radius * s * 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={pp(overlay.nodes, overlay.kind)}
                  fill="none"
                  stroke="#87e5ff"
                  strokeWidth={overlay.radius * s * 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  mask="url(#range-edge)"
                />
              </>
            )}
          </g>
        )}{" "}
        {d.controllers.map((c, i) => {
          let selected = c.id === p.selected;
          return (
            <g
              key={c.id}
              data-object={c.id}
              className="ctrl"
              opacity={selected ? 1 : 0.65}
            >
              <title>
                {names[c.kind]}控制器 {i + 1}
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
                    fill={selected ? "#f7bb3b" : "#242424"}
                    stroke="white"
                    strokeWidth={1.4}
                  />
                </g>
              ))}
            </g>
          );
        })}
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
        <div className="rangeBadge">
          <i />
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
      {tool !== "select" && (
        <div className="hint">
          {hints[tool]}
          {tool === "curve" && draft.length >= 3 && (
            <button onClick={finish}>完成</button>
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
