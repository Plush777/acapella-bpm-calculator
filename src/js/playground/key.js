// 오디오 클립의 음악 키와 카멜롯 휠. 피치 조절 창과 인스펙터가 쓴다.
//
//   키는 { tonic: 0(C)~11(B), mode: 'major' | 'minor' } 로 다룬다.
//   원본 키는 1) 사용자가 피치 조절 창에서 고른 값 2) 파일 태그에 적힌 키(key-tag.js. 만든 사람이나 DJ 프로그램이 적어 둔 값)
//   3) 파일 이름의 "Am", "F#min" 4) 소리를 분석한 추정값(key-detect.js) 순으로 쓴다. 소리 자체에는 키가 담겨 있지 않아서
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

/* ---------- 피치 단위(칸, 반음) ---------- */

// 피치는 카멜롯 휠 칸('한 키')으로 보이는 것이 기본이고, '반음'을 켜면 반음으로 보인다.
// 피치 조절 창, 인스펙터, 클립 위 표시가 이 설정 하나를 함께 써서 어디서 보든 숫자가 같다(+1칸이 한쪽에서 -5반음으로 보이지 않게).
// 단위는 보이는 숫자만 바꾼다. 클립에 저장하는 값(clip.pitch)과 실제 소리는 언제나 반음이다. 켠 것은 이 브라우저에 기억한다.
const UNIT_MEMORY = 'acapella-playground-transpose';
const unitListeners = new Set();
let semitoneUnit = (() => {
  try {
    return localStorage.getItem(UNIT_MEMORY) === 'semitone';
  } catch {
    return false;   // 기억을 읽지 못하면(워커 등) 칸으로 보인다.
  }
})();

/** '반음'을 켰는지 */
export const isSemitoneUnit = () => semitoneUnit;

/** '반음'을 켜거나 끈다. 바뀌면 onPitchUnit으로 둔 곳(인스펙터, 클립 표시)을 다시 그리게 한다. */
export const setSemitoneUnit = (on) => {
  if (on === semitoneUnit) return;
  semitoneUnit = on;
  try {
    localStorage.setItem(UNIT_MEMORY, on ? 'semitone' : 'camelot');
  } catch {
    // 기억하지 못하면 다음에 칸으로 열 뿐이다.
  }
  unitListeners.forEach((fn) => fn(on));
};

/** 단위가 바뀔 때 부를 함수를 둔다. */
export const onPitchUnit = (fn) => unitListeners.add(fn);

/** 반음 값을 단위에 맞는 숫자로. 칸이면 휠 칸 수(-5반음은 +1칸) */
export const toPitchUnit = (semitones, semitone = semitoneUnit) => (semitone ? semitones : semitonesToSteps(semitones));

/** 단위에 맞게 넣은 숫자를 반음으로(+1칸은 -5반음) */
export const fromPitchUnit = (value, semitone = semitoneUnit) => (semitone ? value : stepsToSemitones(value));

/** 단위 이름: '칸' 또는 '반음' */
export const pitchUnitName = (semitone = semitoneUnit) => (semitone ? '반음' : '칸');

/** '+1칸', '-5반음'처럼 단위까지 붙인 피치 글 */
export const pitchLabel = (semitones, semitone = semitoneUnit) => {
  const value = toPitchUnit(semitones, semitone);
  return `${value > 0 ? '+' : ''}${value}${pitchUnitName(semitone)}`;
};

/** '+1칸(-5반음)'처럼 지금 단위를 앞에, 다른 단위를 괄호에 적는다. 두 숫자가 달라 헷갈리지 않게 알림과 툴팁에 쓴다. */
export const pitchLabelBoth = (semitones) => `${pitchLabel(semitones)}(${pitchLabel(semitones, !semitoneUnit)})`;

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
