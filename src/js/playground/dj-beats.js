// 플레이 모드에서 두 곡의 박을 맞출 때 쓰는 계산. 파형 요약(library.js의 computePeaks)에서 소리가 갑자기 커지는 곳을 박으로 본다.
// - refineBpm: 어림한 템포를 소수점까지 다듬는다. 템포가 조금만 틀려도 긴 곡에서는 박이 차츰 어긋난다.
// - beatNear: 지금 자리 둘레에서 박이 떨어지는 자리를 찾는다. 곡마다 첫 박이 시작하는 곳이 달라서 필요하다.

const WHOLE = 0.04;      // 정수 템포와 이만큼 안 차이면 정수로 본다. 대부분의 곡은 정수 템포로 만든다.
const WINDOWS = [8, 32];   // 박 자리를 찾을 때 앞뒤로 볼 박 수. 조용한 곳이면 넓혀 본다.

/** 파형 요약의 칸마다 소리가 커진 정도 */
const onsetsOf = (peaks) => {
  const onsets = new Float32Array(peaks.length);
  for (let i = 1; i < peaks.length; i += 1) onsets[i] = Math.max(0, peaks[i] - peaks[i - 1]);
  return onsets;
};

/**
 * 어림한 템포 bpm을 다듬는다. 8박, 32박, 128박 떨어진 소리끼리 견주어, 멀리 볼수록 더 잘게 맞춘다.
 * @param {number} perPeak 요약 한 칸의 길이(초)
 */
export const refineBpm = (peaks, perPeak, bpm) => {
  const onsets = onsetsOf(peaks);
  const mean = onsets.reduce((sum, v) => sum + v, 0) / onsets.length;
  for (let i = 0; i < onsets.length; i += 1) onsets[i] = Math.max(0, onsets[i] - mean);
  const score = (lag) => {
    const whole = Math.floor(lag);
    const frac = lag - whole;
    const count = onsets.length - whole - 1;
    let sum = 0;
    for (let i = 0; i < count; i += 1) sum += onsets[i] * (onsets[i + whole] * (1 - frac) + onsets[i + whole + 1] * frac);
    return sum / count;
  };
  let best = bpm;
  [[8, 1, 0.05], [32, 0.2, 0.01], [128, 0.05, 0.002]].forEach(([beats, around, step]) => {
    if ((beats * 60) / bpm / perPeak > onsets.length / 2) return;   // 짧은 곡은 멀리 견줄 수 없다
    let top = 0;
    const center = best;
    for (let value = center - around; value <= center + around; value += step) {
      const now = score((beats * 60) / value / perPeak);
      if (now > top) {
        top = now;
        best = value;
      }
    }
  });
  const whole = Math.round(best);
  return Math.abs(best - whole) < WHOLE ? whole : Math.round(best * 100) / 100;
};

/** 곡의 at(초) 둘레에서 박이 떨어지는 자리 하나(초). at보다 앞이나 뒤로 반 박 안이다. 템포를 모르면 at을 그대로 준다. */
export const beatNear = ({ peaks, perPeak, bpm }, at) => {
  if (!bpm) return at;
  const beat = 60 / bpm;
  const bins = Math.max(8, Math.round(beat / perPeak));
  const total = peaks.length * perPeak;
  for (const beats of [...WINDOWS, Infinity]) {
    const from = Math.max(1, Math.floor(Math.max(0, at - beats * beat) / perPeak));
    const to = Math.min(peaks.length, Math.ceil(Math.min(total, at + beats * beat) / perPeak));
    const score = new Float32Array(bins);
    for (let i = from; i < to; i += 1) {
      const rise = peaks[i] - peaks[i - 1];
      if (rise > 0) {
        const phase = (((i * perPeak) / beat) % 1) * bins;
        const bin = Math.floor(phase);
        score[bin] += rise * (1 - (phase - bin));
        score[(bin + 1) % bins] += rise * (phase - bin);
      }
    }
    // 이웃한 세 칸을 합쳐 가장 큰 곳을 박으로 본다. 박마다 몇 ms씩 흔들려도 한 곳에 모이게 한다.
    let best = -1;
    let top = 0;
    for (let b = 0; b < bins; b += 1) {
      const sum = score[(b + bins - 1) % bins] + 2 * score[b] + score[(b + 1) % bins];
      if (sum > top) {
        top = sum;
        best = b;
      }
    }
    if (best >= 0) {
      const phase = (best / bins) * beat;
      return phase + Math.round((at - phase) / beat) * beat;
    }
  }
  return Math.round(at / beat) * beat;   // 소리가 없는 곡
};
