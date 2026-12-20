// 소개 페이지 첫 화면의 물결 그림(파형 리본)을 PNG에서 SVG로 옮기고, 그 SVG를 페이지에 깔 그림(AVIF, WebP)으로 굽는다.
//   npm run landing:wave  ->  assets/landing/hero-wave.svg, src/img/landing/hero-wave.avif, hero-wave.webp
// 원본은 assets/landing/hero-wave.png(바탕이 투명한 1344 x 756 그림)다. 그림을 바꿨으면 이 스크립트를 다시 돌린다.
//
// 원본은 사진처럼 부드러운 명암으로 그린 그림이라 도형 몇 개로는 옮길 수 없다. 그래서 둘로 나눠 담는다.
//   모양과 명암: 알파(불투명도)를 밝기 마스크로 그린다. 알파를 문턱값 여러 개로 잘라 얻은 또렷한 윤곽(clipPath) 안에
//     그 층의 명암을 흐린 조각(feGaussianBlur)으로 채운다. 윤곽은 리본의 날카로운 가장자리를, 흐린 조각은 부드러운 명암을 맡는다.
//   색: 알파와 따로, 색만 매끈하게 다듬어 몇 가지 색 덩어리로 나눠 흐리게 깐다.
// 끝에 만든 SVG를 다시 그려 원본과 견준 값(PSNR)과 파일 크기를 찍는다. 값을 고쳤으면 이 숫자와 화면을 함께 본다.
//
// 페이지에는 SVG를 그대로 쓰지 않고 두 배 크기로 구운 그림을 쓴다. 이 SVG는 넓은 흐림 필터를 열 번, 복잡한 윤곽으로 여덟 번 자르기 때문에
// 브라우저가 한 번 그리는 데 0.1초 넘게 걸린다. 처음 나타날 때와 같은 층의 다른 것이 바뀔 때마다 다시 그려, 그동안 페이지의 모든 움직임이 끊겼다.
// 구운 그림은 브라우저가 풀기만 하면 된다. SVG는 크기를 바꿔 다시 구울 수 있는 벡터 원본으로 남긴다.

import { writeFile } from 'node:fs/promises';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { makeBlur, fillHoles } from './hero-wave/fields.mjs';
import { loopPath } from './hero-wave/fit.mjs';
import { distanceTo, dropSmall, fillNearest } from './hero-wave/regions.mjs';
import { fitLoop, traceLevel } from './hero-wave/trace.mjs';
import { bilateral, isoLoops, loopArea, padField } from './hero-wave/vec.mjs';

const SRC = 'assets/landing/hero-wave.png';
const OUT = 'assets/landing/hero-wave.svg';
// 페이지에 까는 그림. AVIF가 작고 또렷해서 먼저 쓰고, AVIF를 모르는 브라우저는 WebP를 받는다(index.html의 <picture>).
const BAKED = [
  ['src/img/landing/hero-wave.avif', (image) => image.avif({ quality: 50, effort: 6 })],
  ['src/img/landing/hero-wave.webp', (image) => image.webp({ quality: 80, alphaQuality: 60, effort: 6 })],
];
const BAKE_SCALE = 2;      // 넓은 화면과 고해상도 화면에서도 리본의 가장자리가 또렷하게 두 배(2688 x 1512)로 굽는다

