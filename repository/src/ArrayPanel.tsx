import { useState } from "react";
import { Field, limits, type Scale } from "./Field";
import { arrayModes, rowSpacing, type ArrayMode, type Design } from "./geometry";
import type { Tool } from "./Board";

const labels: Record<ArrayMode, string> = {
  random: "随机分布", grid: "网格阵列", path: "路径阵列",
  spiral: "螺旋阵列", concentric: "同心圆阵列", fibonacci: "斐波那契数列",
  cross: "交叉线排列", rosette: "圆花纹样", voronoi: "石头裂纹", streamline: "流线纹理",
  free: "自由画布", ai: "AI 定制",
};

function PatternGlyph({ mode, active = false }: { mode: ArrayMode; active?: boolean }) {
  const dots: [number, number][] = [];
  if (mode === "grid" || mode === "cross" || mode === "streamline") {
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      let x = 7 + i * 6, y = 7 + j * 6;
      if (mode === "cross") x += (j - 2) * 1.5;
      if (mode === "streamline") y += Math.sin(i * 1.35 + j * .5) * 2;
      dots.push([x, y]);
    }
  } else if (mode === "random" || mode === "voronoi") {
    dots.push(...[[6,8],[13,5],[22,9],[31,6],[9,17],[18,15],[29,18],[5,27],[15,30],[24,25],[33,31],[20,35]] as [number,number][]);
  } else if (mode === "rosette") {
    // Rendered as radial petals below instead of generic dots.
  } else if (mode === "path") {
    for (let i = 0; i < 13; i++) dots.push([4 + i * 2.5, 20 + Math.sin(i * .62) * 11]);
  } else if (mode === "spiral") {
    for (let i = 0; i < 24; i++) {
      const a = i * .62, r = i * .62; dots.push([20 + Math.cos(a) * r, 20 + Math.sin(a) * r]);
    }
  } else if (mode === "concentric") {
    dots.push([20,20]);
    for (const r of [7,13]) for (let i=0;i<Math.round(r*.8);i++) {
      const a=i*Math.PI*2/Math.round(r*.8); dots.push([20+Math.cos(a)*r,20+Math.sin(a)*r]);
    }
  } else if (mode === "fibonacci") {
    for (let i=0;i<30;i++) {
      const a=i*2.4,r=2.5*Math.sqrt(i); dots.push([20+Math.cos(a)*r,20+Math.sin(a)*r]);
    }
  } else if (mode === "free") {
    dots.push([8,12],[25,9],[30,23],[13,29]);
  } else {
    dots.push([7,24],[13,13],[20,28],[27,10],[33,23]);
  }
  return <svg className="arrayGlyph" viewBox="0 0 40 40" aria-hidden="true">
    {mode === "rosette" && <>
      {Array.from({length: 12}, (_, i) => {
        const a = i * 30, r = i % 2 ? 11 : 12;
        const rad = a * Math.PI / 180;
        const x = 20 + Math.cos(rad) * r, y = 20 + Math.sin(rad) * r;
        return <ellipse key={`large-${i}`} cx={x} cy={y} rx={3.4} ry={1.15}
          transform={`rotate(${a} ${x} ${y})`}
          fill="currentColor" opacity={active ? .9 : .72}/>;
      })}
      {Array.from({length: 8}, (_, i) => {
        const a = i * 45 + 22.5, rad = a * Math.PI / 180;
        const x = 20 + Math.cos(rad) * 5, y = 20 + Math.sin(rad) * 5;
        return <ellipse key={`small-${i}`} cx={x} cy={y} rx={2.2} ry={.75}
          transform={`rotate(${a} ${x} ${y})`}
          fill="currentColor" opacity=".58"/>;
      })}
    </>}
    {mode === "voronoi" && <path d="M4 12l9-8 9 7 13-5-2 14 4 12-14 4-10-7-9 5 2-14zM13 4v25m9-18 1 25M6 20h27M13 29l10-9 10 12"
      fill="none" stroke="currentColor" strokeWidth=".8"/>}
    {mode === "free" && <path d="M7 31l7-16 8 10 8-18 4 24z" fill="currentColor" opacity=".38"/>}
    {mode === "ai" && <path d="M20 5l2.5 9 9 2.5-9 2.5-2.5 9-2.5-9-9-2.5 9-2.5z" fill="currentColor" opacity=".55"/>}
    {dots.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={active ? 1.55 : 1.3} fill="currentColor"/>)}
  </svg>;
}

