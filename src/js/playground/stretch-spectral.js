// 주파수로 나눠 늘이기: 소리를 짧은 조각의 주파수로 풀고, 조각 사이를 벌리거나 좁혀 다시 잇는다(위상 보코더). 여러 음이 겹친 소리도 거칠어지지 않는다.
// 표준, 믹스, 믹스 고급 방식이 조각의 길이와 간격만 바꿔 쓴다(stretch-modes.js). 계산은 Signalsmith Stretch(MIT)가 한다. 워커에서 돌린다.
//
// 그냥 쓰면 드럼 같은 타격음이 조각 길이만큼 앞뒤로 번져 물러진다. 그래서 소리가 갑자기 커지는 뚜렷한 자리마다 구간을 끊어 계산을 새로 시작하고,
// 타격 순간은 늘이지 않고 원본 그대로 낸 뒤 나머지에서 길이를 맞춘다. 앞 구간에는 다음 타격 대신 그 직전 소리를 되풀이해 넣어 타격이 앞으로 새지 않게 한다.

import { openStretcher } from './stretch-worklet.js';   // 묶음보다 먼저 불러와야 한다
import 'signalsmith-stretch';
import { findOnsets } from './stretch-onsets.js';

const CHUNK = 4096;            // 한 번에 받아 내는 늘인 소리의 샘플 수
const TONALITY_HZ = 8000;      // 피치를 옮길 때 이보다 높은 소리(숨소리, 심벌)는 덜 옮긴다. 다 옮기면 날카롭거나 답답해진다.
const ATTACK_SECONDS = 0.025;  // 타격 순간을 원본 그대로 내는 길이
const JOIN_SECONDS = 0.006;    // 타격 직전에 앞 구간과 겹치는 길이
const APART_SECONDS = 0.08;    // 구간의 가장 짧은 길이
const LOUDER = 2.5;            // 바로 앞보다 이 배수 넘게 커져야 끊는다. 덜 커진 자리에서 끊으면 이어지던 음이 끊기는 것이 들린다.

let opened = null;

/** 구간을 끊을 자리들(원본의 샘플 번호). 처음(0)과 끝을 함께 담는다. */
const findCuts = (channels, ratio, sampleRate) => {
  const inputLength = channels[0].length;
  const near = Math.round(sampleRate * 0.015);
  const gap = Math.round(sampleRate * 0.002);
  // 높은 소리를 키워 귀에 들리는 크기에 가깝게 견준다.
  const energy = (from, to) => channels.reduce((sum, x) => {
    let total = 0;
    for (let i = Math.max(1, from); i < Math.min(inputLength, to); i += 1) total += (x[i] - 0.9 * x[i - 1]) ** 2;
    return sum + total;
  }, 0);
  const strong = findOnsets(channels, sampleRate, { strength: 0.5, gap: APART_SECONDS })
    .map((onset) => ({ ...onset, rise: energy(onset.at, onset.at + near) / (energy(onset.at - gap - near, onset.at - gap) + 1e-9) }))
    .filter(({ rise }) => rise > LOUDER);
  // 줄인 뒤에 너무 짧아지는 구간이 없게 많이 커진 자리부터 남긴다.
  const apart = (APART_SECONDS * sampleRate) / Math.min(1, ratio);
  const cuts = [0, inputLength];
  strong.sort((a, b) => b.rise - a.rise).forEach(({ at }) => {
    if (cuts.every((cut) => Math.abs(cut - at) >= apart)) cuts.push(at);
  });
  return cuts.sort((a, b) => a - b);
};

/** end 바로 앞의 소리가 되풀이되는 길이. 이만큼 앞의 소리가 지금 소리와 가장 닮았다. */
const repeatLength = (channels, end, sampleRate) => {
  const shortest = Math.round(sampleRate * 0.012);
  const longest = Math.min(Math.round(sampleRate * 0.04), Math.floor(end / 2));
  const span = Math.round(sampleRate * 0.012);
  if (longest <= shortest || end - longest - span < 0) return Math.max(1, Math.min(shortest, end));
  let best = shortest;
  let top = -Infinity;
  for (let lag = shortest; lag <= longest; lag += 4) {
    let dot = 0;
    let energy = 1e-9;
    channels.forEach((x) => {
      for (let i = end - span; i < end; i += 4) {
        dot += x[i] * x[i - lag];
        energy += x[i - lag] ** 2;
      }
    });
    const score = dot / Math.sqrt(energy);
    if (score > top) {
      top = score;
      best = lag;
    }
  }
  return best;
};

