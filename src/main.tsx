import { ShapePanel } from "./ShapePanel";
import { ArrayPanel } from "./ArrayPanel";
import { pointsText, pathData } from "./shapes";
import { Field, Slider, limits } from "./Field";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { build, changePoint, isDesign, type Design } from "./geometry";
import { names, type Kind } from "./controllers";
import {
  load,
  library,
  samples,
  draftKey,
  libKey,
  get,
  type Entry,
} from "./storage";
import { Board, type Tool } from "./Board";
import { Icon, Mark } from "./icons";
import { makeFile } from "./export";
import "./style.css";
function Card({
  title,
  icon,
  children,
}: {
  title: string;
  icon: string;
  children: ReactNode;
}) {
  const [open, O] = useState(true);
  return (
    <section className="card">
      <button
        className="cardtitle"
        aria-expanded={open}
        onClick={() => O(!open)}
      >
        <Icon id={icon} size={14} />
        <b>{title}</b>
        <Icon
          id="down"
          size={13}
          style={{
            marginLeft: "auto",
            transform: open ? "" : "rotate(-90deg)",
          }}
        />
      </button>
      {open && <div className="cardbody">{children}</div>}
    </section>
  );
}
function Thumb({ d }: { d: Design }) {
  const r = useMemo(() => build(d), [d]);
  return (
    <svg viewBox={`0 0 ${d.width} ${d.height}`} aria-hidden="true">
      {r.holes.map((h) =>
        h.rings ? <path key={h.id} d={pathData(h.rings)} fillRule="evenodd" fill={d.color}/> : h.poly ? (
          <polygon key={h.id} fill={d.color} points={pointsText(h.poly)} />
        ) : (
          <circle key={h.id} cx={h.x} cy={h.y} r={h.r} fill={d.color} />
        ),
      )}
    </svg>
  );
}
type Modal = { kind: "save" | "clear" | "reset" | "delete"; id?: string };
function App() {
  const [d, S] = useState(load),
    ref = useRef(d),
    past = useRef<Design[]>([]),
    future = useRef<Design[]>([]),
    group = useRef<Design | null>(null),
    [hist, Bump] = useState(0),
    [rev, Rev] = useState(0),
    [tool, T] = useState<Tool>("select"),
    [sel, Sel] = useState<string | null>(d.controllers[0]?.id ?? null),
    [showRange, ShowRange] = useState(true),
    [idx, Idx] = useState(0),
    [items, Items] = useState(library),
    [help, Help] = useState(() => !get("perfora.tour.v2")),
    [menu, Menu] = useState(false),
    [modal, Modal] = useState<Modal | null>(null),
    [name, Name] = useState(""),
    [msg, Msg] = useState(""),
    [fault, Fault] = useState(false),
    [defs, Defs] = useState({ target: 2, radius: 35 }),
    [side, Side] = useState<"left" | "right" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null),
    modalRef = useRef<HTMLDivElement>(null),
    r = useMemo(() => build(d), [d]),
    active = d.controllers.find((c) => c.id === sel);
  const push = (v: Design) => {
    past.current = [...past.current.slice(-99), v];
    future.current = [];
    Bump((i) => i + 1);
  };
  const begin = () => {
    if (!group.current) group.current = ref.current;
  };
  function assign(n: Design) {
    ref.current = n;
    S(n);
  }
  function edit(n: Design) {
    if (!group.current) push(ref.current);
    assign(n);
  }
  function end() {
    const o = group.current;
    group.current = null;
    if (
      o &&
      o !== ref.current &&
      JSON.stringify(o) !== JSON.stringify(ref.current)
    )
      push(o);
  }
  function scene() {
    Sel(ref.current.controllers[0]?.id ?? null);
    T("select");
    Rev((v) => v + 1);
  }
  function replace(n: Design) {
    end();
    edit(structuredClone(n));
    scene();
  }
  function history(redo: boolean) {
    end();
    let from = redo ? future : past,
      to = redo ? past : future;
    let n = from.current.pop();
    if (!n) return;
    to.current.push(ref.current);
    assign(n);
    Sel((old) =>
      n.controllers.some((c) => c.id === old)
        ? old
        : (n.controllers[0]?.id ?? null),
    );
    T("select");
    Bump((i) => i + 1);
  }
  useEffect(() => {
    if (!isDesign(d)) return;
    const save = () => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(d));
        Fault(false);
      } catch {
        Fault(true);
      }
    };
    const t = group.current ? setTimeout(save, 250) : null;
    if (!t) save();
    const flush = () => {
      if (group.current) save();
    };
    window.addEventListener("pagehide", flush);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("pagehide", flush);
    };
  }, [d, hist]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => Msg(""), 3000);
    return () => clearTimeout(t);
  }, [msg]);
  useEffect(() => {
    if (!menu) return;
    const f = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) Menu(false);
    };
    window.addEventListener("pointerdown", f);
    return () => window.removeEventListener("pointerdown", f);
  }, [menu]);
  function closeHelp() {
    Help(false);
    try {
      localStorage.setItem("perfora.tour.v2", "true");
    } catch {}
  }
  function choose(t: Tool) {
    if (["point", "line", "curve"].includes(t)) {
      if (
        !Number.isFinite(defs.radius) ||
        defs.radius < 0.01 ||
        defs.radius > 10000 ||
        !Number.isFinite(defs.target) ||
        defs.target < 0.01 ||
        defs.target > 10000
      ) {
        Msg("目标孔径与半径应为 0.01–10000 mm");
        return;
      }
      Sel(null);
    }
    T(t);
    Side(null);
    Menu(false);
    closeHelp();
  }
  function remove() {
    if (!active) return;
    edit({ ...d, controllers: d.controllers.filter((c) => c.id !== sel) });
    Sel(null);
    T("select");
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        Menu(false);
        Modal(null);
        Side(null);
      }
      if (
        modal ||
        document.querySelector("[data-path-editor]") ||
        (e.target as Element)?.closest(
          "input,select,textarea,[contenteditable=true]",
        )
      )
        return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) {
        e.preventDefault();
        history(k === "y" || e.shiftKey);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "r") choose(tool === "ruler" ? "select" : "ruler");
      if (k === "z") choose(tool === "zoom" ? "select" : "zoom");
      if (e.key === "Delete" && tool === "select") {
        e.preventDefault();
        remove();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  useEffect(() => {
    if (!modal) return;
    const old = document.activeElement as HTMLElement;
    const el = modalRef.current;
    const input = el?.querySelector("input");
    if (input) {
      input.focus();
      input.select();
    } else el?.querySelector("button")?.focus();
    return () => old?.focus();
  }, [modal]);
  function store(l: Entry[]) {
    try {
      localStorage.setItem(libKey, JSON.stringify(l));
      Items(l);
      return true;
    } catch {
      Msg("存储失败：请检查浏览器存储空间");
      return false;
    }
  }
  function confirm() {
    if (!modal) return;
    if (modal.kind === "save") {
      const s = name.trim();
      if (!s || !isDesign(d)) return;
      if (
        store([
          ...items,
          { id: crypto.randomUUID(), name: s, design: structuredClone(d) },
        ])
      )
        Msg("已存入本机方案库");
      else return;
    } else if (modal.kind === "delete") {
      if (!store(items.filter((x) => x.id !== modal.id))) return;
    } else if (modal.kind === "reset") replace(samples[0].design);
    else {
      edit({ ...d, controllers: [] });
      Sel(null);
      T("select");
    }
    Modal(null);
  }
  function dl(f: "svg" | "dxf") {
    if (r.issue) return;
    const blob = new Blob([makeFile(d, r, f)], {
        type: f === "svg" ? "image/svg+xml" : "application/dxf",
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `Perfora-${d.width}x${d.height}.${f}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    Menu(false);
    Msg(`${f.toUpperCase()} 图纸已生成`);
  }
  const field = (
    k: "width" | "height" | "min" | "max" | "web" | "margin" | "pitch",
    l: string,
  ) => (
    <Field
      scale={limits[k]}
      label={l}
      v={d[k]}
      change={(n) => edit({ ...d, [k]: n })}
      begin={begin}
      end={end}
    />
  );
  const cf = (k: "radius" | "target", l: string) => (
    <Field
      scale={limits[k]}
      label={l}
      v={active ? active[k] : defs[k]}
      begin={begin}
      end={end}
      change={(n) =>
        active
          ? edit({
              ...d,
              controllers: d.controllers.map((c) =>
                c.id === sel ? { ...c, [k]: n } : c,
              ),
            })
          : Defs({ ...defs, [k]: n })
      }
    />
  );
  function coords(base: boolean) {
    const nodes = base ? [d.a, d.b] : active?.nodes;
    if (!nodes?.length) return null;
    const n = Math.min(idx, nodes.length - 1);
    return (
      <details className="detail">
        <summary>节点位置 · 毫米</summary>
        <select
          aria-label="坐标调节节点"
          value={n}
          onChange={(e) => Idx(+e.target.value)}
        >
          {nodes.map((_, i) => (
            <option key={i} value={i}>
              {base ? (i ? "端点 B" : "端点 A") : `节点 ${i + 1}`}
            </option>
          ))}
        </select>
        <div className="pair">
          {(["x", "y"] as const).map((k) => {
            const size = k === "x" ? d.width : d.height;
            if (!(size > 0)) return null;
            return (
              <Field
                key={k}
                label={"坐标 " + k.toUpperCase()}
                scale={[0, size, 0.01]}
                v={Number((nodes[n][k] * size).toFixed(5))}
                begin={begin}
                end={end}
                change={(v) => {
                  if (!Number.isFinite(v) || v < 0 || v > size) return;
                  const next = { ...nodes[n], [k]: v / size };
                  if (base) edit(changePoint(d, n ? "b" : "a", next));
                  else if (active) {
                    if (
                      nodes.some(
                        (s, i) => i !== n && s.x === next.x && s.y === next.y,
                      )
                    )
                      return;
                    edit({
                      ...d,
                      controllers: d.controllers.map((c) =>
                        c.id === active.id
                          ? {
                              ...c,
                              nodes: c.nodes.map((v, i) =>
                                i === n ? next : v,
                              ),
                            }
                          : c,
                      ),
                    });
                  }
                }}
              />
            );
          })}
        </div>
      </details>
    );
  }
  const ib = (
    id: string,
    label: string,
    fn: () => void,
    pressed?: boolean,
    disabled = false,
  ) => (
    <button
      className="iconbtn"
      title={label}
      aria-label={label}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={fn}
    >
      <Icon id={id} />
    </button>
  );
  return (
    <div className="app">
      <header>
        <div className="brand">
          <Mark />
          <strong>
            孔序<span>Perfora</span>
          </strong>
        </div>
        {ib("info", "帮助", () => Help(!help), help)}
        <div className="headerTools">
          {ib("reset", "恢复默认样件", () => Modal({ kind: "reset" }))}
          {ib(
            "ruler",
            "标尺工具 (R)",
            () => choose(tool === "ruler" ? "select" : "ruler"),
            tool === "ruler",
          )}
          {ib(
            "fit",
            "画布缩放 (Z)",
            () => choose(tool === "zoom" ? "select" : "zoom"),
            tool === "zoom",
          )}
          <i />
          {ib(
            "undo",
            "撤销",
            () => history(false),
            undefined,
            !past.current.length,
          )}
          {ib(
            "redo",
            "重做",
            () => history(true),
            undefined,
            !future.current.length,
          )}
          <div ref={menuRef} className="exportWrap">
            <button
              className="export"
              aria-expanded={menu}
              onClick={() => Menu(!menu)}
            >
              <Icon id="download" />
              导出
              <Icon id="down" size={13} />
            </button>
            {menu && (
              <div className="exportMenu">
                <small>导出图纸 · 毫米</small>
                {(["svg", "dxf"] as const).map((f) => (
                  <button
                    disabled={!!r.issue}
                    key={f}
                    onClick={() => dl(f)}
                    aria-label={"导出 " + f.toUpperCase()}
                  >
                    <Icon id="file" />
                    <b>{f.toUpperCase()}</b>
                    <span>{f === "svg" ? "矢量图纹" : "2D CAD 图纸"}</span>
                  </button>
                ))}
                <p className={r.issue ? "bad" : ""}>
                  {r.issue || "边界与净距检查通过"}
                </p>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="mobiletabs">
        <button onClick={() => Side(side === "left" ? null : "left")}>
          文件与画布
        </button>
        <button onClick={() => Side(null)}>设计画布</button>
        <button onClick={() => Side(side === "right" ? null : "right")}>
          图案参数
        </button>
      </div>
      <main>
        <aside className={"left " + (side === "left" ? "shown" : "")}>
          <Card title="存储库" icon="layers">
            <div className="subhead">
              <b>内置样件</b>
              <small>{samples.length} 个方案</small>
            </div>
            <div className="samples">
              {samples.map((a, i) => (
                <button
                  key={a.name}
                  title={"载入" + a.name}
                  aria-label={"载入" + a.name}
                  onClick={() => { replace(a.design); Sel(null); }}
                >
                  <Thumb d={a.design} />
                  <span>
                    <i>0{i + 1}</i>
                    {a.name}
                  </span>
                </button>
              ))}
            </div>
            <div className="subhead">
              <b>
                <Icon id="folder" size={13} /> 浏览器存储 <em>›</em> 本机方案
              </b>
              <small>{items.length}</small>
            </div>
            <div className="library">
              <button
                className="saveTile"
                disabled={!isDesign(d)}
                onClick={() => {
                  Name(`孔板方案 ${items.length + 1}`);
                  Modal({ kind: "save" });
                }}
              >
                <Icon id="plus" size={22} />
                保存
              </button>
              {items.map((e) => (
                <div className="entry" key={e.id}>
                  <button
                    title={"打开 " + e.name}
                    aria-label={"打开 " + e.name}
                    onClick={() => {
                      replace(e.design);
                      Msg(`已打开：${e.name}`);
                    }}
                  >
                    <Thumb d={e.design} />
                    <span>{e.name}</span>
                  </button>
                  <button
                    className="removeEntry"
                    aria-label={"删除 " + e.name}
                    onClick={() => Modal({ kind: "delete", id: e.id })}
                  >
                    <Icon id="close" size={10} />
                  </button>
                </div>
              ))}
            </div>
            <div className="stored">
              <i />
              {fault
                ? "本机存储不可用"
                : !isDesign(d)
                  ? "无效参数未保存"
                  : "草稿自动保存在此浏览器"}
            </div>
          </Card>
          <Card title="画布设置" icon="panel">
            <div className="pair">
              {field("width", "板宽")}
              {field("height", "板高")}
            </div>
          </Card>
          <Card title="边界" icon="fit">
            <label className="desc">外框边界类型</label>
            <div className="property">
              <Icon id="panel" />
              矩形
            </div>
            {field("margin", "边缘留白")}
            {field("web", "最小孔间净距")}
          </Card>
        </aside>
        <div className="center">
          <Board
            d={d}
            r={r}
            tool={tool}
            setTool={choose}
            selected={sel}
            select={Sel}
            edit={edit}
            begin={begin}
            end={end}
            message={Msg}
            help={help}
            closeHelp={closeHelp}
            defaults={defs}
            showRange={showRange}
            revision={rev}
          />
        </div>
        <aside className={"right " + (side === "right" ? "shown" : "")}>
          <Card title="渐变控制" icon="gradient">
            <div className="modebar">
              <span>
                <Icon id="gap" size={14} />
                尺寸
              </span>
              <small>影响孔径</small>
            </div>
            <div className="well">
              <div className="subhead">
                <b>交互控制器</b>
                <small>{d.controllers.length} / 64</small>
              </div>
              <div className="seg">
                {(["point", "line", "curve"] as const).map((k) => (
                  <button
                    key={k}
                    aria-label={names[k] + "工具"}
                    aria-pressed={tool === k}
                    onClick={() => choose(tool === k ? "select" : k)}
                  >
                    <Icon size={14} id={k === "point" ? "target" : k} />
                    {names[k]}
                  </button>
                ))}
              </div>
              <div className="ctrlstatus">
                <i />
                {active
                  ? "已选中 · " + names[active.kind] + "控制器"
                  : "新控制器参数"}
              </div>
              {cf("target", "目标孔径")}
              {cf("radius", "影响半径")}
              <button
                className="rangeToggle"
                aria-pressed={showRange}
                onClick={() => ShowRange(!showRange)}
              >
                <Icon id="eye" size={14} />
                显示影响范围 <b>{showRange ? "开" : "关"}</b>
              </button>
              {!active && (
                <small className="rangeNote">
                  选择已有控制器，或在画布上放置新控制器查看范围。
                </small>
              )}
              {active && coords(false)}
              <div className="actionrow">
                <button disabled={!active} onClick={remove}>
                  <Icon id="minus" size={13} />
                  删除选中
                </button>
                <button
                  disabled={!d.controllers.length}
                  className="danger"
                  onClick={() => Modal({ kind: "clear" })}
                >
                  <Icon id="trash" size={13} />
                  清空
                </button>
              </div>
            </div>
            <div className="subhead">
              <b>控制器列表</b>
              <small>{d.controllers.length}</small>
            </div>
            <div className="controllerList">
              {d.controllers.length ? (
                d.controllers.map((c, i) => (
                  <button
                    key={c.id}
                    aria-pressed={sel === c.id}
                    onClick={() => {
                      Sel(c.id);
                      T("select");
                      closeHelp();
                    }}
                  >
                    <Icon
                      id={c.kind === "point" ? "target" : c.kind}
                      size={14}
                    />
                    {names[c.kind]}控制器 {i + 1}
                    <small>{c.nodes.length} 节点</small>
                  </button>
                ))
              ) : (
                <p>尚未添加，选择上方工具开始绘制。</p>
              )}
            </div>
          </Card>
          <Card title="点样式" icon="circle">
            <ShapePanel d={d} edit={edit} begin={begin} end={end} />
            <div className="pair">
              {field("min", "最小孔径")}
              {field("max", "最大孔径")}
            </div>
            <button
              className="wide"
              aria-pressed={tool === "base"}
              onClick={() => choose(tool === "base" ? "select" : "base")}
            >
              <Icon id="gradient" size={14} />
              编辑基础渐变 A / B
            </button>
            {tool === "base" && coords(true)}
            <label className="colorRow">
              预览色彩
              <span>
                <input
                  type="color"
                  value={d.color}
                  aria-label="预览色彩"
                  onFocus={begin}
                  onBlur={end}
                  onChange={(e) => edit({ ...d, color: e.target.value })}
                />
                {d.color.toUpperCase()}
              </span>
            </label>
            <details className="detail">
              <summary>RGB 色彩滑块</summary>
              {["红", "绿", "蓝"].map((l, i) => (
                <div className="rgb" key={l}>
                  <span>{l}</span>
                  <Slider
                    label={l + "色通道"}
                    v={parseInt(d.color.slice(1 + 2 * i, 3 + 2 * i), 16)}
                    unit=""
                    scale={[0, 255, 1]}
                    begin={begin}
                    end={end}
                    change={(n) => {
                      const k = 1 + 2 * i;
                      edit({
                        ...d,
                        color:
                          d.color.slice(0, k) +
                          n.toString(16).padStart(2, "0") +
                          d.color.slice(k + 2),
                      });
                    }}
                  />
                  <output>
                    {parseInt(d.color.slice(1 + 2 * i, 3 + 2 * i), 16)}
                  </output>
                </div>
              ))}
            </details>
          </Card>
          <Card title="排列模式" icon="array">
            <ArrayPanel d={d} edit={edit} begin={begin} end={end}/>
          </Card>
        </aside>
      </main>
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
      {modal && (
        <div className="scrim" onClick={() => Modal(null)}>
          <div
            className="dialog"
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement)
                confirm();
              if (e.key === "Tab") {
                const a = [
                  ...e.currentTarget.querySelectorAll<HTMLElement>(
                    "button:not(:disabled), input",
                  ),
                ];
                if (
                  document.activeElement === a[e.shiftKey ? 0 : a.length - 1]
                ) {
                  e.preventDefault();
                  a[e.shiftKey ? a.length - 1 : 0].focus();
                }
              }
            }}
          >
            <small>PERFORA / WORKSPACE</small>
            <h2 id="dialog-title">
              {
                {
                  save: "保存本机方案",
                  clear: "清空所有控制器？",
                  delete: "删除已保存的方案？",
                  reset: "恢复默认样件？",
                }[modal.kind]
              }
            </h2>
            {modal.kind === "save" ? (
              <input
                aria-label="方案名称"
                maxLength={48}
                value={name}
                onChange={(e) => Name(e.target.value)}
              />
            ) : (
              <p>
                {
                  {
                    clear: "基础渐变会保留。此操作可撤销。",
                    delete: "只删除本机存档，不影响当前草稿。",
                    reset: `用「${samples[0].name}」替换当前设计。此操作可撤销。`,
                  }[modal.kind]
                }
              </p>
            )}
            <div>
              <button onClick={() => Modal(null)}>取消</button>
              <button
                className="gold"
                disabled={modal.kind === "save" && !name.trim()}
                onClick={confirm}
              >
                确认
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
