// 음높이를 그대로 두고 길이만 바꾸는 타임 스트레치 (WSOLA)와, 이것으로 만드는 피치 조절. 순수 함수이며 워커에서 돌린다.
//
// 원본에서 짧은 조각을 잘라 겹쳐 붙이되, 붙일 자리 근처에서 앞 조각과 가장 비슷하게 이어지는
// 위치를 찾아 쓴다. 그래서 파형이 끊기지 않고 목소리처럼 음이 하나인 소리에서 특히 자연스럽다.

const FRAME_SECONDS = 0.04;   // 조각 길이
const SEEK_SECONDS = 0.012;   // 이어 붙일 자리를 찾는 범위
const COARSE = 4;             // 처음에는 4칸씩 건너뛰며 찾고, 찾은 곳 주변을 한 칸씩 다시 찾는다.

const hann = (size) =>
  Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));

/** 여러 채널의 평균. 이어 붙일 자리는 이 값으로 찾고 모든 채널에 똑같이 적용한다. */
const mixDown = (channels) => {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  channels.forEach((channel) => {
    for (let i = 0; i < out.length; i += 1) out[i] += channel[i] / channels.length;
  });
  return out;
};

/** template에서 시작하는 소리와 가장 비슷한 위치를 [from, to] 안에서 찾는다. */
const similarity = (x, template, candidate, length, stride) => {
  let dot = 0;
  let energy = 1e-9;
  for (let i = 0; i < length; i += stride) {
    const value = x[candidate + i];
    dot += x[template + i] * value;
    energy += value * value;
  }
  return dot / Math.sqrt(energy);
};

/** nominal 둘레에서 찾는다. limit은 조각을 자를 수 있는 가장 뒷자리다. nominal이 이보다 뒤면 limit 바로 앞에서 찾는다. */
const bestPosition = (x, template, nominal, seek, length, limit) => {
  const from = Math.max(0, Math.min(nominal, limit) - seek);
  const to = Math.min(limit, nominal + seek);
  if (template + length > x.length) return Math.min(nominal, limit);   // 아주 짧은 소리라 견줄 것이 없다

  let best = from;
  let bestScore = -Infinity;
  const search = (start, end, step, stride) => {
    for (let candidate = start; candidate <= end; candidate += step) {
      const score = similarity(x, template, candidate, length, stride);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
  };

  search(from, to, COARSE, COARSE);
  search(Math.max(from, best - COARSE + 1), Math.min(to, best + COARSE - 1), 1, 2);
  return best;
};

/**
 * channels를 ratio배 길이로 만든다. ratio가 1.1이면 10% 길어지고 0.9면 10% 짧아진다.
 * @param {Float32Array[]} channels
 * @returns {Float32Array[]}
 */
export const timeStretch = (channels, ratio, sampleRate) => {
  const inputLength = channels[0].length;
  const outputLength = Math.max(1, Math.round(inputLength * ratio));
  if (Math.abs(ratio - 1) < 1e-6) return channels.map((channel) => channel.slice());

  const frame = 2 * Math.round((sampleRate * FRAME_SECONDS) / 2);
  const hop = frame / 2;
  const seek = Math.round(sampleRate * SEEK_SECONDS);
  const window = hann(frame);
  // 맨 앞 조각은 겹칠 앞 조각이 없으므로 앞 절반에 창을 씌우지 않는다. 씌우면 첫 소리가 0.02초에 걸쳐 서서히 커져 타격음이 죽는다.
  const opening = window.map((value, i) => (i < hop ? 1 : value));
  const guide = mixDown(channels);
  const outputs = channels.map(() => new Float32Array(outputLength));

  let previous = 0;
  for (let at = 0, k = 0; at < outputLength; at += hop, k += 1) {
    const nominal = Math.round(at / ratio);
    const length = Math.min(frame, outputLength - at);     // 이 조각에서 쓰는 길이
    const limit = Math.max(0, inputLength - length);       // 이보다 뒤에서 자르면 원본이 모자라 끝소리가 작아지거나 빈다
    // 앞 조각이 원래 이어졌을 자리(previous + hop)와 가장 비슷한 곳을 고른다.
    const position = k === 0 ? 0 : bestPosition(guide, previous + hop, nominal, seek, Math.min(hop, length), limit);
    const weights = k === 0 ? opening : window;

    channels.forEach((channel, c) => {
      const out = outputs[c];
      const end = Math.min(length, inputLength - position);
      for (let i = 0; i < end; i += 1) out[at + i] += channel[position + i] * weights[i];
    });
    previous = position;
  }

  return outputs;
};

/* ---------- 피치 조절 ---------- */

// 소리를 다른 빠르기로 다시 읽을 때 쓰는 보간 곡선(창을 씌운 sinc). 미리 표로 만들어 두고 꺼내 쓴다.
const ZEROS = 8;     // 가운데서 한쪽으로 영점 몇 개까지 쓸지. 클수록 깨끗하지만 느리다.
const STEPS = 256;   // 영점 사이를 몇 칸으로 나눠 표에 담을지
const KERNEL = (() => {
  const table = new Float32Array(ZEROS * STEPS + 2);
  for (let i = 0; i < table.length; i += 1) {
    const x = i / STEPS;
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    // Blackman 창. 가장자리로 갈수록 0에 가까워져 끊기는 소리가 나지 않는다.
    const w = x >= ZEROS ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * x) / ZEROS) + 0.08 * Math.cos((2 * Math.PI * x) / ZEROS);
    table[i] = sinc * w;
  }
  return table;
})();

/**
 * input을 speed배 빠르기로 다시 읽어 length 길이로 만든다. speed가 2면 음이 한 옥타브 올라가고 길이가 반이 된다.
 * 빠르게 읽을 때는 높은 소리가 접혀 들어오지 않게(에일리어싱) 보간 곡선을 넓혀 고음을 먼저 걸러 낸다.
 */
const resample = (input, speed, length) => {
  const out = new Float32Array(length);
  const cutoff = Math.min(1, 1 / speed);
  const reach = Math.ceil(ZEROS / cutoff);   // 한쪽으로 몇 샘플까지 볼지
  const last = input.length - 1;
  for (let n = 0; n < length; n += 1) {
    const pos = n * speed;
    const center = Math.floor(pos);
    const from = Math.max(0, center - reach + 1);
    const to = Math.min(last, center + reach);
    let sum = 0;
    for (let k = from; k <= to; k += 1) {
      const t = Math.abs(pos - k) * cutoff * STEPS;
      const i = t | 0;
      if (i < ZEROS * STEPS) sum += input[k] * (KERNEL[i] + (KERNEL[i + 1] - KERNEL[i]) * (t - i));
    }
    out[n] = sum * cutoff;
  }
  return out;
};

/**
 * 클립 소리를 만든다: ratio배 길이로 늘이고, semitones(반음)만큼 음높이를 옮긴다.
 * 피치 조절은 먼저 음높이 배율만큼 더 늘인 뒤(타임 스트레치), 그만큼 빠르게 다시 읽어(리샘플)
 * 길이를 되돌리는 방식이다. 그래서 길이는 늘이기 비율대로 두고 음높이만 바뀐다.
 * @param {Float32Array[]} channels
 * @returns {Float32Array[]}
 */
export const renderClipAudio = (channels, ratio, semitones, sampleRate) => {
  if (!semitones) return timeStretch(channels, ratio, sampleRate);
  const speed = 2 ** (semitones / 12);
  const length = Math.max(1, Math.round(channels[0].length * ratio));
  return timeStretch(channels, ratio * speed, sampleRate).map((channel) => resample(channel, speed, length));
};
