// 트랙 플러그인의 종류, 노브, 처음 값. 콘솔 칸(console.js), 플러그인 창(plugin-window.js), 소리(plugin-fx.js), 저장(project-file.js)이 함께 쓴다.
// 순수 함수만 둔다. 소개 영상을 찍는 스크립트가 project.js를 Node에서 불러오므로, 브라우저에만 있는 것은 여기 두지 않는다.
//
// 트랙에 넣은 플러그인(track.plugins)은 소리가 지나는 순서대로 [{ type, on, params }]이다. 한 트랙에 종류마다 하나씩만 넣으므로 type이 곧 이름표다.

const dbText = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}dB`;
const percentText = (value) => `${Math.round(value)}%`;
const hzText = (hz) => (hz < 1000 ? `${Math.round(hz)}Hz` : `${(hz / 1000).toFixed(1)}kHz`);

// 톤 노브(0~100)가 가리키는 높이(Hz). 귀는 높이를 곱셈으로 느끼므로 같은 각도마다 같은 배율로 바뀐다.
const TONE_LOW = 500;
const TONE_HIGH = 18000;
export const toneHz = (value) => TONE_LOW * (TONE_HIGH / TONE_LOW) ** (value / 100);

const OUTPUT = {
  key: 'output', label: '출력', min: -12, max: 12, step: 0.5, value: 0, text: dbText, title: '플러그인을 지난 소리의 크기',
};

/**
 * 플러그인 종류. knobs는 창에 놓는 순서의 노브(value는 처음 값, text는 값을 보여 줄 글, title은 설명)이고,
 * modes는 여럿 가운데 하나를 고르는 것(처음 것이 기본)이다.
 */
export const PLUGINS = {
  bass: {
    label: 'Bass 부스터',
    title: '저음을 키우고 배음을 더합니다',
    knobs: [
      { key: 'amount', label: '양', min: 0, max: 15, step: 0.5, value: 6, text: dbText, title: '저음을 키우는 크기' },
      { key: 'freq', label: '주파수', min: 40, max: 150, step: 1, value: 80, text: hzText, title: '가장 크게 키울 저음의 높이' },
      {
        key: 'harmonics', label: '배음', min: 0, max: 100, step: 1, value: 30, text: percentText,
        title: '저음에서 만든 배음을 더합니다. 저음을 내지 못하는 작은 스피커에서도 저음이 느껴집니다',
      },
      OUTPUT,
    ],
    modes: [],
  },
  distortion: {
    label: '디스토션',
    title: '소리를 찌그러뜨려 거칠고 힘 있게 만듭니다',
    knobs: [
      { key: 'drive', label: '드라이브', min: 0, max: 100, step: 1, value: 40, text: percentText, title: '찌그러뜨리는 세기' },
      { key: 'tone', label: '톤', min: 0, max: 100, step: 1, value: 78, text: (value) => hzText(toneHz(value)), title: '이 높이 위의 소리를 깎습니다' },
      { key: 'mix', label: '섞는 양', min: 0, max: 100, step: 1, value: 100, text: percentText, title: '원래 소리(0%)와 찌그러뜨린 소리(100%)를 섞는 비율' },
      OUTPUT,
    ],
    modes: [
      { key: 'soft', label: '부드럽게', title: '진공관 앰프처럼 둥글게 누릅니다' },
      { key: 'hard', label: '거칠게', title: '퍼즈 페달처럼 끝을 자릅니다' },
    ],
  },
};

export const PLUGIN_TYPES = Object.keys(PLUGINS);

/** 노브 값을 보여 줄 글. key는 '종류.노브'다('bass.freq'). 플러그인 노브가 아니면 null */
export const plugText = (key, value) => {
  const [type, name] = key.split('.');
  return PLUGINS[type]?.knobs.find((knob) => knob.key === name)?.text(value) ?? null;
};

/** 처음 값의 새 플러그인 */
export const createPlugin = (type) => {
  const { knobs, modes } = PLUGINS[type];
  const params = Object.fromEntries(knobs.map(({ key, value }) => [key, value]));
  return { type, on: true, params: modes.length ? { ...params, mode: modes[0].key } : params };
};

export const pluginOf = (track, type) => track?.plugins.find((plugin) => plugin.type === type) ?? null;

/** 트랙의 type 플러그인만 바꾼 목록. change는 플러그인을 받아 바꿀 값을 돌려준다. */
export const changePlugin = (track, type, change) => track.plugins
  .map((plugin) => (plugin.type === type ? { ...plugin, ...change(plugin) } : plugin));

/**
 * 파일에서 읽은 플러그인 목록을 다듬는다. 플러그인이 없던 예전 파일은 빈 목록이고, 모르는 종류와 같은 종류의 두 번째 것은 뺀다.
 * 빠진 값은 처음 값으로, 범위 밖 값은 끝 값으로 맞춘다.
 */
export const normalizePlugins = (list) => {
  const known = (Array.isArray(list) ? list : []).filter((plugin) => Object.hasOwn(PLUGINS, plugin?.type ?? ''));
  return known.filter((plugin, i) => known.findIndex(({ type }) => type === plugin.type) === i).map(({ type, on, params }) => {
    const { knobs, modes } = PLUGINS[type];
    const next = createPlugin(type);
    knobs.forEach(({ key, min, max }) => {
      if (Number.isFinite(params?.[key])) next.params[key] = Math.max(min, Math.min(max, params[key]));
    });
    if (modes.some(({ key }) => key === params?.mode)) next.params.mode = params.mode;
    return { ...next, on: on !== false };
  });
};
