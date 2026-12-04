import { useEffect, useRef, useState, type PointerEvent as PE } from "react";
import { createPortal } from "react-dom";
import {
  defaultMorph,
  pointsText,
  shapes,
  groupInterpolator, parts, grouped, rawPoints, rawRings, ringsOf, pathData,
  flatten,
  validMorph,
  type Morph,
  type Shape,
} from "./shapes";
import { clamp, type Design, type Point } from "./geometry";
import { Field } from "./Field";
import { Icon } from "./icons";
import { coords, nearest, SnapButton, SnapMark, useSnap, type Target } from "./Snap";
import { parseSvgContours, svgContoursToShape } from "./svgImport";
type Side = "base" | "target";
const labels = { base: "起始", target: "目标" };
const shapesList = Object.keys(shapes).filter(
  (k) => k !== "custom",
) as Shape["kind"][];
const clone = <T,>(x: T): T => structuredClone(x);
const ok = (s: Shape) => validMorph({ ...defaultMorph, base: s });
function Glyph({ shape }: { shape: Shape }) {
  return (
    <svg aria-hidden="true" viewBox="-1.2 -1.2 2.4 2.4">
      <path d={pathData(ringsOf(shape))} fillRule="evenodd" fill="currentColor" />
    </svg>
  );
}
export function ShapePanel({
  d,
  edit,
  begin,
  end,
}: {
  d: Design;
  edit: (d: Design) => void;
  begin: () => void;
  end: () => void;
}) {
  const m = d.morph ?? defaultMorph,
    [side, Side] = useState<Side | null>(null);
  const set = (n: Morph) => edit({ ...d, morph: n });
  return (
    <div className="shapePanel">
      <div className="shapePair">
        {(["base", "target"] as const).map((k) => (
          <button
            key={k}
            title={"编辑" + labels[k] + "形状"}
            onClick={() => Side(k)}
          >
            <Glyph shape={m[k]} />
            <span>
              {labels[k]}形状<b>{m[k].extra?.length ? `复合图案 · ${1+m[k].extra!.length} 条` : shapes[m[k].kind]}</b>
            </span>
          </button>
        ))}
      </div>
      <button
        aria-label="路径编辑器"
        className="openPath"
        onClick={() => Side("base")}
      >
        <Icon id="curve" size={15} />
        路径编辑器 <span>↗</span>
      </button>
      <label className="shapeMode">
        形状过渡
        <select
          aria-label="形状过渡"
          value={m.mode}
          onChange={(e) => set({ ...m, mode: e.target.value as Morph["mode"] })}
        >
          <option value="base">仅起始形状</option>
          <option value="gradient">沿 A → B 渐变</option>
          <option value="uniform">整板统一混合</option>
        </select>
      </label>
      {m.mode !== "base" && (
        <Field
          label="目标形状占比"
          unit="%"
          scale={[0, 100, 1]}
          v={Math.round(m.mix * 100)}
          change={(v) => {
            if (Number.isFinite(v)) set({ ...m, mix: clamp(v, 0, 100) / 100 });
          }}
          begin={begin}
          end={end}
        />
      )}{" "}
      {side &&
        createPortal(
          <Editor
            m={m}
            start={side}
            close={() => Side(null)}
            apply={(n) => {
              set(n);
              Side(null);
            }}
          />,
          document.body,
        )}
    </div>
  );
}
function Editor({
  m,
  start,
  close,
  apply,
}: {
  m: Morph;
  start: Side;
  close: () => void;
  apply: (n: Morph) => void;
}) {
  const [doc, S] = useState(() => clone(m)),
    [side, Side] = useState<Side>(start),
    [tool, T] = useState<"nodes" | "pen" | "bend">("nodes"),
    [idx, I] = useState(0),
    [grid, G] = useState(true),
    [ghost, H] = useState(true),
    [preview, P] = useState(50),
    [err, E] = useState(""),
    [drawing, D] = useState<Point[] | null>(null);
  const svg = useRef<SVGSVGElement>(null),
    dialog = useRef<HTMLDivElement>(null),
    svgFile = useRef<HTMLInputElement>(null),
    old = useRef<Morph[]>([]),
    grab = useRef<{ i: number; bend: boolean } | null>(null),
    fieldStart = useRef<Morph | null>(null);
  const [selectedPath, selectPath] = useState(0);
  const [appending, append] = useState(false);
  const contours = parts(doc[side]), activePath = Math.min(selectedPath, contours.length-1);
  const shape = contours[activePath],
    other = doc[side === "base" ? "target" : "base"],
    ps = rawPoints(shape),
    bs = shape.bends ?? ps.map(() => null),
    flat = flatten(ps, shape.bends),
    current = Math.min(idx, ps.length - 1),
    sel = ps[current];
  const [,refreshHistory]=useState(0);
  const snap = useSnap("path");
  const [pixel, setPixel] = useState(.005);
  useEffect(() => { snap.mark(null); }, [side, tool, grid, ghost]);
  function push() {
    old.current = [...old.current.slice(-49), doc];
  }
  function put(s: Shape, record = true) {
    if (record) push();
    S({
      ...doc,
      [side]: s,
      ...(side === "target" && doc.mode === "base"
        ? { mode: "gradient" as const }
        : {}),
    });
    E("");
  }
  function write(v: Point[], b: (Point | null)[], record = true) {
    replacePart({ kind: "custom", points: v, bends: b }, record);
  }
  function replacePart(s: Shape, record = true) {
    put(grouped(contours.map((c,i) => i === activePath ? s : c)), record);
  }
  function setSide(k: Side) {
    if (drawing?.length) {
      E("请先闭合或放弃正在绘制的路径。");
      return;
    }
    Side(k);
    selectPath(0);
    I(0);
    D(null);
    T("nodes");
    E("");
  }
  function toPoint(e: PE) {
    const matrix = svg.current!.getScreenCTM()!;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const free = { x: clamp(q.x, -1, 1), y: clamp(q.y, -1, 1) };
    if (!snap.enabled || e.altKey) { snap.mark(null); return free; }
    const candidates: Target[] = [];
    if (drawing && drawing.length >= 3) candidates.push({ ...drawing[0], label: "闭合首点" });
    candidates.push({ x: 0, y: 0, label: "原点" });
    if (ghost) for (const p of parts(other).flatMap(rawPoints)) candidates.push({ ...p, label: "对端节点" });
    for (const [i,c] of contours.entries()) if (i !== activePath)
      for (const p of rawPoints(c)) candidates.push({ ...p, label: "子路径节点" });
    if (tool === "pen" || grab.current?.bend)
      for (const p of ps) candidates.push({ ...p, label: "轮廓节点" });
    if (grid) candidates.push({
      x: clamp(Math.round(q.x * 5) / 5, -1, 1),
      y: clamp(Math.round(q.y * 5) / 5, -1, 1), label: "网格交点",
    });
    const sx = Math.hypot(matrix.a,matrix.b);
    const hit = nearest(q,candidates,sx,Math.hypot(matrix.c,matrix.d), t =>
      !grab.current || grab.current.bend ||
      !ps.some((v,i) => i !== grab.current!.i && Math.hypot(v.x-t.x,v.y-t.y)<1e-9)
    );
    setPixel(1/sx); snap.mark(hit);
    return hit ? coords(hit) : free;
  }
  function change(i: number, p: Point, bend: boolean, record: boolean) {
    const v = ps.map((q) => ({ ...q })),
      b = [...bs];
    if (bend) b[i] = p;
    else v[i] = p;
    write(v, b, record);
  }
  function finish() {
    if (!drawing || drawing.length < 3) {
      E("至少需要三个不同节点。");
      return;
    }
    const next: Shape = { kind: "custom", points: drawing };
    if (!ok(next)) {
      E("路径不能交叉、重叠或退化。");
      return;
    }
    const finished = grouped(appending ? [...contours,next] : contours.map((c,i) => i === activePath ? next : c));
    if (!ok(finished)) {
      E("子路径的边界相交或接触。可撤销最后的点，再调整路径。");
      return;
    }
    put(finished);
    if (appending) selectPath(contours.length);
    append(false);
    D(null);
    I(0);
    T("nodes");
  }
  function down(e: PE<SVGSVGElement>) {
    if (e.button !== 0) return;
    const el = e.target as Element,
      hit = el.closest("[data-v],[data-b]");
    if (tool === "pen") {
      const q = toPoint(e);
      if (
        drawing &&
        drawing.length >= 3 &&
        (el.hasAttribute("data-first") || (q.x === drawing[0].x && q.y === drawing[0].y))
      ) {
        finish();
        return;
      }
      if ((drawing?.length ?? 0) >= 32) {
        E("最多支持 32 个节点。");
        return;
      }
      if (drawing?.some((p) => Math.hypot(p.x - q.x, p.y - q.y) < 0.012))
        return;
      D([...(drawing ?? []), q]);
      E("");
      return;
    }
    if (!hit) return;
    const bend = hit.hasAttribute("data-b"),
      i = Number(hit.getAttribute(bend ? "data-b" : "data-v"));
    I(i);
    push();
    grab.current = { i, bend };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function del() {
    if (ps.length <= 3) {
      E("闭合路径至少保留 3 个节点。");
      return;
    }
    const v = ps.filter((_, i) => i !== current),
      b = bs.filter((_, i) => i !== current);
    b[(current - 1 + b.length) % b.length] = null;
    write(v, b);
    I(Math.min(current, v.length - 1));
  }
  function undo() {
    if (drawing?.length) {
      D(drawing.slice(0, -1));
      return;
    }
    const v = old.current.pop();
    if (v) {
      S(v);
      I(0);
      E("");
    }
  }
  function usePen(add = false) {
    append(add);
    T("pen");
    D([]);
    E("");
  }
  async function importSvg(file: File) {
    try {
      const contours = parseSvgContours(await file.text(), 32, 16);
      const imported = svgContoursToShape(contours);
      if (!ok(imported)) {
        E("SVG 轮廓相交、接触或退化，无法作为孔形图案。");
        return;
      }
      put(imported);
      selectPath(0);
      I(0);
      D(null);
      T("nodes");
      append(false);
      E("");
    } catch (reason) {
      E(reason instanceof Error ? reason.message : "SVG 导入失败。");
    } finally {
      if (svgFile.current) svgFile.current.value = "";
    }
  }
  function save() {
    if (drawing !== null) {
      E("请先闭合或放弃正在绘制的路径。");
      return;
    }
    if (!validMorph(doc)) {
      E("轮廓边界交叉、接触或退化，请移动节点后再应用。");
      return;
    }
    apply(mismatch ? { ...doc, mode: "base" } : doc);
  }
  useEffect(() => {
    const focus = document.activeElement as HTMLElement;
    dialog.current?.focus();
    return () => focus?.focus();
  }, []);
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        let a = [
          ...dialog.current!.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input:not(:disabled), select",
          ),
        ].filter((n) => n.offsetParent !== null);
        if (
          a.length &&
          document.activeElement === a[e.shiftKey ? 0 : a.length - 1]
        ) {
          e.preventDefault();
          a[e.shiftKey ? a.length - 1 : 0].focus();
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (drawing !== null) {
          D(null);
          T("nodes");
          E("");
        } else close();
        return;
      }
      if ((e.target as Element).closest("input,select,textarea")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.stopImmediatePropagation();
        undo();
      }
      if (e.key === "Delete" && tool !== "pen") {
        e.preventDefault();
        e.stopImmediatePropagation();
        del();
      }
      if (e.key === "Enter" && tool === "pen") {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish();
      }
    };
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  });
  const valid = ok(doc[side]);
  const mismatch = (doc.base.extra?.length ?? 0) !== (doc.target.extra?.length ?? 0);
  const btn = (name: string, icon: string, fn: () => void, on?: boolean) => (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={on}
      onClick={fn}
    >
      <Icon id={icon} size={16} />
    </button>
  );
  const strokeProps = { vectorEffect: "non-scaling-stroke" as const };
  return (
    <div className="pathScrim">
      <div
        className="pathEditor"
        data-path-editor=""
        role="dialog"
        aria-modal="true"
        aria-label="路径编辑器"
        ref={dialog}
        tabIndex={-1}
      >
        <div className="pathTop">
          <b>
            <Icon id="curve" />
            路径编辑器
          </b>
          <div className="pathTabs">
            {(["base", "target"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={side === k}
                onClick={() => setSide(k)}
              >
                {labels[k]}
              </button>
            ))}
          </div>
          {btn("叠显另一形状", "eye", () => H(!ghost), ghost)}
          {btn("网格", "grid", () => G(!grid), grid)}
          <SnapButton snap={snap}/>
          <button
            onClick={undo}
            disabled={!old.current.length && !drawing?.length}
          >
            撤销
          </button>
        </div>
        <div className="pathMain">
          <nav>
            {btn(
              "编辑节点",
              "pointer",
              () => {
                D(null);
                T("nodes");
              },
              tool === "nodes",
            )}
            {btn("绘制闭合路径", "gradient", () => {
              if (tool === "pen") return;
              if (contours.length >= 16) { E("最多支持 16 条子路径。"); return; }
              usePen(shape.kind === "custom" || contours.length > 1);
            }, tool === "pen")}
            {btn(
              "弯曲边线",
              "curve",
              () => {
                D(null);
                T("bend");
              },
              tool === "bend",
            )}
            <hr />
            {shapesList.map((k) => (
              <button
                key={k}
                aria-label={"插入" + shapes[k]}
                title={"替换为" + shapes[k]}
                onClick={() => {
                  replacePart({ kind: k });
                  D(null);
                  T("nodes");
                  I(0);
                }}
              >
                <Glyph shape={{ kind: k }} />
              </button>
            ))}
          </nav>
          <div className="pathCanvas">
            <svg
              ref={svg}
              data-path-canvas=""
              aria-label="轮廓编辑画布"
              viewBox="-1.26 -1.17 2.52 2.34"
              onPointerDown={down}
              onPointerMove={(e) => {
                if (grab.current)
                  change(grab.current.i, toPoint(e), grab.current.bend, false);
                else if (tool === "pen") toPoint(e);
              }}
              onPointerLeave={() => { if (!grab.current) snap.mark(null); }}
              onPointerUp={() => { grab.current = null; snap.mark(null); }}
              onPointerCancel={() => { grab.current = null; snap.mark(null); }}
              onLostPointerCapture={() => { grab.current = null; snap.mark(null); }}
              onDoubleClick={() => {
                if (tool === "pen") finish();
              }}
            >
              <defs>
                <pattern
                  id="edgrid"
                  width=".2"
                  height=".2"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M.2 0H0V.2"
                    fill="none"
                    stroke="#343437"
                    strokeWidth=".003"
                  />
                </pattern>
              </defs>
              {grid && (
                <rect x="-2" y="-2" width="4" height="4" fill="url(#edgrid)" />
              )}
              <path
                d="M-2 0H2 M0 -2V2"
                stroke="#49494c"
                strokeWidth="1"
                {...strokeProps}
              />
              <circle
                r="1"
                fill="none"
                stroke="#844249"
                strokeDasharray="4 5"
                {...strokeProps}
              />
              {ghost && (
                <path
                  d={pathData(rawRings(other))}
                  fill="none"
                  stroke="#59b795"
                  strokeDasharray="5 4"
                  {...strokeProps}
                />
              )}
              <path d={pathData(rawRings(doc[side]))} fillRule="evenodd"
                fill={valid ? "#e89f252b" : "#e6555533"}
                stroke="#ab8848" {...strokeProps}/>
              <polygon
                points={pointsText(flat)} fill="none"
                stroke={valid ? "#e9a325" : "#ff7777"}
                strokeWidth="1.8"
                {...strokeProps}
              />
              {tool === "bend" &&
                ps.map((a, i) => {
                  const b = ps[(i + 1) % ps.length],
                    c = bs[i] ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
                  return (
                    <g key={i}>
                      <polyline
                        points={pointsText([a, c, b])}
                        fill="none"
                        stroke="#6ea5b8"
                        strokeDasharray="3 4"
                        {...strokeProps}
                      />
                      <circle
                        data-b={i}
                        cx={c.x}
                        cy={c.y}
                        r=".027"
                        fill="#73c5e2"
                        stroke="#111"
                        {...strokeProps}
                      />
                    </g>
                  );
                })}
              {tool !== "pen" &&
                ps.map((p, i) => (
                  <circle
                    key={i}
                    data-v={i}
                    cx={p.x}
                    cy={p.y}
                    r=".025"
                    fill={i === current ? "#fff2bc" : "#272421"}
                    stroke="#f5ad30"
                    {...strokeProps}
                  />
                ))}
              {drawing && (
                <>
                  <polyline
                    points={pointsText(drawing)}
                    fill="none"
                    stroke="#ffde82"
                    strokeWidth="2"
                    {...strokeProps}
                  />
                  {drawing.map((p, i) => (
                    <circle key={i} data-first={i === 0 ? "" : undefined} cx={p.x} cy={p.y} r=".024" fill="#ffde82" />
                  ))}
                </>
              )}
              {snap.enabled && snap.hit && <SnapMark at={snap.hit} label={snap.hit.label} unit={pixel}/>}
            </svg>
            <div>
              {tool === "pen"
                ? "单击放点 · 点首节点或 Enter 闭合"
                : tool === "bend"
                  ? "拖动蓝色手柄使边线弯曲"
                  : "拖动节点修改轮廓 · 绿色虚线为另一端"}
            </div>
          </div>
          <aside>
            <h3>▱　图层</h3>
            <input
              ref={svgFile}
              className="svgFileInput"
              type="file"
              accept=".svg,image/svg+xml"
              aria-label={`导入 SVG 到${labels[side]}图案`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importSvg(file);
              }}
            />
            <button
              className="maskWide svgImportButton"
              onClick={() => svgFile.current?.click()}
            >
              <Icon id="file" size={14} />
              导入 SVG 到{labels[side]}图案
            </button>
            <label>{labels[side]}图案
              <select aria-label="当前子路径" value={activePath} disabled={tool === "pen"}
                onChange={e => { selectPath(+e.target.value); I(0); E(""); }}>
                {contours.map((_,i) => <option key={i} value={i}>子路径 {i+1}</option>)}
              </select>
            </label>
            <div className="nodeBtns">
              <button disabled={tool === "pen" || contours.length >= 16} onClick={() => usePen(true)}>添加子路径</button>
              <button disabled={tool === "pen" || contours.length === 1} onClick={() => {
                put(grouped(contours.filter((_,i) => i !== activePath)));
                selectPath(Math.max(0,activePath-1)); I(0);
              }}>删除子路径</button>
            </div>
            <h3>路径属性</h3>
            <p>{tool === "pen" ? (appending ? "绘制新子路径" : "重绘当前子路径") : `共 ${contours.length} 条子路径 · 当前 ${ps.length} 个节点`}</p>
            {tool === "pen" ? (
              <>
                <button onClick={finish}>闭合路径</button>
                <button
                  onClick={() => {
                    T("nodes");
                    D(null);
                    E("");
                  }}
                >
                  放弃绘制
                </button>
              </>
            ) : (
              <>
                <label>
                  选中节点
                  <select
                    aria-label="选中路径节点"
                    value={current}
                    onChange={(e) => I(+e.target.value)}
                  >
                    {ps.map((_, i) => (
                      <option key={i} value={i}>
                        节点 {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                {(["x", "y"] as const).map((k) => (
                  <Field
                    key={k}
                    label={"节点 " + k.toUpperCase()}
                    unit="%"
                    scale={[-100, 100, 1]}
                    v={Math.round(sel[k] * 1000) / 10}
                    change={(v) => {
                      if (Number.isFinite(v))
                        change(
                          current,
                          { ...sel, [k]: clamp(v / 100, -1, 1) },
                          false,
                          false,
                        );
                    }}
                    begin={() => {
                      if (!fieldStart.current) fieldStart.current = doc;
                    }}
                    end={() => {
                      if (fieldStart.current && fieldStart.current !== doc)
                        {old.current=[...old.current.slice(-49),fieldStart.current];refreshHistory(v=>v+1);}
                      fieldStart.current = null;
                    }}
                  />
                ))}
                <div className="nodeBtns">
                  <button
                    disabled={ps.length >= 32}
                    onClick={() => {
                      let a = ps[current],
                        b = ps[(current + 1) % ps.length],
                        c = bs[current],
                        v = [...ps],
                        bend = [...bs];
                      const mid = (u: Point, v: Point) => ({
                        x: (u.x + v.x) / 2,
                        y: (u.y + v.y) / 2,
                      });
                      v.splice(
                        current + 1,
                        0,
                        c ? mid(mid(a, c), mid(c, b)) : mid(a, b),
                      );
                      bend.splice(
                        current,
                        1,
                        c ? mid(a, c) : null,
                        c ? mid(c, b) : null,
                      );
                      write(v, bend);
                      I(current + 1);
                    }}
                  >
                    边上加点
                  </button>
                  <button onClick={del}>删除节点</button>
                </div>
              </>
            )}
            <h3>过渡预览</h3>
            {validMorph(doc) && (
              <svg className="blendGlyph" viewBox="-1.2 -1.2 2.4 2.4">
                <path
                  d={pathData(groupInterpolator({...doc, mode: "gradient", mix: 1})(preview / 100))} fillRule="evenodd"
                  fill="#dfaf59"
                />
              </svg>
            )}
            <Field
              label="预览位置"
              unit="%"
              scale={[0, 100, 1]}
              v={preview}
              change={(n) => P(clamp(n || 0, 0, 100))}
              begin={() => {}}
              end={() => {}}
            />
          </aside>
        </div>
        <footer>
          <span role="status">
            {err ||
              (!valid
                ? "边界相交、接触或退化，请调整节点。"
                : mismatch ? "两端子路径数量不同，应用时使用「仅起始形状」。" : "图案整体居中并适配孔径")}
          </span>
          <button onClick={close}>取消</button>
          <button className="gold" onClick={save}>
            应用
          </button>
        </footer>
      </div>
    </div>
  );
}