const cfg = {
  thresholds: [0.04, 0.1, 0.18, 0.28, 0.4, 0.53, 0.67, 0.82],     // 알파를 자르는 문턱값. 하나마다 또렷한 윤곽이 생긴다
  sigma: 2.5,                // 층 안의 명암과 색을 흐리는 폭(px)
  denoise: [1.5, 0.06],      // 윤곽을 따기 전에 잡티를 지우는 양방향 필터(거리, 값 차이)
  strong: 0.03,              // 명암 목표는 잡티를 더 세게 지운 쪽으로 이만큼까지만 옮긴다
  crisp: { tolMin: 0.25, tolMax: 4, eps: 0.03, sigma: 6, k: 1.5, minArea: 2.5 },     // 윤곽 다듬기: 가장자리가 날카로울수록 촘촘하게
  sliver: 1.2,               // 윤곽 곁의 반쯤 걸친 칸은 맞출 때 덜 믿는다(이 폭으로 흐려서 가린다)
  margin: 0.05,              // 판의 값이 층의 문턱 밖으로 나갈 수 있는 폭(날카로운 가장자리 곁)
  marginSoft: 0.15,          // 같은 폭(부드러운 곳)
  iters: 16,
  qMin: 1 / 64,              // 가장 잔 밝기 단계
  mMax: 4,                   // 한 층을 2^mMax 단계까지 나눈다
  spacing: 2.5,              // 밝기 단계 사이의 거리(흐림 폭의 몇 배)
  zone: 1.6,                 // 보이는 곳에서 흐림 폭의 몇 배까지 조각을 그리나
  patch: { minArea: 40, tol: 1, smooth: 3, limit: 1.5, stroke: 1.5 },
  color: { n: 24, pre: 1.5, bil: [4, 0.1, 2], zone: 5, minArea: 80 },
};
const P = 16;      // 흐림이 가장자리에서 어두워지지 않게 둘레에 덧대는 폭
const NAVY = [0x11, 0x16, 0x2a];      // 견줘 볼 때 까는 바탕(소개 페이지의 남색)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v, a, b) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const hex = (rgb) => `#${rgb.map((v) => clamp(Math.round(v * 255), 0, 255).toString(16).padStart(2, '0')).join('')}`.replace(/^#(.)\1(.)\2(.)\3$/, '#$1$2$3');
const gray = (v) => hex([v, v, v]);

/* ---------- 원본 읽기 ---------- */

const { data: px, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const FW = info.width, FH = info.height;
// 그림의 왼쪽은 비어 있다. 내용이 시작하는 곳의 조금 앞(X0)부터만 다뤄 계산과 흐림을 줄인다.
let minX = FW;
for (let y = 0; y < FH; y++) for (let x = 0; x < minX; x++) if (px[(y * FW + x) * 4 + 3] > 8) { minX = x; break; }
const X0 = Math.max(0, Math.floor((minX - 44) / 8) * 8);
const w = FW - X0, h = FH, N = w * h;
const W = w + 2 * P, H = h + 2 * P, M = W * H;      // 둘레를 덧댄 크기
const A = new Float32Array(N);
const RGB = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = y * w + x, j = (y * FW + x + X0) * 4;
  A[i] = px[j + 3] / 255;
  for (let c = 0; c < 3; c++) RGB[c][i] = px[j + c] / 255;
}
const off = [0.5 - P + X0, 0.5 - P];      // 덧댄 자리표(칸의 가운데) → 그림 자리표
const RX = X0 - P, RW = w + 2 * P;        // 흐림과 바탕 네모를 두는 자리(그림의 오른쪽 부분)
const rectAttr = `x="${RX}" y="${-P}" width="${RW}" height="${FH + 2 * P}"`;

/** 딱지가 v인 곳의 테두리를 경로 글자로(덩어리마다 닫힌 고리) */
const tracePatches = (lab, v, stats) => {
  const mask = new Float32Array(M);
  for (let i = 0; i < M; i++) mask[i] = lab[i] === v ? 1 : 0;
  let d = '';
  for (const raw of isoLoops(mask, W, H, 0.5)) {
    if (Math.abs(loopArea(raw)) < 4) continue;
    const segs = fitLoop(raw, { sigma: cfg.patch.smooth, limit: cfg.patch.limit, tol: cfg.patch.tol, cornerAngle: 70 });
    stats.segs += segs.length; stats.loops += 1;
    d += loopPath(segs, 0, off);
  }
  return d;
};

/* ---------- 모양과 명암: 알파를 밝기 마스크로 ---------- */

