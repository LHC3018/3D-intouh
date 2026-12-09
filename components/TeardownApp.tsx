"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Scene, { type SceneHandle } from "./Scene";
import AgentPanel from "./AgentPanel";
import ZooPanel from "./ZooPanel";
import ExportMenu from "./ExportMenu";
import { CATEGORY_META, CATEGORY_ORDER, DEFAULT_PRODUCT, PRODUCT_MAP, PRODUCTS, type ProductSpec } from "@/lib/catalog";
import { ZOO_MAP, ZOO_STATS } from "@/lib/zoo";

const KEY_GUIDE = "td-guide-seen";
type MobilePanel = "none" | "list" | "detail";

export default function TeardownApp() {
  const [productId, setProductId] = useState(DEFAULT_PRODUCT);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [exploded, setExploded] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [guide, setGuide] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [zooOpen, setZooOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>("none");
  /** 被拖出单独展示的部件 */
  const [detached, setDetached] = useState<string[]>([]);
  const scene = useRef<SceneHandle>(null);

  useEffect(() => {
    if (!localStorage.getItem(KEY_GUIDE)) setGuide(true);
  }, []);

  const product: ProductSpec = PRODUCT_MAP[productId];
  const selectedPart = product.parts.find((p) => p.id === selected) ?? null;
  const hoverPart = product.parts.find((p) => p.id === hover) ?? null;
  const selectedDetached = !!selectedPart && detached.includes(selectedPart.id);
  const returnPart = (id: string | null) => {
    if (!id) return;
    scene.current?.returnPart(id);
  };
  const returnAll = () => scene.current?.returnAll();

  const select = useCallback((id: string | null) => {
    setSelected(id);
    scene.current?.select(id);
    if (id && window.innerWidth < 768) setMobilePanel("detail");
  }, []);

  const toggleExplode = useCallback(() => {
    const next = !exploded;
    setExploded(next);
    scene.current?.setExploded(next);
    if (!next) {
      select(null);
      setDetached([]);
    }
  }, [exploded, select]);

  const toggleAutoRotate = () => {
    const next = !autoRotate;
    setAutoRotate(next);
    scene.current?.setAutoRotate(next);
  };

  const switchProduct = (id: string, explode = false) => {
    setProductId(id);
    setSelected(null);
    setHover(null);
    setExploded(explode);
    setDetached([]);
    scene.current?.setProduct(id, explode);
    setAgentOpen(false);
    setMobilePanel("none");
  };

  // 识别到没有 3D 模型的品类时给出提示，而不是把拆解台切到空白
  const openProduct = (id: string) => {
    if (PRODUCT_MAP[id]) {
      switchProduct(id, true);
      return;
    }
    const zoo = ZOO_MAP[id];
    setNotice(zoo ? `已识别为「${zoo.name}」· 该品类暂无 3D 拆解模型，可在产品库查看部件清单` : `未收录的产品：${id}`);
    setAgentOpen(false);
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4200);
    return () => clearTimeout(t);
  }, [notice]);

  const actions = useRef({ toggleExplode, select, setGuide, setAgentOpen });
  useEffect(() => {
    actions.current = { toggleExplode, select, setGuide, setAgentOpen };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        actions.current.toggleExplode();
      } else if (e.key === "r" || e.key === "R") scene.current?.resetView();
      else if (e.key === "a" || e.key === "A") toggleAutoRotate();
      else if (e.key === "Escape") {
        actions.current.setGuide(false);
        actions.current.setAgentOpen(false);
        actions.current.select(null);
        setMobilePanel("none");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** 移动端：按需弹出为底部面板；md 及以上：固定侧栏（忽略 mobilePanel） */
  const panelClass = (which: MobilePanel, desktop: string) =>
    mobilePanel === which
      ? `fixed inset-x-2 bottom-16 z-30 flex max-h-[60dvh] flex-col glass rounded-2xl fade-up md:inset-x-auto md:z-auto md:max-h-none md:glass ${desktop}`
      : `hidden md:flex md:flex-col md:absolute md:glass md:rounded-2xl ${desktop}`;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#05070d] text-slate-200">
      <Scene
        ref={scene}
        productId={productId}
        onSelect={setSelected}
        onHover={setHover}
        onExploded={setExploded}
        onAutoRotate={setAutoRotate}
        onDetach={setDetached}
      />

      {/* 顶栏 */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 md:p-4">
        <div className="glass pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-[0_0_14px_rgba(56,189,248,0.6)]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5M12 12v10" />
              </svg>
            </span>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-wide text-white">TEARDOWN STUDIO</div>
              <div className="text-[10px] text-sky-300/80">产品 3D 拆解可视化</div>
            </div>
          </div>
          <div className="mx-1 hidden h-6 w-px bg-slate-700 sm:block" />
          <div className="hidden items-center gap-1 sm:flex">
            {PRODUCTS.map((p) => (
              <button key={p.id} className={`tab ${p.id === productId ? "tab-active" : ""}`} onClick={() => switchProduct(p.id, exploded)}>
                {p.name.replace("旗舰", "").replace("真无线", "")}
              </button>
            ))}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          <button className={`btn ${exploded ? "btn-active" : "btn-primary"}`} onClick={toggleExplode} title="快捷键 Space">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
            </svg>
            {exploded ? "复原装配" : "整体拆解"}
          </button>
          {detached.length > 0 && (
            <button className="btn fade-up" onClick={returnAll} title="把所有拖出的部件放回原位">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 12H8M12 6l-6 6 6 6" />
              </svg>
              全部放回
              <span className="rounded-full bg-amber-400/20 px-1.5 font-mono text-[11px] text-amber-300">{detached.length}</span>
            </button>
          )}
          <button className={`btn ${autoRotate ? "btn-active" : ""}`} onClick={toggleAutoRotate} title="快捷键 A">
            自动旋转
          </button>
          <button className="btn" onClick={() => scene.current?.resetView()} title="快捷键 R">
            重置视角
          </button>
          <button className="btn" onClick={() => setGuide(true)}>
            操作引导
          </button>
          <button className="btn" onClick={() => setZooOpen(true)}>
            产品库 · {ZOO_STATS.total}
          </button>
          <ExportMenu product={product} />
          <button className="btn" onClick={() => setAgentOpen(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 8h16v12H4zM8 8V5a4 4 0 0 1 8 0v3" />
            </svg>
            AI 识别
          </button>
        </div>
      </header>

      {/* 左侧：部件清单 */}
      <aside className={panelClass("list", "md:left-4 md:top-20 md:bottom-16 md:w-[272px]")}>
        <div className="flex items-center justify-between border-b border-slate-700/60 px-4 py-3">
          <div>
            <div className="panel-title">Parts List</div>
            <div className="text-sm font-semibold text-white">部件清单</div>
          </div>
          <span className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-300">
            {product.parts.length} 项
          </span>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {CATEGORY_ORDER.map((c) => {
            const items = product.parts.filter((p) => p.category === c);
            if (!items.length) return null;
            return (
              <div key={c} className="mb-2">
                <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] text-slate-400">
                  <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_META[c].color, boxShadow: `0 0 8px ${CATEGORY_META[c].color}` }} />
                  {CATEGORY_META[c].label}
                  <span className="text-slate-600">· {items.length}</span>
                </div>
                {items.map((p) => {
                  const idx = product.parts.indexOf(p) + 1;
                  return (
                    <button
                      key={p.id}
                      className={`part-item ${selected === p.id ? "part-item-active" : ""}`}
                      onMouseEnter={() => scene.current?.hover(p.id)}
                      onMouseLeave={() => scene.current?.hover(null)}
                      onClick={() => select(p.id)}
                    >
                      <span className="w-5 font-mono text-[11px] text-slate-500">{String(idx).padStart(2, "0")}</span>
                      <span className="flex-1">
                        <span className="block text-[13px] leading-tight">{p.name}</span>
                        <span className="block text-[10px] text-slate-500">{p.en}</span>
                      </span>
                      {detached.includes(p.id) ? (
                        <span className="rounded-full border border-amber-400/50 bg-amber-400/15 px-1.5 py-px text-[10px] text-amber-300">已拖出</span>
                      ) : (
                        (exploded || selected === p.id) && <span className="h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </aside>

      {/* 右侧：参数说明 */}
      <aside className={panelClass("detail", "md:right-4 md:top-20 md:bottom-16 md:w-[300px]")}>
        {!selectedPart ? (
          <div className="flex h-full flex-col">
            <div className="border-b border-slate-700/60 px-4 py-3">
              <div className="panel-title">Overview</div>
              <div className="text-base font-semibold text-white">{product.name}</div>
              <div className="text-xs text-sky-300/80">{product.en}</div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 text-sm">
              <p className="leading-relaxed text-slate-300">{product.description}</p>
              <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-900/40 p-3 text-xs">
                <div className="text-slate-400">{product.tagline}</div>
              </div>
              <div className="panel-title mt-4">图例 · 部件分类</div>
              <div className="mt-2 flex flex-col gap-2 text-xs">
                {CATEGORY_ORDER.map((c) => (
                  <div key={c} className="flex items-start gap-2">
                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORY_META[c].color, boxShadow: `0 0 8px ${CATEGORY_META[c].color}` }} />
                    <span>
                      <span className="text-slate-200">{CATEGORY_META[c].label}</span>
                      <span className="text-slate-500"> — {CATEGORY_META[c].desc}</span>
                    </span>
                  </div>
                ))}
              </div>
              <div className="panel-title mt-4">快速操作</div>
              <ul className="mt-2 flex flex-col gap-1.5 text-xs text-slate-400">
                <li>· 点击任意部件：高亮、拆出并查看参数</li>
                <li>· 拆解后按住部件拖拽：单独展示，双击放回</li>
                <li>· 点击空白处或 Esc：取消选择</li>
                <li>· 空格：整体拆解 / 复原装配</li>
              </ul>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col">
            <div className="border-b border-slate-700/60 px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full px-2 py-0.5 text-[11px]" style={{ background: `${CATEGORY_META[selectedPart.category].color}22`, color: CATEGORY_META[selectedPart.category].color }}>
                  {CATEGORY_META[selectedPart.category].label}
                </span>
                <button className="text-xs text-slate-500 hover:text-slate-200" onClick={() => select(null)}>
                  关闭 ✕
                </button>
              </div>
              <div className="mt-2 text-base font-semibold text-white">{selectedPart.name}</div>
              <div className="text-xs text-sky-300/80">{selectedPart.en}</div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              <p className="text-sm leading-relaxed text-slate-300">{selectedPart.summary}</p>
              <div className="panel-title mt-4">参数说明</div>
              <div className="mt-2 overflow-hidden rounded-xl border border-slate-700/60 text-xs">
                {selectedPart.params.map(([k, v]) => (
                  <div key={k} className="flex items-start border-b border-slate-800 last:border-0">
                    <div className="w-[42%] shrink-0 bg-slate-900/60 px-3 py-2 text-slate-400">{k}</div>
                    <div className="flex-1 px-3 py-2 font-mono text-slate-100">{v}</div>
                  </div>
                ))}
              </div>
              {selectedDetached && (
                <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                  该部件已拖出单独展示 · 双击部件或点击「放回原位」可复位
                </div>
              )}
              <div className="mt-4 flex gap-2">
                <button className="btn flex-1 justify-center" onClick={() => scene.current?.focusPart(selectedPart.id)}>
                  聚焦视角
                </button>
                {selectedDetached ? (
                  <button className="btn btn-primary flex-1 justify-center" onClick={() => returnPart(selectedPart.id)}>
                    放回原位
                  </button>
                ) : (
                  <div className="flex flex-1 items-center justify-center rounded-[10px] border border-dashed border-slate-600 px-2 text-center text-[11px] leading-tight text-slate-400">
                    按住该部件拖拽
                    <br />
                    可单独展示
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* 底部：提示条与移动端切换 */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex items-end justify-between gap-2 p-3 md:z-20 md:p-4">
        <div className="glass pointer-events-auto hidden items-center gap-4 rounded-xl px-4 py-2 text-xs text-slate-400 md:flex">
          {[
            ["左键拖拽", "旋转"],
            ["滚轮 / 双指", "缩放"],
            ["点击部件", "拆出 + 详情"],
            ["拖拽部件", "单独展示"],
            ["双击部件", "放回原位"],
            ["Space", "整体拆解"],
            ["R", "重置视角"],
            ["Esc", "取消选择"],
          ].map(([k, v]) => (
            <span key={k} className="flex items-center gap-1.5">
              <kbd className="rounded border border-slate-600 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">{k}</kbd>
              {v}
            </span>
          ))}
        </div>
        {hoverPart && (
          <div className="glass pointer-events-none absolute bottom-full right-3 mb-2 rounded-xl px-4 py-2 text-xs fade-up md:static md:mb-0">
            <span className="text-slate-500">正在查看</span>
            <span className="ml-2 font-medium text-white">{hoverPart.name}</span>
            <span className="ml-2 text-sky-300">
              {hoverPart.params[0][0]}：{hoverPart.params[0][1]}
            </span>
          </div>
        )}
        <div className="glass pointer-events-auto flex gap-2 rounded-xl p-1.5 md:hidden">
          <button className={`btn ${mobilePanel === "list" ? "btn-active" : ""}`} onClick={() => setMobilePanel(mobilePanel === "list" ? "none" : "list")}>
            部件清单
          </button>
          <button className={`btn ${mobilePanel === "detail" ? "btn-active" : ""}`} onClick={() => setMobilePanel(mobilePanel === "detail" ? "none" : "detail")}>
            {selectedPart ? "部件详情" : "参数说明"}
          </button>
        </div>
      </div>

      {/* 操作引导 */}
      {guide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass fade-up w-full max-w-lg rounded-2xl p-6">
            <div className="panel-title">Quick Guide</div>
            <h2 className="mt-1 text-xl font-semibold text-white">三步看懂一台设备</h2>
            <div className="mt-5 flex flex-col gap-4">
              {[
                ["01", "旋转与缩放", "按住左键拖拽旋转视角，滚轮或双指缩放；拖动后自动旋转会停止，可随时点「自动旋转」恢复。"],
                ["02", "点击与拖拽部件", "点击任意部件：它会从机身中滑出、边缘发光，并在右侧显示名称与参数。整体拆解后，按住部件拖拽可把它拉出来单独展示，双击或点「放回原位」即可复位。"],
                ["03", "整体拆解与识别", "按空格或「整体拆解」查看完整爆炸图与标注；点「AI 识别」上传产品图片，由 Agent 判断型号并加载对应拆解。"],
              ].map(([n, t, d]) => (
                <div key={n} className="flex gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/30 to-blue-600/30 font-mono text-sm text-sky-200">{n}</div>
                  <div>
                    <div className="text-sm font-semibold text-white">{t}</div>
                    <div className="mt-1 text-xs leading-relaxed text-slate-400">{d}</div>
                  </div>
                </div>
              ))}
            </div>
            <button
              className="btn btn-primary mt-6 w-full justify-center"
              onClick={() => {
                localStorage.setItem(KEY_GUIDE, "1");
                setGuide(false);
              }}
            >
              开始探索
            </button>
          </div>
        </div>
      )}

      <AgentPanel open={agentOpen} onClose={() => setAgentOpen(false)} onApply={openProduct} />
      <ZooPanel
        open={zooOpen}
        onClose={() => setZooOpen(false)}
        onPick={(id) => {
          switchProduct(id, exploded);
          setZooOpen(false);
        }}
      />
      {notice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
          <div className="glass fade-up max-w-md rounded-full px-4 py-2 text-center text-xs text-amber-200">{notice}</div>
        </div>
      )}
    </div>
  );
}
