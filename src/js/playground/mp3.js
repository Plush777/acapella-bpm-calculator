// WAV로 만든 소리를 MP3로 바꾼다. 긴 녹음은 1분 가까이 걸려서 화면이 멈추지 않게 워커(mp3-worker.js)가 한다.

/** MP3의 비트레이트(kbps). MP3가 담을 수 있는 가장 좋은 음질이다. */
export const MP3_KBPS = 320;

/**
 * @param {Blob} wav wav.js의 wavHeader로 만든 스테레오 16비트 WAV
 * @param {{ sampleRate: number, onProgress?: (ratio: number) => void }} options onProgress는 다 된 만큼(0~1)을 알려 준다
 * @returns {{ done: Promise<Blob>, cancel: () => void }} cancel하면 done은 끝나지 않는다.
 *   워커 파일을 받지 못해 실패하면 오류에 글(message)이 없다. 브라우저가 까닭을 알려 주지 않기 때문이다.
 */
export const encodeMp3 = (wav, { sampleRate, onProgress }) => {
  const worker = new Worker(new URL('./mp3-worker.js', import.meta.url), { type: 'module' });
  const done = new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.ratio !== undefined) onProgress?.(data.ratio);
      else if (data.mp3) resolve(data.mp3);
      else reject(new Error(data.error));
    };
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage({ wav, sampleRate, bitrate: MP3_KBPS });
  }).finally(() => worker.terminate());   // 변환기가 쓰던 메모리를 돌려준다
  return { done, cancel: () => worker.terminate() };
};
