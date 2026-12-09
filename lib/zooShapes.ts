/**
 * 形态原型的参数化几何描述（供程序化成像使用）
 *
 * 坐标系：单位盒 x∈[0,1]、y∈[0,1]，y 向下，宽高比由产品的 aspect 决定。
 * 每个原型返回一组图元（圆角矩形 / 圆 / 椭圆 / 多边形 / 线段 / 圆环），
 * raster.ts 把它们渲染成位图，synth.ts 再叠加背景、光照、阴影与退化。
 *
 * 这套描述既不是真实 CAD，也不追求照片级拟真：它的目标是让 100 个品类的
 * **轮廓、比例、屏幕占比、镜头/表带/把手等结构特征** 与真实产品一致，
 * 从而训练出对几何特征敏感的轻量分类器。
 */

import type { ArchetypeId, Trait, ZooProduct } from "./zoo";

export type Role = "body" | "body2" | "accent" | "dark" | "screen" | "metal" | "light";

export type Prim =
  | { k: "rrect"; x: number; y: number; w: number; h: number; r: number; role: Role }
  | { k: "circle"; cx: number; cy: number; r: number; role: Role }
  | { k: "ellipse"; cx: number; cy: number; rx: number; ry: number; role: Role }
  | { k: "poly"; pts: [number, number][]; role: Role }
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; t: number; role: Role }
  | { k: "ring"; cx: number; cy: number; r: number; t: number; role: Role };

const R = (x: number, y: number, w: number, h: number, r: number, role: Role): Prim => ({ k: "rrect", x, y, w, h, r, role });
const C = (cx: number, cy: number, r: number, role: Role): Prim => ({ k: "circle", cx, cy, r, role });
const E = (cx: number, cy: number, rx: number, ry: number, role: Role): Prim => ({ k: "ellipse", cx, cy, rx, ry, role });
const P = (pts: [number, number][], role: Role): Prim => ({ k: "poly", pts, role });
const L = (x1: number, y1: number, x2: number, y2: number, t: number, role: Role): Prim => ({ k: "line", x1, y1, x2, y2, t, role });
const G = (cx: number, cy: number, r: number, t: number, role: Role): Prim => ({ k: "ring", cx, cy, r, t, role });

const has = (p: ZooProduct, t: Trait) => p.traits.includes(t);

/** 一组横向格栅线（散热孔 / 网罩） */
function grid(y0: number, y1: number, n: number, x0: number, x1: number, t: number, role: Role): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * i) / Math.max(1, n - 1);
    out.push(L(x0, y, x1, y, t, role));
  }
  return out;
}

function keys(x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, role: Role): Prim[] {
  const out: Prim[] = [];
  const gw = (x1 - x0) / cols;
  const gh = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push(R(x0 + c * gw + gw * 0.12, y0 + r * gh + gh * 0.16, gw * 0.76, gh * 0.66, Math.min(gw, gh) * 0.16, role));
    }
  }
  return out;
}

