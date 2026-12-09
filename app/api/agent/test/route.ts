import { NextRequest } from "next/server";
import { isProblem, resolveTarget, testTarget, LlmError, type LlmInput } from "@/lib/llm";
import { BUILTIN_MODEL, sanitizeFeatures } from "@/lib/localVision";
import { classify } from "@/lib/visionModel";

/**
 * 模型连通性测试
 * POST /api/agent/test   body: { llm?: { mode, baseUrl, apiKey, model } }
 * 用一次最小文本请求验证 Base URL / 密钥 / 模型名是否都可用。
 * builtin 通道不需要网络，这里对模型做一次自检（用固定特征跑一遍推理）。
 */

type Mode = "builtin" | "platform" | "custom";

/** 自检用的固定特征：模拟一台竖屏手机，验证打分链路没被破坏 */
const SELF_TEST_FEATURES = {
  gridW: 72,
  gridH: 96,
  bgLuminance: 0.08,
  bgSaturation: 0.05,
  coverage: 0.46,
  aspect: 0.5,
  fill: 0.93,
  meanLuminance: 0.42,
  meanSaturation: 0.12,
  lightRatio: 0.18,
  darkRatio: 0.55,
  brightRect: 0.34,
  screenAspect: 0.52,
  circularity: 0.2,
  symmetry: 0.93,
  edgeDensity: 0.09,
  blobCount: 1,
  hueSpread: 0.22,
  darkSpotTop: 0.12,
  hueMean: 0.58,
  colorfulness: 0.1,
  contrast: 0.21,
  texture: 0.03,
  profileTop: 0.92,
  profileMid: 0.98,
  profileBottom: 0.9,
  waist: 0.88,
  bandTopShare: 0.3,
  edgeHorizRatio: 0.48,
  screenShare: 0.72,
  centroidY: 0.5,
  shapeGrid: [0.3, 0.9, 0.9, 0.3, 0.2, 1, 1, 0.2, 0.2, 1, 1, 0.2, 0.35, 0.95, 0.95, 0.35],
  lumGrid: [
    0.1, 0.12, 0.12, 0.11, 0.12, 0.12, 0.12, 0.1,
    0.12, 0.14, 0.15, 0.14, 0.15, 0.15, 0.14, 0.12,
    0.62, 0.7, 0.72, 0.72, 0.72, 0.72, 0.7, 0.62,
    0.68, 0.78, 0.8, 0.8, 0.8, 0.8, 0.78, 0.68,
    0.66, 0.76, 0.78, 0.78, 0.78, 0.78, 0.76, 0.66,
    0.6, 0.68, 0.7, 0.7, 0.7, 0.7, 0.68, 0.6,
    0.2, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.2,
    0.12, 0.13, 0.14, 0.14, 0.14, 0.14, 0.13, 0.12,
  ],
};

export async function POST(req: NextRequest) {
  let body: { llm?: (LlmInput & { mode?: Mode }) | null };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const mode: Mode = body?.llm?.mode ?? "builtin";

  if (mode === "builtin") {
    const started = Date.now();
    const features = sanitizeFeatures(SELF_TEST_FEATURES);
    if (!features) {
      return Response.json({ ok: false, code: "SELFTEST_FAILED", error: "内置模型特征解析异常" });
    }
    const pred = classify(features);
    return Response.json({
      ok: true,
      source: "builtin",
      model: `${BUILTIN_MODEL.id}@${BUILTIN_MODEL.version}`,
      baseUrl: "local://inference",
      latencyMs: Date.now() - started,
      reply: `自检样本 → ${pred.candidates?.[0]?.name ?? pred.productId} ${Math.round(pred.confidence * 100)}%（${pred.groupProbability ? `${Math.round(pred.groupProbability * 100)}% 大类` : pred.group}）`,
      offline: true,
    });
  }

  const target = resolveTarget({ ...body?.llm, mode } as LlmInput);
  if (isProblem(target)) {
    return Response.json({ ok: false, code: target.code, error: target.error, hint: target.hint });
  }

  try {
    const { latencyMs, reply } = await testTarget(target);
    return Response.json({
      ok: true,
      source: target.mode,
      model: target.model,
      baseUrl: target.baseUrl,
      latencyMs,
      reply,
    });
  } catch (e) {
    const err = e instanceof LlmError ? e : new LlmError(e instanceof Error ? e.message : "连接失败");
    return Response.json({
      ok: false,
      code: `UPSTREAM_${err.status || 0}`,
      source: target.mode,
      model: target.model,
      error: err.message,
      hint: err.detail || undefined,
    });
  }
}
