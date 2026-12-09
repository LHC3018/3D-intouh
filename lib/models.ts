import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { PartSpec, ProductSpec } from "./catalog";
import { batteryTexture, chipTexture, screenTexture, watchFaceTexture } from "./textures";

type Ctx = { group: THREE.Group; color: THREE.Color; mats: THREE.Material[] };
type Built = Record<string, THREE.Group>;

type MatParams = Partial<THREE.MeshStandardMaterialParameters> & {
  clearcoat?: number;
  clearcoatRoughness?: number;
};

function makeMat(ctx: Ctx, color: number, metalness: number, roughness: number, extra: MatParams = {}, physical = false) {
  const base = { color, metalness, roughness, ...extra };
  const m = physical ? new THREE.MeshPhysicalMaterial(base as THREE.MeshPhysicalMaterialParameters) : new THREE.MeshStandardMaterial(base);
  m.emissive.copy(ctx.color);
  m.emissiveIntensity = 0;
  ctx.mats.push(m);
  return m;
}

const std = (ctx: Ctx, color: number, metalness: number, roughness: number, extra: MatParams = {}) =>
  makeMat(ctx, color, metalness, roughness, extra, false);
const phys = (ctx: Ctx, color: number, metalness: number, roughness: number, extra: MatParams = {}) =>
  makeMat(ctx, color, metalness, roughness, extra, true);

function part(id: string, spec: PartSpec, x = 0, y = 0, z = 0): Ctx {
  const group = new THREE.Group();
  group.name = id;
  group.position.set(x, y, z);
  return { group, color: new THREE.Color(spec.color), mats: [] };
}

function add<T extends THREE.Object3D>(ctx: Ctx, obj: T, x = 0, y = 0, z = 0): T {
  obj.position.set(x, y, z);
  ctx.group.add(obj);
  return obj;
}

function mesh(ctx: Ctx, geom: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  return add(ctx, new THREE.Mesh(geom, mat), x, y, z);
}

const rbox = (w: number, h: number, d: number, r: number, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, r);
const cyl = (rt: number, rb: number, h: number, seg = 32) => new THREE.CylinderGeometry(rt, rb, h, seg);

function roundedRect(w: number, h: number, r: number, path: THREE.Shape | THREE.Path = new THREE.Shape()) {
  const x = -w / 2;
  const y = -h / 2;
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r);
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
  return path;
}

function ring(w: number, h: number, r: number, iw: number, ih: number, ir: number, depth: number) {
  const shape = roundedRect(w, h, r) as THREE.Shape;
  shape.holes.push(roundedRect(iw, ih, ir, new THREE.Path()));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 20,
  });
  g.center();
  return g;
}

/** 不参与发光高亮的贴图面（屏幕、标签、丝印） */
function decal(ctx: Ctx, geom: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = mesh(ctx, geom, mat, x, y, z);
  m.userData.decal = true;
  return m;
}

function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function indexer(spec: ProductSpec) {
  const map = Object.fromEntries(spec.parts.map((p) => [p.id, p]));
  return (id: string) => map[id] as PartSpec;
}

/* ------------------------------------------------------------------ */
/* 手机                                                                */
/* ------------------------------------------------------------------ */

