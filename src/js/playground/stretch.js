// 음높이를 그대로 두고 길이만 바꾸는 타임 스트레치 (WSOLA). 순수 함수이며 워커에서 돌린다.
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

const bestPosition = (x, template, nominal, seek, length) => {
  const from = Math.max(0, nominal - seek);
  const to = Math.min(x.length - length - 1, nominal + seek);
  if (to < from || template + length >= x.length) return Math.max(0, Math.min(nominal, x.length - 1));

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
  const guide = mixDown(channels);
  const outputs = channels.map(() => new Float32Array(outputLength + frame));

  let previous = 0;
  for (let at = 0, k = 0; at < outputLength; at += hop, k += 1) {
    const nominal = Math.round(at / ratio);
    // 앞 조각이 원래 이어졌을 자리(previous + hop)와 가장 비슷한 곳을 고른다.
    const position = k === 0 ? 0 : bestPosition(guide, previous + hop, nominal, seek, hop);

    channels.forEach((channel, c) => {
      const out = outputs[c];
      const end = Math.min(frame, inputLength - position);
      for (let i = 0; i < end; i += 1) out[at + i] += channel[position + i] * window[i];
    });
    previous = position;
  }

  return outputs.map((out) => out.slice(0, outputLength));
};
