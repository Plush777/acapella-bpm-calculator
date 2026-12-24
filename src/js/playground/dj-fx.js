// 디제잉 효과 장치(플랜저, 페이저, 에코, 리버브)와 마스터 리미터. 소리는 AudioWorklet 처리기(dj-worklet.js)가 만든다.
// 플랜저와 페이저는 트랙마다 끼워 원래 소리를 바꿔 내보내고, 에코와 리버브는 모든 트랙이 함께 쓰는 리턴이라 메아리와 울림만 낸다.
// 처리기를 불러오는 동안(아주 잠깐)은 끼우는 효과는 소리를 그대로 통과시키고 리턴은 아무것도 내지 않다가, 다 불러오면 그 자리에 끼운다.
// AudioWorklet을 쓸 수 없는 환경(오래된 브라우저, 보안 주소가 아닌 곳)에서는 Web Audio 기본 노드로 만든 효과를 대신 쓴다.
// 노브 값(0~1)은 amount(AudioParam)로 받는다. 오토메이션 그래프와 DJ 칸 노브가 이 값을 예약하거나 바꾼다.

import workletUrl from './dj-worklet.js?url';

/** 귀로 맞추는 값. 처리기에 processorOptions로 넘긴다. */
export const FX = {
  // 플랜저는 Virtual DJ Flanger(LEN 8박)를 녹음해 잰 값에 맞췄다. 노브 50%가 STR 가운데, 100%가 STR 끝과 같은 소리다.
  // 늦추는 시간이 사인 모양으로 오르내리고, 늦춘 소리는 고음을 조금 깎아 섞으면서 되먹이고, 저음까지 휘감는다.
  flanger: {
    cycleBeats: 8,       // 한 번 오르내리는 데 드는 박 수(83 BPM에서 5.8초, 100 BPM에서 4.8초)
    minDelay: 0.00005,   // 가장 짧게 늦출 때(초). 휘감기는 소리가 가장 높다(1 / 0.00005초, 약 20kHz).
    maxDelay: 0.00273,   // 가장 길게 늦출 때(초). 가장 낮다(약 370Hz).
    feedback: 0.635,     // 늦춘 소리를 지연선으로 되먹이는 양. 클수록 쇳소리처럼 울린다.
    toneHz: 8800,        // 늦춘 소리의 고음을 이 높이부터 깎는다(1차 저역 필터).
    dry: 0.71,           // 노브가 mixFullAt 위일 때 원래 소리 크기. 효과음을 더해 커지는 만큼 줄인다.
    mixFullAt: 0.5,      // 원래 소리가 이 노브 값까지 1에서 dry로 줄어든다. 효과음은 늘 원래 소리 x 노브 값의 제곱근이다.
  },
  // 페이저는 노브 50%를 Virtual DJ Phaser(SPD 8박, STR 가운데)를 녹음해 잰 값에 맞췄다.
  // Virtual DJ는 STR 가운데와 끝의 소리가 같지만, 여기서는 50% 위로 되먹임을 키우고 원래 소리를 줄여 더 세게 한다
  // (평균 크기는 거의 같고, 골은 깊게, 골 사이는 뾰족하게).
  phaser: {
    cycleBeats: 8,       // 한 번 오르내리는 데 드는 박 수(83 BPM에서 5.8초)
    stages: 6,           // 올패스 단 수. 단 둘마다 골이 하나 생긴다(골 셋).
    minHz: 276,          // 올패스 높이(90도 늦추는 높이)의 아래 끝과
    maxHz: 9200,         // 위 끝. 로그 눈금에서 오르내린다.
    flatten: 1.09,       // 두 끝에 머무는 정도. 0에 가까우면 사인 모양이고, 클수록 끝에 오래 머문다.
    mixFullAt: 0.5,      // 노브가 이 값에 이르면 Virtual DJ와 같은 소리가 된다. 0부터 여기까지는 효과음을 점점 섞는다.
    feedback: 0.52,      // 50%에서 되먹임: 마지막 단의 소리를 한 샘플 늦춰 되먹이는 크기. 클수록 골 사이가 솟는다.
    dry: 0.7,            // 50%에서 원래 소리 크기
    wet: 0.67,           // 50%에서 효과음 크기
    feedbackMax: 0.75,   // 100%에서 되먹임
    dryMax: 0.3,         // 100%에서 원래 소리 크기
    wetMax: 0.52,        // 100%에서 효과음 크기. dryMax x (1 + feedbackMax)에 가까울수록 골이 깊다.
    peakDb: 9,           // 대신 쓰는 노드는 되먹임이 없어, 100%에서 골 사이 두 자리를 피킹 필터로 이만큼(dB) 키운다.
    peakQ: 6,            // 그 피킹 필터의 Q. 클수록 좁고 뾰족하다.
  },
  echo: {
    beats: 0.5,          // 메아리 간격(박)
    feedback: 0.55,      // 메아리가 한 번 돌 때마다 남는 크기
    lowCutHz: 150,       // 되풀이될 때마다 이 아래 낮은 소리를 깎는다(점점 가늘어진다).
    highCutHz: 4500,     // 되풀이될 때마다 이 위 높은 소리를 깎는다(점점 어두워진다).
    maxSeconds: 3,       // 가장 긴 간격(가장 느린 템포 20 BPM의 반 박은 1.5초)
    glideSeconds: 0.15,  // 템포가 바뀌면 간격을 이만큼에 걸쳐 옮긴다.
  },
  // 리버브는 Virtual DJ Reverb(STR, DEC 노브 가운데)를 녹음해 잰 값에 맞췄다(YOUDJ는 리버브가 잠겨 있어 쓸 수 없었다).
  // 울림은 0.1초 뒤에 시작해 길게 남고, 꼬리는 높은 소리부터 어두워지며 거의 출렁이지 않는다.
  reverb: {
    decay: 0.863,        // 울림이 고리를 돌 때 남는 크기. 클수록 길다.
    preDelay: 0.1,       // 소리가 들어오고 울림이 시작하기까지(초)
    lowCutHz: 107,       // 울림에 넣기 전에 이 아래 낮은 소리를 조금 깎는다.
    bandwidthHz: 9500,   // 울림에 넣는 소리의 높은 쪽 한계
    dampingHz: 6300,     // 울림이 고리를 돌 때마다 이 위 높은 소리가 줄어든다(꼬리가 점점 어두워진다).
    modMs: 0.02,         // 고리 안 지연을 흔드는 폭(밀리초). 작을수록 꼬리가 출렁이지 않고 고르다.
    gain: 0.73,          // 울림 크기. 노브 50%에서 Virtual DJ STR 가운데와 같은 크기다.
  },
  // 마스터 끝의 리미터. 소리가 ceilingDb를 넘으려는 순간에만 줄이고, 넘지 않는 소리는 그대로 지나간다.
  limiter: {
    ceilingDb: 0,        // 이 크기(dBFS)를 넘지 않게 한다. 0이면 넘치지 않는 소리는 조금도 건드리지 않는다.
    lookahead: 0.006,    // 다가오는 소리를 미리 보는 시간(초). 소리가 이만큼 늦게 나온다(기본 압축기의 늦춤과 같다).
    release: 0.2,        // 줄인 크기를 되돌리는 시간(초). 짧으면 소리가 출렁이고, 길면 오래 눌린다.
  },
};

