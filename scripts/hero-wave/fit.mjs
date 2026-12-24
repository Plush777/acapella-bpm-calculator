// 점 고리를 3차 베지어 곡선으로 맞춘다(Schneider의 방법). 점마다 허용 오차를 다르게 줄 수 있다.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, s) => [a[0] * s, a[1] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const norm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };

const bez = (b, t) => {
  const m = 1 - t;
  const a0 = m * m * m, a1 = 3 * m * m * t, a2 = 3 * m * t * t, a3 = t * t * t;
  return [a0 * b[0][0] + a1 * b[1][0] + a2 * b[2][0] + a3 * b[3][0], a0 * b[0][1] + a1 * b[1][1] + a2 * b[2][1] + a3 * b[3][1]];
};
const bezD1 = (b, t) => {
  const m = 1 - t;
  return [0, 1].map((k) => 3 * (m * m * (b[1][k] - b[0][k]) + 2 * m * t * (b[2][k] - b[1][k]) + t * t * (b[3][k] - b[2][k])));
};
const bezD2 = (b, t) => {
  const m = 1 - t;
  return [0, 1].map((k) => 6 * (m * (b[2][k] - 2 * b[1][k] + b[0][k]) + t * (b[3][k] - 2 * b[2][k] + b[1][k])));
};

const chordParams = (d, first, last) => {
  const u = new Float64Array(last - first + 1);
  for (let i = first + 1; i <= last; i++) u[i - first] = u[i - first - 1] + Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1]);
  const total = u[last - first] || 1;
  for (let i = 1; i <= last - first; i++) u[i] /= total;
  return u;
};

const generate = (d, first, last, u, t1, t2) => {
  const p0 = d[first], p3 = d[last];
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i <= last - first; i++) {
    const t = u[i], m = 1 - t;
    const b0 = m * m * m, b1 = 3 * m * m * t, b2 = 3 * m * t * t, b3 = t * t * t;
    const a0 = mul(t1, b1), a1 = mul(t2, b2);
    c00 += dot(a0, a0); c01 += dot(a0, a1); c11 += dot(a1, a1);
    const tmp = sub(d[first + i], add(mul(p0, b0 + b1), mul(p3, b2 + b3)));
    x0 += dot(a0, tmp); x1 += dot(a1, tmp);
  }
  const det = c00 * c11 - c01 * c01;
  let al = Math.abs(det) < 1e-12 ? 0 : (x0 * c11 - x1 * c01) / det;
  let ar = Math.abs(det) < 1e-12 ? 0 : (c00 * x1 - c01 * x0) / det;
  const seg = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  const eps = 1e-6 * seg;
  if (al < eps || ar < eps || al > seg * 1.2 || ar > seg * 1.2) { al = seg / 3; ar = seg / 3; }
  return [p0, add(p0, mul(t1, al)), add(p3, mul(t2, ar)), p3];
};

const maxError = (d, first, last, b, u, tol) => {
  let worst = 0, split = (first + last) >> 1;
  for (let i = first + 1; i < last; i++) {
    const p = bez(b, u[i - first]);
    const dx = p[0] - d[i][0], dy = p[1] - d[i][1];
    const e = (dx * dx + dy * dy) / (tol[i] * tol[i]);
    if (e >= worst) { worst = e; split = i; }
  }
  return [worst, split];
};

const reparam = (d, first, last, u, b) => {
  const out = new Float64Array(u.length);
  for (let i = first; i <= last; i++) {
    const t = u[i - first];
    const q = bez(b, t), q1 = bezD1(b, t), q2 = bezD2(b, t);
    const diff = sub(q, d[i]);
    const num = dot(diff, q1);
    const den = dot(q1, q1) + dot(diff, q2);
    out[i - first] = Math.abs(den) < 1e-12 ? t : Math.min(1, Math.max(0, t - num / den));
  }
  return out;
};

const fitCubic = (d, tol, first, last, t1, t2, out, depth = 0) => {
  if (last - first === 1) {
    const dist = Math.hypot(d[last][0] - d[first][0], d[last][1] - d[first][1]) / 3;
    out.push([d[first], add(d[first], mul(t1, dist)), add(d[last], mul(t2, dist)), d[last]]);
    return;
  }
  let u = chordParams(d, first, last);
  let b = generate(d, first, last, u, t1, t2);
  let [err, split] = maxError(d, first, last, b, u, tol);
  if (err < 1) { out.push(b); return; }
  if (err < 16) {
    for (let i = 0; i < 4; i++) {
      const up = reparam(d, first, last, u, b);
      b = generate(d, first, last, up, t1, t2);
      [err, split] = maxError(d, first, last, b, up, tol);
      if (err < 1) { out.push(b); return; }
      u = up;
    }
  }
  if (split <= first) split = first + 1;
  if (split >= last) split = last - 1;
  const a = d[Math.max(first, split - 2)], c = d[Math.min(last, split + 2)];
  const tc = norm(sub(a, c));
  fitCubic(d, tol, first, split, t1, tc, out, depth + 1);
  fitCubic(d, tol, split, last, [-tc[0], -tc[1]], t2, out, depth + 1);
};

/** 열린 점 줄을 맞춘다. t1, t2를 주지 않으면 끝 점에서 어림한다. */
export const fitOpen = (d, tolIn, t1, t2) => {
  const n = d.length;
  const tol = typeof tolIn === 'number' ? new Float32Array(n).fill(tolIn) : tolIn;
  const out = [];
  if (n < 2) return out;
  const k = Math.min(3, n - 1);
  fitCubic(d, tol, 0, n - 1, t1 || norm(sub(d[k], d[0])), t2 || norm(sub(d[n - 1 - k], d[n - 1])), out);
  return out;
};

