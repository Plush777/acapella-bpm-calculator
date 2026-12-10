// 그래프(엔벨로프)로 소리 크기를 시간에 따라 바꾼다. 트랙 볼륨 오토메이션과 클립 게인이 함께 쓴다.
//
// 점은 { t: 시간(초), db, shape? } 이고 시간 순서로 둔다.
//   - 점이 없으면 0dB로 평평하다. 점이 하나면 그 값으로 평평하다.
//   - 첫 점 앞과 마지막 점 뒤는 그 점의 값 그대로다.
//   - 점 사이는 '높이'(콘솔 페이더와 같은 곡선 위의 자리, 0~1)를 기준으로 잇는다.
//     잇는 모양은 앞 점의 shape다(Cakewalk의 구간 모양). 없으면 직선이다.
//       jump 점프: 다음 점까지 앞 점 값을 그대로 두다가 다음 점에서 바로 바뀐다.
//       linear 직선, fast 빠른 곡선(처음에 많이 바뀐다), slow 느린 곡선(끝에 많이 바뀐다)
//     화면에 그린 선과 실제로 들리는 소리가 같다.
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

/** 구간 모양과 메뉴에 보일 이름 */
export const SHAPES = { jump: '점프', linear: '직선', fast: '빠른 곡선', slow: '느린 곡선' };

/** 구간 안의 진행(0~1)을 모양에 따라 바꾼다. */
const ease = (shape, u) => {
  if (shape === 'jump') return 0;
  if (shape === 'fast') return 1 - (1 - u) ** 2;
  if (shape === 'slow') return u * u;
  return u;
};

/** t가 든 구간을 시작하는 점의 번호. 첫 점 앞이나 마지막 점 뒤면 -1 */
export const segmentAt = (points, t) => {
  if (!points?.length || t < points[0].t || t >= points[points.length - 1].t) return -1;
  return points.findIndex((p) => p.t > t) - 1;
};

/** t가 든 구간의 모양 */
const shapeAt = (points, t) => points?.[segmentAt(points, t)]?.shape || 'linear';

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
  return from + (scale.toLevel(b.db) - from) * ease(a.shape, (t - a.t) / (b.t - a.t));
};

/** 트랙 오토메이션 항목. 레인 왼쪽의 항목 셀렉트에 보이는 이름은 영어로 둔다. */
export const AUTO_PARAMS = [{ key: 'volume', label: 'Volume' }];

/**
 * 항목 하나의 오토메이션 읽기(레인의 R)가 켜져 있는지.
 * read는 항목별 { volume: true } 이고, 항목별로 나누기 전의 예전 파일은 트랙에 true/false 하나다.
 */
export const isReading = (track, key) => {
  const read = track.automation?.read;
  return read && typeof read === 'object' ? read[key] !== false : read !== false;
};

/** 트랙의 모든 항목 읽기 상태. 'on'은 모두 켜짐, 'off'는 모두 꺼짐, 'mixed'는 일부만 켜짐(트랙 헤더의 R) */
export const readState = (track) => {
  const on = AUTO_PARAMS.filter(({ key }) => isReading(track, key)).length;
  if (on === AUTO_PARAMS.length) return 'on';
  return on ? 'mixed' : 'off';
};

/** 항목별 읽기 상태를 { volume: true } 모양으로. 하나를 바꿀 때 예전 true/false도 이 모양으로 바꿔 둔다. */
export const readMap = (track) => Object.fromEntries(AUTO_PARAMS.map(({ key }) => [key, isReading(track, key)]));

/** 트랙 볼륨 오토메이션을 읽는 중이면 볼륨 그래프의 점, 끄면 빈 목록(0dB) */
export const readVolume = (track) => (isReading(track, 'volume') ? track.automation?.volume : []);

/** 사람이 적은 dB 글을 숫자로. '-inf', '-∞'는 소리 없음. 읽을 수 없으면 null */
export const parseDb = (text) => {
  const value = String(text).trim().replace(/\s*db$/i, '').replace(',', '.');
  if (/^-\s*(inf|∞)$/i.test(value)) return MIN_DB;
  const db = Number(value);
  return value !== '' && Number.isFinite(db) ? db : null;
};

