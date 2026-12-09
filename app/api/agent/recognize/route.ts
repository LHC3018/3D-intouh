import { NextRequest } from "next/server";
import { GROUP_META, ZOO, ZOO_GROUPS, ZOO_IDS, ZOO_MAP, type ZooGroup } from "@/lib/zoo";
import { isProblem, resolveTarget, serverCapabilities, visionChat, LlmError, type LlmInput } from "@/lib/llm";
import { BUILTIN_MODEL, FEATURE_FIELDS, sanitizeFeatures, type ImageFeatures, type ScoreDetail } from "@/lib/localVision";
import { MODEL_CARD, MODEL_NAME, ZOO_CLASSES, classify } from "@/lib/visionModel";

/**
 * Agent 识别接口
 *
 * POST /api/agent/recognize
 *   body: {
 *     image: dataURL,
 *     hint?: string,
 *     features?: ImageFeatures,          // builtin 通道必需（客户端提取）
 *     llm?: { mode: "builtin" | "platform" | "custom", model?, baseUrl?, apiKey? }
 *   }
 * GET  /api/agent/recognize   返回接口契约 + 通道能力状态 + 模型卡
 */

export type RecognizeSource = "builtin" | "platform" | "custom";

export interface RecognizeResult {
  ok: boolean;
  productId: string;
  productName?: string;
  confidence: number;
  /** builtin = 内置基础模型；platform = 平台网关；custom = 自定义/自训练模型 */
  source: RecognizeSource;
  reasoning: string;
  observedParts: string[];
  /** 大类（10 类）与其概率 */
  group?: string;
  groupLabel?: string;
  groupProbability?: number;
  /** 前 3 候选产品 */
  candidates?: { productId: string; name: string; group: string; probability: number }[];
  /** 该产品是否带 Three.js 拆解模型 */
  hasModel3d?: boolean;
  model?: string;
  latencyMs?: number;
  /** builtin 通道回显的图像特征与判定依据，便于复现与导出 */
  features?: ImageFeatures;
  signals?: ScoreDetail[];
  probabilities?: Record<string, number>;
  error?: string;
  hint?: string;
  code?: string;
}

type Mode = "builtin" | "platform" | "custom";
interface Body {
  image?: unknown;
  hint?: unknown;
  features?: unknown;
  llm?: (LlmInput & { mode?: Mode }) | null;
}

const catalogBrief = ZOO_GROUPS.map((g) => {
  const items = ZOO.filter((p) => p.group === g.id)
    .map((p) => `${p.id}（${p.name}）`)
    .join("、");
  return `- ${g.label}：${items}`;
}).join("\n");

const SYSTEM_PROMPT = `你是一名消费电子产品拆解分析 Agent，负责识别用户上传的产品照片属于哪一类产品。

可选产品（共 ${ZOO.length} 类，按大类分组，括号内为 id）：
${catalogBrief}

要求：
1. 判断图片中的产品最接近上面哪一种，只允许输出上述 id 之一。
2. 如果图片明显不在这个范围内，仍然输出最接近的一个，并把 confidence 压到 0.3 以下。
3. observedParts 列出图中真实可见的部件（如"屏幕""摄像头模组""充电仓上盖"），不要编造看不到的部件。
4. reasoning 用中文，40 字以内，说明判断依据（形态、比例、可见特征）。

只输出一个 JSON 对象，不要输出任何其他内容：
{"productId":"<上表中的某个 id>","confidence":0.0,"reasoning":"...","observedParts":["..."]}`;

function parseModelJson(text: string) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new LlmError("模型未按 JSON 格式返回", 502, cleaned.slice(0, 300));
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as {
      productId?: string;
      confidence?: number;
      reasoning?: string;
      observedParts?: unknown;
    };
  } catch {
    throw new LlmError("模型返回的 JSON 无法解析", 502, cleaned.slice(start, start + 300));
  }
}

