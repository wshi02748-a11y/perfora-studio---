import { useState } from "react";
import type { Point } from "./geometry";

export type Target = Point & { label: string; owner?: string };
// Work in display pixels, not millimetres or fractions of the viewport.
// Earlier targets win exact ties (e.g. panel centre before a hole centre).
export function nearest(p: Point, targets: readonly Target[], sx: number, sy: number, allow?: (t: Target) => boolean) {
  let hit: Target | null = null, best = 8 * 8;
  for (const t of targets) {
    const dx = (t.x - p.x) * sx, dy = (t.y - p.y) * sy;
    const dd = dx * dx + dy * dy;
    if ((dd < best || (!hit && dd === best)) && (!allow || allow(t))) {
      best = dd; hit = t;
    }
  }
  return hit;
}
export function coords(p: Point): Point {
  return { x: p.x, y: p.y };
}
export function useSnap(surface: string) {
  const key = `perfora.snap.${surface}`;
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(key) !== "off"; } catch { return true; }
  });
  const [hit, mark] = useState<Target | null>(null);
  function toggle() {
    try { localStorage.setItem(key, enabled ? "off" : "on"); } catch { /* optional */ }
    mark(null); setEnabled(!enabled);
  }
  return { enabled, toggle, hit, mark };
}
export function SnapButton({ snap }: { snap: ReturnType<typeof useSnap> }) {
  return <button className="snapToggle" aria-label="点位吸附" aria-pressed={snap.enabled}
    title="点位吸附 · 按住 Alt 临时关闭" onClick={snap.toggle}>
    <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 3v8a6 6 0 0 0 12 0V3h-3v8a3 3 0 0 1-6 0V3zM4 7h3m6 0h3" stroke="currentColor" strokeWidth="1.5"/>
    </svg>吸附
  </button>;
}
export function SnapMark({ at, label, unit = 1 }: { at: Point; label: string; unit?: number }) {
  return <g transform={`translate(${at.x} ${at.y}) scale(${unit})`} data-snap={label}
    pointerEvents="none" aria-hidden="true" fill="none">
    <path d="M0 -8L8 0 0 8 -8 0Z" fill="#203d37" fillOpacity=".75" stroke="#76ffd1" strokeWidth="1.8"/>
    <path d="M-3 0h6M0 -3v6" stroke="white"/>
    <text x="11" y="-9" fontSize="12" fontWeight="600" stroke="#15221e" strokeWidth="3"
      paintOrder="stroke" fill="#9fffd9">{label}</text>
  </g>;
}
