// 귀에 들리는 음량(LUFS)을 재고, 곡과 효과음을 몇 dB 올리거나 내릴지 정한다. DJ 모드가 쓴다.
//
// 파일마다 녹음된 크기가 달라 그대로 틀면 큰 곡이 효과음을 덮는다. 스트리밍 서비스처럼 방송 표준(ITU-R BS.1770)으로 재서 맞춘다.
// 가장 큰 순간(피크)으로 맞추지 않는 것은, 피크가 같아도 꽉 눌러 만든 곡이 훨씬 크게 들리기 때문이다.

const LEVEL = {
  song: -14,        // 곡의 기준 음량(LUFS). 스트리밍 서비스가 흔히 쓰는 값
  headroom: 4,      // 곡만 기준보다 이만큼(dB) 더 낮춰 효과음이 들릴 자리를 비운다. 그래서 곡은 -18에 맞는다.
  pad: -12,         // 효과음에서 가장 큰 0.4초의 음량(LUFS). 곡보다 6dB 커서 곡 위로 또렷이 들린다.
  maxBoost: 12,     // 작게 녹음된 소리를 키우는 한계(dB). 더 키우면 잡음까지 커진다.
  ceiling: -1,      // 키운 뒤의 피크가 넘지 않을 크기(dBFS)
};

const HOP = 0.1;         // 0.1초마다 에너지를 모아
const BLOCK = 4;         // 네 토막(0.4초)씩 겹쳐 가며 음량을 잰다
const GATE = -70;        // 이보다 작은 토막은 무음으로 보고 뺀다(LUFS)
const GATE_BELOW = 10;   // 평균보다 이만큼 작은 토막(조용한 전주 등)도 뺀다

const toLufs = (energy) => -0.691 + 10 * Math.log10(energy);
const toEnergy = (lufs) => 10 ** ((lufs + 0.691) / 10);
const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;

/** 귀의 감도를 흉내 내는 필터 둘(K 가중치): 높은 소리를 4dB 올리고 아주 낮은 소리를 깎는다. 샘플레이트마다 계수를 셈한다. */
const kFilters = (sampleRate) => {
  const design = (frequency, Q, numerator) => {
    const K = Math.tan((Math.PI * frequency) / sampleRate);
    const a0 = 1 + K / Q + K * K;
    return [...numerator(K, Q, a0), (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  };
  const shelf = design(1681.974450955533, 0.7071752369554196, (K, Q, a0) => {
    const high = 10 ** (3.999843853973347 / 20);
    const band = high ** 0.4996667741545416;
    return [(high + (band * K) / Q + K * K) / a0, (2 * (K * K - high)) / a0, (high - (band * K) / Q + K * K) / a0];
  });
  const cut = design(38.13547087602444, 0.5003270373238773, () => [1, -2, 1]);
  return [shelf, cut];
};

/**
 * 소리의 음량을 잰다.
 * @param {Float32Array[]} channels 왼쪽, 오른쪽(하나면 양쪽에서 같은 소리가 난다)
 * @returns {{ lufs: number, loudest: number, peak: number } | null}
 *   lufs: 전체 음량, loudest: 가장 큰 0.4초의 음량(LUFS), peak: 가장 큰 순간(dBFS). 소리가 없으면 null
 */
export const measureLoudness = (channels, sampleRate) => {
  const hop = Math.round(sampleRate * HOP);
  const { length } = channels[0];
  const hops = new Float64Array(Math.max(BLOCK, Math.ceil(length / hop)));   // 0.4초보다 짧은 소리는 뒤를 무음으로 채운 것으로 본다
  const [[b0, b1, b2, a1, a2], [, , , c1, c2]] = kFilters(sampleRate);
  const weight = channels.length === 1 ? 2 : 1;
  let peak = 0;
  channels.forEach((samples) => {
    let [x1, x2, y1, y2, z1, z2] = [0, 0, 0, 0, 0, 0];
    for (let h = 0, i = 0; i < length; h += 1) {
      const end = Math.min(length, i + hop);
      let sum = 0;
      for (; i < end; i += 1) {
        const x = samples[i];
        const size = x < 0 ? -x : x;
        if (size > peak) peak = size;
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        const z = y - 2 * y1 + y2 - c1 * z1 - c2 * z2;
        x2 = x1; x1 = x;
        y2 = y1; y1 = y;
        z2 = z1; z1 = z;
        sum += z * z;
      }
      hops[h] += (sum * weight) / hop;
    }
  });
  const blocks = Array.from({ length: hops.length - BLOCK + 1 }, (_, i) => mean([...hops.subarray(i, i + BLOCK)]));
  const heard = blocks.filter((energy) => energy > toEnergy(GATE));
  if (!heard.length) return null;
  const gate = mean(heard) * 10 ** (-GATE_BELOW / 10);
  return {
    lufs: toLufs(mean(heard.filter((energy) => energy > gate))),
    loudest: toLufs(heard.reduce((max, energy) => Math.max(max, energy))),
    peak: 20 * Math.log10(peak),
  };
};

/** 음량 from(LUFS)을 to로 맞추는 dB. 키울 때는 한계와 피크를 지킨다. */
const fit = (to, from, peak) => Math.min(to - from, LEVEL.maxBoost, Math.max(0, LEVEL.ceiling - peak));

/** 곡을 기준 음량에 맞추고 헤드룸만큼 낮추는 dB. 음량을 재지 못했거나 무음이면 헤드룸만 낮춘다. */
export const songGain = (loudness) => (loudness ? fit(LEVEL.song - LEVEL.headroom, loudness.lufs, loudness.peak) : -LEVEL.headroom);

/**
 * 효과음끼리 크기를 맞추는 dB. 재지 못했거나 무음이면 0(그대로)
 * 효과음은 끝에 긴 울림이 붙은 것이 많아 전체 음량으로 재면 실제보다 작게 나온다. 그래서 가장 큰 0.4초로 맞춘다.
 * 클립 게인에도 그대로 적으므로 그 눈금(0.1dB)에 맞춘다.
 */
export const padGain = (loudness) => (loudness ? Math.round(fit(LEVEL.pad, loudness.loudest, loudness.peak) * 10) / 10 : 0);
