// 트랙 플러그인(Bass 부스터, 디스토션)의 소리. 트랙마다 플러그인을 넣은 순서대로 잇고(createRack), 노브 값을 처리기에 넘긴다.
// 소리는 AudioWorklet 처리기(plugin-worklet.js)가 만든다. 재생과 내보내기가 같은 처리기를 쓴다.
// AudioWorklet을 쓸 수 없는 환경(오래된 브라우저, 보안 주소가 아닌 곳)에서는 Web Audio 기본 노드로 만든 것을 대신 쓴다.
//
// 디스토션은 소리를 조금 늦춘다(latencyOf). 다른 트랙과 어긋나지 않게, 소리 엔진이 가장 많이 늦추는 트랙에 나머지 트랙을 맞춘다(rack.sync의 wait).
// 넣거나 뺄 때 크기가 달라지지 않는 것은 모노 소리에서도 지킨다(monoPart).

import workletUrl from './plugin-worklet.js?url';
import { toneHz } from './plugins.js';
import { dbToGain } from './project.js';
import { createWorkletLoader } from './worklet-loader.js';

/** 귀로 맞추는 값. 처리기에 processorOptions로 넘긴다. */
export const PLUG = {
  bass: {
    q: 0.9,                // 키우는 폭. 클수록 고른 높이 둘레만 좁게 키운다.
    bandTop: 1.5,          // 배음을 만들 저음을 고른 높이의 몇 배까지 볼지
    harmonicsFrom: 1.5,    // 만든 배음에서 고른 높이의 이 배수 아래는 깎는다(원래 저음과 겹쳐 뭉치지 않게).
    harmonicsTop: 900,     // 만든 배음에서 이 위(Hz)는 깎는다(지직거리지 않게).
    second: 0.6,           // 배음 100%에서 저음에 견준 두 배, 세 배, 네 배 높이의 크기
    third: 0.5,
    fourth: 0.25,
    release: 0.08,         // 저음의 크기를 따라 내려오는 시간(초)
  },
  distortion: {
    taps: [16, 6],         // 촘촘하게 바꾸는 필터의 길이(원래의 2배로, 다시 4배로). 길수록 정확하지만 소리가 더 늦어진다.
    beta: 8,               // 그 필터의 창 모양. 클수록 걸러 낼 소리를 더 깊이 막는다.
    bias: 0.2,             // 부드럽게: 위아래를 다르게 누르는 정도. 클수록 짝수 배음이 많아져 따뜻하게 들린다.
    knee: 0.3,             // 거칠게: 자르는 자리에서 꺾이는 폭. 0이면 자로 자른 듯 꺾인다.
    driveFrom: -6,         // 드라이브 0%와
    driveTo: 36,           // 100%에서 누르기 전에 키우는 크기(dB)
    reference: 0.25,       // 드라이브를 돌려도 이 크기의 소리는 그대로 남는다. 보통 곡이면 드라이브를 끝까지 올려도 3~5dB쯤만 커진다.
    rumbleHz: 120,         // 거칠게: 이 아래(Hz) 저음을
    rumble: 0.5,           // 이만큼 덜어 내고 자른 뒤 되살린다.
    brightHz: 1500,        // 거칠게: 이 위(Hz) 높은 소리를
    bright: 1.5,           // 드라이브 100%에서 이만큼(배율에 더하는 값) 키워 자른다.
    dcHz: 10,              // 찌그러뜨리면서 한쪽으로 쏠린 것(직류)을 이 높이 아래에서 뺀다.
  },
};

/** 디스토션이 소리를 늦추는 샘플 수. 촘촘하게 바꾸는 필터가 앞뒤 소리를 함께 보느라 드는 만큼이고, 샘플레이트와 상관없다(44.1kHz에서 0.8ms). */
const DISTORTION_LATENCY = 2 * PLUG.distortion.taps[0] + PLUG.distortion.taps[1] - 2;

/** 플러그인 목록이 소리를 늦추는 샘플 수. 꺼 둔 플러그인도 센다. 켜고 끌 때 소리가 앞뒤로 움직이지 않게 처리기가 꺼져 있어도 늦추기 때문이다. */
export const latencyOf = (plugins) => (plugins.some(({ type }) => type === 'distortion') ? DISTORTION_LATENCY : 0);

/** 가장 많이 늦추는 트랙의 샘플 수. 모든 트랙이 이만큼 늦게 나온다. 디스토션을 쓴 트랙이 없으면 0이다. */
export const longestLatency = (tracks) => Math.max(0, ...tracks.map(({ plugins }) => latencyOf(plugins)));

