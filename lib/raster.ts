/**
 * 极简软件光栅化器（无 DOM、无依赖，可在 Node 里跑）
 *
 * 只支持产品渲染需要的图元：圆角矩形、圆、椭圆、多边形、线段、圆环。
 * 渲染时按 2 倍超采样绘制，再盒式降采样，得到接近真实照片缩小后的边缘。
 */

import type { Prim, Role } from "./zooShapes";

export interface Canvas {
  w: number;
  h: number;
  /** RGBA，长度 w*h*4 */
  data: Uint8ClampedArray;
}

export type RGB = [number, number, number];

export interface Palette {
  body: RGB;
  body2: RGB;
  accent: RGB;
  dark: RGB;
  metal: RGB;
  light: RGB;
  screen: RGB;
}

export function createCanvas(w: number, h: number): Canvas {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

export function cloneCanvas(c: Canvas): Canvas {
  return { w: c.w, h: c.h, data: new Uint8ClampedArray(c.data) };
}

export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

export const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function shade(c: RGB, k: number): RGB {
  return [clamp255(c[0] * k), clamp255(c[1] * k), clamp255(c[2] * k)];
}

function put(c: Canvas, x: number, y: number, rgb: RGB, alpha = 1) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = (y * c.w + x) * 4;
  if (alpha >= 1) {
    c.data[i] = rgb[0];
    c.data[i + 1] = rgb[1];
    c.data[i + 2] = rgb[2];
    c.data[i + 3] = 255;
    return;
  }
  const a = alpha;
  c.data[i] = c.data[i] * (1 - a) + rgb[0] * a;
  c.data[i + 1] = c.data[i + 1] * (1 - a) + rgb[1] * a;
  c.data[i + 2] = c.data[i + 2] * (1 - a) + rgb[2] * a;
  c.data[i + 3] = 255;
}

export function fillAll(c: Canvas, rgb: RGB) {
  const { data } = c;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] = 255;
  }
}

/** 线性渐变背景：dir 0=垂直 1=水平 2=对角 */
export function fillGradient(c: Canvas, from: RGB, to: RGB, dir: 0 | 1 | 2 = 0) {
  const { w, h, data } = c;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = dir === 0 ? y / Math.max(1, h - 1) : dir === 1 ? x / Math.max(1, w - 1) : (x / w + y / h) / 2;
      const rgb = mix(from, to, t);
      const i = (y * w + x) * 4;
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
}

/** 径向亮斑（摄影棚柔光） */
export function vignette(c: Canvas, cx: number, cy: number, radius: number, strength: number) {
  const { w, h, data } = c;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx * (w - 1), y - cy * (h - 1)) / (radius * Math.max(w, h));
      const k = 1 + strength * Math.max(0, 1 - d * d);
      const i = (y * w + x) * 4;
      data[i] = clamp255(data[i] * k);
      data[i + 1] = clamp255(data[i + 1] * k);
      data[i + 2] = clamp255(data[i + 2] * k);
    }
  }
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function roleBase(role: Role, pal: Palette): RGB {
  switch (role) {
    case "body":
      return pal.body;
    case "body2":
      return pal.body2;
    case "accent":
      return pal.accent;
    case "dark":
      return pal.dark;
    case "metal":
      return pal.metal;
    case "light":
      return pal.light;
    case "screen":
      return pal.screen;
  }
}

/**
 * 在 box（像素坐标）内按单位坐标绘制图元。
 * light(u,v) 给出光照系数，模拟顶部主光 + 侧向补光。
 */
