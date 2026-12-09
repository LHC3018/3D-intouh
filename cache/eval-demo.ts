/**
 * 示例图管线验证
 *
 * 三种候选方案，都按"客户端 extractFeatures 会缩到 96"来还原：
 *   native  : 96 原生渲染 → 最近邻/双线性放大到 320 显示 → 再降到 96（≈训练分布）
 *   photo   : 直接 320 渲染 → 降到 96（模拟真实照片）
 * 用于挑出既好看又稳定识别正确的 产品×种子 组合。
 */
import { readFileSync } from "node:fs";
import { ZOO } from "../lib/zoo.ts";
import { synthProduct, synthToGrid } from "../lib/synth.ts";
import { analyzePixels } from "../lib/visionFeatures.ts";
import { expandFeatures, mlpForward, softmax } from "../lib/modelMath.ts";
import { resampleRaw } from "../lib/raster.ts";

const W = JSON.parse(readFileSync("lib/visionWeights.json", "utf-8"));
const GRID = 96;

/** 双线性放大（模拟 canvas 放大显示） */
function upscale(data: Uint8ClampedArray | Uint8Array, sw: number, sh: number, dw: number, dh: number) {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const fx = sw / dw;
  const fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(sh - 1, Math.max(0, (y + 0.5) * fy - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = sy - y0;
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(sw - 1, Math.max(0, (x + 0.5) * fx - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = sx - x0;
      const o = (y * dw + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = data[(y0 * sw + x0) * 4 + c];
        const b = data[(y0 * sw + x1) * 4 + c];
        const d = data[(y1 * sw + x0) * 4 + c];
        const e = data[(y1 * sw + x1) * 4 + c];
        out[o + c] = (a * (1 - wx) + b * wx) * (1 - wy) + (d * (1 - wx) + e * wx) * wy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

const M = { W1: W.W1, b1: W.b1, W2: W.W2, b2: W.b2 };

function predict(f: ReturnType<typeof analyzePixels>) {
  const x = expandFeatures(f, W.mean, W.std);
  const { logits } = mlpForward(M, x);
  const p = softmax(logits.map((v: number) => v / (W.temperature || 1)));
  const ranked = p.map((v: number, k: number) => ({ v, k })).sort((a, b) => b.v - a.v);
  return { top: W.classes[ranked[0].k], p: ranked[0].v, second: W.classes[ranked[1].k], p2: ranked[1].v };
}

const MODE = (process.env.MODE ?? "native") as "native" | "photo";
const DISPLAY = Number(process.env.DISPLAY ?? 320);
const SEEDS = [20261209, 20261210, 20261211, 20261212, 20261213, 20261214];
const STYLE = (process.env.STYLE ?? "studio") as "studio";

function featuresOf(prod: (typeof ZOO)[number], seed: number) {
  if (MODE === "native") {
    const native = synthProduct(prod, seed, STYLE, GRID);
    const shown = upscale(native.data, GRID, GRID, DISPLAY, DISPLAY);
    const back = resampleRaw(shown, DISPLAY, DISPLAY, GRID, GRID);
    return analyzePixels(back, GRID, GRID);
  }
  const photo = synthToGrid(prod, seed, STYLE, DISPLAY, GRID);
  return analyzePixels(photo.data, GRID, GRID);
}

const rows: { id: string; name: string; hit: number; conf: number; wrong: string }[] = [];
for (const prod of ZOO) {
  let hit = 0;
  let conf = 0;
  const wrong = new Map<string, number>();
  for (const s of SEEDS) {
    const r = predict(featuresOf(prod, s));
    if (r.top === prod.id) {
      hit++;
      conf += r.p;
    } else wrong.set(r.top, (wrong.get(r.top) ?? 0) + 1);
  }
  rows.push({ id: prod.id, name: prod.name, hit, conf: hit ? conf / hit : 0, wrong: [...wrong.entries()].map(([k, v]) => `${k}×${v}`).join(" ") });
}

rows.sort((a, b) => b.hit - a.hit || b.conf - a.conf);
const perfect = rows.filter((r) => r.hit === SEEDS.length);
console.log(`mode=${MODE} display=${DISPLAY} style=${STYLE}  全对 ${perfect.length}/100 · 平均 top1 ${((rows.reduce((s, r) => s + r.hit, 0) / rows.length / SEEDS.length) * 100).toFixed(0)}%\n`);
console.log("— 全对且置信度最高 —");
for (const r of perfect.slice(0, 14)) console.log(`${r.id.padEnd(17)} ${r.name.padEnd(9)} conf ${(r.conf * 100).toFixed(0)}%`);
console.log("\n— 关注品类 —");
for (const id of ["earbuds", "phone", "watch", "rice-cooker", "keyboard", "mouse", "drill", "air-fryer"]) {
  const r = rows.find((x) => x.id === id);
  if (r) console.log(`${id.padEnd(17)} hit ${r.hit}/${SEEDS.length} conf ${(r.conf * 100).toFixed(0)}% ${r.wrong}`);
}
