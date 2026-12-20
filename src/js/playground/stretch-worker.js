// 타임 스트레치와 피치 조절은 오래 걸리므로 화면이 멈추지 않게 따로 계산한다.

import { renderClipAudio } from './stretch.js';

self.onmessage = ({ data: { id, channels, ratio, pitch, sampleRate } }) => {
  const result = renderClipAudio(channels, ratio, pitch, sampleRate);
  self.postMessage({ id, channels: result }, result.map((channel) => channel.buffer));
};