// 리버브 고리 한 바퀴의 길이(초): 두 절반의 지연과 올패스 길이를 모두 더한 값(29761Hz 기준 21589 샘플).
// 한 바퀴 돌 때 decay를 네 번 곱한다.
const TANK_SECONDS = 21589 / 29761;

/** 에코 꼬리 길이(초): 메아리가 1/1000(-60dB)로 줄어들 때까지. 내보낼 때 끝에 이만큼 더 만든다. */
export const echoTail = (bpm) => Math.min(15, (60 / bpm) * FX.echo.beats * (Math.log(0.001) / Math.log(FX.echo.feedback)));

/**
 * 리버브 꼬리 길이(초): 울림이 -60dB로 줄어들 때까지.
 * 고리 안 올패스가 소리를 조금 더 붙잡아서 실제 울림은 지연 길이로만 셈한 값보다 약 10% 길다(처리기 응답을 재서 확인).
 */
export const reverbTail = () => FX.reverb.preDelay + (1.1 * TANK_SECONDS * 60) / (-80 * Math.log10(FX.reverb.decay));

// 리버브 울림 응답의 에너지(gain 1에서 하얀 잡음을 넣었을 때 울림 크기/입력 크기의 제곱).
// 처리기 응답을 재서 얻었다(지금 FX.reverb 값, 44.1kHz와 48kHz의 가운데). 대신 쓰는 리버브의 크기를 맞출 때 쓴다.
const REVERB_ENERGY = 3.5;

