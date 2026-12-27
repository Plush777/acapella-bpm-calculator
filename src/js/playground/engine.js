// 소리 엔진. 트랙마다 플러그인, EQ, 팬, 볼륨을 거쳐 마스터로 모으고, 재생, 반복 구간, 메트로놈, 내보내기를 맡는다.
// 볼륨 오토메이션은 페이더 뒤의 게인에, 팬 오토메이션은 팬 노브에 더하는 값에, 클립 게인은 클립마다 붙인 게인에 그래프대로 예약한다(envelope.js).
// 클립의 페이드 인, 페이드 아웃도 클립마다 붙인 게인에 예약한다(fade.js).
// 메트로놈은 마스터를 거치지 않고 자기 채널(콘솔의 메트로놈 칸)로 바로 나간다. 그래서 내보내기에는 들어가지 않는다.
// 디제잉 효과: 필터, 플랜저, 페이저는 트랙마다 볼륨 오토메이션 뒤에 끼우고, 에코와 리버브는 트랙마다 보내는 양만 정해
// 모든 트랙이 함께 쓰는 에코, 리버브 장치(리턴)로 보낸다. 리턴은 마스터로 나가므로 내보내기에도 들어간다.
// 플랜저, 페이저, 에코, 리버브의 소리는 AudioWorklet 처리기가 만든다(dj-fx.js, dj-worklet.js).
// 효과 값은 오토메이션 그래프대로 예약하고, 퍼포먼스에서 재생 중에 돌리면 정지할 때까지 그 값으로 붙잡는다(래치).
// 레코드판을 잡으면(grab. 퍼포먼스에서 레코드판을 뺀 뒤로 지금은 부르는 화면이 없다) 예약한 소리를 멈추고 손이 돌리는 빠르기대로 곡을 읽어 낸다(turntable.js). 떼면 그 자리에서 이어 재생한다.
// 믹스의 두 덱은 여기 재생과 따로 돈다(play-engine.js). 트랙과 같은 소리가 나도록 채널(createChannel)만 함께 쓴다.
// 마스터 끝에는 리미터를 끼워 소리가 0dBFS를 넘으려는 순간에만 줄인다(재생과 내보내기 모두). 리미터는 소리를 약 6ms 늦추므로
// 메트로놈은 그만큼 늦게 치고, 내보낼 때는 그만큼 앞을 잘라 낸다.
// 플러그인 가운데 디스토션도 소리를 조금(0.8ms) 늦춘다(plugin-fx.js). 쓴 트랙이 하나라도 있으면 나머지 트랙도 그만큼 늦춰 트랙끼리 맞추고,
// 메트로놈과 내보내기에서도 리미터와 함께 셈한다.

import { dbToGain, busAudible, clamp, clipEnd, isAudible, pitchOf, projectEnd } from './project.js';
import { bpmAt, nextBeat, tempoEvents, timeOfBeat } from './tempo-map.js';
import { CLIP_GAIN, dbAt, DJ_PARAMS, isFlat, levelAt, PAN, paramOf, readPoints, scheduleEnvelope, shiftPoints, VOLUME } from './envelope.js';
import {
  createEcho, createFlanger, createLimiter, createPhaser, createReverb, djFxReady, echoTail, limiterLatency, loadDjFx, reverbTail,
} from './dj-fx.js';
import { fadeCurve, scheduleFades } from './fade.js';
import { missingFile } from './missing-file.js';
import { createRack, latencyOf, loadPlugins, longestLatency } from './plugin-fx.js';
import { changeRate } from './resample-job.js';
import { startShot } from './one-shot.js';
import { createRecord, RECORD } from './turntable.js';

const START_DELAY = 0.06;   // 재생 버튼을 누르고 실제로 소리가 나기까지 둘 여유
const LOOKAHEAD = 0.3;      // 메트로놈은 이만큼 앞까지 미리 예약한다.
const AHEAD = 0.5;          // 다음 반복은 지금 반복이 끝나기 이만큼 전에 미리 예약한다.
const FADE = 0.004;         // 클립 앞뒤의 '틱' 소리를 막는 아주 짧은 페이드
const STOP_LEAD = 0.02;     // 멈출 때 소리를 줄이기 시작하기까지(초). 소리 장치가 이미 만들고 있는 소리는 바꿀 수 없어 조금 뒤를 잡는다.
const STOP_FADE = 0.012;    // 멈출 때 소리를 줄이는 시간(초). 바로 끊으면 '틱' 소리가 난다.
const HANDOFF = 0.03;       // 재생하던 소리를 레코드판에 넘기기까지 둘 여유(초). 그동안 판이 첫 토막을 받는다.
const RESUME = 0.07;        // 판에서 손을 떼고 보통 재생이 이어받기까지(초). 그동안 판이 손 빠르기에서 제 빠르기로 돌아온다.
const MIX_MAX_RATE = 96000; // 내보낼 때 섞는 가장 높은 샘플레이트. 모든 브라우저가 만들 수 있는 것이 여기까지다.

const EQ_BANDS = {
  low: { type: 'lowshelf', frequency: 200 },
  mid: { type: 'peaking', frequency: 1000, Q: 0.8 },
  high: { type: 'highshelf', frequency: 5000 },
};

/* ---------- 채널 ---------- */

/**
 * 소리 크기를 재는 장치. read()는 왼쪽과 오른쪽의 가장 큰 값(peaks)과 두 쪽을 합친 평균 크기(average)를 준다.
 * 평균은 VU 미터가 쓴다. 사인파를 재면 그 사인파의 꼭대기 값이 나오도록 π/2를 곱한다.
 */
const createMeter = (context, node) => {
  const splitter = context.createChannelSplitter(2);
  const analysers = [0, 1].map((channel) => {
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    splitter.connect(analyser, channel);
    return analyser;
  });
  node.connect(splitter);
  const data = new Float32Array(1024);
  const read = () => {
    let sum = 0;
    const peaks = analysers.map((analyser) => {
      analyser.getFloatTimeDomainData(data);
      let peak = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = Math.abs(data[i]);
        if (value > peak) peak = value;
        sum += value;
      }
      return peak;
    });
    return { peaks, average: ((sum / (data.length * analysers.length)) * Math.PI) / 2 };
  };
  return { read };
};

/* ---------- 디제잉 효과 ---------- */

const LP_TOP = 20000;      // LP를 막 돌리기 시작한 자리의 로우패스 주파수(Hz)
const LP_BOTTOM = 120;     // LP 100의 주파수
const HP_BOTTOM = 10;      // HP를 막 돌리기 시작한 자리의 하이패스 주파수
const HP_TOP = 8000;       // HP 100의 주파수
const FILTER_Q = 3;        // 필터 끝의 울림(dB). DJ 믹서 필터처럼 조금 솟게 한다.
const FILTER_IN = 0.02;    // 필터 값이 이만큼(LP 2, HP 2) 되면 소리가 모두 그 필터를 지난다. 그 안에서는 원래 소리와 섞어 옮겨 간다.
export const LIVE_SMOOTH = 0.015;     // 손으로 돌린 값으로 옮겨 가는 시간(초). 딱딱 끊기는 소리를 막는다.
const MUTE_FADE = 0.03;    // 재생 중에 트랙을 켜고 끌 때(M, S) 소리가 커지고 작아지는 시간(초). 세 배쯤 지나면 다 옮겨 간다.