const loader = createWorkletLoader(workletUrl);

/** 이 오디오 장치에 플러그인 처리기를 불러온다. 내보낼 때는 줄을 만들기 전에 불러와야 한다. */
export const loadPlugins = loader.load;

/** 노브 값을 처리기가 받는 값(AudioParam)으로 */
const valuesOf = ({ type, on, params }) => {
  const shared = { on: on ? 1 : 0, output: params.output };
  if (type === 'bass') return { ...shared, gain: params.amount, freq: params.freq, harmonics: params.harmonics / 100 };
  return {
    ...shared, drive: params.drive / 100, hard: params.mode === 'hard' ? 1 : 0, tone: toneHz(params.tone), mix: params.mix / 100,
  };
};

/**
 * 디스토션이 소리를 키우는 배율(gain), 찌그러뜨리는 곡선(bend), 되돌리는 배율(back). 처리기(DistortionProcessor)와 같은 식이다.
 * 플러그인 창의 그림과 아래의 대신 쓰는 노드가 쓴다. drive는 0~1이다.
 */
export const distortionShape = (drive, isHard) => {
  const { bias, knee, driveFrom, driveTo, reference } = PLUG.distortion;
  const gain = dbToGain(driveFrom + (driveTo - driveFrom) * drive);
  const low = Math.tanh(bias);
  const soft = (u) => (Math.tanh(u + bias) - low) / (1 - low * low);
  const hard = (u) => {
    const size = Math.abs(u);
    if (size <= 1 - knee) return u;
    return Math.sign(u) * (size >= 1 + knee ? 1 : size - (size - 1 + knee) ** 2 / (4 * knee));
  };
  const loud = gain * reference;
  return { gain, bend: isHard ? hard : soft, back: reference / (isHard ? hard(loud) : Math.tanh(loud)) };
};

/* ---------- 플러그인 하나 ---------- */
//
// 플러그인 하나는 { input, output, set(처리기 값), dispose }다.

/** 처리기로 만든 플러그인 */
const workletPart = (context, type, values) => {
  const now = { ...values };
  const node = new AudioWorkletNode(context, `plug-${type}`, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    parameterData: values,
    processorOptions: type === 'distortion' ? { ...PLUG.distortion, latency: DISTORTION_LATENCY } : PLUG[type],
  });
  return {
    input: node,
    output: node,
    set: (next) => Object.entries(next).forEach(([key, value]) => {
      if (now[key] === value) return;
      now[key] = value;
      node.parameters.get(key).value = value;   // 부드럽게 옮기는 것은 처리기가 한다.
    }),
    dispose: () => {
      node.port.postMessage('dispose');
      node.disconnect();
    },
  };
};

/** 처리기로 만든 플러그인을 다 지난 모노 소리의 크기를 팬에 맞추는 것(MonoProcessor). 기본 노드는 모노를 모노로 내보내므로 필요 없다. */
const monoPart = (context) => {
  const node = new AudioWorkletNode(context, 'plug-mono', { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [2] });
  return {
    input: node,
    output: node,
    pan: node.parameters.get('pan'),
    dispose: () => {
      node.port.postMessage('dispose');
      node.disconnect();
    },
  };
};

const filterNode = (context, type, hz, q = -3.01) => {   // 저역, 고역 필터의 Q는 dB다. -3dB면 솟지 않는다.
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = hz;
  node.Q.value = q;
  return node;
};

const gainNode = (context, value) => {
  const node = context.createGain();
  node.gain.value = value;
  return node;
};

/** -range ~ range를 받아 fn대로 바꾸는 노드. 받는 소리는 range로 나눠서 넣는다. */
const shaperNode = (context, range, fn) => {
  const node = context.createWaveShaper();
  node.curve = Float32Array.from({ length: 8193 }, (_, i) => fn((i / 4096 - 1) * range));
  return node;
};