const buildMask = async () => {
  const K = cfg.thresholds.length;
  // 잡티를 살짝 지운 것(mild)에서 윤곽을 따고, 명암은 조금 더 지운 목표(target)에 맞춘다. 가는 줄과 가장자리는 mild에 남는다.
  const mild = bilateral(A, w, h, cfg.denoise[0], cfg.denoise[1]);
  const strong = bilateral(bilateral(A, w, h, 3, 0.06), w, h, 3, 0.05);
  const F = padField(mild, w, h, P).data;
  const target = padField(Float32Array.from(mild, (v, i) => v + clamp(strong[i] - v, -cfg.strong, cfg.strong)), w, h, P).data;

  // 가장자리가 얼마나 날카로운가(둘레 5 x 5칸에서 가장 큰 기울기). 가는 줄이 촘촘한 곳에서도 작아지지 않게 흐리지 않은 값으로 잰다.
  const grad = new Float32Array(M);
  {
    const g0 = new Float32Array(M), tmp = new Float32Array(M);
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) g0[y * W + x] = Math.max(Math.abs(F[y * W + x + 1] - F[y * W + x]), Math.abs(F[(y + 1) * W + x] - F[y * W + x]));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let d = -2; d <= 2; d++) m = Math.max(m, g0[y * W + clamp(x + d, 0, W - 1)]); tmp[y * W + x] = m; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let d = -2; d <= 2; d++) m = Math.max(m, tmp[clamp(y + d, 0, H - 1) * W + x]); grad[y * W + x] = m; }
  }
  const gradAt = (x, y) => grad[clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)];

  // 1. 또렷한 윤곽: 문턱값마다의 등고선. 날카로운 가장자리에서는 조금만 다듬고, 부드러운 곳에서는 넉넉히 다듬어 점을 줄인다.
  const { tolMin, tolMax, eps, sigma: cs, k: ck, minArea } = cfg.crisp;
  const tol = (x, y) => clamp(eps / (gradAt(x, y) + 1e-6), tolMin, tolMax);
  const crispStats = { segs: 0, loops: 0, len: 0 };
  const clips = cfg.thresholds.map((t) => traceLevel(F, W, H, t, { minArea, sigma: cs, limit: (x, y) => ck * tol(x, y), tol, stats: crispStats, off }));

  // 2. 층의 무게: 윤곽을 실제로 칠해 칸마다 덮인 정도를 얻는다. 층 k는 윤곽 k 안쪽이면서 그 위 윤곽들에 가려지지 않은 곳에 보인다.
  const cover = [];
  for (const d of clips) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${RX} ${-P} ${W} ${H}"><rect x="${RX}" y="${-P}" width="${W}" height="${H}" fill="#000"/><path fill="#fff" fill-rule="evenodd" d="${d}"/></svg>`;
    cover.push(Float32Array.from(await sharp(Buffer.from(svg)).greyscale().raw().toBuffer(), (v) => v / 255));
  }
  const wgt = [];
  for (let k = 0; k <= K; k++) {
    const wk = new Float32Array(M);
    for (let i = 0; i < M; i++) { let v = k ? cover[k - 1][i] : 1; for (let j = k; j < K; j++) v *= 1 - cover[j][i]; wk[i] = v; }
    wgt.push(wk);
  }
  // 맞출 때의 무게: 날카로운 가장자리에 반쯤 걸친 칸(값이 섞여 있다)은 빼되, 가는 능선과 골은 남긴다.
  const blurSliver = makeBlur(W, H, cfg.sliver), blurNear = makeBlur(W, H, 1);
  const band = new Uint8Array(M);
  for (let i = 0; i < M; i++) { let k = 0; while (k < K && F[i] >= cfg.thresholds[k]) k++; band[i] = k; }
  const fitW = wgt.map((wk, k) => {
    const b = blurSliver(wk);
    const up = blurNear(Float32Array.from(band, (v) => (v > k ? 1 : 0)));
    const down = blurNear(Float32Array.from(band, (v) => (v < k ? 1 : 0)));
    return Float32Array.from(wk, (v, i) => v * Math.max(sstep(b[i], 0.35, 0.6), 1 - sstep(Math.min(up[i], down[i]), 0.08, 0.25)));
  });

  // 3. 층마다의 판: 흐린 뒤에 목표와 맞도록 고쳐 간다(Landweber).
  //    부드러운 곳에서는 판이 윤곽 너머(가려지는 쪽)에서도 원본 값을 따라가게 둔다. 그래야 윤곽 양쪽 층이 윤곽에서 같은 값으로 만난다.
  //    날카로운 가장자리 곁에서는 보이는 쪽 값을 이어 붙이고 좁게 묶는다(너머의 값이 흐림으로 번져 들어오지 않게).
  const bandA = (k) => (k ? cfg.thresholds[k - 1] : 0), bandB = (k) => (k < K ? cfg.thresholds[k] : 1);
  const softness = Float32Array.from(grad, (v) => 1 - sstep(v, 0.03, 0.08));
  const clampField = (f, k) => {
    for (let i = 0; i < M; i++) {
      const mg = cfg.margin + softness[i] * (cfg.marginSoft - cfg.margin);
      f[i] = clamp(f[i], k ? Math.max(0, bandA(k) - mg) : 0, k < K ? Math.min(1, bandB(k) + mg) : 1);
    }
  };
  const fields = fitW.map((wk, k) => {
    const f = fillHoles(target, wk, W, H);
    for (let i = 0; i < M; i++) f[i] += softness[i] * (target[i] - f[i]);
    clampField(f, k);
    return f;
  });
  const blur = makeBlur(W, H, cfg.sigma);
  const model = new Float32Array(M), tmp = new Float32Array(M);
  const blurred = fields.map(() => new Float32Array(M));
  const evalModel = (fs) => {
    model.fill(0);
    fs.forEach((f, k) => { blur(f, blurred[k]); for (let i = 0; i < M; i++) model[i] += wgt[k][i] * blurred[k][i]; });
  };
  for (let it = 0; it < cfg.iters; it++) {
    evalModel(fields);
    fields.forEach((f, k) => {
      for (let i = 0; i < M; i++) tmp[i] = fitW[k][i] * (target[i] - model[i]);
      blur(tmp, tmp);
      for (let i = 0; i < M; i++) f[i] += 1.6 * tmp[i];
      clampField(f, k);
    });
  }

  // 4. 판을 밝기 단계로 나눠 조각(도형)으로 만든다. 조각은 흐려져 다시 매끈한 명암이 된다.
  //    단계의 눈금은 층의 아래, 위 문턱에 맞춘다: 문턱이 늘 한 단계의 값이어야 윤곽 양쪽의 밝기가 이어진다.
  //    기울기가 급한 곳은 단계를 거칠게 잡아(단계 사이가 흐림 폭의 spacing배) 조각 수를 줄인다.
  const ZERO = 1 << 12;      // 딱지를 0 이상으로 두려고 더하는 값(문턱 아래로 내려간 값도 담는다. -1은 '빈 칸'이다)
  const steps = (k) => clamp(Math.round(Math.log2((bandB(k) - bandA(k)) / cfg.qMin)), 0, cfg.mMax);
  const valueOf = (k, lab) => bandA(k) + ((lab - ZERO) * (bandB(k) - bandA(k))) / (1 << steps(k));
  const blurG = makeBlur(W, H, 3);
  const patchStats = { segs: 0, loops: 0 };
  const layers = fields.map((f, k) => {
    const a = bandA(k), bw = bandB(k) - a, mc = steps(k);
    const gm = new Float32Array(M);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) gm[y * W + x] = Math.hypot(f[y * W + x + 1] - f[y * W + x - 1], f[(y + 1) * W + x] - f[(y - 1) * W + x]) / 2;
    blurG(gm, gm);
    const dist = distanceTo(Uint8Array.from(fitW[k], (v) => (v > 0.05 ? 1 : 0)), W, H);
    const lab = new Int32Array(M).fill(-1);
    const count = new Map();
    for (let i = 0; i < M; i++) {
      if (dist[i] > cfg.zone * cfg.sigma) continue;      // 보이는 곳에서 먼 데는 바탕값으로 둔다
      const m = clamp(Math.round(Math.log2(bw / (cfg.spacing * cfg.sigma * gm[i] + 1e-9))), 0, mc);
      const step = 1 << (mc - m);
      lab[i] = ZERO + Math.round((((f[i] - a) / bw) * (1 << mc)) / step) * step;
      count.set(lab[i], (count.get(lab[i]) || 0) + 1);
    }
    // 바탕값: 조각 가운데 가장 넓은 값. 네모 하나로 깔고, 나머지 값만 도형으로 그린다.
    const base = count.size ? [...count.entries()].sort((p, q) => q[1] - p[1])[0][0] : ZERO + (1 << Math.max(0, mc - 1));
    for (let i = 0; i < M; i++) if (lab[i] < 0) lab[i] = base;
    for (let pass = 0; pass < 2; pass++) { if (dropSmall(lab, W, H, cfg.patch.minArea)) fillNearest(lab, W, H); }      // 작은 덩어리는 둘레에 합친다
    const paths = [];
    for (const v of [...new Set(lab)].sort((p, q) => p - q)) {
      if (v === base) continue;
      const d = tracePatches(lab, v, patchStats);
      if (d) paths.push([valueOf(k, v), d]);
    }
    return { base: valueOf(k, base), paths };
  });

  // 5. 조립: 층 k는 윤곽 k로 자르고(clip-path), 그 안에서 조각을 흐린다. 같은 색 테두리(stroke)는 조각 사이의 틈을 메운다.
  const layerSvg = (l) => `<g filter="url(#b)"><rect ${rectAttr} fill="${gray(l.base)}"/>${l.paths.map(([v, d]) => `<path fill="${gray(v)}" stroke="${gray(v)}" d="${d}"/>`).join('')}</g>`;
  const defs = clips.map((d, i) => `<clipPath id="c${i + 1}"><path clip-rule="evenodd" d="${d}"/></clipPath>`).join('');
  const content = `<g fill-rule="evenodd" stroke-width="${cfg.patch.stroke}" stroke-linejoin="round">${layers.map((l, k) => (k ? `<g clip-path="url(#c${k})">${layerSvg(l)}</g>` : layerSvg(l))).join('')}</g>`;
  console.log(`모양: 윤곽 ${crispStats.loops}개(곡선 ${crispStats.segs}토막, ${defs.length}바이트), 명암 조각 ${patchStats.loops}개(곡선 ${patchStats.segs}토막, ${content.length}바이트)`);
  return { defs, content };
};