/**
 * 필터 하나와 그 옆길. 돌리지 않았으면 소리가 필터를 지나지 않고 옆길(dry)로 그대로 간다.
 * 끝이 솟는 필터라, 다 열어(20kHz) 세워 두기만 해도 18kHz가 2.6dB 커졌다.
 * turned는 효과 값(-1~1)에서 이 필터를 얼마나 돌렸는지(0~1), from과 to는 막 돌리기 시작한 자리와 다 돌린 자리의 주파수다.
 */
const createFilter = (context, type, turned, from, to) => {
  const [input, dry, wet, output] = Array.from({ length: 4 }, () => context.createGain());
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = from;
  filter.Q.value = FILTER_Q;
  wet.gain.value = 0;
  input.connect(dry).connect(output);
  input.connect(filter).connect(wet).connect(output);
  const share = (v) => Math.min(1, turned(v) / FILTER_IN);   // 필터를 지난 소리의 몫
  return {
    input,
    output,
    params: [[filter.frequency, (v) => from * (to / from) ** turned(v)], [wet.gain, share], [dry.gain, (v) => 1 - share(v)]],
    nodes: [input, dry, wet, output, filter],
  };
};

/**
 * 모든 트랙이 함께 쓰는 에코와 리버브(리턴). 트랙은 보내는 양(echo, reverb 노드의 입력)만 정한다.
 * 그래서 노브를 내려도 이미 나간 메아리와 울림은 자연스럽게 사라진다. 에코 간격은 재생하는 자리의 템포에 맞춘다(setTempo).
 */
export const createReturns = (context, destination) => {
  const echo = createEcho(context);
  const reverb = createReverb(context);
  echo.output.connect(destination);
  reverb.output.connect(destination);
  /** 오디오 시각 at부터의 템포(BPM). 그 뒤에 예약해 둔 템포는 지운다. */
  const setTempo = (value, at = context.currentTime) => echo.set('bpm', value, at);
  return { echo: echo.input, reverb: reverb.input, setTempo };
};

/**
 * 트랙 하나의 디제잉 효과 장치. input → 필터(로우패스, 하이패스) → 플랜저 → 페이저 → output, output에서 에코와 리버브로 보낸다.
 * params는 항목마다 [AudioParam, 효과 값(필터 -1~1, 나머지 0~1)을 소리 값으로 바꾸는 함수] 목록이다.
 * 플랜저와 페이저는 템포(setTempo)와 재생 위치(sync)에 맞춰 휩쓴다.
 */
const createDjChain = (context, returns) => {
  const lp = createFilter(context, 'lowpass', (v) => Math.max(0, -v), LP_TOP, LP_BOTTOM);
  const hp = createFilter(context, 'highpass', (v) => Math.max(0, v), HP_BOTTOM, HP_TOP);
  const flanger = createFlanger(context);
  const phaser = createPhaser(context);
  const { output } = phaser;
  lp.output.connect(hp.input);
  hp.output.connect(flanger.input);
  flanger.output.connect(phaser.input);

  const echoSend = context.createGain();
  const reverbSend = context.createGain();
  echoSend.gain.value = 0;
  reverbSend.gain.value = 0;
  output.connect(echoSend).connect(returns.echo);
  output.connect(reverbSend).connect(returns.reverb);

  const params = {
    filter: [...lp.params, ...hp.params],
    echo: [[echoSend.gain, (v) => v]],
    reverb: [[reverbSend.gain, (v) => v * 0.8]],
    flanger: [[flanger.amount, (v) => v]],
    phaser: [[phaser.amount, (v) => v]],
  };

  const synced = [flanger, phaser];
  /** 오디오 시각 at부터의 템포(BPM). 몇 박에 한 번 휩쓸지 정한다. 그 뒤에 예약해 둔 템포는 지운다. */
  const setTempo = (value, at = context.currentTime) => synced.forEach((fx) => fx.set('bpm', value, at));
  /** 오디오 시각 at에 재생 위치가 from(초)이 된다. 휩쓸기를 마디 눈금에 맞춘다. */
  const sync = (at, from) => synced.forEach((fx) => {
    fx.set('at', at, at);
    fx.set('from', from, at);
  });

  const dispose = () => {
    synced.forEach((fx) => fx.dispose());
    [...lp.nodes, ...hp.nodes, echoSend, reverbSend].forEach((node) => node.disconnect());
  };
  return { input: lp.input, output, params, setTempo, sync, dispose };
};

/** 항목 key의 그래프 값(눈금 값, 필터는 -100~100)을 소리에 넣을 값(-1~1, 0~1)으로 */
export const effectOf = (key, value) => {
  const { scale } = paramOf(key);
  return scale.toParam(scale.toLevel(value));
};

/**
 * 트랙 하나의 경로: 위상 → (플러그인) → EQ 3대역 → 팬(노브 + 팬 오토메이션) → 볼륨(페이더) → 볼륨 오토메이션 → (디제잉 효과)
 * plugins면 플러그인 줄을 끼운다(프로젝트의 트랙). 믹스의 덱, 마스터, 메트로놈에는 없다. 줄은 EQ와 팬까지 함께 잇는다(plugin-fx.js).
 * limit이면 끝에 리미터를 끼운다(마스터). 미터는 리미터를 거친, 실제로 나가는 소리를 잰다.
 */
