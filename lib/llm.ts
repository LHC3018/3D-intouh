/**
 * 统一模型调用层（OpenAI 兼容 /chat/completions）
 *
 * 两条通道：
 * 1. platform —— 平台 AI Gateway（部署时自动注入 AI_GATEWAY_API_KEY / AI_GATEWAY_BASE_URL）
 * 2. custom   —— 用户自己的模型服务（自建 / 微调模型 / 任意 OpenAI 兼容端点）
 *
 * 解析优先级：请求内显式配置 > 环境变量
 */

export type LlmMode = "platform" | "custom";

export interface LlmInput {
  mode?: LlmMode;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface LlmTarget {
  mode: LlmMode;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 配置来源，用于前端展示 */
  from: "request" | "env";
}

export interface LlmProblem {
  error: string;
  hint?: string;
  code: "NOT_CONFIGURED" | "BAD_CONFIG";
}

/** 平台网关已支持的供应商前缀（模型名需写成 provider/model） */
export const PLATFORM_PROVIDERS = ["openai", "anthropic", "deepseek", "hunyuan", "moonshot"] as const;

const trimUrl = (u: string) => u.trim().replace(/\/+$/, "");

export const isProblem = (v: LlmTarget | LlmProblem): v is LlmProblem => (v as LlmProblem).error !== undefined;

/** 平台网关通道 */
function platformTarget(modelOverride?: string): LlmTarget | LlmProblem {
  const apiKey = process.env.AI_GATEWAY_API_KEY?.trim() ?? "";
  const baseUrl = process.env.AI_GATEWAY_BASE_URL?.trim() ?? "";
  const model = (modelOverride ?? process.env.AI_VISION_MODEL ?? "").trim();

  if (!apiKey || !baseUrl) {
    return {
      code: "NOT_CONFIGURED",
      error: "平台网关凭证未注入",
      hint: "AI_GATEWAY_API_KEY / AI_GATEWAY_BASE_URL 由平台在部署时自动注入。若本地开发未注入，请改用「自定义模型」通道。",
    };
  }
  if (!model) {
    return {
      code: "NOT_CONFIGURED",
      error: "未指定平台模型",
      hint: `请填写模型 ID，格式为 provider/model，可选供应商：${PLATFORM_PROVIDERS.join(" / ")}。例如 openai/gpt-4o。`,
    };
  }
  if (!model.includes("/")) {
    return {
      code: "BAD_CONFIG",
      error: `模型 ID 需为 provider/model 格式，当前为「${model}」`,
      hint: `可选供应商：${PLATFORM_PROVIDERS.join(" / ")}。例如 openai/gpt-4o、anthropic/claude-sonnet-4。`,
    };
  }
  return { mode: "platform", baseUrl: trimUrl(baseUrl), apiKey, model, from: modelOverride ? "request" : "env" };
}

/** 环境变量里的自定义模型通道 */
function customTargetFromEnv(): LlmTarget | null {
  const apiKey = process.env.CUSTOM_LLM_API_KEY?.trim() ?? "";
  const baseUrl = process.env.CUSTOM_LLM_BASE_URL?.trim() ?? "";
  const model = process.env.CUSTOM_LLM_MODEL?.trim() ?? "";
  if (!apiKey || !baseUrl || !model) return null;
  return { mode: "custom", baseUrl: trimUrl(baseUrl), apiKey, model, from: "env" };
}

/** 请求内传入的自定义模型配置 */
function customTargetFromRequest(input: LlmInput): LlmTarget | LlmProblem {
  const baseUrl = input.baseUrl?.trim() ?? "";
  const apiKey = input.apiKey?.trim() ?? "";
  const model = input.model?.trim() ?? "";
  if (!baseUrl || !model) {
    return { code: "BAD_CONFIG", error: "自定义模型缺少 Base URL 或模型名", hint: "Base URL 需为 OpenAI 兼容端点，例如 https://api.openai.com/v1。" };
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    return { code: "BAD_CONFIG", error: "Base URL 必须以 http:// 或 https:// 开头" };
  }
  if (!apiKey) {
    // 允许自建无鉴权端点：部分私有部署不带 key
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(baseUrl)) {
      return { code: "BAD_CONFIG", error: "缺少 API Key", hint: "若为自建无鉴权端点（如本机 vLLM / Ollama 网关），Base URL 使用 127.0.0.1 或 localhost 即可免 Key。" };
    }
  }
  return { mode: "custom", baseUrl: trimUrl(baseUrl), apiKey, model, from: "request" };
}

/** 解析本次调用应使用的模型通道 */
export function resolveTarget(input?: LlmInput | null): LlmTarget | LlmProblem {
  if (input && (input.mode === "custom" || (!input.mode && input.baseUrl))) {
    return customTargetFromRequest(input);
  }
  if (input && input.mode === "platform") {
    return platformTarget(input.model);
  }
  // 未显式指定：环境变量自定义模型优先，其次平台网关
  const envCustom = customTargetFromEnv();
  if (envCustom) return envCustom;
  if (process.env.AI_GATEWAY_API_KEY && process.env.AI_GATEWAY_BASE_URL) {
    return platformTarget();
  }
  return {
    code: "NOT_CONFIGURED",
    error: "尚未配置任何模型通道",
    hint: "在「模型设置」里选择平台网关并填写模型 ID，或切到自定义模型填入你自己的 Base URL / Key / 模型名。",
  };
}

