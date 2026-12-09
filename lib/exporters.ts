/**
 * 导出层：把拆解数据（部件清单 + 可选识别结果）序列化成编程可直接使用的格式。
 *
 * 三种格式：
 * - ts   TypeScript 模块，带完整类型定义，可直接 import 进前端项目
 * - json 纯数据，适合任意语言 / 数据库 / 流水线
 * - py   Python 字典 + 辅助函数，适合做数据标注 / 模型训练侧使用
 *
 * 生成的内容只依赖运行时对象，不含任何外部资源引用。
 */

import type { Category, PartSpec, ProductSpec } from "./catalog";
import type { ImageFeatures, ScoreDetail } from "./localVision";

export type ExportFormat = "ts" | "json" | "py";

export interface RecognitionRecord {
  productId: string;
  productName?: string;
  confidence: number;
  source: string;
  model?: string;
  reasoning?: string;
  observedParts?: string[];
  latencyMs?: number;
  features?: ImageFeatures;
  signals?: ScoreDetail[];
  probabilities?: Record<string, number>;
}

export interface ExportedPart {
  id: string;
  name: string;
  en: string;
  category: Category;
  summary: string;
  params: Record<string, string>;
  explode: [number, number, number];
  color: string;
  label: [number, number, number];
  labelSide: string;
}

export interface ExportDoc {
  generator: string;
  generatedAt: string;
  product: {
    id: string;
    name: string;
    en: string;
    tagline: string;
    description: string;
    camera: { position: [number, number, number]; target: [number, number, number] };
    partCount: number;
    parts: ExportedPart[];
  };
  recognition: RecognitionRecord | null;
}

const GENERATOR = "Teardown Studio · product-teardown";

/** 转成"数据模型"视角：params 由元组数组变成对象，方便程序读取 */
function toExportedPart(p: PartSpec): ExportedPart {
  return {
    id: p.id,
    name: p.name,
    en: p.en,
    category: p.category,
    summary: p.summary,
    params: Object.fromEntries(p.params),
    explode: [...p.explode] as [number, number, number],
    color: p.color,
    label: [...p.label] as [number, number, number],
    labelSide: p.labelSide,
  };
}

export function buildDoc(product: ProductSpec, recognition?: RecognitionRecord | null): ExportDoc {
  return {
    generator: GENERATOR,
    generatedAt: new Date().toISOString(),
    product: {
      id: product.id,
      name: product.name,
      en: product.en,
      tagline: product.tagline,
      description: product.description,
      camera: { position: [...product.camera.position], target: [...product.camera.target] },
      partCount: product.parts.length,
      parts: product.parts.map(toExportedPart),
    },
    recognition: recognition ?? null,
  };
}

/** 递归序列化：同一份对象树输出 TS / JSON / Python 三种字面量 */
function ser(v: unknown, lang: ExportFormat, depth = 0): string {
  const pad = "  ".repeat(depth);
  const padIn = "  ".repeat(depth + 1);
  const bool = (b: boolean) => (lang === "py" ? (b ? "True" : "False") : b ? "true" : "false");
  const nul = lang === "py" ? "None" : "null";

  if (v === null || v === undefined) return nul;
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : nul;
  if (typeof v === "boolean") return bool(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    const items = v.map((x) => ser(x, lang, depth + 1));
    // 短数组（如坐标向量）压成一行
    const inline = `[${items.join(", ")}]`;
    if (inline.length <= 72 && !inline.includes("\n")) return inline;
    return `[\n${items.map((s) => `${padIn}${s}`).join(",\n")}\n${pad}]`;
  }
  const entries = Object.entries(v as Record<string, unknown>).filter(([, val]) => val !== undefined);
  if (entries.length === 0) return "{}";
  // TS 里合法标识符不加引号，读起来更像手写代码
  const keyOf = (k: string) => (lang === "ts" && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k));
  return `{\n${entries.map(([k, val]) => `${padIn}${keyOf(k)}: ${ser(val, lang, depth + 1)}`).join(",\n")}\n${pad}}`;
}

function header(doc: ExportDoc, comment: string[]): string[] {
  const r = doc.recognition;
  const lines = [
    `${comment[0]} ${doc.generator}`,
    `${comment[0]} 生成时间：${doc.generatedAt}`,
    `${comment[0]} 产品：${doc.product.name}（${doc.product.id}）· ${doc.product.partCount} 个部件`,
  ];
  if (r) {
    lines.push(
      `${comment[0]} 识别：${r.model ?? r.source} · 置信度 ${Math.round(r.confidence * 100)}% · 通道 ${r.source}`,
      `${comment[0]} 提示：坐标系 Y 轴向上，单位为 cm；explode 为拆解位移向量，label 为标注锚点。`,
    );
  } else {
    lines.push(`${comment[0]} 提示：坐标系 Y 轴向上，单位为 cm；explode 为拆解位移向量，label 为标注锚点。`);
  }
  return lines;
}