export const createChannel = (context, destination, withMeter, returns = null, { limit = false, plugins = false } = {}) => {
  const input = context.createGain();
  const fader = context.createGain();
  // 오토메이션 그래프를 예약하는 곳. 그래프가 없으면 1(그대로)이다. 페이더와 곱해진다.
  const auto = context.createGain();
  // 팬 오토메이션을 예약하는 곳. 이 값(-1~1)이 노브 값(panner.pan)에 더해지고, 합이 -1~1을 넘으면 끝에서 멈춘다.
  // 노브와 따로 두어 재생 중에 노브를 돌려도 예약한 그래프가 지워지지 않는다.
  const panAuto = context.createConstantSource();
  panAuto.offset.value = 0;
  panAuto.start();

  let knobs = {};            // 마지막으로 맞춘 EQ와 팬 { eq, pan }. 나중에 만든 것에도 이 값을 준다.
  const tones = new Set();   // 소리가 지나는 EQ와 팬. 플러그인 줄을 바꾸는 동안만 옛 길과 새 길의 것 둘이고, 보통은 하나다.
  const setTone = ({ bands, pans }, set) => {
    Object.keys(EQ_BANDS).forEach((key) => set(bands[key].gain, knobs.eq?.[key] ?? 0));
    pans.forEach((param) => { param.value = knobs.pan ?? 0; });
  };
  /** EQ 3대역과 팬을 만든다. pan(AudioParam)을 주면 팬 값(노브 + 오토메이션)을 거기에도 보낸다. */
  const createTone = (pan = null) => {
    const bands = Object.fromEntries(Object.entries(EQ_BANDS).map(([key, spec]) => {
      const filter = context.createBiquadFilter();
      filter.type = spec.type;
      filter.frequency.value = spec.frequency;
      if (spec.Q) filter.Q.value = spec.Q;
      return [key, filter];
    }));
    const panner = context.createStereoPanner();
    const pans = pan ? [panner.pan, pan] : [panner.pan];
    pans.forEach((param) => panAuto.connect(param));
    bands.low.connect(bands.mid).connect(bands.high).connect(panner);
    const dispose = () => {
      tones.delete(tone);
      pans.forEach((param) => panAuto.disconnect(param));
      [...Object.values(bands), panner].forEach((node) => node.disconnect());
    };
    const tone = { input: bands.low, output: panner, bands, pans, dispose };
    tones.add(tone);
    setTone(tone, (param, value) => { param.value = value; });
    return tone;
  };

  const rack = plugins ? createRack(context, { input, output: fader, createTone }) : null;
  if (!rack) {
    const tone = createTone();
    input.connect(tone.input);
    tone.output.connect(fader);
  }
  fader.connect(auto);
  // 트랙에는 디제잉 효과를 끼운다(마스터와 메트로놈 칸에는 없다). 미터는 효과까지 거친 소리를 잰다.
  const dj = returns ? createDjChain(context, returns) : null;
  const limiter = limit ? createLimiter(context) : null;
  let out = auto;
  if (dj) {
    auto.connect(dj.input);
    out = dj.output;
  }
  if (limiter) {
    out.connect(limiter.input);
    out = limiter.output;
  }
  out.connect(destination);
  const meter = withMeter ? createMeter(context, out) : null;

  let level = null;   // 페이더가 가고 있는 크기. 부드럽게 옮기는 도중에 같은 값을 다시 정해 소리가 튀지 않게 한다.
  /**
   * audible이 false면 뮤트나 다른 트랙의 솔로 때문에 소리를 끈다.
   * smooth(초)를 주면 EQ와 볼륨을 계단 없이 옮긴다. 믹스는 손으로 돌린 것이 그대로 녹음되므로 이렇게 한다.
   */
  const apply = (track, audible = true, { smooth = 0 } = {}) => {
    const set = (param, value) => {
      if (smooth) param.setTargetAtTime(value, context.currentTime, smooth);
      else param.value = value;
    };
    input.gain.value = track.phase ? -1 : 1;
    knobs = { eq: track.eq, pan: track.pan };
    tones.forEach((tone) => setTone(tone, set));
    const next = audible ? dbToGain(track.volume) : 0;
    if (next !== level) set(fader.gain, next);
    level = next;
  };

  const dispose = () => {
    rack?.dispose();   // input과 panAuto에서 자기 길을 하나씩 떼므로 그 둘보다 먼저 버린다.
    input.disconnect();
    fader.disconnect();
    auto.disconnect();
    panAuto.stop();
    panAuto.disconnect();
    dj?.dispose();
    limiter?.dispose();
  };

  // latched: 퍼포먼스에서 재생 중에 돌려 붙잡아 둔 항목 { 항목: 그래프 값 }. 이 항목은 그래프를 예약하지 않는다.
  // delay: 이 채널이 소리를 늦추는 시간(초, 리미터)
  return {
    input, output: out, auto, panAuto, apply, dispose, meter, rack, dj: dj?.params ?? null, fx: dj, latched: new Map(), delay: limiter?.latency ?? 0,
  };
};

/** 오디오 시각 at부터의 예약을 지운다. 그때까지는 예약한 대로 움직인다(지원하지 않는 브라우저는 옮기던 값이 조금 일찍 멈춘다). */
const cutParam = (param, at) => {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at);
  else param.cancelScheduledValues(at);
};

/** 예약해 둔 것을 지우고 오디오 시각 at부터 value로 둔다. at이 지금보다 뒤면 그때까지는 예약한 대로 움직인다. */
const resetParam = (param, value, at, now) => {
  if (at > now) cutParam(param, at);
  else param.cancelScheduledValues(0);
  param.setValueAtTime(value, at);
};

/* ---------- 클립 예약 ---------- */

/**
 * 한 소리를 잘라 나란히 둔 조각들 가운데, 끝이 다음 조각으로 곧바로 이어지는 클립의 id(Set).
 * 이런 자리에서 앞 조각을 다 줄이고 나서 뒤 조각을 키우면, 자르기만 했는데도 소리가 8dB쯤 푹 꺼졌다 돌아온다.
 */
const findJoined = (clips) => {
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const groups = new Map();
  clips.forEach((clip) => {
    const key = [clip.trackId, clip.sourceId, clip.ratio, pitchOf(clip)].join();
    if (groups.has(key)) groups.get(key).push(clip);
    else groups.set(key, [clip]);
  });
  const joined = new Set();
  groups.forEach((list) => {
    list.sort((a, b) => a.start - b.start);
    list.forEach((clip, i) => {
      const end = clipEnd(clip);
      for (let k = i + 1; k < list.length && list[k].start < end + 1e-6; k += 1) {
        if (near(list[k].start, end) && near(list[k].offset, clip.offset + clip.length)) joined.add(clip.id);
      }
    });
  });
  return joined;
};

/**
 * 재생 구간(pass) 안에 들어오는 클립 부분을 예약한다.
 * pass는 { at: 소리가 나는 오디오 시각, from, to: 프로젝트 위치 } 이다. joined는 다음 조각으로 이어지는 클립들(findJoined)이다.
 * 예약한 소리 { source, envelope(앞뒤 페이드), when, end(오디오 시각) }를 돌려준다. 낼 소리가 없으면 null이다.
 */
