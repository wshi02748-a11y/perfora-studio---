import { useRef } from "react";
import {
  validCanvasPath,
  type CanvasEditState,
  type CanvasEditTab,
  type CanvasEditTool,
  type CanvasRegion,
} from "./canvas";
import { clamp, type Design, type Result } from "./geometry";
import { Field } from "./Field";
import { Icon } from "./icons";
import { fitSvgToCanvas, parseSvgContours } from "./svgImport";

export function CanvasPanel({
  d,
  r,
  edit,
  begin,
  end,
  state,
  setState,
  message,
}: {
  d: Design;
  r: Result;
  edit: (d: Design) => void;
  begin: () => void;
  end: () => void;
  state: CanvasEditState | null;
  setState: (state: CanvasEditState | null) => void;
  message: (value: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const keepouts = d.keepouts ?? [];
  const selected =
    keepouts.find((region) => region.id === state?.selected) ?? keepouts[0];
  const radius =
    state?.radius ?? Math.min(12, Math.max(0.5, d.width / 8, d.height / 8));

  function activate(
    tab: CanvasEditTab,
    tool: CanvasEditTool = state?.tool ?? "nodes",
    selectedId = state?.selected ?? keepouts[0]?.id ?? "",
  ) {
    setState({ tab, tool, selected: selectedId, radius });
  }

  function setTool(tool: CanvasEditTool) {
    activate(state?.tab ?? "boundary", tool);
  }

  async function importSvg(input: File) {
    const tab = state?.tab ?? "boundary";
    try {
      const contours = parseSvgContours(await input.text(), 128, 32);
      if (tab === "boundary") {
        const points = fitSvgToCanvas([contours[0]], d.width, d.height)[0];
        if (!validCanvasPath(points))
          throw new Error("SVG 外边界无效，请检查轮廓是否自交或退化。");
        edit({ ...d, boardBoundary: points });
        setState({
          tab: "boundary",
          tool: "move",
          selected: state?.selected ?? "",
          radius,
        });
        message("SVG 已导入为外边界，可直接在主画布拖动");
      } else {
        const room = 32 - keepouts.length;
        if (room <= 0) throw new Error("禁孔区域最多支持 32 个。");
        const accepted = fitSvgToCanvas(contours, d.width, d.height)
          .filter((points) => validCanvasPath(points))
          .slice(0, room);
        if (!accepted.length)
          throw new Error("SVG 中没有可用的禁孔闭合轮廓。");
        const stem = input.name.replace(/\.svg$/i, "").trim() || "SVG 区域";
        const regions = accepted.map((points, index): CanvasRegion => ({
          id: crypto.randomUUID(),
          name:
            accepted.length === 1
              ? stem
              : `${stem} ${String(index + 1).padStart(2, "0")}`,
          kind: "svg",
          points,
        }));
        edit({ ...d, keepouts: [...keepouts, ...regions] });
        setState({
          tab: "keepout",
          tool: "move",
          selected: regions[0].id,
          radius,
        });
        message(`已导入 ${regions.length} 个禁孔区域，可直接在主画布拖动`);
      }
    } catch (reason) {
      message(reason instanceof Error ? reason.message : "SVG 导入失败。");
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  function removeRegion() {
    if (!selected) return;
    const next = keepouts.filter((region) => region.id !== selected.id);
    edit({ ...d, keepouts: next.length ? next : undefined });
    setState({
      tab: "keepout",
      tool: "nodes",
      selected: next[0]?.id ?? "",
      radius,
    });
  }

  return (
    <div className={`canvasPanel ${state ? "editing" : ""}`}>
      <div className="canvasSummary">
        <div>
          <span>外框边界</span>
          <b>
            {d.boardBoundary
              ? `自定义 · ${d.boardBoundary.length} 节点`
              : "矩形板框"}
          </b>
        </div>
        <div>
          <span>禁孔区域</span>
          <b>{keepouts.length ? `${keepouts.length} 个区域` : "未设置"}</b>
        </div>
      </div>

      <div className="canvasInlineTabs">
        <button
          aria-label="在主画布编辑外边界"
          aria-pressed={state?.tab === "boundary"}
          onClick={() => activate("boundary", "nodes")}
        >
          外边界
        </button>
        <button
          aria-label="在主画布编辑禁孔区域"
          aria-pressed={state?.tab === "keepout"}
          onClick={() => activate("keepout", "nodes")}
        >
          禁孔区域 · {keepouts.length}
        </button>
      </div>

      {state && (
        <div className="canvasInlineEditor">
          <div className="canvasToolGrid" aria-label="主画布边界工具">
            {(
              [
                ["nodes", "target", "节点"],
                ["move", "hand", "整体移动"],
                ["pen", "curve", "闭合路径"],
                ["rounded", "panel", "圆角矩形"],
              ] as const
            ).map(([tool, icon, label]) => (
              <button
                key={tool}
                aria-label={label}
                title={label}
                aria-pressed={state.tool === tool}
                onClick={() => setTool(tool)}
              >
                <Icon id={icon} size={14} />
                {label}
              </button>
            ))}
          </div>

          <input
            ref={file}
            className="svgFileInput"
            type="file"
            accept=".svg,image/svg+xml"
            aria-label={`导入 SVG 到${state.tab === "boundary" ? "外边界" : "禁孔区域"}`}
            onChange={(event) => {
              const input = event.target.files?.[0];
              if (input) void importSvg(input);
            }}
          />
          <button
            className="maskWide svgImportButton"
            onClick={() => file.current?.click()}
          >
            <Icon id="file" size={14} />
            导入 SVG 到{state.tab === "boundary" ? "外边界" : "禁孔区域"}
          </button>

          {state.tool === "rounded" && (
            <Field
              label="圆角半径"
              scale={[0, Math.max(d.width, d.height), 0.5]}
              v={state.radius}
              change={(value) =>
                setState({
                  ...state,
                  radius: Number.isFinite(value) ? Math.max(0, value) : value,
                })
              }
              begin={() => {}}
              end={() => {}}
            />
          )}

          {state.tab === "boundary" ? (
            <button
              className="maskWide"
              disabled={!d.boardBoundary}
              onClick={() => edit({ ...d, boardBoundary: undefined })}
            >
              恢复完整矩形板框
            </button>
          ) : (
            <>
              <div className="maskLayers inline">
                {keepouts.length ? (
                  keepouts.map((region, index) => (
                    <button
                      key={region.id}
                      aria-pressed={region.id === selected?.id}
                      onClick={() =>
                        setState({
                          ...state,
                          tab: "keepout",
                          tool: "nodes",
                          selected: region.id,
                        })
                      }
                    >
                      <i />
                      {region.name ?? `禁孔区域 ${index + 1}`}
                      <small>{region.points.length}</small>
                    </button>
                  ))
                ) : (
                  <p>选择闭合路径或圆角矩形，直接在主画布绘制。</p>
                )}
              </div>
              <button
                className="maskWide danger"
                disabled={!selected}
                onClick={removeRegion}
              >
                删除当前禁孔区域
              </button>
            </>
          )}

          <div className="canvasPreviewStats compact" aria-live="polite">
            <span>
              有效孔数
              <b data-preview-count="">{r.holes.length}</b>
            </span>
            <span>
              开孔率
              <b>{r.holes.length ? `${r.open.toFixed(1)}%` : "—"}</b>
            </span>
            <span>
              实际净距
              <b>
                {r.gap === null
                  ? "—"
                  : `${Math.max(0, r.gap).toFixed(2)} mm`}
              </b>
            </span>
            <span>
              冲突孔
              <b className={r.conflicts.size ? "bad" : ""}>
                {r.conflicts.size}
              </b>
            </span>
          </div>

          <button className="finishCanvasEdit" onClick={() => setState(null)}>
            <Icon id="check" size={14} />
            完成主画布编辑
          </button>
        </div>
      )}

      <Field
        label="禁孔安全间隙"
        scale={[0, 50, 0.1]}
        v={d.keepoutClearance ?? 0}
        change={(value) =>
          edit({
            ...d,
            keepoutClearance: Number.isFinite(value)
              ? clamp(value, 0, 10000)
              : value,
          })
        }
        begin={begin}
        end={end}
      />
      <small className="canvasNote">
        {state
          ? "正在中央主画布直接编辑；全局撤销、吸附、缩放和平移均可使用。"
          : "选择外边界或禁孔区域后，直接在中央主画布操作，不再打开弹窗。"}
      </small>
    </div>
  );
}
