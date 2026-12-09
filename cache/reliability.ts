/** 可靠度分析：把验证集按 top-1 概率分桶，比较"预测有多确信"与"实际有多准" */
import { readFileSync } from "node:fs";
import { expandFeatures, mlpForward, softmax } from "../lib/modelMath.ts";

const W = JSON.parse(readFileSync("lib/visionWeights.json", "utf-8"));
const M = { W1: W.W1, b1: W.b1, W2: W.W2, b2: W.b2 };
const data = JSON.parse(readFileSync("cache/zoo-dataset.json", "utf-8")) as {
  samples: { cls: number; f: Record<string, unknown>; split: string }[];
};

const rows: { p: number; ok: boolean }[] = [];
for (const s of data.samples) {
  if (s.split !== "val") continue;
  const x = expandFeatures(s.f as never, W.mean, W.std);
  const { logits } = mlpForward(M, x);
  const p = softmax(logits.map((v: number) => v / (W.temperature || 1)));
  const r = p.map((v, k) => ({ v, k })).sort((a, b) => b.v - a.v);
  rows.push({ p: r[0].v, ok: r[0].k === s.cls });
}

console.log(`验证样本 ${rows.length}，整体 top-1 ${((rows.filter((r) => r.ok).length / rows.length) * 100).toFixed(1)}%\n`);
const bins = [0, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.97, 1.01];
let ece = 0;
for (let i = 0; i < bins.length - 1; i++) {
  const sel = rows.filter((r) => r.p >= bins[i] && r.p < bins[i + 1]);
  if (!sel.length) continue;
  const conf = sel.reduce((a, r) => a + r.p, 0) / sel.length;
  const acc = sel.filter((r) => r.ok).length / sel.length;
  ece += (sel.length / rows.length) * Math.abs(conf - acc);
  console.log(`P∈[${bins[i].toFixed(2)},${bins[i + 1].toFixed(2)}) n=${String(sel.length).padStart(4)} 平均自信 ${(conf * 100).toFixed(0)}% · 实际准确 ${(acc * 100).toFixed(0)}%`);
}
console.log(`\nECE（期望校准误差）${(ece * 100).toFixed(1)}%`);

// 幂次校准：找一个 k 让 topP^k 最贴近实际准确率
let bestK = 1;
let bestErr = Infinity;
for (let k = 0.8; k <= 3; k += 0.05) {
  let err = 0;
  for (const r of rows) {
    const c = Math.pow(r.p, k);
    err += Math.abs(c - (r.ok ? 1 : 0));
  }
  if (err < bestErr) {
    bestErr = err;
    bestK = k;
  }
}
console.log(`最佳幂次 k=${bestK.toFixed(2)}（平均 |conf - 正确与否| ${(bestErr / rows.length * 100).toFixed(1)}%）`);
for (const p of [0.4, 0.6, 0.8, 0.95, 0.99]) console.log(`  P=${p} → 校准后 ${(Math.pow(p, bestK) * 100).toFixed(0)}%`);
