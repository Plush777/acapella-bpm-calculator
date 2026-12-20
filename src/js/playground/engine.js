// 소리 엔진. 트랙마다 EQ, 팬, 볼륨을 거쳐 마스터로 모으고, 재생, 반복 구간, 메트로놈, 내보내기를 맡는다.
// 볼륨 오토메이션은 페이더 뒤의 게인에, 팬 오토메이션은 팬 노브에 더하는 값에, 클립 게인은 클립마다 붙인 게인에 그래프대로 예약한다(envelope.js).
// 메트로놈은 마스터를 거치지 않고 자기 채널(콘솔의 메트로놈 칸)로 바로 나간다. 그래서 내보내기에는 들어가지 않는다.
// 디제잉 효과: 필터, 플랜저, 페이저는 트랙마다 볼륨 오토메이션 뒤에 끼우고, 에코와 리버브는 트랙마다 보내는 양만 정해
// 모든 트랙이 함께 쓰는 에코, 리버브 장치(리턴)로 보낸다. 리턴은 마스터로 나가므로 내보내기에도 들어간다.
// 플랜저, 페이저, 에코, 리버브의 소리는 AudioWorklet 처리기가 만든다(dj-fx.js, dj-worklet.js).
// 효과 값은 오토메이션 그래프대로 예약하고, 덱에서 재생 중에 돌리면 정지할 때까지 그 값으로 붙잡는다(래치).
// 재생은 한 번에 하나만 나지만 주인이 둘이다. 컨트롤 바는 프로젝트 전체를 재생하고(play), DJ 타임라인 모드의 덱은 올린 트랙 하나만
// 자기 자리와 자기 반복 구간으로 재생한다(playDeck). 둘의 위치를 섞어 읽지 않도록 position은 프로젝트, deckPosition은 덱의 자리만 알려 준다.
// 덱의 레코드판을 잡으면(grab) 예약한 소리를 멈추고 손이 돌리는 빠르기대로 곡을 읽어 낸다(turntable.js). 떼면 그 자리에서 이어 재생한다.
// DJ 플레이 모드의 두 덱은 여기 재생과 따로 돈다(play-engine.js). 트랙과 같은 소리가 나도록 채널(createChannel)만 함께 쓴다.
// 마스터 끝에는 리미터를 끼워 소리가 0dBFS를 넘으려는 순간에만 줄인다(재생과 내보내기 모두). 리미터는 소리를 약 6ms 늦추므로
// 메트로놈은 그만큼 늦게 치고, 내보낼 때는 그만큼 앞을 잘라 낸다.

import { beatSeconds, dbToGain, busAudible, isAudible, projectEnd } from './project.js';
import { CLIP_GAIN, DJ_PARAMS, isFlat, levelAt, PAN, paramOf, readPoints, scheduleEnvelope, shiftPoints, VOLUME } from './envelope.js';
import {
  createEcho, createFlanger, createLimiter, createPhaser, createReverb, djFxReady, echoTail, limiterLatency, loadDjFx, reverbTail,
} from './dj-fx.js';
import { startShot } from './one-shot.js';
import { createRecord, RECORD } from './turntable.js';

const START_DELAY = 0.06;   // 재생 버튼을 누르고 실제로 소리가 나기까지 둘 여유
const LOOKAHEAD = 0.3;      // 메트로놈은 이만큼 앞까지 미리 예약한다.
const FADE = 0.004;         // 클립 앞뒤의 '틱' 소리를 막는 아주 짧은 페이드
const HANDOFF = 0.03;       // 재생하던 소리를 레코드판에 넘기기까지 둘 여유(초). 그동안 판이 첫 토막을 받는다.
const RESUME = 0.07;        // 판에서 손을 떼고 보통 재생이 이어받기까지(초). 그동안 판이 손 빠르기에서 제 빠르기로 돌아온다.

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

const LP_TOP = 20000;      // 필터를 끈 자리의 로우패스 주파수(Hz). 들리는 소리를 거의 건드리지 않는다.
const LP_BOTTOM = 120;     // LP 100의 주파수
const HP_BOTTOM = 10;      // 필터를 끈 자리의 하이패스 주파수
const HP_TOP = 8000;       // HP 100의 주파수
const FILTER_Q = 3;        // 필터 끝의 울림(dB). DJ 믹서 필터처럼 조금 솟게 한다.
export const LIVE_SMOOTH = 0.015;     // 덱에서 돌린 값으로 옮겨 가는 시간(초). 딱딱 끊기는 소리를 막는다.
const MUTE_FADE = 0.03;    // 재생 중에 트랙을 켜고 끌 때(M, S, 덱의 함께 듣기) 소리가 커지고 작아지는 시간(초). 세 배쯤 지나면 다 옮겨 간다.

