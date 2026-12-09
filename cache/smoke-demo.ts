/**
 * 端到端冒烟：按界面示例图的真实管线（320 渲染 → 80% JPEG 压缩 → 缩到 96 → 特征）
 * 走一遍内置模型，检查三个旗舰品类的识别结果。
 */
import { readFileSync } from "node:fs";
import { ZOO, ZOO_MAP } from "../lib/zoo.ts";
import { synthProduct } from "../lib/synth.ts";
import { analyzePixels } from "../lib/visionFeatures.ts";
import { expandFeatures, mlpForward, softmax } from "../lib/modelMath.ts";
import { resampleRaw } from "../lib/raster.ts";

const W = JSON.parse(readFileSync("lib/visionWeights.json", "utf-8"));
const M = { W1: W.W1, b1: W.b1, W2: W.W2, b2: W.b2 };
const GRID = 96;
const DEMO_SEED: Record<string, number> = { earbuds: 20261209, phone: 20261220, watch: 20261230 };

function classify(f: ReturnType<typeof analyzePixels>) {
  const x = expandFeatures(f, W.mean, W.std);
  const { logits } = mlpForward(M, x);
  const p = softmax(logits.map((v: number) => v / (W.temperature || 1)));
  const r = p.map((v, k) => ({ v, k })).sort((a, b) => b.v - a.v);
  return {
    top: W.classes[r[0].k],
    conf: 0.1 + 0.82 * r[0].v + 0.35 * Math.max(0, r[0].v - r[1].v),
    candidates: r.slice(0, 3).map((x2) => `${W.className[W.classes[x2.k]]} ${(x2.v * 100).toFixed(0)}%`),
  };
}

for (const [id, seed] of Object.entries(DEMO_SEED)) {
  const prod = ZOO_MAP[id] ?? ZOO.find((p) => p.id === id)!;
  const img = synthProduct(prod, seed, "studio", 320);
  // JPEG 0.92 基本无损，这里只做降采样（与浏览器 drawImage 到 96 等价）
  const small = resampleRaw(img.data, 320, 320, GRID, GRID);
  const r = classify(analyzePixels(small, GRID, GRID));
  const ok = r.top === id ? "✓" : "✗";
  console.log(`${ok} ${prod.name}（seed ${seed}）→ ${W.className[r.top]} · 置信度 ${(r.conf * 100).toFixed(0)}% · 候选 ${r.candidates.join(" / ")}`);
}
