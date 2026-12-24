// 소개 페이지의 "맞춰 보기"에서 들려줄 비트와 보컬을 만든다. 남의 노래를 쓰지 않으려고 모두 계산으로 합성한다.
// 모두 순수 함수이고 Float32Array를 돌려준다. 브라우저(demo.js)와 화면 그림을 찍는 스크립트(scripts/landing-shots.mjs)가 함께 쓴다.

export const BARS = 4;
export const BEATS = BARS * 4;

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** 부를 때마다 같은 값이 나오는 잡음. 파형 그림이 만들 때마다 달라지지 않게 한다. */
const noise = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
};

const blank = (spb, rate) => new Float32Array(Math.ceil(BEATS * spb * rate));

/** out의 at초 자리에 length초짜리 소리를 더한다. voice(지난 시간, 몇 번째 샘플)가 한 샘플 값을 낸다. */
const add = (out, rate, at, length, voice) => {
  const from = Math.round(at * rate);
  const count = Math.min(Math.round(length * rate), out.length - from);
  for (let i = 0; i < count; i += 1) out[from + i] += voice(i / rate, i);
};

/* ---------- 비트: 드럼, 베이스, 건반 ---------- */

const KICKS = [0, 2.5, 4, 6.5, 8, 10.5, 12, 13.5, 14.5];
const SNARES = [1, 3, 5, 7, 9, 11, 13, 15];
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 65]];   // Am7, Fmaj7, C, G7
const ROOTS = [33, 29, 36, 31];

export const renderDrums = (spb, rate) => {
  const out = blank(spb, rate);
  const rand = noise(7);
  KICKS.forEach((beat) => {
    let phase = 0;
    add(out, rate, beat * spb, 0.32, (t) => {
      phase += (2 * Math.PI * (46 + 110 * Math.exp(-t * 38))) / rate;
      return 0.85 * Math.sin(phase) * Math.exp(-t * 11) * Math.min(1, t * 900);
    });
  });
  SNARES.forEach((beat) => {
    let last = 0;
    add(out, rate, beat * spb, 0.24, (t) => {
      const n = rand();
      const bright = n - last;   // 낮은 소리를 덜어 낸 잡음
      last = n;
      return 0.26 * bright * Math.exp(-t * 19) + 0.34 * Math.sin(2 * Math.PI * 188 * t) * Math.exp(-t * 26);
    });
  });
  for (let half = 0; half < BEATS * 2; half += 1) {
    let last = 0;
    const level = half % 2 ? 0.13 : 0.08;
    add(out, rate, (half / 2) * spb, 0.07, (t) => {
      const n = rand();
      const bright = n - last;
      last = n;
      return level * bright * Math.exp(-t * 62);
    });
  }
  return out;
};

export const renderBass = (spb, rate) => {
  const out = blank(spb, rate);
  ROOTS.forEach((midi, bar) => {
    [[0, 1.4], [2.5, 1.2]].forEach(([beat, beats]) => {
      const length = beats * spb;
      const w = 2 * Math.PI * hz(midi);
      add(out, rate, (bar * 4 + beat) * spb, length, (t) => (
        0.34 * (Math.sin(w * t) + 0.35 * Math.sin(2 * w * t) + 0.12 * Math.sin(3 * w * t))
        * Math.min(1, t * 120) * Math.min(1, (length - t) * 30) * Math.exp(-t * 0.9)
      ));
    });
  });
  return out;
};

export const renderKeys = (spb, rate) => {
  const out = blank(spb, rate);
  CHORDS.forEach((chord, bar) => {
    [0, 1.5].forEach((beat, hit) => {
      const length = (hit ? 2.4 : 1.4) * spb;
      chord.forEach((midi) => {
        const w = 2 * Math.PI * hz(midi);
        add(out, rate, (bar * 4 + beat) * spb, length, (t) => (
          0.085 * (Math.sin(w * t) + 0.4 * Math.sin(2 * w * t) * Math.exp(-t * 5) + 0.15 * Math.sin(4 * w * t) * Math.exp(-t * 9))
          * Math.min(1, t * 200) * Math.min(1, (length - t) * 12) * Math.exp(-t * 1.7)
        ));
      });
    });
  });
  return out;
};

/** 드럼, 베이스, 건반을 섞은 비트 네 마디 */
export const renderBeat = (spb, rate) => {
  const parts = [renderDrums(spb, rate), renderBass(spb, rate), renderKeys(spb, rate)];
  const out = blank(spb, rate);
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(parts[0][i] + parts[1][i] + parts[2][i]);
  return out;
};

