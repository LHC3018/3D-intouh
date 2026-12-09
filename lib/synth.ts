/**
 * 合成样本生成器
 *
 * 给定产品与随机种子，渲染一张"像产品图的照片"：
 * 背景（棚拍白 / 暗场 / 彩色渐变 / 平灰）、产品姿态与缩放、主光与补光、
 * 接触阴影、传感器噪点、轻微失焦与旋转。
 *
 * 之所以用合成数据：100 个品类不可能靠人工拍摄凑齐训练集，而 18+12 维特征
 * 只描述轮廓与光度统计，程序化渲染足以覆盖这些分布的合理范围。
 */

import type { ZooProduct } from "./zoo";
import { drawArchetype } from "./zooShapes.ts";
import {
  addNoise,
  blur3,
  clamp255,
  createCanvas,
  downsample,
  drawPrims,
  fillAll,
  fillGradient,
  hexToRgb,
  mix,
  resampleRaw,
  rotate,
  shade,
  softShadow,
  vignette,
  type Canvas,
  type Palette,
  type RGB,
} from "./raster.ts";

export type SynthStyle = "studio" | "dark" | "gradient" | "flat";
export const SYNTH_STYLES: SynthStyle[] = ["studio", "dark", "gradient", "flat"];

/** 可复现的伪随机数（mulberry32） */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = (rng: () => number, lo: number, hi: number) => lo + rng() * (hi - lo);

function luma(c: RGB): number {
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
}

/**
 * 机身色若与背景过近，就人为拉开对比。
 * 真实拍摄不会把"深灰产品放在纯黑背景上"直接出图——要么换背景，要么补轮廓光；
 * 这里等价地做两件事：暗场里把过深的机身提亮（模拟轮廓光），再按亮度比缩放。
 */
function separate(base: RGB, bgLum: number): RGB {
  let out = base;
  let l = luma(out);
  if (bgLum < 0.3 && l < 0.34) {
    out = mix(out, [236, 240, 245], 0.42);
    l = luma(out);
  }
  if (Math.abs(l - bgLum) >= 0.2) return out;
  const targetLum = l >= bgLum ? Math.max(0.04, bgLum - 0.26) : Math.min(0.96, bgLum + 0.26);
  const k = targetLum / Math.max(0.03, l);
  return [clamp255(out[0] * k), clamp255(out[1] * k), clamp255(out[2] * k)];
}

function buildPalette(prod: ZooProduct, rng: () => number, darkScene: boolean, bgLum: number): Palette {
  const body = hexToRgb(prod.body);
  const accent = hexToRgb(prod.accent);
  const gain = rand(rng, 0.86, 1.08);
  const base: RGB = separate([clamp255(body[0] * gain), clamp255(body[1] * gain), clamp255(body[2] * gain)], bgLum);
  const white: RGB = [246, 248, 251];
  const black: RGB = [16, 19, 24];
  const body2 = rng() < 0.5 ? mix(base, white, 0.16) : mix(base, black, 0.18);
  const screenOn = rng() < (darkScene ? 0.28 : 0.4);
  const screen: RGB = screenOn
    ? [rand(rng, 130, 220), rand(rng, 160, 235), 245]
    : [rand(rng, 14, 34), rand(rng, 18, 40), rand(rng, 26, 52)];
  return {
    body: base,
    body2,
    accent: mix(accent, base, 0.1),
    dark: mix(base, black, 0.72),
    metal: [rand(rng, 168, 208), rand(rng, 174, 212), rand(rng, 182, 220)],
    light: [244, 246, 249],
    screen,
  };
}

function background(c: Canvas, style: SynthStyle, rng: () => number): { lum: number } {
  if (style === "studio") {
    const g0 = rand(rng, 232, 248);
    fillGradient(c, [g0, g0 + 2, g0 + 5], [g0 - 14, g0 - 12, g0 - 8], 0);
    vignette(c, 0.5, 0.42, 0.75, 0.12);
    return { lum: g0 / 255 };
  }
  if (style === "dark") {
    const g0 = rand(rng, 8, 26);
    fillGradient(c, [g0, g0 + 4, g0 + 10], [g0 + 18, g0 + 22, g0 + 30], 2);
    vignette(c, 0.5, 0.45, 0.8, 0.3);
    return { lum: (g0 + 10) / 255 };
  }
  if (style === "gradient") {
    const hue = Math.floor(rand(rng, 0, 360));
    const a = hslToRgb(hue / 360, rand(rng, 0.25, 0.5), rand(rng, 0.28, 0.5));
    const b = hslToRgb(((hue + 40) % 360) / 360, rand(rng, 0.3, 0.6), rand(rng, 0.14, 0.34));
    fillGradient(c, a, b, rng() < 0.5 ? 0 : 2);
    return { lum: (a[0] + a[1] + a[2]) / 765 };
  }
  const g = Math.floor(rand(rng, 120, 210));
  fillAll(c, [g, g + 1, g + 3]);
  vignette(c, 0.5, 0.5, 0.9, 0.1);
  return { lum: g / 255 };
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return clamp255(255 * (l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))));
  };
  return [f(0), f(8), f(4)];
}

