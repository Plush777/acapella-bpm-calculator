// 늘이기 방식의 목록. 클립마다 하나를 고르고, 재생과 내보내기에 같은 소리를 쓴다.
// Cakewalk Sonar의 AudioSnap이 고르게 하는 방식들과 쓰임새를 맞췄다(docs/playground.md의 표). 그쪽 엔진은 상용이라 쓰지 않고, 이름도 우리 것을 쓴다.
//
// engine: 소리를 만드는 방법(stretch.js). spectral: 주파수로 나눠 늘이기, splice: 건너뛰어 잇기, slices: 타격마다 잘라 놓기
// options: 그 방법에 넣는 값. 시간은 초다. 값의 뜻은 각 파일에 있다.

/** 새 클립의 방식. 방식을 고르는 기능 전에 만든 클립도 이것으로 듣는다. 화음이든 목소리 하나든 지지직거리지 않는다. */
export const DEFAULT_MODE = 'standard';

export const DEFAULT_COHERENCE = 50;

const VOICE_ONSETS = { strength: 0.35, gap: 0.06 };
const BEAT_ONSETS = { strength: 0.2, gap: 0.05 };

/** 고르는 목록에 보일 순서대로다. group이 같은 것끼리 묶인다. */
export const STRETCH_MODES = {
  standard: {
    label: '표준',
    group: '여러 소리',
    about: '노래, 반주, 완성된 곡에 두루 맞습니다.',
    engine: 'spectral',
    options: { block: 0.12, interval: 0.03 },
  },
  mix: {
    label: '믹스',
    group: '여러 소리',
    about: '화음을 쌓은 아카펠라나 완성된 곡에 맞습니다. 표준보다 조금 느립니다.',
    engine: 'spectral',
    options: { block: 0.16, interval: 0.032 },
  },
  'mix-plus': {
    label: '믹스 고급',
    group: '여러 소리',
    about: '믹스에서 일관성을 올리면 목소리가 또렷하고, 낮추면 화음이 고릅니다.',
    engine: 'spectral',
    options: { block: 0.16, interval: 0.032 },
    coherence: true,
  },
  vocal: {
    label: '솔로 보컬',
    group: '하나의 소리',
    about: '한 사람이 부르는 아카펠라에 맞습니다. 목소리가 가장 또렷합니다.',
    engine: 'splice',
    options: { shortest: 0.002, longest: 0.05, fade: 0.018, drift: 0.028, hold: 0.012, tight: 0.003, onsets: VOICE_ONSETS },
  },
  solo: {
    label: '솔로',
    group: '하나의 소리',
    about: '한 음씩 연주하는 악기 하나에 맞습니다.',
    engine: 'splice',
    options: { shortest: 0.0025, longest: 0.06, fade: 0.018, drift: 0.03, hold: 0.012, tight: 0.003, onsets: VOICE_ONSETS },
  },
  bass: {
    label: '솔로 베이스',
    group: '하나의 소리',
    about: '베이스처럼 낮은 악기 하나에 맞습니다.',
    engine: 'splice',
    options: { shortest: 0.008, longest: 0.09, fade: 0.028, drift: 0.045, hold: 0.02, tight: 0.004, emphasis: 0, onsets: VOICE_ONSETS },
  },
  groove: {
    label: '그루브',
    group: '박자가 있는 소리',
    about: '랩이나 반복되는 연주처럼 박자가 또렷한 소리에 맞습니다.',
    engine: 'splice',
    options: { shortest: 0.008, longest: 0.07, fade: 0.022, drift: 0.03, hold: 0.03, tight: 0.0015, onsets: BEAT_ONSETS },
  },
  percussion: {
    label: '타악기',
    group: '박자가 있는 소리',
    about: '드럼만 있는 소리에 맞습니다. 보컬에는 맞지 않습니다.',
    engine: 'slices',
    options: { onsets: BEAT_ONSETS },
  },
};

/** 클립의 늘이기 방식. 값이 없거나 모르는 값이면 처음 방식이다. */
export const modeOf = ({ stretchMode }) => (typeof stretchMode === 'string' && Object.hasOwn(STRETCH_MODES, stretchMode) ? stretchMode : DEFAULT_MODE);

/** 클립의 음높이 일관성(0~100의 정수). 방식이 '믹스 고급'일 때만 소리에 쓴다. */
export const coherenceOf = ({ coherence }) => (Number.isFinite(coherence) ? Math.min(100, Math.max(0, Math.round(coherence))) : DEFAULT_COHERENCE);

/** 방식과 거기에 쓰는 값을 한데 적은 글. 이것이 같으면 같은 방식으로 만든 소리다. */
export const modeKey = (clip) => {
  const mode = modeOf(clip);
  return STRETCH_MODES[mode].coherence ? `${mode}|${coherenceOf(clip)}` : mode;
};

/**
 * 소리를 만드는 방법과 넣을 값. 음높이 일관성이 높을수록 조각을 짧게 나눈다. 짧으면 목소리의 결이 살고, 길면 겹친 화음이 고르다.
 * @returns {{ engine: string, options: object }}
 */
export const renderPlan = (mode, coherence) => {
  const { engine, options, coherence: adjustable } = STRETCH_MODES[mode];
  if (!adjustable) return { engine, options };
  const scale = 2 ** ((DEFAULT_COHERENCE - coherence) / 50);   // 0이면 두 배, 100이면 반
  return { engine, options: { block: options.block * scale, interval: options.interval * scale } };
};
