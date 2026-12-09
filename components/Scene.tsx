"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PRODUCT_MAP, type PartSpec, type ProductSpec } from "@/lib/catalog";
import { buildProduct } from "@/lib/models";
import { glowTexture } from "@/lib/textures";

export interface SceneHandle {
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  setExploded: (v: boolean) => void;
  resetView: () => void;
  setAutoRotate: (v: boolean) => void;
  focusPart: (id: string) => void;
  setProduct: (id: string, exploded?: boolean) => void;
  /** 放回单个被拖出的部件 */
  returnPart: (id: string) => void;
  /** 放回全部被拖出的部件 */
  returnAll: () => void;
}

interface Props {
  productId: string;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onExploded: (v: boolean) => void;
  onAutoRotate: (v: boolean) => void;
  onDetach: (ids: string[]) => void;
}

interface PartRT {
  id: string;
  group: THREE.Group;
  base: THREE.Vector3;
  dir: THREE.Vector3;
  /** 拖拽偏移：drag 当前值，dragT 目标值（平滑跟随 / 放回复位） */
  drag: THREE.Vector3;
  dragT: THREE.Vector3;
  t: number;
  em: number;
  eo: number;
  mats: THREE.MeshStandardMaterial[];
  edges: THREE.LineBasicMaterial[];
  label: CSS2DObject;
  center: THREE.Vector3;
  size: THREE.Vector3;
}

const BG = 0x060910;
const DETACH_THRESHOLD = 0.6;
const MAX_DRAG = 22;
/** 双击判定窗口（毫秒），比浏览器原生 dblclick 更严格，避免连着点两下误触发放回 */
const DBL_MS = 400;
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

