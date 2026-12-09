"use client";

import { useMemo, useState } from "react";
import { GROUP_META, ZOO, ZOO_BY_GROUP, ZOO_STATS, type ZooGroup, type ZooProduct } from "@/lib/zoo";

interface Props {
  open: boolean;
  onClose: () => void;
  /** 选中带 3D 模型的产品时切换到拆解台 */
  onPick: (productId: string) => void;
}

/**
 * 产品库：100 个品类的本体浏览器
 *
 * 数据来自 lib/zoo.ts，与训练集、识别模型共用同一份本体——
 * 界面上看到的每一个产品都参与过模型训练，识别结果也一定能在这里找到。
 */
export default function ZooPanel({ open, onClose, onPick }: Props) {
  const [group, setGroup] = useState<ZooGroup | "all">("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const list = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return ZOO.filter((p) => {
      if (group !== "all" && p.group !== group) return false;
      if (!kw) return true;
      return (
        p.name.toLowerCase().includes(kw) ||
        p.en.toLowerCase().includes(kw) ||
        p.id.includes(kw) ||
        GROUP_META[p.group].label.includes(kw)
      );
    });
  }, [group, q]);

  const current: ZooProduct | null = selected ? ZOO.find((p) => p.id === selected) ?? null : null;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm" onClick={onClose}>
      <div
        className="glass fade-up flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/60 px-5 py-3.5">
          <div>
            <div className="panel-title">Product Zoo · 100 classes</div>
            <h2 className="text-lg font-semibold text-white">
              产品库 <span className="text-sky-300">{ZOO_STATS.total}</span> 类
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-slate-400 sm:inline">
              {ZOO_STATS.groups} 大类 · {ZOO_STATS.archetypes} 形态原型 · {ZOO_STATS.parts} 个部件条目 · {ZOO_STATS.withModel3d} 个可 3D 拆解
            </span>
            <button className="btn" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-700/40 bg-slate-900/40 px-5 py-2">
          <button
            className={`rounded-md px-2.5 py-1 text-xs transition-colors ${group === "all" ? "bg-sky-500/20 text-sky-200" : "text-slate-400 hover:text-slate-200"}`}
            onClick={() => setGroup("all")}
          >
            全部 {ZOO_STATS.total}
          </button>
          {ZOO_BY_GROUP.map((g) => (
            <button
              key={g.id}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors ${group === g.id ? "bg-sky-500/20 text-sky-200" : "text-slate-400 hover:text-slate-200"}`}
              onClick={() => setGroup(g.id)}
            >
              {g.label}
              <span className="ml-1 text-[10px] text-slate-500">{g.products.length}</span>
            </button>
          ))}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索产品 / 英文名 / 大类"
            className="ml-auto h-8 w-44 rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 text-xs text-slate-200 outline-none placeholder:text-slate-500 focus:border-sky-400"
          />
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-1.5 overflow-y-auto p-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                className={`group flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  selected === p.id
                    ? "border-sky-400/70 bg-sky-500/10"
                    : "border-slate-700/60 bg-slate-900/40 hover:border-slate-500 hover:bg-slate-800/60"
                }`}
              >
                <span
                  className="h-7 w-7 shrink-0 rounded-md"
                  style={{
                    background: `linear-gradient(140deg, ${p.body}, ${p.accent})`,
                    boxShadow: `0 0 10px ${p.accent}44`,
                  }}
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-xs font-medium text-slate-100">{p.name}</span>
                    {p.model3d && <span className="shrink-0 rounded bg-emerald-500/20 px-1 text-[9px] text-emerald-300">3D</span>}
                  </span>
                  <span className="block truncate text-[10px] text-slate-500">{p.en}</span>
                </span>
              </button>
            ))}
            {list.length === 0 && <div className="col-span-full py-10 text-center text-sm text-slate-500">没有匹配的产品</div>}
          </div>

          <div className="hidden w-[300px] shrink-0 flex-col border-l border-slate-700/50 bg-slate-900/50 lg:flex">
            {current ? (
              <>
                <div className="border-b border-slate-700/50 px-4 py-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: GROUP_META[current.group].color }} />
                    {GROUP_META[current.group].label}
                    <span className="text-slate-600">· {current.archetype}</span>
                  </div>
                  <div className="mt-1 text-base font-semibold text-white">{current.name}</div>
                  <div className="text-[11px] text-slate-400">{current.en}</div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{current.tagline}</p>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                  <div className="panel-title">核心规格</div>
                  <div className="mt-1 space-y-1">
                    {current.specs.map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">{k}</span>
                        <span className="text-slate-300">{v}</span>
                      </div>
                    ))}
                  </div>
                  <div className="panel-title mt-4">可拆部件 · {current.parts.length}</div>
                  <div className="mt-1 space-y-1">
                    {current.parts.map((p) => (
                      <div key={p.id} className="rounded-md border border-slate-700/50 bg-slate-950/40 px-2 py-1">
                        <div className="text-[11px] text-slate-200">{p.name}</div>
                        <div className="truncate text-[10px] text-slate-500">{p.summary}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-slate-700/50 p-3">
                  {current.model3d ? (
                    <button className="btn btn-primary w-full justify-center" onClick={() => onPick(current.id)}>
                      在 3D 拆解台打开
                    </button>
                  ) : (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-200/90">
                      该品类只参与识别训练，暂无 Three.js 拆解模型；识别后可查看部件清单并导出代码。
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 text-center text-xs text-slate-500">
                <div className="panel-title">产品详情</div>
                <div>左侧选择一个产品查看规格与部件清单</div>
                <div className="mt-2 text-[10px] leading-relaxed">
                  这 100 个品类同时是内置识别模型的训练集：程序化渲染它们的图片 → 提取 60 维特征 → 训练 100 类分类器。
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
