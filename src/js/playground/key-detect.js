// 소리를 분석해 음악 키를 자동으로 감지한다(HPCP 방식). 순수 함수이며 워커(key-worker.js)에서 돌린다.
//
// 키 감지 프로그램들이 흔히 쓰는 방식을 따른다.
//   1. 채널을 섞고, 높은 소리를 걸러 낸 뒤(접힘 방지) 11kHz 정도로 줄인다.
//   2. 짧은 조각마다 스펙트럼을 구해 봉우리(실제로 울리는 음)만 골라낸다.
//   3. 녹음 전체가 A=440Hz에서 몇 센트 어긋났는지 재서 기준을 맞춘다(조율이 다른 녹음도 맞게).
//   4. 봉우리마다 그 음이 어느 기본음의 배음일 수 있는지 되짚어(1~4배음) 12음 칸에 더한다(HPCP).
//      한 조각 안에서 가장 큰 칸을 1로 맞춰 모으므로 큰 소리 조각이 다 가져가지 않는다.
//   5. 모은 12음 분포를 24키의 Krumhansl-Kessler 분포와 견주어 가장 닮은 키를 고른다.
//
// 배음, 드럼, 잡음, 어긋난 조율을 섞은 24키 합성 음악 120개로 시험해 115개를 맞혔다(예전 방식은 92개).
// 틀린 것은 반주 없이 멜로디 한 줄만 있는 소리였다. 어떤 방식이든 듣고 판단하는 것이라 늘 맞지는 않는다.

const TARGET_RATE = 11025;
const FFT_SIZE = 4096;          // 11kHz에서 약 0.37초, 칸 사이 2.7Hz
const HOP = 2048;
const MIN_FREQ = 50;
const MAX_FREQ = 3500;
const MAX_PEAKS = 60;           // 조각마다 큰 봉우리 몇 개까지 볼지
const HARMONICS = 4;            // 봉우리를 몇 배음까지 되짚을지
const HARMONIC_DECAY = 0.6;     // 높은 배음일수록 덜 믿는다.
const MAX_SECONDS = 240;        // 긴 소리는 앞 4분만 본다.
const SIZE = 36;                // 반음을 셋으로 나눈 칸

// Krumhansl-Kessler 음 분포. 그 키의 곡에서 으뜸음부터 12음이 얼마나 자주, 길게 들리는지를 나타낸다.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const mod12 = (value) => ((value % 12) + 12) % 12;

/** 제자리 FFT(크기는 2의 거듭제곱) */
const fft = (re, im) => {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < size / 2; k += 1) {
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
};

const correlation = (a, b) => {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let top = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    top += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return top / Math.sqrt(da * db || 1);
};

/**
 * 채널을 섞고 줄인다. 그냥 건너뛰며 줄이면 높은 소리가 낮은 음으로 접혀 들어와(에일리어싱) 엉뚱한 음이 생기므로,
 * 먼저 창을 씌운 sinc로 높은 소리를 걸러 낸다.
 */
const downmix = (channels, sampleRate) => {
  const step = Math.max(1, Math.floor(sampleRate / TARGET_RATE));
  const length = Math.min(channels[0].length, Math.floor(sampleRate * MAX_SECONDS));
  const mono = new Float32Array(length);
  channels.forEach((data) => {
    for (let i = 0; i < length; i += 1) mono[i] += data[i] / channels.length;
  });
  if (step === 1) return { data: mono, rate: sampleRate };

  const cutoff = 0.45 / step;   // 줄인 뒤 나이퀴스트의 90%
  const half = 24 * step;
  const kernel = new Float32Array(2 * half + 1);
  let sum = 0;
  for (let k = -half; k <= half; k += 1) {
    const x = 2 * cutoff * k;
    const sinc = k === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const w = 0.42 + 0.5 * Math.cos((Math.PI * k) / (half + 1)) + 0.08 * Math.cos((2 * Math.PI * k) / (half + 1));
    kernel[k + half] = sinc * w;
    sum += kernel[k + half];
  }
  const out = new Float32Array(Math.floor(length / step));
  for (let o = 0; o < out.length; o += 1) {
    const center = o * step;
    const from = Math.max(0, center - half);
    const to = Math.min(length - 1, center + half);
    let acc = 0;
    for (let i = from; i <= to; i += 1) acc += mono[i] * kernel[i - center + half];
    out[o] = acc / sum;
  }
  return { data: out, rate: sampleRate / step };
};

