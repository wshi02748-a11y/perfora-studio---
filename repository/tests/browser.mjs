import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
const out = path.resolve("test-results");
await fs.mkdir(out, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  let p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  p.setDefaultTimeout(20000);
  p.setDefaultNavigationTimeout(90000);
  let errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(pathToFileURL(path.resolve("dist/Perfora.html")).href);
  let count = p.getByTestId("count");
  await count.waitFor();
  await p.screenshot({ path: path.join(out, "editor.png") });
  const download = async (fmt) => {
    await p.getByRole("button", { name: "导出", exact: true }).click();
    let pending = p.waitForEvent("download");
    await p.getByRole("button", { name: `导出 ${fmt}` }).click();
    return fs.readFile(await (await pending).path(), "utf8");
  };
  const scalar = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
  async function verifyPair() {
    const svg = await download("SVG"),
      dxf = await download("DXF");
    const s = await p.evaluate((txt) => {
      const doc = new DOMParser().parseFromString(txt, "image/svg+xml"),
        root = doc.documentElement;
      return {
        w: root.getAttribute("width"),
        h: root.getAttribute("height"),
        view: root.getAttribute("viewBox"),
        holes: [...doc.querySelectorAll("circle")].map((c) =>
          ["cx", "cy", "r"].map((k) => Number(c.getAttribute(k))),
        ),
      };
    }, svg);
    const tab = await browser.newPage();
    await tab.goto(origin + "/tests/cad.html");
    await tab.waitForFunction(() => typeof inspectDrawing === "function");
    const cad = await tab.evaluate((txt) => window.inspectDrawing(txt), dxf);
    assert.equal(cad.units, 4);
    assert.deepEqual(cad.layers.sort(), ["HOLES", "OUTLINE"]);
    assert.equal(cad.entities.length, 1 + s.holes.length);
    const w = parseFloat(s.w),
      h = parseFloat(s.h);
    assert.equal(s.w, w + "mm");
    assert.equal(s.h, h + "mm");
    assert.equal(s.view, `0 0 ${w} ${h}`);
    let outline = cad.entities.find((e) => e.type === "LWPOLYLINE").vertices;
    assert.deepEqual(
      outline.map((p) => [p.x, p.y]),
      [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ],
    );
    let circles = cad.entities.filter((e) => e.type === "CIRCLE");
    circles.forEach((c, i) => {
      scalar(c.center.x, s.holes[i][0]);
      scalar(h - c.center.y, s.holes[i][1]);
      scalar(c.radius, s.holes[i][2]);
    });
    await tab.screenshot({ path: path.join(out, `cad-${w}.png`) });
    await tab.close();
    return { s, circles, w, h };
  }

  const btn = (n) => p.getByRole("button", { name: n, exact: true });
  const click = (n) => btn(n).click();
  const state = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("perfora.design.v2")));
  assert.deepEqual(await p.locator(".samples button").evaluateAll(es => es.map(e => e.getAttribute("aria-label"))),
    ["载入青色蜂窝", "载入金色 Z 形渐变"]);
  for (const [name, points, open, gap] of [["青色蜂窝", "56", "52.4%", "2.435 mm"], ["金色 Z 形渐变", "340", "20.8%", "2 mm"]]) {
    await click("载入" + name);
    assert.equal(await count.textContent(), points);
    const stats = await p.locator(".stats").innerText();
    assert.ok(stats.includes(open) && stats.includes(gap), stats);
  }
  // Use saved designs for the full editor regression independently of the built-in catalog.
  const fixtures = JSON.parse(await fs.readFile(new URL("./editor-fixtures.json", import.meta.url),"utf8"));
  await p.evaluate(fixtures => localStorage.setItem("perfora.library.v2",JSON.stringify(fixtures)), fixtures);
  await p.reload();
  await click("打开 流线渐变");
  await click("关闭快速上手");
  await p.screenshot({ path: path.join(out, "workbench-1440.png") });
  const dims = await p
    .locator("header,aside.right")
    .evaluateAll((es) => es.map((e) => [e.offsetWidth, e.offsetHeight]));
  assert.equal(dims[0][1], 56);
  assert.equal(dims[1][0], 320);
  const plate = async (x, y) => {
    let box = await p.locator("[data-plate]").boundingBox();
    return { x: box.x + box.width * x, y: box.y + box.height * y };
  };
  const tap = async (x, y) => {
    let q = await plate(x, y);
    await p.mouse.click(q.x, q.y);
  };
  const slider = (n) =>
    p.getByRole("slider", { name: n + "滑块", exact: true });
  for (const n of [
    "板宽",
    "板高",
    "水平间距",
    "垂直间距",
    "格点偏移 X",
    "格点偏移 Z",
    "旋转角度",
    "跨排旋转",
    "跨排偏移",
    "最小孔径",
    "最大孔径",
    "目标孔径",
    "边缘留白",
    "最小孔间净距",
    "画布缩放",
  ])
    assert.equal(await slider(n).count(), 1);
  assert.deepEqual(
    await p
      .getByRole("tablist", { name: "渐变控制通道" })
      .getByRole("tab")
      .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("aria-label"))),
    ["尺寸通道", "密度通道", "角度通道", "形状通道"],
  );
  assert.equal(await slider("尺寸随机扰动").count(), 1);
  assert.equal(await slider("影响半径").count(), 0);
  await click("范围");
  assert.equal(await slider("目标孔径").count(), 0);
  assert.equal(await slider("影响半径").count(), 1);
  const range = p.locator("[data-range]"),
    band = range.locator("[data-band]");
  const checkBand = async (k, r) => {
    assert.equal(await range.getAttribute("data-range"), k);
    const plateWidth = await p.locator("[data-plate]").getAttribute("width");
    const mm = Number(
      await p
        .getByRole("spinbutton", { name: "板宽", exact: true })
        .inputValue(),
    );
    scalar(
      Number(await band.getAttribute("stroke-width")),
      (2 * r * Number(plateWidth)) / mm,
    );
  };
  await checkBand("curve", 45);
  const radius = slider("影响半径");
  await radius.scrollIntoViewIfNeeded();
  const track = await radius.boundingBox();
  await p.mouse.move(track.x + track.width * 0.44, track.y + track.height / 2);
  await p.mouse.down();
  await p.mouse.move(track.x + track.width * 0.62, track.y + track.height / 2, {
    steps: 7,
  });
  await p.mouse.up();
  const rr = Number(await radius.inputValue());
  assert.ok(rr > 45);
  assert.equal(
    Number(await p.getByRole("spinbutton", { name: "影响半径" }).inputValue()),
    rr,
  );
  await checkBand("curve", rr);
  await click("撤销");
  assert.equal((await state()).controllers[0].radius, 45);
  await click("重做");
  assert.equal((await state()).controllers[0].radius, rr);
  await p.locator(".controllerList button").first().click();
  await p.locator(".rangeToggle").click();
  assert.equal(await range.count(), 0);
  await p.locator(".rangeToggle").click();
  await checkBand("curve", rr);
  await p.screenshot({ path: path.join(out, "sliders-range.png") });
  const radNum = p.getByRole("spinbutton", { name: "影响半径" });
  await radNum.fill("145.125");
  await radNum.press("Enter");
  assert.equal(Number(await radius.inputValue()), 145.125);
  await checkBand("curve", 145.125);
  await radius.focus();
  await radius.press("ArrowLeft");
  assert.ok(Number(await radius.inputValue()) < 145.125);
  await p.getByText("节点位置 · 毫米", { exact: true }).first().click();
  assert.equal(await slider("坐标 X").count(), 1);
  await p.getByText("RGB 色彩滑块", { exact: true }).click();
  const red = slider("红色通道");
  assert.equal(await red.count(), 1);
  await red.focus();
  await red.press("Home");
  assert.equal((await state()).color.slice(1, 3), "00");

  // Four independent controller channels share the same point/line/curve
  // interaction, but expose channel-specific values and deterministic noise.
  await p.getByRole("tab", { name: "密度通道", exact: true }).click();
  assert.equal(await slider("中心密度").count(), 1);
  assert.equal(await slider("目标孔径").count(), 0);
  const densityBefore = Number(await count.textContent());
  const densityInput = p.getByRole("spinbutton", {
    name: "中心密度",
    exact: true,
  });
  await densityInput.fill("0");
  await densityInput.press("Enter");
  await click("点工具");
  await tap(0.5, 0.5);
  let densityState = await state();
  assert.equal(densityState.controllers.at(-1).channel, "density");
  assert.ok(Number(await count.textContent()) < densityBefore);
  assert.equal(await range.getAttribute("data-channel"), "density");
  await slider("密度随机扰动").fill("25");
  const oldNoiseSeed = (await state()).controllerNoiseSeed ?? 17;
  await click("重新生成随机扰动");
  assert.equal((await state()).controllerNoiseSeed, oldNoiseSeed + 1);
  await p.screenshot({ path: path.join(out, "gradient-channels.png") });
  await click("范围");
  assert.equal(await slider("影响半径").count(), 1);
  await p.screenshot({ path: path.join(out, "density-controller.png") });
  await p.getByRole("tab", { name: "尺寸通道", exact: true }).click();
  assert.equal(await slider("目标孔径").count(), 1);
  assert.ok((await state()).controllers.some((control) => control.channel === "density"));
  await click("清除");
  await click("确认");
  assert.ok((await state()).controllers.every((control) => control.channel === "density"));
  await click("撤销");
  await p.getByRole("tab", { name: "密度通道", exact: true }).click();
  await click("清除");
  await click("确认");
  assert.ok(
    (await state()).controllers.every(
      (control) => (control.channel ?? "size") === "size",
    ),
  );
  await p.getByRole("tab", { name: "角度通道", exact: true }).click();
  assert.equal(await slider("中心角度").count(), 1);
  await p.getByRole("tab", { name: "形状通道", exact: true }).click();
  assert.equal(await slider("目标形状").count(), 1);

  await click("打开 线性梯度");
  // 4 CSS pixels off a hole: preview and committed controller agree at both zoom levels.
  const snapButton = btn("点位吸附");
  assert.equal(await snapButton.getAttribute("aria-pressed"), "true");
  for (let round = 0; round < 2; round++) {
    if (round) await click("放大");
    const hole = p.locator(".stage > g > circle[cx][cy]").nth(35);
    const box = await hole.boundingBox();
    const center = { x: box.x + box.width/2, y: box.y + box.height/2 };
    const expected = { x: Number(await hole.getAttribute("cx")) / (await state()).width,
      y: Number(await hole.getAttribute("cy")) / (await state()).height };
    await click("点工具");
    await p.mouse.move(center.x+4,center.y);
    assert.equal(await p.locator(".stage [data-snap]").getAttribute("data-snap"),"孔心");
    await p.mouse.click(center.x+4,center.y);
    assert.deepEqual((await state()).controllers[0].nodes[0], expected);
    if (!round) {
      const target = await plate(.5,.5);
      await p.mouse.move(center.x,center.y); await p.mouse.down();
      await p.mouse.move(target.x+4,target.y,{steps:4});
      assert.equal(await p.locator(".stage [data-snap]").getAttribute("data-snap"),"板中心");
      await p.mouse.up();
      assert.deepEqual((await state()).controllers[0].nodes[0], {x:.5,y:.5});
      await click("撤销");
      assert.deepEqual((await state()).controllers[0].nodes[0],expected);
    }
    await click("撤销");
  }
  await click("适应窗口");
  await click("点工具");
  const center = await plate(.5,.5);
  await p.mouse.move(center.x+4,center.y);
  assert.equal(await p.locator(".stage [data-snap]").getAttribute("data-snap"),"板中心");
  await p.keyboard.down("Alt");
  await p.mouse.click(center.x+4,center.y);
  await p.keyboard.up("Alt");
  assert.ok((await state()).controllers[0].nodes[0].x > .5);
  await click("撤销");
  await snapButton.click(); // keep the original free-coordinate regression below
  await p.reload();
  assert.equal(await snapButton.getAttribute("aria-pressed"), "false");
  await click("点工具");
  await tap(0.25, 0.35);
  assert.equal((await state()).controllers.length, 1);
  assert.equal(await range.getAttribute("data-range"), "point");
  assert.ok(Number(await range.locator("circle").getAttribute("r")) > 0);
  await click("线工具");
  await tap(0.25, 0.25);
  await tap(0.7, 0.4);
  await checkBand("line", 35);
  await click("曲线工具");
  await tap(0.15, 0.7);
  await tap(0.45, 0.35);
  await tap(0.8, 0.65);
  await p.keyboard.press("Enter");
  let before = await state();
  assert.deepEqual(
    before.controllers.map((c) => c.kind),
    ["point", "line", "curve"],
  );
  const obj = before.controllers[2].id;
  const node = p.locator(`[data-object="${obj}"] [data-node="1"]`);
  let h = await node.boundingBox();
  await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await p.mouse.down();
  await p.mouse.move(h.x + 34, h.y + 41, { steps: 9 });
  await p.mouse.up();
  let moved = await state();
  assert.notDeepEqual(moved.controllers[2].nodes, before.controllers[2].nodes);
  await click("撤销");
  assert.deepEqual((await state()).controllers, before.controllers);
  await click("重做");
  assert.deepEqual((await state()).controllers, moved.controllers);
  const line = moved.controllers[1];
  const midpoint = await plate(
    (line.nodes[0].x + line.nodes[1].x) / 2,
    (line.nodes[0].y + line.nodes[1].y) / 2,
  );
  await p.mouse.move(midpoint.x, midpoint.y);
  await p.mouse.down();
  await p.mouse.move(midpoint.x + 18, midpoint.y - 15, { steps: 4 });
  await p.mouse.up();
  const shifted = (await state()).controllers[1].nodes;
  assert.notDeepEqual(shifted, line.nodes);
  scalar(shifted[0].x - line.nodes[0].x, shifted[1].x - line.nodes[1].x);
  await click("曲线工具");
  await tap(0.3, 0.5);
  await p.keyboard.press("Escape");
  assert.equal((await state()).controllers.length, 3);
  await click("曲线工具");
  await tap(0.15, 0.15);
  await tap(0.3, 0.2);
  const q = await plate(0.42, 0.1);
  await p.mouse.dblclick(q.x, q.y);
  assert.equal((await state()).controllers.length, 4);
  await p.keyboard.press("Delete");
  assert.equal((await state()).controllers.length, 3);
  await click("清除");
  await click("确认");
  assert.equal((await state()).controllers.length, 0);
  await click("撤销");
  assert.equal((await state()).controllers.length, 3);
  await p.keyboard.press("r");
  await tap(0.2, 0.2);
  await tap(0.7, 0.2);
  assert.ok(
    Math.abs(
      parseFloat(await p.getByTestId("measurement").textContent()) - 100,
    ) < 0.4,
  );
  await p.keyboard.press("Escape");
  await p.keyboard.press("z");
  await tap(0.5, 0.5);
  await click("适应窗口");
  await p.keyboard.press("Escape");
  await verifyPair();
  const save = async (n) => {
    await click("保存");
    await p.getByRole("textbox", { name: "方案名称" }).fill(n);
    await click("确认");
  };
  await save("曲线样件");
  let saved = await state();
  await click("打开 中心聚焦");
  await save("点样件");
  await click("打开 曲线样件");
  assert.deepEqual(await state(), saved);
  await p.reload();
  await count.waitFor();
  assert.deepEqual(await state(), saved);
  await click("删除 点样件");
  await click("确认");
  assert.equal(await btn("打开 点样件").count(), 0);
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.screenshot({ path: path.join(out, "workbench-1280.png") });
  await click("打开 线性梯度");
  for (const [k, v] of Object.entries({
    板宽: 100,
    板高: 60,
    水平间距: 10,
    最小孔径: 4,
    最大孔径: 4,
    边缘留白: 3,
  })) {
    await p.getByRole("spinbutton", { name: k, exact: true }).fill(String(v));
    await p.keyboard.press("Enter");
  }
  assert.equal(await count.textContent(), "60");
  const standard = await verifyPair();
  scalar(standard.circles[0].radius, 2);
  scalar(standard.circles[1].center.x - standard.circles[0].center.x, 10);
  assert.match(await p.locator(".stats").innerText(), /6 mm/);
  await p.getByRole("spinbutton", { name: "最小孔间净距" }).fill("7");
  await click("导出");
  assert.ok(await btn("导出 DXF").isDisabled());
  assert.ok(await btn("导出 SVG").isDisabled());
  assert.equal(await p.locator('.stage circle[fill="#f45c63"]').count(), 60);
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    let v = JSON.parse(localStorage.getItem("perfora.design.v2"));
    delete v.version;
    delete v.color;
    delete v.controllers;
    v.web = 1;
    localStorage.removeItem("perfora.design.v2");
    localStorage.setItem("perfora.design.v1", JSON.stringify(v));
  });
  await p.reload();
  await count.waitFor();
  assert.equal((await state()).version, 2);
  assert.equal(await count.textContent(), "60");
  await p.setViewportSize({ width: 1440, height: 900 });
  await click("打开 六角折纹");
  let savedMorph = (await state()).morph;
  await click("路径编辑器");
  const dialog = p.getByRole("dialog", { name: "路径编辑器" });
  const edBtn = (n) => dialog.getByRole("button", { name: n, exact: true });
  await edBtn("目标").click();
  await edBtn("插入五角星").click();
  await edBtn("取消").click();
  assert.deepEqual((await state()).morph, savedMorph);
  await click("路径编辑器");
  await edBtn("目标").click();
  await edBtn("绘制闭合路径").click();
  const pathPoint = (x, y) =>
    p.locator("[data-path-canvas]").evaluate(
      (s, [x, y]) => {
        let v = new DOMPoint(x, y).matrixTransform(s.getScreenCTM());
        return { x: v.x, y: v.y };
      },
      [x, y],
    );
  assert.equal(await edBtn("点位吸附").getAttribute("aria-pressed"),"true");
  const gridPoint = await pathPoint(-.6,-.4);
  const gridMove = () => p.mouse.move(gridPoint.x+4,gridPoint.y+2);
  await gridMove();
  const pathMark = dialog.locator("[data-snap]");
  assert.equal(await pathMark.getAttribute("data-snap"),"网格交点");
  await edBtn("网格").click(); await gridMove();
  assert.equal(await pathMark.count(),0);
  await edBtn("网格").click();
  await edBtn("点位吸附").click(); await gridMove();
  assert.equal(await pathMark.count(),0);
  await edBtn("点位吸附").click();
  await p.mouse.click(gridPoint.x+4,gridPoint.y+2);
  scalar(Number(await dialog.locator("[data-first]").getAttribute("cx")),-.6);
  scalar(Number(await dialog.locator("[data-first]").getAttribute("cy")),-.4);
  await edBtn("撤销").click();
  for (const [x, y] of [
    [-0.85, -0.55],
    [0.85, -0.55],
    [0.35, 0.65],
    [-0.25, 0.35],
  ]) {
    const q = await pathPoint(x, y);
    await p.mouse.click(q.x, q.y);
  }
  await edBtn("闭合路径").click();
  const v0 = dialog.locator('[data-v="0"]');
  const original = [await v0.getAttribute("cx"),await v0.getAttribute("cy")];
  const vbox = await v0.boundingBox();
  await p.mouse.move(vbox.x+vbox.width/2,vbox.y+vbox.height/2);
  await p.mouse.down();
  await p.mouse.move(gridPoint.x+4,gridPoint.y+2);
  assert.equal(await pathMark.getAttribute("data-snap"),"网格交点");
  await p.mouse.up();
  scalar(Number(await v0.getAttribute("cx")),-.6);
  scalar(Number(await v0.getAttribute("cy")),-.4);
  await edBtn("撤销").click();
  assert.deepEqual([await v0.getAttribute("cx"),await v0.getAttribute("cy")],original);
  await edBtn("弯曲边线").click();
  const grip = dialog.locator('[data-b="0"]');
  let gripBox = await grip.boundingBox();
  await p.mouse.move(
    gripBox.x + gripBox.width / 2,
    gripBox.y + gripBox.height / 2,
  );
  await p.mouse.down();
  await p.mouse.move(gripBox.x, gripBox.y - 12, { steps: 3 });
  await p.mouse.up();
  await p.screenshot({ path: path.join(out, "path-editor.png") });
  await edBtn("应用").click();
  assert.equal((await state()).morph.target.kind, "custom");
  assert.ok((await state()).morph.target.bends.some(Boolean));
  await p.reload();
  await count.waitFor();
  assert.equal((await state()).morph.target.kind, "custom");
  const svg2 = await download("SVG"),
    dxf2 = await download("DXF");
  const sp = await p.evaluate(
    (s) =>
      Array.from(
        new DOMParser()
          .parseFromString(s, "image/svg+xml")
          .querySelectorAll("#HOLES polygon"),
        (e) =>
          e
            .getAttribute("points")
            .split(" ")
            .map((pt) => pt.split(",").map(Number)),
      ),
    svg2,
  );
  assert.ok(sp.length > 20);
  const independent = await browser.newPage();
  await independent.goto(origin + "/tests/cad.html");
  await independent.waitForFunction(() => typeof inspectDrawing === "function");
  const drawing = await independent.evaluate((t) => inspectDrawing(t), dxf2);
  const contours = drawing.entities.filter((e) => e.layer === "HOLES");
  assert.equal(contours.length, sp.length);
  for (let i = 0; i < contours.length; i++) {
    const e = contours[i];
    assert.equal(e.type, "LWPOLYLINE");
    assert.equal(e.vertices.length, sp[i].length);
    e.vertices.forEach((q, j) => {
      scalar(q.x, sp[i][j][0]);
      scalar(150 - q.y, sp[i][j][1]);
    });
  }
  await independent.close();
  await p.screenshot({ path: path.join(out, "morph-board.png") });
  await click("打开 六角网格 30 × 36");
  const num = name => p.getByRole("spinbutton", {name,exact:true});
  const linked = p.getByRole("checkbox", {name:"按网格比例联动间距"});
  assert.equal(await num("水平间距").inputValue(),"30");
  assert.equal(await num("垂直间距").inputValue(),"36");
  assert.equal(await linked.isChecked(),false);
  await p.getByLabel("排列方式",{exact:true}).selectOption("square");
  await linked.check();
  assert.equal(await num("垂直间距").inputValue(),"30");
  await num("垂直间距").fill("25");
  await num("垂直间距").press("Enter");
  assert.equal(await linked.isChecked(),false);
  await num("跨排旋转").fill("15");
  await num("跨排旋转").press("Enter");
  await p.getByLabel("旋转依据",{exact:true}).selectOption("column");
  await num("跨排偏移").fill("-4");
  await num("跨排偏移").press("Enter");
  await p.getByLabel("偏移方式",{exact:true}).selectOption("alternate");
  await p.getByLabel("偏移依据",{exact:true}).selectOption("column");
  await p.reload();
  assert.equal(await num("垂直间距").inputValue(),"25");
  assert.equal(await num("跨排旋转").inputValue(),"15");
  assert.equal(await num("跨排偏移").inputValue(),"-4");
  assert.equal(await p.getByLabel("偏移方式",{exact:true}).inputValue(),"alternate");
  assert.equal(await p.getByLabel("偏移依据",{exact:true}).inputValue(),"column");
  assert.equal(await p.getByLabel("旋转依据",{exact:true}).inputValue(),"column");
  await click("打开 六角网格 30 × 36");
  const arrayCard = p.locator(".card").filter({has:p.locator(".arrayPanel")});
  await arrayCard.screenshot({path:path.join(out,"array-panel.png")});
  await click("打开 线性梯度");
  const family = arrayCard.locator(".arrayFamily");
  await family.click();
  assert.equal(await p.getByRole("listbox",{name:"排列类型"}).getByRole("option").count(),12);
  await arrayCard.screenshot({path:path.join(out,"arrangement-menu.png")});
  for (const name of [
    "随机分布","路径阵列","螺旋阵列","同心圆阵列","斐波那契数列",
    "交叉线排列","石头裂纹","流线纹理","圆花纹样",
  ]) {
    await p.getByRole("option",{name,exact:true}).click();
    assert.ok((await state()).arrayMode);
    assert.ok(Number(await count.textContent()) > 0,name);
    if (name === "圆花纹样") {
      const rosette = await state();
      assert.equal(rosette.morph.base.kind,"petal");
      assert.equal(rosette.arrayCount,16);
      assert.equal(rosette.patternTurns,2);
      assert.ok(rosette.min > 2.5 && rosette.min < 2.7);
      assert.ok(await p.locator(".stage polygon[data-shaped-hole]").count()>300);
      await p.screenshot({path:path.join(out,"circular-rosette-pattern.png")});
    }
    await family.click();
  }
  await p.getByRole("option",{name:"自由画布",exact:true}).click();
  await click("进入点位编辑");
  await tap(.3,.4); await tap(.7,.6);
  assert.equal((await state()).freePoints.length,2);
  const free = p.locator('[data-free="0"]'), freeBox = await free.boundingBox();
  await p.mouse.move(freeBox.x+freeBox.width/2,freeBox.y+freeBox.height/2);
  await p.keyboard.down("Alt");
  await p.mouse.click(freeBox.x+freeBox.width/2,freeBox.y+freeBox.height/2);
  await p.keyboard.up("Alt");
  assert.equal((await state()).freePoints.length,1);
  await click("完成点位编辑");
  await family.click(); await p.getByRole("option",{name:"AI 定制",exact:true}).click();
  await p.getByLabel("AI 排列描述").fill("80 个向日葵斐波那契点位");
  assert.equal(await count.textContent(),"80");
  await family.click(); await p.getByRole("option",{name:"网格阵列",exact:true}).click();
  await click("路径编辑器");
  await dialog.getByLabel("导入 SVG 到起始图案").setInputFiles({
    name: "imported-hole.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(`
      <svg viewBox="0 0 100 100">
        <path d="M10 50 L38 8 L92 30 L78 90 L22 82 Z"/>
      </svg>
    `),
  });
  assert.equal(await dialog.getByLabel("当前子路径").locator("option").count(),1);
  await dialog.screenshot({path:path.join(out,"svg-shape-import.png")});
  await edBtn("应用").click();
  assert.equal((await state()).morph.base.kind,"custom");
  assert.ok(await p.locator(".stage polygon[data-shaped-hole],.stage path[data-shaped-hole]").count()>0);
  await click("打开 线性梯度");
  await click("路径编辑器");
  await edBtn("绘制闭合路径").click();
  async function drawRing(points) {
    for (const [x,y] of points) {
      const q = await pathPoint(x,y);
      await p.mouse.click(q.x,q.y);
    }
    await edBtn("闭合路径").click();
  }
  await drawRing([[-.9,-.5],[-.3,-.5],[-.3,.5],[-.9,.5]]);
  await edBtn("添加子路径").click();
  await drawRing([[.3,-.4],[.9,0],[.3,.4]]);
  const pathList = dialog.getByLabel("当前子路径");
  assert.equal(await pathList.locator("option").count(),2);
  await edBtn("删除子路径").click();
  assert.equal(await pathList.locator("option").count(),1);
  await edBtn("撤销").click();
  assert.equal(await pathList.locator("option").count(),2);
  await pathList.selectOption("1");
  await edBtn("应用").click();
  await p.reload();
  assert.equal((await state()).morph.base.extra.length,1);
  assert.ok(await p.locator(".stage path[data-shaped-hole]").count()>0);
  await num("最小孔间净距").fill("0");
  await num("最小孔间净距").press("Enter");
  const compoundSvg = await download("SVG");
  assert.match(compoundSvg, /Z M[^"]+Z" fill-rule="evenodd"/);
  await click("打开 线性梯度");
  assert.equal(await p.locator("[data-canvas-editor]").count(),0);
  const maskBtn = name => p.getByRole("button",{name,exact:true});
  await maskBtn("在主画布编辑外边界").click();
  await p.getByLabel("导入 SVG 到外边界").setInputFiles({
    name: "diamond-boundary.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(`
      <svg viewBox="0 0 100 100">
        <g transform="translate(2 1)">
          <polygon points="50,4 96,48 72,96 8,82 2,24"/>
        </g>
      </svg>
    `),
  });
  await p.waitForFunction(
    () => document.querySelector('[data-canvas-edit-path="boundary"]')
      ?.getAttribute("points")?.trim().split(/\s+/).length === 5,
  );
  assert.ok(Number(await p.locator("[data-preview-count]").textContent())>0);
  assert.equal(await p.locator("[data-canvas-edit-node]").count(),0);
  const importedBoundary = p.locator('[data-canvas-edit-path="boundary"]');
  const boundaryBeforeMove = (await importedBoundary.getAttribute("points"))
    .split(" ").map(point => point.split(",").map(Number));
  const boundaryStateBeforeMove = (await state()).boardBoundary;
  const importedBoundaryBox = await importedBoundary.boundingBox();
  await p.mouse.move(
    importedBoundaryBox.x + importedBoundaryBox.width / 2,
    importedBoundaryBox.y + importedBoundaryBox.height / 2,
  );
  await p.mouse.down();
  await p.mouse.move(
    importedBoundaryBox.x + importedBoundaryBox.width / 2 + 16,
    importedBoundaryBox.y + importedBoundaryBox.height / 2,
    {steps:4},
  );
  await p.mouse.up();
  const boundaryAfterMove = (await importedBoundary.getAttribute("points"))
    .split(" ").map(point => point.split(",").map(Number));
  const boundaryDx = boundaryAfterMove[0][0] - boundaryBeforeMove[0][0];
  assert.ok(Math.abs(boundaryDx)>1e-6);
  boundaryAfterMove.forEach((point,index) =>
    scalar(point[0]-boundaryBeforeMove[index][0],boundaryDx));
  const boundaryStateAfterMove = (await state()).boardBoundary;
  const boundaryStateDx = boundaryStateAfterMove[0].x-boundaryStateBeforeMove[0].x;
  assert.ok(Math.abs(boundaryStateDx)>1e-6);
  boundaryStateAfterMove.forEach((point,index) =>
    scalar(point.x-boundaryStateBeforeMove[index].x,boundaryStateDx));
  await maskBtn("节点").click();
  const boundaryNode = p.locator('[data-canvas-edit-node="0"]');
  const boundaryNodeBox = await boundaryNode.boundingBox();
  const boundaryBeforeNode = (await state()).boardBoundary[0];
  await p.mouse.move(
    boundaryNodeBox.x+boundaryNodeBox.width/2,
    boundaryNodeBox.y+boundaryNodeBox.height/2,
  );
  await p.keyboard.down("Alt");
  await p.mouse.down();
  await p.mouse.move(
    boundaryNodeBox.x+boundaryNodeBox.width/2+10,
    boundaryNodeBox.y+boundaryNodeBox.height/2+6,
    {steps:4},
  );
  await p.mouse.up();
  await p.keyboard.up("Alt");
  assert.notDeepEqual((await state()).boardBoundary[0],boundaryBeforeNode);
  await click("平移");
  assert.equal(await importedBoundary.count(),1);
  await click("选择");
  assert.equal(await p.locator("[data-canvas-edit-node]").count(),5);
  const boundaryLiveCount = Number(await p.locator("[data-preview-count]").textContent());
  await p.screenshot({path:path.join(out,"main-canvas-boundary-edit.png")});
  assert.equal((await state()).boardBoundary.length,5);
  await maskBtn("完成主画布编辑").click();

  await maskBtn("在主画布编辑禁孔区域").click();
  await p.getByLabel("导入 SVG 到禁孔区域").setInputFiles({
    name: "two-keepouts.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(`
      <svg viewBox="0 0 100 100">
        <circle cx="30" cy="50" r="14"/>
        <rect x="62" y="24" width="24" height="52" rx="6"/>
      </svg>
    `),
  });
  await p.locator(".maskLayers.inline > button").nth(1).waitFor();
  assert.equal(await p.locator(".maskLayers.inline > button").count(),2);
  assert.ok(Number(await p.locator("[data-preview-count]").textContent()) < boundaryLiveCount);
  const importedKeepout = p.locator('[data-canvas-edit-path]:not([data-canvas-edit-path="boundary"])').first();
  const keepoutBeforeMove = (await importedKeepout.getAttribute("points"))
    .split(" ").map(point => point.split(",").map(Number));
  const keepoutStateBeforeMove = (await state()).keepouts[0].points;
  const importedKeepoutBox = await importedKeepout.boundingBox();
  await p.mouse.move(
    importedKeepoutBox.x + importedKeepoutBox.width / 2,
    importedKeepoutBox.y + importedKeepoutBox.height / 2,
  );
  await p.keyboard.down("Alt");
  await p.mouse.down();
  await p.mouse.move(
    importedKeepoutBox.x + importedKeepoutBox.width / 2,
    importedKeepoutBox.y + importedKeepoutBox.height / 2 + 25,
    {steps:4},
  );
  await p.mouse.up();
  await p.keyboard.up("Alt");
  const keepoutAfterMove = (await importedKeepout.getAttribute("points"))
    .split(" ").map(point => point.split(",").map(Number));
  const keepoutDy = keepoutAfterMove[0][1] - keepoutBeforeMove[0][1];
  assert.ok(Math.abs(keepoutDy)>1e-6);
  keepoutAfterMove.forEach((point,index) =>
    scalar(point[1]-keepoutBeforeMove[index][1],keepoutDy));
  const keepoutStateAfterMove = (await state()).keepouts[0].points;
  const keepoutStateDy = keepoutStateAfterMove[0].y-keepoutStateBeforeMove[0].y;
  assert.ok(Math.abs(keepoutStateDy)>1e-6);
  keepoutStateAfterMove.forEach((point,index) =>
    scalar(point.y-keepoutStateBeforeMove[index].y,keepoutStateDy));
  await p.screenshot({path:path.join(out,"main-canvas-keepout-edit.png")});
  assert.equal((await state()).keepouts.length,2);
  await maskBtn("完成主画布编辑").click();
  const importedMaskSvg = await download("SVG");
  const importedMaskInfo = await p.evaluate(text => {
    const doc = new DOMParser().parseFromString(text,"image/svg+xml");
    return {
      groups: doc.querySelectorAll("svg > g").length,
      outline: doc.querySelectorAll("#OUTLINE polygon").length,
      holes: doc.querySelectorAll("#HOLES circle,#HOLES polygon,#HOLES path").length,
      polygons: doc.querySelectorAll("polygon").length,
    };
  },importedMaskSvg);
  assert.equal(importedMaskInfo.groups,2);
  assert.equal(importedMaskInfo.outline,1);
  assert.ok(importedMaskInfo.holes>0);
  assert.equal(importedMaskInfo.polygons,1);
  await click("打开 线性梯度");
  const beforeMaskCount = Number(await count.textContent());
  await maskBtn("在主画布编辑禁孔区域").click();
  await maskBtn("圆角矩形").click();
  let maskStart = await plate(.38,.32), maskEnd = await plate(.62,.68);
  await p.mouse.move(maskStart.x,maskStart.y);
  await p.mouse.down();
  await p.mouse.move(maskEnd.x,maskEnd.y,{steps:6});
  await p.mouse.up();
  assert.equal(await p.locator(".maskLayers.inline > button").count(),1);
  assert.ok(await p.locator("[data-canvas-edit-node]").count()>3);
  await p.screenshot({path:path.join(out,"main-canvas-rounded-keepout.png")});
  assert.equal((await state()).keepouts.length,1);
  assert.ok(Number(await count.textContent()) < beforeMaskCount);
  assert.equal(await p.locator("[data-keepout]").count(),1);
  await click("撤销");
  assert.equal((await state()).keepouts,undefined);
  await click("重做");
  assert.equal((await state()).keepouts.length,1);

  await maskBtn("在主画布编辑外边界").click();
  await maskBtn("闭合路径").click();
  for (const [x,y] of [[.12,.84],[.5,.1],[.88,.84]])
    await tap(x,y);
  await p.keyboard.press("Enter");
  assert.equal((await state()).boardBoundary.length,3);
  assert.equal(await p.locator("[data-canvas-edit-node]").count(),3);
  await maskBtn("完成主画布编辑").click();
  assert.equal(await p.locator("[data-board-outline]").count(),1);
  const maskedSvg = await download("SVG"), maskedDxf = await download("DXF");
  const maskedInfo = await p.evaluate(text => {
    const doc = new DOMParser().parseFromString(text,"image/svg+xml");
    return {
      outline: doc.querySelectorAll("#OUTLINE polygon").length,
      holes: doc.querySelectorAll("#HOLES circle,#HOLES polygon,#HOLES path").length,
      groups: doc.querySelectorAll("svg > g").length,
    };
  },maskedSvg);
  assert.equal(maskedInfo.outline,1);
  assert.equal(maskedInfo.groups,2);
  const maskCad = await browser.newPage();
  await maskCad.goto(origin+"/tests/cad.html");
  await maskCad.waitForFunction(() => typeof inspectDrawing === "function");
  const maskDrawing = await maskCad.evaluate(text => inspectDrawing(text),maskedDxf);
  assert.equal(maskDrawing.entities.length,maskedInfo.holes+1);
  assert.equal(maskDrawing.entities.filter(e=>e.layer==="OUTLINE").length,1);
  await maskCad.close();
  await p.reload();
  await count.waitFor();
  assert.equal((await state()).boardBoundary.length,3);
  assert.equal((await state()).keepouts.length,1);

  await family.click();
  await p.getByRole("option",{name:"石头裂纹",exact:true}).click();
  await num("泰森单元数量").fill("180");
  await num("泰森单元数量").press("Enter");
  assert.equal((await state()).arrayMode,"voronoi");
  const voronoiCount = await p.locator(".stage polygon[data-shaped-hole]").count();
  assert.ok(voronoiCount>5);
  assert.equal(await p.locator(".stage > g > circle[cx][cy]").count(),0);
  await p.screenshot({path:path.join(out,"voronoi-boundary-keepout.png")});
  console.log(
    "PASS: path dialog, compound paths, canvas boundary/keepout editor, persistence, true Voronoi and independent CAD round-trip",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: offline v2 workbench; point/line/curve, node and body drags, undo/redo, ruler, zoom, cancel, named library, migration, export blocking, SVG + independent DXF viewer.",
  );
} finally {
  await browser?.close();
  await server.close();
}
