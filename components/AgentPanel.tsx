"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GROUP_META, ZOO_MAP, zooToProductSpec } from "@/lib/zoo";
import { BUILTIN_MODEL, FEATURE_FIELDS, type ImageFeatures, type ScoreDetail } from "@/lib/localVision";
import { extractFeatures, loadImage } from "@/lib/visionFeatures";
import { synthProduct } from "@/lib/synth";
import type { RecognitionRecord } from "@/lib/exporters";
import ExportMenu from "./ExportMenu";

export interface RecognizeResult {
  ok: boolean;
  productId: string;
  productName?: string;
  confidence: number;
  source: "builtin" | "platform" | "custom";
  reasoning: string;
  observedParts: string[];
  group?: string;
  groupLabel?: string;
  groupProbability?: number;
  candidates?: { productId: string; name: string; group: string; probability: number }[];
  hasModel3d?: boolean;
  model?: string;
  latencyMs?: number;
  features?: ImageFeatures;
  signals?: ScoreDetail[];
  probabilities?: Record<string, number>;
  error?: string;
  hint?: string;
  code?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onApply: (productId: string) => void;
}

type Status = "idle" | "ready" | "uploading" | "done" | "error";
type Mode = "builtin" | "platform" | "custom";

const MODE_LABEL: Record<Mode, string> = { builtin: "内置基础模型", platform: "平台网关", custom: "自定义模型" };

interface Capabilities {
  platform: { ready: boolean; model: string | null; providers: string[]; envKeyInjected: boolean };
  custom: { ready: boolean; baseUrl: string | null; model: string | null };
}

interface ModelCard {
  id: string;
  version: string;
  classes: number;
  groups: number;
  featureDims: number;
  samples: number;
  metrics: { top1: number; top3: number; groupTop1: number };
}

interface LlmConfig {
  mode: Mode;
  platformModel: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

const STORAGE_KEY = "td-agent-model-v2";
const DEF: LlmConfig = { mode: "builtin", platformModel: "", baseUrl: "", model: "", apiKey: "" };

const PLATFORM_PRESETS = [
  { label: "GPT-4o", model: "openai/gpt-4o" },
  { label: "Claude Sonnet 4", model: "anthropic/claude-sonnet-4" },
];

const CUSTOM_PRESETS = [
  { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o" },
  { label: "通义千问 VL", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-vl-max" },
  { label: "智谱 GLM-4V", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4v-plus" },
  { label: "本地 vLLM / Ollama", baseUrl: "http://127.0.0.1:8000/v1", model: "" },
];

/** 本地压缩为 ≤1024px 的 JPEG dataURL，减少上传体积 */
async function compress(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("读取文件失败"));
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const x = c.getContext("2d");
  if (!x) return dataUrl;
  x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

/**
 * 示例图种子：每个品类固定一个已在 320px 管线里验证过"能认对自己"的种子
 * （cache/pick-seed.ts 逐一扫过 40 个候选）。用固定种子而不是随机，
 * 是为了让示例每次都稳定复现，不被随机构图带偏。
 */
const DEMO_SEED: Record<string, number> = {
  earbuds: 20261209,
  phone: 20261220,
  watch: 20261230,
};

/**
 * 生成一张示例图：直接用训练同源的程序化渲染器画一张"产品照"
 * （合成数据训练 + 合成示例，链路完全自洽，也不依赖任何外部图片资源）
 */
function sampleImage(productId = "earbuds"): string {
  const prod = ZOO_MAP[productId] ?? ZOO_MAP.earbuds;
  if (!prod) return "";
  const size = 320;
  const img = synthProduct(prod, DEMO_SEED[productId] ?? 20261209, "studio", size);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), size, size), 0, 0);
  return canvas.toDataURL("image/png");
}

function loadConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem("td-agent-model-v1");
    if (!raw) return DEF;
    const parsed = JSON.parse(raw) as Partial<LlmConfig>;
    const mode: Mode = parsed.mode === "custom" ? "custom" : parsed.mode === "platform" ? "platform" : "builtin";
    return {
      mode,
      platformModel: typeof parsed.platformModel === "string" ? parsed.platformModel : "",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
    };
  } catch {
    return DEF;
  }
}