/* ---------- 보컬: 모음 소리를 내는 합성 목소리 ---------- */

// [가운데 주파수, 폭, 크기] 셋. 입 모양(모음)마다 크게 울리는 높이가 다르다.
const VOWELS = {
  a: [[820, 130, 1], [1180, 150, 0.6], [2850, 260, 0.22]],
  o: [[460, 110, 1], [830, 130, 0.5], [2750, 260, 0.1]],
  e: [[430, 110, 1], [1850, 180, 0.42], [2650, 260, 0.24]],
  u: [[350, 100, 1], [700, 120, 0.35], [2600, 260, 0.07]],
};

// [박, 길이(박), 음높이(MIDI), 모음]
const MELODY = [
  [0, 0.45, 57, 'a'], [0.5, 0.45, 60, 'o'], [1, 1.2, 64, 'a'], [2.5, 0.45, 62, 'e'], [3, 0.75, 60, 'o'],
  [4, 0.45, 57, 'u'], [4.5, 0.45, 60, 'a'], [5, 1.2, 65, 'a'], [6.5, 0.45, 64, 'e'], [7, 0.75, 60, 'o'],
  [8, 0.45, 55, 'o'], [8.5, 0.45, 60, 'a'], [9, 0.9, 64, 'e'], [10, 0.45, 62, 'a'], [10.5, 0.45, 60, 'o'], [11, 0.8, 62, 'a'],
  [12, 0.45, 59, 'e'], [12.5, 0.45, 62, 'a'], [13, 1.2, 67, 'a'], [14.5, 0.4, 62, 'o'], [15, 0.8, 59, 'u'],
];

/**
 * 보컬 네 마디. spb(한 박의 길이)를 바꾸면 음높이는 그대로이고 길이만 바뀐다. 타임 스트레치한 것과 같은 결과다.
 */
export const renderVocal = (spb, rate) => {
  const out = blank(spb, rate);
  const breath = noise(23);
  const sway = noise(5);
  MELODY.forEach(([beat, beats, midi, vowel]) => {
    const f0 = hz(midi);
    const length = beats * spb;
    const partials = [];
    for (let h = 1; h * f0 < Math.min(4200, rate / 2.2); h += 1) {
      const f = h * f0;
      const shape = VOWELS[vowel].reduce((sum, [center, width, gain]) => sum + gain / (1 + ((f - center) / width) ** 2), 0);
      partials.push([h, (shape + 0.05) / h ** 0.55]);
    }
    const norm = 0.4 / Math.sqrt(partials.reduce((sum, [, a]) => sum + a * a, 0));
    const accent = (beat % 4 === 1 ? 1 : 0.78) + 0.16 * sway();   // 마디의 두 번째 박에 힘을 준다.
    const flutter = 5 + 3 * sway();
    let phase = 0;
    add(out, rate, beat * spb, length, (t) => {
      // 음을 조금 아래에서 밀어 올리며 시작하고, 길게 끌면 떨림이 붙는다.
      const slide = 1 - 0.035 * Math.exp(-t * 28);
      const vibrato = 1 + 0.009 * Math.sin(2 * Math.PI * 5.4 * t) * Math.min(1, Math.max(0, t - 0.16) * 4);
      phase += (2 * Math.PI * f0 * slide * vibrato) / rate;
      let v = 0;
      for (const [h, a] of partials) v += a * Math.sin(h * phase);
      // 자음처럼 짧은 숨소리로 시작해 부풀었다가 천천히 잦아든다.
      const left = 1 - t / length;
      const envelope = Math.min(1, t * 17) * left ** 0.55 * (0.86 + 0.14 * Math.sin(flutter * 2 * Math.PI * t + beat));
      const consonant = 0.1 * breath() * Math.exp(-t * 46);
      return accent * ((v * norm + 0.014 * breath()) * envelope + consonant);
    });
  });
  return out;
};

/** 파형 그림에 쓸 구간별 최댓값 */
export const peaksOf = (samples, count) => Array.from({ length: count }, (_, i) => {
  const from = Math.floor((i / count) * samples.length);
  const to = Math.floor(((i + 1) / count) * samples.length);
  let peak = 0;
  for (let j = from; j < to; j += 1) peak = Math.max(peak, Math.abs(samples[j]));
  return peak;
});