const loading = new WeakMap();   // 오디오 장치마다 처리기를 불러오는 약속(Promise<boolean>)
const loaded = new WeakMap();    // 다 불러온 결과. 바로 알아야 할 때(내보내기) 쓴다.

/** 이 오디오 장치에 효과 처리기를 불러온다. 쓸 수 있으면 true. 여러 번 불러도 한 번만 불러온다. */
export const loadDjFx = (context) => {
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

/** 처리기를 이미 다 불러와 바로 쓸 수 있는지(레코드판은 기다렸다가 낼 수 없다) */
export const djFxReady = (context) => loaded.get(context) === true;

/* ---------- 처리기를 쓸 수 없을 때 대신 쓰는 효과(Web Audio 기본 노드) ---------- */

/**
 * 플랜저: 원래 소리에 짧게 늦춘 소리를 섞고, 늦추는 시간을 사인 모양으로 흔든다. 늦추는 범위, 박 수, 고음 깎기,
 * 노브에 따라 섞는 양은 처리기(FX.flanger)와 같다. 템포는 따르지만 재생 위치와는 맞추지 않는다.
 * 되먹임 고리 안의 DelayNode는 128샘플(약 2.7ms)보다 짧게 늦출 수 없어서, 되먹임 대신 두 배로 늦춘 소리를
 * feedback만큼 하나 더 섞는다(되먹임이 한 바퀴 돈 소리와 같다. 그 뒤로 더 도는 소리는 없다).
 */
const nodeFlanger = (context, input, output, amount, values) => {
  const { cycleBeats, minDelay, maxDelay, feedback, toneHz, dry: dryFull, mixFullAt } = FX.flanger;
  // -1 ~ 1을 받는 곡선. 노브 값을 처리기의 mixOf와 같은 원래 소리 크기와 효과음 크기로 바꾼다.
  const curve = (fn) => Float32Array.from({ length: 1025 }, (_, i) => fn(Math.max(0, i / 512 - 1)));
  const dryOf = (x) => 1 - (1 - dryFull) * Math.min(1, x / mixFullAt);
  const dryShape = context.createWaveShaper();
  const wetShape = context.createWaveShaper();
  dryShape.curve = curve(dryOf);
  wetShape.curve = curve((x) => dryOf(x) * Math.sqrt(x));
  const dry = context.createGain();
  const wet = context.createGain();
  dry.gain.value = 0;   // 곡선으로 바꾼 노브 값이 더해진다.
  wet.gain.value = 0;
  amount.connect(dryShape).connect(dry.gain);
  amount.connect(wetShape).connect(wet.gain);
  // 한 번, 두 번 늦춘 소리. 두 번째는 늦추는 시간과 흔드는 폭이 두 배다.
  const lfo = context.createOscillator();
  const taps = [1, 2].map((times) => {
    const delay = context.createDelay(0.05);
    const depth = context.createGain();
    const level = context.createGain();
    delay.delayTime.value = (times * (minDelay + maxDelay)) / 2;
    depth.gain.value = (times * (maxDelay - minDelay)) / 2;
    level.gain.value = times === 1 ? 1 : feedback;
    lfo.connect(depth).connect(delay.delayTime);
    return { delay, depth, level };
  });
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = toneHz;
  tone.Q.value = -3.01;   // 저역 필터의 Q는 dB다. -3dB면 솟지 않는다.
  input.connect(dry).connect(output);
  taps.forEach(({ delay, level }) => input.connect(delay).connect(level).connect(tone));
  tone.connect(wet).connect(output);
  lfo.start();
  const set = (key, value, at) => {
    if (key === 'bpm') lfo.frequency.setValueAtTime(value / 60 / cycleBeats, at);
  };
  set('bpm', values.bpm, context.currentTime);
  return {
    set,
    dispose: () => {
      lfo.stop();
      [dryShape, wetShape, dry, wet, lfo, tone, ...taps.flatMap(({ delay, depth, level }) => [delay, depth, level])]
        .forEach((node) => node.disconnect());
    },
  };
};

/**
 * 페이저: 2차 올패스 셋(1차 올패스 여섯 단과 같다)의 높이를 오르내려 골 셋을 만든다. 높이와 50%까지 섞는 양은 처리기(FX.phaser)와 같다.
 * 높이는 detune(센트)으로 움직여 로그 눈금에서 오르내리고, 두 끝에 조금 더 머물게 tanh 모양으로 누른다.
 * 템포는 따르지만 재생 위치와는 맞추지 않는다. 되먹임은 없다(되먹임 고리 안의 DelayNode는 약 2.7ms보다 짧게 늦출 수 없어
 * 골 사이가 솟는 대신 빗살 무늬가 생긴다). 그래서 50% 위로는 되먹임을 키우는 대신, 골 사이에서 소리가 겹쳐 커지는 두 자리
 * (올패스 높이의 tan 30도 배와 tan 60도 배)를 같은 detune으로 따라가는 피킹 필터로 키워 더 세게 한다.
 */
const nodePhaser = (context, input, output, amount, values) => {
  const { cycleBeats, minHz, maxHz, flatten, dry: dryFull, wet: wetFull, mixFullAt, peakDb, peakQ } = FX.phaser;
  const center = Math.sqrt(minHz * maxHz);   // 로그 눈금의 가운데
  const stages = [0, 1, 2].map(() => {
    const filter = context.createBiquadFilter();
    filter.type = 'allpass';
    filter.frequency.value = center;
    filter.Q.value = 0.5;   // 0.5이면 같은 높이의 1차 올패스 둘과 같다.
    return filter;
  });
  const peaks = [Math.PI / 6, Math.PI / 3].map((angle) => {
    const filter = context.createBiquadFilter();
    filter.type = 'peaking';
    filter.frequency.value = center * Math.tan(angle);
    filter.Q.value = peakQ;
    filter.gain.value = 0;   // 50% 위로 바꾼 노브 값 x peakDb가 더해진다.
    return filter;
  });
  // -1 ~ 1을 받는 곡선
  const curve = (fn) => Float32Array.from({ length: 1025 }, (_, i) => fn(i / 512 - 1));
  const lfo = context.createOscillator();
  const shape = context.createWaveShaper();
  const depth = context.createGain();
  shape.curve = curve((x) => Math.tanh(flatten * x) / Math.tanh(flatten));   // 휩쓸기(사인)를 tanh로 누른다.
  depth.gain.value = 600 * Math.log2(maxHz / minHz);   // 가운데에서 끝까지(센트)
  lfo.connect(shape).connect(depth);
  [...stages, ...peaks].forEach((filter) => depth.connect(filter.detune));
  lfo.start();
  // 노브 값을 둘로 나눈다: 0 ~ 50%는 섞는 양(0 → 1), 50 ~ 100%는 더 세게 하는 양(0 → 1)
  const knob = context.createWaveShaper();
  const more = context.createWaveShaper();
  knob.curve = curve((x) => Math.min(1, Math.max(0, x / mixFullAt)));
  more.curve = curve((x) => Math.min(1, Math.max(0, (x - mixFullAt) / (1 - mixFullAt))));
  const dry = context.createGain();
  const dryScale = context.createGain();
  const wet = context.createGain();
  const wetScale = context.createGain();
  const peakScale = context.createGain();
  const sum = context.createGain();
  dry.gain.value = 1;                 // 바꾼 노브 값 x (dry - 1)이 더해진다.
  dryScale.gain.value = dryFull - 1;
  wet.gain.value = 0;                 // 바꾼 노브 값 x wet이 더해진다.
  wetScale.gain.value = wetFull;
  peakScale.gain.value = peakDb;
  amount.connect(knob);
  amount.connect(more);
  knob.connect(dryScale).connect(dry.gain);
  knob.connect(wetScale).connect(wet.gain);
  more.connect(peakScale);
  peaks.forEach((filter) => peakScale.connect(filter.gain));
  input.connect(dry).connect(sum);
  stages.reduce((prev, filter) => prev.connect(filter), input).connect(wet).connect(sum);
  peaks.reduce((prev, filter) => prev.connect(filter), sum).connect(output);
  const set = (key, value, at) => {
    if (key === 'bpm') lfo.frequency.setValueAtTime(value / 60 / cycleBeats, at);
  };
  set('bpm', values.bpm, context.currentTime);
  return {
    set,
    dispose: () => {
      lfo.stop();
      [...stages, ...peaks, lfo, shape, depth, knob, more, dry, dryScale, wet, wetScale, peakScale, sum]
        .forEach((node) => node.disconnect());
    },
  };
};

/** 에코: 늦춘 소리를 되먹이고, 되풀이될 때마다 낮은 소리와 높은 소리를 깎는다. */
const nodeEcho = (context, input, output, amount, values) => {
  const { beats, feedback, lowCutHz, highCutHz, maxSeconds } = FX.echo;
  const delay = context.createDelay(maxSeconds);
  const loop = context.createGain();
  const low = context.createBiquadFilter();
  const high = context.createBiquadFilter();
  low.type = 'highpass';
  low.frequency.value = lowCutHz;
  high.type = 'lowpass';
  high.frequency.value = highCutHz;
  loop.gain.value = feedback;
  input.connect(delay).connect(low).connect(high).connect(loop).connect(delay);
  high.connect(output);
  const set = (key, value, at) => {
    if (key === 'bpm') delay.delayTime.setValueAtTime(Math.min(maxSeconds, (60 / value) * beats), at);
  };
  set('bpm', values.bpm, context.currentTime);
  return { set, dispose: () => [delay, loop, low, high].forEach((node) => node.disconnect()) };
};

/**
 * 리버브: 잡음이 점점 작아지는 울림을 좌우 따로 만들어 컨볼버로 건다.
 * 시작 늦춤, 길이, 크기, 낮은 소리와 높은 소리를 깎는 높이를 처리기(FX.reverb)에 맞춘다.
 * 처리기처럼 높은 소리가 먼저 줄어들지는 않는다.
 */
const nodeReverb = (context, input, output) => {
  const { preDelay, lowCutHz, dampingHz, gain } = FX.reverb;
  const rate = context.sampleRate;
  const start = Math.round(preDelay * rate);
  const length = Math.round(reverbTail() * rate);
  const fall = Math.log(1000) / ((length - start) / rate);   // 끝에서 1/1000(-60dB)이 되도록 1초에 줄이는 정도
  const lowA = Math.exp((-2 * Math.PI * lowCutHz) / rate);
  const highA = Math.exp((-2 * Math.PI * dampingHz) / rate);
  const impulse = context.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c += 1) {
    const data = impulse.getChannelData(c);
    let low = 0;
    let high = 0;
    let sum = 0;
    for (let i = start; i < length; i += 1) {
      let v = (Math.random() * 2 - 1) * Math.exp((-fall * (i - start)) / rate);
      low += (1 - lowA) * (v - low);
      v -= low;
      high += (1 - highA) * (v - high);
      data[i] = high;
      sum += high * high;
    }
    // 에너지를 처리기와 같게 맞춘다.
    const scale = gain * Math.sqrt(REVERB_ENERGY / sum);
    for (let i = start; i < length; i += 1) data[i] *= scale;
  }
  const convolver = context.createConvolver();
  convolver.normalize = false;   // 크기는 위에서 직접 맞췄다. buffer를 넣기 전에 꺼야 한다.
  convolver.buffer = impulse;
  input.connect(convolver).connect(output);
  return { dispose: () => convolver.disconnect() };
};

