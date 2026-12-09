/** 在"新种子"上抽查品类的识别率（直接读权重 + 共享前向，不经接口） */
import { readFileSync } from "node:fs";
import { ZOO } from "../lib/zoo.ts";
import { synthProduct } from "../lib/synth.ts";
import { analyzePixels } from "../lib/visionFeatures.ts";
import { expandFeatures, mlpForward, softmax } from "../lib/modelMath.ts";

const W = JSON.parse(readFileSync("lib/visionWeights.json", "utf-8"));
const M = { W1: W.W1, b1: W.b1, W2: W.W2, b2: W.b2 };
const ids = process.argv.slice(2);
const targets = ids.length ? ids : ["earbuds", "phone", "watch", "laptop", "dehumidifier", "rice-cooker"];

function ranked(f: ReturnType<typeof analyzePixels>) {
  const x = expandFeatures(f, W.mean, W.std);
  const { logits } = mlpForward(M, x);
  const p = softmax(logits.map((v: number) => v / (W.temperature || 1)));
  return p
    .map((v: number, k: number) => ({ v, k }))
    .sort((a: { v: number }, b: { v: number }) => b.v - a.v);
}

for (const id of targets) {
  const prod = ZOO.find((p) => p.id === id);
  if (!prod) continue;
  let hit = 0;
  let hit3 = 0;
  const N = 24;
  const seen = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    const style = ["studio", "dark", "gradient", "flat"][i % 4] as "studio";
    const img = synthProduct(prod, (7777 + i * 131) >>> 0, style, 96);
    const r = ranked(analyzePixels(img.data, 96, 96));
    const top = W.classes[r[0].k];
    if (top === id) hit++;
    if (r.slice(0, 3).some((x: { k: number }) => W.classes[x.k] === id)) hit3++;
    seen.set(top, (seen.get(top) ?? 0) + 1);
  }
  const wrong = [...seen.entries()].filter(([k]) => k !== id).map(([k, v]) => `${k}×${v}`).join(", ");
  console.log(`${prod.name.padEnd(8)} top1 ${hit}/${N} · top3 ${hit3}/${N} · 误判：${wrong || "无"}`);
}