type Props = {
  d: Design; edit: (d: Design) => void; begin: () => void; end: () => void;
  tool: Tool; setTool: (tool: Tool) => void;
};
type NumberKey =
  | "pitch" | "rowPitch" | "offsetX" | "offsetZ" | "gridAngle"
  | "stepAngle" | "stepOffset" | "arrayCount" | "arraySeed"
  | "patternAmount" | "patternTurns";

export function ArrayPanel({ d, edit, begin, end, tool, setTool }: Props) {
  const [open, setOpen] = useState(false);
  const mode = d.arrayMode ?? "grid";
  function field(key: NumberKey, label: string, scale: Scale, unit = "mm") {
    const defaults: Partial<Record<NumberKey, number>> = {
      arrayCount: Math.max(1, Math.floor(d.width * d.height / (d.pitch * rowSpacing(d)))),
      arraySeed: 7, patternAmount: 28, patternTurns: 2.5,
    };
    const value = key === "rowPitch" ? rowSpacing(d) : d[key] ?? defaults[key] ?? 0;
    return <Field label={label} v={value} change={n => edit({ ...d, [key]: n })}
      begin={begin} end={end} scale={scale} unit={unit} />;
  }
  const offsetRange = (size: number, value = 0): Scale => {
    const extent = Math.max(1, Number.isFinite(size) ? size : 1, Number.isFinite(value) ? Math.abs(value) : 0);
    return [-extent, extent, .1];
  };
  const count = field(
    "arrayCount",
    mode === "voronoi"
      ? "泰森单元数量"
      : mode === "rosette"
        ? "主花瓣数量"
        : "点位数量",
    mode === "voronoi"
      ? [3, 500, 1]
      : mode === "rosette"
        ? [8, 20, 1]
        : [1, 1000, 1],
    mode === "rosette" ? "瓣" : "个",
  );
  function selectMode(next: ArrayMode) {
    if (next === "rosette") {
      const spacing = Math.max(
        18,
        Math.min(120, Math.min(d.width, d.height) * .32),
      );
      // Keep enough material between the interlocking main and connector
      // flowers while making the pointed petals read clearly at fit-to-window.
      const diameter = Math.max(.8, Math.min(20, spacing * .068));
      edit({
        ...d,
        arrayMode: "rosette",
        pitch: spacing,
        arrayCount: 16,
        patternTurns: 2,
        patternAmount: 58,
        min: diameter,
        max: diameter,
        web: Math.min(d.web, Math.max(.2, spacing * .014)),
        stepAngle: 0,
        morph: {
          base: { kind: "petal" },
          target: { kind: "petal" },
          mode: "base",
          mix: 1,
        },
      });
    } else edit({ ...d, arrayMode: next });
    setOpen(false);
    if (next !== "free" && tool === "free") setTool("select");
  }
  return <div className="arrayPanel">
    <button className="arrayFamily" aria-expanded={open} onClick={() => setOpen(!open)}>
      <PatternGlyph mode={mode} active/><b>{labels[mode]}</b><span>{open ? "⌃" : "⌄"}</span>
    </button>
    {open && <div className="arrayMenu" role="listbox" aria-label="排列类型">
      {arrayModes.map(k => <button key={k} role="option" aria-selected={mode === k}
        onClick={() => selectMode(k)}>
        <PatternGlyph mode={k} active={mode === k}/><span>{labels[k]}</span>
      </button>)}
    </div>}

    {mode === "grid" && <>
      <label className="arrayLayout">排列方式
        <span><PatternGlyph mode="grid" active/>
          <select aria-label="排列方式" value={d.layout}
            onChange={e => edit({ ...d, layout: e.target.value as Design["layout"] })}>
            <option value="square">矩形网格（直排）</option>
            <option value="stagger">六角形网格（错排）</option>
          </select>
        </span>
      </label>
      <div className="pair">
        {field("pitch", "水平间距", limits.pitch)}
        {field("rowPitch", "垂直间距", limits.pitch)}
      </div>
      <label className="arrayLink" title="直排时两向间距相等，六角错排时垂直间距为水平间距的 √3/2。">
        <input type="checkbox" checked={d.rowPitch === undefined}
          onChange={e => edit({ ...d, rowPitch: e.target.checked ? undefined : rowSpacing(d) })}/>
        按网格比例联动间距
      </label>
      <div className="pair">
        {field("stepOffset", "跨排偏移", offsetRange(d.shiftBy === "column" ? rowSpacing(d) : d.pitch, d.stepOffset))}
        <label className="arrayBasis">偏移方式
          <select aria-label="偏移方式" value={d.shiftMode ?? "cumulative"}
            onChange={e => edit({ ...d, shiftMode: e.target.value as Design["shiftMode"] })}>
            <option value="cumulative">逐排累加</option><option value="alternate">隔排交替</option>
          </select>
        </label>
      </div>
      <label className="arrayBasis">偏移依据
        <select aria-label="偏移依据" value={d.shiftBy ?? "row"}
          onChange={e => edit({ ...d, shiftBy: e.target.value as Design["shiftBy"] })}>
          <option value="row">依横排 · 正值向右</option><option value="column">依纵列 · 正值向上</option>
        </select>
      </label>
    </>}

    {(mode === "random" || mode === "voronoi") && <>
      <div className="pair">{count}{field("arraySeed", "随机种子", [1,999,1], "")}</div>
      {field("pitch", "最小点距", limits.pitch)}
      {mode === "voronoi" && <small className="voronoiNote">
        以稳定随机种子生成真正的泰森多边形，并按“最小孔间净距”向内收缩形成裂缝；该模式使用单元轮廓，不使用孔形渐变。
      </small>}
    </>}
    {(mode === "path" || mode === "spiral") && <>
      {count}
      <div className="pair">
        {field("patternTurns", mode === "path" ? "路径波数" : "螺旋圈数", [.1,10,.1], "圈")}
        {mode === "path" && field("patternAmount", "路径振幅", [0,100,1], "%")}
      </div>
    </>}
    {mode === "concentric" && <div className="pair">{count}{field("pitch","圆环间距",limits.pitch)}</div>}
    {mode === "fibonacci" && count}
    {mode === "cross" && <div className="pair">{field("pitch","交叉间距",limits.pitch)}{field("rowPitch","纵向间距",limits.pitch)}</div>}
    {mode === "rosette" && <>
      <div className="pair">
        {field("pitch", "主花间距", limits.pitch)}
        {count}
      </div>
      <div className="pair">
        {field("patternTurns", "花瓣环数", [1, 3, 1], "层")}
        {field("patternAmount", "连接花比例", [0, 100, 1], "%")}
      </div>
      <small className="rosetteNote">
        参考圆形几何花窗：主花按三角网格交错重复，花心之间加入较小连接花。默认使用径向尖瓣孔，也可继续在“点样式”修改孔形；参考图的配色只用于视觉参考，不会写入切割文件。
      </small>
    </>}
    {mode === "streamline" && <>
      <div className="pair">{field("pitch","点位间距",limits.pitch)}{field("rowPitch","流线间距",limits.pitch)}</div>
      <div className="pair">{field("patternAmount","弯曲强度",[0,100,1],"%")}{field("patternTurns","波浪数量",[.1,10,.1],"波")}</div>
    </>}
    {mode === "free" && <div className="freeArray">
      <p>当前 {d.freePoints?.length ?? 0} 个点位。进入编辑后，在板内单击添加；拖动点位调整，Alt + 单击删除。</p>
      <div><button aria-pressed={tool === "free"} onClick={() => setTool(tool === "free" ? "select" : "free")}>
        {tool === "free" ? "完成点位编辑" : "进入点位编辑"}
      </button>
      <button disabled={!d.freePoints?.length} onClick={() => edit({ ...d, freePoints: [] })}>清空点位</button></div>
    </div>}
    {mode === "ai" && <label className="aiArray">本地生成描述
      <textarea aria-label="AI 排列描述" maxLength={200} value={d.aiPrompt ?? ""}
        placeholder="例如：80 个向日葵螺旋点位"
        onChange={e => edit({ ...d, aiPrompt: e.target.value })}/>
      <small>本地规则会识别随机、路径、螺旋、同心圆、斐波那契、交叉、圆花纹样、石头纹和流线；描述中的数字作为点位数量。</small>
    </label>}

    {mode !== "free" && <div className="pair">
      {field("offsetX", "格点偏移 X", offsetRange(d.width,d.offsetX))}
      {field("offsetZ", "格点偏移 Z", offsetRange(d.height,d.offsetZ))}
    </div>}
    {mode !== "free" && field("gridAngle", "旋转角度", [-180, 180, 1], "°")}
    {(mode === "grid" || mode === "cross" || mode === "streamline") && <div className="pair">
      {field("stepAngle", "跨排旋转", [-180, 180, 1], "°")}
      <label className="arrayBasis">旋转依据
        <select aria-label="旋转依据" value={d.rotateBy ?? "row"}
          onChange={e => edit({ ...d, rotateBy: e.target.value as Design["rotateBy"] })}>
          <option value="row">依横排</option><option value="column">依纵列</option>
        </select>
      </label>
    </div>}
    <small>排列只改变孔心位置；孔径、形状、净距校验与 SVG / DXF 导出继续使用同一几何结果。</small>
  </div>;
}
