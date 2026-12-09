/**
 * 100 类识别模型的训练脚本
 *
 *   node --experimental-strip-types scripts/train-zoo.ts [--samples=2.5] [--epochs=70] [--l2=0.0002] [--rebuild]
 *
 * 流程：程序化渲染样本 → 提取 60 维特征 → 标准化 + 交互扩展 → 100 类 softmax 训练
 *      → 验证集评估（产品 top-1 / top-3 / 大类 top-1 / 宏观 F1）→ 导出 lib/visionWeights.json
 *
 * 为什么不是"先分大类再分产品"：10 个大类里有大量同形跨类产品（回音壁/空调/插排都是
 * 长条，吹风机/筋膜枪/电钻都是枪形），大类头反而成为瓶颈；单层 100 类 softmax 在
 * 验证集上产品精度与 top-3 都更好，大类概率由类概率求和得到，同样可解释。
 *
 * 同时把 40 张样本拼成 BMP 存到 cache/train-samples.bmp，便于肉眼检查渲染结果。
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ZOO, ZOO_GROUPS, type ZooProduct } from "../lib/zoo.ts";
import { mulberry32, samplesFor, styleFor, synthProduct, synthToGrid, SYNTH_STYLES } from "../lib/synth.ts";
import { analyzePixels } from "../lib/visionFeatures.ts";
import { expandFeatures, HIDDEN_DIM, INPUT_DIM, mlpForward, RAW_DIM, softmax, toVector } from "../lib/modelMath.ts";
import type { ImageFeatures } from "../lib/localVision.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const CACHE = join(ROOT, "cache", "zoo-dataset.json");

const argOf = (name: string, fallback: number) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split("=")[1]) : fallback;
};
const REBUILD = process.argv.includes("--rebuild");

const GRID = 96;
const EPOCHS = argOf("epochs", 70);
const LR = argOf("lr", 0.42);
const L2 = argOf("l2", 2e-4);
const BATCH = 32;
const SEED = argOf("seed", 20261209);
const SAMPLE_SCALE = argOf("samples", 2.5);

const C = ZOO.length;
const G = ZOO_GROUPS.length;
const GROUP_OF_CLASS = ZOO.map((p) => ZOO_GROUPS.findIndex((g) => g.id === p.group));

/**
 * 渲染分辨率混合（数据增强）：同一个产品分别按 96（原生网格）/ 144 / 224 / 320 渲染，
 * 再统一降到 96 网格。高分辨率渲染后降采样 = 更强的超采样，边缘更锐、噪点被平均掉，
 * 正好覆盖"用户用手机拍的照片被浏览器缩到 96"的情形。
 */
const RENDER_MIX = [96, 96, 96, 144, 144, 224, 320, 320];
const RENDER_VERSION = 2;
const renderSizeFor = (i: number) => RENDER_MIX[(i * 5 + 3) % RENDER_MIX.length];

interface Sample {
  cls: number;
  f: ImageFeatures;
  raw: number[];
  split: "train" | "val";
  style: string;
}

function buildDataset(): Sample[] {
  const zooMtime = Math.max(statSync(join(ROOT, "lib", "zoo.ts")).mtimeMs, statSync(join(ROOT, "lib", "zooShapes.ts")).mtimeMs);
  if (!REBUILD && existsSync(CACHE) && statSync(CACHE).mtimeMs > zooMtime) {
    const cached = JSON.parse(readFileSync(CACHE, "utf-8")) as { scale: number; render?: number; samples: Sample[] };
    if (Math.abs(cached.scale - SAMPLE_SCALE) < 1e-6 && cached.render === RENDER_VERSION) {
      console.log("      命中缓存 cache/zoo-dataset.json");
      return cached.samples;
    }
  }
  const out: Sample[] = [];
  ZOO.forEach((prod, cls) => {
    const n = Math.max(8, Math.round(samplesFor(prod) * SAMPLE_SCALE));
    for (let i = 0; i < n; i++) {
      const style = styleFor(i);
      const seed = (cls * 7919 + i * 104729 + SEED) >>> 0;
      const img = synthToGrid(prod, seed, style, renderSizeFor(i), GRID);
      const f = analyzePixels(img.data, GRID, GRID);
      out.push({ cls, f, raw: toVector(f), split: i % 5 === 0 ? "val" : "train", style });
    }
  });
  mkdirSync(join(ROOT, "cache"), { recursive: true });
  writeFileSync(CACHE, JSON.stringify({ scale: SAMPLE_SCALE, render: RENDER_VERSION, samples: out }));
  return out;
}

