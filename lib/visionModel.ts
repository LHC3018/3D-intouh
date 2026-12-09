/**
 * 内置基础模型推理（服务端，加载训练好的权重）
 *
 * 与训练脚本共用 lib/modelMath.ts 的特征变换，保证"训练怎么算、推理就怎么算"。
 * 输出除了 top-1，还给：大类概率、前 3 候选、关键特征贡献、基于实测特征的可见部件。
 */

import weights from "./visionWeights.json";
import { ZOO, ZOO_MAP, GROUP_META, type ZooGroup } from "./zoo";
import { FEATURE_KEYS, SHAPE_DIM, effectiveRow, expandFeatures, mlpForward, softmax, toVector } from "./modelMath";
import { BUILTIN_MODEL, FEATURE_FIELDS, type BuiltinPrediction, type Candidate, type ImageFeatures, type ScoreDetail } from "./localVision";

interface Weights {
  model: string;
  version: string;
  createdAt: string;
  architecture: string;
  classes: string[];
  className: Record<string, string>;
  classGroup: Record<string, string>;
  groups: string[];
  groupLabel: Record<string, string>;
  rawDim: number;
  inputDim: number;
  mean: number[];
  std: number[];
  hiddenDim?: number;
  W1?: number[][];
  b1?: number[];
  W2?: number[][];
  b2?: number[];
  /** 旧版线性权重（architecture = multinomial-softmax） */
  W?: number[][];
  b?: number[];
  temperature: number;
  metrics: {
    samples: number;
    train: number;
    val: number;
    epochs: number;
    lr: number;
    l2: number;
    seed: number;
    top1: number;
    top3: number;
    macroF1: number;
    groupTop1: number;
    perGroup: Record<string, { label: string; acc: number; n: number }>;
    topConfusions: { truth: string; pred: string; n: number }[];
    note: string;
  };
}

const M = weights as Weights;

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** 是否为新版两层结构；否则回落到旧的线性 softmax */
const IS_MLP = Array.isArray(M.W1) && Array.isArray(M.W2);

function paramsOf(): number {
  if (IS_MLP) {
    const h = M.W1 as number[][];
    const o = M.W2 as number[][];
    return h.length * (h[0]?.length ?? 0) + h.length + o.length * h.length + o.length;
  }
  const w = (M.W ?? []) as number[][];
  return w.length * (w[0]?.length ?? 0) + w.length;
}

/** 暴露给接口与界面的模型卡 */
export const MODEL_CARD = {
  id: M.model,
  version: M.version,
  architecture: M.architecture,
  trainedAt: M.createdAt,
  classes: M.classes.length,
  groups: M.groups.length,
  featureDims: M.rawDim,
  inputDims: M.inputDim,
  params: paramsOf(),
  hiddenDim: M.hiddenDim ?? 0,
  samples: M.metrics.samples,
  metrics: {
    top1: M.metrics.top1,
    top3: M.metrics.top3,
    macroF1: M.metrics.macroF1,
    groupTop1: M.metrics.groupTop1,
    perGroup: M.metrics.perGroup,
    note: M.metrics.note,
  },
  calibration: M.temperature,
  training: {
    samples: M.metrics.samples,
    train: M.metrics.train,
    val: M.metrics.val,
    epochs: M.metrics.epochs,
    lr: M.metrics.lr,
    l2: M.metrics.l2,
    seed: M.metrics.seed,
    topConfusions: M.metrics.topConfusions,
  },
} as const;

/** 维度名（含网格描述子），用于解释"哪些特征把结果推向这一类" */
function dimName(i: number): string {
  if (i < FEATURE_KEYS.length) {
    const hit = FEATURE_FIELDS.find((x) => x.key === FEATURE_KEYS[i]);
    return hit?.label ?? String(FEATURE_KEYS[i]);
  }
  const j = i - FEATURE_KEYS.length;
  if (j < SHAPE_DIM) return `轮廓网格 ${Math.floor(j / 4) + 1}-${(j % 4) + 1}`;
  const k = j - SHAPE_DIM;
  return `亮度网格 ${Math.floor(k / 8) + 1}-${(k % 8) + 1}`;
}


/** 特征 → 模型输入（与训练脚本完全一致） */
export function buildInput(f: ImageFeatures): number[] {
  return expandFeatures(f, M.mean, M.std);
}

