import type { Html } from "@effect/ui/html";

/** Lucide icons (ISC licence), stroke paths on a 24x24 canvas. */
type Shape =
  | { readonly d: string }
  | { readonly rect: readonly [x: number, y: number, w: number, h: number, r: number] }
  | { readonly circle: readonly [cx: number, cy: number, r: number] };

const d = (...paths: string[]): Shape[] => paths.map((p) => ({ d: p }));

export const icons = {
  chevron: d("m9 18 6-6-6-6"),
  folder: d(
    "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
  ),
  file: d("M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z", "M14 2v4a2 2 0 0 0 2 2h4"),
  share: d(
    "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z",
    "M12 22V12",
    "m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7",
    "m7.5 4.27 9 5.15"
  ),
  globe: [{ circle: [12, 12, 10] }, ...d("M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20", "M2 12h20")],
  copy: [{ rect: [8, 8, 14, 14, 2] }, ...d("M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2")],
  external: d("M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"),
  refresh: d(
    "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
    "M21 3v5h-5",
    "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
    "M8 16H3v5"
  ),
  list: d("M3 12h.01", "M3 18h.01", "M3 6h.01", "M8 12h13", "M8 18h13", "M8 6h13"),
  columns: [{ rect: [3, 3, 18, 18, 2] }, ...d("M9 3v18", "M15 3v18")],
  warning: d("m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3", "M12 9v4", "M12 17h.01"),
  image: [{ rect: [3, 3, 18, 18, 2] }, { circle: [9, 9, 2] }, ...d("m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21")],
  video: [
    ...d("m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"),
    { rect: [2, 6, 14, 12, 2] },
  ],
  logout: d("m16 17 5-5-5-5", "M21 12H9", "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"),
  close: d("M18 6 6 18", "m6 6 12 12"),
  home: d(
    "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8",
    "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
  ),
  trash: d("M3 6h18", "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6", "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2"),
  eye: [
    ...d("M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"),
    { circle: [12, 12, 3] },
  ],
} satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof icons;

const shape = <M>(h: Html.H<M>, s: Shape) => {
  if ("d" in s) return h.path.attr("d", s.d);
  if ("rect" in s) {
    const [x, y, width, height, rx] = s.rect;
    return h.rect.attrs({ x: String(x), y: String(y), width: String(width), height: String(height), rx: String(rx) });
  }
  const [cx, cy, r] = s.circle;
  return h.circle.attrs({ cx: String(cx), cy: String(cy), r: String(r) });
};

export const Icon = <M>(h: Html.H<M>, name: IconName, className = "size-4") =>
  h.svg
    .class("shrink-0", className)
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .children(icons[name].map((s) => shape(h, s)));