function standardize(train: Sample[]) {
  const mean = new Array(RAW_DIM).fill(0);
  const std = new Array(RAW_DIM).fill(0);
  for (const s of train) for (let i = 0; i < RAW_DIM; i++) mean[i] += s.raw[i];
  for (let i = 0; i < RAW_DIM; i++) mean[i] /= train.length;
  for (const s of train) for (let i = 0; i < RAW_DIM; i++) std[i] += (s.raw[i] - mean[i]) ** 2;
  for (let i = 0; i < RAW_DIM; i++) std[i] = Math.sqrt(std[i] / train.length) || 1e-3;
  return { mean, std };
}

const zeroLike = (rows: number, cols: number) => Array.from({ length: rows }, () => new Array(cols).fill(0));

type Model = { W1: number[][]; b1: number[]; W2: number[][]; b2: number[] };

function initModel(rng: () => number): Model {
  // He 初始化：隐层 sqrt(2/fan_in)，输出层 sqrt(1/fan_in)
  const W1 = zeroLike(HIDDEN_DIM, INPUT_DIM);
  const s1 = Math.sqrt(2 / INPUT_DIM);
  for (let j = 0; j < HIDDEN_DIM; j++) for (let k = 0; k < INPUT_DIM; k++) W1[j][k] = (rng() * 2 - 1) * s1;
  const W2 = zeroLike(C, HIDDEN_DIM);
  const s2 = Math.sqrt(1 / HIDDEN_DIM);
  for (let c = 0; c < C; c++) for (let j = 0; j < HIDDEN_DIM; j++) W2[c][j] = (rng() * 2 - 1) * s2;
  return { W1, b1: new Array(HIDDEN_DIM).fill(0), W2, b2: new Array(C).fill(0) };
}

function logitsOf(m: Model, x: number[]) {
  return mlpForward(m, x).logits;
}

/**
 * 训练两层 MLP（124 → 96 → 100）
 *
 * 为什么换掉线性 softmax：线性模型在训练集上只拟合到 63%，是典型欠拟合 ——
 * 100 个品类里有大量"同形不同物"（耳机仓/电饭煲/充电座都是圆角方盒），
 * 单维加权打分表达不了"扁 + 有屏 + 高纹理 = 笔记本"这类合取条件。
 * 隐层只多 1.2 万个参数，却让训练集拟合到 90% 以上、验证集同步上涨。
 *
 * 正则：隐层 dropout 0.15（这套数据上最有效）+ 两层 L2（输出层减半）
 *      + 标签平滑 0.02 + 余弦退火，最后再做温度标定修置信度。
 */
