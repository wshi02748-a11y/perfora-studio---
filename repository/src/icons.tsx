import type { CSSProperties } from "react";
const paths: Record<string, string> = {
  undo: "M9 5 3 10l6 5M4 10h10a6 6 0 0 1 0 12",
  redo: "m15 5 6 5-6 5m5-5H10a6 6 0 0 0 0 12",
  ruler: "m3 7 4-4 14 14-4 4zM8 7 6 9m5 1-2 2m5 1-2 2",
  line: "M4 18 20 6",
  curve: "M2 19C5 3 17 23 22 4",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  folder: "M3 5h7l2 3h9v12H3z",
  save: "M3 3h15l3 3v15H3zM7 3v7h10V3M7 21v-7h10v7",
  target: "M12 2v4m0 12v4M2 12h4m12 0h4M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
  down: "M6 9l6 6 6-6",
  download: "M12 3v11m-4-4 4 4 4-4M4 15v5h16v-5",
  panel: "M3 5h18v14H3z",
  array: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z",
  gradient: "M3 17l14-14m-4 0h4v4M5 20h15",
  reset: "M4 10a8 8 0 1 1 1 8M4 4v6h6",
  pointer: "M5 3l14 10-7 1-3 7z",
  hand: "M6 11V7a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v8c0 4-2 6-6 6-3 0-4-1-6-4l-3-5q-1-3 2-2l2 3",
  fit: "M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6",
  minus: "M5 12h14",
  plus: "M5 12h14m-7-7v14",
  check: "m4 12 5 5L20 6",
  shield: "M12 2l8 4v6q-1 7-8 10-7-3-8-10V6z M8 12l3 3 5-6",
  file: "M5 3h9l5 5v13H5zM14 3v6h5",
  grid: "M3 8h18M3 16h18M8 3v18m8-18v18",
  eye: "M2 12q10-15 20 0-10 15-20 0z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  info: "M12 10v7m0-11v1 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  status: "M3 12h4l3-7 4 14 3-7h4",
  circle: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  gap: "M3 5v14m18-14v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3",
  density: "M5 7h14M5 12h14M5 17h14M8 5v4m8 1v4m-5 1v4",
  angle: "M5 19 19 5M5 19h14M5 19V5m4 10a6 6 0 0 1 6-6",
  shape: "M5 18 9 6l4 7 4-9 3 14z",
  random: "M4 7h3l10 10h3M4 17h3L17 7h3m-3-3 3 3-3 3m0 4 3 3-3 3",
  value: "M5 8h14M5 16h14M8 5v6m8 2v6",
  range: "M7 5a7 7 0 1 0 10 10M17 5v5h-5",
  layers: "m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
  lock: "M5 10h14v10H5zm3 0V7a4 4 0 0 1 8 0v3",
  close: "m5 5 14 14M19 5 5 19",
};
export function Icon({
  id,
  size = 17,
  style,
}: {
  id: string;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      style={style}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[id]} />
    </svg>
  );
}
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#edaa26" />
      {Array.from({ length: 16 }, (_, i) => {
        let x = i % 4,
          y = Math.floor(i / 4);
        return (
          <circle
            key={i}
            cx={10 + x * 6.6}
            cy={10 + y * 6.6}
            r={1.15 + ((x + 3 - y) / 6) * 1.75}
            fill="#261d0a"
          />
        );
      })}
    </svg>
  );
}
