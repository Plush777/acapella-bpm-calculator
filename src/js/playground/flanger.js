// 트랙 하나의 플랜저. 소리는 AudioWorklet 처리기(flanger-worklet.js)가 만든다.
// 처리기를 불러오는 동안(아주 잠깐)은 소리를 그대로 통과시키고, 다 불러오면 그 자리에 끼운다.
// AudioWorklet을 쓸 수 없는 환경(오래된 브라우저, 보안 주소가 아닌 곳)에서는 Web Audio 기본 노드로 만든 플랜저를 쓴다.
// 노브 값(0~1)은 amount(AudioParam)로 받는다. 오토메이션 그래프와 DJ 칸 노브가 이 값을 예약하거나 바꾼다.

import workletUrl from './flanger-worklet.js?url';

const loading = new WeakMap();   // 오디오 장치마다 처리기를 불러오는 약속(Promise<boolean>)
const loaded = new WeakMap();    // 다 불러온 결과. 바로 알아야 할 때(내보내기) 쓴다.

/** 이 오디오 장치에 플랜저 처리기를 불러온다. 쓸 수 있으면 true. 여러 번 불러도 한 번만 불러온다. */
export const loadFlanger = (context) => {
  if (!loading.has(context)) {
    const promise = context.audioWorklet
      ? context.audioWorklet.addModule(workletUrl).then(() => true, () => false)
      : Promise.resolve(false);
    loading.set(context, promise.then((ok) => {
      loaded.set(context, ok);
      return ok;
    }));
  }
  return loading.get(context);
};

/** 처리기를 쓸 수 없을 때의 플랜저: 원래 소리에 짧게 늦춘 소리를 얹고, 늦추는 시간을 천천히 흔든다. */
const nodeFlanger = (context, input, output, control) => {
  const delay = context.createDelay(0.05);
  const feedback = context.createGain();
  const wet = context.createGain();
  const lfo = context.createOscillator();
  const depth = context.createGain();
  delay.delayTime.value = 0.004;
  feedback.gain.value = 0.6;
  wet.gain.value = 0;      // control(노브 값 x 0.9)이 더해진다.
  lfo.frequency.value = 0.25;
  depth.gain.value = 0.003;
  lfo.connect(depth).connect(delay.delayTime);
  lfo.start();
  input.connect(output);
  input.connect(delay);
  delay.connect(feedback).connect(delay);
  delay.connect(wet).connect(output);
  control.connect(wet.gain);
  return () => {
    lfo.stop();
    [delay, feedback, wet, lfo, depth].forEach((node) => node.disconnect());
  };
};

export const createFlanger = (context) => {
  const input = context.createGain();
  const output = context.createGain();
  // 노브 값. 처리기에는 두 번째 입력으로 그대로, 대신 쓰는 플랜저에는 0.9를 곱해 효과음 크기로 넣는다.
  const amount = context.createConstantSource();
  amount.offset.value = 0;
  amount.start();
  input.connect(output);   // 불러오는 동안은 그대로 통과

  let node = null;
  let undoFallback = null;
  let disposed = false;
  let tempo = { bpm: 120 };
  let anchor = null;

  const attach = (ok) => {
    if (disposed || node || undoFallback) return;
    input.disconnect(output);
    if (ok) {
      node = new AudioWorkletNode(context, 'dj-flanger', {
        numberOfInputs: 2,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      input.connect(node, 0, 0);
      amount.connect(node, 0, 1);
      node.connect(output);
      node.port.postMessage(tempo);
      if (anchor) node.port.postMessage(anchor);
    } else {
      const scale = context.createGain();
      scale.gain.value = 0.9;
      amount.connect(scale);
      const undo = nodeFlanger(context, input, output, scale);
      undoFallback = () => { undo(); scale.disconnect(); };
    }
  };

  if (loaded.has(context)) attach(loaded.get(context));
  else loadFlanger(context).then(attach);

  return {
    input,
    output,
    amount: amount.offset,
    /** 템포(BPM). 몇 박에 한 번 휩쓸지 정하는 데 쓴다. */
    setTempo: (bpm) => {
      tempo = { bpm };
      node?.port.postMessage(tempo);
    },
    /** 오디오 시각 at에 재생 위치가 from(초)이 된다고 알린다. 휩쓸기를 마디 눈금에 맞춘다. */
    sync: (at, from) => {
      anchor = { type: 'anchor', at, from };
      node?.port.postMessage(anchor);
    },
    dispose: () => {
      disposed = true;
      amount.stop();
      node?.port.postMessage({ type: 'dispose' });
      undoFallback?.();
      [input, output, amount, node].forEach((n) => n?.disconnect());
    },
  };
};