function renderTs(doc: ExportDoc): string {
  const body = ser(doc, "ts", 0);
  return `${header(doc, ["//"]).join("\n")}

export type Category = "exterior" | "core" | "power" | "support";
export type Vec3 = [number, number, number];

export interface PartSpec {
  id: string;
  name: string;
  en: string;
  category: Category;
  summary: string;
  params: Record<string, string>;
  /** 拆解位移向量 */
  explode: Vec3;
  /** 高亮描边颜色（十六进制） */
  color: string;
  /** 3D 标注锚点 */
  label: Vec3;
  labelSide: string;
}

export interface ProductSpec {
  id: string;
  name: string;
  en: string;
  tagline: string;
  description: string;
  camera: { position: Vec3; target: Vec3 };
  partCount: number;
  parts: PartSpec[];
}

export interface RecognitionRecord {
  productId: string;
  productName?: string;
  confidence: number;
  source: string;
  model?: string;
  reasoning?: string;
  observedParts?: string[];
  latencyMs?: number;
  features?: Record<string, number>;
  signals?: { label: string; weight: number; raw: number; value: number }[];
  probabilities?: Record<string, number>;
}

export interface TeardownSpec {
  generator: string;
  generatedAt: string;
  product: ProductSpec;
  recognition: RecognitionRecord | null;
}

export const TEARDOWN_SPEC: TeardownSpec = ${body};

/** 本次识别记录（无识别时为 null） */
export const RECOGNITION: RecognitionRecord | null = TEARDOWN_SPEC.recognition;

/** 按类别分组，便于渲染清单 */
export function groupParts(spec: TeardownSpec = TEARDOWN_SPEC): Record<Category, PartSpec[]> {
  const out: Record<Category, PartSpec[]> = { exterior: [], core: [], power: [], support: [] };
  for (const part of spec.product.parts) out[part.category].push(part);
  return out;
}

export function findPart(id: string, spec: TeardownSpec = TEARDOWN_SPEC): PartSpec | undefined {
  return spec.product.parts.find((p) => p.id === id);
}

export default TEARDOWN_SPEC;
`;
}

function renderPy(doc: ExportDoc): string {
  const body = ser(doc, "py", 0);
  return `"""${doc.generator}${"\n"}生成时间：${doc.generatedAt}${"\n"}产品：${doc.product.name}（${doc.product.id}）· ${doc.product.partCount} 个部件${doc.recognition ? `\n识别：${doc.recognition.model ?? doc.recognition.source} · 置信度 ${Math.round(doc.recognition.confidence * 100)}%` : ""}

坐标系：Y 轴向上，单位约等于 cm。
explode 为拆解位移向量，label 为 3D 标注锚点。
"""

from typing import Any, Dict, List, Optional

TEARDOWN_SPEC: Dict[str, Any] = ${body}

RECOGNITION: Optional[Dict[str, Any]] = TEARDOWN_SPEC["recognition"]


def parts_by_category(spec: Optional[Dict[str, Any]] = None) -> Dict[str, List[Dict[str, Any]]]:
    """按类别分组返回部件，便于遍历渲染。"""
    target = spec or TEARDOWN_SPEC
    groups: Dict[str, List[Dict[str, Any]]] = {"exterior": [], "core": [], "power": [], "support": []}
    for part in target["product"]["parts"]:
        groups.setdefault(part["category"], []).append(part)
    return groups


def find_part(part_id: str, spec: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    """按 id 查找部件。"""
    target = spec or TEARDOWN_SPEC
    return next((p for p in target["product"]["parts"] if p["id"] == part_id), None)


if __name__ == "__main__":
    for name, parts in parts_by_category().items():
        print(f"[{name}] {len(parts)} 件：", "、".join(p["name"] for p in parts))
`;
}

export function buildExport(
  product: ProductSpec,
  format: ExportFormat,
  recognition?: RecognitionRecord | null,
): { filename: string; content: string; mime: string } {
  const doc = buildDoc(product, recognition);
  if (format === "ts") {
    return { filename: `${product.id}-teardown.ts`, content: renderTs(doc), mime: "text/typescript;charset=utf-8" };
  }
  if (format === "py") {
    return { filename: `${product.id}-teardown.py`, content: renderPy(doc), mime: "text/x-python;charset=utf-8" };
  }
  return {
    filename: `${product.id}-teardown.json`,
    content: `${JSON.stringify(doc, null, 2)}\n`,
    mime: "application/json;charset=utf-8",
  };
}

/** 浏览器侧触发下载（服务端调用是空操作） */
export function downloadFile(filename: string, content: string, mime: string) {
  if (typeof document === "undefined") return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
