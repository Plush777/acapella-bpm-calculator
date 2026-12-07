// 소리를 16비트 WAV 파일로 만든다.

/** 넘치는 소리는 잘라 낸다. */
const toInt16 = (value) => {
  const v = Math.max(-1, Math.min(1, value));
  return v < 0 ? v * 0x8000 : v * 0x7fff;
};

/** @param {AudioBuffer} buffer */
export const encodeWav = (buffer) => {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytesPerFrame = channels * 2;
  const dataSize = frames * bytesPerFrame;
  const view = new DataView(new ArrayBuffer(44 + dataSize));

  const text = (offset, value) => [...value].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);                               // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, dataSize, true);

  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      view.setInt16(offset, toInt16(data[c][i]), true);
      offset += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
};