// 효과 값(필터 -1~1, 나머지 0~1)을 실제 소리 값으로 바꾼다.
const lpFrequency = (v) => (v < 0 ? LP_TOP * (LP_BOTTOM / LP_TOP) ** -v : LP_TOP);
const hpFrequency = (v) => (v > 0 ? HP_BOTTOM * (HP_TOP / HP_BOTTOM) ** v : HP_BOTTOM);

/**
 * 모든 트랙이 함께 쓰는 에코와 리버브(리턴). 트랙은 보내는 양(echo, reverb 노드의 입력)만 정한다.
 * 그래서 노브를 내려도 이미 나간 메아리와 울림은 자연스럽게 사라진다. 에코 간격은 프로젝트 템포에 맞춘다(setTempo).
 */
export const createReturns = (context, destination) => {
  const echo = createEcho(context);
  const reverb = createReverb(context);
  echo.output.connect(destination);
  reverb.output.connect(destination);
  let bpm = null;
  const setTempo = (value, at = context.currentTime) => {
    if (value === bpm) return;
    bpm = value;
    echo.set('bpm', value, at);
  };
  return { echo: echo.input, reverb: reverb.input, setTempo };
};

/**
 * 트랙 하나의 디제잉 효과 장치. input → 필터(로우패스, 하이패스) → 플랜저 → 페이저 → output, output에서 에코와 리버브로 보낸다.
 * params는 항목마다 [AudioParam, 효과 값을 소리 값으로 바꾸는 함수] 목록이다.
 * 플랜저와 페이저는 템포(setTempo)와 재생 위치(sync)에 맞춰 휩쓴다.
 */
const createDjChain = (context, returns) => {
  const lp = context.createBiquadFilter();
  const hp = context.createBiquadFilter();
  lp.type = 'lowpass';
  hp.type = 'highpass';
  lp.frequency.value = LP_TOP;
  hp.frequency.value = HP_BOTTOM;
  lp.Q.value = FILTER_Q;
  hp.Q.value = FILTER_Q;

  const flanger = createFlanger(context);
  const phaser = createPhaser(context);
  const { output } = phaser;
  lp.connect(hp).connect(flanger.input);
  flanger.output.connect(phaser.input);

  const echoSend = context.createGain();
  const reverbSend = context.createGain();
  echoSend.gain.value = 0;
  reverbSend.gain.value = 0;
  output.connect(echoSend).connect(returns.echo);
  output.connect(reverbSend).connect(returns.reverb);

  const params = {
    filter: [[lp.frequency, lpFrequency], [hp.frequency, hpFrequency]],
    echo: [[echoSend.gain, (v) => v]],
    reverb: [[reverbSend.gain, (v) => v * 0.8]],
    flanger: [[flanger.amount, (v) => v]],
    phaser: [[phaser.amount, (v) => v]],
  };

  const synced = [flanger, phaser];
  let bpm = null;
  /** 템포(BPM). 몇 박에 한 번 휩쓸지 정한다. */
  const setTempo = (value, at = context.currentTime) => {
    if (value === bpm) return;
    bpm = value;
    synced.forEach((fx) => fx.set('bpm', value, at));
  };
  /** 오디오 시각 at에 재생 위치가 from(초)이 된다. 휩쓸기를 마디 눈금에 맞춘다. */
  const sync = (at, from) => synced.forEach((fx) => {
    fx.set('at', at, at);
    fx.set('from', from, at);
  });

  const dispose = () => {
    synced.forEach((fx) => fx.dispose());
    [lp, hp, echoSend, reverbSend].forEach((node) => node.disconnect());
  };
  return { input: lp, output, params, setTempo, sync, dispose };
};

/** 항목 key의 그래프 값(눈금 값, 필터는 -100~100)을 소리에 넣을 값(-1~1, 0~1)으로 */
export const effectOf = (key, value) => {
  const { scale } = paramOf(key);
  return scale.toParam(scale.toLevel(value));
};