/** 识别结果 → 导出用的精简记录 */
function toRecord(r: RecognizeResult): RecognitionRecord {
  return {
    productId: r.productId,
    productName: r.productName,
    confidence: r.confidence,
    source: r.source,
    model: r.model,
    reasoning: r.reasoning,
    observedParts: r.observedParts,
    latencyMs: r.latencyMs,
    features: r.features,
    signals: r.signals,
    probabilities: r.probabilities,
  };
}

export default function AgentPanel({ open, onClose, onApply }: Props) {
  const [image, setImage] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [hint, setHint] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<RecognizeResult | null>(null);
  const [error, setError] = useState("");
  const [errorHint, setErrorHint] = useState("");
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [card, setCard] = useState<ModelCard | null>(null);
  const [cfg, setCfg] = useState<LlmConfig>(DEF);
  const [showSettings, setShowSettings] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // 载入本地保存的模型配置
  useEffect(() => {
    setCfg(loadConfig());
  }, []);

  // 拉取服务端通道状态
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/agent/recognize")
      .then((r) => r.json())
      .then((d: { capabilities?: Capabilities; model?: ModelCard }) => {
        if (!alive) return;
        if (d?.capabilities) setCaps(d.capabilities);
        if (d?.model) setCard(d.model);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);

  // 服务端已注入的模型名作为默认值（内置基础模型始终可用，所以不再强制展开设置面板）
  const seeded = useRef(false);
  useEffect(() => {
    if (!caps || seeded.current) return;
    seeded.current = true;
    setCfg((prev) => {
      if (prev.platformModel || !caps.platform.model) return prev;
      const next = { ...prev, platformModel: caps.platform.model as string };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* 忽略 */
      }
      return next;
    });
  }, [caps]);

  const persist = (next: LlmConfig) => {
    setCfg(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* 忽略隐私模式写入失败 */
    }
  };

  const llmPayload = () => {
    if (cfg.mode === "builtin") return { mode: "builtin" as const, model: `${BUILTIN_MODEL.id}@${BUILTIN_MODEL.version}` };
    if (cfg.mode === "platform") return { mode: "platform" as const, model: cfg.platformModel.trim() };
    return { mode: "custom" as const, baseUrl: cfg.baseUrl.trim(), model: cfg.model.trim(), apiKey: cfg.apiKey.trim() };
  };

  const configured =
    cfg.mode === "builtin"
      ? true
      : cfg.mode === "platform"
        ? Boolean(cfg.platformModel.trim())
        : Boolean(cfg.baseUrl.trim() && cfg.model.trim());

  const testConnection = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const r = await fetch("/api/agent/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ llm: llmPayload() }),
      });
      const d = (await r.json()) as { ok: boolean; latencyMs?: number; model?: string; error?: string; hint?: string };
      if (d.ok) setTestMsg({ ok: true, text: `连接正常 · ${d.model} · ${d.latencyMs}ms` });
      else setTestMsg({ ok: false, text: [d.error, d.hint].filter(Boolean).join("｜") });
    } catch (e) {
      setTestMsg({ ok: false, text: e instanceof Error ? e.message : "测试失败" });
    } finally {
      setTesting(false);
    }
  };

  const load = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("请选择图片文件（JPG / PNG / WebP）");
      setErrorHint("");
      setStatus("error");
      return;
    }
    setStatus("uploading");
    setError("");
    setErrorHint("");
    try {
      const url = await compress(file);
      setImage(url);
      setFileName(file.name);
      setResult(null);
      setStatus("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "图片处理失败");
      setStatus("error");
    }
  }, []);

  const recognize = async () => {
    if (!image) return;
    setStatus("uploading");
    setError("");
    setErrorHint("");
    try {
      // 内置基础模型：先在浏览器侧提取 18 维图像特征，再由服务端本地推理
      let features: ImageFeatures | undefined;
      if (cfg.mode === "builtin") {
        try {
          features = extractFeatures(await loadImage(image));
        } catch {
          throw new Error("图片解码失败，请换一张 JPG / PNG 图片");
        }
      }
      const r = await fetch("/api/agent/recognize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, hint: hint.trim() || undefined, features, llm: llmPayload() }),
      });
      const data = (await r.json()) as RecognizeResult;
      if (!r.ok || !data.ok) {
        setError(data.error || `请求失败 (${r.status})`);
        setErrorHint(data.hint || "");
        setResult(null);
        setStatus("error");
        return;
      }
      setResult(data);
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "网络错误");
      setErrorHint("");
      setStatus("error");
    }
  };

  if (!open) return null;

  const zoo = result ? ZOO_MAP[result.productId] : null;
  const product = result ? zooToProductSpec(result.productId) : null;
  const groupLabel = result?.groupLabel ?? (zoo ? GROUP_META[zoo.group].label : "");
  const builtinModelId = `${BUILTIN_MODEL.id}@${BUILTIN_MODEL.version}`;
  const activeModel =
    cfg.mode === "builtin"
      ? builtinModelId
      : cfg.mode === "platform"
        ? cfg.platformModel.trim() || "未填写模型"
        : cfg.model.trim() || "未填写模型";
  const modeLabel = MODE_LABEL[cfg.mode];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="glass fade-up flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-700/60 px-5 py-4">
          <div>
            <div className="panel-title">Agent · Image Recognition</div>
            <h2 className="text-lg font-semibold text-white">上传产品图片，由 Agent 识别</h2>
          </div>
          <div className="flex items-center gap-2">
            <button className={`btn ${showSettings ? "btn-primary" : ""}`} onClick={() => setShowSettings((v) => !v)}>
              模型设置
            </button>
            <button className="btn" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        {/* 当前通道状态条 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-700/40 bg-slate-900/40 px-5 py-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 ${
              configured ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${configured ? "bg-emerald-400" : "bg-amber-400"}`} />
            {modeLabel}
          </span>
          <span className="font-mono text-slate-300">{activeModel}</span>
          {cfg.mode === "builtin" && <span className="text-emerald-300/80">· {BUILTIN_MODEL.note}</span>}
          {cfg.mode === "custom" && cfg.baseUrl && <span className="truncate text-slate-500">{cfg.baseUrl}</span>}
          {!configured && <span className="text-amber-300/90">· 未配置，识别前请先填写模型</span>}
        </div>

        {/* 模型设置 */}
        {showSettings && (
          <div className="max-h-[46dvh] shrink-0 overflow-y-auto border-b border-slate-700/40 bg-slate-900/60 px-5 py-4">
            <div className="mb-3 inline-flex rounded-lg border border-slate-700 p-0.5">
              {(["builtin", "platform", "custom"] as Mode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => persist({ ...cfg, mode: m })}
                  className={`rounded-md px-3 py-1 text-xs transition-colors ${
                    cfg.mode === m ? "bg-sky-500/20 text-sky-200" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {MODE_LABEL[m]}
                </button>
              ))}
            </div>

            {cfg.mode === "builtin" ? (
              <div className="flex flex-col gap-2">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm text-emerald-200">{builtinModelId}</span>
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">默认基础模型</span>
                    <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-[10px] text-slate-300">
                      {BUILTIN_MODEL.featureDims} 维特征
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-300">{BUILTIN_MODEL.description}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-emerald-300/80">
                    开箱即用：不需要 API Key，不联网，图片只在浏览器内缩放并计算特征；推理在服务端本地完成，结果稳定可复现。
                  </p>
                </div>
                <div>
                  <div className="mb-1 text-[11px] text-slate-400">参与推理的特征</div>
                  <div className="flex flex-wrap gap-1">
                    {FEATURE_FIELDS.map((f) => (
                      <span key={f.key} className="rounded-md border border-slate-700 bg-slate-950/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {f.key}
                      </span>
                    ))}
                  </div>
                </div>
                {result?.signals && result.signals.length > 0 && (
                  <div>
                    <div className="mb-1 text-[11px] text-slate-400">上次识别的判定依据</div>
                    <ul className="space-y-0.5">
                      {result.signals.map((s) => (
                        <li key={s.label} className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span className="truncate">{s.label}</span>
                          <span className="shrink-0 font-mono text-sky-300">+{s.value.toFixed(2)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : cfg.mode === "platform" ? (
              <div className="flex flex-col gap-2">
                <label className="text-xs text-slate-400">模型 ID（provider/model）</label>
                <input
                  value={cfg.platformModel}
                  onChange={(e) => persist({ ...cfg, platformModel: e.target.value })}
                  placeholder="openai/gpt-4o"
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 font-mono text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-sky-400"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {PLATFORM_PRESETS.map((p) => (
                    <button
                      key={p.model}
                      onClick={() => persist({ ...cfg, platformModel: p.model })}
                      className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-200 hover:bg-sky-500/20"
                    >
                      {p.label}
                    </button>
                  ))}
                  <span className="text-[11px] text-slate-500">
                    可用供应商：{(caps?.platform.providers ?? []).join(" / ") || "openai / anthropic / deepseek / hunyuan / moonshot"}
                  </span>
                </div>
                {caps && !caps.platform.envKeyInjected && (
                  <p className="text-[11px] leading-relaxed text-amber-300/90">
                    本地开发未注入网关凭证，平台网关通道不可用；部署到 Makers 后自动注入。本地可先用「自定义模型」。
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-slate-500">
                  平台网关使用项目接入的供应商密钥。若提示未配置密钥，需先在 Makers 控制台为该供应商配置 API Key，或改用自定义模型。
                </p>
              </div>
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                <div className="flex flex-col gap-1 md:col-span-2">
                  <label className="text-xs text-slate-400">Base URL（OpenAI 兼容端点）</label>
                  <input
                    value={cfg.baseUrl}
                    onChange={(e) => persist({ ...cfg, baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 font-mono text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-sky-400"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-slate-400">模型名</label>
                  <input
                    value={cfg.model}
                    onChange={(e) => persist({ ...cfg, model: e.target.value })}
                    placeholder="gpt-4o"
                    className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 font-mono text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-sky-400"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-slate-400">API Key</label>
                  <div className="relative">
                    <input
                      value={cfg.apiKey}
                      onChange={(e) => persist({ ...cfg, apiKey: e.target.value })}
                      type={showKey ? "text" : "password"}
                      placeholder="sk-..."
                      className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950/70 pl-3 pr-14 font-mono text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-sky-400"
                    />
                    <button
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-1 top-1 h-7 rounded-md px-2 text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      {showKey ? "隐藏" : "显示"}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 md:col-span-2">
                  {CUSTOM_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => persist({ ...cfg, baseUrl: p.baseUrl, model: p.model || cfg.model })}
                      className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-200 hover:bg-sky-500/20"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 md:col-span-2">
                  支持任意 OpenAI 兼容的 /chat/completions 端点，可用于自建或微调后的视觉模型。密钥仅保存在本机浏览器，只在识别时经本站接口转发，不写入服务端。
                </p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn" disabled={testing || !configured} onClick={testConnection}>
                {testing ? (
                  <>
                    <span className="spin inline-block h-3.5 w-3.5 rounded-full border-2 border-white/40 border-t-white" />
                    测试中…
                  </>
                ) : (
                  "测试连接"
                )}
              </button>
              {testMsg && (
                <span className={`text-[11px] leading-relaxed ${testMsg.ok ? "text-emerald-300" : "text-rose-300"}`}>{testMsg.text}</span>
              )}
            </div>
          </div>
        )}

        <div className="grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
          {/* 上传区 */}
          <div className="flex flex-col gap-3">
            <div
              className={`relative flex h-52 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition-colors ${
                drag ? "border-sky-400 bg-sky-500/10" : "border-slate-600 hover:border-sky-400/70"
              }`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files?.[0];
                if (f) load(f);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) load(f);
                  e.target.value = "";
                }}
              />
              {image ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt="预览" className="h-full w-full object-contain" />
                  {status === "uploading" && (
                    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-sky-500/10">
                      <div className="scan h-full w-full bg-gradient-to-b from-transparent via-sky-400/50 to-transparent" />
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center text-sm text-slate-400">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/40 text-sky-400">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3M12 4v12M7 9l5-5 5 5" />
                    </svg>
                  </div>
                  点击或拖拽图片到此处
                  <div className="mt-1 text-xs text-slate-500">支持 JPG / PNG / WebP，本地压缩至 1024px 后上传</div>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="truncate">{fileName ? `已选择：${fileName}` : "尚未选择图片"}</span>
              <button
                className="shrink-0 rounded-md border border-slate-700 px-2 py-0.5 text-[11px] text-slate-400 hover:border-sky-400/60 hover:text-sky-300"
                onClick={() => {
                  const s = sampleImage();
                  if (!s) return;
                  setImage(s);
                  setFileName("sample-synthetic.png");
                  setResult(null);
                  setError("");
                  setStatus("ready");
                }}
              >
                用示例图试用（合成）
              </button>
            </div>
            <input
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="可选提示，例如：这是一款降噪耳机的充电仓"
              className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900/70 px-3 text-sm text-slate-200 outline-none placeholder:text-slate-500 focus:border-sky-400"
            />
            <button className="btn btn-primary justify-center" disabled={!image || status === "uploading" || !configured} onClick={recognize}>
              {status === "uploading" ? (
                <>
                  <span className="spin inline-block h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                  Agent 识别中…
                </>
              ) : (
                "开始识别"
              )}
            </button>
            {!configured && <div className="text-xs text-amber-300/90">请先在「模型设置」里选择通道并填写模型。</div>}
          </div>

          {/* 结果区 */}
          <div className="flex flex-col rounded-xl border border-slate-700/70 bg-slate-900/40 p-4">
            {!result ? (
              <div className="flex flex-1 flex-col justify-center gap-2 text-sm text-slate-400">
                <div className="panel-title">识别结果</div>
                {status === "error" ? (
                  <>
                    <div className="text-rose-400">{error}</div>
                    {errorHint && <div className="text-[11px] leading-relaxed text-slate-500">{errorHint}</div>}
                    <button className="btn mt-1 self-start" onClick={() => setShowSettings(true)}>
                      打开模型设置
                    </button>
                  </>
                ) : (
                  <div>上传图片并点击「开始识别」后，Agent 将返回产品类型、置信度与图中可见部件。</div>
                )}
                <details className="mt-3 text-xs text-slate-500">
                  <summary className="cursor-pointer text-slate-400">接口契约（供外部 Agent 调用）</summary>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-sky-200">
                    {`POST /api/agent/recognize
{ "image": "<dataURL>", "hint"?: "string",
  "features"?: { … },            // builtin 必填（108 维特征）
  "llm"?: { "mode": "builtin"|"platform"|"custom",
            "model": "provider/model",
            "baseUrl"?: "...", "apiKey"?: "..." } }

POST /api/agent/test   → 连通性检测
GET  /api/agent/recognize → 契约 + 通道状态`}
                  </pre>
                </details>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="panel-title">识别结果</div>
                    <div className="mt-1 text-xl font-semibold text-white">{product?.name ?? result.productId}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                      {groupLabel && (
                        <span className="rounded border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-[11px] text-sky-200">
                          {groupLabel}
                        </span>
                      )}
                      <span>{product?.en}</span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                      result.source === "builtin"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : result.source === "platform"
                          ? "bg-sky-500/15 text-sky-300"
                          : "bg-violet-500/15 text-violet-300"
                    }`}
                  >
                    {MODE_LABEL[result.source]}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>置信度</span>
                    <span className="font-mono text-sky-300">{Math.round(result.confidence * 100)}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-500"
                      style={{ width: `${Math.max(2, Math.round(result.confidence * 100))}%` }}
                    />
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">{result.reasoning || "模型未给出说明"}</p>
                {result.observedParts.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs text-slate-400">图中可见部件</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {result.observedParts.map((p) => (
                        <span key={p} className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs text-sky-200">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500">
                  <span className="font-mono">{result.model}</span>
                  {typeof result.latencyMs === "number" && <span>{result.latencyMs} ms</span>}
                  {result.confidence < 0.45 && <span className="text-amber-400/90">置信度偏低，可补充提示后重试</span>}
                </div>
                {result.candidates && result.candidates.length > 1 && (
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>候选产品</span>
                      <span className="text-[11px] text-slate-500">100 类模型 · 前 {result.candidates.length}</span>
                    </div>
                    <div className="mt-1 space-y-1">
                      {result.candidates.map((c, i) => (
                        <div key={c.productId} className="flex items-center gap-2 text-[11px]">
                          <span className={`w-14 shrink-0 truncate ${i === 0 ? "text-white" : "text-slate-400"}`}>{c.name}</span>
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-700/70">
                            <div
                              className={`h-full rounded-full ${i === 0 ? "bg-gradient-to-r from-sky-500 to-blue-500" : "bg-slate-500/70"}`}
                              style={{ width: `${Math.max(2, Math.round(c.probability * 100))}%` }}
                            />
                          </div>
                          <span className="w-8 shrink-0 text-right font-mono text-slate-500">{Math.round(c.probability * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {result.source === "builtin" && (
                  <details className="mt-2 text-[11px] text-slate-500">
                    <summary className="cursor-pointer text-slate-400">模型卡（100 类 · 训练与指标）</summary>
                    <div className="mt-1.5 space-y-1 rounded-lg bg-black/30 p-2 leading-relaxed">
                      <div className="flex justify-between"><span>模型</span><span className="font-mono text-sky-300">{BUILTIN_MODEL.id}@{BUILTIN_MODEL.version}</span></div>
                      <div className="flex justify-between"><span>类别 / 大类</span><span className="text-slate-300">{card?.classes ?? 100} / {card?.groups ?? 10}</span></div>
                      <div className="flex justify-between"><span>特征维度</span><span className="text-slate-300">{card?.featureDims ?? BUILTIN_MODEL.featureDims}（28 标量 + 16 轮廓 + 64 亮度）</span></div>
                      <div className="flex justify-between"><span>训练样本</span><span className="text-slate-300">{card ? `${card.samples.toLocaleString()} 张合成图` : "—"}</span></div>
                      <div className="flex justify-between">
                        <span>合成留出集 top-1 / top-3</span>
                        <span className="text-slate-300">{card ? `${Math.round(card.metrics.top1 * 100)}% / ${Math.round(card.metrics.top3 * 100)}%` : "—"}</span>
                      </div>
                      <div className="flex justify-between"><span>大类准确率</span><span className="text-slate-300">{card ? `${Math.round(card.metrics.groupTop1 * 100)}%` : "—"}</span></div>
                      <div className="pt-1 text-[10px] text-slate-500">合成数据训练，真实照片以大类和前 3 候选呈现</div>
                    </div>
                  </details>
                )}
                {result.features && (
                  <details className="mt-2 text-[11px] text-slate-500">
                    <summary className="cursor-pointer text-slate-400">图像特征（{BUILTIN_MODEL.featureDims} 维，可复现）</summary>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 rounded-lg bg-black/30 p-2 font-mono">
                      {FEATURE_FIELDS.map((f) => (
                        <div key={f.key} className="flex items-center justify-between gap-2">
                          <span className="truncate text-slate-500">{f.key}</span>
                          <span className="shrink-0 text-sky-300">{String(result.features?.[f.key])}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                {product && (
                  <div className="mt-2 text-xs text-slate-500">
                    将加载 {product.parts.length} 个部件：{product.parts.map((p) => p.name).join("、")}
                  </div>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  <button className="btn flex-1 justify-center" onClick={recognize} disabled={status === "uploading"}>
                    重新识别
                  </button>
                  {result.hasModel3d ? (
                    <button className="btn btn-primary flex-1 justify-center" onClick={() => onApply(result.productId)}>
                      加载 3D 拆解
                    </button>
                  ) : (
                    <button className="btn flex-1 justify-center" disabled title="该产品暂无 Three.js 拆解模型">
                      暂无 3D 模型
                    </button>
                  )}
                  {product && <ExportMenu product={product} recognition={toRecord(result)} label="导出" />}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