/* ---------- 효과 자리 ---------- */

/**
 * 처리기 하나를 끼우는 자리.
 * insert면 트랙에 끼우는 효과다: 노브 값(amount)을 처리기의 두 번째 입력으로 넣고, 불러오는 동안은 소리를 그대로 통과시킨다.
 * 아니면 리턴이다: 불러오는 동안은 아무것도 내지 않는다.
 * values는 처리기 AudioParam의 처음 값이다. 끼우기 전에 바꾼 값은 기억해 두었다가 끼울 때 처음 값으로 준다.
 * fallback은 처리기를 쓸 수 없을 때 대신 끼울 노드를 만들고 { set?, dispose }를 돌려준다.
 */
const createSlot = (context, { name, insert, values, options, fallback }) => {
  const input = context.createGain();
  const output = context.createGain();
  const amount = insert ? context.createConstantSource() : null;
  if (amount) {
    amount.offset.value = 0;
    amount.start();
    input.connect(output);   // 불러오는 동안은 그대로 통과
  }
  let node = null;
  let alt = null;
  let disposed = false;

  const attach = (ok) => {
    if (disposed || node || alt) return;
    if (insert) input.disconnect(output);
    if (ok) {
      node = new AudioWorkletNode(context, name, {
        numberOfInputs: insert ? 2 : 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        parameterData: values,
        processorOptions: options,
      });
      input.connect(node, 0, 0);
      amount?.connect(node, 0, 1);
      node.connect(output);
    } else {
      alt = fallback(context, input, output, amount, values);
    }
  };
  if (loaded.has(context)) attach(loaded.get(context));
  else loadDjFx(context).then(attach);

  return {
    input,
    output,
    amount: amount?.offset ?? null,
    /** 처리기 값(bpm, at, from)을 오디오 시각 at부터 value로 바꾼다. 그 뒤에 예약해 둔 값은 지운다. */
    set: (key, value, at = context.currentTime) => {
      values[key] = value;
      const param = node?.parameters.get(key);
      if (param) {
        param.cancelScheduledValues(at);
        param.setValueAtTime(value, at);
      }
      alt?.set?.(key, value, at);
    },
    dispose: () => {
      disposed = true;
      amount?.stop();
      node?.port.postMessage('dispose');
      alt?.dispose();
      [input, output, amount, node].forEach((n) => n?.disconnect());
    },
  };
};