export async function GET() {
  const caps = serverCapabilities();
  return Response.json({
    ok: true,
    endpoint: "/api/agent/recognize",
    method: "POST",
    modes: {
      builtin: {
        label: BUILTIN_MODEL.label,
        model: MODEL_NAME,
        requires: "features（客户端提取的图像特征），无需密钥、无需联网",
        description: BUILTIN_MODEL.description,
        featureFields: FEATURE_FIELDS.map((f) => f.key),
        gridFields: ["shapeGrid[16]", "lumGrid[64]"],
        modelCard: MODEL_CARD,
      },
      platform: {
        label: "平台网关",
        requires: "llm.model（provider/model 格式），部署时注入 AI_GATEWAY_*",
        providers: caps.platform.providers,
        ready: caps.platform.ready,
      },
      custom: {
        label: "自定义模型",
        requires: "llm.baseUrl + llm.model（+ apiKey，自建端点可免）",
        ready: caps.custom.ready,
      },
    },
    request: {
      image: "string · 图片 dataURL（建议 ≤1024px JPEG）",
      hint: "string? · 可选文字提示",
      features: "object? · builtin 通道必填，108 维图像特征（28 标量 + 4×4 轮廓网格 + 8×8 亮度网格，见 modes.builtin.featureFields）",
      llm: {
        mode: '"builtin" | "platform" | "custom"（默认 builtin）',
        model: "string · platform 需 provider/model；custom 为服务商模型名",
        baseUrl: "string? · 仅 custom：OpenAI 兼容端点，如 https://api.openai.com/v1",
        apiKey: "string? · 仅 custom：你自己的密钥，仅用于本次转发",
      },
    },
    response: {
      ok: "boolean",
      productId: "100 类产品 id 之一（见 products）",
      confidence: "number 0-1",
      group: "大类 id",
      candidates: "前 3 候选（含概率）",
      hasModel3d: "boolean · 是否可以加载 3D 拆解",
      source: '"builtin" | "platform" | "custom"',
      model: "string · 本次实际调用的模型",
      reasoning: "string · 识别依据",
      observedParts: "string[] · 图中可见部件",
      features: "object? · builtin 通道回显特征",
      signals: "array? · builtin 通道的关键判定依据",
      latencyMs: "number · 耗时",
    },
    model: MODEL_CARD,
    stats: { products: ZOO.length, groups: ZOO_GROUPS.length, withModel3d: ZOO.filter((p) => p.model3d).length },
    products: ZOO_CLASSES.map((p) => ({ ...p, groupLabel: GROUP_META[p.group]?.label })),
  });
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return Response.json({ ok: false, error: "请求体不是合法 JSON" } satisfies Partial<RecognizeResult>, { status: 400 });
  }

  const image = body?.image;
  if (typeof image !== "string" || !image.startsWith("data:image/")) {
    return Response.json({ ok: false, error: "image 必须是 data:image/ 开头的 dataURL" } satisfies Partial<RecognizeResult>, {
      status: 400,
    });
  }
  if (image.length > 6_000_000) {
    return Response.json({ ok: false, error: "图片过大，请压缩到 1024px 以内" } satisfies Partial<RecognizeResult>, { status: 413 });
  }

  const hint = typeof body?.hint === "string" ? body.hint.slice(0, 200) : "";
  const mode: Mode = body?.llm?.mode ?? "builtin";

  // ---------------- 内置基础模型：服务端本地推理 ----------------
  if (mode === "builtin") {
    const started = Date.now();
    const features = sanitizeFeatures(body?.features);
    if (!features) {
      return Response.json({
        ok: false,
        code: "FEATURES_REQUIRED",
        error: "内置模型需要图像特征（features）",
        hint: "内置模型在浏览器侧提取特征后推理。请通过页面上的「AI 识别」调用；外部程序可先在客户端算出 60 维特征，随请求一起 POST（字段见 GET 契约）。",
        productId: "phone",
        confidence: 0,
        source: "builtin",
        model: MODEL_NAME,
        reasoning: "",
        observedParts: [],
      } satisfies RecognizeResult);
    }
    const pred = classify(features);
    const productId = ZOO_IDS.includes(pred.productId) ? pred.productId : "phone";
    const product = ZOO_MAP[productId];
    return Response.json({
      ok: true,
      productId,
      productName: product.name,
      confidence: pred.confidence,
      source: "builtin",
      reasoning: hint ? `${pred.reasoning}（已参考提示：${hint}）` : pred.reasoning,
      observedParts: pred.observedParts,
      group: pred.group,
      groupLabel: GROUP_META[pred.group as ZooGroup]?.label,
      groupProbability: pred.groupProbability,
      candidates: pred.candidates,
      hasModel3d: product.model3d,
      model: MODEL_NAME,
      latencyMs: Date.now() - started,
      features: pred.features,
      signals: pred.signals,
      probabilities: pred.probabilities,
    } satisfies RecognizeResult);
  }

  // ---------------- 外部模型：平台网关 / 自定义 ----------------
  const target = resolveTarget({ ...body?.llm, mode } as LlmInput);

  if (isProblem(target)) {
    return Response.json({
      ok: false,
      code: target.code,
      error: target.error,
      hint: target.hint,
      productId: "phone",
      confidence: 0,
      source: mode,
      reasoning: "",
      observedParts: [],
    } satisfies RecognizeResult);
  }

  const started = Date.now();
  try {
    const text = await visionChat(target, {
      system: SYSTEM_PROMPT,
      text: hint ? `识别这张产品图片。用户提示：${hint}` : "识别这张产品图片。",
      image,
    });
    const parsed = parseModelJson(text);
    const productId = ZOO_IDS.includes(parsed.productId ?? "") ? (parsed.productId as string) : "phone";
    const product = ZOO_MAP[productId];
    const observed = Array.isArray(parsed.observedParts) ? parsed.observedParts.map(String).filter(Boolean).slice(0, 12) : [];
    const confidence = Math.min(1, Math.max(0, Number(parsed.confidence) || 0));

    return Response.json({
      ok: true,
      productId,
      productName: product.name,
      confidence,
      source: target.mode,
      group: product.group,
      groupLabel: GROUP_META[product.group]?.label,
      groupProbability: confidence,
      candidates: [{ productId, name: product.name, group: GROUP_META[product.group]?.label ?? "", probability: confidence }],
      hasModel3d: product.model3d,
      reasoning: String(parsed.reasoning ?? "").slice(0, 300),
      observedParts: observed,
      model: target.model,
      latencyMs: Date.now() - started,
    } satisfies RecognizeResult);
  } catch (e) {
    const err = e instanceof LlmError ? e : new LlmError(e instanceof Error ? e.message : "模型调用失败");
    return Response.json({
      ok: false,
      code: `UPSTREAM_${err.status || 0}`,
      error: err.message,
      hint: err.detail || undefined,
      productId: "phone",
      confidence: 0,
      source: target.mode,
      model: target.model,
      reasoning: "",
      observedParts: [],
      latencyMs: Date.now() - started,
    } satisfies RecognizeResult);
  }
}