export function drawPrims(
  c: Canvas,
  prims: Prim[],
  box: Box,
  pal: Palette,
  light: (u: number, v: number) => number,
) {
  const unit = Math.min(box.w, box.h);
  for (const p of prims) {
    if (p.k === "line") {
      const x1 = box.x + p.x1 * box.w;
      const y1 = box.y + p.y1 * box.h;
      const x2 = box.x + p.x2 * box.w;
      const y2 = box.y + p.y2 * box.h;
      const rad = Math.max(0.6, (p.t * unit) / 2);
      const minX = Math.floor(Math.min(x1, x2) - rad - 1);
      const maxX = Math.ceil(Math.max(x1, x2) + rad + 1);
      const minY = Math.floor(Math.min(y1, y2) - rad - 1);
      const maxY = Math.ceil(Math.max(y1, y2) + rad + 1);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
          const d = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
          if (d > rad) continue;
          const u = (x - box.x) / box.w;
          const v = (y - box.y) / box.h;
          put(c, x, y, shade(roleBase(p.role, pal), light(u, v)));
        }
      }
      continue;
    }

    if (p.k === "ring") {
      const cx = box.x + p.cx * box.w;
      const cy = box.y + p.cy * box.h;
      const r = p.r * unit;
      const t = Math.max(1, p.t * unit);
      const base = roleBase(p.role, pal);
      for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
        for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
          const d = Math.hypot(x - cx, y - cy);
          if (d > r || d < r - t) continue;
          const u = (x - box.x) / box.w;
          const v = (y - box.y) / box.h;
          put(c, x, y, shade(base, light(u, v)));
        }
      }
      continue;
    }

    // 其余图元：先求像素包围盒，再做内外测试
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    if (p.k === "rrect") {
      minX = box.x + p.x * box.w;
      minY = box.y + p.y * box.h;
      maxX = minX + p.w * box.w;
      maxY = minY + p.h * box.h;
    } else if (p.k === "circle" || p.k === "ellipse") {
      const rx = p.k === "circle" ? p.r * box.w : p.rx * box.w;
      const ry = p.k === "circle" ? p.r * box.h : p.ry * box.h;
      minX = box.x + p.cx * box.w - rx;
      minY = box.y + p.cy * box.h - ry;
      maxX = box.x + p.cx * box.w + rx;
      maxY = box.y + p.cy * box.h + ry;
    } else {
      for (const [px, py] of p.pts) {
        const X = box.x + px * box.w;
        const Y = box.y + py * box.h;
        if (X < minX) minX = X;
        if (X > maxX) maxX = X;
        if (Y < minY) minY = Y;
        if (Y > maxY) maxY = Y;
      }
    }

    const base = roleBase(p.role, pal);
    const x0 = Math.max(0, Math.floor(minX));
    const y0 = Math.max(0, Math.floor(minY));
    const x1 = Math.min(c.w - 1, Math.ceil(maxX));
    const y1 = Math.min(c.h - 1, Math.ceil(maxY));

    if (p.k === "rrect") {
      const rx = box.x + p.x * box.w;
      const ry = box.y + p.y * box.h;
      const rw = p.w * box.w;
      const rh = p.h * box.h;
      const rad = Math.min(Math.min(rw, rh) / 2, p.r * unit);
      const cx = rx + rw / 2;
      const cy = ry + rh / 2;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = Math.max(Math.abs(x + 0.5 - cx) - (rw / 2 - rad), 0);
          const dy = Math.max(Math.abs(y + 0.5 - cy) - (rh / 2 - rad), 0);
          if (dx * dx + dy * dy > rad * rad) continue;
          const u = (x - box.x) / box.w;
          const v = (y - box.y) / box.h;
          put(c, x, y, shade(base, light(u, v)));
        }
      }
    } else if (p.k === "circle" || p.k === "ellipse") {
      const ecx = box.x + p.cx * box.w;
      const ecy = box.y + p.cy * box.h;
      const rx = p.k === "circle" ? p.r * box.w : p.rx * box.w;
      const ry = p.k === "circle" ? p.r * box.h : p.ry * box.h;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5 - ecx) / Math.max(0.5, rx);
          const dy = (y + 0.5 - ecy) / Math.max(0.5, ry);
          if (dx * dx + dy * dy > 1) continue;
          const u = (x - box.x) / box.w;
          const v = (y - box.y) / box.h;
          // 球面高光：左侧偏上更亮
          const k = light(u, v) * (0.94 + 0.16 * Math.max(0, 1 - Math.hypot(dx + 0.25, dy + 0.3)));
          put(c, x, y, shade(base, k));
        }
      }
    } else if (p.k === "poly") {
      const pts = p.pts.map(([px, py]) => [box.x + px * box.w, box.y + py * box.h] as [number, number]);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!pointInPoly(x + 0.5, y + 0.5, pts)) continue;
          const u = (x - box.x) / box.w;
          const v = (y - box.y) / box.h;
          put(c, x, y, shade(base, light(u, v)));
        }
      }
    }
  }
}