/** 트랙에 끼우는 플랜저 */
export const createFlanger = (context) => createSlot(context, {
  name: 'dj-flanger', insert: true, values: { bpm: 120, at: 0, from: 0 }, options: FX.flanger, fallback: nodeFlanger,
});

/** 트랙에 끼우는 페이저 */
export const createPhaser = (context) => createSlot(context, {
  name: 'dj-phaser', insert: true, values: { bpm: 120, at: 0, from: 0 }, options: FX.phaser, fallback: nodePhaser,
});

/** 모든 트랙이 함께 쓰는 에코 */
export const createEcho = (context) => createSlot(context, {
  name: 'dj-echo', insert: false, values: { bpm: 120 }, options: FX.echo, fallback: nodeEcho,
});

/** 모든 트랙이 함께 쓰는 리버브 */
export const createReverb = (context) => createSlot(context, {
  name: 'dj-reverb', insert: false, values: {}, options: FX.reverb, fallback: nodeReverb,
});

/**
 * 리미터가 소리를 늦추는 샘플 수: lookahead초를 샘플 수로 바꾸고 소수점 아래를 버린다.
 * 기본 압축기(DynamicsCompressorNode)가 늦추는 6ms도 같은 방법으로 샘플 수를 정해서, 둘이 늦추는 만큼이 같다.
 */