/**
 * 닫힌 고리를 맞춘다. 꺾인 곳(모서리)에서 끊어 각 토막을 따로 맞추고, 모서리가 없으면 두 곳에서 매끈하게 잇는다.
 * tol: 점마다의 허용 오차(px) 또는 숫자 하나. 돌려주는 것: 베지어 [p0, c1, c2, p3]의 배열(이어져 닫힌다).
 */
export const fitClosed = (pts, tol, { cornerAngle = 55, arm = 3, corners: given = null } = {}) => {
  const n = pts.length;
  const tolArr = typeof tol === 'number' ? new Float32Array(n).fill(tol) : tol;
  if (n < 4) return pts.map((p, i) => [p, p, pts[(i + 1) % n], pts[(i + 1) % n]]);
  // 모서리 찾기: 앞뒤 arm 점으로 본 꺾임 각이 크고, 둘레에서 가장 큰 곳
  const ang = new Float32Array(n);
  const cosLimit = Math.cos((cornerAngle * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - arm + n) % n], b = pts[i], c = pts[(i + arm) % n];
    const v1 = norm(sub(b, a)), v2 = norm(sub(c, b));
    ang[i] = dot(v1, v2);     // 1이면 곧음, 작을수록 많이 꺾임
  }
  const corners = given ? [...given] : [];
  for (let i = 0; i < n && !given; i++) {
    if (ang[i] > cosLimit) continue;
    let best = true;
    for (let k = -arm; k <= arm; k++) if (k && ang[(i + k + n) % n] < ang[i]) { best = false; break; }
    if (best && (!corners.length || i - corners[corners.length - 1] > 1)) corners.push(i);
  }
  const out = [];
  const piece = (from, to, t1, t2) => {     // from에서 to까지(고리를 돌아) 점을 모아 맞춘다
    const d = [], tl = [];
    for (let i = from; ; i = (i + 1) % n) { d.push(pts[i]); tl.push(tolArr[i]); if (i === to && d.length > 1) break; }
    out.push(...fitOpen(d, tl, t1, t2));
  };
  if (!corners.length) {
    const mid = n >> 1;
    const tan = (i) => norm(sub(pts[(i + 2) % n], pts[(i - 2 + n) % n]));
    const ta = tan(0), tb = tan(mid);
    piece(0, mid, ta, [-tb[0], -tb[1]]);
    piece(mid, 0, tb, [-ta[0], -ta[1]]);
  } else if (corners.length === 1) {
    piece(corners[0], corners[0]);
  } else {
    for (let c = 0; c < corners.length; c++) piece(corners[c], corners[(c + 1) % corners.length]);
  }
  return out;
};

/* ---------- 경로 글자 ---------- */
const num = (v, dec) => {
  let s = v.toFixed(dec);
  if (dec > 0) s = s.replace(/\.?0+$/, '');
  if (s === '-0' || s === '') s = '0';
  return s.replace(/^(-?)0\./, '$1.');
};
/** 숫자들을 가장 짧게 잇는다: 음수 앞과, 소수점으로 시작하는 수가 소수 뒤에 올 때는 띄우지 않는다. */
const joinNums = (list) => {
  let s = '';
  for (const t of list) {
    if (s && !(t[0] === '-' || (t[0] === '.' && /\.\d*$/.test(s.slice(s.lastIndexOf(' ') + 1).replace(/^.*-/, ''))))) s += ' ';
    s += t;
  }
  return s;
};
/** 닫힌 베지어 고리 하나를 상대 좌표 경로 글자로. dec: 소수 자릿수. off: 좌표에 더할 값 [dx, dy] */
export const loopPath = (segs, dec = 1, off = [0, 0]) => {
  if (!segs.length) return '';
  const q = 10 ** dec;
  const R = (v) => Math.round(v * q) / q;
  let cx = R(segs[0][0][0] + off[0]), cy = R(segs[0][0][1] + off[1]);
  let d = `M${joinNums([num(cx, dec), num(cy, dec)])}`;
  let mode = '';
  let buf = [];
  const flush = () => { if (buf.length) { d += mode + joinNums(buf); buf = []; } };
  const flat = 0.6 / q;      // 조절점이 줄에서 이만큼 안이면 곧은 줄로 적는다
  for (const [p0, c1, c2, p3] of segs) {
    const ex = R(p3[0] + off[0]), ey = R(p3[1] + off[1]);
    const dx = ex - cx, dy = ey - cy;
    const len = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) || 1;
    const dist = (c) => Math.abs((c[0] - p0[0]) * (p3[1] - p0[1]) - (c[1] - p0[1]) * (p3[0] - p0[0])) / len;
    const along = (c) => ((c[0] - p0[0]) * (p3[0] - p0[0]) + (c[1] - p0[1]) * (p3[1] - p0[1])) / (len * len);
    const straight = dist(c1) < flat && dist(c2) < flat && along(c1) > -0.01 && along(c2) < 1.01;
    if (straight) {
      if (dx === 0 && dy === 0) continue;
      if (mode !== 'l') { flush(); mode = 'l'; }
      buf.push(num(dx, dec), num(dy, dec));
    } else {
      if (mode !== 'c') { flush(); mode = 'c'; }
      buf.push(num(R(c1[0] + off[0]) - cx, dec), num(R(c1[1] + off[1]) - cy, dec), num(R(c2[0] + off[0]) - cx, dec), num(R(c2[1] + off[1]) - cy, dec), num(dx, dec), num(dy, dec));
    }
    cx = ex; cy = ey;
  }
  flush();
  return `${d}z`;
};
