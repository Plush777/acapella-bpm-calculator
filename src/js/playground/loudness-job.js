// 음량 재기를 워커(loudness-worker.js)에 맡긴다. DJ 모드의 곡(dj-songs.js)과 효과음 패드(dj.js)가 함께 쓴다.

let worker = null;
let count = 0;
const jobs = new Map();

const start = () => {
  worker = new Worker(new URL('./loudness-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    jobs.get(data.id)?.(data.loudness);
    jobs.delete(data.id);
  };
  // 재지 못해도 소리는 나야 하므로 기다리던 것을 모두 놓아주고, 다음에 새로 만든다.
  worker.onerror = () => {
    worker.terminate();
    worker = null;
    jobs.forEach((done) => done(undefined));
    jobs.clear();
  };
};

/**
 * 소리(AudioBuffer)의 음량을 잰다. 결과는 measureLoudness와 같다(무음이면 null). 재지 못하면 undefined
 * @returns {Promise<{ lufs: number, loudest: number, peak: number } | null | undefined>}
 */
export const loudnessOf = (buffer) => new Promise((resolve) => {
  if (!worker) start();
  count += 1;
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c).slice());
  jobs.set(count, resolve);
  worker.postMessage({ id: count, channels, sampleRate: buffer.sampleRate }, channels.map((channel) => channel.buffer));
});