/** Bass 부스터를 기본 노드로. 배음은 저음의 절댓값으로 만들어 짝수 배음만 나온다. 처리기의 두 배 높이 배음과 크기를 맞춘다. */
const nodeBass = (context, input, output) => {
  const { q, bandTop, harmonicsFrom, harmonicsTop, second } = PLUG.bass;
  const FOLDED = 4 / (3 * Math.PI);   // 사인파의 절댓값에 든 두 배 높이 소리의 크기
  const bell = filterNode(context, 'peaking', 80, q);
  const band = [0, 1].map(() => filterNode(context, 'lowpass', 120));
  const down = gainNode(context, 0.25);
  const fold = shaperNode(context, 4, Math.abs);
  const cut = filterNode(context, 'highpass', 120);
  const top = filterNode(context, 'lowpass', harmonicsTop);
  const made = gainNode(context, 0);
  input.connect(bell).connect(output);
  input.connect(band[0]).connect(band[1]).connect(down).connect(fold).connect(cut).connect(top).connect(made).connect(output);
  return {
    nodes: [bell, ...band, down, fold, cut, top, made],
    set: ({ gain, freq, harmonics }, to) => {
      to(bell.gain, gain);
      to(bell.frequency, freq);
      band.forEach((filter) => to(filter.frequency, freq * bandTop));
      to(cut.frequency, freq * harmonicsFrom);
      to(made.gain, (harmonics * second) / FOLDED);
    },
  };
};

/** 디스토션을 기본 노드로. 촘촘하게 계산하지 않아 높은 음은 처리기보다 지저분하고, 거칠게에서 저음과 높은 소리를 따로 다루지 않는다. */
const nodeDistortion = (context, input, output) => {
  const RANGE = 8;   // 이만큼 키운 소리면 두 곡선 모두 끝에 닿는다.
  const paths = [0, 1].map((hard) => {
    const pre = gainNode(context, 0);
    const shaper = shaperNode(context, RANGE, distortionShape(0, hard).bend);
    return { hard, pre, shaper, level: gainNode(context, 0) };
  });
  const dc = filterNode(context, 'highpass', PLUG.distortion.dcHz);
  const tone = filterNode(context, 'lowpass', 18000);
  const wet = gainNode(context, 0);
  const dry = gainNode(context, 0);
  paths.forEach(({ pre, shaper, level }) => input.connect(pre).connect(shaper).connect(level).connect(dc));
  dc.connect(tone).connect(wet).connect(output);
  input.connect(dry).connect(output);
  return {
    nodes: [...paths.flatMap(({ pre, shaper, level }) => [pre, shaper, level]), dc, tone, wet, dry],
    set: ({ drive, hard: picked, tone: hz, mix }, to) => {
      paths.forEach(({ hard, pre, level }) => {
        const { gain, back } = distortionShape(drive, hard);
        to(pre.gain, gain / RANGE);
        to(level.gain, hard === picked ? back : 0);
      });
      to(tone.frequency, hz);
      to(wet.gain, mix);
      to(dry.gain, 1 - mix);
    },
  };
};

/** 기본 노드로 만든 플러그인. 켜고 끄기, 출력, 늦춤은 처리기와 같다. */
const nodePart = (context, type, values) => {
  const input = context.createGain();
  const sum = context.createGain();        // 플러그인을 지난 소리. 크기는 출력 노브
  const on = gainNode(context, 0);
  const off = gainNode(context, 1);        // 꺼 두었을 때 지나가는 원래 소리
  const output = context.createGain();
  const inner = (type === 'bass' ? nodeBass : nodeDistortion)(context, input, sum);
  sum.connect(on);
  input.connect(off);
  const wait = context.createDelay(1);
  wait.delayTime.value = latencyOf([{ type }]) / context.sampleRate;
  [on, off].forEach((node) => node.connect(wait));
  wait.connect(output);

  const apply = (next, to) => {
    inner.set(next, to);
    to(sum.gain, dbToGain(next.output));
    to(on.gain, next.on);
    to(off.gain, 1 - next.on);
  };
  apply(values, (param, value) => { param.value = value; });
  return {
    input,
    output,
    set: (next) => apply(next, (param, value) => param.setTargetAtTime(value, context.currentTime, 0.015)),
    dispose: () => [input, sum, on, off, wait, output, ...inner.nodes].forEach((node) => node.disconnect()),
  };
};

/* ---------- 트랙의 플러그인 줄 ---------- */

const WARM = 0.05;   // 새로 만든 길에 소리를 먼저 흘려 필터를 채우는 시간(초)
const SWAP = 0.03;   // 그다음 옛 길에서 새 길로 겹쳐 넘기는 시간(초)

/** 노드 하나를 플러그인과 같은 모양 { input, output, dispose }으로 */
const nodeStage = (node) => ({ input: node, output: node, dispose: () => node.disconnect() });

