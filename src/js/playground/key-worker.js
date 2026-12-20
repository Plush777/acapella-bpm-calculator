// 키 감지는 3분짜리 소리에 1초쯤 걸려서, 소리를 불러올 때 화면이 멈추지 않게 따로 계산한다.

import { detectKey } from './key-detect.js';

self.onmessage = ({ data: { id, channels, sampleRate } }) => {
  self.postMessage({ id, key: detectKey(channels, sampleRate) });
};
