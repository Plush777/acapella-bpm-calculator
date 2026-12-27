// 샘플레이트 바꾸기를 워커(resample-worker.js)에 맡긴다. 내보낼 때만 쓰므로 워커는 부를 때마다 만들고 다 쓰면 닫는다.

/**
 * 소리(AudioBuffer)를 다른 샘플레이트의 소리로 바꾼다.
 * @param {number} length 만들 길이(샘플 수)
 * @returns {Promise<AudioBuffer>}
 */
export const changeRate = async (buffer, sampleRate, length) => {
  const worker = new Worker(new URL('./resample-worker.js', import.meta.url), { type: 'module' });
  try {
    const result = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = reject;
      worker.onmessageerror = reject;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
      worker.postMessage({ channels, from: buffer.sampleRate, to: sampleRate, length }, channels.map((channel) => channel.buffer));
    });
    const out = new AudioBuffer({ numberOfChannels: result.length, length, sampleRate });
    result.forEach((channel, c) => out.copyToChannel(channel, c));
    return out;
  } catch (error) {
    // 워커 파일을 받지 못했을 때는 브라우저가 오류에 글(message)을 주지 않는다. 나머지는 거의 메모리가 모자란 것이다.
    throw new Error(error.message
      ? '메모리가 모자라 내보내지 못했습니다. 다른 탭이나 앱을 닫고 다시 해 보세요.'
      : '인터넷 연결이 끊겨 내보내지 못했습니다. 연결을 확인하고 다시 해 보세요. 그래도 안 되면 저장하고 페이지를 새로 고치세요.');
  } finally {
    worker.terminate();
  }
};