/** 조각마다 스펙트럼 봉우리(주파수, 세기)를 큰 것부터 MAX_PEAKS개 고른다. */
const spectralPeaks = (data, rate) => {
  const window = Float32Array.from({ length: FFT_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE));
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const mag = new Float64Array(FFT_SIZE / 2);
  const lo = Math.max(2, Math.floor((MIN_FREQ * FFT_SIZE) / rate));
  const hi = Math.min(FFT_SIZE / 2 - 2, Math.ceil((MAX_FREQ * FFT_SIZE) / rate));
  const frames = [];
  let loudest = 0;
  for (let at = 0; at + FFT_SIZE <= data.length; at += HOP) {
    let energy = 0;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      re[i] = data[at + i] * window[i];
      im[i] = 0;
      energy += re[i] * re[i];
    }
    if (energy < 1e-8) continue;   // 소리 없는 조각
    fft(re, im);
    let frameMax = 0;
    for (let b = lo - 1; b <= hi + 1; b += 1) {
      mag[b] = Math.hypot(re[b], im[b]);
      if (b >= lo && b <= hi && mag[b] > frameMax) frameMax = mag[b];
    }
    const peaks = [];
    for (let b = lo; b <= hi; b += 1) {
      const m = mag[b];
      if (m > mag[b - 1] && m >= mag[b + 1] && m > frameMax * 0.01) {
        // 이웃 칸과 포물선을 맞춰 칸 사이의 정확한 주파수와 세기를 구한다.
        const a = mag[b - 1];
        const c = mag[b + 1];
        const p = (0.5 * (a - c)) / (a - 2 * m + c);
        peaks.push({ f: ((b + p) * rate) / FFT_SIZE, m: m - 0.25 * (a - c) * p });
      }
    }
    peaks.sort((x, y) => y.m - x.m);
    frames.push({ peaks: peaks.slice(0, MAX_PEAKS), energy });
    if (energy > loudest) loudest = energy;
  }
  return { frames, loudest };
};

/** 봉우리들이 A=440Hz 반음 칸에서 평균 몇 센트 벗어났는지(원형 평균)로 기준 주파수를 구한다. */
const referenceFrequency = (frames) => {
  let x = 0;
  let y = 0;
  frames.forEach(({ peaks }) => peaks.forEach(({ f, m }) => {
    const angle = (2 * Math.PI * 1200 * Math.log2(f / 440)) / 100;
    x += m * Math.cos(angle);
    y += m * Math.sin(angle);
  }));
  const cents = ((Math.atan2(y, x) / (2 * Math.PI)) * 100);
  return 440 * 2 ** (cents / 1200);
};

/**
 * 키를 감지한다. 너무 짧거나 소리가 거의 없으면 null.
 * @param {Float32Array[]} channels
 * @param {number} sampleRate
 * @returns {{ tonic: number, mode: 'major' | 'minor' } | null}
 */
export const detectKey = (channels, sampleRate) => {
  const { data, rate } = downmix(channels, sampleRate);
  if (data.length < FFT_SIZE * 2) return null;
  const { frames, loudest } = spectralPeaks(data, rate);
  if (!frames.length) return null;
  const ref = referenceFrequency(frames);

  // HPCP: 봉우리마다 1~4배음으로 되짚은 기본음 자리에 세기를 나눠 더한다(가까운 칸일수록 많이).
  const total = new Float64Array(SIZE);
  const hpcp = new Float64Array(SIZE);
  frames.forEach(({ peaks, energy }) => {
    if (energy < loudest * 1e-4) return;   // 거의 조용한 조각은 뺀다.
    hpcp.fill(0);
    peaks.forEach(({ f, m }) => {
      for (let h = 1; h <= HARMONICS; h += 1) {
        const f0 = f / h;
        if (f0 < 40) break;
        const pos = SIZE * Math.log2(f0 / ref);   // A가 0번 칸
        const weight = HARMONIC_DECAY ** (h - 1) * m * m;
        const center = Math.round(pos);
        for (let k = center - 2; k <= center + 2; k += 1) {
          const d = Math.abs(pos - k);   // 칸 단위(1/3 반음). 2칸(2/3 반음)까지 퍼진다.
          if (d < 2) hpcp[((k % SIZE) + SIZE) % SIZE] += weight * Math.cos((Math.PI / 4) * d) ** 2;
        }
      }
    });
    let max = 0;
    for (let i = 0; i < SIZE; i += 1) if (hpcp[i] > max) max = hpcp[i];
    if (max > 0) for (let i = 0; i < SIZE; i += 1) total[i] += hpcp[i] / max;
  });

  // 36칸을 12음으로 모은다. 0번 칸이 A(9)다.
  const chroma = new Array(12).fill(0);
  for (let i = 0; i < SIZE; i += 1) chroma[mod12(9 + Math.round(i / 3))] += total[i];
  if (chroma.every((value) => value < 1e-9)) return null;

  let best = null;
  let bestScore = -Infinity;
  for (let tonic = 0; tonic < 12; tonic += 1) {
    const rotated = Array.from({ length: 12 }, (_, i) => chroma[mod12(i + tonic)]);
    [['major', MAJOR_PROFILE], ['minor', MINOR_PROFILE]].forEach(([mode, profile]) => {
      const score = correlation(rotated, profile);
      if (score > bestScore) {
        bestScore = score;
        best = { tonic, mode };
      }
    });
  }
  return best;
};