export const limiterLatency = (sampleRate) => Math.floor(FX.limiter.lookahead * sampleRate + 1e-9);

/**
 * 마스터 끝에 끼우는 리미터(처리기 master-limiter). 소리가 FX.limiter.ceilingDb를 넘으려는 순간에만 줄인다.
 * 처리기는 다가오는 소리를 미리 보려고 소리를 latency초 늦춘다. 처리기를 불러오는 동안에도 같은 만큼 늦춰 그대로 내보내,
 * 처리기로 바뀌는 순간 소리가 앞뒤로 튀지 않게 한다.
 * AudioWorklet을 쓸 수 없으면 기본 압축기(DynamicsCompressorNode)를 리미터처럼 쓴다. 압축기도 6ms 늦게 내보내서 늦춤이 같다.
 * 다만 압축기는 넘친 소리를 완전히 막지는 못한다(넘친 크기의 1/20이 남는다).
 */
export const createLimiter = (context) => {
  const { ceilingDb, lookahead, release } = FX.limiter;
  const latency = limiterLatency(context.sampleRate) / context.sampleRate;
  const input = context.createGain();
  const output = context.createGain();
  const wait = context.createDelay(1);
  wait.delayTime.value = latency;
  input.connect(wait).connect(output);   // 불러오는 동안은 늦추기만 한다.
  let node = null;
  let worklet = false;   // AudioWorkletNode가 없는 환경도 있어 instanceof 대신 기억해 둔다.
  let disposed = false;

  const attach = (ok) => {
    if (disposed || node) return;
    input.disconnect(wait);
    wait.disconnect();
    worklet = ok;
    if (ok) {
      node = new AudioWorkletNode(context, 'master-limiter', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { ceilingDb, lookahead, release },
      });
    } else {
      node = context.createDynamicsCompressor();
      node.threshold.value = ceilingDb;   // 0dB이면 압축기가 스스로 키우는 양(makeup)도 없다.
      node.knee.value = 0;
      node.ratio.value = 20;
      node.attack.value = 0;
      node.release.value = release;
    }
    input.connect(node).connect(output);
  };
  if (loaded.has(context)) attach(loaded.get(context));
  else loadDjFx(context).then(attach);

  return {
    input,
    output,
    latency,
    dispose: () => {
      disposed = true;
      if (worklet) node.port.postMessage('dispose');
      [input, wait, node, output].forEach((n) => n?.disconnect());
    },
  };
};