function buildPhone(spec: ProductSpec) {
  const P = indexer(spec);
  const out: Built = {};
  const W = 7.1;
  const H = 15.1;
  const R = 1.0;

  {
    const c = part("frame", P("frame"));
    mesh(c, ring(W, H, R, W - 0.3, H - 0.3, R - 0.15, 0.95), std(c, 0x8d939c, 0.95, 0.32), 0, 0, -0.015);
    const bm = std(c, 0x6b7078, 0.9, 0.35);
    mesh(c, rbox(0.1, 0.8, 0.26, 0.04, 2), bm, -W / 2 - 0.04, 4.6, 0);
    mesh(c, rbox(0.1, 1.6, 0.26, 0.04, 2), bm, -W / 2 - 0.04, 3.0, 0);
    mesh(c, rbox(0.1, 1.6, 0.26, 0.04, 2), bm, -W / 2 - 0.04, 1.1, 0);
    mesh(c, rbox(0.1, 1.4, 0.26, 0.04, 2), bm, W / 2 + 0.04, 1.5, 0);
    out.frame = c.group;
  }

  {
    const c = part("screen", P("screen"), 0, 0, 0.44);
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: screenTexture(),
      emissiveIntensity: 0.62,
      roughness: 0.12,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    mesh(c, rbox(W - 0.22, H - 0.22, 0.06, 0.75), m);
    out.screen = c.group;
  }

  {
    const c = part("front_camera", P("front_camera"), 0, 6.3, 0.4);
    mesh(c, cyl(0.24, 0.24, 0.06), phys(c, 0x05070c, 0.2, 0.1, { clearcoat: 1 }), 0, 0, 0).rotation.x = Math.PI / 2;
    mesh(c, cyl(0.12, 0.12, 0.08), std(c, 0x1a2d55, 0.6, 0.2), 0, 0, 0.03).rotation.x = Math.PI / 2;
    mesh(c, rbox(0.9, 0.35, 0.06, 0.03, 2), std(c, 0xc8742a, 0.3, 0.5), -0.6, 0, -0.05);
    out.front_camera = c.group;
  }

  {
    const c = part("mainboard", P("mainboard"), 0, 3.7, 0.24);
    mesh(c, rbox(5.6, 7.0, 0.12, 0.1, 2), std(c, 0x0c1b13, 0.25, 0.55));
    const shield = std(c, 0xb9bec7, 0.85, 0.35);
    mesh(c, rbox(1.6, 1.3, 0.1, 0.04, 2), shield, -1.6, 2.3, 0.11);
    mesh(c, rbox(1.4, 1.1, 0.1, 0.04, 2), shield, 1.6, 2.4, 0.11);
    mesh(c, rbox(2.0, 1.1, 0.1, 0.04, 2), shield, 1.3, -2.5, 0.11);
    const rnd = lcg(7);
    const passive = [std(c, 0x8a7a55, 0.5, 0.5), std(c, 0x2f333a, 0.6, 0.5)];
    for (let i = 0; i < 48; i++) {
      const x = (rnd() - 0.5) * 5.0;
      const y = (rnd() - 0.5) * 6.4;
      if (Math.abs(x) < 1.1 && Math.abs(y + 0.7) < 1.1) continue;
      if (Math.abs(x + 1.6) < 1.0 && Math.abs(y - 2.3) < 0.8) continue;
      if (Math.abs(x - 1.6) < 0.9 && Math.abs(y - 2.4) < 0.7) continue;
      if (Math.abs(x - 1.3) < 1.2 && Math.abs(y + 2.5) < 0.7) continue;
      mesh(c, rbox(0.14, 0.07, 0.05, 0.01, 1), passive[i % 2], x, y, 0.085);
    }
    out.mainboard = c.group;
  }

  {
    const c = part("soc", P("soc"), 0, 3.0, 0.35);
    mesh(c, rbox(1.5, 1.5, 0.1, 0.06, 2), std(c, 0x3a3f48, 0.8, 0.35));
    const t = new THREE.MeshBasicMaterial({ map: chipTexture("TD A19", "3nm PRO"), transparent: true });
    decal(c, new THREE.PlaneGeometry(1.3, 1.3), t, 0, 0, 0.055);
    out.soc = c.group;
  }

  {
    const c = part("cooling", P("cooling"), 0, 3.4, 0.13);
    mesh(c, rbox(5.2, 6.6, 0.06, 0.35, 2), std(c, 0xb5722f, 1, 0.3));
    out.cooling = c.group;
  }

  {
    const c = part("coil", P("coil"), 0, -2.6, 0.08);
    mesh(c, rbox(5.4, 5.2, 0.03, 0.4, 2), std(c, 0x2b2f36, 0.4, 0.6), 0, 0, -0.035);
    const cu = std(c, 0xc47a3a, 1, 0.35);
    for (let i = 0; i < 14; i++) mesh(c, new THREE.TorusGeometry(0.45 + i * 0.16, 0.03, 8, 48), cu);
    out.coil = c.group;
  }

  {
    const c = part("battery", P("battery"), 0, -3.3, -0.19);
    mesh(c, rbox(5.2, 6.0, 0.44, 0.35, 3), std(c, 0x2a2d31, 0.6, 0.45));
    const t = new THREE.MeshBasicMaterial({ map: batteryTexture() });
    decal(c, new THREE.PlaneGeometry(4.6, 5.3), t, 0, 0, 0.225);
    out.battery = c.group;
  }

  {
    const c = part("speaker", P("speaker"), 1.9, -6.8, -0.26);
    mesh(c, rbox(1.5, 0.75, 0.3, 0.08, 2), std(c, 0x1c1f24, 0.5, 0.5));
    mesh(c, new THREE.TorusGeometry(0.24, 0.05, 8, 32), std(c, 0xc47a3a, 1, 0.35), 0, 0, 0.16);
    out.speaker = c.group;
  }

  {
    const c = part("haptic", P("haptic"), -1.9, -6.8, -0.26);
    mesh(c, rbox(1.3, 0.8, 0.35, 0.1, 2), std(c, 0x4a4f57, 0.8, 0.3));
    mesh(c, rbox(0.5, 0.6, 0.2, 0.05, 2), std(c, 0xd98a2b, 0.6, 0.4), 0, 0, 0.1);
    out.haptic = c.group;
  }

  {
    const c = part("usb", P("usb"), 0, -6.9, -0.26);
    mesh(c, rbox(2.0, 0.55, 0.1, 0.05, 2), std(c, 0x0c1b13, 0.25, 0.55));
    mesh(c, rbox(0.9, 0.32, 0.24, 0.12, 2), std(c, 0xb9bec7, 0.9, 0.3), 0, -0.1, 0);
    out.usb = c.group;
  }

  {
    const c = part("rear_camera", P("rear_camera"), -1.55, 4.75, -0.61);
    mesh(c, rbox(3.5, 3.5, 0.3, 0.7, 3), std(c, 0x2f333a, 0.8, 0.3));
    mesh(c, rbox(3.2, 3.2, 0.04, 0.6, 3), phys(c, 0x0a0c12, 0.1, 0.08, { clearcoat: 1 }), 0, 0, -0.16);
    const barrel = std(c, 0x9aa0a8, 0.95, 0.3);
    const glass = phys(c, 0x1b2d55, 0.4, 0.1, { clearcoat: 1 });
    const lens = std(c, 0x0b1230, 0.6, 0.1);
    [
      [-0.8, 0.8],
      [-0.8, -0.8],
      [0.85, 0],
    ].forEach(([lx, ly]) => {
      mesh(c, cyl(0.62, 0.62, 0.08), barrel, lx, ly, -0.2).rotation.x = Math.PI / 2;
      mesh(c, cyl(0.5, 0.5, 0.06), glass, lx, ly, -0.24).rotation.x = Math.PI / 2;
      mesh(c, cyl(0.26, 0.26, 0.04), lens, lx, ly, -0.27).rotation.x = Math.PI / 2;
    });
    const flash = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xfff2c0, emissiveIntensity: 0.8, roughness: 0.3 });
    flash.userData.noHighlight = true;
    mesh(c, cyl(0.18, 0.18, 0.05), flash, 0.85, 1.1, -0.2).rotation.x = Math.PI / 2;
    out.rear_camera = c.group;
  }

  {
    const c = part("back_cover", P("back_cover"), 0, 0, -0.46);
    mesh(c, rbox(W - 0.02, H - 0.02, 0.08, R), phys(c, 0x1b2b5c, 0.15, 0.35, { clearcoat: 1, clearcoatRoughness: 0.12 }));
    mesh(c, new THREE.TorusGeometry(0.75, 0.04, 8, 48), std(c, 0x7dd3fc, 0.9, 0.2), 0, 1.5, -0.045);
    out.back_cover = c.group;
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* 耳机                                                                */
/* ------------------------------------------------------------------ */

function buildEarbuds(spec: ProductSpec) {
  const P = indexer(spec);
  const out: Built = {};

  {
    const c = part("case_body", P("case_body"));
    mesh(c, rbox(6.0, 2.9, 2.6, 1.1), phys(c, 0xd3d9e1, 0.1, 0.32, { clearcoat: 0.55, clearcoatRoughness: 0.3 }));
    mesh(c, rbox(0.9, 0.3, 0.2, 0.12, 2), std(c, 0x2b2f36, 0.6, 0.4), 0, -0.9, -1.28);
    const led = new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x34d399, emissiveIntensity: 1 });
    led.userData.noHighlight = true;
    mesh(c, new THREE.SphereGeometry(0.08, 12, 12), led, 0, -1.0, 1.3);
    out.case_body = c.group;
  }

  {
    const c = part("case_lid", P("case_lid"), 0, 2.45, 0);
    mesh(c, rbox(6.0, 2.1, 2.6, 1.0), phys(c, 0xd3d9e1, 0.1, 0.32, { clearcoat: 0.55, clearcoatRoughness: 0.3 }));
    mesh(c, cyl(0.12, 0.12, 2.2, 16), std(c, 0x9aa0a8, 0.95, 0.3), 0, -1.05, -1.15).rotation.z = Math.PI / 2;
    out.case_lid = c.group;
  }

  {
    const c = part("case_battery", P("case_battery"), -1.2, 0.1, 0);
    mesh(c, rbox(2.8, 1.6, 1.6, 0.3, 3), std(c, 0x2a2d31, 0.6, 0.45));
    const t = new THREE.MeshBasicMaterial({ map: batteryTexture(["Li-ion Polymer", "3.82V ⎓ 520mAh", "Model TD-C520"]) });
    decal(c, new THREE.PlaneGeometry(2.5, 2.5), t, 0, 0, 0.81);
    out.case_battery = c.group;
  }

  {
    const c = part("case_board", P("case_board"), 1.4, 0.1, 0);
    mesh(c, rbox(2.2, 1.4, 0.12, 0.08, 2), std(c, 0x0c1b13, 0.25, 0.55));
    mesh(c, rbox(0.8, 0.8, 0.1, 0.04, 2), std(c, 0x3a3f48, 0.8, 0.35), -0.3, 0.2, 0.11);
    mesh(c, new THREE.TorusGeometry(0.5, 0.03, 8, 40), std(c, 0xc47a3a, 1, 0.35), 0.6, -0.25, 0.09);
    out.case_board = c.group;
  }

  {
    const c = part("charge_coil", P("charge_coil"), 0, -0.9, 0);
    mesh(c, rbox(3.8, 0.04, 3.8, 0.4, 2), std(c, 0x2b2f36, 0.4, 0.6), 0, -0.05, 0);
    const cu = std(c, 0xc47a3a, 1, 0.35);
    for (let i = 0; i < 16; i++) {
      mesh(c, new THREE.TorusGeometry(0.25 + i * 0.1, 0.025, 8, 48), cu).rotation.x = Math.PI / 2;
    }
    out.charge_coil = c.group;
  }

  const bud = (id: string, x: number, flip: boolean) => {
    const c = part(id, P(id), x, 1.9, 0.1);
    if (flip) c.group.rotation.y = Math.PI;
    mesh(c, new THREE.SphereGeometry(0.75, 32, 24), phys(c, 0xe2e7ed, 0.08, 0.28, { clearcoat: 0.6, clearcoatRoughness: 0.3 })).scale.set(1, 0.95, 0.85);
    const stem = mesh(c, cyl(0.3, 0.34, 1.5, 24), phys(c, 0xe2e7ed, 0.08, 0.28, { clearcoat: 0.6, clearcoatRoughness: 0.3 }), 0, -1.1, 0.05);
    stem.rotation.z = 0.08;
    mesh(c, new THREE.SphereGeometry(0.48, 24, 16), std(c, 0x2b2f36, 0.1, 0.7), 0.42, 0.12, 0).scale.set(0.6, 1, 1);
    mesh(c, cyl(0.05, 0.05, 0.06, 12), std(c, 0x1c1f24, 0.5, 0.5), 0.72, -0.1, 0).rotation.z = Math.PI / 2;
    out[id] = c.group;
  };
  bud("bud_left", -1.3, false);
  bud("bud_right", 1.3, true);

  {
    const c = part("drivers", P("drivers"), 0, 1.9, 0.1);
    const mag = std(c, 0x1c1f24, 0.6, 0.45);
    const cu = std(c, 0xc47a3a, 1, 0.35);
    const diaphragm = std(c, 0x3a3f48, 0.7, 0.3);
    [-0.95, 0.95].forEach((x) => {
      mesh(c, cyl(0.55, 0.55, 0.45), mag, x, 0, 0).rotation.z = Math.PI / 2;
      mesh(c, new THREE.TorusGeometry(0.42, 0.04, 8, 40), cu, x + 0.24, 0, 0).rotation.y = Math.PI / 2;
      mesh(c, cyl(0.42, 0.42, 0.03, 32), diaphragm, x + 0.23, 0, 0).rotation.z = Math.PI / 2;
    });
    out.drivers = c.group;
  }

  {
    const c = part("bud_batteries", P("bud_batteries"), 0, 1.0, 0.15);
    const m = std(c, 0xb9bec7, 0.85, 0.3);
    const d = std(c, 0x2a2d31, 0.6, 0.45);
    [-1.32, 1.32].forEach((x) => {
      mesh(c, cyl(0.28, 0.28, 0.2), m, x, 0, 0).rotation.z = Math.PI / 2;
      mesh(c, cyl(0.22, 0.22, 0.21), d, x, 0, 0).rotation.z = Math.PI / 2;
    });
    out.bud_batteries = c.group;
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* 手表                                                                */
/* ------------------------------------------------------------------ */

function buildWatch(spec: ProductSpec) {
  const P = indexer(spec);
  const out: Built = {};

  {
    const c = part("case", P("case"));
    mesh(c, ring(4.4, 4.8, 1.2, 4.0, 4.4, 1.0, 1.5), std(c, 0x9aa0a8, 0.9, 0.3));
    out.case = c.group;
  }

  {
    const c = part("strap_top", P("strap_top"), 0, 3.6, -0.1);
    mesh(c, rbox(3.0, 2.8, 0.35, 0.3, 3), std(c, 0x1f2937, 0.1, 0.7));
    mesh(c, rbox(2.2, 0.5, 0.4, 0.1, 2), std(c, 0x9aa0a8, 0.9, 0.3), 0, -1.25, 0);
    out.strap_top = c.group;
  }

  {
    const c = part("strap_bottom", P("strap_bottom"), 0, -3.8, -0.1);
    mesh(c, rbox(3.0, 2.8, 0.35, 0.3, 3), std(c, 0x1f2937, 0.1, 0.7));
    mesh(c, rbox(2.2, 0.5, 0.4, 0.1, 2), std(c, 0x9aa0a8, 0.9, 0.3), 0, 1.25, 0);
    out.strap_bottom = c.group;
  }

  {
    const c = part("screen", P("screen"), 0, 0, 0.73);
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: watchFaceTexture(),
      emissiveIntensity: 0.6,
      roughness: 0.1,
      clearcoat: 1,
    });
    mesh(c, rbox(4.05, 4.45, 0.08, 1.0), m);
    out.screen = c.group;
  }

  {
    const c = part("crown", P("crown"), 2.25, 1.0, 0.05);
    const m = std(c, 0x9aa0a8, 0.95, 0.28);
    mesh(c, cyl(0.32, 0.32, 0.5), m, 0.2, 0, 0).rotation.z = Math.PI / 2;
    for (let i = 0; i < 5; i++) mesh(c, new THREE.TorusGeometry(0.33, 0.03, 8, 32), m, 0.04 + i * 0.08, 0, 0).rotation.y = Math.PI / 2;
    mesh(c, rbox(0.35, 1.1, 0.3, 0.1, 2), std(c, 0x6b7078, 0.9, 0.35), 0.15, -1.5, 0);
    out.crown = c.group;
  }

  {
    const c = part("chip", P("chip"), 0, 1.45, 0.3);
    mesh(c, rbox(1.5, 1.5, 0.12, 0.06, 2), std(c, 0x3a3f48, 0.8, 0.35));
    const t = new THREE.MeshBasicMaterial({ map: chipTexture("TD S10", "SiP"), transparent: true });
    decal(c, new THREE.PlaneGeometry(1.3, 1.3), t, 0, 0, 0.065);
    out.chip = c.group;
  }

  {
    const c = part("board", P("board"), 0, 1.45, 0.18);
    mesh(c, rbox(3.5, 2.0, 0.1, 0.08, 2), std(c, 0x0c1b13, 0.25, 0.55));
    const sm = std(c, 0xb9bec7, 0.85, 0.35);
    mesh(c, rbox(0.6, 0.5, 0.08, 0.03, 2), sm, -1.2, 0.5, 0.09);
    mesh(c, rbox(0.5, 0.5, 0.08, 0.03, 2), sm, 1.2, -0.5, 0.09);
    out.board = c.group;
  }

  {
    const c = part("taptic", P("taptic"), -0.4, -0.75, 0.3);
    mesh(c, cyl(0.7, 0.7, 0.28), std(c, 0xb9bec7, 0.9, 0.3)).rotation.x = Math.PI / 2;
    mesh(c, cyl(0.5, 0.5, 0.3), std(c, 0x3a3f48, 0.7, 0.35)).rotation.x = Math.PI / 2;
    out.taptic = c.group;
  }

  {
    const c = part("battery", P("battery"), 0.3, -0.9, -0.2);
    mesh(c, rbox(3.0, 2.6, 0.45, 0.5, 3), std(c, 0x2a2d31, 0.6, 0.45));
    const t = new THREE.MeshBasicMaterial({ map: batteryTexture(["Li-ion Battery", "3.85V ⎓ 430mAh", "Model TD-W430"]) });
    decal(c, new THREE.PlaneGeometry(2.6, 2.6), t, 0, 0, -0.23).rotation.y = Math.PI;
    out.battery = c.group;
  }

  {
    const c = part("sensors", P("sensors"), 0, 0, -0.62);
    mesh(c, cyl(1.4, 1.4, 0.1), phys(c, 0x0b0d12, 0.2, 0.1, { clearcoat: 1 })).rotation.x = Math.PI / 2;
    const leds: [string, number, number][] = [
      ["#34d399", 0, 0.75],
      ["#ef4444", -0.7, -0.35],
      ["#7c1d1d", 0.7, -0.35],
      ["#fbbf24", 0, -0.75],
    ];
    leds.forEach(([col, x, y]) => {
      const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.3 });
      m.userData.noHighlight = true;
      mesh(c, cyl(0.22, 0.22, 0.06), m, x, y, -0.06).rotation.x = Math.PI / 2;
    });
    mesh(c, cyl(0.3, 0.3, 0.05), std(c, 0x1b2d55, 0.6, 0.2), 0, 0, -0.06).rotation.x = Math.PI / 2;
    out.sensors = c.group;
  }

  {
    const c = part("back_crystal", P("back_crystal"), 0, 0, -0.8);
    mesh(c, rbox(4.0, 4.4, 0.1, 1.0), std(c, 0x2a2e35, 0.3, 0.2));
    mesh(c, new THREE.TorusGeometry(1.4, 0.05, 8, 48), std(c, 0x9aa0a8, 0.95, 0.3), 0, 0, -0.05);
    out.back_crystal = c.group;
  }

  return out;
}

const BUILDERS: Record<string, (spec: ProductSpec) => Built> = {
  phone: buildPhone,
  earbuds: buildEarbuds,
  watch: buildWatch,
};

/** 根据产品目录程序化生成全部几何体（不加载任何外部模型文件） */
export function buildProduct(id: string, spec: ProductSpec): Built {
  const builder = BUILDERS[id] ?? buildPhone;
  return builder(spec);
}
