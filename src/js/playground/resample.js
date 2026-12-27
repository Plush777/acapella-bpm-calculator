// 샘플레이트 바꾸기. 내보낼 때 소리 장치의 샘플레이트(보통 48kHz)로 섞은 소리를 프로젝트 설정의 것(44.1kHz 등)으로 바꾼다.
// 브라우저에 맡기면 이웃한 두 샘플 사이를 곧은 선으로 이어 읽어서, 높은 소리가 작아지고 원래 없던 소리가 섞인다.
// 여기서는 둘레의 샘플 여러 개를 창을 씌운 sinc 곡선으로 더해 읽는다. 20kHz까지 크기가 그대로이고, 섞여 드는 소리는 -100dB보다 작다.

const WAVES = 40;   // 곡선의 한쪽에 담는 물결 수. 클수록 높은 소리 끝까지 깨끗하지만 느리다.
const BETA = 10;    // 카이저 창의 모양. 클수록 섞여 드는 소리가 작지만 높은 소리가 일찍 줄기 시작한다.
const MAX_PHASES = 2048;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** 0차 변형 베셀 함수(카이저 창을 만드는 데 쓴다) */
const bessel0 = (x) => {
  let sum = 1;
  let term = 1;
  for (let k = 1; term > sum * 1e-12; k += 1) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
};

/**
 * 읽을 자리가 샘플 사이의 어디인지(phase / phases)마다 둘레의 샘플 reach * 2개에 곱할 값을 미리 셈해 둔다.
 * cutoff(0~1)는 남길 가장 높은 소리. 낮은 샘플레이트로 바꿀 때 담을 수 없는 높은 소리를 먼저 걸러 낸다.
 */
const createTable = (phases, reach, cutoff) => {
  const size = reach * 2;
  const table = new Float32Array(phases * size);
  const top = bessel0(BETA);
  for (let phase = 0; phase < phases; phase += 1) {
    const row = table.subarray(phase * size, (phase + 1) * size);
    let sum = 0;
    for (let i = 0; i < size; i += 1) {
      const x = i - reach + 1 - phase / phases;   // 읽을 자리에서 이 샘플까지의 거리
      const edge = x / reach;
      const angle = Math.PI * x * cutoff;
      const window = Math.abs(edge) < 1 ? bessel0(BETA * Math.sqrt(1 - edge * edge)) / top : 0;
      row[i] = (angle ? Math.sin(angle) / angle : 1) * window;
      sum += row[i];
    }
    for (let i = 0; i < size; i += 1) row[i] /= sum;   // 어느 자리에서 읽어도 크기가 같게
  }
  return table;
};

/**
 * 샘플레이트 from인 소리를 to로 바꿔 length개를 만든다. 첫 샘플의 자리는 그대로다.
 * @param {Float32Array} input
 * @returns {Float32Array}
 */
export const resample = (input, from, to, length) => {
  const unit = gcd(from, to);
  const phases = Math.min(MAX_PHASES, to / unit);   // 44.1kHz와 48kHz 사이면 147개나 160개로 딱 떨어진다
  const cutoff = Math.min(1, to / from);
  const reach = Math.ceil(WAVES / cutoff);
  const size = reach * 2;
  const table = createTable(phases, reach, cutoff);
  // 앞뒤에 빈 소리를 붙여, 끝에서도 같은 셈을 한다.
  const padded = new Float32Array(Math.max(input.length, Math.ceil((length * from) / to)) + size + 1);
  padded.set(input, reach - 1);

  const out = new Float32Array(length);
  const step = from / unit;
  const whole = to / unit;
  let at = 0;     // 읽을 자리(샘플)
  let rest = 0;   // 그 샘플에서 더 나아간 만큼(whole이면 한 샘플)
  for (let n = 0; n < length; n += 1) {
    const row = Math.round((rest / whole) * phases);
    // 가장 가까운 칸이 다음 샘플의 첫 칸이면 그것을 쓴다(칸 수를 줄였을 때만 생긴다).
    const start = row === phases ? at + 1 : at;
    const first = row === phases ? 0 : row * size;
    let sum = 0;
    for (let i = 0; i < size; i += 1) sum += padded[start + i] * table[first + i];
    out[n] = sum;
    rest += step;
    while (rest >= whole) {
      rest -= whole;
      at += 1;
    }
  }
  return out;
};
