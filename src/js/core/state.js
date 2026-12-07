// 화면 상태의 모양과 바뀌는 규칙. 상태를 고치지 않고 항상 새 객체를 돌려준다.

const METERS = [2, 3, 4, 5, 6, 7];   // 한 마디의 4분음표 수 (2/4 ~ 7/4)
const BAR_COUNTS = [4, 8, 16, 32];
const MODES = ['fit', 'raw'];
export const VOCAL_SCALES = [0.5, 1, 2];

export const initialState = Object.freeze({
  bpm: { bi: 67, bv: 73 },                     // 마지막으로 올바르게 넣은 값
  fields: { bi: '67', bv: '73', olen: '10' },  // 입력칸에 적힌 글자 그대로
  beatsPerBar: 4,
  bars: 8,
  mode: 'fit',                                 // fit = 길이 조절 후, raw = 원본
  vocalBase: 73,                               // 아카펠라 칸에 마지막으로 직접 넣은 BPM
  vocalScale: 1,                               // 그 값에 곱한 배수 (절반 0.5, 그대로 1, 2배 2)
});

export const isValidBpm = (n) => n >= 20 && n <= 400;

export const scaledBpm = (bpm, factor) => Math.round(bpm * factor * 1000) / 1000;

const withField = (state, id, value) => ({ ...state, fields: { ...state.fields, [id]: value } });

const setBpm = (state, id, text) => {
  const value = parseFloat(text);
  const next = withField(state, id, text);
  if (!isValidBpm(value)) return next;
  const withBpm = { ...next, bpm: { ...next.bpm, [id]: value } };
  // 아카펠라 BPM을 직접 고치면 그 값이 새 기준이 된다
  return id === 'bv' ? { ...withBpm, vocalBase: value, vocalScale: 1 } : withBpm;
};

/** 기준 BPM에 배수를 한 번만 곱한다. 여러 번 눌러도 누적되지 않는다. */
const setVocalScale = (state, factor) => {
  const value = scaledBpm(state.vocalBase, factor);
  if (!VOCAL_SCALES.includes(factor) || !isValidBpm(value)) return state;
  return {
    ...state,
    vocalScale: factor,
    bpm: { ...state.bpm, bv: value },
    fields: { ...state.fields, bv: String(value) },
  };
};

const handlers = {
  field: (state, { id, value }) =>
    (id in state.bpm ? setBpm(state, id, value) : withField(state, id, value)),
  meter: (state, { value }) => ({ ...state, beatsPerBar: value }),
  bars: (state, { value }) => ({ ...state, bars: value }),
  mode: (state, { value }) => ({ ...state, mode: value }),
  vocalScale: (state, { factor }) => setVocalScale(state, factor),
};

export const reducer = (state, action) => {
  const handle = handlers[action.type];
  return handle ? handle(state, action) : state;
};

/** 저장할 것만 추린다. */
export const dehydrate = ({ bpm, fields, beatsPerBar, bars, mode, vocalBase, vocalScale }) => ({
  bpm, beatsPerBar, bars, mode, vocalBase, vocalScale, fields: { olen: fields.olen },
});

/** 저장된 값을 검사해 쓸 수 있는 것만 처음 상태에 얹는다. */
export const hydrate = (saved) => {
  if (!saved || typeof saved !== 'object') return initialState;

  const base = initialState;
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const pickBpm = (id) => (isValidBpm(saved.bpm?.[id]) ? Number(saved.bpm[id]) : base.bpm[id]);

  // 기준값과 배수가 온전하면 아카펠라 BPM을 그 둘로 다시 만든다. 아니면 지금 값을 기준으로 삼는다.
  const scale = VOCAL_SCALES.includes(saved.vocalScale) ? saved.vocalScale : 1;
  const hasBase = isValidBpm(saved.vocalBase) && isValidBpm(scaledBpm(saved.vocalBase, scale));
  const vocalBase = hasBase ? Number(saved.vocalBase) : pickBpm('bv');
  const vocalScale = hasBase ? scale : 1;
  const bpm = { bi: pickBpm('bi'), bv: scaledBpm(vocalBase, vocalScale) };
  const olen = typeof saved.fields?.olen === 'string' && saved.fields.olen !== ''
    ? saved.fields.olen
    : base.fields.olen;

  return {
    bpm,
    fields: { bi: String(bpm.bi), bv: String(bpm.bv), olen },
    beatsPerBar: pick(saved.beatsPerBar, METERS, base.beatsPerBar),
    bars: pick(saved.bars, BAR_COUNTS, base.bars),
    mode: pick(saved.mode, MODES, base.mode),
    vocalBase,
    vocalScale,
  };
};