const scheduleClip = (context, { clip, buffer, ready }, destination, pass, joined) => {
  const s = Math.max(pass.from, clip.start);
  const e = Math.min(pass.to, clipEnd(clip));
  if (e - s < 0.001) return null;

  // 샘플에 딱 맞춰 시작하고 끝낸다. 샘플 사이에서 시작하면 브라우저가 이웃한 두 샘플의 가운데를 이어 읽어서, 15kHz가 4dB 넘게 작아진다.
  // 소리 안의 자리는 시작 시각과의 차이를 맞춰 정한다. 그래야 잘라 나란히 둔 조각들이 자른 자리에서 샘플 하나도 어긋나지 않는다.
  const { sampleRate } = context;
  const frameAt = (time) => Math.round((pass.at + (time - pass.from)) * sampleRate);
  const lag = Math.round((clip.offset - clip.start + pass.from - pass.at) * sampleRate);
  const when = frameAt(s) / sampleRate;
  const end = frameAt(e) / sampleRate;
  const into = (frameAt(s) + lag) / sampleRate;   // 늘인 소리 안에서의 위치
  const source = context.createBufferSource();
  source.buffer = buffer;

  // 늘인 소리가 아직 없으면 원본을 빠르기만 바꿔 임시로 들려준다. 음높이가 조금 달라진다.
  const rate = ready ? 1 : 1 / clip.ratio;
  source.playbackRate.value = rate;
  const offset = Math.max(0, into * rate);   // 0보다 작으면 start()가 오류를 내서 다른 클립까지 소리가 나지 않는다.
  if (offset >= buffer.duration) return null;

  const envelope = context.createGain();
  const fade = Math.min(FADE, (end - when) / 2);
  // 다음 조각으로 이어지면 끝난 뒤에도 조금 더 내면서 줄인다. 그동안 다음 조각의 같은 소리가 커지므로, 둘을 더하면 자르지 않은 것과 같다.
  const goesOn = joined.has(clip.id) && clipEnd(clip) + 2 * FADE < pass.to;
  const last = goesOn ? end + fade : end;
  envelope.gain.value = 0;   // 처음 값은 1이라, 그대로 두면 페이드보다 한 샘플 먼저 나온 소리가 '틱' 하고 샌다.
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(1, when + fade);
  envelope.gain.setValueAtTime(1, last - fade);
  envelope.gain.linearRampToValueAtTime(0, last);

  // 클립 게인 그래프. 점의 시간은 클립 소리 기준이라 프로젝트 시간으로 옮겨서 예약한다.
  let out = envelope;
  if (!isFlat(clip.gain)) {
    const gain = context.createGain();
    scheduleEnvelope(gain.gain, shiftPoints(clip.gain, clip.start - clip.offset), CLIP_GAIN, { at: when, from: s, to: e });
    out = envelope.connect(gain);
  }

  // 페이드 인, 페이드 아웃. 앞뒤의 짧은 페이드(envelope)와 따로 두어, 나던 소리를 새 예약으로 넘길 때(passOn) 서로 섞이지 않는다.
  if (fadeCurve(clip)) {
    const fades = context.createGain();
    scheduleFades(fades.gain, clip, { at: when, from: s, to: e });
    out = out.connect(fades);
  }

  source.connect(envelope);
  out.connect(destination);
  source.start(when, offset);
  source.stop(last);
  return { source, envelope, when, end: last };
};

/** 나고 있는 소리(scheduleClip의 값)를 오디오 시각 at부터 length초 동안 줄여 끝낸다. */
const fadeSound = ({ source, envelope, when, end }, at, length) => {
  // 줄이기는 바로 앞 예약에서부터 곧게 이어지므로, at의 크기를 적어 두고 거기서부터 줄인다.
  cutParam(envelope.gain, at);
  envelope.gain.setValueAtTime(clamp(Math.min((at - when) / FADE, (end - at) / FADE), 0, 1), at);
  envelope.gain.linearRampToValueAtTime(0, at + length);
  source.stop(at + length);
};

/* ---------- 내보내기의 마무리 ---------- */

/** 소리에서 from번째 샘플부터 length개만 남긴다. */
const cut = (buffer, from, length) => {
  const { numberOfChannels, sampleRate } = buffer;
  const out = new AudioBuffer({ numberOfChannels, length, sampleRate });
  for (let c = 0; c < numberOfChannels; c += 1) out.copyToChannel(buffer.getChannelData(c).subarray(from, from + length), c);
  return out;
};

/**
 * 내보낼 장치 offline에 소리 처리기를 불러온다. 처리기 파일을 받지 못했으면(인터넷이 끊겼을 때) 비슷한 효과로 대신하지 않고 그만둔다.
 * 대신하면 효과가 들을 때와 다르고, 효과가 없어도 리미터를 대신하는 압축기가 맨 앞 0.15초를 작게 낸다.
 */
const loadForExport = async (offline, plugins = false) => {
  const loaded = await Promise.all([loadDjFx(offline), !plugins || loadPlugins(offline)]);
  if (offline.audioWorklet && loaded.includes(false)) {
    throw new Error(missingFile('내보내는'));
  }
};

/** 다 섞은 소리를 마스터 리미터에 통과시킨다. */
const limitWhole = async (buffer) => {
  const { numberOfChannels, length, sampleRate } = buffer;
  const latency = limiterLatency(sampleRate);
  const offline = new OfflineAudioContext(numberOfChannels, length + latency, sampleRate);
  await loadForExport(offline);
  const limiter = createLimiter(offline);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(limiter.input);
  limiter.output.connect(offline.destination);
  source.start();
  return cut(await offline.startRendering(), latency, length);
};

/* ---------- 메트로놈 소리 ---------- */

const click = (context, destination, when, downbeat) => {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.frequency.value = downbeat ? 1500 : 1000;
  envelope.gain.setValueAtTime(downbeat ? 0.5 : 0.3, when);
  envelope.gain.exponentialRampToValueAtTime(0.0008, when + 0.05);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(when);
  oscillator.stop(when + 0.06);
  return oscillator;
};

/* ---------- 엔진 ---------- */

