// 층마다의 매끈한 밝기 판을 구한다: 빈 곳 메우기(push-pull)와, 흐린 뒤에 목표와 맞도록 고쳐 가기
/** 빠른 가우시안 흐리기(끝 값을 이어 쓴다). tmp, out을 넘기면 다시 쓴다. */
export const makeBlur = (w, h, sigma) => {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  const tmp = new Float32Array(w * h);
  const line = new Float32Array(Math.max(w, h) + 2 * r);
  return (src, out = new Float32Array(w * h)) => {
    if (sigma <= 0) { if (out !== src) out.set(src); return out; }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < r; x++) { line[x] = src[row]; line[w + r + x] = src[row + w - 1]; }
      for (let x = 0; x < w; x++) line[r + x] = src[row + x];
      for (let x = 0; x < w; x++) { let a = 0; for (let i = 0; i <= 2 * r; i++) a += line[x + i] * k[i]; tmp[row + x] = a; }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < r; y++) { line[y] = tmp[x]; line[h + r + y] = tmp[(h - 1) * w + x]; }
      for (let y = 0; y < h; y++) line[r + y] = tmp[y * w + x];
      for (let y = 0; y < h; y++) { let a = 0; for (let i = 0; i <= 2 * r; i++) a += line[y + i] * k[i]; out[y * w + x] = a; }
    }
    return out;
  };
};

/** 무게가 없는 곳을 둘레의 값으로 매끈하게 메운다(push-pull). val, wgt: w x h. 돌려주는 것: 메운 값 */
export const fillHoles = (val, wgt, w, h) => {
  const levels = [{ w, h, v: new Float32Array(w * h), g: Float32Array.from(wgt) }];
  for (let i = 0; i < w * h; i++) levels[0].v[i] = val[i] * wgt[i];
  while (levels.at(-1).w > 2 || levels.at(-1).h > 2) {
    const a = levels.at(-1);
    const nw = Math.ceil(a.w / 2), nh = Math.ceil(a.h / 2);
    const v = new Float32Array(nw * nh), g = new Float32Array(nw * nh);
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const q = (y >> 1) * nw + (x >> 1);
      v[q] += a.v[y * a.w + x]; g[q] += a.g[y * a.w + x];
    }
    levels.push({ w: nw, h: nh, v, g });
  }
  // 가장 거친 단계부터: 값 = 무게로 나눈 평균. 무게가 모자란 곳은 더 거친 단계의 값으로 채운다.
  let coarse = null;
  for (let l = levels.length - 1; l >= 0; l--) {
    const a = levels[l];
    const out = new Float32Array(a.w * a.h);
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const q = y * a.w + x;
      const conf = Math.min(1, a.g[q]);
      let up = 0;
      if (coarse) {     // 겹선형으로 올려 읽는다
        const fx = Math.min(coarse.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(coarse.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
        const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(coarse.w - 1, x0 + 1), y1 = Math.min(coarse.h - 1, y0 + 1);
        const tx = fx - x0, ty = fy - y0;
        up = (coarse.out[y0 * coarse.w + x0] * (1 - tx) + coarse.out[y0 * coarse.w + x1] * tx) * (1 - ty) + (coarse.out[y1 * coarse.w + x0] * (1 - tx) + coarse.out[y1 * coarse.w + x1] * tx) * ty;
      }
      const mean = a.g[q] > 1e-6 ? a.v[q] / a.g[q] : 0;
      out[q] = conf * mean + (1 - conf) * up;
    }
    coarse = { w: a.w, h: a.h, out };
  }
  return coarse.out;
};
