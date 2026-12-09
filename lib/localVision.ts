/**
 * 内置基础模型的公共契约（客户端与服务端共用，不含权重）
 *
 * 图像特征定义、字段中文名、模型元信息、外部传入特征的收敛逻辑。
 * 真正的推理在 lib/visionModel.ts（仅服务端，加载训练好的权重矩阵）。
 *
 * 特征设计原则：只描述"形状 / 光度 / 结构"，不依赖语义分割，
 * 因此同一套特征既能描述手机，也能描述空气炸锅或电钻。
 */

export interface ImageFeatures {
  /** 分析网格尺寸（等比缩放后的像素数） */
  gridW: number;
  gridH: number;
  /** 背景（边框环）平均亮度 0-1 */
  bgLuminance: number;
  /** 背景平均饱和度 0-1 */
  bgSaturation: number;
  /** 主体像素占全图比例 */
  coverage: number;
  /** 主体外接框宽高比 w/h */
  aspect: number;
  /** 主体像素 / 外接框面积（矩形≈1，圆形≈0.78） */
  fill: number;
  meanLuminance: number;
  meanSaturation: number;
  /** 主体中高亮低饱和像素占比（白色 / 银色机身） */
  lightRatio: number;
  /** 主体中深色像素占比（黑色面板 / 屏幕） */
  darkRatio: number;
  /** 主体外接框内最大高亮连通块占比（点亮屏幕） */
  brightRect: number;
  /** 该高亮块的宽高比 */
  screenAspect: number;
  /** 圆形度 0-1（1 = 正圆） */
  circularity: number;
  /** 左右对称度 0-1 */
  symmetry: number;
  /** 边缘密度 0-1 */
  edgeDensity: number;
  /** 主体连通域数量（1 = 整块，2+ = 分离的耳塞） */
  blobCount: number;
  /** 第二大连通域 / 最大连通域 */
  blobPairRatio: number;
  /** 色相离散度 0-1 */
  hueSpread: number;
  /** 主体上部 30% 区域的深色占比 */
  darkSpotTop: number;
  /** 主体平均色相（0-1，按色度加权） */
  hueMean: number;
  /** 平均色度（彩色饱和度，0-1） */
  colorfulness: number;
  /** 主体亮度标准差（对比度） */
  contrast: number;
  /** 高频纹理能量（局部拉普拉斯均值） */
  texture: number;
  /** 顶部 1/6 区域宽度 / 外接框宽 */
  profileTop: number;
  /** 中部宽度 / 外接框宽 */
  profileMid: number;
  /** 底部 1/6 区域宽度 / 外接框宽 */
  profileBottom: number;
  /** 最窄区域 / 最宽区域（沙漏 / 锥形程度） */
  waist: number;
  /** 上部 1/3 主体像素占比（重心偏上程度） */
  bandTopShare: number;
  /** 水平边缘占比（键盘 / 格栅高，竖向条纹低） */
  edgeHorizRatio: number;
  /** 亮块面积 / 主体面积（屏幕在整机中的占比） */
  screenShare: number;
  /** 主体重心纵坐标（0 顶 1 底） */
  centroidY: number;
  /** 4×4 轮廓占用网格：每格外接框内被主体覆盖的比例（16 维形状描述子） */
  shapeGrid: number[];
  /** 8×8 亮度网格：每格平均亮度，捕捉屏幕位置 / 按键区 / 镜头（64 维结构描述子） */
  lumGrid: number[];
}

export const FEATURE_FIELDS: { key: keyof ImageFeatures; label: string; unit?: string }[] = [
  { key: "coverage", label: "主体占比" },
  { key: "aspect", label: "主体宽高比" },
  { key: "fill", label: "外接框填充率" },
  { key: "meanLuminance", label: "主体平均亮度" },
  { key: "meanSaturation", label: "主体饱和度" },
  { key: "lightRatio", label: "高亮像素占比" },
  { key: "darkRatio", label: "深色像素占比" },
  { key: "brightRect", label: "屏幕亮块占比" },
  { key: "screenAspect", label: "屏幕宽高比" },
  { key: "circularity", label: "圆形度" },
  { key: "symmetry", label: "左右对称度" },
  { key: "edgeDensity", label: "边缘密度" },
  { key: "blobCount", label: "连通域数量" },
  { key: "blobPairRatio", label: "双体均衡度" },
  { key: "hueSpread", label: "色相离散度" },
  { key: "darkSpotTop", label: "上部深色占比" },
  { key: "hueMean", label: "主色相" },
  { key: "colorfulness", label: "色彩饱和" },
  { key: "contrast", label: "明暗对比" },
  { key: "texture", label: "纹理能量" },
  { key: "profileTop", label: "顶部宽度" },
  { key: "profileMid", label: "中部宽度" },
  { key: "profileBottom", label: "底部宽度" },
  { key: "waist", label: "腰身比" },
  { key: "bandTopShare", label: "上部质量占比" },
  { key: "edgeHorizRatio", label: "水平边缘占比" },
  { key: "screenShare", label: "屏幕占比" },
  { key: "centroidY", label: "重心高度" },
];