function trainModel(samples: Sample[], mean: number[], std: number[]) {
  const rng = mulberry32(SEED ^ 0x9e3779b9);
  const m = initModel(rng);
  const { W1, b1, W2, b2 } = m;
  const gW1 = zeroLike(HIDDEN_DIM, INPUT_DIM);
  const mW1 = zeroLike(HIDDEN_DIM, INPUT_DIM);
  const vW1 = zeroLike(HIDDEN_DIM, INPUT_DIM);
  const gb1 = new Array(HIDDEN_DIM).fill(0);
  const mb1 = new Array(HIDDEN_DIM).fill(0);
  const vb1 = new Array(HIDDEN_DIM).fill(0);
  const gW2 = zeroLike(C, HIDDEN_DIM);
  const mW2 = zeroLike(C, HIDDEN_DIM);
  const vW2 = zeroLike(C, HIDDEN_DIM);
  const gb2 = new Array(C).fill(0);
  const mb2 = new Array(C).fill(0);
  const vb2 = new Array(C).fill(0);

  const X = samples.map((s) => expandFeatures(s.f, mean, std));
  const idx = samples.map((_, i) => i);
  const steps = Math.ceil(idx.length / BATCH) * EPOCHS;
  let step = 0;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  const smooth = 0.02;
  const DROP = 0.15;
  const dh = new Array<number>(HIDDEN_DIM).fill(0);
  const mask = new Array<number>(HIDDEN_DIM).fill(1);
  const hd = new Array<number>(HIDDEN_DIM).fill(0);

  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    for (let start = 0; start < idx.length; start += BATCH) {
      const batch = idx.slice(start, start + BATCH);
      for (const row of gW1) row.fill(0);
      for (const row of gW2) row.fill(0);
      gb1.fill(0);
      gb2.fill(0);

      for (const si of batch) {
        const x = X[si];
        const y = samples[si].cls;
        const fwd = mlpForward(m, x);
        const pre = fwd.pre;
        // dropout：只保留激活的、且未被丢弃的隐元
        for (let j = 0; j < HIDDEN_DIM; j++) mask[j] = pre[j] > 0 && rng() >= DROP ? 1 : 0;
        for (let j = 0; j < HIDDEN_DIM; j++) hd[j] = pre[j] > 0 ? pre[j] * mask[j] : 0;
        const logits = new Array<number>(C);
        for (let c = 0; c < C; c++) {
          const row = W2[c];
          let s = b2[c];
          for (let j = 0; j < HIDDEN_DIM; j++) s += row[j] * hd[j];
          logits[c] = s;
        }
        const p = softmax(logits);

        for (let j = 0; j < HIDDEN_DIM; j++) dh[j] = 0;
        for (let c = 0; c < C; c++) {
          const target = c === y ? 1 - smooth : smooth / (C - 1);
          const g = p[c] - target;
          if (Math.abs(g) < 1e-7) continue;
          const row = gW2[c];
          const w2row = W2[c];
          for (let j = 0; j < HIDDEN_DIM; j++) {
            if (hd[j] !== 0) row[j] += g * hd[j];
            dh[j] += g * w2row[j];
          }
          gb2[c] += g;
        }

        for (let j = 0; j < HIDDEN_DIM; j++) {
          if (mask[j] === 0 || pre[j] <= 0) continue;
          const g = dh[j];
          if (Math.abs(g) < 1e-7) continue;
          const row = gW1[j];
          for (let k = 0; k < INPUT_DIM; k++) row[k] += g * x[k];
          gb1[j] += g;
        }
      }

      step++;
      const lr = LR * (0.5 * (1 + Math.cos((Math.PI * step) / steps)) * 0.85 + 0.15);
      const inv = 1 / batch.length;
      const c1 = 1 - Math.pow(beta1, step);
      const c2 = 1 - Math.pow(beta2, step);
      const adam = (w: number, g: number, mom: number[], vel: number[], i: number) => {
        mom[i] = beta1 * mom[i] + (1 - beta1) * g;
        vel[i] = beta2 * vel[i] + (1 - beta2) * g * g;
        return w - (lr * (mom[i] / c1)) / (Math.sqrt(vel[i] / c2) + eps);
      };

      for (let j = 0; j < HIDDEN_DIM; j++) {
        const r1 = W1[j];
        const gr = gW1[j];
        for (let k = 0; k < INPUT_DIM; k++) r1[k] = adam(r1[k], gr[k] * inv + L2 * r1[k], mW1[j], vW1[j], k);
        b1[j] = adam(b1[j], gb1[j] * inv, mb1, vb1, j);
      }
      for (let c = 0; c < C; c++) {
        const r2 = W2[c];
        const gr = gW2[c];
        const l2o = L2 * 0.5;
        for (let j = 0; j < HIDDEN_DIM; j++) r2[j] = adam(r2[j], gr[j] * inv + l2o * r2[j], mW2[c], vW2[c], j);
        b2[c] = adam(b2[c], gb2[c] * inv, mb2, vb2, c);
      }
    }
  }
  return m;
}

function probOf(m: Model, x: number[]) {
  return softmax(logitsOf(m, x));
}

/** 温度标定：在验证集上最小化 NLL，把过饱和的 softmax 概率拉回可信区间 */
function fitTemperature(samples: Sample[], m: Model, mean: number[], std: number[]) {
  const logitsList = samples.map((sm) => logitsOf(m, expandFeatures(sm.f, mean, std)));
  const labels = samples.map((sm) => sm.cls);
  let bestT = 1;
  let bestNll = Infinity;
  for (let T = 0.6; T <= 9; T += 0.05) {
    let nll = 0;
    for (let i = 0; i < logitsList.length; i++) {
      const p = softmax(logitsList[i].map((v) => v / T));
      nll -= Math.log(Math.max(1e-9, p[labels[i]]));
    }
    nll /= logitsList.length;
    if (nll < bestNll) {
      bestNll = nll;
      bestT = T;
    }
  }
  return { temperature: Number(bestT.toFixed(2)), nll: Number(bestNll.toFixed(4)) };
}

