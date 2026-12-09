/**
 * 客户端图像特征提取（供内置模型 Teardown-Vision-Lite 推理用）
 *
 * 全部在浏览器 Canvas 上完成，不上传原图给第三方：
 * 1. 等比缩放到 ≤96px 的分析网格（保留宽高比，避免拉伸污染 aspect）
 * 2. 用边框环估计背景，按亮度/饱和度差分离主体
 * 3. 计算 18 维几何 + 光度特征（矩形度、圆形度、对称性、连通域、屏幕亮块…）
 */

import { emptyFeatures, type ImageFeatures } from "./localVision.ts";

const GRID = 96;

type Mask = Uint8Array;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rr) h = ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6;
  else if (max === gg) h = ((bb - rr) / d + 2) / 6;
  else h = ((rr - gg) / d + 4) / 6;
  return [h, s, l];
}

/** 4 邻域连通域标记，返回面积与包围盒 */
function components(mask: Mask, w: number, h: number): { area: number; minX: number; maxX: number; minY: number; maxY: number }[] {
  const seen = new Uint8Array(mask.length);
  const out: { area: number; minX: number; maxX: number; minY: number; maxY: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    let area = 0;
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop() as number;
      const x = p % w;
      const y = (p - x) / w;
      area++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) {
        seen[p - 1] = 1;
        stack.push(p - 1);
      }
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) {
        seen[p + 1] = 1;
        stack.push(p + 1);
      }
      if (y > 0 && mask[p - w] && !seen[p - w]) {
        seen[p - w] = 1;
        stack.push(p - w);
      }
      if (y < h - 1 && mask[p + w] && !seen[p + w]) {
        seen[p + w] = 1;
        stack.push(p + w);
      }
    }
    out.push({ area, minX, maxX, minY, maxY });
  }
  return out.sort((a, b) => b.area - a.area);
}

export function extractFeatures(src: HTMLImageElement | HTMLCanvasElement | ImageBitmap): ImageFeatures {
  const sw = "naturalWidth" in src ? src.naturalWidth || src.width : src.width;
  const sh = "naturalHeight" in src ? src.naturalHeight || src.height : src.height;
  const scale = Math.min(1, GRID / Math.max(sw, sh));
  const gw = Math.max(8, Math.round(sw * scale));
  const gh = Math.max(8, Math.round(sh * scale));

  // 先把图缩到 ≤512 的中间尺寸，再用面积平均降到分析网格。
  // 不能直接 drawImage 到 96：浏览器对大幅缩小用的是 2×2 双线性采样，
  // 等于随机丢像素，同一样本在 Chrome / Safari 上会给出不同特征
  // （实测同一张示例图，面积平均下 top-1 概率 69%，canvas 直接缩只有 32%）。
  const mid = Math.min(512, Math.max(sw, sh));
  const mw = Math.max(gw, Math.round(sw * Math.min(1, mid / Math.max(sw, sh))));
  const mh = Math.max(gh, Math.round(sh * Math.min(1, mid / Math.max(sw, sh))));

  const c = document.createElement("canvas");
  c.width = mw;
  c.height = mh;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return emptyFeatures(gw, gh);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src as CanvasImageSource, 0, 0, mw, mh);
  const midData = ctx.getImageData(0, 0, mw, mh).data;
  return analyzePixels(boxResample(midData, mw, mh, gw, gh), gw, gh);
}

