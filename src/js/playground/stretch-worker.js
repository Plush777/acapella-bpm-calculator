// 타임 스트레치와 피치 조절은 오래 걸리므로 화면이 멈추지 않게 따로 계산한다.

import { renderClipAudio } from './stretch.js';

// 약속 안에서 난 오류는 워커를 만든 쪽에 가지 않는다. 다시 던져 알린다. 그러지 않으면 끝나기를 하염없이 기다린다.
self.addEventListener('unhandledrejection', ({ reason }) => {
  throw reason;
});

self.onmessage = async ({ data: { channels, sampleRate, ...options } }) => {
  const result = await renderClipAudio(channels, sampleRate, options);
  self.postMessage(result, result.map((channel) => channel.buffer));
};
