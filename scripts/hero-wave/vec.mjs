// 값 그림(가로 w, 세로 h의 Float32Array)을 다루는 도구: 흐리기, 잡티 지우기, 둘레 넓히기, 등고선(마칭 스퀘어)
export const gaussKernel = (sigma) => {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return { k, r };
};
/** 가우시안 흐리기(가장자리는 끝 값을 이어 쓴다) */
export const gaussBlur = (src, w, h, sigma, out = new Float32Array(w * h)) => {
  if (sigma <= 0) { out.set(src); return out; }
  const { k, r } = gaussKernel(sigma);
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; s += src[row + xx] * k[i + r]; }
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i; s += tmp[yy * w + x] * k[i + r]; }
      out[y * w + x] = s;
    }
  }
  return out;
};
/** 가장자리를 지키며 잡티를 없앤다(양방향 필터). guide의 차이로 무게를 정한다. */
export const bilateral = (src, w, h, sigmaS, sigmaR, guide = src) => {
  const r = Math.ceil(sigmaS * 2.5);
  const out = new Float32Array(w * h);
  const sp = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) sp.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * sigmaS * sigmaS))]);
  const LUT = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) { const d = i / 1024; LUT[i] = Math.exp(-(d * d) / (2 * sigmaR * sigmaR)); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = guide[y * w + x];
    let s = 0, ws = 0;
    for (let n = 0; n < sp.length; n++) {
      const xx = x + sp[n][0], yy = y + sp[n][1];
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      const d = Math.abs(guide[q] - c);
      const wt = sp[n][2] * LUT[Math.min(1024, (d * 1024) | 0)];
      s += src[q] * wt; ws += wt;
    }
    out[y * w + x] = s / ws;
  }
  return out;
};
/** 둘레를 P만큼 넓힌다(끝 값을 이어 쓴다) */
export const padField = (src, w, h, P) => {
  const W = w + 2 * P, H = h + 2 * P;
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(h - 1, Math.max(0, y - P));
    for (let x = 0; x < W; x++) out[y * W + x] = src[sy * w + Math.min(w - 1, Math.max(0, x - P))];
  }
  return { data: out, w: W, h: H };
};

/* ---------- 등고선 ---------- */
// 꼭짓점 비트: TL=8, TR=4, BR=2, BL=1. 변: 0=T, 1=R, 2=B, 3=L
const EDGE_MID = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
const CORNER = { 8: [0, 0], 4: [1, 0], 2: [1, 1], 1: [0, 1] };
const SHARED = { '0,3': 8, '3,0': 8, '0,1': 4, '1,0': 4, '1,2': 2, '2,1': 2, '2,3': 1, '3,2': 1, '1,3': 8, '3,1': 8, '0,2': 8, '2,0': 8 };
const UNDIRECTED = {
  0: [], 15: [], 1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 6: [[0, 2]], 7: [[0, 3]], 8: [[0, 3]], 9: [[0, 2]],
  11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]],
  '5i': [[0, 3], [2, 1]], '5o': [[0, 1], [3, 2]], '10i': [[0, 1], [3, 2]], '10o': [[0, 3], [2, 1]],
};
// 안쪽이 늘 같은 쪽에 오도록 방향을 정한다.
const directed = (mask, segs) => segs.map(([a, b]) => {
  const corner = SHARED[`${a},${b}`];
  const inside = (mask & corner) !== 0;
  const [ax, ay] = EDGE_MID[a], [bx, by] = EDGE_MID[b], [cx, cy] = CORNER[corner];
  const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return (cross > 0) === inside ? [a, b] : [b, a];
});
const TABLE = {};
for (let m = 0; m < 16; m++) if (m !== 5 && m !== 10) TABLE[m] = directed(m, UNDIRECTED[m]);
TABLE['5i'] = directed(5, UNDIRECTED['5i']); TABLE['5o'] = directed(5, UNDIRECTED['5o']);
TABLE['10i'] = directed(10, UNDIRECTED['10i']); TABLE['10o'] = directed(10, UNDIRECTED['10o']);

/**
 * field(w x h, 픽셀 가운데 값)에서 값 t의 등고선을 닫힌 고리들로 돌려준다. 좌표는 칸 번호(픽셀 가운데 = 정수).
 * 그림 밖은 t보다 낮다고 보아 고리가 늘 닫힌다.
 */
export const isoLoops = (field, w, h, t) => {
  const GW = w + 1, GH = h + 1;                    // 칸은 (-1..w-1) x (-1..h-1)
  const val = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? -1e9 : field[j * w + i]);
  const next = new Int32Array(GW * GH * 2 + 2 * GW + 2).fill(-1);
  // 변 번호: 가로 변 (i,j)-(i+1,j): 2*((j+1)*GW + (i+1)), 세로 변 (i,j)-(i,j+1): 2*((j+1)*GW + (i+1)) + 1
  const hKey = (i, j) => 2 * ((j + 1) * GW + (i + 1));
  const vKey = (i, j) => 2 * ((j + 1) * GW + (i + 1)) + 1;
  for (let j = -1; j < h; j++) {
    for (let i = -1; i < w; i++) {
      const tl = val(i, j), tr = val(i + 1, j), br = val(i + 1, j + 1), bl = val(i, j + 1);
      const m = (tl >= t ? 8 : 0) | (tr >= t ? 4 : 0) | (br >= t ? 2 : 0) | (bl >= t ? 1 : 0);
      if (m === 0 || m === 15) continue;
      let segs;
      if (m === 5 || m === 10) {
        const center = (Math.max(tl, -1) + Math.max(tr, -1) + Math.max(br, -1) + Math.max(bl, -1)) / 4;
        segs = TABLE[`${m}${center >= t ? 'i' : 'o'}`];
      } else segs = TABLE[m];
      const keys = [hKey(i, j), vKey(i + 1, j), hKey(i, j + 1), vKey(i, j)];
      for (const [a, b] of segs) next[keys[a]] = keys[b];
    }
  }
  const point = (key) => {
    const vert = key & 1;
    const cell = key >> 1;
    const i = (cell % GW) - 1, j = Math.floor(cell / GW) - 1;
    if (!vert) {
      const a = val(i, j), b = val(i + 1, j);
      const f = a < -1e8 ? 1 : b < -1e8 ? 0 : (t - a) / (b - a);     // 그림 밖과 닿는 변은 그림 끝에 붙인다
      return [i + Math.min(1, Math.max(0, f)), j];
    }
    const a = val(i, j), b = val(i, j + 1);
    const f = a < -1e8 ? 1 : b < -1e8 ? 0 : (t - a) / (b - a);
    return [i, j + Math.min(1, Math.max(0, f))];
  };
  const loops = [];
  for (let k = 0; k < next.length; k++) {
    if (next[k] < 0) continue;
    const pts = [];
    let cur = k;
    while (next[cur] >= 0) {
      pts.push(point(cur));
      const n = next[cur];
      next[cur] = -1;
      cur = n;
    }
    if (pts.length >= 3) loops.push(pts);
  }
  return loops;
};
export const loopArea = (pts) => {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n]; a += x1 * y2 - x2 * y1; }
  return a / 2;
};