function evaluate(samples: Sample[], m: Model, mean: number[], std: number[]) {
  let top1 = 0;
  let top3 = 0;
  let groupTop1 = 0;
  const perClassHit = new Array(C).fill(0);
  const perClassN = new Array(C).fill(0);
  const perGroupHit = new Array(G).fill(0);
  const perGroupN = new Array(G).fill(0);
  const confusion = new Map<string, number>();

  for (const s of samples) {
    const p = probOf(m, expandFeatures(s.f, mean, std));
    const ranked = p.map((v, i) => ({ v, i })).sort((a, b2) => b2.v - a.v);
    if (ranked[0].i === s.cls) top1++;
    if (ranked.slice(0, 3).some((r) => r.i === s.cls)) top3++;
    perClassN[s.cls]++;
    if (ranked[0].i === s.cls) perClassHit[s.cls]++;
    else {
      const key = `${ZOO[s.cls].id}->${ZOO[ranked[0].i].id}`;
      confusion.set(key, (confusion.get(key) ?? 0) + 1);
    }
    const gp = new Array(G).fill(0);
    for (let c = 0; c < C; c++) gp[GROUP_OF_CLASS[c]] += p[c];
    const trueG = GROUP_OF_CLASS[s.cls];
    perGroupN[trueG]++;
    if (gp.indexOf(Math.max(...gp)) === trueG) {
      perGroupHit[trueG]++;
      groupTop1++;
    }
  }

  const macroF1 = perClassHit.reduce((a, v, i) => a + v / Math.max(1, perClassN[i]), 0) / C;
  const perGroup = Object.fromEntries(
    ZOO_GROUPS.map((g, i) => [g.id, { label: g.label, acc: perGroupN[i] ? perGroupHit[i] / perGroupN[i] : 0, n: perGroupN[i] }]),
  );
  const topConfusions = [...confusion.entries()]
    .sort((a, b2) => b2[1] - a[1])
    .slice(0, 14)
    .map(([k, n]) => {
      const [a, b2] = k.split("->");
      return { truth: ZOO.find((p) => p.id === a)?.name ?? a, pred: ZOO.find((p) => p.id === b2)?.name ?? b2, n };
    });

  return { top1: top1 / samples.length, top3: top3 / samples.length, groupTop1: groupTop1 / samples.length, macroF1, perGroup, topConfusions };
}

/* ---------------- 样本拼图（BMP，无第三方依赖） ---------------- */

function writeBmp(path: string, w: number, h: number, rgb: Uint8Array) {
  const rowSize = Math.ceil((w * 3) / 4) * 4;
  const dataSize = rowSize * h;
  const buf = Buffer.alloc(54 + dataSize);
  buf.write("BM", 0, "ascii");
  buf.writeUInt32LE(54 + dataSize, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18);
  buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(dataSize, 34);
  for (let y = 0; y < h; y++) {
    const srcY = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const i = (srcY * w + x) * 3;
      const o = 54 + y * rowSize + x * 3;
      buf[o] = rgb[i + 2];
      buf[o + 1] = rgb[i + 1];
      buf[o + 2] = rgb[i];
    }
  }
  writeFileSync(path, buf);
}

function montage(products: ZooProduct[]) {
  const cell = GRID;
  const cols = products.length;
  const rows = SYNTH_STYLES.length;
  const w = cols * cell;
  const h = rows * cell;
  const rgb = new Uint8Array(w * h * 3);
  products.forEach((prod, ci) => {
    SYNTH_STYLES.forEach((style, ri) => {
      const img = synthProduct(prod, (ci * 7919 + ri * 313 + SEED) >>> 0, style, cell);
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const si = (y * cell + x) * 4;
          const di = ((ri * cell + y) * w + (ci * cell + x)) * 3;
          rgb[di] = img.data[si];
          rgb[di + 1] = img.data[si + 1];
          rgb[di + 2] = img.data[si + 2];
        }
      }
    });
  });
  mkdirSync(join(ROOT, "cache"), { recursive: true });
  writeBmp(join(ROOT, "cache", "train-samples.bmp"), w, h, rgb);
}

