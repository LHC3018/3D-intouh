"use client";

import { useEffect, useRef, useState } from "react";
import type { ProductSpec } from "@/lib/catalog";
import { buildExport, downloadFile, type ExportFormat, type RecognitionRecord } from "@/lib/exporters";

interface Props {
  product: ProductSpec;
  /** 可选：把本次 AI 识别记录一起写进导出文件 */
  recognition?: RecognitionRecord | null;
  label?: string;
  className?: string;
}

const FORMATS: { format: ExportFormat; label: string; desc: string; ext: string }[] = [
  { format: "ts", label: "TypeScript", desc: "带类型定义，可直接 import", ext: ".ts" },
  { format: "json", label: "JSON", desc: "纯数据，任意语言可读", ext: ".json" },
  { format: "py", label: "Python", desc: "字典 + 辅助函数", ext: ".py" },
];

export default function ExportMenu({ product, recognition, label = "导出代码", className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(""), 2600);
    return () => clearTimeout(t);
  }, [done]);

  const run = (format: ExportFormat) => {
    const { filename, content, mime } = buildExport(product, format, recognition);
    downloadFile(filename, content, mime);
    setDone(filename);
    setOpen(false);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <button className="btn" onClick={() => setOpen((v) => !v)} title="把当前部件数据导出为代码">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 3v12M7 10l5 5 5-5M4 19h16" />
        </svg>
        {label}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-slate-700/70 bg-slate-950/95 p-1 shadow-2xl backdrop-blur">
          <div className="px-2.5 pb-1 pt-2 text-[10px] uppercase tracking-wider text-slate-500">导出格式</div>
          {FORMATS.map((f) => (
            <button
              key={f.format}
              onClick={() => run(f.format)}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-sky-500/15"
            >
              <span>
                <span className="block text-sm text-slate-200">{f.label}</span>
                <span className="block text-[11px] text-slate-500">{f.desc}</span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-sky-300">{f.ext}</span>
            </button>
          ))}
          <div className="mt-1 border-t border-slate-800 px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-500">
            含 {product.parts.length} 个部件{recognition ? " · 本次识别记录" : ""}，坐标系与拆解向量一并导出
          </div>
        </div>
      )}

      {done && (
        <div className="absolute right-0 top-full z-40 mt-2 w-max max-w-[240px] rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200">
          已导出 {done}
        </div>
      )}
    </div>
  );
}