/**
 * 트랙 하나의 경로: 위상 → EQ 3대역 → 팬(노브 + 팬 오토메이션) → 볼륨(페이더) → 볼륨 오토메이션 → (디제잉 효과)
 * limit이면 끝에 리미터를 끼운다(마스터). 미터는 리미터를 거친, 실제로 나가는 소리를 잰다.
 */
export const createChannel = (context, destination, withMeter, returns = null, { limit = false } = {}) => {
  const input = context.createGain();
  const bands = Object.fromEntries(Object.entries(EQ_BANDS).map(([key, spec]) => {
    const filter = context.createBiquadFilter();
    filter.type = spec.type;
    filter.frequency.value = spec.frequency;
    if (spec.Q) filter.Q.value = spec.Q;
    return [key, filter];
  }));
  const panner = context.createStereoPanner();
  const fader = context.createGain();
  // 오토메이션 그래프를 예약하는 곳. 그래프가 없으면 1(그대로)이다. 페이더와 곱해진다.
  const auto = context.createGain();
  // 팬 오토메이션을 예약하는 곳. 이 값(-1~1)이 노브 값(panner.pan)에 더해지고, 합이 -1~1을 넘으면 끝에서 멈춘다.
  // 노브와 따로 두어 재생 중에 노브를 돌려도 예약한 그래프가 지워지지 않는다.
  const panAuto = context.createConstantSource();
  panAuto.offset.value = 0;
  panAuto.connect(panner.pan);
  panAuto.start();

  input.connect(bands.low).connect(bands.mid).connect(bands.high).connect(panner).connect(fader).connect(auto);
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
   * smooth(초)를 주면 EQ와 볼륨을 계단 없이 옮긴다. 플레이 모드는 손으로 돌린 것이 그대로 녹음되므로 이렇게 한다.
   */
  const apply = (track, audible = true, { smooth = 0 } = {}) => {
    const set = (param, value) => {
      if (smooth) param.setTargetAtTime(value, context.currentTime, smooth);
      else param.value = value;
    };
    input.gain.value = track.phase ? -1 : 1;
    Object.keys(EQ_BANDS).forEach((key) => set(bands[key].gain, track.eq?.[key] ?? 0));
    panner.pan.value = track.pan ?? 0;
    const next = audible ? dbToGain(track.volume) : 0;
    if (next !== level) set(fader.gain, next);
    level = next;
  };

  const dispose = () => {
    input.disconnect();
    fader.disconnect();
    auto.disconnect();
    panAuto.stop();
    panAuto.disconnect();
    dj?.dispose();
    limiter?.dispose();
  };

  // latched: 덱에서 재생 중에 돌려 붙잡아 둔 항목 { 항목: 그래프 값 }. 이 항목은 그래프를 예약하지 않는다.
  // delay: 이 채널이 소리를 늦추는 시간(초, 리미터)
  return {
    input, output: out, auto, panAuto, apply, dispose, meter, dj: dj?.params ?? null, fx: dj, latched: new Map(), delay: limiter?.latency ?? 0,
  };
};

/** 오디오 시각 at부터의 예약을 지운다. 그때까지는 예약한 대로 움직인다(지원하지 않는 브라우저는 옮기던 값이 조금 일찍 멈춘다). */
const cutParam = (param, at) => {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at);
  else param.cancelScheduledValues(at);
};

/** 채널의 항목 key(디제잉 효과)를 효과 값 v로 at부터 바로 정한다(그래프를 지우거나 끌 때). */
const setEffect = (channel, key, v, at) => {
  channel.dj?.[key]?.forEach(([param, map]) => {
    param.cancelScheduledValues(0);
    param.setValueAtTime(map(v), at);
  });
};

/* ---------- 클립 예약 ---------- */

/**
 * 재생 구간(pass) 안에 들어오는 클립 부분을 예약한다.
 * pass는 { at: 소리가 나는 오디오 시각, from, to: 프로젝트 위치 } 이다.
 * 예약한 소리 { source, envelope(앞뒤 페이드), when, end(오디오 시각) }를 돌려준다. 낼 소리가 없으면 null이다.
 */
