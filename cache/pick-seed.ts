/** 为示例图挑选 seed：在 photo 管线下，看哪个种子对 earbuds / phone / watch 最稳 */
import { readFileSync } from "node:fs";
import { ZOO } from "../lib/zoo.ts";
import { synthToGrid } from "../lib/synth.ts";
import { analyzePixels } from "../lib/visionFeatures.ts";
import { expandFeatures, mlpForward, softmax } from "../lib/modelMath.ts";

const W = JSON.parse(readFileSync("lib/visionWeights.json", "utf-8"));
const M = { W1: W.W1, b1: W.b1, W2: W.W2, b2: W.b2 };
const GRID = 96;

function predict(prod: (typeof ZOO)[number], seed: number, style: "studio" | "dark") {
  const img = synthToGrid(prod, seed, style, 320, GRID);
  const x = expandFeatures(analyzePixels(img.data, GRID, GRID), W.mean, W.std);
  const { logits } = mlpForward(M, x);
  const p = softmax(logits.map((v: number) => v / (W.temperature || 1)));
  const r = p.map((v, k) => ({ v, k })).sort((a, b) => b.v - a.v);
  return { top: W.classes[r[0].k], p: r[0].v, p2: r[1].v, second: W.classes[r[1].k] };
}

for (const id of ["earbuds", "phone", "watch"]) {
  const prod = ZOO.find((p) => p.id === id)!;
  const good: string[] = [];
  for (let s = 0; s < 40; s++) {
    const seed = 20261201 + s;
    const r = predict(prod, seed, "studio");
    if (r.top === id && r.p >= 0.5) good.push(`${seed}(conf ${(r.p * 100).toFixed(0)}% 次选 ${r.second} ${(r.p2 * 100).toFixed(0)}%)`);
  }
  console.log(`${id}：${good.length ? good.join(" · ") : "无高置信种子"}`);
}
