import { initial, isDesign, type Design } from "./geometry.ts";

// The Z endpoints sit on the 4th and 18th rows of the 20-row staggered grid.
const rowHeight = 5 * Math.sqrt(3);
const left = 27.5 / 180, right = 157.5 / 180;
const top = (90 - 6.5 * rowHeight) / 180, bottom = (90 + 7.5 * rowHeight) / 180;
const zPath = [
  { x: left, y: top }, { x: right, y: top },
  { x: left, y: bottom }, { x: right, y: bottom },
];
export const samples: { name: string; design: Design }[] = [
  {
    name: "青色蜂窝",
    design: {
      ...initial, width: 150, height: 150, layout: "stagger",
      pitch: 31, rowPitch: 9.2, min: 18, max: 18, web: 0.6, color: "#43E4D5",
      morph: { base: { kind: "hex" }, target: { kind: "hex" }, mode: "gradient", mix: 1 },
    },
  },
  {
    name: "金色 Z 形渐变",
    design: {
      ...initial, width: 180, height: 180, layout: "stagger",
      pitch: 10, min: 8, max: 8, margin: 0.5, color: "#F7BB3B",
      morph: { base: { kind: "circle" }, target: { kind: "hex" }, mode: "gradient", mix: 1 },
      controllers: zPath.slice(1).map((end, i) => ({
        id: `z-line-${i+1}`, kind: "line", target: 2, radius: 35, nodes: [zPath[i], end],
      })),
    },
  },
];
export const draftKey = "perfora.design.v2",
  libKey = "perfora.library.v2";
export type Entry = { id: string; name: string; design: Design };
export function migrate(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Partial<Design>;
  if (v.version !== undefined && v.version !== 2) return null;
  const d =
    v.version === 2
      ? v
      : { ...v, version: 2, controllers: [], color: initial.color };
  return isDesign(d) ? d : null;
}
export function get(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
export function load() {
  return (
    migrate(get(draftKey)) ??
    migrate(get("perfora.design.v1")) ??
    structuredClone(samples[0].design)
  );
}
export function library(): Entry[] {
  const l = get(libKey);
  return Array.isArray(l)
    ? l.filter(
        (e) =>
          e &&
          typeof e.name === "string" &&
          typeof e.id === "string" &&
          isDesign(e.design),
      )
    : [];
}
