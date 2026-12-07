// 타임 스트레치는 오래 걸리므로 화면이 멈추지 않게 따로 계산한다.

import { timeStretch } from './stretch.js';

self.onmessage = ({ data: { id, channels, ratio, sampleRate } }) => {
  const result = timeStretch(channels, ratio, sampleRate);
  self.postMessage({ id, channels: result }, result.map((channel) => channel.buffer));
};
