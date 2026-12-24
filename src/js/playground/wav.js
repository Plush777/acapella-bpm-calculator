// 소리를 WAV 파일로 만든다. 비트 깊이는 16비트, 24비트(정수 PCM)와 32비트 float를 쓸 수 있다.
// 샘플레이트는 buffer의 것을 그대로 쓴다(내보낼 때 engine.renderMix가 프로젝트 설정에 맞춰 만든다).

const PCM = 1;
const IEEE_FLOAT = 3;

/** 넘치는 소리는 잘라 낸다. */
const clip = (value) => Math.max(-1, Math.min(1, value));

/**
 * WAV 파일의 머리(소리 앞에 붙는 정보). 이 뒤에 frames개의 소리를 그대로 이어 붙이면 파일이 된다.
 * DJ 플레이 모드의 녹음(play-engine.js)은 소리를 토막으로 받아 두었다가 이 머리를 붙인다.
 * @param {{ channels: number, frames: number, sampleRate: number, bitDepth: 16 | 24 | 32 }} format
 * @returns {ArrayBuffer}
 */
export const wavHeader = ({ channels, frames, sampleRate, bitDepth }) => {
  const float = bitDepth === 32;
  const bytesPerFrame = (channels * bitDepth) / 8;
  const dataSize = frames * bytesPerFrame;
  // float는 규격대로 fmt를 18바이트(cbSize 포함)로 쓰고 fact 칸(프레임 수)을 더한다.
  const fmtSize = float ? 18 : 16;
  const factSize = float ? 12 : 0;
  const headerSize = 12 + 8 + fmtSize + factSize + 8;
  const view = new DataView(new ArrayBuffer(headerSize));

  const text = (offset, value) => [...value].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  let p = 0;
  text(p, 'RIFF');
  view.setUint32(p + 4, headerSize - 8 + dataSize, true);
  text(p + 8, 'WAVE');
  p = 12;
  text(p, 'fmt ');
  view.setUint32(p + 4, fmtSize, true);
  view.setUint16(p + 8, float ? IEEE_FLOAT : PCM, true);
  view.setUint16(p + 10, channels, true);
  view.setUint32(p + 12, sampleRate, true);
  view.setUint32(p + 16, sampleRate * bytesPerFrame, true);
  view.setUint16(p + 20, bytesPerFrame, true);
  view.setUint16(p + 22, bitDepth, true);
  if (float) view.setUint16(p + 24, 0, true);   // cbSize
  p += 8 + fmtSize;
  if (float) {
    text(p, 'fact');
    view.setUint32(p + 4, 4, true);
    view.setUint32(p + 8, frames, true);
    p += factSize;
  }
  text(p, 'data');
  view.setUint32(p + 4, dataSize, true);
  return view.buffer;
};

/**
 * @param {AudioBuffer} buffer
 * @param {16 | 24 | 32} bitDepth 32는 float
 */
export const encodeWav = (buffer, bitDepth = 16) => {
  const float = bitDepth === 32;
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const header = wavHeader({ channels, frames, sampleRate: buffer.sampleRate, bitDepth });
  const view = new DataView(new ArrayBuffer(frames * channels * bytesPerSample));
  let p = 0;

  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const v = clip(data[c][i]);
      if (float) {
        view.setFloat32(p, v, true);
      } else if (bitDepth === 24) {
        const n = Math.round(v < 0 ? v * 0x800000 : v * 0x7fffff);
        view.setUint8(p, n & 0xff);
        view.setUint8(p + 1, (n >> 8) & 0xff);
        view.setUint8(p + 2, (n >> 16) & 0xff);
      } else {
        view.setInt16(p, Math.round(v < 0 ? v * 0x8000 : v * 0x7fff), true);
      }
      p += bytesPerSample;
    }
  }
  return new Blob([header, view], { type: 'audio/wav' });
};
