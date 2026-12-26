// 스테레오 16비트 WAV를 MP3로 바꾼다. 변환은 LAME을 웹용으로 옮긴 wasm-media-encoders가 한다.
// 한 시간짜리 녹음은 600MB가 넘으므로 통째로 읽지 않고 조금씩 읽어 바꾼다.

import { createMp3Encoder } from 'wasm-media-encoders';
import { wavHeader } from './wav.js';

const STEP = 2 ** 18;      // 한 번에 읽는 프레임 수(48kHz에서 약 5초)
const FRAME_BYTES = 4;     // 왼쪽과 오른쪽이 2바이트씩
const MP3_MAX_RATE = 48000;

/** MP3는 48kHz까지만 담을 수 있다. 소리 장치나 프로젝트 설정이 그보다 높으면 나누어떨어지는 쪽으로 낮춘다. */
const mp3Rate = (sampleRate) => {
  if (sampleRate <= MP3_MAX_RATE) return undefined;
  return sampleRate % 44100 === 0 ? 44100 : MP3_MAX_RATE;
};

self.onmessage = async ({ data: { wav, sampleRate, bitrate } }) => {
  try {
    const encoder = await createMp3Encoder();
    encoder.configure({ channels: 2, sampleRate, bitrate, outputSampleRate: mp3Rate(sampleRate) });
    const head = wavHeader({ channels: 2, frames: 0, sampleRate, bitDepth: 16 }).byteLength;
    const total = (wav.size - head) / FRAME_BYTES;
    const parts = [];
    for (let at = 0; at < total; at += STEP) {
      const from = head + at * FRAME_BYTES;
      // eslint-disable-next-line no-await-in-loop
      const pcm = new Int16Array(await wav.slice(from, from + STEP * FRAME_BYTES).arrayBuffer());
      const frames = pcm.length / 2;
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      for (let i = 0; i < frames; i += 1) {
        left[i] = pcm[i * 2] / 0x8000;
        right[i] = pcm[i * 2 + 1] / 0x8000;
      }
      parts.push(encoder.encode([left, right]).slice());   // 돌려받은 것은 변환기가 다시 쓰는 자리라 베껴 둔다
      self.postMessage({ ratio: Math.min(1, (at + frames) / total) });
    }
    parts.push(encoder.finalize().slice());
    self.postMessage({ mp3: new Blob(parts, { type: 'audio/mpeg' }) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