/**
 * 트랙 하나의 플러그인 줄: input → 플러그인들(넣은 순서) → EQ와 팬 → 다른 트랙과 맞추는 지연 → output.
 * 노브를 돌리면 값만 바꾸고, 플러그인을 넣거나 빼거나 순서를 바꾸면 길을 새로 만들어 재생 중에도 끊기지 않게 겹쳐 넘긴다.
 *
 * EQ와 팬도 길마다 따로 둔다. createTone(pan)이 만들어 준다(engine.js). pan을 주면 팬 값을 그 AudioParam에도 보낸다.
 * 처리기를 지나는 길은 늘 스테레오이고 플러그인이 없는 길은 들어온 그대로(모노일 수 있다)라서, 한 EQ와 팬에 함께 넣으면
 * 겹쳐 넘기는 동안 모노 소리가 커진다. 지연을 팬 뒤에 두는 것도 그래서다. 클립이 끝나 채널 수가 바뀌면 브라우저가 지연에 남은 끝소리를 버린다.
 */
export const createRack = (context, { input, output, createTone }) => {
  let chain = null;            // 소리가 지나는 길 { key(플러그인 순서와 지연), parts, level, dispose }
  let wanted = null;           // 마지막으로 받은 { plugins, wait }. 처리기를 다 불러오면 이대로 만든다.
  let disposed = false;
  let leaving = null;          // 새 길로 넘기는 중인 옛 길과, 다 넘기면 버리는 타이머 { old, timer }

  const build = (key, { plugins, wait }, ok) => {
    const parts = plugins.map((plugin) => (ok ? workletPart : nodePart)(context, plugin.type, valuesOf(plugin)));
    const mono = ok && parts.length ? monoPart(context) : null;
    const delay = wait ? context.createDelay(1) : null;
    if (delay) delay.delayTime.value = wait / context.sampleRate;
    const level = context.createGain();   // 길을 바꿀 때 겹쳐 넘기는 크기
    const stages = [...parts, mono, createTone(mono?.pan), delay && nodeStage(delay), nodeStage(level)].filter(Boolean);
    stages.reduce((last, stage) => {
      last.connect(stage.input);
      return stage.output;
    }, input).connect(output);
    if (mono) input.connect(mono.input, 0, 1);
    const dispose = () => {
      input.disconnect(stages[0].input);
      if (mono) input.disconnect(mono.input);
      stages.forEach((stage) => stage.dispose());
    };
    return { key, parts, level, dispose };
  };

  /** 옛 길에서 새 길로 넘긴다. 멈춰 있는 장치(내보내기도 여기 든다)에서는 소리가 나지 않으므로 바로 바꾼다. 다 넘기면 한 번 더 맞춘다. */
  const change = (next) => {
    const old = chain;
    chain = next;
    if (!old) return;
    if (context.state !== 'running') {
      old.dispose();
      return;
    }
    const now = context.currentTime;
    const at = now + WARM;
    [[old, old.level.gain.value, 0], [next, 0, 1]].forEach(([{ level }, from, to]) => {
      level.gain.cancelScheduledValues(0);
      level.gain.setValueAtTime(from, now);
      level.gain.setValueAtTime(from, at);
      level.gain.linearRampToValueAtTime(to, at + SWAP);
    });
    const timer = setTimeout(() => {
      leaving = null;
      old.dispose();
      sync(wanted.plugins, wanted.wait);
    }, (WARM + SWAP) * 1000 + 100);
    leaving = { old, timer };
  };

  const apply = (ok) => {
    if (disposed) return;
    const { plugins, wait } = wanted;
    const key = `${plugins.map(({ type }) => type).join()}/${wait}`;
    if (chain?.key === key) chain.parts.forEach((part, i) => part.set(valuesOf(plugins[i])));
    else if (!leaving) change(build(key, wanted, ok));   // 넘기는 중에 또 바뀌면(실행 취소를 꾹 누를 때) 다 넘긴 뒤에 한 번만 더 넘긴다.
  };

  /**
   * 플러그인 목록과 지연에 맞춘다. wait는 가장 많이 늦추는 트랙에 맞춰 더 늦출 샘플 수다.
   * 플러그인을 처음 쓰면 처리기를 불러오고, 그동안(아주 잠깐)은 넣기 전 소리가 그대로 난다.
   */
  const sync = (plugins, wait) => {
    wanted = { plugins, wait };
    if (plugins.length) loader.whenLoaded(context, apply);
    else apply(true);
  };
  sync([], 0);

  const dispose = () => {
    disposed = true;
    if (leaving) {
      clearTimeout(leaving.timer);
      leaving.old.dispose();
    }
    chain.dispose();
  };
  return { sync, dispose };
};