const Scene = forwardRef<SceneHandle, Props>(function Scene({ productId, onSelect, onHover, onExploded, onAutoRotate, onDetach }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Partial<SceneHandle>>({});
  const cb = useRef({ onSelect, onHover, onExploded, onAutoRotate, onDetach });
  useEffect(() => {
    cb.current = { onSelect, onHover, onExploded, onAutoRotate, onDetach };
  });

  useImperativeHandle(
    ref,
    () => ({
      select: (id) => api.current.select?.(id),
      hover: (id) => api.current.hover?.(id),
      setExploded: (v) => api.current.setExploded?.(v),
      resetView: () => api.current.resetView?.(),
      setAutoRotate: (v) => api.current.setAutoRotate?.(v),
      focusPart: (id) => api.current.focusPart?.(id),
      setProduct: (id, exploded) => api.current.setProduct?.(id, exploded),
      returnPart: (id) => api.current.returnPart?.(id),
      returnAll: () => api.current.returnAll?.(),
    }),
    [],
  );

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    // ---------- 基础渲染 ----------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.Fog(BG, 30, 80);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.domElement.className = "block w-full h-full";
    el.appendChild(renderer.domElement);

    const labelRenderer = new CSS2DRenderer();
    Object.assign(labelRenderer.domElement.style, { position: "absolute", top: "0", left: "0", pointerEvents: "none" });
    el.appendChild(labelRenderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.4;
    pmrem.dispose();

    // 整体压暗、降低主光对比 → 画面更柔和；环境光占比提高，避免死黑
    scene.add(new THREE.HemisphereLight(0x38bdf8, 0x0a0a14, 0.42));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(6, 10, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x22d3ee, 0.46);
    rim.position.set(-8, 4, -6);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0x8b5cf6, 0.36);
    fill.position.set(8, -4, -4);
    scene.add(fill);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: 0x0ea5e9, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.scale.set(28, 28, 1);
    glow.position.set(0, 0, -9);
    scene.add(glow);

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    // 阈值调高 + 半径加大 → 只有高亮部件才有柔和辉光，整体画面不过曝
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.7, 0.74);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 4;
    controls.maxDistance = 60;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.7;

    // ---------- 状态 ----------
    const S = { productId: "", exploded: false, selected: null as string | null, hover: null as string | null };
    const parts = new Map<string, PartRT>();
    const pickables: THREE.Mesh[] = [];
    const root = new THREE.Group();
    scene.add(root);
    let floor: THREE.PolarGridHelper | null = null;
    let camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
    /** 上一次「单击」记录：自己判定双击，不依赖浏览器原生 dblclick 的长间隔 */
    let lastClick: { id: string; t: number; x: number; y: number } | null = null;

    const spec = () => PRODUCT_MAP[S.productId];

    function disposeMaterial(m: THREE.Material) {
      const mm = m as THREE.MeshStandardMaterial;
      mm.map?.dispose();
      mm.emissiveMap?.dispose();
      m.dispose();
    }

    function clearProduct() {
      for (const p of parts.values()) {
        p.label.element.remove();
        root.remove(p.group);
        p.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.geometry.dispose();
          if ((o as THREE.LineSegments).isLineSegments) (o as THREE.LineSegments).geometry.dispose();
          const mat = m.material as THREE.Material | THREE.Material[];
          if (mat) (Array.isArray(mat) ? mat : [mat]).forEach(disposeMaterial);
        });
      }
      parts.clear();
      pickables.length = 0;
      if (floor) {
        scene.remove(floor);
        floor.geometry.dispose();
        (floor.material as THREE.Material).dispose();
        floor = null;
      }
    }

    function select(id: string | null) {
      S.selected = id;
      cb.current.onSelect(id);
    }

    function hover(id: string | null) {
      if (S.hover === id) return;
      S.hover = id;
      renderer.domElement.style.cursor = id ? "pointer" : "grab";
      cb.current.onHover(id);
    }

    function mount(product: ProductSpec) {
      const built = buildProduct(product.id, product);
      for (const ps of product.parts) {
        const group = built[ps.id];
        if (!group) continue;
        const rt: PartRT = {
          id: ps.id,
          group,
          base: group.position.clone(),
          dir: new THREE.Vector3(...ps.explode),
          t: 0,
          em: 0,
          eo: 0,
          mats: [],
          edges: [],
          label: null as unknown as CSS2DObject,
          center: new THREE.Vector3(),
          size: new THREE.Vector3(),
          drag: new THREE.Vector3(),
          dragT: new THREE.Vector3(),
        };
        const color = new THREE.Color(ps.color);
        const edgeColor = color.clone().multiplyScalar(1.35);
        group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.userData.partId = ps.id;
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat.isMeshStandardMaterial && !mat.userData.noHighlight && !m.userData.decal && !mat.emissiveMap) {
            mat.emissive.copy(color);
            rt.mats.push(mat);
          }
          const line = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0 }));
          m.add(line);
          rt.edges.push(line.material as THREE.LineBasicMaterial);
          pickables.push(m);
        });

        const box = new THREE.Box3().setFromObject(group);
        box.getCenter(rt.center);
        box.getSize(rt.size);

        const wrap = document.createElement("div");
        wrap.className = "pl-wrap";
        const inner = document.createElement("div");
        inner.className = `part-label side-${ps.labelSide}`;
        const n = document.createElement("span");
        n.className = "pl-name";
        n.textContent = ps.name;
        const q = document.createElement("span");
        q.className = "pl-param";
        q.textContent = `${ps.params[0][0]}：${ps.params[0][1]}`;
        inner.append(n, q);
        wrap.append(inner);
        // 标注只做展示（CSS 里 pointer-events: none），点击穿透到下方 3D 拾取，
        // 避免标注盖住部件形成"点不到"的死区
        const label = new CSS2DObject(wrap);
        label.position.set(...ps.label);
        label.visible = false;
        group.add(label);
        rt.label = label;

        root.add(group);
        parts.set(ps.id, rt);
      }
      const all = new THREE.Box3().setFromObject(root);
      floor = new THREE.PolarGridHelper(18, 16, 8, 64, 0x1e4a66, 0x0e2233);
      floor.position.y = all.min.y - 2.2;
      const fm = floor.material as THREE.Material;
      fm.transparent = true;
      fm.opacity = 0.36;
      scene.add(floor);
    }

    function flyTo(pos: THREE.Vector3, target: THREE.Vector3) {
      camAnim = { from: camera.position.clone(), to: pos, tFrom: controls.target.clone(), tTo: target, t: 0 };
      if (controls.autoRotate) {
        controls.autoRotate = false;
        cb.current.onAutoRotate(false);
      }
    }

    /** 默认机位；窄视口下按宽高比拉远，避免模型被裁切 */
    const defaultCamPos = (p: ProductSpec) => {
      const pos = new THREE.Vector3(...p.camera.position);
      return pos.multiplyScalar(Math.max(1, 1.3 / Math.max(camera.aspect, 0.2)));
    };

    function resetView() {
      const p = spec();
      if (p) flyTo(defaultCamPos(p), new THREE.Vector3(...p.camera.target));
    }

    function setProduct(id: string, exploded = false) {
      if (S.productId === id) {
        if (S.exploded !== exploded) api.current.setExploded?.(exploded);
        return;
      }
      clearProduct();
      S.productId = id;
      S.selected = null;
      S.hover = null;
      const product = PRODUCT_MAP[id];
      if (!product) return;
      mount(product);
      S.exploded = exploded;
      cb.current.onExploded(exploded);
      cb.current.onDetach([]);
      camAnim = null;
      camera.position.copy(defaultCamPos(product));
      controls.target.set(...product.camera.target);
      controls.update();
    }

    /** 当前被拖出（拖拽偏移超过阈值）的部件 id 列表 */
    const detachedIds = () =>
      [...parts.values()].filter((p) => p.dragT.length() > DETACH_THRESHOLD).map((p) => p.id);

    function notifyDetach() {
      cb.current.onDetach?.(detachedIds());
    }

    function returnPart(id: string) {
      const p = parts.get(id);
      if (!p) return;
      p.dragT.set(0, 0, 0);
      notifyDetach();
    }

    function returnAll() {
      for (const p of parts.values()) p.dragT.set(0, 0, 0);
      notifyDetach();
    }

    Object.assign(api.current, {
      select,
      hover,
      setProduct,
      resetView,
      returnPart,
      returnAll,
      setExploded: (v: boolean) => {
        S.exploded = v;
        if (!v) returnAll();
        // 拆解时把视角带回 3/4 剖视角度，避免后盖/屏幕正对镜头遮挡爆炸层次
        else resetView();
        cb.current.onExploded(v);
      },
      setAutoRotate: (v: boolean) => {
        controls.autoRotate = v;
        cb.current.onAutoRotate(v);
      },
      focusPart: (id: string) => {
        const p = parts.get(id);
        if (!p) return;
        const out = S.exploded || S.selected === id;
        const target = p.center.clone().addScaledVector(p.dir, out ? 1 : 0).add(p.dragT);
        const dist = Math.max(5, p.size.length() * 1.9);
        const dir = camera.position.clone().sub(controls.target).normalize();
        flyTo(target.clone().addScaledVector(dir, dist), target);
      },
    } satisfies SceneHandle);

    // ---------- 拾取 + 部件拖拽 ----------
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const tmp = new THREE.Vector3();
    let down: { x: number; y: number } | null = null;
    let dragging = false;
    /** 正在拖拽的部件：dragStart 为射线与拖拽平面交点，plane 平行于屏幕并过部件中心 */
    let drag: { id: string; start: THREE.Vector3; offset: THREE.Vector3; plane: THREE.Plane; moved: boolean } | null = null;

    const toNdc = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    const castRay = (e: PointerEvent) => {
      toNdc(e);
      raycaster.setFromCamera(ndc, camera);
      return raycaster;
    };
    const pick = (e: PointerEvent) => {
      const hit = castRay(e).intersectObjects(pickables, false)[0];
      return hit ? (hit.object.userData.partId as string) : null;
    };
    const isDraggable = (id: string) => S.exploded || S.selected === id;

    const onDownCapture = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const id = pick(e);
      down = { x: e.clientX, y: e.clientY };
      dragging = false;
      if (!id || !isDraggable(id)) return;
      // 捕获阶段拦截：OrbitControls 不响应，视角不随部件拖动
      e.stopImmediatePropagation();
      e.preventDefault();
      const p = parts.get(id);
      if (!p) return;
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(tmp).negate(), p.group.position);
      const start = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, start)) return;
      drag = { id, start, offset: p.dragT.clone(), plane, moved: false };
      hover(id);
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        /* 部分环境不支持 pointer capture */
      }
    };

    const onMove = (e: PointerEvent) => {
      if (drag) {
        if (!drag.moved && Math.hypot(e.clientX - down!.x, e.clientY - down!.y) > 5) {
          drag.moved = true;
          dragging = true;
          lastClick = null;
          renderer.domElement.style.cursor = "grabbing";
        }
        if (!drag.moved) return;
        const p = parts.get(drag.id);
        const hit = new THREE.Vector3();
        if (p && castRay(e).ray.intersectPlane(drag.plane, hit)) {
          p.dragT.copy(hit.sub(drag.start));
          if (p.dragT.length() > MAX_DRAG) p.dragT.setLength(MAX_DRAG);
        }
        return;
      }
      if (down) {
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) dragging = true;
        return;
      }
      hover(pick(e));
    };

    const onUp = (e: PointerEvent) => {
      const wasDrag = dragging || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5);
      const draggedId = drag?.id ?? null;
      const dragOffset = drag?.offset ?? null;
      drag = null;
      down = null;
      dragging = false;
      renderer.domElement.style.cursor = S.hover ? "pointer" : "grab";
      if (draggedId) {
        const p = parts.get(draggedId);
        if (p) {
          if (wasDrag) {
            // 真正拖动过：保留拖出位置，只同步「已拖出」标记
            notifyDetach();
          } else {
            // 未移动松手 = 单击：位置保持拖拽前的状态，绝不放回
            p.dragT.copy(dragOffset ?? new THREE.Vector3());
            const now = performance.now();
            const isDouble =
              !!lastClick &&
              lastClick.id === draggedId &&
              now - lastClick.t < DBL_MS &&
              Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 8;
            lastClick = isDouble ? null : { id: draggedId, t: now, x: e.clientX, y: e.clientY };
            // 只有明确的双击（同一部件、短间隔、几乎没位移）才把已拖出的部件放回原位
            if (isDouble && p.dragT.length() > DETACH_THRESHOLD) {
              returnPart(draggedId);
              select(draggedId);
              return;
            }
          }
          select(draggedId);
        }
        return;
      }
      if (wasDrag) return;
      const id = pick(e);
      lastClick = null;
      select(id);
      if (id) hover(id);
    };
    const onLeave = () => {
      if (!down && !drag) hover(null);
    };
    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onDownCapture, { capture: true });
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointercancel", onUp);
    dom.addEventListener("pointerleave", onLeave);
    controls.addEventListener("start", () => {
      camAnim = null;
      if (controls.autoRotate) {
        controls.autoRotate = false;
        cb.current.onAutoRotate(false);
      }
    });

    // ---------- 尺寸 ----------
    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      labelRenderer.setSize(w, h);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    // ---------- 主循环 ----------
    const clock = new THREE.Clock();
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const time = clock.elapsedTime;
      const k = 1 - Math.exp(-dt * 8);
      const km = 1 - Math.exp(-dt * 4.5);

      for (const p of parts.values()) {
        const out = S.exploded || S.selected === p.id;
        p.t += ((out ? 1 : 0) - p.t) * km;
        p.drag.lerp(p.dragT, 1 - Math.exp(-dt * (drag && drag.id === p.id ? 22 : 8)));
        if (p.drag.lengthSq() < 1e-6 && p.dragT.lengthSq() === 0) p.drag.set(0, 0, 0);
        p.group.position.copy(p.base).addScaledVector(p.dir, easeOutCubic(p.t)).add(p.drag);
        const detached = p.dragT.length() > DETACH_THRESHOLD;

        let em = S.exploded ? 0.08 : 0;
        if (S.hover === p.id) em = Math.max(em, 0.5);
        if (S.selected === p.id) em = Math.max(em, 0.8 + 0.2 * Math.sin(time * 5));
        p.em += (em - p.em) * k;
        for (const m of p.mats) m.emissiveIntensity = p.em;

        const eo = S.selected === p.id ? 1 : S.exploded ? 0.85 : S.hover === p.id ? 0.7 : 0;
        p.eo += (eo - p.eo) * k;
        for (const m of p.edges) m.opacity = p.eo;

        p.label.visible = S.exploded || S.selected === p.id || S.hover === p.id || detached;
        p.label.element.firstElementChild?.classList.toggle("is-active", S.selected === p.id);
        p.label.element.firstElementChild?.classList.toggle("is-detached", detached);
      }

      if (camAnim) {
        camAnim.t = Math.min(1, camAnim.t + dt / 0.9);
        const u = easeInOutCubic(camAnim.t);
        camera.position.lerpVectors(camAnim.from, camAnim.to, u);
        controls.target.lerpVectors(camAnim.tFrom, camAnim.tTo, u);
        if (camAnim.t >= 1) camAnim = null;
      }
      controls.update();
      composer.render();
      labelRenderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerdown", onDownCapture, { capture: true });
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("pointerleave", onLeave);
      clearProduct();
      controls.dispose();
      composer.dispose();
      rt.dispose();
      envTex.dispose();
      glow.material.map?.dispose();
      glow.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labelRenderer.domElement.remove();
      api.current = {};
    };
  }, []);

  useEffect(() => {
    api.current.setProduct?.(productId);
  }, [productId]);

  return <div ref={host} className="absolute inset-0 z-0" />;
});

export default Scene;