function pointInPoly(x: number, y: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

/** 产品投影：椭圆柔和阴影 */
export function softShadow(c: Canvas, cx: number, cy: number, rx: number, ry: number, strength: number) {
  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(c.w - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(c.h - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const a = strength * Math.pow(1 - d2, 1.6);
      put(c, x, y, [0, 0, 0], a);
    }
  }
}

/** 双线性降采样（超采样抗锯齿） */
export function downsample(c: Canvas, outW: number, outH: number): Canvas {
  const out = createCanvas(outW, outH);
  const sx = c.w / outW;
  const sy = c.h / outH;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      const x0 = Math.floor(x * sx);
      const x1 = Math.min(c.w, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
      const y0 = Math.floor(y * sy);
      const y1 = Math.min(c.h, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * c.w + xx) * 4;
          r += c.data[i];
          g += c.data[i + 1];
          b += c.data[i + 2];
          n++;
        }
      }
      const i = (y * outW + x) * 4;
      out.data[i] = r / Math.max(1, n);
      out.data[i + 1] = g / Math.max(1, n);
      out.data[i + 2] = b / Math.max(1, n);
      out.data[i + 3] = 255;
    }
  }
  return out;
}

/**
 * 原始像素的面积平均重采样（任意比例）
 *
 * 用于把"高分辨率渲染图"降到分析网格，等价于浏览器 drawImage 的缩小行为，
 * 也就是真实照片进入特征提取器前经历的那一步。
 */
export function resampleRaw(
  data: Uint8ClampedArray | Uint8Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Uint8ClampedArray {
  if (sw === dw && sh === dh) return new Uint8ClampedArray(data);
  const out = new Uint8ClampedArray(dw * dh * 4);
  const fx = sw / dw;
  const fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * fy;
    const y1 = Math.min(sh, y0 + fy);
    for (let x = 0; x < dw; x++) {
      const x0 = x * fx;
      const x1 = Math.min(sw, x0 + fx);
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        if (wy <= 0) continue;
        const row = sy * sw;
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const i = (row + sx) * 4;
          r += data[i] * w;
          g += data[i + 1] * w;
          b += data[i + 2] * w;
          n += w;
        }
      }
      const o = (y * dw + x) * 4;
      const k = n > 0 ? 1 / n : 0;
      out[o] = r * k;
      out[o + 1] = g * k;
      out[o + 2] = b * k;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** 3×3 盒式模糊（模拟景深与压缩） */
export function blur3(c: Canvas): Canvas {
  const out = createCanvas(c.w, c.h);
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= c.w || yy >= c.h) continue;
          const i = (yy * c.w + xx) * 4;
          r += c.data[i];
          g += c.data[i + 1];
          b += c.data[i + 2];
          n++;
        }
      }
      const i = (y * c.w + x) * 4;
      out.data[i] = r / n;
      out.data[i + 1] = g / n;
      out.data[i + 2] = b / n;
      out.data[i + 3] = 255;
    }
  }
  return out;
}

/** 采样噪声（传感器噪点） */
export function addNoise(c: Canvas, rng: () => number, amount: number) {
  const { data } = c;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rng() - 0.5) * 2 * amount;
    data[i] = clamp255(data[i] + n);
    data[i + 1] = clamp255(data[i + 1] + n);
    data[i + 2] = clamp255(data[i + 2] + n);
  }
}

/** 轻微旋转（绕画布中心，最近邻采样） */
export function rotate(c: Canvas, deg: number): Canvas {
  if (Math.abs(deg) < 0.001) return c;
  const out = createCanvas(c.w, c.h);
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = (c.w - 1) / 2;
  const cy = (c.h - 1) / 2;
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const sx = Math.round(cx + dx * cos + dy * sin);
      const sy = Math.round(cy - dx * sin + dy * cos);
      const i = (y * c.w + x) * 4;
      if (sx < 0 || sy < 0 || sx >= c.w || sy >= c.h) {
        const edge = (Math.min(c.h - 1, Math.max(0, y)) * c.w + Math.min(c.w - 1, Math.max(0, x))) * 4;
        out.data[i] = c.data[edge];
        out.data[i + 1] = c.data[edge + 1];
        out.data[i + 2] = c.data[edge + 2];
      } else {
        const s = (sy * c.w + sx) * 4;
        out.data[i] = c.data[s];
        out.data[i + 1] = c.data[s + 1];
        out.data[i + 2] = c.data[s + 2];
      }
      out.data[i + 3] = 255;
    }
  }
  return out;
}
