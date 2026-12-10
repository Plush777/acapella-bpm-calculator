// 그래프(엔벨로프)로 소리 크기를 시간에 따라 바꾼다. 트랙 볼륨 오토메이션과 클립 게인이 함께 쓴다.
//
// 점은 { t: 시간(초), db } 이고 시간 순서로 둔다.
//   - 점이 없으면 0dB로 평평하다. 점이 하나면 그 값으로 평평하다.
//   - 첫 점 앞과 마지막 점 뒤는 그 점의 값 그대로다.
//   - 점 사이는 '높이'(콘솔 페이더와 같은 곡선 위의 자리, 0~1)를 기준으로 곧게 잇는다.
//     그래서 화면에 그린 직선과 실제로 들리는 소리가 같다.
// 트랙 오토메이션의 t는 프로젝트 시간, 클립 게인의 t는 클립 소리 안의 시간(clip.offset과 같은 기준)이다.

import { clamp, MAX_DB, MIN_DB } from './project.js';

/**
 * dB와 높이(0~1)를 오가는 곡선. 콘솔 페이더와 같게, 소리 크기(배율)의 네제곱근을 써서 0dB 근처를 넓게 쓴다.
 * 맨 아래(0)는 소리 없음(-∞), 맨 위(1)는 maxDb다.
 */
export const createScale = (maxDb) => {
  const maxGain = 10 ** (maxDb / 20);
  const floor = (10 ** (MIN_DB / 20) / maxGain) ** 0.25;
  /** 높이를 소리 배율로. 소리를 낼 때 쓰므로 반올림하지 않는다. */
  const toGain = (level) => (level <= 0 ? 0 : maxGain * (level * (1 - floor) + floor) ** 4);
  return {
    maxDb,
    toGain,
    toLevel: (db) => (db > MIN_DB ? clamp(((10 ** (db / 20) / maxGain) ** 0.25 - floor) / (1 - floor), 0, 1) : 0),
    /** 높이를 dB로. 0.1dB 단위로 맞춘다. */
    toDb: (level) => (level <= 0 ? MIN_DB : clamp(Math.round(200 * Math.log10(toGain(level))) / 10, MIN_DB, maxDb)),
  };
};

export const VOLUME = createScale(MAX_DB);   // 트랙 볼륨 오토메이션: -∞ ~ +6dB (페이더와 같다)
export const CLIP_GAIN = createScale(12);    // 클립 게인: 작게 녹음된 소리를 키울 수 있게 +12dB까지

export const SAME_TIME = 0.001;   // 두 점이 이보다 가까우면 같은 자리로 본다(초).

/** t 위치의 높이(0~1) */
export const levelAt = (points, t, scale) => {
  if (!points?.length) return scale.toLevel(0);
  const first = points[0];
  const last = points[points.length - 1];
  if (t <= first.t) return scale.toLevel(first.db);
  if (t >= last.t) return scale.toLevel(last.db);
  const i = points.findIndex((p) => p.t > t);
  const a = points[i - 1];
  const b = points[i];
  const from = scale.toLevel(a.db);
  return from + ((scale.toLevel(b.db) - from) * (t - a.t)) / (b.t - a.t);
};

/** t 위치의 dB */
export const dbAt = (points, t, scale) => scale.toDb(levelAt(points, t, scale));

/** 0dB에서 벗어난 점이 있는지. 없으면 소리에 아무 영향이 없다. */
export const isFlat = (points) => !points?.length || points.every((p) => Math.abs(p.db) < 0.05);

/** 시간 순서로 줄 세우고, 같은 자리에 겹친 점은 하나만 남긴다(클립을 합칠 때). */
export const mergePoints = (lists) => [...lists.flat()]
  .sort((a, b) => a.t - b.t)
  .filter((p, i, all) => i === 0 || p.t - all[i - 1].t > SAME_TIME);

