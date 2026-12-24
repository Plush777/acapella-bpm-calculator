// 불러온 소리를 모아 둔다. 원본 파일, 풀어 놓은 소리, 파형 요약, 늘이거나 피치를 조절한 소리를 함께 보관한다.

import { newId, pitchOf } from './project.js';
import { bpmFromName, estimateBpm } from './tempo.js';
import { keyFromName } from './key.js';
import { keyFromTag } from './key-tag.js';

const PEAK_SAMPLES = 256;   // 파형 요약 한 칸에 담는 샘플 수

/** 파형을 그릴 때 쓰는 요약. 칸마다 가장 큰 소리 크기를 담는다. DJ 모드의 곡 목록(dj-songs.js)도 쓴다. */
export const computePeaks = (buffer) => {
  const count = Math.ceil(buffer.length / PEAK_SAMPLES);
  const peaks = new Float32Array(count);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let p = 0; p < count; p += 1) {
      let max = peaks[p];
      const end = Math.min(data.length, (p + 1) * PEAK_SAMPLES);
      for (let i = p * PEAK_SAMPLES; i < end; i += 1) {
        const value = Math.abs(data[i]);
        if (value > max) max = value;
      }
      peaks[p] = max;
    }
  }
  return { peaks, perPeak: PEAK_SAMPLES / buffer.sampleRate };
};

// 늘인 비율과 피치가 같은 클립은 만든 소리를 함께 쓴다.
const renderKey = (clip) => `${clip.ratio.toFixed(5)}|${pitchOf(clip)}`;

/** 원본 소리를 그대로 쓰는 클립인지(늘이지도 피치를 조절하지도 않았는지) */
const isPlain = (clip) => Math.abs(clip.ratio - 1) < 1e-6 && !pitchOf(clip);

