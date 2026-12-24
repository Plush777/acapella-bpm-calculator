// 음량 재기는 4분짜리 곡에 0.4초쯤 걸려서, 다른 덱의 화면이 멈칫하지 않게 따로 계산한다.

import { measureLoudness } from './loudness.js';

self.onmessage = ({ data: { id, channels, sampleRate } }) => {
  self.postMessage({ id, loudness: measureLoudness(channels, sampleRate) });
};