const DRAW: Record<ArchetypeId, (p: ZooProduct) => Prim[]> = {
  slate: (p) => {
    const out: Prim[] = [R(0.03, 0, 0.94, 1, 0.11, "body")];
    if (has(p, "screen")) out.push(R(0.075, 0.026, 0.85, 0.905, 0.075, "screen"));
    else out.push(R(0.12, 0.08, 0.76, 0.84, 0.05, "body2"));
    if (has(p, "lens")) out.push(C(0.5, 0.105, 0.036, "dark"), C(0.4, 0.1, 0.022, "metal"), C(0.6, 0.1, 0.022, "metal"));
    if (has(p, "grips")) {
      out.push(R(-0.06, 0.18, 0.16, 0.6, 0.06, "accent"), R(0.9, 0.18, 0.16, 0.6, 0.06, "accent"));
    }
    if (has(p, "grill")) out.push(...grid(0.2, 0.5, 6, 0.15, 0.85, 0.008, "dark"));
    out.push(L(1.0, 0.22, 1.0, 0.34, 0.018, "metal"), L(-0.005, 0.3, -0.005, 0.42, 0.018, "metal"));
    return out;
  },

  fold: (p) => [
    R(0.01, 0.01, 0.98, 0.98, 0.05, "body"),
    R(0.04, 0.05, 0.44, 0.9, 0.02, "screen"),
    R(0.52, 0.05, 0.44, 0.9, 0.02, "screen"),
    L(0.5, 0.04, 0.5, 0.96, 0.014, "dark"),
    R(0.455, 0.32, 0.09, 0.36, 0.03, "metal"),
    ...(has(p, "screen") ? [C(0.5, 0.12, 0.012, "light")] : []),
  ],

  "buds-case": (p) => [
    R(0.04, 0.14, 0.92, 0.72, 0.3, "body"),
    R(0.05, 0.16, 0.9, 0.34, 0.28, "body2"),
    L(0.06, 0.5, 0.94, 0.5, 0.012, "dark"),
    E(0.33, 0.32, 0.1, 0.13, "light"),
    E(0.67, 0.32, 0.1, 0.13, "light"),
    C(0.5, 0.62, 0.028, has(p, "lens") ? "accent" : "metal"),
    R(0.44, 0.82, 0.12, 0.02, 0.01, "dark"),
  ],

  "buds-pair": (p) => [
    E(0.27, 0.44, 0.11, 0.14, "body"),
    R(0.235, 0.52, 0.07, 0.26, 0.035, "body2"),
    E(0.73, 0.44, 0.11, 0.14, "body"),
    R(0.695, 0.52, 0.07, 0.26, 0.035, "body2"),
    L(0.33, 0.7, 0.5, 0.92, 0.02, "dark"),
    L(0.67, 0.7, 0.5, 0.92, 0.02, "dark"),
    L(0.5, 0.92, 0.5, 1, 0.03, "metal"),
  ],

  headband: (p) => [
    R(0.12, 0.0, 0.76, 0.17, 0.085, "body"),
    R(0.09, 0.1, 0.08, 0.28, 0.03, "metal"),
    R(0.83, 0.1, 0.08, 0.28, 0.03, "metal"),
    E(0.17, 0.62, 0.16, 0.24, "body2"),
    E(0.83, 0.62, 0.16, 0.24, "body2"),
    E(0.17, 0.62, 0.1, 0.17, "accent"),
    E(0.83, 0.62, 0.1, 0.17, "accent"),
    ...(has(p, "cuff") ? [R(0.32, 0.03, 0.36, 0.1, 0.04, "light")] : []),
  ],

  neckband: (p) => [
    R(0.06, 0.1, 0.09, 0.5, 0.045, "body"),
    R(0.85, 0.1, 0.09, 0.5, 0.045, "body"),
    R(0.06, 0.5, 0.88, 0.12, 0.06, "body"),
    C(0.1, 0.12, 0.08, "body2"),
    C(0.9, 0.12, 0.08, "body2"),
    L(0.1, 0.16, 0.34, 0.62, 0.018, "dark"),
    L(0.9, 0.16, 0.66, 0.62, 0.018, "dark"),
  ],

  cylinder: (p) => [
    R(0.08, 0.04, 0.84, 0.92, 0.4, "body"),
    E(0.5, 0.075, 0.42, 0.05, "body2"),
    ...grid(0.22, 0.82, 9, 0.14, 0.86, 0.008, has(p, "grill") ? "dark" : "body2"),
    ...(has(p, "screen") ? [R(0.26, 0.16, 0.48, 0.2, 0.06, "screen")] : []),
    R(0.18, 0.885, 0.64, 0.06, 0.03, "dark"),
  ],

  bar: (p) => {
    const out: Prim[] = [R(0, 0.22, 1, 0.56, 0.14, "body")];
    if (has(p, "keys")) out.push(...keys(0.04, 0.28, 0.96, 0.72, 16, 4, "body2"));
    if (has(p, "grill")) out.push(...grid(0.3, 0.7, 8, 0.05, 0.95, 0.007, "dark"));
    if (has(p, "antenna")) out.push(L(0.15, 0.24, 0.08, 0.0, 0.022, "dark"), L(0.85, 0.24, 0.92, 0.0, 0.022, "dark"));
    out.push(R(0.86, 0.34, 0.1, 0.32, 0.03, "dark"));
    return out;
  },

  "watch-round": (p) => {
    const rr = has(p, "slim") ? 0.2 : 0.27;
    return [
      R(0.34, 0.0, 0.32, 1, 0.1, "body2"),
      C(0.5, 0.5, rr, "body"),
      C(0.5, 0.5, rr * 0.78, "screen"),
      C(0.5, 0.5, rr * 0.62, "dark"),
      R(0.5 + rr * 0.96, 0.44, 0.06, 0.12, 0.02, "metal"),
      ...(has(p, "strap") ? [R(0.33, 0.02, 0.34, 0.1, 0.02, "dark"), R(0.33, 0.88, 0.34, 0.1, 0.02, "dark")] : []),
    ];
  },

  "watch-square": (p) => [
    R(0.32, 0.0, 0.36, 1, 0.08, "body2"),
    R(0.22, 0.27, 0.56, 0.46, 0.13, "body"),
    R(0.255, 0.305, 0.49, 0.4, 0.09, "screen"),
    R(0.76, 0.42, 0.05, 0.14, 0.02, "metal"),
    ...(has(p, "lens") ? [C(0.5, 0.5, 0.03, "dark")] : []),
  ],

  ring: () => [G(0.5, 0.5, 0.36, 0.16, "metal"), G(0.5, 0.5, 0.36, 0.05, "dark")],

  goggles: (p) => [
    R(0.02, 0.16, 0.96, 0.62, 0.26, "body"),
    R(0.07, 0.22, 0.86, 0.5, 0.22, "dark"),
    R(0.12, 0.28, 0.34, 0.32, 0.14, "screen"),
    R(0.54, 0.28, 0.34, 0.32, 0.14, "screen"),
    ...(has(p, "strap")
      ? [L(0.02, 0.34, -0.06, 0.3, 0.06, "accent"), L(0.98, 0.34, 1.06, 0.3, 0.06, "accent")]
      : [R(0.3, 0.78, 0.4, 0.1, 0.03, "body2")]),
  ],

  glasses: () => [
    R(0.04, 0.3, 0.34, 0.34, 0.06, "dark"),
    R(0.42, 0.3, 0.32, 0.34, 0.06, "dark"),
    L(0.38, 0.42, 0.42, 0.42, 0.03, "metal"),
    L(0.04, 0.36, -0.04, 0.3, 0.025, "metal"),
    L(0.74, 0.36, 0.82, 0.3, 0.025, "metal"),
    R(0.1, 0.34, 0.22, 0.26, 0.04, "screen"),
    R(0.46, 0.34, 0.24, 0.26, 0.04, "screen"),
  ],

  clamshell: (p) => [
    R(0.05, 0.0, 0.9, 0.6, 0.035, "body"),
    R(0.08, 0.03, 0.84, 0.53, 0.02, "screen"),
    R(0.0, 0.62, 1, 0.38, 0.04, "body2"),
    L(0.0, 0.62, 1, 0.62, 0.02, "metal"),
    ...(has(p, "keys") ? keys(0.08, 0.68, 0.92, 0.92, 14, 3, "dark") : []),
    ...(has(p, "grill") ? [...grid(0.66, 0.78, 5, 0.86, 0.98, 0.006, "dark")] : []),
  ],

  tower: (p) => [
    R(0.05, 0.0, 0.9, 1, 0.035, "body"),
    R(0.1, 0.04, 0.8, 0.9, 0.02, "body2"),
    ...grid(0.1, 0.52, 10, 0.14, 0.86, 0.008, "dark"),
    C(0.5, 0.62, 0.05, "accent"),
    ...(has(p, "grill") ? [R(0.14, 0.7, 0.72, 0.22, 0.02, "dark")] : []),
  ],

  minibox: (p) => {
    const out: Prim[] = [R(0, 0.24, 1, 0.52, 0.09, "body")];
    if (has(p, "screen")) out.push(R(0.1, 0.32, 0.42, 0.36, 0.04, "screen"));
    if (has(p, "lens")) out.push(C(0.28, 0.5, 0.1, "dark"), C(0.28, 0.5, 0.055, "metal"));
    if (has(p, "pins")) out.push(R(0.22, 0.1, 0.1, 0.16, 0.02, "metal"), R(0.68, 0.1, 0.1, 0.16, 0.02, "metal"));
    if (has(p, "handle")) out.push(L(0.1, 0.2, 0.1, 0.05, 0.03, "dark"), L(0.9, 0.2, 0.9, 0.05, 0.03, "dark"), L(0.1, 0.06, 0.9, 0.06, 0.03, "dark"));
    out.push(...grid(0.34, 0.66, 4, 0.62, 0.94, 0.01, "dark"));
    out.push(R(0.04, 0.74, 0.92, 0.02, 0.01, "accent"));
    return out;
  },

  panel: (p) => [
    R(0.0, 0.02, 1, 0.64, 0.02, "body"),
    R(0.02, 0.04, 0.96, 0.6, 0.01, "screen"),
    R(0.46, 0.66, 0.08, 0.2, 0.02, "metal"),
    R(0.3, 0.86, 0.4, 0.05, 0.02, "metal"),
    ...(has(p, "keys") ? keys(0.06, 0.7, 0.94, 0.82, 12, 1, "dark") : []),
  ],

  mouse: (p) => [
    E(0.5, 0.46, 0.28, 0.44, "body"),
    L(0.5, 0.06, 0.5, 0.3, 0.012, "dark"),
    R(0.46, 0.14, 0.08, 0.12, 0.04, "accent"),
    E(0.5, 0.72, 0.2, 0.16, "body2"),
    ...(has(p, "lens") ? [C(0.5, 0.6, 0.03, "screen")] : []),
  ],

  camera: (p) => [
    R(0.02, 0.12, 0.96, 0.84, 0.1, "body"),
    R(0.2, 0.02, 0.34, 0.14, 0.05, "body2"),
    C(0.47, 0.54, 0.27, "body2"),
    C(0.47, 0.54, 0.21, "dark"),
    G(0.47, 0.54, 0.16, 0.03, "metal"),
    C(0.47, 0.54, 0.09, "screen"),
    R(0.76, 0.16, 0.18, 0.16, 0.04, "dark"),
    R(0.06, 0.2, 0.14, 0.5, 0.05, "body2"),
  ],

  drone: () => [
    E(0.5, 0.5, 0.16, 0.14, "body"),
    L(0.44, 0.46, 0.18, 0.24, 0.03, "body2"),
    L(0.56, 0.46, 0.82, 0.24, 0.03, "body2"),
    L(0.44, 0.54, 0.18, 0.76, 0.03, "body2"),
    L(0.56, 0.54, 0.82, 0.76, 0.03, "body2"),
    E(0.15, 0.2, 0.15, 0.05, "metal"),
    E(0.85, 0.2, 0.15, 0.05, "metal"),
    E(0.15, 0.8, 0.15, 0.05, "metal"),
    E(0.85, 0.8, 0.15, 0.05, "metal"),
    C(0.15, 0.2, 0.04, "dark"),
    C(0.85, 0.2, 0.04, "dark"),
    C(0.15, 0.8, 0.04, "dark"),
    C(0.85, 0.8, 0.04, "dark"),
    C(0.5, 0.68, 0.09, "dark"),
    C(0.5, 0.68, 0.045, "screen"),
  ],

  gimbal: (p) => [
    R(0.36, 0.44, 0.28, 0.56, 0.12, "body"),
    R(0.42, 0.36, 0.16, 0.12, 0.04, "metal"),
    R(0.22, 0.16, 0.56, 0.24, 0.06, "body2"),
    C(0.5, 0.28, 0.15, "dark"),
    C(0.5, 0.28, 0.09, "screen"),
    R(0.44, 0.52, 0.12, 0.06, 0.02, "accent"),
    ...(has(p, "lens") ? [C(0.5, 0.28, 0.045, "light")] : []),
  ],

  projector: (p) => [
    R(0.02, 0.2, 0.96, 0.6, 0.12, "body"),
    C(0.24, 0.5, 0.15, "body2"),
    C(0.24, 0.5, 0.11, "dark"),
    C(0.24, 0.5, 0.07, "screen"),
    ...(has(p, "lens") ? [C(0.24, 0.5, 0.03, "light")] : []),
    ...grid(0.3, 0.7, 6, 0.5, 0.94, 0.01, "dark"),
    C(0.9, 0.72, 0.03, "accent"),
  ],

  puck: (p) => [
    R(0.03, 0.12, 0.94, 0.76, 0.34, "body"),
    R(0.1, 0.18, 0.8, 0.64, 0.3, "body2"),
    ...(has(p, "lens") ? [C(0.5, 0.5, 0.2, "dark"), C(0.5, 0.5, 0.1, "screen")] : []),
    ...(has(p, "screen") ? [R(0.3, 0.36, 0.4, 0.24, 0.05, "screen")] : []),
    C(0.5, 0.5, 0.045, "accent"),
    ...(has(p, "cuff") ? [R(0.16, 0.42, 0.68, 0.16, 0.08, "dark")] : []),
  ],

  pot: (p) => [
    R(0.06, 0.16, 0.88, 0.82, 0.18, "body"),
    R(0.02, 0.08, 0.96, 0.16, 0.07, "body2"),
    R(0.3, 0.06, 0.4, 0.06, 0.03, "metal"),
    R(0.16, 0.8, 0.68, 0.1, 0.04, "dark"),
    R(0.24, 0.34, 0.52, 0.34, 0.06, "body2"),
    ...(has(p, "lens") ? [C(0.5, 0.5, 0.08, "screen")] : []),
    L(0.02, 0.4, 0.02, 0.7, 0.05, "accent"),
    L(0.98, 0.4, 0.98, 0.7, 0.05, "accent"),
  ],

  kettle: () => [
    P([[0.2, 0.1], [0.8, 0.1], [0.86, 0.95], [0.14, 0.95]], "body"),
    R(0.16, 0.02, 0.68, 0.12, 0.05, "body2"),
    R(0.82, 0.12, 0.14, 0.08, 0.03, "dark"),
    P([[0.12, 0.24], [0.02, 0.2], [0.03, 0.4], [0.13, 0.42]], "body2"),
    G(0.12, 0.5, 0.14, 0.05, "accent"),
    R(0.3, 0.8, 0.4, 0.03, 0.01, "metal"),
  ],

  oven: (p) => [
    R(0, 0.06, 1, 0.92, 0.05, "body"),
    R(0.05, 0.3, 0.9, 0.6, 0.03, "dark"),
    R(0.08, 0.34, 0.84, 0.5, 0.02, has(p, "lens") ? "screen" : "body2"),
    L(0.1, 0.26, 0.9, 0.26, 0.03, "metal"),
    R(0.08, 0.1, 0.28, 0.14, 0.02, "dark"),
    C(0.6, 0.17, 0.025, "accent"),
    C(0.7, 0.17, 0.025, "metal"),
    C(0.8, 0.17, 0.025, "metal"),
  ],

  fan: (p) => [
    C(0.5, 0.28, 0.28, "body2"),
    C(0.5, 0.28, 0.24, "body"),
    ...grid(0.14, 0.42, 6, 0.28, 0.72, 0.006, "dark"),
    ...(has(p, "grill") ? [C(0.5, 0.28, 0.1, "metal")] : []),
    R(0.46, 0.5, 0.08, 0.4, 0.03, "metal"),
    E(0.5, 0.93, 0.26, 0.06, "body2"),
  ],

  robotvac: () => [
    C(0.5, 0.56, 0.4, "body"),
    C(0.5, 0.56, 0.34, "body2"),
    R(0.42, 0.3, 0.16, 0.12, 0.05, "dark"),
    C(0.5, 0.36, 0.05, "screen"),
    G(0.5, 0.56, 0.4, 0.03, "metal"),
    R(0.16, 0.7, 0.1, 0.08, 0.02, "accent"),
  ],

  bulb: () => [
    C(0.5, 0.3, 0.3, "light"),
    P([[0.3, 0.5], [0.7, 0.5], [0.64, 0.72], [0.36, 0.72]], "body2"),
    R(0.36, 0.7, 0.28, 0.26, 0.04, "metal"),
    ...grid(0.74, 0.92, 4, 0.36, 0.64, 0.008, "dark"),
  ],

  lockbody: (p) => [
    R(0.2, 0.0, 0.6, 1, 0.12, "body"),
    R(0.28, 0.06, 0.44, 0.28, 0.05, "screen"),
    G(0.5, 0.52, 0.1, 0.02, "metal"),
    C(0.5, 0.52, 0.07, "dark"),
    R(0.0, 0.66, 1, 0.08, 0.03, "metal"),
    ...(has(p, "lens") ? [C(0.5, 0.2, 0.03, "light")] : []),
  ],

  stick: (p) => [
    R(0.26, 0.14, 0.48, 0.86, 0.2, "body"),
    R(0.2, 0.02, 0.6, 0.14, 0.06, "body2"),
    R(0.34, 0.2, 0.32, 0.1, 0.04, "accent"),
    ...(has(p, "screen") ? [R(0.3, 0.34, 0.4, 0.14, 0.03, "screen")] : []),
    R(0.26, 0.9, 0.48, 0.1, 0.04, "dark"),
  ],

  gun: (p) => [
    C(0.3, 0.3, 0.26, "body"),
    R(0.3, 0.26, 0.6, 0.16, 0.06, "body"),
    C(0.3, 0.3, 0.2, "body2"),
    C(0.3, 0.3, 0.13, "dark"),
    R(0.42, 0.38, 0.22, 0.58, 0.09, "body"),
    R(0.44, 0.84, 0.2, 0.16, 0.04, "dark"),
    R(0.6, 0.32, 0.12, 0.06, 0.02, "accent"),
    ...(has(p, "screen") ? [C(0.3, 0.3, 0.06, "screen")] : []),
  ],

  "handle-body": (p) => [
    R(0.3, 0.26, 0.4, 0.74, 0.16, "body"),
    R(0.12, 0.0, 0.76, 0.3, 0.12, "body2"),
    C(0.3, 0.15, 0.1, "metal"),
    C(0.5, 0.13, 0.1, "metal"),
    C(0.7, 0.15, 0.1, "metal"),
    R(0.4, 0.36, 0.2, 0.1, 0.03, "accent"),
    ...(has(p, "screen") ? [R(0.36, 0.5, 0.28, 0.12, 0.03, "screen")] : []),
  ],

  scooter: (p) => [
    R(0.04, 0.62, 0.86, 0.13, 0.05, "body"),
    R(0.78, 0.1, 0.07, 0.56, 0.03, "metal"),
    R(0.62, 0.06, 0.32, 0.07, 0.03, "body2"),
    ...(has(p, "wheels")
      ? [C(0.14, 0.86, 0.14, "dark"), C(0.86, 0.86, 0.14, "dark")]
      : [C(0.12, 0.82, 0.12, "dark"), C(0.82, 0.82, 0.12, "dark")]),
    R(0.3, 0.66, 0.4, 0.04, 0.02, "accent"),
  ],
};

export function drawArchetype(p: ZooProduct): Prim[] {
  return DRAW[p.archetype](p);
}

/** 该原型是否有大面积屏幕（用于训练时决定屏幕亮度风格） */
export function hasScreen(p: ZooProduct): boolean {
  return has(p, "screen") || ["panel", "clamshell", "slate", "fold", "watch-round", "watch-square", "bar", "projector", "oven"].includes(p.archetype);
}