/** t 위치의 dB */
export const dbAt = (points, t, scale) => scale.toDb(levelAt(points, t, scale));

/** 0dB에서 벗어난 점이 있는지. 없으면 소리에 아무 영향이 없다. */
export const isFlat = (points) => !points?.length || points.every((p) => Math.abs(p.db) < 0.05);

/** 시간 순서로 줄 세우고, 같은 자리에 겹친 점은 하나만 남긴다(클립을 합칠 때). */
export const mergePoints = (lists) => [...lists.flat()]
  .sort((a, b) => a.t - b.t)
  .filter((p, i, all) => i === 0 || p.t - all[i - 1].t > SAME_TIME);

/**
 * 그래프를 켤 때 넣는 처음 점 한 쌍(Cakewalk처럼 양 끝에 0dB 점 두 개). from~to는 그래프 시간이다.
 * 점은 이 한 쌍으로 시작할 뿐이고, 그 뒤에는 하나씩 더하고 지운다.
 */
export const defaultPair = (from, to) => [{ t: from, db: 0 }, { t: Math.max(to, from + 0.1), db: 0 }];

/** 처음 한 쌍 그대로(점이 둘 이하이고 모두 0dB)인지. 초기화 단추를 끄고, 오토메이션 표시를 하지 않을 때 쓴다. */
export const isDefault = (points) => !points?.length || (points.length <= 2 && isFlat(points));

/** from~to 구간에 든 점을 지운다(선택 구간 지우기). */
export const removeRange = (points, from, to) => (points || []).filter((p) => p.t < from - SAME_TIME || p.t > to + SAME_TIME);

/** t가 든 구간의 모양 이름(없으면 undefined, 곧 직선) */
const shapeOf = (points, t) => points?.[segmentAt(points, t)]?.shape;

/** t 자리의 점. 그 자리에 점이 있으면 그 점을, 없으면 선 위의 값으로 새 점을 만든다(구간 모양은 이어받는다). */
const pointAt = (points, t, scale) => {
  const near = points.find((p) => Math.abs(p.t - t) < SAME_TIME);
  if (near) return { ...near, t };
  const shape = shapeOf(points, t);
  return { t, db: dbAt(points, t, scale), ...(shape ? { shape } : {}) };
};

/**
 * 그래프의 from~to 구간을 복사한다(Cakewalk의 구간 복사). 양 끝 값도 점으로 넣어 붙여 넣었을 때 모양이 같다.
 * 돌려주는 점의 t는 구간 처음부터 잰 시간이다. 볼륨 오토메이션과 클립 게인 어느 쪽에도 붙여 넣을 수 있다.
 */
export const copyRange = (points, from, to, scale) => {
  const list = points || [];
  const inner = list.filter((p) => p.t > from + SAME_TIME && p.t < to - SAME_TIME);
  const { shape, ...last } = pointAt(list, to, scale);   // 마지막 점 뒤 구간은 붙일 곳의 것을 쓴다.
  return {
    length: to - from,
    points: [pointAt(list, from, scale), ...inner, last].map((p) => ({ ...p, t: p.t - from })),
  };
};

const KEEP = SAME_TIME * 2;   // 붙여 넣은 구간 바로 밖에 원래 값을 지키려고 두는 점의 거리(초)

/**
 * 복사한 구간(copyRange의 값)을 그래프의 at 자리에 붙여 넣는다. 그 구간에 있던 점은 바뀌고,
 * 구간 밖의 선 모양이 그대로 남도록 양 끝 바로 바깥에 원래 값의 점을 둔다. min보다 앞에는 점을 두지 않는다.
 * 값은 붙일 그래프의 범위(scale)에 맞춘다(클립 게인 +12dB를 볼륨에 붙이면 +6dB).
 */
