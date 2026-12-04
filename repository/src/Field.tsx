import { useRef, type CSSProperties } from "react";
export const limits = {
  width: [0.01, 500, 1],
  height: [0.01, 500, 1],
  margin: [0, 50, 0.1],
  web: [0, 10, 0.05],
  min: [0.01, 20, 0.1],
  max: [0.01, 20, 0.1],
  pitch: [0.01, 50, 0.1],
  radius: [0.01, 100, 0.5],
  target: [0.01, 20, 0.1],
} as const;
export type Scale = readonly [number, number, number];
type Props = {
  label: string;
  v: number;
  change: (n: number) => void;
  begin: () => void;
  end: () => void;
  scale: Scale;
  unit?: string;
};
export function Slider({
  label,
  v,
  change,
  begin,
  end,
  scale,
  unit = "mm",
}: Props) {
  const [min, base, step] = scale;
  const finite = Number.isFinite(v) ? v : min;
  const expanded =
    finite <= base ? base : base * 2 ** Math.ceil(Math.log2(finite / base));
  const max =
    min > 0 && finite <= 10000
      ? Math.min(10000, expanded)
      : Number.isFinite(expanded)
        ? expanded
        : finite;
  const held = useRef<number | null>(null);
  const hi = held.current ?? max;
  const value = Math.min(hi, Math.max(min, finite));
  const stop = () => {
    if (held.current === null) return;
    held.current = null;
    end();
  };
  const set = (x: number) =>
    change(
      Math.max(
        min,
        Math.min(hi, Number((Math.round(x / step) * step).toFixed(6))),
      ),
    );
  return (
    <input
      type="range"
      className="paramRange"
      aria-label={label + "滑块"}
      aria-valuetext={`${value} ${unit}`}
      title={`${label}：${value} ${unit}`}
      min={min}
      max={hi}
      step="any"
      value={value}
      style={
        { "--pct": `${(100 * (value - min)) / (hi - min)}%` } as CSSProperties
      }
      onPointerDown={(e) => {
        e.currentTarget.focus({ preventScroll: true });
        held.current = max;
        begin();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={() => {
        if (held.current !== null) stop();
      }}
      onBlur={stop}
      onChange={(e) => set(e.target.valueAsNumber)}
      onKeyDown={(e) => {
        const sign = (
          {
            ArrowLeft: -1,
            ArrowDown: -1,
            ArrowRight: 1,
            ArrowUp: 1,
            PageDown: -10,
            PageUp: 10,
          } as Record<string, number>
        )[e.key];
        if (sign !== undefined || e.key === "Home" || e.key === "End") {
          e.preventDefault();
          if (held.current === null) {
            held.current = max;
            begin();
          }
          set(
            e.key === "Home" ? min : e.key === "End" ? hi : value + sign * step,
          );
        }
      }}
      onKeyUp={() => {
        if (held.current !== null) stop();
      }}
    />
  );
}
export function Field(p: Props) {
  return (
    <div className="field">
      <span>
        {p.label}
        <em>{p.unit ?? "mm"}</em>
      </span>
      <div className="fieldControls">
        <Slider {...p} />
        <input
          type="number"
          step="any"
          aria-label={p.label}
          value={Number.isFinite(p.v) ? p.v : ""}
          onFocus={p.begin}
          onBlur={p.end}
          onChange={(e) => p.change(e.target.valueAsNumber)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </div>
    </div>
  );
}
