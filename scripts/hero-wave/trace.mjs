// 등고선 고리를 다듬어(고른 간격, 모서리 찾기, 잔물결 없애기) 베지어 경로로 만든다.
import { isoLoops, loopArea } from './vec.mjs';
import { fitClosed, fitOpen, loopPath } from './fit.mjs';

const perimeter = (pts) => pts.reduce((s, p, i) => s + Math.hypot(p[0] - pts[(i + 1) % pts.length][0], p[1] - pts[(i + 1) % pts.length][1]), 0);

/** 닫힌 고리를 고른 간격(step px)의 점으로 다시 놓는다. */
export const resample = (pts, step) => {
  const n = pts.length;
  const total = perimeter(pts);
  const count = Math.max(4, Math.round(total / step));
  const ds = total / count;
  const out = [];
  let seg = 0, acc = 0, target = 0;
  let [ax, ay] = pts[0];
  let [bx, by] = pts[1 % n];
  let len = Math.hypot(bx - ax, by - ay);
  for (let k = 0; k < count; k++) {
    while (acc + len < target && seg < n) {
      acc += len; seg += 1;
      [ax, ay] = pts[seg % n]; [bx, by] = pts[(seg + 1) % n];
      len = Math.hypot(bx - ax, by - ay);
    }
    const f = len > 0 ? (target - acc) / len : 0;
    out.push([ax + (bx - ax) * f, ay + (by - ay) * f]);
    target += ds;
  }
  return out;
};

const kernel = (sigma) => {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float64Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return { k, r };
};
/** 닫힌 고리의 좌표 하나(v)를 가우시안으로 흐린다(돌아가며 잇는다). */
const blurRing = (v, { k, r }) => {
  const n = v.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += v[(((i + j) % n) + n) % n] * k[j + r];
    out[i] = s;
  }
  return out;
};
/** 열린 줄의 좌표 하나를 흐린다. 양 끝은 끝 점에 대해 뒤집어 이어, 끝 점이 제자리에 남는다. */
const blurLine = (v, { k, r }) => {
  const n = v.length;
  const out = new Float64Array(n);
  const at = (i) => (i < 0 ? 2 * v[0] - v[Math.min(n - 1, -i)] : i >= n ? 2 * v[n - 1] - v[Math.max(0, 2 * (n - 1) - i)] : v[i]);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += at(i + j) * k[j + r];
    out[i] = s;
  }
  return out;
};
/**
 * 줄의 잔물결을 없앤다: 2G - G*G(낮은 주파수는 그대로 두는 저역 통과)로 흐리고, 어느 점도 제자리에서 limit px 넘게 옮기지 않는다.
 * closed가 아니면 양 끝 점은 움직이지 않는다.
 */
export const denoiseCurve = (pts, sigma, limit, closed) => {
  const n = pts.length;
  if (n < 5 || sigma <= 0) return pts;
  const ker = kernel(Math.min(sigma, n / 8));
  const blur = closed ? blurRing : blurLine;
  const out = [new Float64Array(n), new Float64Array(n)];
  for (let c = 0; c < 2; c++) {
    const v = Float64Array.from(pts, (p) => p[c]);
    const s1 = blur(v, ker);
    const s2 = blur(s1, ker);
    for (let i = 0; i < n; i++) out[c][i] = 2 * s1[i] - s2[i];
  }
  const res = pts.map((p, i) => {
    let dx = out[0][i] - p[0], dy = out[1][i] - p[1];
    const d = Math.hypot(dx, dy);
    const lim = typeof limit === 'number' ? limit : limit(p[0], p[1]);
    if (d > lim) { dx *= lim / d; dy *= lim / d; }
    return [p[0] + dx, p[1] + dy];
  });
  // 옮기는 거리를 자른 곳에 생긴 각을 살짝 편다.
  const ker2 = kernel(1);
  const fx = blur(Float64Array.from(res, (p) => p[0]), ker2), fy = blur(Float64Array.from(res, (p) => p[1]), ker2);
  return res.map((_, i) => [fx[i], fy[i]]);
};

/** 모서리(꺾인 곳)의 번호들. 조금 흐린 고리에서 앞뒤 arm 점으로 본 꺾임 각이 angle도보다 크고 둘레에서 가장 큰 곳. */
export const findCorners = (pts, arm, angle, pre = 2) => {
  const n = pts.length;
  if (n < arm * 4) return [];
  const ker = kernel(pre);
  const sx = blurRing(Float64Array.from(pts, (p) => p[0]), ker), sy = blurRing(Float64Array.from(pts, (p) => p[1]), ker);
  const cosLimit = Math.cos((angle * Math.PI) / 180);
  const turn = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - arm + n) % n, c = (i + arm) % n;
    const ux = sx[i] - sx[a], uy = sy[i] - sy[a], vx = sx[c] - sx[i], vy = sy[c] - sy[i];
    turn[i] = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) || 1) * (Math.hypot(vx, vy) || 1));
  }
  const corners = [];
  for (let i = 0; i < n; i++) {
    if (turn[i] > cosLimit) continue;
    let best = true;
    for (let k = -arm; k <= arm && best; k++) if (k && (turn[(i + k + n) % n] < turn[i] || (turn[(i + k + n) % n] === turn[i] && k < 0))) best = false;
    if (best) corners.push(i);
  }
  return corners;
};

/** 고리 하나를 다듬어 베지어 토막들로. 돌려주는 것: [p0, c1, c2, p3]의 배열 */
export const fitLoop = (raw, { step = 0.75, sigma = 4, limit = 0.3, tol, cornerAngle = 60, cornerArm = 5 }) => {
  const pts = resample(raw, step);
  const n = pts.length;
  const corners = findCorners(pts, Math.max(2, Math.round(cornerArm / step)), cornerAngle);
  const tolAt = (p) => (typeof tol === 'number' ? tol : tol(p[0], p[1]));
  if (!corners.length) {
    const sm = denoiseCurve(pts, sigma / step, limit, true);
    return fitClosed(sm, Float32Array.from(sm, tolAt), { corners: [] });
  }
  const out = [];
  for (let c = 0; c < corners.length; c++) {
    const from = corners[c], to = corners[(c + 1) % corners.length];
    const piece = [];
    for (let i = from; ; i = (i + 1) % n) { piece.push(pts[i]); if (i === to && piece.length > 1) break; }
    const sm = denoiseCurve(piece, sigma / step, limit, false);
    out.push(...fitOpen(sm, Float32Array.from(sm, tolAt)));
  }
  return out;
};

/**
 * 값 t의 등고선을 경로 글자로. opts: minArea(이보다 작은 고리는 버린다), keep(loop, area), 그리고 fitLoop의 값들,
 * dec(소수 자릿수), off(좌표에 더할 값), stats(세어 둘 곳)
 */
export const traceLevel = (field, W, H, t, opts) => {
  const { minArea = 3, keep = null, dec = 1, off = [0, 0], stats = null } = opts;
  let d = '';
  for (const raw of isoLoops(field, W, H, t)) {
    const area = Math.abs(loopArea(raw));
    if (area < minArea) continue;
    if (keep && !keep(raw, area)) continue;
    const segs = fitLoop(raw, opts);
    if (stats) { stats.segs += segs.length; stats.loops += 1; stats.len += perimeter(raw); }
    d += loopPath(segs, dec, off);
  }
  return d;
};
