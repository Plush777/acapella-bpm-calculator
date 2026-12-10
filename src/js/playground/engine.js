// 소리 엔진. 트랙마다 EQ, 팬, 볼륨을 거쳐 마스터로 모으고, 재생, 반복 구간, 메트로놈, 녹음, 내보내기를 맡는다.
// 볼륨 오토메이션은 페이더 뒤의 게인에, 클립 게인은 클립마다 붙인 게인에 그래프대로 예약한다(envelope.js).
// 메트로놈은 마스터를 거치지 않고 자기 채널(콘솔의 메트로놈 칸)로 바로 나간다. 그래서 내보내기에는 들어가지 않는다.

import { beatSeconds, dbToGain, busAudible, isAudible, projectEnd } from './project.js';
import { CLIP_GAIN, isFlat, scheduleEnvelope, shiftPoints, VOLUME } from './envelope.js';

const START_DELAY = 0.06;   // 재생 버튼을 누르고 실제로 소리가 나기까지 둘 여유
const LOOKAHEAD = 0.3;      // 메트로놈은 이만큼 앞까지 미리 예약한다.
const FADE = 0.004;         // 클립 앞뒤의 '틱' 소리를 막는 아주 짧은 페이드

const EQ_BANDS = {
  low: { type: 'lowshelf', frequency: 200 },
  mid: { type: 'peaking', frequency: 1000, Q: 0.8 },
  high: { type: 'highshelf', frequency: 5000 },
};

/* ---------- 채널 ---------- */

/** 소리 크기를 재는 장치. 왼쪽과 오른쪽을 따로 잰다. */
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
  const read = () => analysers.map((analyser) => {
    analyser.getFloatTimeDomainData(data);
    let peak = 0;
    for (let i = 0; i < data.length; i += 1) {
      const value = Math.abs(data[i]);
      if (value > peak) peak = value;
    }
    return peak;
  });
  return { read };
};

/** 트랙 하나의 경로: 위상 → EQ 3대역 → 팬 → 볼륨(페이더) → 볼륨 오토메이션 */
const createChannel = (context, destination, withMeter) => {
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

  input.connect(bands.low).connect(bands.mid).connect(bands.high).connect(panner).connect(fader).connect(auto).connect(destination);
  const meter = withMeter ? createMeter(context, auto) : null;

  /** audible이 false면 뮤트나 다른 트랙의 솔로 때문에 소리를 끈다. */
  const apply = (track, audible = true) => {
    input.gain.value = track.phase ? -1 : 1;
    Object.keys(EQ_BANDS).forEach((key) => { bands[key].gain.value = track.eq?.[key] ?? 0; });
    panner.pan.value = track.pan ?? 0;
    fader.gain.value = audible ? dbToGain(track.volume) : 0;
  };

  const dispose = () => {
    input.disconnect();
    fader.disconnect();
    auto.disconnect();
  };

  return { input, auto, apply, dispose, meter };
};

/* ---------- 클립 예약 ---------- */

/**
 * 재생 구간(pass) 안에 들어오는 클립 부분을 예약한다.
 * pass는 { at: 소리가 나는 오디오 시각, from, to: 프로젝트 위치 } 이다.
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
  return source;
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
};

/* ---------- 엔진 ---------- */

