// 샘플레이트 바꾸기는 긴 곡이면 몇 초 걸리므로 화면이 멈추지 않게 따로 계산한다.

import { resample } from './resample.js';

self.onmessage = ({ data: { channels, from, to, length } }) => {
  const result = channels.map((channel) => resample(channel, from, to, length));
  self.postMessage(result, result.map((channel) => channel.buffer));
};