/**
 * channels를 ratio배 길이로 만들고 semitones(반음)만큼 음높이를 옮긴다.
 * @param {Float32Array[]} channels
 * @param {{ block: number, interval: number }} options block: 조각의 길이(초). interval: 조각을 놓는 간격(초). 좁을수록 고르고 느리다.
 * @returns {Promise<Float32Array[]>}
 */
export const spectralStretch = async (channels, ratio, semitones, sampleRate, { block, interval }) => {
  opened ??= openStretcher();
  const wasm = await opened;
  const count = channels.length;
  const inputLength = channels[0].length;
  const outputLength = Math.max(1, Math.round(inputLength * ratio));

  wasm._configure(count, Math.round(block * sampleRate), Math.round(interval * sampleRate), 0);
  const ahead = wasm._inputLatency();   // 넣은 소리는 이만큼 뒤까지 넣어야 나온다
  const late = wasm._outputLatency();   // 그러고도 이만큼 늦게 나온다
  const room = Math.ceil(Math.max(ahead, CHUNK, CHUNK / ratio) * 1.5) + 1;
  const start = wasm._setBuffers(count, room) / 4;   // 넣는 칸들 뒤에 나오는 칸들이 이어진다

  const cuts = findCuts(channels, ratio, sampleRate);
  const join = Math.round(sampleRate * JOIN_SECONDS);
  const out = channels.map(() => new Float32Array(outputLength));

  for (let s = 0; s + 1 < cuts.length; s += 1) {
    const from = cuts[s];
    const to = cuts[s + 1];
    const outFrom = Math.round(from * ratio);
    const outTo = s + 2 === cuts.length ? outputLength : Math.round(to * ratio);
    const lead = Math.min(from, late);   // 타격 앞의 소리부터 넣어 준비한다. 여기까지는 늘이지 않아 원본과 똑같이 나온다.
    const inLength = to - from;
    const outLength = outTo - outFrom;
    const attack = Math.min(Math.round(sampleRate * ATTACK_SECONDS), Math.floor(Math.min(inLength, outLength) * 0.4));
    const loop = s + 2 === cuts.length ? 0 : repeatLength(channels, to, sampleRate);

    /** 구간을 시작한 뒤 time만큼 지난 때에 나올 소리의 원본 자리(구간에 처음 넣은 소리부터 잰다) */
    const placeOf = (time) => {
      const after = time - lead - attack;
      return Math.round(after <= 0 ? time : lead + attack + (after * (inLength - attack)) / Math.max(1, outLength - attack));
    };
    const write = (place, length) => {
      const memory = new Float32Array(wasm.HEAP8.buffer);
      channels.forEach((channel, c) => {
        const target = start + room * c;
        for (let i = 0; i < length; i += 1) {
          let at = from - lead + place + i;
          if (at >= to && loop) at = to - loop + ((at - to) % loop);   // 다음 타격 대신 직전 소리를 되풀이한다
          memory[target + i] = channel[at] ?? 0;
        }
      });
    };

    wasm._reset();
    wasm._setTransposeSemitones(semitones, TONALITY_HZ / sampleRate);
    wasm._setFormantSemitones(0, 0);
    wasm._setFormantBase(0);
    write(0, ahead);
    wasm._seek(ahead, 1);

    const keep = s ? join : 0;                      // 앞 구간과 겹칠 만큼 타격 앞의 소리도 쓴다
    const total = lead + outLength + late;          // 이만큼 지나면 구간 끝까지 다 나온다
    for (let time = 0, fed = 0; time < total;) {
      // 늘이는 정도가 바뀌는 자리(타격이 끝나는 곳)에서 끊는다. 한 번에 넣은 것은 고르게 늘어나기 때문이다.
      const next = Math.min(total, time < lead + attack ? Math.min(lead + attack, time + CHUNK) : time + CHUNK);
      const place = placeOf(next);
      write(ahead + fed, place - fed);
      wasm._process(place - fed, next - time);
      const memory = new Float32Array(wasm.HEAP8.buffer);
      const at = outFrom - lead + time - late;      // 이번에 나온 소리의 첫 자리
      for (let i = Math.max(0, outFrom - keep - at); i < next - time && at + i < outTo; i += 1) {
        const before = outFrom - (at + i);          // 타격까지 남은 샘플 수
        for (let c = 0; c < count; c += 1) {
          const value = memory[start + room * (count + c) + i];
          if (before > 0) {
            const mix = (before - 0.5) / join;      // 앞 구간의 몫. 타격에 다가갈수록 줄어든다.
            out[c][at + i] = out[c][at + i] * mix + value * (1 - mix);
          } else {
            out[c][at + i] = value;
          }
        }
      }
      fed = place;
      time = next;
    }
  }
  return out;
};
