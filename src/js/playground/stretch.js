// 클립 소리 만들기: 음높이를 그대로 두고 길이만 바꾸거나(타임 스트레치), 길이를 그대로 두고 음높이를 옮긴다(피치). 워커에서 돌린다.
// 늘이는 방식은 클립마다 고른다(stretch-modes.js). 방법은 셋이고 저마다 파일이 하나씩이다.

import { renderPlan } from './stretch-modes.js';
import { spectralStretch } from './stretch-spectral.js';
import { spliceStretch } from './stretch-splice.js';
import { sliceStretch } from './stretch-slices.js';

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

/** 두 채널이 똑같은지(모노를 스테레오로 저장한 파일). 그러면 한 번만 계산한다. */
const isTwin = ([left, right]) => Boolean(right) && left.every((value, i) => value === right[i]);

/**
 * 클립 소리를 만든다: ratio배 길이로 늘이고, semitones(반음)만큼 음높이를 옮긴다. 길이는 늘 원본 길이의 ratio배다.
 * @param {Float32Array[]} channels
 * @param {{ ratio: number, pitch: number, mode: string, coherence?: number }} options
 * @returns {Promise<Float32Array[]>}
 */
export const renderClipAudio = async (channels, sampleRate, { ratio, pitch, mode, coherence }) => {
  if (channels.length === 2 && isTwin(channels)) {
    const [one] = await renderClipAudio([channels[0]], sampleRate, { ratio, pitch, mode, coherence });
    return [one, one.slice()];
  }
  const { engine, options } = renderPlan(mode, coherence);
  if (engine === 'spectral') return spectralStretch(channels, ratio, pitch, sampleRate, options);

  // 다른 두 방법은 음높이를 옮기지 못한다. 음높이 배율만큼 더 늘인 뒤 그만큼 빠르게 다시 읽으면, 길이는 되돌아오고 음높이만 바뀐다.
  const stretch = engine === 'splice' ? spliceStretch : sliceStretch;
  const speed = 2 ** (pitch / 12);
  const stretched = Math.abs(ratio * speed - 1) < 1e-6 ? channels : stretch(channels, ratio * speed, sampleRate, options);
  if (!pitch) return stretched;
  const length = Math.max(1, Math.round(channels[0].length * ratio));
  return stretched.map((channel) => resample(channel, speed, length));
};