/** 当前服务端已具备的通道（不含请求内临时配置） */
export function serverCapabilities() {
  const gatewayReady = Boolean(process.env.AI_GATEWAY_API_KEY && process.env.AI_GATEWAY_BASE_URL);
  const envCustom = customTargetFromEnv();
  return {
    platform: {
      ready: gatewayReady,
      model: process.env.AI_VISION_MODEL?.trim() || null,
      providers: [...PLATFORM_PROVIDERS],
      envKeyInjected: gatewayReady,
    },
    custom: envCustom
      ? { ready: true, baseUrl: envCustom.baseUrl, model: envCustom.model }
      : { ready: false, baseUrl: null, model: null },
  };
}

export class LlmError extends Error {
  status: number;
  detail: string;
  constructor(message: string, status = 0, detail = "") {
    super(message);
    this.name = "LlmError";
    this.status = status;
    this.detail = detail;
  }
}

/** 把上游返回翻成人话 */
function explain(status: number, raw: string): { message: string; hint?: string } {
  const lower = raw.toLowerCase();
  if (lower.includes("no active byok key")) {
    return {
      message: "平台网关还没有为该供应商配置密钥（BYOK）",
      hint: "到 EdgeOne Makers 控制台中为该项目配置对应供应商的 API Key，或改用「自定义模型」通道直接填你自己的 Key。",
    };
  }
  if (lower.includes("unsupported provider")) {
    return {
      message: "平台网关不支持该供应商前缀",
      hint: `可用供应商：${PLATFORM_PROVIDERS.join(" / ")}，模型名需写成 provider/model。`,
    };
  }
  if (lower.includes("must use provider/model")) {
    return { message: "模型 ID 格式不对", hint: "需写成 provider/model，例如 openai/gpt-4o。" };
  }
  switch (status) {
    case 401:
    case 403:
      return { message: `鉴权失败（${status}）`, hint: "API Key 无效、已过期或无权访问该模型。" };
    case 404:
      return { message: "端点不存在（404）", hint: "Base URL 通常需要带 /v1，例如 https://api.openai.com/v1。" };
    case 429:
      return { message: "触发限流（429）", hint: "稍后重试，或换一个配额更充裕的模型。" };
    default:
      if (status >= 500) return { message: `上游模型服务异常（${status}）`, hint: "稍后重试；若持续失败，检查模型名与服务商状态。" };
      return { message: `模型调用失败（${status || "网络错误"}）` };
  }
}

async function callChat(target: LlmTarget, body: Record<string, unknown>, timeoutMs: number) {
  const url = `${target.baseUrl}/chat/completions`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(target.apiKey ? { Authorization: `Bearer ${target.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new LlmError(
      timedOut ? `模型响应超时（${Math.round(timeoutMs / 1000)}s）` : "无法连接到模型服务",
      timedOut ? 504 : 0,
      `${url}${e instanceof Error ? ` · ${e.message}` : ""}`,
    );
  }
  const raw = await res.text();
  if (!res.ok) {
    const { message, hint } = explain(res.status, raw);
    throw new LlmError(hint ? `${message}｜${hint}` : message, res.status, raw.slice(0, 400));
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new LlmError("模型返回的不是合法 JSON", 502, raw.slice(0, 400));
  }
  const content = (data as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  // 少数实现把 content 拆成数组
  if (Array.isArray(content)) {
    const text = content
      .map((c) => (typeof c === "string" ? c : typeof (c as { text?: string })?.text === "string" ? (c as { text: string }).text : ""))
      .join("");
    if (text.trim()) return text;
  }
  throw new LlmError("模型未返回文本内容", 502, raw.slice(0, 400));
}

/** 视觉识别调用 */
export async function visionChat(target: LlmTarget, opts: { system: string; text: string; image: string; timeoutMs?: number }) {
  return callChat(
    target,
    {
      model: target.model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: "system", content: opts.system },
        {
          role: "user",
          content: [
            { type: "text", text: opts.text },
            { type: "image_url", image_url: { url: opts.image } },
          ],
        },
      ],
    },
    opts.timeoutMs ?? 45000,
  );
}

/** 连通性测试：最小文本请求，验证地址 / 密钥 / 模型名是否都对 */
export async function testTarget(target: LlmTarget) {
  const started = Date.now();
  const reply = await callChat(
    target,
    {
      model: target.model,
      max_tokens: 8,
      temperature: 0,
      messages: [{ role: "user", content: "只回复两个字母：ok" }],
    },
    20000,
  );
  return { latencyMs: Date.now() - started, reply: reply.trim().slice(0, 40) };
}