export function classify(f: ImageFeatures): BuiltinPrediction {
  const x = buildInput(f);
  // 前向：新版走两层 MLP，旧权重走线性 softmax（保持向后兼容）
  const fwd = IS_MLP ? mlpForward({ W1: M.W1!, b1: M.b1!, W2: M.W2!, b2: M.b2! }, x) : null;
  const logits =
    fwd?.logits ??
    (M.W as number[][]).map((w, c) => {
      let s = M.b![c];
      for (let k = 0; k < w.length; k++) s += w[k] * x[k];
      return s;
    });
  // 温度标定后的概率：logits 往往过于自信，直接 softmax 会给出 99% 这类失真置信度；
  // T 由验证集 NLL 拟合得到。
  const probs = softmax(logits.map((v) => v / (M.temperature || 1)));

  const ranked = probs
    .map((p, i) => ({ p, i }))
    .sort((a, b) => b.p - a.p);
  const bestIdx = ranked[0].i;
  const bestId = M.classes[bestIdx];
  const topP = ranked[0].p;

  // 大类概率 = 该类下所有产品概率之和
  const groupProb: Record<string, number> = {};
  for (let c = 0; c < M.classes.length; c++) {
    const g = M.classGroup[M.classes[c]] ?? "other";
    groupProb[g] = (groupProb[g] ?? 0) + probs[c];
  }
  const bestGroup = (M.classGroup[bestId] ?? "mobile") as ZooGroup;
  const groupProbability = groupProb[bestGroup] ?? 0;

  // 置信度直接取温度标定后的 top-1 概率。
  // 验证集分桶检验过可靠度：ECE 3.3%，P≥0.97 的分桶实际准确率 100%，
  // 所以这个数字本身就可以当"我有多确定"读，不需要再叠二次公式（叠了会溢出 100%）。
  const confidence = clamp01(topP);

  const candidates: Candidate[] = ranked.slice(0, 3).map(({ p, i }) => ({
    productId: M.classes[i],
    name: M.className[M.classes[i]] ?? M.classes[i],
    group: GROUP_META[(M.classGroup[M.classes[i]] as ZooGroup) ?? "mobile"]?.label ?? "",
    probability: Number(p.toFixed(4)),
  }));

  // 关键特征贡献：标准化值 × 该类等效权重，取绝对值最大的 6 个。
  // MLP 里没有"该类的权重行"，把 logits[c] 对该输入的局部梯度当作等效权重
  // （穿过激活隐层的两条边相乘），解释性依然是"这条特征把结果推向这一类"。
  const rawVec = toVector(f);
  const row = fwd ? effectiveRow({ W1: M.W1!, b1: M.b1!, W2: M.W2!, b2: M.b2! }, fwd.pre, bestIdx) : (M.W as number[][])[bestIdx];
  const contributions: ScoreDetail[] = x
    .map((xv, i) => ({ label: dimName(i), weight: row[i], raw: Number((rawVec[i] ?? 0).toFixed(3)), value: row[i] * xv }))
    .filter((s) => Math.abs(s.value) > 0.05)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 6)
    .map((s) => ({ ...s, weight: Number(s.weight.toFixed(3)), value: Number(s.value.toFixed(3)) }));

  const scores: Record<string, number> = {};
  const probabilities: Record<string, number> = {};
  ranked.slice(0, 8).forEach(({ p, i }) => {
    scores[M.classes[i]] = Number(logits[i].toFixed(3));
    probabilities[M.classes[i]] = Number(p.toFixed(4));
  });

  const prod = ZOO_MAP[bestId];
  const evidence = describe(f);
  const uncertain = confidence < 0.34 || groupProbability < 0.42;
  const groupLabel = GROUP_META[bestGroup]?.label ?? bestGroup;
  const second = candidates[1];

  const reasoning = uncertain
    ? `主体特征不足以确定到具体产品（最接近「${prod?.name ?? bestId}」）。${evidence.slice(0, 3).join("、")}。建议补充正面或 45° 视角的照片，或改用视觉大模型通道。`
    : `判定为「${prod?.name ?? bestId}」（${groupLabel}）：${evidence.slice(0, 3).join("、")}。次选「${second?.name ?? "-"}」${Math.round((second?.probability ?? 0) * 100)}%。`;

  return {
    productId: bestId,
    confidence: Number(confidence.toFixed(2)),
    reasoning,
    observedParts: visibleParts(f, bestId),
    group: bestGroup,
    groupProbability: Number(groupProbability.toFixed(3)),
    candidates,
    scores,
    probabilities,
    signals: contributions,
    features: f,
  };
}

/** 只用实测特征说话，不编造看不到的部件 */
function describe(f: ImageFeatures): string[] {
  const out: string[] = [];
  out.push(`主体宽高比 ${f.aspect.toFixed(2)}`);
  if (f.coverage > 0) out.push(`主体占画面 ${Math.round(f.coverage * 100)}%`);
  out.push(`外接框填充率 ${f.fill.toFixed(2)}`);
  if (f.screenShare > 0.12) out.push(`高亮屏幕区占主体 ${Math.round(f.screenShare * 100)}%`);
  else if (f.darkRatio > 0.35) out.push(`深色面板占 ${Math.round(f.darkRatio * 100)}%`);
  else out.push(`浅色外壳占 ${Math.round(f.lightRatio * 100)}%`);
  if (f.blobCount >= 2) out.push(`检测到 ${f.blobCount} 个分离主体（均衡度 ${f.blobPairRatio.toFixed(2)}）`);
  if (f.circularity > 0.55) out.push(`圆形度 ${f.circularity.toFixed(2)}`);
  if (f.edgeHorizRatio > 0.62) out.push(`水平边缘占优（${Math.round(f.edgeHorizRatio * 100)}%，格栅/按键）`);
  if (f.waist < 0.55) out.push(`腰身收窄（${f.waist.toFixed(2)}）`);
  return out;
}

/** 依据形态与本体信息给出"疑似可见部件" */
function visibleParts(f: ImageFeatures, productId: string): string[] {
  const prod = ZOO_MAP[productId];
  const parts: string[] = [];
  if (f.screenShare > 0.12) parts.push("屏幕 / 显示面板");
  if (f.blobCount >= 2) parts.push("成对主体（左右件）");
  if (prod?.traits.includes("lens") && f.brightRect < 0.12) parts.push("镜头 / 光学窗口");
  if (f.circularity > 0.6) parts.push("圆形主体轮廓");
  if (f.edgeHorizRatio > 0.6) parts.push("格栅 / 按键阵列");
  if (f.lightRatio > 0.5) parts.push("浅色外壳 / 金属边框");
  if (parts.length === 0) parts.push("整机外轮廓");
  return parts.slice(0, 4);
}

export const WEIGHTS_META = { model: M.model, version: M.version, createdAt: M.createdAt, classes: M.classes.length, inputDim: M.inputDim, rawDim: M.rawDim };
export const ZOO_CLASSES = ZOO.map((p) => ({ id: p.id, name: p.name, group: p.group, hasModel3d: p.model3d }));
export const MODEL_NAME = `${BUILTIN_MODEL.id}@${BUILTIN_MODEL.version}`;