export const createEngine = ({ getProject, library }) => {
  let context = null;
  let master = null;
  let metronome = null;   // 메트로놈 채널
  let returns = null;     // 모든 트랙이 함께 쓰는 에코, 리버브
  let trackDelay = 0;     // 플러그인 때문에 모든 트랙이 함께 늦게 나오는 시간(초). 디스토션을 쓴 트랙이 없으면 0
  const channels = new Map();
  let transport = null;   // 재생 중일 때만 있다. { passes: 재생 구간, sounds: 예약한 소리(Set) }
  let held = null;        // 레코드판을 손으로 잡고 있는 동안 { record(소리, 처리기를 쓸 수 없으면 null), at(손이 둔 자리), shown }
  let fading = null;      // 정지 중에 판에서 손을 뗀 직후, 소리가 잦아드는 동안 { record, until(오디오 시각) }
  let restAt = 0;         // 마지막으로 멈춘 자리(초). 멈춰 있는 동안 남은 메아리가 그 자리의 템포를 따른다.
  let heldBpm = null;     // 멈추거나 판을 잡아 세워 둔 템포(holdTempo)

  const ensureContext = () => {
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      context = new Context({ latencyHint: 'interactive' });
      master = createChannel(context, context.destination, true, null, { limit: true });
      metronome = createChannel(context, context.destination, true);
      // 효과 처리기를 미리 불러 둔다. 다 불러오기 전에 만든 효과 장치에도 다 불러오면 처리기가 끼워진다.
      loadDjFx(context);
      returns = createReturns(context, master.input);
      // 아이폰 무음 스위치가 켜져 있어도 들리게 한다.
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    }
    if (context.state === 'suspended') context.resume();
    return context;
  };

  /** 트랙의 오디오 경로를 만든다. */
  const addChannel = (track) => {
    const channel = createChannel(context, master.input, true, returns, { plugins: true });
    // 'DJ 효과음' 트랙에 놓인 클립은 문(clipGate)을 하나 더 지난다. 누르는 패드 소리도 이 트랙으로 나므로, 다른 트랙을 솔로하거나
    // 이 트랙을 뮤트해도 트랙은 열어 두고 놓인 클립만 막는다. 그래야 한 트랙만 솔로해 듣는 동안에도 누른 패드가 들린다.
    if (track.djPads) {
      channel.clipGate = context.createGain();
      channel.clipGate.connect(channel.input);
    }
    channels.set(track.id, channel);
  };

  /** 트랙의 클립 소리를 넣을 곳 */
  const clipInput = (channel) => channel.clipGate ?? channel.input;

  /** 프로젝트의 트랙과 오디오 경로를 맞춘다. 플러그인, 볼륨, 팬, EQ도 여기서 반영한다. 재생 중에 켜지거나 꺼진 트랙은 부드럽게 옮긴다. */
  const syncMix = () => {
    if (!context) return;
    const project = getProject();
    const ids = new Set(project.tracks.map((track) => track.id));
    [...channels.keys()].forEach((id) => {
      if (!ids.has(id)) {
        const channel = channels.get(id);
        channels.delete(id);
        // 방금 멈춘 소리가 잦아들 틈을 준다. 재생하다가 다른 프로젝트 탭으로 가면 트랙이 모두 바뀐다.
        setTimeout(channel.dispose, (STOP_LEAD + STOP_FADE) * 1000 * 3);
      }
    });
    const latency = longestLatency(project.tracks);
    trackDelay = latency / context.sampleRate;
    const added = project.tracks.filter((track) => !channels.has(track.id));
    project.tracks.forEach((track) => {
      if (!channels.has(track.id)) addChannel(track);
      const channel = channels.get(track.id);
      channel.rack.sync(track.plugins, latency - latencyOf(track.plugins));
      const heard = isAudible(project, track);
      const smooth = transport && heard !== channel.heard ? MUTE_FADE : 0;
      if (channel.clipGate) {
        channel.apply(track);
        if (smooth) channel.clipGate.gain.setTargetAtTime(heard ? 1 : 0, context.currentTime, smooth);
        else if (heard !== channel.heard) channel.clipGate.gain.setValueAtTime(heard ? 1 : 0, context.currentTime);
      } else channel.apply(track, heard, { smooth });
      channel.heard = heard;
    });
    master.apply(project.master, busAudible(project, 'master'));
    metronome.apply(project.metronomeBus ?? { volume: 0 }, busAudible(project, 'metronome'));
    // 재생 중에는 재생 구간을 예약할 때 템포도 함께 예약한다(schedulePass). 재생 중에 생긴 트랙만 여기서 따라잡는다.
    if (!transport) holdTempo(held?.at ?? restAt);
    else if (added.length && !held) {
      const list = added.map(({ id }) => channels.get(id));
      transport.passes.forEach((pass) => setTempos(list, tempoEvents(project, pass)));
    }
  };

  /* ----- 템포: 에코 간격과 휩쓸기 효과(플랜저, 페이저)의 빠르기 ----- */

  /** 채널들의 휩쓸기 빠르기와 자리를 events(tempo-map.js의 tempoEvents)대로 예약한다. */
  const setTempos = (list, events) => events.forEach(({ at, bpm, from }) => list.forEach(({ fx }) => {
    fx?.setTempo(bpm, at);
    fx?.sync(at, from);
  }));

  /** 재생 구간의 템포를 예약한다. 구간마다 템포가 다르면 바뀌는 순간마다 에코 간격과 휩쓸기 빠르기도 바뀐다. */
  const scheduleTempo = (project, pass) => {
    const events = tempoEvents(project, pass);
    events.forEach(({ at, bpm }) => returns.setTempo(bpm, at));
    setTempos([...channels.values()], events);
  };

  /** 지금부터 프로젝트 위치 at(초)의 템포로 두고, 예약해 둔 템포는 지운다. 멈추거나 레코드판을 잡아 시간이 곧게 흐르지 않을 때 쓴다. */
  const holdTempo = (at) => {
    const project = getProject();
    heldBpm = bpmAt(project, at);
    scheduleTempo(project, { at: context.currentTime, from: at, to: at + 1e-3 });
  };

  /* ----- 재생 ----- */

  /**
   * 트랙 하나의 오토메이션 그래프(볼륨, 팬, 디제잉 효과)를 예약한다.
   * 붙잡아 둔 항목(channel.latched)은 그래프 대신 그 값을 그대로 둔다.
   */
  const scheduleTrack = (channel, track, pass) => {
    scheduleEnvelope(channel.auto.gain, readPoints(track, 'volume'), VOLUME, pass);
    scheduleEnvelope(channel.panAuto.offset, readPoints(track, 'pan'), PAN, pass);
    if (!channel.dj) return;
    DJ_PARAMS.forEach(({ key, scale }) => {
      if (channel.latched.has(key)) return;
      const points = readPoints(track, key);
      channel.dj[key].forEach(([param, map]) => {
        scheduleEnvelope(param, points, { ...scale, toParam: (level) => map(scale.toParam(level)) }, pass);
      });
    });
  };

  /** 트랙마다 오토메이션 그래프를 이 재생 구간에 예약한다. */
  const scheduleAutomation = (project, pass) => {
    project.tracks.forEach((track) => {
      const channel = channels.get(track.id);
      if (channel) scheduleTrack(channel, track, pass);
    });
  };

  /**
   * 예약해 둔 오토메이션을 모두 지우고 오디오 시각 at(없으면 지금)부터 없는 것으로 둔다. 다른 위치에서 다시 재생하거나 멈출 때.
   * 효과는 끄되, 붙잡아 둔 항목은 그 값으로 둔다(멈출 때는 stop이 먼저 붙잡은 것을 푼다).
   */
  const clearAutomation = (at = 0) => {
    if (!context) return;
    const now = context.currentTime;
    const time = Math.max(now, at);
    channels.forEach((channel) => {
      resetParam(channel.auto.gain, 1, time, now);
      resetParam(channel.panAuto.offset, 0, time, now);
      Object.entries(channel.dj ?? {}).forEach(([key, params]) => {
        const value = effectOf(key, channel.latched.get(key) ?? 0);
        params.forEach(([param, map]) => resetParam(param, map(value), time, now));
      });
    });
  };

  /**
   * 퍼포먼스에서 돌린 값(그래프 값, 필터는 -100~100)을 바로 들려주고, 정지할 때까지 그 값으로 붙잡는다.
   * 붙잡는 동안에는 그 항목의 그래프를 읽지 않는다. 재생 중이 아니면 아무것도 하지 않는다.
   */
  const latch = (trackId, key, value) => {
    const channel = channels.get(trackId);
    if (!transport || !channel?.dj?.[key]) return;
    channel.latched.set(key, value);
    const now = context.currentTime;
    channel.dj[key].forEach(([param, map]) => {
      // 예약해 둔 그래프를 지금 값에서 멈추고(지원하지 않는 브라우저는 지우고) 새 값으로 부드럽게 옮긴다.
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else param.cancelScheduledValues(now);
      param.setTargetAtTime(map(effectOf(key, value)), now, LIVE_SMOOTH);
    });
  };

  /** 붙잡아 둔 값. 없으면 null */
  const latchedValue = (trackId, key) => channels.get(trackId)?.latched.get(key) ?? null;

  /**
   * 효과음(DJ 패드) sound { buffer, db(크기 맞추기) }를 바로 내고, 멈추는 함수를 돌려준다.
   * trackId 트랙('DJ 효과음')이 있으면 그 트랙(페이더, 효과)을 거치고, 없으면 마스터로 보낸다. onEnd는 소리가 끝나거나 멈췄을 때 부른다.
   */
  const playOneShot = (sound, trackId = null, onEnd = undefined) => {
    ensureContext();
    syncMix();
    return startShot(context, sound, channels.get(trackId)?.input ?? master.input, onEnd);
  };

  const schedulePass = (pass) => {
    const project = getProject();
    pass.beat = nextBeat(project, pass.from);   // 먼저 정한다. 아래에서 오류가 나도 메트로놈 예약(scheduleClicks)이 셀 박은 있어야 한다.
    // 다 난 소리는 잊는다. 오래 반복해도 목록이 늘지 않게 한다.
    transport.sounds.forEach((sound) => { if (sound.end < context.currentTime) transport.sounds.delete(sound); });
    scheduleAutomation(project, pass);
    // 플랜저와 페이저의 휩쓸기도 이 재생 구간의 위치에 맞춘다. 반복할 때마다 같은 자리에서 같은 소리가 난다.
    scheduleTempo(project, pass);
    const joined = findJoined(project.clips);
    project.clips.forEach((clip) => {
      // 안 들릴 트랙도 예약하고 소리 크기로 막는다(syncMix). 그래야 재생 중에 M, S를 바꿔도 소리를 끊고 다시 예약하지 않는다.
      const channel = channels.get(clip.trackId);
      const audio = library.bufferFor(clip);
      if (!channel || !audio) return;
      const sound = scheduleClip(context, { clip, ...audio }, clipInput(channel), pass, joined);
      if (sound) transport.sounds.add(sound);
    });
  };

  const scheduleClicks = (pass, until) => {
    const project = getProject();
    const late = trackDelay + master.delay;   // 플러그인과 마스터 리미터가 음악을 늦추는 만큼 늦게 쳐서 박을 맞춘다.
    for (;;) {
      const time = timeOfBeat(project, pass.beat);
      const when = pass.at + (time - pass.from);
      if (time >= pass.to || when > until) return;
      if (project.metronome && when >= context.currentTime - 0.005) {
        // 정지하거나 레코드판을 잡으면 미리 예약한 박도 함께 멈춘다.
        const source = click(context, metronome.input, when + late, pass.beat % project.beatsPerBar === 0);
        transport.sounds.add({ source, envelope: null, when, end: when + late + 0.06 });
      }
      pass.beat += 1;
    }
  };

  /** 지금 재생에 쓰는 반복 구간. 쓸 수 없으면 null */
  const loopNow = () => {
    const { loop } = getProject();
    return loop.on && loop.end - loop.start > 0.05 ? loop : null;
  };

  const loopRange = (from) => {
    const loop = loopNow();
    return loop && from < loop.end ? loop.end : Infinity;
  };

  /** 예약한 소리를 오디오 시각 at에 멈춘다(0이면 바로). */
  const silence = (at = 0) => {
    transport?.sounds.forEach(({ source }) => {
      try { source.stop(at); } catch { /* 이미 멈췄다. */ }
    });
  };

  /**
   * 나던 소리를 아주 짧게 줄여 멈추고, 다 멈추는 오디오 시각을 돌려준다. 바로 끊으면 '틱' 소리가 난다.
   * 아직 나지 않은 소리와 메트로놈은 그냥 멈춘다.
   */
  const hush = () => {
    const at = context.currentTime + STOP_LEAD;
    transport.sounds.forEach((sound) => {
      if (sound.end <= at) return;
      if (sound.envelope && sound.when < at) fadeSound(sound, at, STOP_FADE);
      else sound.source.stop();
    });
    return at + STOP_FADE;
  };

  const stopSources = () => {
    let quiet = 0;   // 소리가 다 멈추는 때. 그 전에 볼륨 그래프를 풀면 작게 줄여 둔 소리가 커졌다가 멈춘다.
    if (transport) {
      restAt = position();
      holdTempo(restAt);   // 뒤 구간의 템포를 예약해 둔 것이 멈춘 뒤에 바뀌지 않게
      quiet = hush();
    }
    held?.record?.end();
    fading?.record.end();
    held = null;
    fading = null;
    clearAutomation(quiet);
    transport = null;
  };

  /** 오디오 시각 at부터 프로젝트 위치 from을 재생한다. */
  const start = (from, at) => {
    const pass = { at, from, to: loopRange(from) };
    transport = { passes: [pass], sounds: new Set() };
    schedulePass(pass);
  };

  /** from(초)부터 재생한다. */
  const play = (from) => {
    ensureContext();
    stopSources();
    syncMix();
    start(from, context.currentTime + START_DELAY);
  };

  /** 지금 소리가 나는 재생 구간 */
  const currentPass = () => {
    const now = context.currentTime;
    return [...transport.passes].reverse().find((p) => p.at <= now) || transport.passes[0];
  };

  /** 재생하는 자리(초). 레코드판을 잡고 있으면 손이 둔 자리다. 멈춰 있으면 null */
  const position = () => {
    if (!transport) return null;
    if (held) return held.at;
    const pass = currentPass();
    return Math.min(pass.to, pass.from + Math.max(0, context.currentTime - pass.at));
  };

  /** 지금 재생 구간의 처음과 끝(프로젝트 위치). 반복 중이면 반복 구간이다. 퍼포먼스가 녹화 구간을 반복 경계에 맞출 때 쓴다. */
  const passBounds = () => {
    if (!transport) return null;
    const { from, to } = currentPass();
    return { from, to };
  };

  /**
   * 마지막 구간 last에 이어질 재생 구간. 반복 중이면 반복 구간의 처음, 아니면 그 자리부터다.
   * 제때 불리지 못해 last가 벌써 끝났으면(컴퓨터가 멈췄다 깨어났을 때 등) 지나간 만큼 건너뛰고, 지금 나고 있어야 할 자리부터 잇는다.
   */
  const passAfter = (last) => {
    const end = last.at + (last.to - last.from);
    const at = context.currentTime > end ? context.currentTime + START_DELAY : end;
    const skipped = at - end;
    const loop = loopNow();
    return loop
      ? { at, from: loop.start + (skipped % (loop.end - loop.start)), to: loop.end }
      : { at, from: last.to + skipped, to: Infinity };
  };

  /** 화면을 그릴 때마다, 가려져 있는 동안에는 hidden-clock.js의 시계에 맞춰 부른다. 다음 반복을 이어 붙이고 메트로놈을 예약한다. */
  const tick = () => {
    if (held) {
      held.record?.feed(held.at);
      if (held.at !== held.shown) holdAutomation(held.at);
      held.shown = held.at;
      return;
    }
    if (fading && context.currentTime > fading.until) {
      fading = null;
      clearAutomation();
    }
    if (!transport) return;
    const time = context.currentTime;
    const { passes } = transport;
    for (;;) {   // 아주 짧은 반복은 한 번에 여러 바퀴를 예약한다
      const last = passes[passes.length - 1];
      if (time <= last.at + (last.to - last.from) - AHEAD) break;
      const next = passAfter(last);
      schedulePass(next);
      passes.push(next);
    }
    while (passes.length > 1 && time >= passes[1].at) passes.shift();
    passes.forEach((pass) => scheduleClicks(pass, time + LOOKAHEAD));
  };

  /* ----- 레코드판(지금은 부르는 화면이 없다) ----- */

  /**
   * 그래프를 at(초) 자리의 값에 세워 둔다. 판을 잡고 있는 동안에는 시간이 곧게 흐르지 않아 미리 예약할 수 없다.
   * smooth면 지금 값에서 부드럽게 옮기고, 아니면 예약한 것을 지우고 바로 정한다. 붙잡아 둔 항목은 그 값 그대로다.
   */
  const holdAutomation = (at, smooth = true) => {
    const now = context.currentTime;
    if (bpmAt(getProject(), at) !== heldBpm) holdTempo(at);   // 템포가 다른 구간으로 돌렸다
    const set = (param, value) => {
      if (smooth) {
        param.setTargetAtTime(value, now, LIVE_SMOOTH);
        return;
      }
      param.cancelScheduledValues(0);
      param.setValueAtTime(value, now);
    };
    getProject().tracks.forEach((track) => {
      const channel = channels.get(track.id);
      if (!channel) return;
      const valueAt = (key, scale) => scale.toParam(levelAt(readPoints(track, key), at, scale));
      set(channel.auto.gain, valueAt('volume', VOLUME));
      set(channel.panAuto.offset, valueAt('pan', PAN));
      DJ_PARAMS.forEach(({ key, scale }) => {
        if (channel.latched.has(key)) {
          // 붙잡은 값은 이미 걸려 있다. 예약이 남지 않게 한 번만 다시 정한다.
          if (!smooth) channel.dj[key].forEach(([param, map]) => set(param, map(effectOf(key, channel.latched.get(key)))));
          return;
        }
        const value = valueAt(key, scale);
        channel.dj[key].forEach(([param, map]) => set(param, map(value)));
      });
    });
  };

  /** near(초) 둘레의 레코드판 소리를 만든다. 처리기를 쓸 수 없거나 소리가 없으면 null이고, 그때는 소리 없이 자리만 옮긴다. */
  const putRecord = (near) => {
    if (!djFxReady(context)) return null;
    const project = getProject();
    const heard = project.tracks.filter((track) => isAudible(project, track));   // 듣고 있던 트랙은 모두 판과 함께 돌고 함께 선다
    return createRecord({ context, library, project, inputs: new Map(heard.map(({ id }) => [id, clipInput(channels.get(id))])), near });
  };

  /** 재생하던 소리를 멈추고 같은 자리에서 돌고 있는 레코드판에 넘긴다. 넘긴 자리(초)를 함께 돌려준다. */
  const handOver = () => {
    holdTempo(position());
    const record = putRecord(position());
    const when = context.currentTime + HANDOFF;
    const pass = currentPass();
    const from = Math.max(pass.from, pass.from + when - pass.at);
    record?.spin(when, from, 1);
    silence(record ? when : 0);
    holdAutomation(from, false);
    return { record, from };
  };

  /**
   * 레코드판을 손으로 잡는다. 재생 중이면 음악이 멈추고, 정지 중이면 at(초)에서 잡는다. 판이 손 밑에 선 자리(초)를 돌려준다.
   * 잡고 있는 동안에도 재생 중이던 것은 재생 중으로 본다(붙잡은 효과와 녹화가 이어진다).
   */
  const grab = (at) => {
    ensureContext();
    if (held) return held.at;
    if (!transport) stopSources();
    syncMix();
    if (transport) {
      const { record, from } = handOver();
      held = { record, at: from + (record ? RECORD.hand * 2 : 0), shown: null };
      record?.turn(held.at);
      return held.at;
    }
    holdAutomation(at, false);
    held = { record: putRecord(at), at, shown: at };
    held.record?.spin(context.currentTime, at, 0);
    return at;
  };

  /** 잡은 판을 at(초)까지 돌린다. 그동안 다른 조작으로 판을 놓쳤으면 아무것도 하지 않는다. */
  const turn = (at) => {
    if (!held) return;
    held.at = at;
    held.record?.turn(at);
  };

  /** 판에서 손을 뗀다. 재생 중이었으면 그 자리에서 이어 재생하고 이어 낼 자리(초)를, 아니면 null을 돌려준다. */
  const release = () => {
    if (!held) return null;
    const { record, at } = held;
    held = null;
    const time = context.currentTime;
    if (!transport) {
      restAt = at;
      record?.end();
      if (record) fading = { record, until: time + 0.1 };   // 잦아든 뒤에 세워 둔 그래프 값을 푼다(tick)
      else clearAutomation();
      return null;
    }
    const from = at + RESUME / 2;   // 손 빠르기에서 제 빠르기로 돌아오는 동안 나아가는 만큼
    record?.join(time + RESUME, from);
    start(from, time + RESUME);
    return from;
  };

  /** 정지. 붙잡아 둔 효과도 푼다. 노브에 남은 값은 다음 재생에서 퍼포먼스가 다시 붙잡게 한다(dj-settings.js). */
  const stop = () => {
    channels.forEach((channel) => channel.latched.clear());
    stopSources();
  };

  /** 오디오 시각 at부터의 오토메이션 예약만 지운다. 그 앞은 예약한 대로 이어진다. 붙잡아 둔 항목은 예약이 없으니 건드리지 않는다. */
  const cutAutomation = (at) => {
    channels.forEach((channel) => {
      cutParam(channel.auto.gain, at);
      cutParam(channel.panAuto.offset, at);
      Object.entries(channel.dj ?? {}).forEach(([key, params]) => {
        if (!channel.latched.has(key)) params.forEach(([param]) => cutParam(param, at));
      });
    });
  };

  /**
   * 예약해 둔 소리가 오디오 시각 at에 새 예약으로 넘어가게 한다. 이미 나고 있는 것은 at부터 FADE 동안 줄이고,
   * 같은 자리의 새 소리가 같은 동안 커지므로(scheduleClip) 둘을 더하면 크기가 그대로다. 아직 나지 않은 것은 내지 않는다.
   */
  const passOn = (at) => {
    transport.sounds.forEach((sound) => {
      if (sound.end <= at) return;
      if (sound.when >= at) {
        sound.source.stop();
        transport.sounds.delete(sound);
      } else if (sound.envelope) {
        fadeSound(sound, at, FADE);
        sound.end = at;   // 곧바로 다시 부르면 이미 넘긴 소리는 건드리지 않는다
      }
    });
  };

  /**
   * 편집한 내용이 바로 들리도록 다시 예약한다. 나던 소리를 끊지 않고, 조금 뒤의 한 순간을 정해 같은 자리에서 새 예약으로 이어 간다.
   * 레코드판을 잡고 있으면 손을 뗄 때 새로 예약한다.
   */
  const refresh = () => {
    if (!transport || held) return;
    const { passes } = transport;
    if (context.currentTime < passes[0].at) {   // 아직 소리가 나기 전이면 처음부터 다시 예약해도 끊기지 않는다
      play(position());
      return;
    }
    syncMix();
    const rate = context.sampleRate;
    const at = Math.ceil((context.currentTime + START_DELAY) * rate) / rate;   // 샘플에 딱 맞춰야 앞뒤 소리가 어긋나지 않는다
    const last = passes.findLast((pass) => pass.at <= at);
    const end = Math.min(last.to, last.from + at - last.at);
    const loop = loopNow();
    // 이어받기를 기다리는 사이에 반복 구간 끝을 넘어가도 구간 안으로 되돌아간다.
    const inside = loop && end >= loop.end && position() < loop.end;
    const from = inside ? loop.start + ((end - loop.start) % (loop.end - loop.start)) : end;
    passOn(at);
    cutAutomation(at);
    last.to = end;
    const pass = { at, from, to: loopRange(from) };
    transport.passes = [...passes.filter((p) => p.at < at), pass];
    schedulePass(pass);
  };

  /** 재생은 그대로 두고 붙잡아 둔 효과만 푼다(퍼포먼스를 닫을 때). 그래프 값으로 부드럽게 옮겨 간 뒤 refresh가 그래프를 이어 예약한다. */
  const unlatch = () => {
    if (!transport) return;
    getProject().tracks.forEach((track) => {
      const latched = channels.get(track.id)?.latched;
      if (!latched?.size) return;
      [...latched.keys()].forEach((key) => latch(track.id, key, dbAt(readPoints(track, key), position(), paramOf(key).scale)));
      latched.clear();
    });
    refresh();
  };

  /* ----- 소리 크기 ----- */

  const levels = () => {
    if (!context) return null;
    const { peaks, average } = master.meter.read();
    return {
      master: peaks,
      masterAverage: average,
      metronome: metronome.meter.read().peaks,
      tracks: new Map([...channels].map(([id, channel]) => [id, channel.meter.read().peaks])),
    };
  };

  /* ----- 내보내기 ----- */

  /**
   * project 전체를 처음부터 끝까지 섞어 하나의 소리로 만든다. 만드는 동안 편집하거나 다른 탭으로 갈 수 있어서,
   * 지금 프로젝트(getProject)를 읽지 않고 받은 것으로 만든다.
   * onlyTrack을 주면 그 트랙만 만든다(스템). 이때는 뮤트와 솔로를 따지지 않고, 길이는 전체와 같다.
   */
  const renderMix = async (project, onlyTrack = null) => {
    const end = projectEnd(project);
    if (end <= 0) throw new Error('내보낼 클립이 없습니다.');
    // 소리가 빠지거나 음높이가 다르게 들어간 파일은 만들지 않고 까닭을 알린다. 소리가 안 나는 트랙의 클립은 상관없다.
    const isHeard = (clip) => Boolean(onlyTrack) || project.tracks.some((track) => track.id === clip.trackId && isAudible(project, track));
    const unread = project.clips.find((clip) => isHeard(clip) && library.isUnread(clip));
    if (unread) {
      throw new Error(`이 브라우저가 열지 못한 소리가 있어 내보내지 않았습니다. '${unread.name}' 클립을 ${onlyTrack ? '지우면' : '지우거나 그 트랙을 뮤트하면'} 나머지를 내보낼 수 있습니다.`);
    }
    await Promise.all(project.clips.map((clip) => library.prepare(clip)));
    const reason = project.clips.filter(isHeard).map((clip) => library.failure(clip)).find(Boolean);
    if (reason) throw new Error(`늘이거나 피치를 조절하지 못한 클립이 있어 내보내지 않았습니다. ${reason}`);

    // 불러온 소리는 모두 소리 장치의 샘플레이트로 풀려 있으므로 섞기도 그 샘플레이트로 한다. 프로젝트 설정의 것이 다르면 다 섞은 뒤 한 번만 바꾼다.
    // 처음부터 설정의 샘플레이트로 섞으면 브라우저가 클립마다 샘플 사이를 곧은 선으로 이어 읽어서, 높은 소리가 작아지고 없던 소리가 섞인다.
    const { sampleRate } = project.exportFormat;
    let rate = ensureContext().sampleRate;
    while (rate > MIX_MAX_RATE) rate /= 2;   // 딱 반이면 샘플을 하나씩 건너 읽으므로 곧은 선으로 잇지 않는다
    const direct = rate === sampleRate;
    // 끝에 에코와 리버브 꼬리가 잘리지 않게 그만큼 더 만든다(그 효과를 쓴 트랙이 있을 때만).
    const uses = (key) => project.tracks.some((track) => readPoints(track, key).some((p) => p.db));
    const tail = Math.max(0.05, uses('echo') ? echoTail(bpmAt(project, end)) : 0, uses('reverb') ? reverbTail() : 0);
    const length = Math.ceil((end + tail) * rate);
    // 플러그인과 마스터 리미터가 소리를 늦추는 만큼 더 만들고, 다 만든 뒤 앞을 그만큼 잘라 낸다(처리기를 쓸 수 없을 때도 같은 만큼 늦춘다).
    // 샘플레이트를 바꾸면 소리의 꼭대기가 조금 달라지므로, 그때는 리미터를 바꾼 뒤에 따로 거친다.
    const trackLatency = longestLatency(project.tracks);
    const latency = trackLatency + (direct ? limiterLatency(rate) : 0);
    const offline = new OfflineAudioContext(2, length + latency, rate);
    await loadForExport(offline, project.tracks.some((track) => track.plugins.length));   // 들을 때와 같은 처리기로 만든다.
    const out = createChannel(offline, offline.destination, false, null, { limit: direct });
    out.apply(project.master);   // 마스터 M·S는 재생할 때만 쓴다. 내보내기는 늘 소리를 낸다.
    const fx = createReturns(offline, out.input);

    const pass = { at: 0, from: 0, to: Infinity };
    const joined = findJoined(project.clips);
    const tempos = tempoEvents(project, pass);
    tempos.forEach(({ at, bpm }) => fx.setTempo(bpm, at));
    project.tracks.filter((track) => !onlyTrack || track.id === onlyTrack).forEach((track) => {
      const channel = createChannel(offline, out.input, false, fx, { plugins: true });
      channel.rack.sync(track.plugins, trackLatency - latencyOf(track.plugins));
      channel.apply(track, onlyTrack ? true : isAudible(project, track));
      setTempos([channel], tempos);
      scheduleTrack(channel, track, pass);
      project.clips
        .filter((clip) => clip.trackId === track.id)
        .forEach((clip) => {
          const audio = library.bufferFor(clip);
          if (audio) scheduleClip(offline, { clip, ...audio }, channel.input, pass, joined);
        });
    });
    const mix = cut(await offline.startRendering(), latency, length);
    return direct ? mix : limitWhole(await changeRate(mix, sampleRate, Math.ceil((end + tail) * sampleRate)));
  };

  return {
    ensureContext,
    context: () => ensureContext(),
    syncMix,
    play,
    stop,
    tick,
    refresh,
    position,
    isPlaying: () => Boolean(transport),
    grab,
    turn,
    release,
    isHeld: () => Boolean(held),
    levels,
    renderMix,
    passBounds,
    latch,
    unlatch,
    latchedValue,
    playOneShot,
  };
};
