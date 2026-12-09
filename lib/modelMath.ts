/**
 * 模型数学层（训练与推理共用，保证两端特征变换完全一致）
 *
 * 28 维标量 + 4×4 轮廓网格 + 8×8 亮度网格 = 108 维原始特征
 * → 标准化（均值/方差）→ 16 项交互与非线性扩展 → 124 维输入。
 *
 * 为什么亮度网格要 8×8：轮廓网格只回答"这块有没有机身"，对"一体机身"和"
 * "一个仓里装了两只耳机"给出一模一样的答案；亮度网格细到 8×8 才分得开
 * 屏幕/上盖/按键/镜头的空间排布。100 类里一大半误判都发生在这些同形产品之间。
 */

import { FEATURE_FIELDS, type ImageFeatures } from "./localVision.ts";

export const FEATURE_KEYS = FEATURE_FIELDS.map((f) => f.key);
/** 4×4 轮廓网格 */
export const SHAPE_DIM = 16;
/** 8×8 亮度网格 */
export const LUM_DIM = 64;
/** @deprecated 兼容旧引用，等于 SHAPE_DIM */
export const GRID_DIM = SHAPE_DIM;
export const RAW_DIM = FEATURE_KEYS.length + SHAPE_DIM + LUM_DIM;
export const EXPAND_DIM = 16;
export const INPUT_DIM = RAW_DIM + EXPAND_DIM;

function gridOf(v: number[] | undefined, len: number): number[] {
  const out = new Array(len).fill(0);
  if (Array.isArray(v)) {
    for (let i = 0; i < len; i++) {
      const n = Number(v[i]);
      out[i] = Number.isFinite(n) ? n : 0;
    }
  }
  return out;
}

export function toVector(f: ImageFeatures): number[] {
  const scalars = FEATURE_KEYS.map((k) => {
    const v = Number(f[k]);
    return Number.isFinite(v) ? v : 0;
  });
  return scalars.concat(gridOf(f.shapeGrid, SHAPE_DIM), gridOf(f.lumGrid, LUM_DIM));
}

const clip = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function expandFeatures(f: ImageFeatures, mean: number[], std: number[]): number[] {
  const raw = toVector(f);
  const z: number[] = new Array(RAW_DIM);
  for (let i = 0; i < RAW_DIM; i++) {
    z[i] = clip((raw[i] - mean[i]) / Math.max(1e-6, std[i]), -3, 3);
  }
  const idx = (key: keyof ImageFeatures) => z[FEATURE_KEYS.indexOf(key)];
  const zAspect = idx("aspect");
  const zFill = idx("fill");
  const zCirc = idx("circularity");
  const zPair = idx("blobPairRatio");
  const zScreen = idx("screenShare");
  const zLight = idx("lightRatio");
  const zDark = idx("darkRatio");
  const zTop = idx("profileTop");
  const zBottom = idx("profileBottom");
  const zWaist = idx("waist");
  const zCoverage = idx("coverage");
  const zTex = idx("texture");
  const zEdgeH = idx("edgeHorizRatio");
  const zContrast = idx("contrast");
  const hue = raw[FEATURE_KEYS.indexOf("hueMean")] ?? 0;

  const e = [
    zAspect * zFill,
    zAspect * zCirc,
    zAspect * zPair,
    zFill * zCirc,
    zScreen * zAspect,
    zLight * zDark,
    zTop * zBottom,
    zWaist * zAspect,
    zAspect * zAspect,
    zFill * zFill,
    zCirc * zCirc,
    zAspect * zCoverage,
    zTex * zEdgeH,
    Math.cos(hue * Math.PI * 2),
    Math.sin(hue * Math.PI * 2),
    zContrast * zCoverage,
  ];
  return z.concat(e);
}

/* ---------------- 两层 MLP（124 → 96 → 100） ---------------- */

/** 隐层宽度：再大就开始记住样本，再小则回到线性模型的表达力 */
export const HIDDEN_DIM = 96;

export interface MlpWeights {
  W1: number[][];
  b1: number[];
  W2: number[][];
  b2: number[];
}

export interface MlpForward {
  /** 隐层加权和（未过 ReLU），用于求等效线性权重 */
  pre: number[];
  /** ReLU 后的激活 */
  h: number[];
  logits: number[];
}

/**
 * 前向：x → 隐层(ReLU) → 100 类 logits
 *
 * 为什么要隐层：100 个品类里存在大量"同形不同物"（耳机仓/电饭煲/充电座都是圆角方盒），
 * 线性 softmax 只能按单维特征加减打分，训练集都只拟合到 63%，属于典型欠拟合；
 * 隐层让模型能表达"扁 + 有屏 + 高纹理 = 笔记本"这类合取，只多 1.2 万个参数。
 */
export function mlpForward(m: MlpWeights, x: number[]): MlpForward {
  const H = m.W1.length;
  const pre = new Array<number>(H);
  const h = new Array<number>(H);
  for (let j = 0; j < H; j++) {
    const row = m.W1[j];
    let s = m.b1[j];
    for (let k = 0; k < x.length; k++) s += row[k] * x[k];
    pre[j] = s;
    h[j] = s > 0 ? s : 0;
  }
  const logits = new Array<number>(m.W2.length);
  for (let c = 0; c < m.W2.length; c++) {
    const row = m.W2[c];
    let s = m.b2[c];
    for (let j = 0; j < H; j++) s += row[j] * h[j];
    logits[c] = s;
  }
  return { pre, h, logits };
}

/**
 * 第 c 类的"等效线性权重"：把穿过激活隐层的两条边相乘，
 * 得到 logits[c] 对输入的局部梯度，用来解释"哪些特征把结果推向这一类"。
 */
export function effectiveRow(m: MlpWeights, pre: number[], c: number): number[] {
  const H = m.W1.length;
  const dim = m.W1[0].length;
  const out = new Array<number>(dim).fill(0);
  const row2 = m.W2[c];
  for (let j = 0; j < H; j++) {
    if (pre[j] <= 0) continue;
    const g = row2[j];
    if (g === 0) continue;
    const row1 = m.W1[j];
    for (let k = 0; k < dim; k++) out[k] += g * row1[k];
  }
  return out;
}

export function softmax(logits: number[], temperature = 1): number[] {  const t = Math.max(1e-3, temperature);
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  const exps = logits.map((v) => Math.exp((v - max) / t));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => v / sum);
}

export function dot(w: number[], x: number[]): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] * x[i];
  return s;
}

export function topK(probs: number[], k: number): { index: number; p: number }[] {
  const arr = probs.map((p, index) => ({ index, p }));
  arr.sort((a, b) => b.p - a.p);
  return arr.slice(0, k);
}
