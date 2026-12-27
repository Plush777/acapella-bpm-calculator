// Signalsmith Stretch 묶음은 재생 장치 쪽(오디오 워클릿)에서 도는 처리기로 만들어져 있다. 우리는 틀면서 늘이지 않고 워커에서 미리 만들어 두므로,
// 워클릿에만 있는 이름들을 흉내 내 처리기를 받아 내고 그 안의 계산(wasm)만 꺼내 쓴다. 이렇게 하면 페이지 보안 규칙(CSP)도 그대로 둔다.
// 묶음은 불러오는 순간 이 이름들을 찾으므로 이 파일을 먼저 불러와야 한다(stretch-spectral.js).

let Processor = null;

globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.port = { onmessage: null, postMessage: () => {} };
  }
};
globalThis.registerProcessor = (name, made) => {
  Processor = made;
};
globalThis.sampleRate = 44100;   // 처리기가 처음 만들어질 때만 읽는다. 실제 샘플레이트는 늘일 때마다 넣는다.

/** 묶음의 계산 부분을 연다. 처리기는 준비가 끝나면 'ready'를 보낸다. */
export const openStretcher = () => new Promise((resolve) => {
  const processor = new Processor({ numberOfOutputs: 1, outputChannelCount: [1] });
  processor.port.postMessage = ([message]) => {
    if (message === 'ready') resolve(processor.wasmModule);
  };
});
