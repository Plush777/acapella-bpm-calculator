// 오디오 클립의 음악 키와 카멜롯 휠. 피치 조절 창과 인스펙터가 쓴다.
//
//   키는 { tonic: 0(C)~11(B), mode: 'major' | 'minor' } 로 다룬다.
//   원본 키는 1) 사용자가 피치 조절 창에서 고른 값 2) 파일 태그에 적힌 키(key-tag.js. 만든 사람이나 DJ 프로그램이 적어 둔 값)
//   3) 파일 이름의 "Am", "F#min" 4) 소리를 분석한 추정값 순으로 쓴다. 소리 자체에는 키가 담겨 있지 않아서
//   1~3처럼 누군가 적어 둔 값이 없으면 어림할 수밖에 없다.
//
//   카멜롯 휠은 12키를 시계처럼 놓은 것이다(major는 B, minor는 A). 한 칸 옮기면 5도(+7반음) 관계라
//   이웃한 키끼리 잘 어울린다. 피치 조절의 '한 키'는 휠 한 칸이고, 소리로는 +7반음과 같은 키인 -5반음으로 옮긴다
//   (덜 어색하게 들리도록 가까운 쪽). 범위는 휠 한 바퀴(-6 ~ +6칸, -6 ~ +6반음)다.

export const MAX_STEPS = 6;

const MAJOR_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const MINOR_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];

const mod12 = (value) => ((value % 12) + 12) % 12;

/** 모든 키(카멜롯 순서: 1A, 1B, 2A, 2B …). 원본 키 고르기 목록에 쓴다. */
export const ALL_KEYS = Array.from({ length: 24 }, (_, i) => {
  const number = Math.floor(i / 2) + 1;
  const major = i % 2 === 1;
  // 카멜롯 번호에서 키로: 8B가 C major이고 한 칸마다 +7반음. A는 같은 번호 B의 나란한 단조(-3반음)다.
  const tonic = mod12(7 * (number - 8) - (major ? 0 : 3));
  return { tonic, mode: major ? 'major' : 'minor' };
});

/** 8B, 5A 같은 카멜롯 이름 */
export const camelotOf = ({ tonic, mode }) => {
  // 단조는 나란한 장조(+3반음)와 번호가 같다. C major가 8이고 +7반음마다 한 칸씩 간다.
  const majorTonic = mode === 'major' ? tonic : tonic + 3;
  return `${mod12(7 * majorTonic + 7) + 1}${mode === 'major' ? 'B' : 'A'}`;
};

/** 'C major', 'A minor' 같은 이름 */
export const keyName = ({ tonic, mode }) => `${(mode === 'major' ? MAJOR_NAMES : MINOR_NAMES)[tonic]} ${mode}`;

/** 목록에 쓰는 '8B  C major' */
export const keyLabel = (key) => `${camelotOf(key)}  ${keyName(key)}`;

export const keyValue = ({ tonic, mode }) => `${tonic}:${mode}`;

export const parseKeyValue = (value) => {
  const [tonic, mode] = String(value).split(':');
  const t = Number(tonic);
  return Number.isInteger(t) && t >= 0 && t < 12 && (mode === 'major' || mode === 'minor') ? { tonic: t, mode } : null;
};

/** 키를 semitones(반음)만큼 옮긴다. */
export const shiftKey = (key, semitones) => ({ ...key, tonic: mod12(key.tonic + Math.round(semitones)) });

/** 휠 칸 수를 반음으로. 1칸은 -5반음(+7반음과 같은 키), 2칸은 +2반음 … ±6칸은 ±6반음 */
export const stepsToSemitones = (steps) => {
  if (Math.abs(steps) === MAX_STEPS) return steps;
  const value = mod12(7 * steps);
  return value > 6 ? value - 12 : value;
};

/** 반음을 휠 칸 수로(stepsToSemitones의 반대). 7 × 7 = 49는 12로 나누면 1이 남아 7을 곱하면 된다. */
export const semitonesToSteps = (semitones) => {
  if (Math.abs(semitones) === MAX_STEPS) return semitones;
  const value = mod12(7 * semitones);
  return value > 6 ? value - 12 : value;
};

/* ---------- 원본 키 찾기 ---------- */

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * 파일 이름에서 키를 읽는다. "vocal_Am_92bpm", "F#min", "Eb major" 같은 꼴(장조, 단조 표시가 있어야 읽는다)과
 * "8A", "12B" 같은 카멜롯 이름
 */