export const createEngine = ({ getProject, library }) => {
  let context = null;
  let master = null;
  let metronome = null;   // 메트로놈 채널
  const channels = new Map();
  let transport = null;   // 재생 중일 때만 있다.
  let recording = null;

  const ensureContext = () => {
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      context = new Context({ latencyHint: 'interactive' });
      master = createChannel(context, context.destination, true);
      metronome = createChannel(context, context.destination, true);
      // 아이폰 무음 스위치가 켜져 있어도 들리게 한다.
      if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
    }
    if (context.state === 'suspended') context.resume();
    return context;
  };

  /** 프로젝트의 트랙과 오디오 경로를 맞춘다. 볼륨, 팬, EQ도 여기서 반영한다. */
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
      if (!channels.has(track.id)) channels.set(track.id, createChannel(context, master.input, true));
      channels.get(track.id).apply(track, isAudible(project, track));
    });
    master.apply(project.master, busAudible(project, 'master'));
    metronome.apply(project.metronomeBus ?? { volume: 0, pan: 0 }, busAudible(project, 'metronome'));
  };

  /* ----- 재생 ----- */

  /** 트랙마다 볼륨 오토메이션 그래프를 이 재생 구간에 예약한다. */
  const scheduleAutomation = (project, pass) => {
    project.tracks.forEach((track) => {
      const channel = channels.get(track.id);
      if (channel) scheduleEnvelope(channel.auto.gain, track.automation?.volume, VOLUME, pass);
    });
  };

  /** 예약해 둔 오토메이션을 모두 지운다. 다른 위치에서 다시 재생하거나 멈출 때 */
  const clearAutomation = () => {
    if (!context) return;
    channels.forEach((channel) => {
      channel.auto.gain.cancelScheduledValues(0);
      channel.auto.gain.setValueAtTime(1, context.currentTime);
    });
  };

  const schedulePass = (pass) => {
    const project = getProject();
    scheduleAutomation(project, pass);
    project.clips.forEach((clip) => {
      const channel = channels.get(clip.trackId);
      const audio = library.bufferFor(clip);
      if (!channel || !audio) return;
      const source = scheduleClip(context, { clip, ...audio }, channel.input, pass);
      if (source) transport.sources.add(source);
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
      if (project.metronome && when >= context.currentTime - 0.005) {
        click(context, metronome.input, when, pass.beat % project.beatsPerBar === 0);
      }
      pass.beat += 1;
    }
  };

  const loopRange = (project, from) => {
    const { loop } = project;
    const usable = loop.on && !recording && loop.end - loop.start > 0.05 && from < loop.end;
    return usable ? loop.end : Infinity;
  };

  const stopSources = () => {
    clearAutomation();
    if (!transport) return;
    transport.sources.forEach((source) => {
      try { source.stop(); } catch { /* 이미 멈췄다. */ }
    });
    transport = null;
  };

  const play = (from) => {
    ensureContext();
    syncMix();
    stopSources();
    const project = getProject();
    const pass = { at: context.currentTime + START_DELAY, from, to: loopRange(project, from) };
    transport = { passes: [pass], sources: new Set() };
    schedulePass(pass);
  };

  const position = () => {
    if (!transport) return null;
    const now = context.currentTime;
    const pass = [...transport.passes].reverse().find((p) => p.at <= now) || transport.passes[0];
    return Math.min(pass.to, pass.from + Math.max(0, now - pass.at));
  };

  /** 화면을 그릴 때마다 부른다. 다음 반복을 이어 붙이고 메트로놈을 예약한다. */
  const tick = () => {
    if (!transport) return;
    const now = context.currentTime;
    const project = getProject();
    const { passes } = transport;
    const last = passes[passes.length - 1];
    const lastEnd = last.at + (last.to - last.from);

    if (Number.isFinite(last.to) && now > lastEnd - 0.5) {
      const { loop } = project;
      const again = loop.on && !recording && loop.end - loop.start > 0.05;
      const next = again
        ? { at: lastEnd, from: loop.start, to: loop.end }
        : { at: lastEnd, from: last.to, to: Infinity };
      schedulePass(next);
      passes.push(next);
    }
    while (passes.length > 1 && now >= passes[1].at) passes.shift();
    passes.forEach((pass) => scheduleClicks(pass, now + LOOKAHEAD));
  };

  const stop = () => stopSources();

  /** 편집한 내용이 바로 들리도록 지금 위치에서 다시 예약한다. */
  const refresh = () => {
    if (transport && !recording) play(position());
  };

  /* ----- 녹음 ----- */

  const startRecording = async (from) => {
    ensureContext();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error('이 브라우저에서는 녹음할 수 없습니다.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    recording = { recorder, stream, chunks, from, startedAt: null };
    recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
    play(from);
    const pass = transport.passes[0];
    recorder.onstart = () => {
      // 녹음이 시작된 오디오 시각을 프로젝트 위치로 바꿔 둔다.
      recording.startedAt = pass.from + (context.currentTime - pass.at);
    };
    recorder.start();
  };

  /** 녹음을 끝내고 녹음된 파일과 놓을 위치를 돌려준다. */
  const finishRecording = () => {
    if (!recording) return Promise.resolve(null);
    const { recorder, stream, chunks } = recording;
    const current = recording;
    // 들리는 소리와 들어오는 소리의 지연만큼 앞으로 당긴다.
    const latency = (context.outputLatency || 0) + (context.baseLatency || 0);
    return new Promise((resolve) => {
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recording = null;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const start = (current.startedAt ?? current.from) - latency;
        resolve(blob.size ? { blob, start } : null);
      };
      recorder.stop();
    });
  };

  const isRecording = () => Boolean(recording);

  /* ----- 소리 크기 ----- */

  const levels = () => {
    if (!context) return null;
    return {
      master: master.meter.read(),
      metronome: metronome.meter.read(),
      tracks: new Map([...channels].map(([id, channel]) => [id, channel.meter.read()])),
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
    const offline = new OfflineAudioContext(2, Math.ceil((end + 0.05) * sampleRate), sampleRate);
    const out = createChannel(offline, offline.destination, false);
    out.apply(project.master);   // 마스터 M·S는 재생할 때만 쓴다. 내보내기는 늘 소리를 낸다.

    const pass = { at: 0, from: 0, to: Infinity };
    project.tracks.filter((track) => !onlyTrack || track.id === onlyTrack).forEach((track) => {
      const channel = createChannel(offline, out.input, false);
      channel.apply(track, onlyTrack ? true : isAudible(project, track));
      scheduleEnvelope(channel.auto.gain, track.automation?.volume, VOLUME, pass);
      project.clips
        .filter((clip) => clip.trackId === track.id)
        .forEach((clip) => {
          const audio = library.bufferFor(clip);
          if (audio) scheduleClip(offline, { clip, ...audio }, channel.input, pass);
        });
    });
    return offline.startRendering();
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
    startRecording,
    finishRecording,
    isRecording,
    levels,
    renderMix,
  };
};
