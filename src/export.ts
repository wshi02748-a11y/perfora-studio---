import Drawing from "dxf-writer";
import { pathData } from "./shapes.ts";
import type { Design, Result } from "./geometry.ts";
export function makeFile(d: Design, r: Result, format: "svg" | "dxf") {
  if (r.issue || !r.holes.length) throw Error("当前设计不能导出");
  const w = d.width,
    h = d.height;
  if (format === "svg")
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill="none" stroke="black" stroke-width="0.1"><g id="OUTLINE"><rect width="${w}" height="${h}"/></g><g id="HOLES">\n${r.holes.map((p) => (p.rings ? `<path d="${pathData(p.rings)}" fill-rule="evenodd"/>` : p.poly ? `<polygon points="${p.poly.map((v) => `${v.x},${v.y}`).join(" ")}"/>` : `<circle cx="${p.x}" cy="${p.y}" r="${p.r}"/>`)).join("\n")}\n</g></svg>`;
  const f = new Drawing();
  f.setUnits("Millimeters");
  for (const layer of ["OUTLINE", "HOLES"]) f.addLayer(layer, 7, "CONTINUOUS");
  f.setActiveLayer("OUTLINE");
  f.drawPolyline(
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    true,
  );
  f.setActiveLayer("HOLES");
  for (const p of r.holes) {
    if (p.poly)
      for (const ring of p.rings ?? [p.poly]) f.drawPolyline(
        ring.map((v) => [v.x, h - v.y]),
        true,
      );
    else f.drawCircle(p.x, h - p.y, p.r);
  }
  return f.toDxfString();
}
