// 효과음 하나를 바로 내고, 언제든 멈출 수 있게 한다. DJ 타임라인(engine.js)과 DJ 모드(play-engine.js)의 패드가 함께 쓴다.

import { dbToGain } from './project.js';

const RELEASE = 0.02;   // 멈출 때 소리를 줄이는 빠르기(초). 뚝 끊으면 '틱' 소리가 난다.

/**
 * @param {AudioContext} context
 * @param {{ buffer: AudioBuffer, db: number }} sound 소리와, 효과음끼리 크기를 맞추는 dB(loudness.js의 padGain)
 * @param {AudioNode} output 소리를 보낼 곳
 * @param {() => void} [onEnd] 끝까지 났거나 멈췄을 때
 * @returns {() => void} 소리를 멈춘다
 */
export const startShot = (context, { buffer, db }, output, onEnd) => {
  const source = context.createBufferSource();
  const level = context.createGain();
  source.buffer = buffer;
  level.gain.value = dbToGain(db);
  source.connect(level).connect(output);
  source.onended = () => {
    level.disconnect();
    onEnd?.();
  };
  source.start();
  return () => {
    const now = context.currentTime;
    level.gain.setTargetAtTime(0, now, RELEASE);
    source.stop(now + RELEASE * 6);
  };
};