export const createLibrary = () => {
  const sources = new Map();
  const listeners = new Set();
  const jobs = new Map();
  let worker = null;
  let jobCounter = 0;

  const notify = () => listeners.forEach((listener) => listener());

  const getWorker = () => {
    if (!worker) {
      worker = new Worker(new URL('./stretch-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const job = jobs.get(data.id);
        jobs.delete(data.id);
        if (job) job.resolve(data.channels);
      };
    }
    return worker;
  };

  const runStretch = (buffer, ratio, pitch) => {
    jobCounter += 1;
    const id = jobCounter;
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
    return new Promise((resolve) => {
      jobs.set(id, { resolve });
      getWorker().postMessage(
        { id, channels, ratio, pitch, sampleRate: buffer.sampleRate },
        channels.map((channel) => channel.buffer),
      );
    }).then((result) => {
      const out = new AudioBuffer({
        length: result[0].length,
        numberOfChannels: result.length,
        sampleRate: buffer.sampleRate,
      });
      result.forEach((channel, c) => out.copyToChannel(channel, c));
      return out;
    });
  };

  // 키 감지 워커(key-worker.js). 늘이기 워커와 따로 두어 서로 기다리지 않게 한다.
  let keyWorker = null;
  const keyJobs = new Map();

  /** 소리의 키를 워커에서 감지한다. 감지하지 못하면 null로 끝난다. */
  const runDetectKey = (buffer) => {
    if (!keyWorker) {
      keyWorker = new Worker(new URL('./key-worker.js', import.meta.url), { type: 'module' });
      keyWorker.onmessage = ({ data }) => {
        keyJobs.get(data.id)?.(data.key);
        keyJobs.delete(data.id);
      };
    }
    jobCounter += 1;
    const id = jobCounter;
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
    return new Promise((resolve) => {
      keyJobs.set(id, resolve);
      keyWorker.postMessage({ id, channels, sampleRate: buffer.sampleRate }, channels.map((channel) => channel.buffer));
    });
  };

  /**
   * 파일 내용을 풀어 소리로 만든다. 보관은 따로 한다(keep). 풀리는 대로 보관하면, 나머지를 푸는 동안 다른 탭을 닫을 때
   * 아직 어느 클립도 쓰지 않는 소리로 보여 지워진다(prune).
   * @param {ArrayBuffer} bytes 원본 파일 그대로. 프로젝트를 저장할 때 다시 쓴다.
   */
  const decode = async (context, { name, bytes, type = '', id = newId('s') }) => {
    const buffer = await context.decodeAudioData(bytes.slice(0));
    const source = { id, name, type, bytes, buffer, duration: buffer.duration, ...computePeaks(buffer), stretched: new Map() };
    // DJ 패드 효과음(type에 dj-pad가 붙은 것)은 박자도 음높이도 없는 짧은 소리라 템포와 키를 찾지 않는다.
    // 찾으면 클립에 엉뚱한 BPM과 키가 붙고, 키 감지가 끝날 때 재생을 다시 예약하느라 녹화 중 소리가 끊긴다.
    if (/dj-pad/.test(type)) {
      Object.assign(source, { bpm: null, bpmFrom: 'detect', key: null, keyFrom: 'detect' });
      return source;
    }
    // 원본 템포: 파일 이름에 있으면 그 값을, 없으면 소리를 분석해 어림한다.
    const named = bpmFromName(name);
    source.bpm = named ?? estimateBpm(source.peaks, source.perPeak);
    source.bpmFrom = named ? 'name' : 'detect';
    // 원본 키: 파일 태그에 적힌 값, 파일 이름의 값 순으로 쓰고, 둘 다 없으면 소리를 분석해 자동으로 감지한다.
    // 감지는 워커에서 하고, 끝나면 화면을 다시 그린다(그동안은 키를 모르는 것으로 보인다).
    const taggedKey = keyFromTag(bytes);
    const namedKey = taggedKey ? null : keyFromName(name);
    source.key = taggedKey ?? namedKey;
    source.keyFrom = (taggedKey && 'tag') || (namedKey && 'name') || 'detect';
    if (!source.key) {
      runDetectKey(buffer).then((key) => {
        source.key = key;
        notify();
      });
    }
    return source;
  };

  /** 푼 소리를 보관한다. 이때부터 클립에서 쓸 수 있다. */
  const keep = (source) => {
    sources.set(source.id, source);
    return source;
  };

  const get = (id) => sources.get(id);

  /**
   * 클립에서 쓸 소리. 늘이거나 피치를 조절한 소리가 아직 준비되지 않았으면 원본을 돌려주고, 계산을 시작한다.
   * @returns {{ buffer: AudioBuffer, ready: boolean }}
   */
  const bufferFor = (clip) => {
    const source = sources.get(clip.sourceId);
    if (!source) return null;
    if (isPlain(clip)) return { buffer: source.buffer, ready: true };

    const entry = source.stretched.get(renderKey(clip));
    if (entry?.buffer) return { buffer: entry.buffer, ready: true };
    if (!entry) prepare(clip);
    return { buffer: source.buffer, ready: false };
  };

  /** 늘이거나 피치를 조절한 소리를 미리 계산한다. 끝나면 구독자에게 알린다. */
  const prepare = (clip) => {
    const source = sources.get(clip.sourceId);
    if (!source || isPlain(clip)) return Promise.resolve();
    const key = renderKey(clip);
    const existing = source.stretched.get(key);
    if (existing) return existing.promise;

    const entry = { buffer: null, promise: null };
    entry.promise = runStretch(source.buffer, clip.ratio, pitchOf(clip)).then((buffer) => {
      entry.buffer = buffer;
      notify();
    });
    source.stretched.set(key, entry);
    notify();
    return entry.promise;
  };

  const isPending = (clip) => {
    const entry = sources.get(clip.sourceId)?.stretched.get(renderKey(clip));
    return Boolean(entry && !entry.buffer);
  };

  /** 쓰지 않는 소리와, 늘이거나 피치를 조절한 소리를 지운다. */
  const prune = (clips) => {
    const used = new Map();
    clips.forEach((clip) => {
      if (!used.has(clip.sourceId)) used.set(clip.sourceId, new Set());
      used.get(clip.sourceId).add(renderKey(clip));
    });
    [...sources.keys()].forEach((id) => {
      if (!used.has(id)) {
        sources.delete(id);
        return;
      }
      const keys = used.get(id);
      const { stretched } = sources.get(id);
      [...stretched.keys()].forEach((key) => {
        if (!keys.has(key) && stretched.get(key).buffer) stretched.delete(key);
      });
    });
  };

  const clear = () => sources.clear();

  const all = () => [...sources.values()];

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { decode, keep, get, all, bufferFor, prepare, isPending, prune, clear, subscribe };
};