export const BUILTIN_MODEL = {
  id: "teardown-vision-zoo",
  label: "内置基础模型",
  version: "2.1.0",
  featureDims: 108,
  classes: 100,
  note: "本地推理 · 无需密钥 · 无需联网",
  description:
    "108 维几何 / 光度 / 网格结构特征（28 标量 + 4×4 轮廓网格 + 8×8 亮度网格）+ 100 类两层感知机权重（124 → 96 → 100，在 100 个品类的程序化样本集上训练）。不依赖任何外部模型服务，作为默认基础模型兜底；需要更强语义理解时可切换到平台网关或自定义视觉模型。",
} as const;

export interface ScoreDetail {
  label: string;
  weight: number;
  raw: number;
  /** 实际贡献分 */
  value: number;
}

export interface Candidate {
  productId: string;
  name: string;
  group: string;
  probability: number;
}

export interface BuiltinPrediction {
  productId: string;
  confidence: number;
  reasoning: string;
  observedParts: string[];
  /** 大类 id（如 audio）与其概率 */
  group: string;
  groupProbability: number;
  /** 前 3 候选 */
  candidates: Candidate[];
  /** 各类别得分（softmax 前的原始分，仅前若干名） */
  scores: Record<string, number>;
  /** 归一化后的概率（前若干名） */
  probabilities: Record<string, number>;
  /** 关键判定依据，便于前端展开 */
  signals: ScoreDetail[];
  features: ImageFeatures;
}

/** 把外部传入的 features 收敛成合法值（防止 NaN / 缺字段把模型带偏） */
export function sanitizeFeatures(raw: unknown): ImageFeatures | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const num = (k: keyof ImageFeatures, fallback: number, max = 1) => {
    const v = Number(o[k as string]);
    return Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : fallback;
  };
  const gridNum = (k: string, len: number, fallback: number): number[] => {
    const v = o[k];
    const out = new Array(len).fill(fallback);
    if (Array.isArray(v)) {
      for (let i = 0; i < len; i++) {
        const n = Number(v[i]);
        out[i] = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
      }
    }
    return out;
  };
  const f: ImageFeatures = {
    gridW: num("gridW", 96, 512) || 96,
    gridH: num("gridH", 96, 512) || 96,
    bgLuminance: num("bgLuminance", 0.1),
    bgSaturation: num("bgSaturation", 0.1),
    coverage: num("coverage", 0.3),
    aspect: num("aspect", 1, 16) || 1,
    fill: num("fill", 0.8),
    meanLuminance: num("meanLuminance", 0.4),
    meanSaturation: num("meanSaturation", 0.2),
    lightRatio: num("lightRatio", 0.2),
    darkRatio: num("darkRatio", 0.2),
    brightRect: num("brightRect", 0),
    screenAspect: num("screenAspect", 0, 16),
    circularity: num("circularity", 0),
    symmetry: num("symmetry", 0.5),
    edgeDensity: num("edgeDensity", 0.1),
    blobCount: Math.round(num("blobCount", 1, 8)),
    blobPairRatio: num("blobPairRatio", 0),
    hueSpread: num("hueSpread", 0.3),
    darkSpotTop: num("darkSpotTop", 0),
    hueMean: num("hueMean", 0.06),
    colorfulness: num("colorfulness", 0.15),
    contrast: num("contrast", 0.18),
    texture: num("texture", 0.05),
    profileTop: num("profileTop", 0.8),
    profileMid: num("profileMid", 0.9),
    profileBottom: num("profileBottom", 0.8),
    waist: num("waist", 0.8),
    bandTopShare: num("bandTopShare", 0.33),
    edgeHorizRatio: num("edgeHorizRatio", 0.5),
    screenShare: num("screenShare", 0),
    centroidY: num("centroidY", 0.5),
    shapeGrid: gridNum("shapeGrid", 16, 0),
    lumGrid: gridNum("lumGrid", 64, 0.4),
  };
  // 关键字段全缺 → 视为没传
  if (o.aspect === undefined && o.fill === undefined && o.coverage === undefined) return null;
  return f;
}

export function emptyFeatures(gw: number, gh: number): ImageFeatures {
  return {
    gridW: gw,
    gridH: gh,
    bgLuminance: 0,
    bgSaturation: 0,
    coverage: 0,
    aspect: 1,
    fill: 0,
    meanLuminance: 0,
    meanSaturation: 0,
    lightRatio: 0,
    darkRatio: 0,
    brightRect: 0,
    screenAspect: 0,
    circularity: 0,
    symmetry: 0,
    edgeDensity: 0,
    blobCount: 0,
    blobPairRatio: 0,
    hueSpread: 0,
    darkSpotTop: 0,
    hueMean: 0,
    colorfulness: 0,
    contrast: 0,
    texture: 0,
    profileTop: 0,
    profileMid: 0,
    profileBottom: 0,
    waist: 0,
    bandTopShare: 0,
    edgeHorizRatio: 0,
    screenShare: 0,
    centroidY: 0,
    shapeGrid: new Array(16).fill(0),
    lumGrid: new Array(64).fill(0),
  };
}