const scheduleClip = (context, { clip, buffer, ready }, destination, pass) => {
  const s = Math.max(pass.from, clip.start);
  const e = Math.min(pass.to, clip.start + clip.length);
  if (e - s < 0.001) return null;

  const when = pass.at + (s - pass.from);
  const into = clip.offset + (s - clip.start);   // 늘인 소리 안에서의 위치
  const source = context.createBufferSource();
  source.buffer = buffer;

  // 늘인 소리가 아직 없으면 원본을 빠르기만 바꿔 임시로 들려준다. 음높이가 조금 달라진다.
  const rate = ready ? 1 : 1 / clip.ratio;
  source.playbackRate.value = rate;
  const offset = into * rate;
  if (offset >= buffer.duration) return null;

  const envelope = context.createGain();
  const duration = e - s;
  const fade = Math.min(FADE, duration / 2);
  envelope.gain.value = 0;   // 처음 값은 1이라, 그대로 두면 페이드보다 한 샘플 먼저 나온 소리가 '틱' 하고 샌다.
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(1, when + fade);
  envelope.gain.setValueAtTime(1, when + duration - fade);
  envelope.gain.linearRampToValueAtTime(0, when + duration);

  // 클립 게인 그래프. 점의 시간은 클립 소리 기준이라 프로젝트 시간으로 옮겨서 예약한다.
  let out = envelope;
  if (!isFlat(clip.gain)) {
    const gain = context.createGain();
    scheduleEnvelope(gain.gain, shiftPoints(clip.gain, clip.start - clip.offset), CLIP_GAIN, { at: when, from: s, to: e });
    out = envelope.connect(gain);
  }

  source.connect(envelope);
  out.connect(destination);
  source.start(when, offset);
  source.stop(when + duration);
  return { source, envelope, when, end: when + duration };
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
  const channels = new Map();
  let transport = null;   // 재생 중일 때만 있다. { passes: 재생 구간, sounds: 예약한 소리(Set), padGate }
  // DJ 타임라인 덱이 소리를 내는 동안(재생, 판을 잡거나 판이 서는 동안) { trackId, loop(): 덱의 반복 구간, others(): 다른 트랙도 함께 들을지 }.
  // 프로젝트를 재생하면 null이다.
  let deck = null;
  let held = null;        // 레코드판을 손으로 잡고 있는 동안 { record(소리, 처리기를 쓸 수 없으면 null), at(손이 둔 자리), shown }
  let coasting = null;    // 정지한 뒤 판이 느려지며 서는 동안, 또는 정지 중에 손을 뗀 직후 { record, until(오디오 시각) }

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

  /**
   * 덱이 소리를 내는 동안 이 트랙이 들리는지. 덱의 트랙은 M, S와 상관없이 늘 들리고, 다른 트랙은 '함께 듣기'를 켰을 때만 M, S대로 들린다.
   * 덱의 트랙을 솔로해 두었어도 반주가 꺼지지 않게, 솔로는 다른 트랙끼리만 따진다.
   */
  const deckHears = (project, track) => track.id === deck.trackId
    || (deck.others() && !track.mute && (track.solo || !project.tracks.some(({ id, solo }) => solo && id !== deck.trackId)));

  /** 프로젝트의 트랙과 오디오 경로를 맞춘다. 볼륨, 팬, EQ도 여기서 반영한다. 재생 중에 켜지거나 꺼진 트랙은 부드럽게 옮긴다. */
  const syncMix = () => {
    if (!context) return;
    const project = getProject();
    const ids = new Set(project.tracks.map((track) => track.id));
    [...channels.keys()].forEach((id) => {
      if (!ids.has(id)) {
        channels.get(id).dispose();
        channels.delete(id);
      }
    });
    project.tracks.forEach((track) => {
      if (!channels.has(track.id)) channels.set(track.id, createChannel(context, master.input, true, returns));
      // 덱이 재생하는 동안 효과음 트랙은 늘 열어 둔다. 누른 패드 소리가 이 길로 나기 때문이다. 거기 놓인 클립은 padGate가 따로 여닫는다.
      const channel = channels.get(track.id);
      const heard = deck ? Boolean(track.djPads) || deckHears(project, track) : isAudible(project, track);
      channel.apply(track, heard, { smooth: transport && heard !== channel.heard ? MUTE_FADE : 0 });
      channel.heard = heard;
      if (deck && track.djPads && transport?.padGate) {
        transport.padGate.gain.setTargetAtTime(deckHears(project, track) ? 1 : 0, context.currentTime, MUTE_FADE);
      }
    });
    master.apply(project.master, busAudible(project, 'master'));
    metronome.apply(project.metronomeBus ?? { volume: 0, pan: 0 }, busAudible(project, 'metronome'));
    returns.setTempo(project.bpm);
    channels.forEach((channel) => channel.fx?.setTempo(project.bpm));
  };

  /* ----- 재생 ----- */

  /**
   * 트랙 하나의 오토메이션 그래프(볼륨, 팬, 디제잉 효과)를 예약한다.
   * 덱에서 붙잡아 둔 항목(channel.latched)은 그래프 대신 그 값을 그대로 둔다.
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
   * 예약해 둔 오토메이션을 모두 지운다. 다른 위치에서 다시 재생하거나 멈출 때.
   * 효과는 끄되, 덱에서 붙잡아 둔 항목은 그 값으로 둔다(멈출 때는 stop이 먼저 붙잡은 것을 푼다).
   */
  const clearAutomation = () => {
    if (!context) return;
    const now = context.currentTime;
    channels.forEach((channel) => {
      channel.auto.gain.cancelScheduledValues(0);
      channel.auto.gain.setValueAtTime(1, now);
      channel.panAuto.offset.cancelScheduledValues(0);
      channel.panAuto.offset.setValueAtTime(0, now);
      Object.keys(channel.dj ?? {}).forEach((key) => {
        setEffect(channel, key, channel.latched.has(key) ? effectOf(key, channel.latched.get(key)) : effectOf(key, 0), now);
      });
    });
  };

  /**
   * 덱에서 돌린 값(그래프 값, 필터는 -100~100)을 바로 들려주고, 정지할 때까지 그 값으로 붙잡는다.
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
   * 효과음(DJ 패드)을 바로 내고, 멈추는 함수를 돌려준다.
   * trackId 트랙이 있으면 그 트랙(페이더, 효과)을 거치고, 없으면 마스터로 보낸다. onEnd는 소리가 끝나거나 멈췄을 때 부른다.
   */
  const playOneShot = (buffer, trackId = null, onEnd = undefined) => {
    ensureContext();
    syncMix();
    return startShot(context, buffer, channels.get(trackId)?.input ?? master.input, onEnd);
  };

  /** 덱이 재생하는 동안 효과음 트랙에 놓인 클립이 지나는 문. 트랙은 패드 소리 때문에 열어 두므로 클립만 M, S대로 여닫는다. */
  const padGateOf = (project, track) => {
    if (!transport.padGate) {
      transport.padGate = new GainNode(context, { gain: deckHears(project, track) ? 1 : 0 });
      transport.padGate.connect(channels.get(track.id).input);
    }
    return transport.padGate;
  };

  const schedulePass = (pass) => {
    const project = getProject();
    // 다 난 소리는 잊는다. 오래 반복해도 목록이 늘지 않게 한다.
    transport.sounds.forEach((sound) => { if (sound.end < context.currentTime) transport.sounds.delete(sound); });
    scheduleAutomation(project, pass);
    // 플랜저와 페이저의 휩쓸기를 이 재생 구간의 위치에 맞춘다. 반복할 때마다 같은 자리에서 같은 소리가 난다.
    channels.forEach((channel) => channel.fx?.sync(pass.at, pass.from));
    const pads = deck && project.tracks.find((track) => track.djPads && track.id !== deck.trackId);
    project.clips.forEach((clip) => {
      // 덱이 재생할 때도 모든 트랙을 예약하고, 안 들릴 트랙은 소리 크기로 막는다(syncMix).
      // 그래야 재생 중에 함께 듣기나 M, S를 바꿔도 소리를 끊고 다시 예약하지 않는다.
      const channel = channels.get(clip.trackId);
      const audio = library.bufferFor(clip);
      if (!channel || !audio) return;
      const input = clip.trackId === pads?.id ? padGateOf(project, pads) : channel.input;
      const sound = scheduleClip(context, { clip, ...audio }, input, pass);
      if (sound) transport.sounds.add(sound);
    });
    pass.beat = Math.ceil(pass.from / beatSeconds(project) - 1e-6);
  };

  const scheduleClicks = (pass, until) => {
    const project = getProject();
    const beat = beatSeconds(project);
    for (;;) {
      const time = pass.beat * beat;
      const when = pass.at + (time - pass.from);
      if (time >= pass.to || when > until) return;
      if (project.metronome && !deck && when >= context.currentTime - 0.005) {
        // 마스터 리미터가 음악을 늦추는 만큼 늦게 쳐서 박을 맞춘다.
        // 정지하거나 레코드판을 잡으면 미리 예약한 박도 함께 멈춘다.
        const source = click(context, metronome.input, when + master.delay, pass.beat % project.beatsPerBar === 0);
        transport.sounds.add({ source, envelope: null, when, end: when + master.delay + 0.06 });
      }
      pass.beat += 1;
    }
  };

  /** 지금 재생에 쓰는 반복 구간. 덱은 프로젝트와 따로 가진다. 쓸 수 없으면 null */
  const loopNow = () => {
    const loop = deck ? deck.loop() : getProject().loop;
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

  /** 덱이 소리를 다 냈다. 트랙 화면의 M, S를 다시 따른다. */
  const leaveDeck = () => {
    if (!deck) return;
    deck = null;
    syncMix();
  };

  const stopSources = () => {
    held?.record?.end();
    coasting?.record.end();
    held = null;
    coasting = null;
    clearAutomation();
    silence();
    transport = null;
  };

  /** 오디오 시각 at부터 프로젝트 위치 from을 재생한다. */
  const start = (from, at) => {
    const pass = { at, from, to: loopRange(from) };
    transport = { passes: [pass], sounds: new Set(), padGate: null };
    schedulePass(pass);
  };

  /** from(초)부터 재생한다. owner는 덱이 재생할 때 { trackId, loop(), others() }, 프로젝트를 재생할 때 null이다. */
  const begin = (from, owner) => {
    ensureContext();
    stopSources();
    deck = owner;
    syncMix();
    start(from, context.currentTime + START_DELAY);
  };

  const play = (from) => begin(from, null);
  const playDeck = (from, owner) => begin(from, owner);

  /** 지금 소리가 나는 재생 구간 */
  const currentPass = () => {
    const now = context.currentTime;
    return [...transport.passes].reverse().find((p) => p.at <= now) || transport.passes[0];
  };

  /** 지금 소리가 나는 자리(초). 누가 재생하는지는 따지지 않는다. 멈춰 있으면 null */
  const playingAt = () => {
    if (!transport) return null;
    if (held) return held.at;
    const pass = currentPass();
    return Math.min(pass.to, pass.from + Math.max(0, context.currentTime - pass.at));
  };

  /** 프로젝트를 재생하는 자리(초). 멈춰 있거나 덱이 재생 중이면 null */
  const position = () => (deck ? null : playingAt());

  /** 덱이 재생하는 자리(초). 멈춰 있거나 프로젝트를 재생 중이면 null */
  const deckPosition = () => (deck ? playingAt() : null);

  /** 지금 재생 구간의 처음과 끝(프로젝트 위치). 반복 중이면 반복 구간이다. 덱이 녹화 구간을 반복 경계에 맞출 때 쓴다. */
  const passBounds = () => {
    if (!transport) return null;
    const { from, to } = currentPass();
    return { from, to };
  };

  /** 화면을 그릴 때마다 부른다. 다음 반복을 이어 붙이고 메트로놈을 예약한다. */
  const tick = () => {
    if (held) {
      held.record?.feed(held.at);
      if (held.at !== held.shown) holdAutomation(held.at);
      held.shown = held.at;
      return;
    }
    if (coasting && context.currentTime > coasting.until) {
      coasting = null;
      clearAutomation();
      leaveDeck();
    }
    if (!transport) return;
    const time = context.currentTime;
    const { passes } = transport;
    const last = passes[passes.length - 1];
    const lastEnd = last.at + (last.to - last.from);

    if (Number.isFinite(last.to) && time > lastEnd - 0.5) {
      const loop = loopNow();
      const next = loop
        ? { at: lastEnd, from: loop.start, to: loop.end }
        : { at: lastEnd, from: last.to, to: Infinity };
      schedulePass(next);
      passes.push(next);
    }
    while (passes.length > 1 && time >= passes[1].at) passes.shift();
    passes.forEach((pass) => scheduleClicks(pass, time + LOOKAHEAD));
  };

  /* ----- 레코드판(DJ 타임라인 모드의 덱) ----- */

  /**
   * 그래프를 at(초) 자리의 값에 세워 둔다. 판을 잡고 있거나 판이 서는 동안에는 시간이 곧게 흐르지 않아 미리 예약할 수 없다.
   * smooth면 지금 값에서 부드럽게 옮기고, 아니면 예약한 것을 지우고 바로 정한다. 붙잡아 둔 항목은 그 값 그대로다.
   */
  const holdAutomation = (at, smooth = true) => {
    const now = context.currentTime;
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
    const heard = project.tracks.filter((track) => deckHears(project, track));   // 함께 듣던 트랙은 판과 함께 돌고 함께 선다
    return createRecord({ context, library, project, inputs: new Map(heard.map(({ id }) => [id, channels.get(id).input])), near });
  };

  /** 재생하던 소리를 멈추고 같은 자리에서 돌고 있는 레코드판에 넘긴다. 넘긴 자리(초)를 함께 돌려준다. */
  const handOver = () => {
    const record = putRecord(playingAt());
    const when = context.currentTime + HANDOFF;
    const pass = currentPass();
    const from = Math.max(pass.from, pass.from + when - pass.at);
    record?.spin(when, from, 1);
    silence(record ? when : 0);
    holdAutomation(from, false);
    return { record, from };
  };

  /**
   * 덱의 레코드판을 손으로 잡는다. 덱이 재생 중이면 음악이 멈추고, 정지 중이면 at(초)에서 잡는다. 판이 손 밑에 선 자리(초)를 돌려준다.
   * 잡고 있는 동안에도 재생 중이던 것은 재생 중으로 본다(붙잡은 효과와 녹화가 이어진다). owner는 playDeck과 같다.
   * 프로젝트를 재생 중이면 먼저 정지하고 불러야 한다.
   */
  const grab = (at, owner) => {
    ensureContext();
    if (held) return held.at;
    if (!transport) stopSources();
    deck = owner;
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
      record?.end();
      if (record) {
        coasting = { record, until: time + 0.1 };   // 잦아든 뒤에 세워 둔 그래프 값을 푼다(tick)
      } else {
        clearAutomation();
        leaveDeck();
      }
      return null;
    }
    const from = at + RESUME / 2;   // 손 빠르기에서 제 빠르기로 돌아오는 동안 나아가는 만큼
    record?.join(time + RESUME, from);
    start(from, time + RESUME);
    return from;
  };

  /**
   * 정지. 프로젝트와 덱 가운데 재생하던 쪽이 멈춘다. 덱에서 붙잡아 둔 효과도 풀어 다음 재생은 그래프대로 낸다.
   * brake면(덱만) 레코드판이 느려지며 서는 소리를 낸다(판을 손으로 잡고 있었으면 이미 서 있으니 내지 않는다). 판이 서는 시간(초)을 돌려준다.
   */
  const stop = ({ brake = false } = {}) => {
    let record = null;
    let from = 0;   // 판이 서기 시작하는 자리(초)
    if (brake && deck && transport && !held && context.currentTime >= transport.passes[0].at) ({ record, from } = handOver());
    channels.forEach((channel) => channel.latched.clear());
    if (!record) {
      stopSources();
      leaveDeck();
      return 0;
    }
    transport = null;
    record.brake(from);
    coasting = { record, until: context.currentTime + HANDOFF + RECORD.brake };
    return RECORD.brake;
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
      const { source, envelope, when, end } = sound;
      if (end <= at) return;
      if (when >= at) {
        source.stop();
        transport.sounds.delete(sound);
      } else if (envelope) {
        // 줄이기는 바로 앞 예약에서부터 곧게 이어지므로, at의 크기를 적어 두고 거기서부터 줄인다.
        cutParam(envelope.gain, at);
        envelope.gain.setValueAtTime(Math.max(0, Math.min(1, (at - when) / FADE, (end - at) / FADE)), at);
        envelope.gain.linearRampToValueAtTime(0, at + FADE);
        source.stop(at + FADE);
        sound.end = at;   // 곧바로 다시 부르면 이미 넘긴 소리는 건드리지 않는다
      }
    });
  };

  /**
   * 편집한 내용이 바로 들리도록 다시 예약한다. 나던 소리를 끊지 않고, 조금 뒤의 한 순간을 정해 같은 자리에서 새 예약으로 이어 간다.
   * 레코드판을 잡고 있으면 손을 뗄 때 새로 예약한다. fold면 반복 구간 뒤에 있을 때 박을 지키며 구간 안으로 옮긴다.
   */
  const refresh = ({ fold = false } = {}) => {
    if (!transport || held) return;
    const { passes } = transport;
    if (context.currentTime < passes[0].at) {   // 아직 소리가 나기 전이면 처음부터 다시 예약해도 끊기지 않는다
      begin(playingAt(), deck);
      return;
    }
    syncMix();
    const rate = context.sampleRate;
    const at = Math.ceil((context.currentTime + START_DELAY) * rate) / rate;   // 샘플에 딱 맞춰야 앞뒤 소리가 어긋나지 않는다
    const last = passes.findLast((pass) => pass.at <= at);
    const end = Math.min(last.to, last.from + at - last.at);
    const loop = loopNow();
    // 이어받기를 기다리는 사이에 반복 구간 끝을 넘어가도 구간 안으로 되돌아간다.
    const inside = loop && end >= loop.end && (fold || playingAt() < loop.end);
    const from = inside ? loop.start + ((end - loop.start) % (loop.end - loop.start)) : end;
    passOn(at);
    cutAutomation(at);
    last.to = end;
    const pass = { at, from, to: loopRange(from) };
    transport.passes = [...passes.filter((p) => p.at < at), pass];
    schedulePass(pass);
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
   * 프로젝트 전체를 처음부터 끝까지 섞어 하나의 소리로 만든다.
   * onlyTrack을 주면 그 트랙만 만든다(스템). 이때는 뮤트와 솔로를 따지지 않고, 길이는 전체와 같다.
   */
  const renderMix = async (onlyTrack = null) => {
    const project = getProject();
    const end = projectEnd(project);
    if (end <= 0) throw new Error('내보낼 클립이 없습니다.');
    await Promise.all(project.clips.map((clip) => library.prepare(clip)));

    // 프로젝트 설정의 샘플레이트로 만든다. 원본 소리의 샘플레이트가 달라도 Web Audio가 맞춰 바꾼다.
    const { sampleRate } = project.exportFormat;
    // 끝에 에코와 리버브 꼬리가 잘리지 않게 그만큼 더 만든다(그 효과를 쓴 트랙이 있을 때만).
    const uses = (key) => project.tracks.some((track) => readPoints(track, key).some((p) => p.db));
    const tail = Math.max(0.05, uses('echo') ? echoTail(project.bpm) : 0, uses('reverb') ? reverbTail() : 0);
    const length = Math.ceil((end + tail) * sampleRate);
    // 마스터 리미터가 소리를 늦추는 만큼 더 만들고, 다 만든 뒤 앞을 그만큼 잘라 낸다(처리기와 기본 압축기 모두 같은 만큼 늦춘다).
    const latency = limiterLatency(sampleRate);
    const offline = new OfflineAudioContext(2, length + latency, sampleRate);
    await loadDjFx(offline);   // 들을 때와 같은 처리기로 만든다.
    const out = createChannel(offline, offline.destination, false, null, { limit: true });
    out.apply(project.master);   // 마스터 M·S는 재생할 때만 쓴다. 내보내기는 늘 소리를 낸다.
    const fx = createReturns(offline, out.input);
    fx.setTempo(project.bpm, 0);

    const pass = { at: 0, from: 0, to: Infinity };
    project.tracks.filter((track) => !onlyTrack || track.id === onlyTrack).forEach((track) => {
      const channel = createChannel(offline, out.input, false, fx);
      channel.apply(track, onlyTrack ? true : isAudible(project, track));
      channel.fx?.setTempo(project.bpm, 0);
      channel.fx?.sync(0, 0);
      scheduleTrack(channel, track, pass);
      project.clips
        .filter((clip) => clip.trackId === track.id)
        .forEach((clip) => {
          const audio = library.bufferFor(clip);
          if (audio) scheduleClip(offline, { clip, ...audio }, channel.input, pass);
        });
    });
    const rendered = await offline.startRendering();
    const trimmed = new AudioBuffer({ numberOfChannels: rendered.numberOfChannels, length, sampleRate });
    for (let c = 0; c < rendered.numberOfChannels; c += 1) {
      trimmed.copyToChannel(rendered.getChannelData(c).subarray(latency, latency + length), c);
    }
    return trimmed;
  };

  return {
    ensureContext,
    context: () => ensureContext(),
    syncMix,
    play,
    playDeck,
    stop,
    tick,
    refresh,
    position,
    deckPosition,
    /** 프로젝트를 재생 중인지(컨트롤 바) */
    isPlaying: () => Boolean(transport) && !deck,
    /** DJ 타임라인 덱이 재생 중인지 */
    isDeckPlaying: () => Boolean(transport && deck),
    grab,
    turn,
    release,
    isHeld: () => Boolean(held),
    levels,
    renderMix,
    passBounds,
    latch,
    latchedValue,
    playOneShot,
  };
};