/** 面积平均降采样（与 Node 侧训练管线 resampleRaw 同一套算法） */
function boxResample(
  data: Uint8ClampedArray | Uint8Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Uint8ClampedArray {
  if (sw === dw && sh === dh) return new Uint8ClampedArray(data);
  const out = new Uint8ClampedArray(dw * dh * 4);
  const fx = sw / dw;
  const fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * fy;
    const y1 = Math.min(sh, y0 + fy);
    for (let x = 0; x < dw; x++) {
      const x0 = x * fx;
      const x1 = Math.min(sw, x0 + fx);
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        if (wy <= 0) continue;
        const row = sy * sw;
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const i = (row + sx) * 4;
          r += data[i] * w;
          g += data[i + 1] * w;
          b += data[i + 2] * w;
          n += w;
        }
      }
      const o = (y * dw + x) * 4;
      const k = n > 0 ? 1 / n : 0;
      out[o] = r * k;
      out[o + 1] = g * k;
      out[o + 2] = b * k;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * 纯像素分析：输入 RGBA 缓冲，输出 18 维特征。
 * 与 DOM 无关，所以能在 Node 里对合成图像做回归测试。
 */
export function analyzePixels(data: Uint8ClampedArray | Uint8Array, gw: number, gh: number): ImageFeatures {
  const n = gw * gh;
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  const hue = new Float32Array(n);
  /** 色度 = max-min：判断"白/灰"比 HSL 饱和度可靠（近白色 HSL 饱和度会虚高） */
  const chroma = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255;
    const g = data[i * 4 + 1] / 255;
    const b = data[i * 4 + 2] / 255;
    const [hh, ss, ll] = rgbToHsl(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    lum[i] = ll;
    sat[i] = ss;
    hue[i] = hh;
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }

  // ---------- 背景建模：边框环上拟合亮度平面 a + b·u + c·v ----------
  // 产品图常用渐变背景，用全局中位数会把背景的一部分误判成主体（角落尤其明显），
  // 所以这里对边框像素做最小二乘平面拟合，得到空间变化的背景亮度。
  const ring = Math.max(2, Math.round(Math.min(gw, gh) * 0.04));
  let n1 = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  let sl = 0;
  let sxl = 0;
  let syl = 0;
  let bgSatSum = 0;
  const addBg = (x: number, y: number) => {
    const u = x / Math.max(1, gw - 1);
    const v = y / Math.max(1, gh - 1);
    const l = lum[y * gw + x];
    n1 += 1;
    sx += u;
    sy += v;
    sxx += u * u;
    sxy += u * v;
    syy += v * v;
    sl += l;
    sxl += u * l;
    syl += v * l;
    bgSatSum += sat[y * gw + x];
  };
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (x < ring || y < ring || x >= gw - ring || y >= gh - ring) addBg(x, y);
    }
  }
  const bgSaturation = n1 ? bgSatSum / n1 : 0;
  // 3×3 法方程，Cramer 法则解出 a,b,c
  let ba = n1 ? sl / n1 : 0;
  let bb = 0;
  let bc = 0;
  {
    const det =
      n1 * (sxx * syy - sxy * sxy) - sx * (sx * syy - sxy * sy) + sy * (sx * sxy - sxx * sy);
    if (Math.abs(det) > 1e-6) {
      const da = sl * (sxx * syy - sxy * sxy) - sx * (sxl * syy - sxy * syl) + sy * (sxl * sxy - sxx * syl);
      const db = n1 * (sxl * syy - sxy * syl) - sl * (sx * syy - sxy * sy) + sy * (sx * syl - sxl * sy);
      const dc = n1 * (sxx * syl - sxl * sxy) - sx * (sx * syl - sxl * sy) + sl * (sx * sxy - sxx * sy);
      ba = da / det;
      bb = db / det;
      bc = dc / det;
    }
  }
  const bgAt = (x: number, y: number) => {
    const u = x / Math.max(1, gw - 1);
    const v = y / Math.max(1, gh - 1);
    return Math.min(1, Math.max(0, ba + bb * u + bc * v));
  };
  const bgLuminance = Math.min(1, Math.max(0, ba + bb * 0.5 + bc * 0.5));

  // ---------- 主体分割：与局部背景的亮度/饱和度差 ----------
  const dist = new Float32Array(n);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const dl = Math.abs(lum[i] - bgAt(x, y));
      const ds = Math.abs(sat[i] - bgSaturation);
      dist[i] = dl + ds * 0.6;
    }
  }
  // 自适应阈值：按"显著性"截断。固定阈值会把浅色表带、浅阴影也算进主体，
  // 把宽高比压扁（深色表带 + 深色背景最容易踩到）；阈值过低又会让渐变背景整片
  // 进入主体，所以取"绝对下限 + 高分位显著性"两者的较大值。
  const ranked = Array.from(dist).sort((a, b) => a - b);
  const p95 = ranked[Math.min(ranked.length - 1, Math.floor(ranked.length * 0.95))] ?? 0;
  const thr = Math.max(0.085, p95 * 0.3);
  let mask: Mask = new Uint8Array(n);
  let maskArea = 0;
  for (let i = 0; i < n; i++) {
    if (dist[i] > thr) {
      mask[i] = 1;
      maskArea++;
    }
  }
  // 低对比场景（白底白物）兜底：取差异最大的 32% 像素
  if (maskArea < n * 0.04) {
    const cut = ranked[Math.max(0, Math.floor(n * 0.68))] ?? 0;
    mask = new Uint8Array(n);
    maskArea = 0;
    for (let i = 0; i < n; i++) {
      if (dist[i] >= cut && dist[i] > 0.01) {
        mask[i] = 1;
        maskArea++;
      }
    }
  }

  // ---------- 去掉碎块（文字、反光点、背景杂点） ----------
  // 只保留面积 ≥ 最大连通域 8% 且 ≥ 全图 0.4% 的块，避免文字把外接框拉高、
  // 让宽高比失真（这是把扁长充电仓误判成手表的主因）。
  {
    const comps = components(mask, gw, gh);
    const largest = comps[0]?.area ?? 0;
    // 阈值从 8% 提到 12%：背景渐变残留的窄条（常贴在画面边缘）会显著拉大外接框，
    // 把竖长产品的宽高比抬高（手机 0.5 → 0.94 的元凶）。
    const keep = comps.filter((c) => c.area >= largest * 0.12 && c.area >= n * 0.004);
    if (keep.length > 0 && keep.length < comps.length) {
      const clean = new Uint8Array(n);
      for (const c of keep) {
        // 用外接框回填该连通域内的像素
        for (let y = c.minY; y <= c.maxY; y++) {
          for (let x = c.minX; x <= c.maxX; x++) {
            const i = y * gw + x;
            if (!mask[i]) continue;
            clean[i] = 1;
          }
        }
      }
      // 校验：回填不能把不同块之间的空隙算进来
      let cleaned = 0;
      for (let i = 0; i < n; i++) if (clean[i]) cleaned++;
      if (cleaned >= keep.reduce((a, c) => a + c.area, 0) && cleaned >= n * 0.02) {
        mask = clean;
        maskArea = cleaned;
      }
    }
  }

  let minX = gw;
  let maxX = -1;
  let minY = gh;
  let maxY = -1;
  let lumSum = 0;
  let lumSq = 0;
  let satSum = 0;
  let light = 0;
  let dark = 0;
  let ySum = 0;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (!mask[i]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      lumSum += lum[i];
      lumSq += lum[i] * lum[i];
      satSum += sat[i];
      ySum += y;
      if (lum[i] > 0.78 && chroma[i] < 0.14) light++;
      if (lum[i] < 0.22) dark++;
    }
  }
  if (maxX < 0) return emptyFeatures(gw, gh);

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const bboxArea = bw * bh;

  // ---------- 屏幕亮块（外接框内最大高亮连通块） ----------
  // 只在主体内部找亮块：否则白底会整片被算成"屏幕"，screenShare 直接失真
  const brightMask = new Uint8Array(n);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const i = y * gw + x;
      if (mask[i] && lum[i] > 0.66 && chroma[i] < 0.16) brightMask[i] = 1;
    }
  }
  const brightComps = components(brightMask, gw, gh);
  const bigBright = brightComps[0];
  const brightRect = bigBright ? Math.min(1, bigBright.area / bboxArea) : 0;
  const screenAspect = bigBright ? (bigBright.maxX - bigBright.minX + 1) / Math.max(1, bigBright.maxY - bigBright.minY + 1) : 0;

  // ---------- 圆形度：外接框四角占用率越低越接近圆 ----------
  const cs = Math.max(2, Math.round(Math.min(bw, bh) * 0.16));
  let cornerHit = 0;
  let cornerTotal = 0;
  const cornerBoxes: [number, number][] = [
    [minX, minY],
    [maxX - cs + 1, minY],
    [minX, maxY - cs + 1],
    [maxX - cs + 1, maxY - cs + 1],
  ];
  for (const [cx0, cy0] of cornerBoxes) {
    for (let y = cy0; y < cy0 + cs; y++) {
      for (let x = cx0; x < cx0 + cs; x++) {
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        cornerTotal++;
        if (mask[y * gw + x]) cornerHit++;
      }
    }
  }
  const cornerDensity = cornerTotal ? cornerHit / cornerTotal : 0;
  const fill = Math.min(1, maskArea / bboxArea);
  // 圆形度：正圆的外接框填充率恒为 π/4≈0.785，四角必然空；
  // 圆角矩形虽然四角也空，但填充率接近 1。两者结合才能区分圆表盘与方形充电仓。
  const fillCirc = Math.min(1, Math.max(0, 1 - Math.abs(fill - 0.785) / 0.3));
  const cornerCirc = Math.min(1, Math.max(0, 1 - cornerDensity / 0.26));
  const circularity = Math.min(1, Math.max(0, 0.65 * fillCirc + 0.35 * cornerCirc));

  // ---------- 左右对称度 ----------
  let symHit = 0;
  let symTotal = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const mx = maxX - (x - minX);
      if (mx < minX) continue;
      const a = y * gw + x;
      const b = y * gw + mx;
      symTotal++;
      const dm = mask[a] === mask[b] ? 0 : 1;
      const dl = Math.abs(lum[a] - lum[b]);
      if (dm === 0 && dl < 0.22) symHit++;
    }
  }
  const symmetry = symTotal ? symHit / symTotal : 0;

  // ---------- 边缘密度（Sobel） + 水平/垂直边缘能量比 ----------
  // 键盘、格栅、空调出风口以水平边缘为主；条状手柄、立式机箱以垂直边缘为主。
  let edges = 0;
  let gxSum = 0;
  let gySum = 0;
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      const gx = lum[i - gw + 1] + 2 * lum[i + 1] + lum[i + gw + 1] - lum[i - gw - 1] - 2 * lum[i - 1] - lum[i + gw - 1];
      const gy = lum[i + gw - 1] + 2 * lum[i + gw] + lum[i + gw + 1] - lum[i - gw - 1] - 2 * lum[i - gw] - lum[i - gw + 1];
      if (Math.hypot(gx, gy) > 0.42) edges++;
      if (x >= minX && x <= maxX && y >= minY && y <= maxY && mask[i]) {
        gxSum += Math.abs(gx);
        gySum += Math.abs(gy);
      }
    }
  }
  const edgeDensity = edges / n;

  // ---------- 连通域（面积 ≥ 主体 6% 视为独立主体） ----------
  const subjects = components(mask, gw, gh).filter((c) => c.area >= maskArea * 0.06);
  const blobCount = Math.min(6, subjects.length);
  // 双体均衡度：左右耳塞面积接近（≈1）；表壳与表带、机身与附件则悬殊
  const blobPairRatio = subjects.length >= 2 ? subjects[1].area / Math.max(1, subjects[0].area) : 0;

  // ---------- 上部深色占比（摄像头模组） ----------
  const topH = Math.max(1, Math.round(bh * 0.3));
  let topDark = 0;
  let topTotal = 0;
  for (let y = minY; y < minY + topH && y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      topTotal++;
      if (lum[y * gw + x] < 0.2) topDark++;
    }
  }
  const darkSpotTop = topTotal ? topDark / topTotal : 0;

  // ---------- 色相离散度（按色度加权，避免白/灰像素的现象噪声） ----------
  let cx = 0;
  let cy = 0;
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    const w = chroma[i];
    const a = hue[i] * Math.PI * 2;
    cx += Math.cos(a) * w;
    cy += Math.sin(a) * w;
    wsum += w;
  }
  const resultant = wsum > 0 ? Math.hypot(cx / wsum, cy / wsum) : 0;
  const hueSpread = Math.min(1, Math.max(0, 1 - resultant));

  // ---------- 竖向轮廓：6 段带宽、腰身比、重心 ----------
  const BANDS = 6;
  const bandW: number[] = [];
  for (let b = 0; b < BANDS; b++) {
    const y0 = minY + Math.floor((bh * b) / BANDS);
    const y1 = Math.min(maxY, minY + Math.floor((bh * (b + 1)) / BANDS) - 1);
    let bMin = gw;
    let bMax = -1;
    for (let y = y0; y <= Math.max(y0, y1); y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!mask[y * gw + x]) continue;
        if (x < bMin) bMin = x;
        if (x > bMax) bMax = x;
      }
    }
    bandW.push(bMax >= bMin ? (bMax - bMin + 1) / bw : 0);
  }
  const widthMax = Math.max(...bandW, 1e-3);
  const widthMin = Math.min(...bandW.filter((v) => v > 0), widthMax);
  const waist = Math.min(1, widthMin / widthMax);
  const profileTop = bandW[0];
  const profileMid = bandW[Math.floor(BANDS / 2)];
  const profileBottom = bandW[BANDS - 1];

  let topMass = 0;
  const topCut = Math.min(maxY + 1, minY + bh / 3);
  for (let y = minY; y < topCut; y++) {
    for (let x = minX; x <= maxX; x++) if (mask[y * gw + x]) topMass++;
  }
  const bandTopShare = maskArea ? topMass / maskArea : 0;

  // ---------- 纹理能量（拉普拉斯绝对值，反映格栅 / 按键 / 网罩） ----------
  let texSum = 0;
  let texN = 0;
  for (let y = minY + 1; y < maxY; y++) {
    for (let x = minX + 1; x < maxX; x++) {
      const i = y * gw + x;
      if (!mask[i]) continue;
      texSum += Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - gw] - lum[i + gw]);
      texN++;
    }
  }
  const texture = texN ? texSum / texN : 0;
  const lumMean = maskArea ? lumSum / maskArea : 0;
  const contrast = Math.sqrt(Math.max(0, (maskArea ? lumSq / maskArea : 0) - lumMean * lumMean));
  const colorfulness = maskArea ? Math.min(1, wsum / maskArea) : 0;
  const hueMean = wsum > 0 ? ((Math.atan2(cy, cx) / (Math.PI * 2) + 1) % 1) : 0;
  const screenShare = maskArea ? Math.min(1, (brightRect * bboxArea) / maskArea) : 0;
  const centroidY = maskArea && bh > 0 ? Math.min(1, Math.max(0, (ySum / maskArea - minY) / bh)) : 0.5;
  const edgeHorizRatio = gxSum + gySum > 0 ? gySum / (gxSum + gySum) : 0.5;

  // ---------- 4x4 轮廓网格 / 8x8 亮度网格 ----------
  // 只看整幅统计量，便携显示器与数位板、耳机仓与体脂秤几乎同分布；
  // 网格保留了"屏幕在上半、按键在下半、镜头偏左"这类空间结构。
  // 轮廓网格只回答"这块有没有机身"，对"一体机身"和"仓里装了两只耳机"给出
  // 相同答案；亮度网格细到 8×8 才分得开屏幕/上盖/按键/镜头的排布。
  const SHAPE_N = 4;
  const LUM_N = 8;
  const shapeGrid = new Array(SHAPE_N * SHAPE_N).fill(0);
  const lumGrid = new Array(LUM_N * LUM_N).fill(0);

  /** 把 [0,1] 的归一化区间映射到像素范围（用浮点边界 + 包含判定，避免不均匀分块） */
  const cellOf = (i: number, count: number, lo: number, span: number) => {
    const a = lo + (span * i) / count;
    const b = lo + (span * (i + 1)) / count;
    return [Math.floor(a), Math.max(Math.floor(a) + 1, Math.ceil(b))] as const;
  };

  for (let gy = 0; gy < SHAPE_N; gy++) {
    const [y0, y1] = cellOf(gy, SHAPE_N, minY, bh);
    for (let gx = 0; gx < SHAPE_N; gx++) {
      const [x0, x1] = cellOf(gx, SHAPE_N, minX, bw);
      let hit = 0;
      let tot = 0;
      for (let y = y0; y < Math.min(maxY + 1, y1); y++) {
        for (let x = x0; x < Math.min(maxX + 1, x1); x++) {
          tot++;
          if (mask[y * gw + x]) hit++;
        }
      }
      shapeGrid[gy * SHAPE_N + gx] = tot ? hit / tot : 0;
    }
  }

  for (let gy = 0; gy < LUM_N; gy++) {
    const [y0, y1] = cellOf(gy, LUM_N, minY, bh);
    for (let gx = 0; gx < LUM_N; gx++) {
      const [x0, x1] = cellOf(gx, LUM_N, minX, bw);
      let lsum = 0;
      let tot = 0;
      for (let y = y0; y < Math.min(maxY + 1, y1); y++) {
        for (let x = x0; x < Math.min(maxX + 1, x1); x++) {
          tot++;
          lsum += lum[y * gw + x];
        }
      }
      lumGrid[gy * LUM_N + gx] = tot ? lsum / tot : 0;
    }
  }

  const r2 = (v: number) => Number(v.toFixed(4));

  return {
    gridW: gw,
    gridH: gh,
    bgLuminance: r2(bgLuminance),
    bgSaturation: r2(bgSaturation),
    coverage: r2(maskArea / n),
    aspect: r2(bw / Math.max(1, bh)),
    fill: r2(fill),
    meanLuminance: r2(lumMean),
    meanSaturation: r2(satSum / maskArea),
    lightRatio: r2(light / maskArea),
    darkRatio: r2(dark / maskArea),
    brightRect: r2(brightRect),
    screenAspect: r2(screenAspect),
    circularity: r2(circularity),
    symmetry: r2(symmetry),
    edgeDensity: r2(edgeDensity),
    blobCount,
    blobPairRatio: r2(blobPairRatio),
    hueSpread: r2(hueSpread),
    darkSpotTop: r2(darkSpotTop),
    hueMean: r2(hueMean),
    colorfulness: r2(colorfulness),
    contrast: r2(contrast),
    texture: r2(texture),
    profileTop: r2(profileTop),
    profileMid: r2(profileMid),
    profileBottom: r2(profileBottom),
    waist: r2(waist),
    bandTopShare: r2(bandTopShare),
    edgeHorizRatio: r2(edgeHorizRatio),
    screenShare: r2(screenShare),
    centroidY: r2(centroidY),
    shapeGrid: shapeGrid.map(r2),
    lumGrid: lumGrid.map(r2),
  };
}

/** 从 dataURL 造一个可绘制的图片对象 */
export async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return img;
}