export const pasteRange = (points, copied, at, scale, min = 0) => {
  const list = points || [];
  const end = at + copied.length;
  const fit = (db) => Math.round(clamp(db, MIN_DB, scale.maxDb) * 10) / 10;
  const pasted = copied.points.map((p) => ({ ...p, t: at + p.t, db: fit(p.db) })).filter((p) => p.t >= min);
  if (!pasted.length) return list;
  const before = list.filter((p) => p.t < at - KEEP - SAME_TIME);
  const after = list.filter((p) => p.t > end + KEEP + SAME_TIME);
  const keep = [];
  const left = at - KEEP;
  if (left >= min && Math.abs(dbAt(list, left, scale) - pasted[0].db) > 0.05) keep.push({ t: left, db: dbAt(list, left, scale) });
  const right = end + KEEP;
  if (Math.abs(dbAt(list, right, scale) - pasted[pasted.length - 1].db) > 0.05) keep.push(pointAt(list, right, scale));
  return [...before, ...keep, ...pasted, ...after].sort((a, b) => a.t - b.t);
};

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
    // 점프 구간은 앞 점 값을 그대로 두다가 다음 점에서 바로 바꾼다.
    if (shapeAt(points, (a + b) / 2) === 'jump') {
      param.setValueAtTime(gainAt(b), at + (b - from));
      continue;
    }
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
 * sel: 고른 구간 [처음, 끝](그래프 시간). 주면 그 구간을 옅게 칠하고, 구간 안의 점을 고른 점(.sel)으로 그린다.
 */
export const envelopeSvg = ({ points, scale, toX, toT, width, height, pad, nodes = true, sel = null }) => {
  const picked = (t) => sel && t >= sel[0] - SAME_TIME && t <= sel[1] + SAME_TIME;
  const yOf = (level) => pad + (1 - level) * (height - 2 * pad);
  const yAt = (x) => yOf(levelAt(points, toT(x), scale));
  // 양 끝에 딱 붙은 점(클립 게인의 처음 한 쌍)도 보이게 넉넉히 본다. 클립 테두리만큼 그래프 상자가 좁다.
  const inside = (points || []).map((p, i) => ({ ...p, i, x: toX(p.t) })).filter((p) => p.x >= -4 && p.x <= width + 4);
  // 점과 양 끝 사이를 구간마다 모양대로 잇는다. 곡선은 3px마다 나눠 그리고, 점프는 계단으로 그린다.
  const ends = [
    { x: 0, y: yAt(0) },
    ...inside.map((p) => ({ x: p.x, y: yOf(scale.toLevel(p.db)) })),
    { x: width, y: yAt(width) },
  ];
  const coords = [[ends[0].x, ends[0].y]];
  for (let k = 1; k < ends.length; k += 1) {
    const a = ends[k - 1];
    const b = ends[k];
    const shape = b.x > a.x ? shapeAt(points, toT((a.x + b.x) / 2)) : 'linear';
    if (shape === 'jump') coords.push([b.x, a.y]);
    else if (shape !== 'linear') for (let x = a.x + 3; x < b.x; x += 3) coords.push([x, yAt(x)]);
    coords.push([b.x, b.y]);
  }
  const line = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const zero = yOf(scale.toLevel(0)).toFixed(1);
  const band = sel ? `<rect class="env-sel" x="${toX(sel[0]).toFixed(1)}" y="0" width="${Math.max(1, toX(sel[1]) - toX(sel[0])).toFixed(1)}" height="${height}"/>` : '';
  return `${band}<line class="env-zero" x1="0" x2="${width}" y1="${zero}" y2="${zero}"/>
    <polygon class="env-fill" points="0,${height} ${line} ${width},${height}"/>
    <polyline class="env-line" points="${line}"/>
    ${nodes ? inside.map((p) => `<circle class="env-node${picked(p.t) ? ' sel' : ''}" data-i="${p.i}" cx="${p.x.toFixed(1)}" cy="${yOf(scale.toLevel(p.db)).toFixed(1)}" r="3.5"/>`).join('') : ''}`;
};

/** 화면 y(그래프 상자 안의 px)를 높이(0~1)로 */
export const levelOfY = (y, height, pad) => clamp(1 - (y - pad) / (height - 2 * pad), 0, 1);

/** dB 글. 소리 없음은 -∞ */
export const dbText = (db) => (db <= MIN_DB ? '-∞ dB' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`);
