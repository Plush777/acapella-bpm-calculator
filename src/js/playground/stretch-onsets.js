// 소리가 갑자기 커지는 자리(자음, 타격음, 새로 부르는 음의 처음)를 찾는다. 늘이기가 이 자리를 흐리거나 두 번 내지 않게 하는 데 쓴다.
//
// 낮은 소리, 가운데, 높은 소리로 나눠 2ms마다 크기를 재고, 바로 앞 25ms의 가장 큰 값보다 얼마나 커졌는지 본다.
// 앞의 가장 큰 값과 견주는 까닭은 낮은 목소리가 성대의 떨림(1초에 100번쯤)마다 커졌다 작아져서, 바로 앞 칸과 견주면 떨림마다 시작으로 잘못 보기 때문이다.
// 순수 함수이며 워커에서 돌린다.

const STEP_SECONDS = 0.002;
const BEFORE_SECONDS = 0.025;   // 견줄 바로 앞의 소리. 40Hz 떨림 하나가 들어가는 길이다.
const LOW_HZ = 180;
const MID_HZ = 3000;
const FLOOR_DB = -46;           // 큰 소리보다 이만큼 작은 소리는 조용한 것으로 본다(잡음이 조금 커진 것을 시작으로 보지 않게)
const RISE_DB = 6;              // 이보다 덜 커졌으면 시작이 아니다
const FULL_DB = 18;             // 이만큼 커졌으면 가장 뚜렷한 시작(세기 1)이다

const TO_DB = 10 / Math.LN10;

/** 낮은 소리, 가운데, 높은 소리의 크기(제곱의 평균)를 step 샘플마다 잰다. 여러 채널이면 더한다. */
const bandEnergy = (channels, sampleRate, step) => {
  const count = Math.max(1, Math.ceil(channels[0].length / step));
  const bands = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
  const lowMix = 1 - Math.exp((-2 * Math.PI * LOW_HZ) / sampleRate);
  const midMix = 1 - Math.exp((-2 * Math.PI * MID_HZ) / sampleRate);
  channels.forEach((x) => {
    let low = 0;
    let mid = 0;
    for (let k = 0; k < count; k += 1) {
      const end = Math.min(x.length, (k + 1) * step);
      let lowSum = 0;
      let midSum = 0;
      let highSum = 0;
      for (let i = k * step; i < end; i += 1) {
        const value = x[i];
        low += (value - low) * lowMix;
        mid += (value - mid) * midMix;
        const middle = mid - low;
        const high = value - mid;
        lowSum += low * low;
        midSum += middle * middle;
        highSum += high * high;
      }
      bands[0][k] += lowSum / step;
      bands[1][k] += midSum / step;
      bands[2][k] += highSum / step;
    }
  });
  return bands;
};

/** 앞 before 칸(지금 칸은 빼고) 가운데 가장 큰 값 */
const maxBefore = (list, before) => {
  const out = new Float32Array(list.length);
  const queue = [];   // 값이 큰 순서로 남은 칸들. 맨 앞이 가장 크다.
  let head = 0;
  for (let k = 0; k < list.length; k += 1) {
    while (head < queue.length && queue[head] < k - before) head += 1;
    out[k] = head < queue.length ? list[queue[head]] : 0;
    while (queue.length > head && list[queue[queue.length - 1]] <= list[k]) queue.pop();
    queue.push(k);
  }
  return out;
};

/** 큰 소리의 크기. 가장 큰 칸 하나에 끌려가지 않게 위에서 2% 자리의 값을 쓴다. */
const loudOf = (list) => {
  const sorted = Float32Array.from(list).sort();
  return sorted[Math.floor((sorted.length - 1) * 0.98)];
};

/**
 * 소리가 커지는 정도를 칸(2ms)마다 셈한다. 0이면 커지지 않았고 1이면 아주 뚜렷한 시작이다.
 * @returns {{ rise: Float32Array, step: number }} step은 한 칸의 샘플 수
 */
const riseCurve = (channels, sampleRate) => {
  const step = Math.max(1, Math.round(sampleRate * STEP_SECONDS));
  const before = Math.max(1, Math.round((sampleRate * BEFORE_SECONDS) / step));
  const bands = bandEnergy(channels, sampleRate, step);
  const loud = Math.max(...bands.map(loudOf), 1e-9);
  const rise = new Float32Array(bands[0].length);
  bands.forEach((list) => {
    // 이 띠의 큰 소리가 전체의 큰 소리보다 훨씬 작으면(베이스에 섞인 높은 잡음 등) 시작으로 보는 문턱을 높인다.
    const floor = Math.max(loudOf(list) * 10 ** ((FLOOR_DB + 16) / 10), loud * 10 ** (FLOOR_DB / 10));
    const previous = maxBefore(list, before);
    for (let k = 0; k < list.length; k += 1) {
      const up = TO_DB * Math.log((list[k] + floor) / (previous[k] + floor));
      const value = Math.min(1, (up - RISE_DB) / (FULL_DB - RISE_DB));
      if (value > rise[k]) rise[k] = value;
    }
  });
  return { rise, step };
};

/** 칸 k에서 커지기 시작한 소리의 첫 샘플. 바로 뒤 6ms의 가장 큰 변화의 1/5을 처음 넘는 곳이다. */
const firstSample = (channels, k, step, sampleRate) => {
  const from = Math.max(1, (k - 1) * step);
  const to = Math.min(channels[0].length, from + step + Math.round(sampleRate * 0.006));
  const change = (i) => channels.reduce((sum, x) => sum + Math.abs(x[i] - x[i - 1]), 0);
  let top = 0;
  for (let i = from; i < to; i += 1) top = Math.max(top, change(i));
  for (let i = from; i < to; i += 1) if (change(i) > top * 0.2) return i;
  return from;
};

/**
 * 시작 자리를 찾는다.
 * @param {Float32Array[]} channels
 * @param {{ strength?: number, gap?: number }} options strength: 이보다 뚜렷한 것만(0~1). gap: 두 시작 사이의 가장 짧은 간격(초)
 * @returns {{ at: number, strength: number }[]} at은 샘플 번호. 앞에서부터
 */
export const findOnsets = (channels, sampleRate, { strength = 0.35, gap = 0.06 } = {}) => {
  const { rise, step } = riseCurve(channels, sampleRate);
  const peaks = [];
  for (let k = 0; k < rise.length; k += 1) {
    // 한 번 커지는 동안 여러 칸이 잇달아 켜진다. 처음 켜진 칸을 자리로, 그 가운데 가장 큰 값을 세기로 삼는다.
    if (rise[k] <= 0) continue;
    const first = k;
    let top = rise[k];
    while (k + 1 < rise.length && (rise[k + 1] > 0 || rise[k + 2] > 0)) {
      k += 1;
      top = Math.max(top, rise[k]);
    }
    if (top >= strength) peaks.push({ k: first, strength: top });
  }
  // 간격이 너무 가까우면 뚜렷한 쪽만 남긴다.
  const kept = [];
  const apart = (gap * sampleRate) / step;
  [...peaks].sort((a, b) => b.strength - a.strength || a.k - b.k).forEach((peak) => {
    if (kept.every((other) => Math.abs(other.k - peak.k) >= apart)) kept.push(peak);
  });
  return kept.sort((a, b) => a.k - b.k).map((peak) => ({ at: firstSample(channels, peak.k, step, sampleRate), strength: peak.strength }));
};
