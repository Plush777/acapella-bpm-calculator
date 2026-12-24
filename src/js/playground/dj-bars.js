// 효과음의 파형을 막대 높이로 줄인다. 'DJ FX 종류 설정' 창(dj-kinds.js)이 줄마다 그린다.
// 기본 소리의 막대는 scripts/dj-peaks.mjs가 미리 만들어 dj-peaks.js에 적어 둔다. 창을 열 때 소리 36개를 받지 않게 하려는 것이다.
// 사용자가 넣은 파일만 창을 열 때 풀어서 만든다.

/** 한 소리의 막대 수. 창의 파형 칸(220px)에 2px 막대와 1px 틈으로 들어가는 만큼이다. */
export const BARS = 64;

/**
 * 채널마다 -1~1 값(Float32Array[])을 막대 count개의 높이(0~1)로 줄인다. 가장 큰 막대를 1로 맞춘다.
 * scripts/dj-peaks.mjs가 이 함수의 글을 그대로 Chrome에 넘겨 돌리므로, 바깥의 이름을 쓰지 않는다.
 */
export const barsOf = (channels, count) => {
  const length = channels[0].length;
  const bars = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * length) / count));
    let peak = 0;
    for (const data of channels) for (let s = from; s < to && s < length; s += 1) peak = Math.max(peak, Math.abs(data[s]));
    return peak;
  });
  const top = Math.max(...bars) || 1;
  return bars.map((v) => v / top);
};

/** 막대 높이(0~1)를 한 글자(0~9, a~z의 36단계)씩 적은 글로. dj-peaks.js에 적는 모양이다. */
export const packBars = (bars) => bars.map((v) => Math.round(v * 35).toString(36)).join('');

/** packBars의 글을 막대 높이(0~1)로 되돌린다. */
export const unpackBars = (text) => [...text].map((c) => parseInt(c, 36) / 35);