export interface SynthSample {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  style: SynthStyle;
  /** 产品在画面中的最大边长占比 */
  scale: number;
}

/**
 * 渲染一个样本。输出尺寸固定为 size×size（默认 96），
 * 与 visionFeatures.analyzePixels 的分析网格一致，避免二次缩放失真。
 */
export function synthProduct(prod: ZooProduct, seed: number, style: SynthStyle, size = 96): SynthSample {
  const rng = mulberry32(seed);
  const SS = 2;
  const canvas = createCanvas(size * SS, size * SS);
  const darkScene = style === "dark";
  const { lum: bgLum } = background(canvas, style, rng);
  const pal = buildPalette(prod, rng, darkScene, bgLum);

  // 姿态：产品占画面 44%~78%，中心略偏
  const scale = rand(rng, 0.44, 0.78);
  const aspect = prod.aspect * rand(rng, 0.94, 1.06);
  const maxSide = scale * canvas.w;
  const boxW = aspect >= 1 ? maxSide : maxSide * aspect;
  const boxH = aspect >= 1 ? maxSide / aspect : maxSide;
  const cx = canvas.w * (0.5 + rand(rng, -0.035, 0.035));
  const cy = canvas.h * (0.5 + rand(rng, -0.03, 0.03));
  const box = { x: cx - boxW / 2, y: cy - boxH / 2, w: boxW, h: boxH };

  // 接触阴影
  // 阴影强度按场景亮度调整：白底上过重的接触阴影会被分割当成主体的一部分，
  // 把外接框横向拉宽、宽高比失真（这曾让手机被判成接近方形）。
  const shadow = darkScene ? 0.3 : style === "studio" ? 0.09 : 0.12;
  softShadow(canvas, cx, cy + boxH * 0.44, boxW * 0.48, boxH * 0.14, shadow);

  const lightDir = rand(rng, -0.35, 0.35);
  const light = (u: number, v: number) => {
    const k = 0.95 + 0.13 * (1 - v) + 0.07 * (1 - u) + lightDir * (u - 0.5) * 0.18;
    return Math.max(0.72, Math.min(1.2, k));
  };

  drawPrims(canvas, drawArchetype(prod), box, pal, light);

  let img = rotate(canvas, rand(rng, -7, 7));
  img = downsample(img, size, size);
  if (rng() < 0.45) img = blur3(img);
  addNoise(img, rng, rand(rng, 1.5, 7));

  return { data: img.data, w: size, h: size, style, scale };
}

/**
 * 渲染一个"真实管线"样本：先按 renderSize 出图（模拟用户照片有多少像素），
 * 再等比降到分析网格 grid —— 与浏览器端 extractFeatures 的缩小行为一致。
 *
 * 训练集若只用 grid 原生尺寸渲染，模型的边缘/纹理统计会锁死在"2× 超采样"上，
 * 换成手机拍的 320px、1024px 图就直接掉点。混合多种渲染分辨率即可消除这一偏差。
 */
export function synthToGrid(
  prod: ZooProduct,
  seed: number,
  style: SynthStyle,
  renderSize = 96,
  grid = 96,
): SynthSample {
  const s = synthProduct(prod, seed, style, renderSize);
  if (renderSize === grid) return s;
  return { ...s, data: resampleRaw(s.data, renderSize, renderSize, grid, grid), w: grid, h: grid };
}

/** 产品的"训练样本数"：3D 核心产品样本加倍，保证主链路精度 */
export function samplesFor(prod: ZooProduct): number {
  return prod.model3d ? 56 : 30;
}

/** 训练时给每个样本分配的渲染风格：保证 4 种风格均衡 */
export function styleFor(index: number): SynthStyle {
  return SYNTH_STYLES[index % SYNTH_STYLES.length];
}

/** 调色板亮度（调试用） */
export function paletteLuminance(p: Palette): number {
  const s = shade(p.body, 1);
  return (s[0] + s[1] + s[2]) / 765;
}