/* ---------- 색 ---------- */

const buildColor = () => {
  const { n, pre, bil, zone, minArea } = cfg.color;
  // 매끈한 색: 알파를 곱해 흐린 뒤 다시 나눈다(투명한 곳의 색은 믿지 않는다). 알파가 없는 곳은 둘레의 색으로 메운다.
  const blurP = makeBlur(w, h, pre);
  const bA = blurP(A);
  const hole = Float32Array.from(bA, (v) => Math.min(1, v / 0.05));
  const C = RGB.map((ch) => { const b = blurP(Float32Array.from(ch, (v, i) => v * A[i])); return fillHoles(Float32Array.from(b, (v, i) => (bA[i] > 1e-4 ? v / bA[i] : 0)), hole, w, h); });
  // 얼룩덜룩한 색 무늬는 지우고 색이 바뀌는 경계는 남긴다(세 색을 함께 보는 양방향 필터, 알파가 무게).
  {
    const [ss, sr, times] = bil;
    const r = Math.ceil(ss * 2);
    const ker = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) ker.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * ss * ss))]);
    for (let t = 0; t < times; t++) {
      const out = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (bA[i] < 0.004) { for (let c = 0; c < 3; c++) out[c][i] = C[c][i]; continue; }
        let s0 = 0, s1 = 0, s2 = 0, ws = 0;
        for (const [dx, dy, kw] of ker) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          const e = (C[0][j] - C[0][i]) ** 2 + (C[1][j] - C[1][i]) ** 2 + (C[2][j] - C[2][i]) ** 2;
          const wt = kw * Math.exp(-e / (2 * sr * sr)) * (bA[j] + 0.002);
          s0 += wt * C[0][j]; s1 += wt * C[1][j]; s2 += wt * C[2][j]; ws += wt;
        }
        out[0][i] = s0 / ws; out[1][i] = s1 / ws; out[2][i] = s2 / ws;
      }
      for (let c = 0; c < 3; c++) C[c] = out[c];
    }
  }
  // 색을 n가지로 묶는다(k-평균, 알파가 무게). 처음 중심은 가장 먼 점 고르기로 정해 늘 같은 결과가 나온다.
  const samp = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x; if (A[i] > 0.03) samp.push(i); }
  const d2 = (i, c) => (C[0][i] - c[0]) ** 2 + (C[1][i] - c[1]) ** 2 + (C[2][i] - c[2]) ** 2;
  let cen = [[0, 1, 2].map((c) => { let s = 0, ws = 0; for (const i of samp) { s += C[c][i] * A[i]; ws += A[i]; } return s / ws; })];
  const far = new Float32Array(samp.length).fill(Infinity);
  while (cen.length < n) {
    let best = 0, bd = -1;
    for (let s = 0; s < samp.length; s++) {
      far[s] = Math.min(far[s], d2(samp[s], cen.at(-1)));
      const score = far[s] * Math.min(1, A[samp[s]] * 2);
      if (score > bd) { bd = score; best = s; }
    }
    cen.push([0, 1, 2].map((c) => C[c][samp[best]]));
  }
  const nearest = (i) => { let b = 0, bd = Infinity; for (let k = 0; k < cen.length; k++) { const d = d2(i, cen[k]); if (d < bd) { bd = d; b = k; } } return b; };
  for (let it = 0; it < 20; it++) {
    const sum = cen.map(() => [0, 0, 0, 0]);
    for (const i of samp) { const s = sum[nearest(i)]; s[0] += C[0][i] * A[i]; s[1] += C[1][i] * A[i]; s[2] += C[2][i] * A[i]; s[3] += A[i]; }
    cen = cen.map((c, k) => (sum[k][3] > 0 ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]] : c));
  }
  // 칸마다 가장 가까운 색의 딱지를 붙이고, 덩어리의 테두리를 딴다. 보이는 곳에서 먼 데는 바탕색으로 둔다(가려질 곳에 도형을 그리지 않는다).
  const lab = new Int32Array(M).fill(-1);
  const count = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (bA[i] <= 0.015) continue;
    const v = nearest(i);
    lab[(y + P) * W + x + P] = v;
    count.set(v, (count.get(v) || 0) + 1);
  }
  const base = [...count.entries()].sort((p, q) => q[1] - p[1])[0][0];
  const dist = distanceTo(Uint8Array.from(lab, (v) => (v >= 0 ? 1 : 0)), W, H);
  fillNearest(lab, W, H);
  for (let pass = 0; pass < 2; pass++) { if (dropSmall(lab, W, H, minArea)) fillNearest(lab, W, H); }
  for (let i = 0; i < M; i++) if (dist[i] > zone) lab[i] = base;
  const stats = { segs: 0, loops: 0 };
  const paths = [];
  for (const v of [...new Set(lab)].sort((p, q) => p - q)) {
    if (v === base) continue;
    const d = tracePatches(lab, v, stats);
    if (d) paths.push([hex(cen[v]), d]);
  }
  const content = `<g filter="url(#b)" fill-rule="evenodd" stroke-width="${cfg.patch.stroke}" stroke-linejoin="round"><rect ${rectAttr} fill="${hex(cen[base])}"/>${paths.map(([c, d]) => `<path fill="${c}" stroke="${c}" d="${d}"/>`).join('')}</g>`;
  console.log(`색: ${paths.length + 1}가지, 덩어리 ${stats.loops}개(곡선 ${stats.segs}토막, ${content.length}바이트)`);
  return content;
};

