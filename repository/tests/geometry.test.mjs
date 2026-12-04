import test from "node:test";
import assert from "node:assert/strict";
import DxfParser from "dxf-parser";
import { build, initial, changePoint, isDesign } from "../src/geometry.ts";
import { makeFile } from "../src/export.ts";
import {
  pointBoundaryDistance,
  pointInPolygon,
  roundedRectangle,
} from "../src/canvas.ts";
import {
  fitSvgToCanvas,
  svgContoursToShape,
} from "../src/svgImport.ts";
const sample = {
  ...initial,
  width: 100,
  height: 60,
  pitch: 10,
  margin: 3,
  min: 4,
  max: 4,
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
test("SVG contours fit the physical board and become a valid compound hole shape", () => {
  const source = [
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ],
    [
      { x: 25, y: 15 },
      { x: 75, y: 15 },
      { x: 75, y: 35 },
      { x: 25, y: 35 },
    ],
  ];
  const fitted = fitSvgToCanvas(source, 200, 120);
  assert.equal(fitted.length, 2);
  for (const point of fitted.flat()) {
    assert.ok(point.x >= 0 && point.x <= 1);
    assert.ok(point.y >= 0 && point.y <= 1);
  }
  close(
    (fitted[0][1].x - fitted[0][0].x) * 200,
    (fitted[0][2].y - fitted[0][1].y) * 120 * 2,
  );
  const shape = svgContoursToShape(source);
  assert.equal(shape.kind, "custom");
  assert.equal(shape.extra.length, 1);
  assert.ok(
    validMorph({
      base: shape,
      target: shape,
      mode: "base",
      mix: 1,
    }),
  );
});
test("compound rings share a coordinate frame, preserve islands and cut every loop", () => {
  const box = (x1,y1,x2,y2) => ({kind:"custom",points:[
    {x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]});
  const base = {...box(-1,-1,1,1),extra:[box(-.5,-.5,.5,.5)]};
  const design = {...sample,width:40,height:40,pitch:40,margin:0,min:12,max:12,
    morph:{base,target:{kind:"circle"},mix:1,mode:"base"}};
  let result = build(design);
  assert.equal(result.issue,"");
  assert.equal(result.holes[0].rings.length,2);
  close(result.open,100 * 54 / 1600);
  close(result.gap,3/Math.sqrt(2));
  assert.match(makeFile(design,result,"svg"),/<path d="M[^"]+ZM[^"]*Z"|<path d="M[^"]+Z M[^"]+Z"/);
  const cad = new DxfParser().parseSync(makeFile(design,result,"dxf"));
  assert.equal(cad.entities.filter(e=>e.layer==="HOLES" && e.shape).length,2);
  assert.ok(build({...design,web:3}).conflicts.size);
  const left = box(-1,-.2,-.5,.2), right = box(.4,-.15,.9,.15);
  const separate = {...left,extra:[right]};
  result = build({...design,morph:{...design.morph,base:separate,target:separate,mode:"gradient"}});
  assert.equal(result.issue,"");
  const [l,r] = result.holes[0].rings;
  assert.ok(Math.max(...l.map(p=>p.x)) < Math.min(...r.map(p=>p.x)));
  assert.ok(build({...design,morph:{...design.morph,mode:"gradient"}}).issue);
  assert.ok(!isDesign({...design,morph:{...design.morph,base:{...left,extra:[left]}}}));
});
test("100 × 60: centered rows, edge distance, web, porosity", () => {
  const r = build(sample);
  assert.equal(r.issue, "");
  assert.equal(r.holes.length, 60);
  assert.equal(r.gap, 6);
  assert.equal(r.holes[0].x - r.holes[0].r, 3);
  assert.equal(r.holes.at(-1).y, 55);
  close(r.open, 4 * Math.PI);
});
test("turn gradient, clamp ends, do not move grid; preserve last segment at coincident points", () => {
  let d = {
    ...sample,
    margin: 0,
    min: 2,
    max: 6,
    a: { x: 0.2, y: 0.5 },
    b: { x: 0.8, y: 0.5 },
  };
  let e = changePoint(changePoint(d, "a", { x: 0.5, y: 0.2 }), "b", {
    x: 0.5,
    y: 0.8,
  });
  let x = build(d).holes,
    y = build(e).holes;
  assert.deepEqual(
    x.map((h) => [h.x, h.y]),
    y.map((h) => [h.x, h.y]),
  );
  assert.equal(x[9].r, 3);
  assert.equal(y[9].r, 1);
  assert.equal(y.at(-1).r, 3);
  assert.deepEqual(build(changePoint(e, "a", e.b)).holes, y);
});
test("triangular stagger has half pitch horizontal phase and exact row height", () => {
  let h = build({ ...sample, layout: "stagger", margin: 0 }).holes;
  let a = h[0],
    b = h.find((p) => p.y !== a.y);
  close((b.x - a.x) % 10, 5);
  close(b.y - a.y, Math.sqrt(3) * 5);
  close(Math.hypot(b.x - a.x, b.y - a.y), 10);
});
test("all overlap and invalid/empty cases block both formats", () => {
  for (const d of [
    { ...sample, min: 12, max: 12, web: 0 },
    { ...sample, margin: 45 },
    { ...sample, min: 5 },
    { ...sample, pitch: 0 },
    { ...sample, pitch: 0.01 },
    { ...sample, width: NaN },
    { ...sample, rowPitch: 0 },
    { ...sample, offsetX: Infinity },
    { ...sample, offsetZ: 200 },
  ]) {
    let r = build(d);
    assert.ok(r.issue);
    assert.throws(() => makeFile(d, r, "svg"));
    assert.throws(() => makeFile(d, r, "dxf"));
  }
  assert.equal(build({ ...sample, min: 12, max: 12 }).gap, -2);
  assert.equal(build({ ...sample, web: 6 }).issue, "");
  assert.equal(build({ ...sample, web: 6.01 }).conflicts.size, 60);
  assert.equal(isDesign(null), false);
});

test("30 × 36 stagger, panel-space offsets, and rotation about the centre", () => {
  const d = { ...sample, width: 120, height: 108, layout: "stagger", pitch: 30, rowPitch: 36, margin: 0 };
  const a = build(d).holes;
  assert.equal(a.length, 12);
  close(a[1].x - a[0].x, 30);
  close(a[4].x - a[0].x, 15);
  close(a[4].y - a[0].y, 36);
  const r = build({ ...d, gridAngle: 90, offsetX: 3, offsetZ: 2 });
  assert.equal(r.issue,"");
  for (const hole of r.holes) {
    const src = a[hole.id];
    close(hole.x, 63 + src.y - 54);
    close(hole.y, 52 - (src.x - 60));
  }
  const tight = build({ ...sample, rowPitch: 4.5 });
  close(tight.gap, .5);
  assert.equal(tight.conflicts.size, tight.holes.length);
});

test("row and column steps orient custom holes through shared CAD geometry", () => {
  const d = { ...sample, width: 90, height: 90, pitch: 30, rowPitch: 30,
    morph: { base: {kind:"triangle"}, target:{kind:"triangle"}, mode:"base", mix:1 } };
  const base = build(d).holes;
  for (const rotateBy of ["row","column"]) {
    const design = { ...d, stepAngle: 90, rotateBy };
    const r = build(design);
    assert.equal(r.issue,"");
    const id = rotateBy === "row" ? 3 : 1;
    const h = r.holes[id], prev = base[id];
    close(h.x,prev.x);
    close(h.y,prev.y);
    close(h.poly[0].x-h.x,prev.poly[0].y-prev.y);
    close(h.poly[0].y-h.y,prev.x-prev.poly[0].x);
    const svg = makeFile(design,r,"svg");
    assert.ok(svg.includes(`<polygon points="${h.poly.map(p=>`${p.x},${p.y}`).join(" ")}"`));
    const cad = new DxfParser().parseSync(makeFile(design,r,"dxf"));
    const v = cad.entities.filter(e=>e.layer==="HOLES")[id].vertices[0];
    close(v.x,h.poly[0].x);
    close(v.y,design.height-h.poly[0].y);
  }
});

test("cross-row shifts use original row indices and are applied before global rotation", () => {
  const d = { ...sample, width: 80, height: 80, pitch: 20, layout: "stagger", margin: 0 };
  for (const shiftBy of ["row", "column"]) for (const shiftMode of ["alternate", "cumulative"]) {
    const moved = { ...d, stepOffset: -2, shiftBy, shiftMode, gridAngle: 90 };
    const result = build(moved);
    assert.equal(result.issue, "");
    const expected = build(d).holes.flatMap(hole => {
      const index = shiftBy === "row" ? Math.floor(hole.id / 4) : hole.id % 4;
      const delta = -2 * (shiftMode === "alternate" ? index % 2 : index);
      const x = hole.y - (shiftBy === "column" ? delta : 0);
      const y = 80 - hole.x - (shiftBy === "row" ? delta : 0);
      return Math.min(x,y,80-x,80-y) >= hole.r ? [{x,y,id:hole.id}] : [];
    });
    const cad = new DxfParser().parseSync(makeFile(moved,result,"dxf")).entities.filter(e=>e.type==="CIRCLE");
    assert.equal(result.holes.length, expected.length);
    expected.forEach((p,i) => {
      assert.equal(result.holes[i].id,p.id);
      close(result.holes[i].x,p.x); close(result.holes[i].y,p.y);
      close(cad[i].center.x,p.x); close(cad[i].center.y,80-p.y);
    });
  }
});

test("all arrangement families are deterministic and share export geometry", () => {
  const base = {
    ...sample, width: 100, height: 100, margin: 0, web: 0,
    min: 0.5, max: 0.5, pitch: 10, rowPitch: 10,
    arrayCount: 48, arraySeed: 23, patternAmount: 25, patternTurns: 2.5,
  };
  for (const arrayMode of [
    "random", "grid", "path", "spiral", "concentric", "fibonacci",
    "cross", "rosette", "streamline",
  ]) {
    const design = { ...base, arrayMode };
    const a = build(design), b = build(structuredClone(design));
    assert.ok(a.holes.length > 3, arrayMode);
    assert.deepEqual(a.holes.map(h => [h.x,h.y]), b.holes.map(h => [h.x,h.y]), arrayMode);
    const svg = makeFile(design,a,"svg");
    assert.equal((svg.match(/<circle /g) ?? []).length,a.holes.length,arrayMode);
  }
  const free = { ...base, arrayMode: "free",
    freePoints: [{x:.2,y:.3},{x:.5,y:.5},{x:.8,y:.7}] };
  assert.deepEqual(build(free).holes.map(h => [h.x,h.y]),[[20,30],[50,50],[80,70]]);
  const ai = { ...base, arrayMode: "ai", aiPrompt: "80 个向日葵斐波那契点位" };
  assert.equal(build(ai).holes.length,80);
  assert.equal(build({ ...base, arrayMode: "free", freePoints: [] }).issue,"自由画布尚未放置点位。");
});
test("circular rosette repeats radial petal rings and exports the same shaped holes", () => {
  const design = {
    ...initial,
    width: 120,
    height: 120,
    margin: 0,
    web: 0.5,
    pitch: 32,
    arrayMode: "rosette",
    arrayCount: 16,
    patternTurns: 2,
    patternAmount: 58,
    min: 1.5,
    max: 1.5,
    morph: {
      base: { kind: "petal" },
      target: { kind: "petal" },
      mode: "base",
      mix: 1,
    },
  };
  assert.equal(isDesign(design), true);
  const result = build(design);
  const repeated = build(structuredClone(design));
  assert.equal(result.issue, "");
  assert.ok(result.holes.length > 500);
  assert.ok(result.holes.every(hole => hole.poly?.length >= 12));
  assert.deepEqual(
    result.holes.map(hole => [hole.x, hole.y, hole.r, hole.poly]),
    repeated.holes.map(hole => [hole.x, hole.y, hole.r, hole.poly]),
  );
  assert.ok(new Set(result.holes.map(hole => hole.r.toFixed(6))).size >= 3);
  const svg = makeFile(design, result, "svg");
  assert.equal(
    (svg.match(/<polygon points=/g) ?? []).length,
    result.holes.length,
  );
  const dxf = new DxfParser().parseSync(makeFile(design, result, "dxf"));
  assert.equal(
    dxf.entities.filter(entity => entity.layer === "HOLES").length,
    result.holes.length,
  );
});
test("custom outer boundary drives filtering, SVG outline and DXF outline", () => {
  const boardBoundary = [
    { x: .05, y: .92 },
    { x: .5, y: .05 },
    { x: .95, y: .92 },
  ];
  const design = { ...sample, margin: 0, boardBoundary };
  const result = build(design);
  assert.equal(result.issue, "");
  assert.ok(result.holes.length > 10 && result.holes.length < 60);
  for (const hole of result.holes) {
    assert.ok(pointInPolygon({ x: hole.x, y: hole.y }, result.outline));
    assert.ok(pointBoundaryDistance({ x: hole.x, y: hole.y }, result.outline) >= hole.r - 1e-8);
  }
  const svg = makeFile(design, result, "svg");
  assert.match(svg, /<g id="OUTLINE"><polygon points="/);
  assert.doesNotMatch(svg, /<g id="OUTLINE"><rect/);
  const cad = new DxfParser().parseSync(makeFile(design, result, "dxf"));
  const outline = cad.entities.find(entity => entity.layer === "OUTLINE");
  assert.equal(outline.type, "LWPOLYLINE");
  assert.equal(outline.shape, true);
  assert.deepEqual(
    outline.vertices.map(vertex => [vertex.x, vertex.y]),
    boardBoundary.map(point => [point.x * 100, 60 - point.y * 60]),
  );
});
test("rounded keepout removes intersecting holes but never becomes export geometry", () => {
  const points = roundedRectangle(34, 16, 66, 44, 6, 100, 60);
  const design = {
    ...sample,
    margin: 0,
    keepoutClearance: 1.5,
    keepouts: [{ id: "keepout-1", kind: "roundedRect", points }],
  };
  const result = build(design);
  assert.equal(result.issue, "");
  assert.ok(result.holes.length > 0 && result.holes.length < 60);
  const region = result.keepouts[0].points;
  for (const hole of result.holes) {
    assert.equal(pointInPolygon({ x: hole.x, y: hole.y }, region), false);
    assert.ok(
      pointBoundaryDistance({ x: hole.x, y: hole.y }, region) >=
        hole.r + design.keepoutClearance - 1e-8,
    );
  }
  const svg = makeFile(design, result, "svg");
  assert.equal((svg.match(/<g id=/g) ?? []).length, 2);
  const cad = new DxfParser().parseSync(makeFile(design, result, "dxf"));
  assert.equal(cad.entities.filter(entity => entity.layer === "OUTLINE").length, 1);
  assert.equal(cad.entities.length, result.holes.length + 1);
});
test("concave board does not allow a hole edge to bridge its notch", () => {
  const boardBoundary = [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 },
    { x: .66, y: 1 }, { x: .66, y: .38 },
    { x: .34, y: .38 }, { x: .34, y: 1 }, { x: 0, y: 1 },
  ];
  const design = { ...sample, margin: 0, boardBoundary };
  const result = build(design);
  assert.equal(result.issue, "");
  for (const hole of result.holes) {
    const samples = Array.from({ length: 24 }, (_, index) => {
      const angle = index * Math.PI * 2 / 24;
      return { x: hole.x + Math.cos(angle) * hole.r, y: hole.y + Math.sin(angle) * hole.r };
    });
    assert.ok(samples.every(point => pointInPolygon(point, result.outline)));
  }
});
test("stone crack is a deterministic inset Voronoi tessellation shared by SVG and DXF", () => {
  const design = {
    ...initial,
    width: 100,
    height: 100,
    margin: 0,
    web: 1.2,
    pitch: 8,
    arrayMode: "voronoi",
    arrayCount: 42,
    arraySeed: 29,
    offsetX: 1.5,
    offsetZ: -2,
  };
  const a = build(design), b = build(structuredClone(design));
  assert.equal(a.issue, "");
  assert.ok(a.holes.length > 20);
  assert.deepEqual(
    a.holes.map(hole => hole.poly),
    b.holes.map(hole => hole.poly),
  );
  assert.ok(a.holes.every(hole => hole.poly?.length >= 3));
  assert.ok(a.gap >= design.web - 1e-6);
  const convex = (points) => {
    let sign = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], q = points[(i + 1) % points.length], r = points[(i + 2) % points.length];
      const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
      if (Math.abs(cross) < 1e-8) continue;
      if (!sign) sign = Math.sign(cross);
      else assert.equal(Math.sign(cross), sign);
    }
    return true;
  };
  assert.ok(a.holes.every(hole => convex(hole.poly)));
  const svg = makeFile(design, a, "svg");
  assert.equal((svg.match(/<polygon points=/g) ?? []).length, a.holes.length);
  assert.equal((svg.match(/<circle /g) ?? []).length, 0);
  const cad = new DxfParser().parseSync(makeFile(design, a, "dxf"));
  assert.equal(
    cad.entities.filter(entity => entity.layer === "HOLES" && entity.type === "LWPOLYLINE").length,
    a.holes.length,
  );
});
test("single hole has no neighbor; edges are never clipped", () => {
  let r = build({ ...sample, width: 7, height: 7, margin: 1 });
  assert.equal(r.gap, null);
  assert.equal(r.holes.length, 1);
  for (const p of build(initial).holes)
    assert.ok(
      Math.min(p.x, initial.width - p.x, p.y, initial.height - p.y) - p.r >=
        initial.margin - 1e-9,
    );
});
test("kd-tree minimum and all conflict IDs agree with exhaustive pairwise checks", () => {
  for (let i = 1; i <= 35; i++) {
    let d = {
      ...initial,
      width: 50 + i,
      height: 43,
      pitch: 3 + (i % 10),
      min: 0.4,
      max: 2 + (i % 13),
      margin: i % 3,
      web: i % 6,
      layout: i % 2 ? "stagger" : "square",
    };
    let r = build(d),
      bad = new Set(),
      gap = Infinity;
    for (const a of r.holes)
      for (const b of r.holes)
        if (a !== b) {
          const g = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
          gap = Math.min(gap, g);
          if (g < d.web - 1e-9) bad.add(a.id);
        }
    if (isFinite(gap)) close(gap, r.gap);
    assert.deepEqual(bad, r.conflicts);
  }
});
test("DXF reopens in independent parser, units, closed outline and axis conversion", () => {
  let r = build(initial),
    f = new DxfParser().parseSync(makeFile(initial, r, "dxf")),
    c = f.entities.filter((e) => e.type === "CIRCLE");
  assert.equal(f.header.$INSUNITS, 4);
  assert.equal(f.entities.length, r.holes.length + 1);
  assert.deepEqual(
    f.entities[0].vertices.map((v) => [v.x, v.y]),
    [
      [0, 0],
      [200, 0],
      [200, 120],
      [0, 120],
    ],
  );
  assert.equal(f.entities[0].shape, true);
  assert.equal(f.entities[0].layer, "OUTLINE");
  for (let i = 0; i < c.length; i++) {
    assert.equal(c[i].layer, "HOLES");
    close(c[i].center.x, r.holes[i].x);
    close(c[i].center.y, 120 - r.holes[i].y);
    close(c[i].radius, r.holes[i].r);
  }
});
import {
  prepare,
  influenced,
  pathMM,
  segment,
} from "../src/controllers.ts";
import { migrate } from "../src/storage.ts";
const line = {
  id: "l",
  kind: "line",
  target: 8,
  radius: 10,
  nodes: [
    { x: 0.3, y: 0.5 },
    { x: 0.7, y: 0.5 },
  ],
};
test("finite segment, smooth falloff, point weights and order independence", () => {
  const point = {
    ...line,
    id: "p",
    kind: "point",
    target: 4,
    nodes: [{ x: 0.5, y: 0.5 }],
  };
  const f = prepare([line], 100, 100);
  close(influenced(2, { x: 50, y: 50 }, f), 8);
  close(influenced(2, { x: 75, y: 50 }, f), 5);
  close(influenced(2, { x: 82, y: 50 }, f), 2);
  for (let x = 0; x <= 100; x++) {
    const p = { x, y: 50 };
    assert.equal(
      influenced(2, p, prepare([line, point], 100, 100)),
      influenced(2, p, prepare([point, line], 100, 100)),
    );
  }
  close(influenced(2, { x: 50, y: 50 }, prepare([line, point], 100, 100)), 6);
});
test("curve interpolates nodes; distance follows displayed smooth arc, not control polygon", () => {
  const c = {
      ...line,
      kind: "curve",
      radius: 2,
      nodes: [
        { x: 0, y: 0.7 },
        { x: 0.4, y: 0.1 },
        { x: 0.8, y: 0.7 },
        { x: 1, y: 0.15 },
      ],
    },
    ps = pathMM(c.nodes, "curve", 100, 100);
  assert.ok(ps.length > 12);
  for (const n of c.nodes)
    assert.ok(ps.some((q) => q.x === n.x * 100 && q.y === n.y * 100));
  let q = ps.find((p) =>
    c.nodes
      .slice(1)
      .every(
        (n, i) =>
          segment(
            p,
            { x: c.nodes[i].x * 100, y: c.nodes[i].y * 100 },
            { x: n.x * 100, y: n.y * 100 },
          ) > 2,
      ),
  );
  assert.ok(q);
  close(influenced(2, q, prepare([c], 100, 100)), 8);
});
test("controller channels stay isolated and legacy controllers remain size controls", () => {
  const density = {
    ...line,
    id: "density",
    channel: "density",
    target: 0.25,
  };
  close(
    influenced(2, { x: 50, y: 50 }, prepare([line, density], 100, 100, "size")),
    8,
  );
  close(
    influenced(1, { x: 50, y: 50 }, prepare([line, density], 100, 100, "density")),
    0.25,
  );
  assert.equal(
    isDesign({
      ...sample,
      controllers: [{ ...line, channel: "unknown" }],
    }),
    false,
  );
  assert.ok(
    isDesign({
      ...sample,
      controllers: [line],
      controllerRandom: { size: 0, density: 100, angle: 25, shape: 50 },
      controllerNoiseSeed: 4294967295,
    }),
  );
});
test("density controllers deterministically remove candidates without moving survivors", () => {
  const base = {
    ...initial,
    width: 90,
    height: 90,
    pitch: 30,
    rowPitch: 30,
    margin: 0,
    web: 0,
    min: 10,
    max: 10,
  };
  const controlled = {
    ...base,
    controllers: [
      {
        id: "density-zero",
        kind: "point",
        channel: "density",
        target: 0,
        radius: 18,
        nodes: [{ x: 0.5, y: 0.5 }],
      },
    ],
  };
  const original = build(base);
  const result = build(controlled);
  assert.equal(original.holes.length, 9);
  assert.equal(result.issue, "");
  assert.equal(result.holes.length, 8);
  assert.equal(result.holes.some((hole) => hole.id === 4), false);
  for (const hole of result.holes) {
    const before = original.holes.find((item) => item.id === hole.id);
    close(hole.x, before.x);
    close(hole.y, before.y);
  }

  const noisy = {
    ...base,
    width: 100,
    height: 60,
    pitch: 10,
    rowPitch: 10,
    controllers: [
      {
        id: "density-half",
        kind: "point",
        channel: "density",
        target: 0.5,
        radius: 100,
        nodes: [{ x: 0.5, y: 0.5 }],
      },
    ],
    controllerRandom: { density: 50 },
    controllerNoiseSeed: 17,
  };
  const a = build(noisy);
  const b = build(structuredClone(noisy));
  const next = build({ ...noisy, controllerNoiseSeed: 18 });
  assert.deepEqual(a.holes, b.holes);
  assert.notDeepEqual(
    a.holes.map((hole) => hole.id),
    next.holes.map((hole) => hole.id),
  );
  const svg = makeFile(noisy, a, "svg");
  assert.equal((svg.match(/<circle /g) ?? []).length, a.holes.length);
  const cad = new DxfParser().parseSync(makeFile(noisy, a, "dxf"));
  assert.equal(
    cad.entities.filter((entity) => entity.type === "CIRCLE").length,
    a.holes.length,
  );
});
test("angle controllers rotate only local shaped holes and export the rotated geometry", () => {
  const base = {
    ...initial,
    width: 90,
    height: 90,
    pitch: 30,
    rowPitch: 30,
    margin: 0,
    web: 0,
    min: 10,
    max: 10,
    morph: {
      base: { kind: "triangle" },
      target: { kind: "triangle" },
      mode: "base",
      mix: 1,
    },
  };
  const controlled = {
    ...base,
    controllers: [
      {
        id: "angle-quarter-turn",
        kind: "point",
        channel: "angle",
        target: 90,
        radius: 18,
        nodes: [{ x: 0.5, y: 0.5 }],
      },
    ],
  };
  const before = build(base);
  const result = build(controlled);
  const source = before.holes.find((hole) => hole.id === 4);
  const center = result.holes.find((hole) => hole.id === 4);
  assert.equal(result.issue, "");
  close(center.x, source.x);
  close(center.y, source.y);
  source.poly.forEach((point, index) => {
    close(center.poly[index].x - center.x, point.y - source.y);
    close(center.poly[index].y - center.y, source.x - point.x);
  });
  assert.deepEqual(
    result.holes.find((hole) => hole.id === 0).poly,
    before.holes.find((hole) => hole.id === 0).poly,
  );
  const cad = new DxfParser().parseSync(makeFile(controlled, result, "dxf"));
  const entity = cad.entities.filter((item) => item.layer === "HOLES")[4];
  entity.vertices.forEach((vertex, index) => {
    close(vertex.x, center.poly[index].x);
    close(controlled.height - vertex.y, center.poly[index].y);
  });
});
test("shape controllers can morph a local circle to the target while distant circles stay native", () => {
  const base = {
    ...initial,
    width: 90,
    height: 90,
    pitch: 30,
    rowPitch: 30,
    margin: 0,
    web: 0,
    min: 10,
    max: 10,
    morph: {
      base: { kind: "circle" },
      target: { kind: "hex" },
      mode: "base",
      mix: 1,
    },
  };
  assert.ok(build(base).holes.every((hole) => !hole.poly));
  const controlled = {
    ...base,
    controllers: [
      {
        id: "shape-target",
        kind: "point",
        channel: "shape",
        target: 1,
        radius: 18,
        nodes: [{ x: 0.5, y: 0.5 }],
      },
    ],
  };
  const result = build(controlled);
  assert.equal(result.issue, "");
  assert.equal(result.holes.length, 9);
  assert.equal(result.holes.filter((hole) => hole.poly).length, 1);
  assert.equal(result.holes.find((hole) => hole.id === 4).poly.length, 6);
  assert.ok(result.holes.filter((hole) => hole.id !== 4).every((hole) => !hole.poly));
  const svg = makeFile(controlled, result, "svg");
  assert.equal((svg.match(/<circle /g) ?? []).length, 8);
  assert.equal((svg.match(/<polygon /g) ?? []).length, 1);
  const cad = new DxfParser().parseSync(makeFile(controlled, result, "dxf"));
  assert.equal(cad.entities.filter((entity) => entity.type === "CIRCLE").length, 8);
  assert.equal(
    cad.entities.filter(
      (entity) => entity.layer === "HOLES" && entity.type === "LWPOLYLINE",
    ).length,
    1,
  );
  const { morph, ...withoutExplicitMorph } = controlled;
  const implicit = build(withoutExplicitMorph);
  assert.equal(implicit.issue, "");
  assert.equal(implicit.holes.filter((hole) => hole.poly).length, 1);
  assert.equal(implicit.holes.find((hole) => hole.id === 4).poly.length, 6);
});
test("controller random perturbations are stable, serializable and seedable", () => {
  const base = {
    ...initial,
    width: 90,
    height: 90,
    pitch: 30,
    rowPitch: 30,
    margin: 0,
    web: 0,
    min: 10,
    max: 10,
  };
  assert.deepEqual(
    build(base).holes,
    build({
      ...base,
      controllerRandom: { size: 0, density: 0, angle: 0, shape: 0 },
    }).holes,
  );
  const noisy = {
    ...base,
    controllerRandom: { size: 50 },
    controllerNoiseSeed: 17,
  };
  const a = build(noisy);
  const b = build(JSON.parse(JSON.stringify(noisy)));
  const next = build({ ...noisy, controllerNoiseSeed: 18 });
  assert.deepEqual(a.holes, b.holes);
  assert.notDeepEqual(
    a.holes.map((hole) => hole.r),
    next.holes.map((hole) => hole.r),
  );
  assert.ok(a.holes.every((hole) => Number.isFinite(hole.r) && hole.r > 0));
  assert.ok(isDesign(JSON.parse(JSON.stringify(noisy))));
  assert.doesNotThrow(() => makeFile(noisy, a, "svg"));
  assert.doesNotThrow(() => makeFile(noisy, a, "dxf"));
});
test("v1 migration preserves analytic base and every hole", () => {
  const { version, color, controllers, ...v1 } = initial;
  const m = migrate(v1);
  assert.equal(m.version, 2);
  assert.deepEqual(m.controllers, []);
  assert.deepEqual(build(m).holes, build(initial).holes);
  for (const q of build(m).holes) {
    const x = (v1.b.x - v1.a.x) * v1.width,
      y = (v1.b.y - v1.a.y) * v1.height,
      t = Math.min(
        1,
        Math.max(
          0,
          ((q.x - v1.a.x * v1.width) * x + (q.y - v1.a.y * v1.height) * y) /
            (x * x + y * y),
        ),
      );
    close(q.r, (v1.min + (v1.max - v1.min) * t) / 2);
  }
  assert.equal(migrate({ ...m, version: 14 }), null);
});
import {
  defaultMorph,
  outline,
  polygonGap,
  area,
  simple,
  interpolator,
  validMorph,
  flatten,
} from "../src/shapes.ts";
test("morph preserves endpoint vertices, winding, concave target and intermediate contours", () => {
  const m = {
      base: { kind: "hex" },
      target: { kind: "chevron" },
      mode: "gradient",
      mix: 1,
    },
    f = interpolator(m);
  assert.deepEqual(f(0), outline(m.base));
  assert.deepEqual(f(1), outline(m.target));
  for (let i = 0; i <= 20; i++) assert.ok(simple(f(i / 20)));
  const bad = {
    kind: "custom",
    points: [
      { x: -1, y: -1 },
      { x: 1, y: 1 },
      { x: 1, y: -1 },
      { x: -1, y: 1 },
    ],
  };
  assert.equal(validMorph({ ...m, base: bad }), false);
});
test("curved custom edges, actual area, boundary and nearest contour vs bounding circles", () => {
  const s = { kind: "slot" },
    poly = outline(s),
    d = {
      ...initial,
      width: 12,
      height: 22,
      pitch: 11,
      min: 10,
      max: 10,
      web: 7,
      margin: 0,
      morph: { ...defaultMorph, base: s },
    };
  const r = build(d);
  assert.equal(r.issue, "");
  assert.equal(r.holes.length, 2);
  close(
    r.gap,
    11 -
      5 *
        (Math.max(...poly.map((p) => p.y)) - Math.min(...poly.map((p) => p.y))),
  );
  close(r.open, ((2 * area(poly) * 25) / (12 * 22)) * 100);
  assert.ok(build({ ...d, web: r.gap + 0.01 }).issue);
  const c = {
    kind: "custom",
    points: [
      { x: -1, y: 0 },
      { x: 0.5, y: -0.8 },
      { x: 0.5, y: 0.8 },
    ],
    bends: [{ x: -1, y: -1 }, null, null],
  };
  assert.ok(outline(c).length > 3);
  assert.ok(simple(outline(c)));
  const A = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
  ];
  close(
    polygonGap(
      A,
      A.map((p) => ({ x: p.x / 2 + 1, y: p.y / 2 + 1 })),
    ),
    0,
  );
  close(
    polygonGap(
      A,
      A.map((p) => ({ x: p.x + 6, y: p.y + 6 })),
    ),
    Math.sqrt(8),
  );
});
test("shaped drawing exports actual closed per-hole contours with flipped DXF Y, plain circle stays native", () => {
  const d = {
      ...sample,
      morph: {
        base: { kind: "hex" },
        target: { kind: "star" },
        mode: "gradient",
        mix: 0.8,
      },
    },
    r = build(d);
  assert.equal(r.issue, "");
  let f = new DxfParser().parseSync(makeFile(d, r, "dxf"));
  const ents = f.entities.slice(1);
  assert.equal(ents.length, r.holes.length);
  ents.forEach((e, i) => {
    assert.equal(e.type, "LWPOLYLINE");
    assert.equal(e.shape, true);
    assert.equal(e.layer, "HOLES");
    e.vertices.forEach((v, j) => {
      close(v.x, r.holes[i].poly[j].x);
      close(d.height - v.y, r.holes[i].poly[j].y);
    });
  });
  assert.equal(
    (makeFile(d, r, "svg").match(/<polygon /g) || []).length,
    r.holes.length,
  );
  assert.equal(
    build({ ...sample, morph: defaultMorph }).holes[0].poly,
    undefined,
  );
});