export const keyFromName = (name) => {
  const base = String(name).replace(/\.[a-z0-9]+$/i, '');
  const match = /(?:^|[^A-Za-z])([A-G])\s?(#|♯|b|♭)?\s?(major|maj|minor|min|m)(?![A-Za-z])/.exec(base);
  if (!match) {
    const camelot = /(?:^|[^0-9A-Za-z])(1[0-2]|[1-9])([AB])(?![0-9A-Za-z])/.exec(base);
    return camelot ? ALL_KEYS[(Number(camelot[1]) - 1) * 2 + (camelot[2] === 'B' ? 1 : 0)] : null;
  }
  const accidental = { '#': 1, '♯': 1, b: -1, '♭': -1 }[match[2]] || 0;
  const mode = /^maj/i.test(match[3]) ? 'major' : 'minor';
  return { tonic: mod12(NOTE[match[1]] + accidental), mode };
};

/**
 * 파일 태그에 적힌 키 글자를 읽는다(key-tag.js). 태그는 키만 담는 칸이라 이름보다 너그럽게 읽는다.
 *   'Am', 'A minor', 'F#m', 'Ebmin', 'C'(장조), '8A'(카멜롯), '1m', '1d'(Traktor의 Open Key. 1d가 C major)
 * 'o'(키 없음)나 읽을 수 없는 값이면 null
 */
export const parseKeyText = (text) => {
  const value = String(text).replace(/\0/g, '').trim();
  const camelot = /^(1[0-2]|[1-9])\s*([AB])$/i.exec(value);
  if (camelot) return ALL_KEYS[(Number(camelot[1]) - 1) * 2 + (camelot[2].toUpperCase() === 'B' ? 1 : 0)];
  const open = /^(1[0-2]|[1-9])\s*([dm])$/i.exec(value);
  if (open) {
    // Open Key 1은 카멜롯 8이고, 번호가 같은 방향으로 한 칸씩 간다.
    const number = ((Number(open[1]) + 6) % 12) + 1;
    return ALL_KEYS[(number - 1) * 2 + (open[2].toLowerCase() === 'd' ? 1 : 0)];
  }
  const note = /^([A-Ga-g])\s*(#|♯|b|♭)?\s*(major|maj|dur|minor|min|moll|m)?$/.exec(value);
  if (!note) return null;
  const accidental = { '#': 1, '♯': 1, b: -1, '♭': -1 }[note[2]] || 0;
  const mode = !note[3] || /^(maj|dur)/i.test(note[3]) ? 'major' : 'minor';
  return { tonic: mod12(NOTE[note[1].toUpperCase()] + accidental), mode };
};

// Krumhansl-Kessler 음 분포. 그 키의 곡에서 12음이 얼마나 자주 들리는지를 나타낸다.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const FFT_SIZE = 4096;
const TARGET_RATE = 11025;     // 이 정도로 줄여서 본다. 목소리와 악기의 음은 충분히 담긴다.
const MAX_SECONDS = 180;       // 긴 소리는 앞 3분만 본다.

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
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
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
 * 소리를 분석해 키를 어림한다. 12음이 얼마나 들리는지(크로마)를 모아 장조, 단조 분포와 가장 닮은 키를 고른다.
 * 너무 짧거나 소리가 거의 없으면 null.
 * @param {AudioBuffer} buffer
 */
export const estimateKey = (buffer) => {
  const step = Math.max(1, Math.round(buffer.sampleRate / TARGET_RATE));
  const rate = buffer.sampleRate / step;
  const length = Math.floor(Math.min(buffer.length, buffer.sampleRate * MAX_SECONDS) / step);
  if (length < FFT_SIZE * 2) return null;

  // 채널을 섞고, step개씩 평균 내어 줄인다(평균이 높은 소리를 조금 걸러 준다).
  const mono = new Float32Array(length);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += 1) {
      let sum = 0;
      for (let k = 0; k < step; k += 1) sum += data[i * step + k];
      mono[i] += sum / step;
    }
  }

  // FFT 칸마다 어느 음(0~11)인지. 65Hz(C2)부터 2kHz까지만 본다.
  const classOf = new Int8Array(FFT_SIZE / 2).fill(-1);
  for (let bin = 1; bin < FFT_SIZE / 2; bin += 1) {
    const freq = (bin * rate) / FFT_SIZE;
    if (freq >= 65 && freq <= 2000) classOf[bin] = mod12(Math.round(12 * Math.log2(freq / 440)) + 9);
  }
  const window = Float32Array.from({ length: FFT_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE));

  const chroma = new Float64Array(12);
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  for (let at = 0; at + FFT_SIZE <= length; at += FFT_SIZE / 2) {
    for (let i = 0; i < FFT_SIZE; i += 1) {
      re[i] = mono[at + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let bin = 1; bin < FFT_SIZE / 2; bin += 1) {
      // 큰 소리 몇 개가 다 가져가지 않게 제곱근으로 누른다.
      if (classOf[bin] >= 0) chroma[classOf[bin]] += Math.sqrt(Math.hypot(re[bin], im[bin]));
    }
  }
  if (chroma.every((value) => value < 1e-6)) return null;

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

export const KEY_FROM = { user: '직접 고름', tag: '파일 태그', name: '파일 이름', detect: '추정값' };

/**
 * 클립의 원본 키와 피치를 조절한 뒤의 키.
 * @returns {{ source: object, key: object, from: string } | null}
 */
export const clipKey = (project, clip, source, semitones) => {
  if (!source) return null;
  // project.keys[원본 id] = { tonic, mode, from: 'user' }. 직접 고른 값은 프로젝트 파일에 남는다.
  const set = project.keys?.[source.id];
  const original = set ? { tonic: set.tonic, mode: set.mode } : source.key;
  if (!original) return null;
  return { source: original, key: shiftKey(original, semitones), from: set ? 'user' : source.keyFrom };
};