/* ---------- 조립과 확인 ---------- */

const mask = await buildMask();
const color = buildColor();
// 흐림은 sRGB 값 그대로 한다(color-interpolation-filters). 마스크는 회색의 밝기가 곧 알파다.
const filter = `<filter id="b" filterUnits="userSpaceOnUse" ${rectAttr} color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${cfg.sigma}"/></filter>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FW}" height="${FH}" viewBox="0 0 ${FW} ${FH}"><defs>${filter}${mask.defs}<mask id="m" maskUnits="userSpaceOnUse" x="${X0}" y="0" width="${w}" height="${FH}">${mask.content}</mask></defs><g mask="url(#m)">${color}</g></svg>\n`;
await writeFile(OUT, svg);

// 만든 SVG를 다시 그려 원본과 견준다(남색 바탕에 얹은 값으로)
const out = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
let se = 0;
for (let i = 0; i < FW * FH; i++) {
  const ao = out[i * 4 + 3] / 255, ar = px[i * 4 + 3] / 255;
  for (let c = 0; c < 3; c++) se += (out[i * 4 + c] * ao + NAVY[c] * (1 - ao) - (px[i * 4 + c] * ar + NAVY[c] * (1 - ar))) ** 2;
}
const kb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;
console.log(`${OUT}: ${kb(svg.length)} (gzip ${kb(gzipSync(svg, { level: 9 }).length)}, brotli ${kb(brotliCompressSync(svg).length)}), 원본과 견준 PSNR ${(-10 * Math.log10(se / (FW * FH * 3) / 65025)).toFixed(2)}dB`);

// 페이지에 깔 그림으로 굽는다. 72는 SVG의 1px이 그림의 1px이 되는 밀도다.
for (const [file, encode] of BAKED) {
  const { size, width, height } = await encode(sharp(Buffer.from(svg), { density: 72 * BAKE_SCALE })).toFile(file);
  console.log(`${file}: ${width} x ${height}, ${kb(size)}`);
}
