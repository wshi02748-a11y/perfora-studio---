import { Field, limits, type Scale } from "./Field";
import { rowSpacing, type Design } from "./geometry";

function GridGlyph({ stagger = false }: { stagger?: boolean }) {
  return <svg className="arrayGlyph" viewBox="0 0 38 38" aria-hidden="true">
    {Array.from({ length: 16 }, (_, index) => {
      const row = Math.floor(index / 4);
      const shift = stagger ? (row % 2 ? 1.5 : -1.5) : 0;
      return <circle key={index} cx={8.5 + (index % 4) * 7 + shift}
        cy={8.5 + row * 7} r="1.45" fill="currentColor" />;
    })}
  </svg>;
}

type Props = { d: Design; edit: (d: Design) => void; begin: () => void; end: () => void };
type NumberKey = "pitch" | "rowPitch" | "offsetX" | "offsetZ" | "gridAngle" | "stepAngle" | "stepOffset";

export function ArrayPanel({ d, edit, begin, end }: Props) {
  function field(key: NumberKey, label: string, scale: Scale, unit = "mm") {
    const value = key === "rowPitch" ? rowSpacing(d) : d[key] ?? 0;
    return <Field label={label} v={value} change={n => edit({ ...d, [key]: n })}
      begin={begin} end={end} scale={scale} unit={unit} />;
  }
  const offsetRange = (size: number, value = 0): Scale => {
    const extent = Math.max(1, Number.isFinite(size) ? size : 1, Number.isFinite(value) ? Math.abs(value) : 0);
    return [-extent, extent, .1];
  };
  return <div className="arrayPanel">
    <div className="arrayFamily"><GridGlyph/><b>网格阵列</b></div>
    <label className="arrayLayout">排列方式
      <span><GridGlyph stagger={d.layout === "stagger"}/>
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
    <label className="arrayLink" title="直排时两向间距相等，六角错排时垂直间距为水平间距的 √3/2。编辑垂直间距即可解除联动。">
      <input type="checkbox" checked={d.rowPitch === undefined}
        onChange={e => edit({ ...d, rowPitch: e.target.checked ? undefined : rowSpacing(d) })}/>
      按网格比例联动间距
    </label>
    <div className="pair">
      {field("offsetX", "格点偏移 X", offsetRange(d.width,d.offsetX))}
      {field("offsetZ", "格点偏移 Z", offsetRange(d.height,d.offsetZ))}
    </div>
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
    {field("gridAngle", "旋转角度", [-180, 180, 1], "°")}
    <div className="pair">
      {field("stepAngle", "跨排旋转", [-180, 180, 1], "°")}
      <label className="arrayBasis">旋转依据
        <select aria-label="旋转依据" value={d.rotateBy ?? "row"}
          onChange={e => edit({ ...d, rotateBy: e.target.value as Design["rotateBy"] })}>
          <option value="row">依横排</option><option value="column">依纵列</option>
        </select>
      </label>
    </div>
    <small>正 X 向右，正 Z 向上。跨排旋转逐排累加异形孔的朝向。</small>
  </div>;
}
