import * as THREE from "three";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, x: c.getContext("2d") as CanvasRenderingContext2D };
}

function toTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

/** 手机锁屏壁纸（纯代码绘制） */
export function screenTexture() {
  const { c, x } = canvas(512, 1024);
  const g = x.createLinearGradient(0, 0, 512, 1024);
  g.addColorStop(0, "#0b1a3a");
  g.addColorStop(0.55, "#101c46");
  g.addColorStop(1, "#050814");
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 1024);

  const blob = (cx: number, cy: number, r: number, color: string, a: number) => {
    const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, color.replace("A", String(a)));
    rg.addColorStop(1, color.replace("A", "0"));
    x.fillStyle = rg;
    x.fillRect(0, 0, 512, 1024);
  };
  blob(380, 320, 320, "rgba(34,211,238,A)", 0.35);
  blob(120, 760, 300, "rgba(139,92,246,A)", 0.3);

  // 状态栏
  x.fillStyle = "rgba(226,232,240,0.9)";
  x.font = "600 24px system-ui, sans-serif";
  x.textAlign = "right";
  x.fillText("17:35", 476, 44);
  x.textAlign = "left";
  roundRect(x, 36, 28, 40, 16, 3);
  x.strokeStyle = "rgba(226,232,240,0.9)";
  x.lineWidth = 2;
  x.stroke();
  x.fillRect(40, 32, 26, 8);

  // 时间与日期
  x.fillStyle = "#f1f5f9";
  x.font = "700 128px system-ui, sans-serif";
  x.fillText("17:35", 40, 220);
  x.fillStyle = "#7dd3fc";
  x.font = "500 30px system-ui, sans-serif";
  x.fillText("12月8日 星期二", 44, 268);

  // 小组件
  roundRect(x, 40, 310, 432, 110, 28);
  x.fillStyle = "rgba(255,255,255,0.08)";
  x.fill();
  x.fillStyle = "#e2e8f0";
  x.font = "600 28px system-ui, sans-serif";
  x.fillText("TEARDOWN", 70, 356);
  x.fillStyle = "#94a3b8";
  x.font = "400 20px system-ui, sans-serif";
  x.fillText("13 个部件 · 一切皆由代码生成", 70, 392);
  x.fillStyle = "#38bdf8";
  x.beginPath();
  x.arc(424, 365, 22, 0, Math.PI * 2);
  x.fill();

  // 图标网格
  const colors = [
    ["#38bdf8", "#0ea5e9"],
    ["#a78bfa", "#7c3aed"],
    ["#34d399", "#059669"],
    ["#fbbf24", "#d97706"],
    ["#f472b6", "#db2777"],
    ["#f87171", "#dc2626"],
    ["#60a5fa", "#2563eb"],
    ["#2dd4bf", "#0d9488"],
    ["#e879f9", "#a21caf"],
    ["#c084fc", "#9333ea"],
    ["#fb923c", "#ea580c"],
    ["#a3e635", "#65a30d"],
  ];
  colors.forEach(([a, b], i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const px = 44 + col * 112;
    const py = 470 + row * 112;
    const ig = x.createLinearGradient(px, py, px + 80, py + 80);
    ig.addColorStop(0, a);
    ig.addColorStop(1, b);
    roundRect(x, px, py, 80, 80, 22);
    x.fillStyle = ig;
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.85)";
    x.beginPath();
    x.arc(px + 40, py + 40, 14, 0, Math.PI * 2);
    x.fill();
  });

  // Dock
  roundRect(x, 28, 930, 456, 70, 28);
  x.fillStyle = "rgba(255,255,255,0.1)";
  x.fill();
  [0, 1, 2, 3].forEach((i) => {
    roundRect(x, 50 + i * 108, 940, 50, 50, 14);
    x.fillStyle = "rgba(255,255,255,0.3)";
    x.fill();
  });

  return toTexture(c);
}

/** 电池标签 */
export function batteryTexture(lines: string[] = ["Li-ion Polymer Battery", "3.85V ⎓ 4800mAh 18.5Wh", "Model TD-4800 · 2026.10"]) {
  const { c, x } = canvas(512, 512);
  x.fillStyle = "#1c1f24";
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = "#3b4149";
  x.lineWidth = 3;
  x.strokeRect(18, 18, 476, 476);
  x.fillStyle = "#cfd4da";
  x.font = "600 30px system-ui, sans-serif";
  lines.forEach((l, i) => x.fillText(l, 40, 90 + i * 56));
  x.fillStyle = "#9aa3ad";
  x.font = "500 22px system-ui, sans-serif";
  x.fillText("⚠ 请勿刺穿、挤压或置于火中", 40, 300);
  x.fillText("⚠ 仅限授权维修人员更换", 40, 340);
  x.fillStyle = "#fbbf24";
  x.fillRect(40, 380, 120, 60);
  x.fillStyle = "#1c1f24";
  x.font = "700 34px system-ui, sans-serif";
  x.fillText("TD", 68, 424);
  return toTexture(c);
}

/** 手表表盘 */
export function watchFaceTexture() {
  const { c, x } = canvas(512, 512);
  const g = x.createRadialGradient(256, 256, 20, 256, 256, 300);
  g.addColorStop(0, "#0f172a");
  g.addColorStop(1, "#02040a");
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);

  x.save();
  x.translate(256, 256);
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    x.save();
    x.rotate((i / 60) * Math.PI * 2);
    x.fillStyle = major ? "#e2e8f0" : "rgba(148,163,184,0.6)";
    x.fillRect(-(major ? 3 : 1.5), -232, major ? 6 : 3, major ? 26 : 12);
    x.restore();
  }
  x.restore();

  x.fillStyle = "#f1f5f9";
  x.font = "700 112px system-ui, sans-serif";
  x.textAlign = "center";
  x.fillText("17:35", 256, 236);
  x.fillStyle = "#38bdf8";
  x.font = "500 26px system-ui, sans-serif";
  x.fillText("周二 12月8日", 256, 276);

  // 活动圆环
  const ring = (r: number, pct: number, color: string, lw: number) => {
    x.strokeStyle = "rgba(255,255,255,0.08)";
    x.lineWidth = lw;
    x.beginPath();
    x.arc(256, 372, r, 0, Math.PI * 2);
    x.stroke();
    x.strokeStyle = color;
    x.lineCap = "round";
    x.beginPath();
    x.arc(256, 372, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    x.stroke();
  };
  ring(62, 0.78, "#f472b6", 12);
  ring(46, 0.52, "#a3e635", 12);
  ring(30, 0.9, "#22d3ee", 12);

  x.fillStyle = "#94a3b8";
  x.font = "500 20px system-ui, sans-serif";
  x.textAlign = "left";
  x.fillText("17:35", 40, 44);
  return toTexture(c);
}

/** 芯片丝印 */
export function chipTexture(title: string, sub: string) {
  const { c, x } = canvas(256, 256);
  x.clearRect(0, 0, 256, 256);
  x.fillStyle = "#9aa3ad";
  x.font = "700 54px system-ui, sans-serif";
  x.textAlign = "center";
  x.fillText(title, 128, 124);
  x.font = "500 30px system-ui, sans-serif";
  x.fillText(sub, 128, 172);
  return toTexture(c);
}

/** 柔光晕 */
export function glowTexture() {
  const { c, x } = canvas(256, 256);
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  return toTexture(c);
}
