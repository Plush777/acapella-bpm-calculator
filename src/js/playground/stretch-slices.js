// 타격마다 잘라 놓기: 타격음이 시작하는 자리마다 소리를 자르고, 조각은 늘이지 않은 채 새 박자의 자리에 놓는 늘이기다. 타악기 방식이 쓴다.
// 타격음은 원래 길이와 소리를 그대로 지킨다. 늘여서 생긴 빈 곳은 앞 조각의 끝소리를 이어 잦아들게 채우고, 줄일 때는 조각의 끝을 자른다.
// 그래서 길게 이어지는 소리(보컬, 패드)에는 맞지 않는다. 순수 함수이며 워커에서 돌린다.

import { findOnsets } from './stretch-onsets.js';

const JOIN_SECONDS = 0.003;    // 다음 타격 바로 앞에서 두 조각을 겹치는 길이
const TAIL_SECONDS = 0.06;     // 빈 곳을 채울 때 되풀이하는 끝소리의 길이
const SLOWEST_FALL = 0.92;     // 끝소리가 끝소리 길이의 반마다 줄어드는 정도. 이보다 덜 줄어들면 웅웅거린다.
const FASTEST_FALL = 0.5;

/** 끝소리가 줄어들던 빠르기. 끝소리의 뒤쪽 반이 앞쪽 반의 몇 배인지로 잰다. */
const fallOf = (channels, to, half) => {
  const energy = (from) => channels.reduce((sum, x) => sum + x.subarray(from, from + half).reduce((total, value) => total + value * value, 0), 1e-12);
  return Math.min(SLOWEST_FALL, Math.max(FASTEST_FALL, Math.sqrt(energy(to - half) / energy(to - 2 * half))));
};

/**
 * channels를 ratio배 길이로 만든다.
 * @param {Float32Array[]} channels
 * @param {{ onsets: object }} options onsets: 자를 자리를 찾는 값(stretch-onsets.js)
 * @returns {Float32Array[]}
 */
export const sliceStretch = (channels, ratio, sampleRate, { onsets }) => {
  const inputLength = channels[0].length;
  const outputLength = Math.max(1, Math.round(inputLength * ratio));
  const join = Math.round(sampleRate * JOIN_SECONDS);
  const cuts = [0, ...findOnsets(channels, sampleRate, onsets).map(({ at }) => at).filter((at) => at > join && at < inputLength), inputLength];
  const outputs = channels.map(() => new Float32Array(outputLength));

  for (let s = 0; s + 1 < cuts.length; s += 1) {
    const from = cuts[s];
    const to = cuts[s + 1];
    const at = Math.round(from * ratio);
    const end = s + 2 === cuts.length ? outputLength : Math.round(to * ratio);
    const half = Math.max(1, Math.floor(Math.min(sampleRate * TAIL_SECONDS, to - from) / 2));
    const fall = end - at > to - from && to - from >= 2 ? fallOf(channels, to, half) : 1;
    outputs.forEach((out, c) => {
      const x = channels[c];
      for (let i = s ? -join : 0; i < end - at; i += 1) {
        const over = i - (to - from);   // 조각이 끝난 뒤 지난 샘플 수
        let value;
        if (over < 0) {
          value = x[from + i];
        } else {
          // 끝소리를 거꾸로, 다시 바로 읽기를 되풀이한다. 되짚는 자리에서 파형이 끊기지 않는다.
          const turn = over % (4 * half);
          value = (x[turn < 2 * half ? to - 1 - turn : to - 4 * half + turn] ?? 0) * fall ** (over / half);
        }
        if (i < 0) {
          const mix = (-i - 0.5) / join;   // 앞 조각의 몫. 타격에 다가갈수록 줄어든다.
          if (at + i >= 0) out[at + i] = out[at + i] * mix + value * (1 - mix);
        } else {
          out[at + i] = value;
        }
      }
    });
  }
  return outputs;
};