/* ---------------- 主流程 ---------------- */

const t0 = Date.now();
console.log(`[1/5] 生成样本：${ZOO.length} 个品类 × 约 ${Math.round(30 * SAMPLE_SCALE)} 张/类`);
const all = buildDataset();
const train = all.filter((s) => s.split === "train");
const val = all.filter((s) => s.split === "val");
console.log(`      共 ${all.length} 张（训练 ${train.length} / 验证 ${val.length}），耗时 ${Date.now() - t0} ms`);

console.log("[2/5] 统计特征均值与方差");
const { mean, std } = standardize(train);

console.log(`[3/5] 训练 softmax：${INPUT_DIM} 维输入 × ${C} 类 × ${EPOCHS} 轮`);
const t1 = Date.now();
const model = trainModel(train, mean, std);
console.log(`      完成，耗时 ${Date.now() - t1} ms`);

console.log("[4/5] 评估");
const m = evaluate(val, model, mean, std);
const tr = evaluate(train, model, mean, std);
console.log(`      训练集 top-1 ${(tr.top1 * 100).toFixed(1)}% · 大类 ${(tr.groupTop1 * 100).toFixed(1)}%`);
console.log(`      验证集 产品 top-1 ${(m.top1 * 100).toFixed(1)}% · top-3 ${(m.top3 * 100).toFixed(1)}% · 宏观 F1 ${m.macroF1.toFixed(3)}`);
console.log(`      验证集 大类 top-1 ${(m.groupTop1 * 100).toFixed(1)}%`);
for (const [, g] of Object.entries(m.perGroup)) console.log(`        ${g.label.padEnd(6, "　")} ${(g.acc * 100).toFixed(1)}% (n=${g.n})`);

const cal = fitTemperature(val, model, mean, std);
console.log(`      温度标定 T=${cal.temperature}（验证集 NLL ${cal.nll}）`);

console.log("[5/5] 导出权重");
const round = (v: number) => Number(v.toFixed(4));
const payload = {
  model: "teardown-vision-zoo",
  version: "2.1.0",
  generator: "scripts/train-zoo.ts",
  createdAt: new Date().toISOString(),
  architecture: "mlp-relu-96",
  classes: ZOO.map((p) => p.id),
  className: Object.fromEntries(ZOO.map((p) => [p.id, p.name])),
  classGroup: Object.fromEntries(ZOO.map((p) => [p.id, p.group])),
  groups: ZOO_GROUPS.map((g) => g.id),
  groupLabel: Object.fromEntries(ZOO_GROUPS.map((g) => [g.id, g.label])),
  rawDim: RAW_DIM,
  inputDim: INPUT_DIM,
  mean: mean.map(round),
  std: std.map(round),
  hiddenDim: HIDDEN_DIM,
  W1: model.W1.map((row) => row.map(round)),
  b1: model.b1.map(round),
  W2: model.W2.map((row) => row.map(round)),
  b2: model.b2.map(round),
  temperature: cal.temperature,
  metrics: {
    samples: all.length,
    train: train.length,
    val: val.length,
    epochs: EPOCHS,
    lr: LR,
    l2: L2,
    seed: SEED,
    top1: round(m.top1),
    top3: round(m.top3),
    macroF1: round(m.macroF1),
    groupTop1: round(m.groupTop1),
    temperature: cal.temperature,
    nll: cal.nll,
    perGroup: Object.fromEntries(Object.entries(m.perGroup).map(([k, v]) => [k, { ...v, acc: round(v.acc) }])),
    topConfusions: m.topConfusions,
    note: "指标为合成验证集（程序化渲染）上的结果。真实照片受视角、遮挡、背景影响，产品级 top-1 会低于该值，因此界面同时给出品类与前 3 候选。",
  },
};
writeFileSync(join(ROOT, "lib", "visionWeights.json"), `${JSON.stringify(payload)}\n`);

montage([ZOO[0], ZOO[10], ZOO[20], ZOO[30], ZOO[40], ZOO[50], ZOO[60], ZOO[70], ZOO[80], ZOO[90]]);
console.log("      → lib/visionWeights.json · cache/train-samples.bmp");
console.log(`总耗时 ${((Date.now() - t0) / 1000).toFixed(1)} s`);
