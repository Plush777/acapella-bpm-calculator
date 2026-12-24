// 값 그림(정수 딱지)을 다루는 도구: 이어진 덩어리 찾기, 빈 곳을 가장 가까운 딱지로 채우기
/** 딱지가 같은 이웃끼리 묶어, 넓이가 minArea보다 작은 덩어리의 픽셀을 -1로 바꾼다. 바꾼 픽셀 수를 돌려준다. */
export const dropSmall = (lab, w, h, minArea) => {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let dropped = 0;
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || lab[s] < 0) continue;
    const v = lab[s];
    let top = 0, count = 0;
    stack[top++] = s; seen[s] = 1;
    const start = top - 1;
    // 덩어리의 픽셀을 stack 앞쪽에 차례로 쌓아 둔다(다 돈 뒤에 넓이를 보고 지운다).
    let head = start;
    while (head < top) {
      const p = stack[head++];
      count++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && !seen[p - 1] && lab[p - 1] === v) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && lab[p + 1] === v) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && !seen[p - w] && lab[p - w] === v) { seen[p - w] = 1; stack[top++] = p - w; }
      if (y < h - 1 && !seen[p + w] && lab[p + w] === v) { seen[p + w] = 1; stack[top++] = p + w; }
    }
    if (count < minArea) { for (let i = start; i < top; i++) lab[stack[i]] = -1; dropped += count; }
  }
  return dropped;
};

/** 딱지가 -1인 픽셀을 가장 가까운 딱지로 채운다(두 번 훑는 거리 변환). */
export const fillNearest = (lab, w, h) => {
  const dx = new Int16Array(w * h), dy = new Int16Array(w * h);
  const BIG = 20000;
  for (let i = 0; i < w * h; i++) if (lab[i] < 0) { dx[i] = BIG; dy[i] = BIG; }
  const tryFrom = (i, j, ox, oy) => {
    if (dx[j] === BIG) return;
    const nx = dx[j] + ox, ny = dy[j] + oy;
    if (nx * nx + ny * ny < dx[i] * dx[i] + dy[i] * dy[i]) { dx[i] = nx; dy[i] = ny; lab[i] = lab[j]; }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (x > 0) tryFrom(i, i - 1, 1, 0);
        if (y > 0) { tryFrom(i, i - w, 0, 1); if (x > 0) tryFrom(i, i - w - 1, 1, 1); if (x < w - 1) tryFrom(i, i - w + 1, 1, 1); }
      }
      for (let x = w - 2; x >= 0; x--) tryFrom(y * w + x, y * w + x + 1, 1, 0);
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (x < w - 1) tryFrom(i, i + 1, 1, 0);
        if (y < h - 1) { tryFrom(i, i + w, 0, 1); if (x > 0) tryFrom(i, i + w - 1, 1, 1); if (x < w - 1) tryFrom(i, i + w + 1, 1, 1); }
      }
      for (let x = 1; x < w; x++) tryFrom(y * w + x, y * w + x - 1, 1, 0);
    }
  }
  return lab;
};

/** mask(0이 아닌 곳)까지의 거리(px)를 픽셀마다 돌려준다. */
export const distanceTo = (mask, w, h) => {
  const dx = new Int16Array(w * h), dy = new Int16Array(w * h);
  const BIG = 20000;
  for (let i = 0; i < w * h; i++) if (!mask[i]) { dx[i] = BIG; dy[i] = BIG; }
  const tryFrom = (i, j, ox, oy) => {
    if (dx[j] === BIG) return;
    const nx = dx[j] + ox, ny = dy[j] + oy;
    if (nx * nx + ny * ny < dx[i] * dx[i] + dy[i] * dy[i]) { dx[i] = nx; dy[i] = ny; }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x > 0) tryFrom(i, i - 1, 1, 0);
      if (y > 0) { tryFrom(i, i - w, 0, 1); if (x > 0) tryFrom(i, i - w - 1, 1, 1); if (x < w - 1) tryFrom(i, i - w + 1, 1, 1); }
    }
    for (let x = w - 2; x >= 0; x--) tryFrom(y * w + x, y * w + x + 1, 1, 0);
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) tryFrom(i, i + 1, 1, 0);
      if (y < h - 1) { tryFrom(i, i + w, 0, 1); if (x > 0) tryFrom(i, i + w - 1, 1, 1); if (x < w - 1) tryFrom(i, i + w + 1, 1, 1); }
    }
    for (let x = 1; x < w; x++) tryFrom(y * w + x, y * w + x - 1, 1, 0);
  }
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.hypot(dx[i], dy[i]);
  return out;
};