/** 점의 시간을 늘이거나 줄인다(클립을 타임 스트레치할 때). */
export const scalePoints = (points, scale) => points?.map((p) => ({ ...p, t: p.t * scale }));

/** 점의 시간을 옮긴다. 클립 게인(클립 기준 시간)을 프로젝트 시간으로 바꿀 때 쓴다. */
export const shiftPoints = (points, by) => points?.map((p) => ({ ...p, t: p.t + by }));

const STEP = 0.02;        // 점 사이를 이만큼(초)마다 나눠 예약한다. 곡선을 소리에 그대로 옮기려고
const MAX_STEPS = 400;    // 한 구간을 이보다 잘게 나누지는 않는다.

/**
 * AudioParam(게인)에 그래프를 예약한다. 프로젝트 시간 from~to 구간을 오디오 시각 at부터 낸다.
 * to가 Infinity면 마지막 점까지 예약하고 그 뒤는 그 값을 유지한다. points의 t는 프로젝트 시간이다.
 */
export const scheduleEnvelope = (param, points, scale, { at, from, to }) => {
  const gainAt = (t) => scale.toGain(levelAt(points, t, scale));
  param.setValueAtTime(gainAt(from), at);
  if (!points?.length) return;
  const end = Math.min(to, points[points.length - 1].t);
  if (end <= from) return;
  const marks = [from, ...points.map((p) => p.t).filter((t) => t > from && t < end), end];
  for (let i = 1; i < marks.length; i += 1) {
    const a = marks[i - 1];
    const b = marks[i];
    // 양 끝 높이가 같으면 곧은 선이라 한 번이면 되고, 다르면 페이더 곡선을 따라 잘게 나눈다.
    const flat = Math.abs(levelAt(points, a, scale) - levelAt(points, b, scale)) < 1e-6;
    const steps = flat ? 1 : clamp(Math.ceil((b - a) / STEP), 1, MAX_STEPS);
    for (let k = 1; k <= steps; k += 1) {
      const t = a + ((b - a) * k) / steps;
      param.linearRampToValueAtTime(gainAt(t), at + (t - from));
    }
  }
};

/**
 * 그래프를 SVG 안쪽 내용으로 만든다. 선(아래를 옅게 채운 면 포함)과 점(circle, data-i는 points의 번호).
 * toX: 시간을 x(px)로, toT: x를 시간으로. 폭 width, 높이 height, 위아래 여백 pad.
 */
export const envelopeSvg = ({ points, scale, toX, toT, width, height, pad, nodes = true }) => {
  const yOf = (level) => pad + (1 - level) * (height - 2 * pad);
  const inside = (points || []).map((p, i) => ({ ...p, i, x: toX(p.t) })).filter((p) => p.x >= 0 && p.x <= width);
  const line = [
    [0, yOf(levelAt(points, toT(0), scale))],
    ...inside.map((p) => [p.x, yOf(scale.toLevel(p.db))]),
    [width, yOf(levelAt(points, toT(width), scale))],
  ].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const zero = yOf(scale.toLevel(0)).toFixed(1);
  return `<line class="env-zero" x1="0" x2="${width}" y1="${zero}" y2="${zero}"/>
    <polygon class="env-fill" points="0,${height} ${line} ${width},${height}"/>
    <polyline class="env-line" points="${line}"/>
    ${nodes ? inside.map((p) => `<circle class="env-node" data-i="${p.i}" cx="${p.x.toFixed(1)}" cy="${yOf(scale.toLevel(p.db)).toFixed(1)}" r="3.5"/>`).join('') : ''}`;
};

/** 화면 y(그래프 상자 안의 px)를 높이(0~1)로 */
export const levelOfY = (y, height, pad) => clamp(1 - (y - pad) / (height - 2 * pad), 0, 1);

/** dB 글. 소리 없음은 -∞ */
export const dbText = (db) => (db <= MIN_DB ? '-∞ dB' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`);
