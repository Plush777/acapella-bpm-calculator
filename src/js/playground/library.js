// 불러온 소리를 모아 둔다. 원본 파일, 풀어 놓은 소리, 파형 요약, 늘이거나 피치를 조절한 소리를 함께 보관한다.

import { isPlain, newId, pitchOf } from './project.js';
import { coherenceOf, modeKey, modeOf } from './stretch-modes.js';
import { bpmFromName, estimateBpm } from './tempo.js';
import { keyFromName } from './key.js';
import { keyFromTag } from './key-tag.js';

const PEAK_SAMPLES = 256;   // 파형 요약 한 칸에 담는 샘플 수

/** 파형을 그릴 때 쓰는 요약. 칸마다 가장 큰 소리 크기를 담는다. 믹스의 곡 목록(dj-songs.js)도 쓴다. */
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

// 만든 소리의 길이와 음높이. 방식만 다른 소리끼리는 이것이 같다.
const shapeKey = (clip) => `${clip.ratio.toFixed(5)}|${pitchOf(clip)}|`;

// 늘인 비율과 피치, 방식이 같은 클립은 만든 소리를 함께 쓴다.
const renderKey = (clip) => shapeKey(clip) + modeKey(clip);

// 메모리와 코어가 넉넉한 기기에서는 클립 둘을 함께 늘이고, 실행 취소에 쓸 소리도 더 많이 남겨 둔다. 메모리 크기를 알려 주지 않는 브라우저는 적은 것으로 본다.
const ROOMY = navigator.deviceMemory >= 8 && navigator.hardwareConcurrency >= 6;
const SPARE_BYTES = (ROOMY ? 300 : 100) * 2 ** 20;   // 지금 쓰지 않는 만든 소리를 남겨 두는 크기. 4분짜리 스테레오 하나가 90MB쯤이다.

/**
 * 워커에 소리를 맡긴다. 한꺼번에 most개까지만 하고 나머지는 기다리게 해서, 베낀 소리가 쌓이지 않고 무엇이 실패했는지도 안다.
 * 실패하면(메모리가 모자라거나 워커 파일을 받지 못했을 때) 그것만 오류로 끝내고, 다음 것은 새 워커에 맡긴다.
 * @param {() => Worker} open 워커를 새로 만드는 함수
 * @param {{ most?: number, pick?: (waiting: object[]) => object }} options pick: 기다리는 일 가운데 다음에 할 것. 없으면 맡긴 순서대로다.
 * @returns {(buffer: AudioBuffer, options?: object) => { done: Promise, stop: () => void }}
 *   stop은 기다리던 일이면 빼고, 하던 일이면 그만둔다. 그러면 done은 null로 끝난다.
 */
const createJobs = (open, { most = 1, pick = ([first]) => first } = {}) => {
  const waiting = new Set();
  const resting = [];   // 일을 마치고 쉬는 워커
  let running = 0;

  const startNext = () => {
    if (running >= most || !waiting.size) return;
    const job = pick([...waiting]);
    waiting.delete(job);
    running += 1;
    let worker = null;
    let over = false;
    const end = (settle, value, reuse = false) => {
      if (over) return;
      over = true;
      running -= 1;
      if (reuse) resting.push(worker);
      else worker?.terminate();
      settle(value);
      queueMicrotask(startNext);   // 여럿을 한꺼번에 그만둘 때, 곧 그만둘 일을 시작하지 않게 뒤로 미룬다.
    };
    job.stop = () => end(job.resolve, null);
    try {
      worker = resting.pop() ?? open();
      worker.onmessage = ({ data }) => end(job.resolve, data, true);
      worker.onerror = (error) => end(job.reject, error);
      worker.onmessageerror = () => end(job.reject, new Error('결과를 읽지 못함'));
      const { buffer, options } = job;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
      worker.postMessage({ ...options, channels, sampleRate: buffer.sampleRate }, channels.map((channel) => channel.buffer));
    } catch (error) {
      end(job.reject, error);
    }
  };

  return (buffer, options) => {
    const job = { buffer, options };
    job.done = new Promise((resolve, reject) => { Object.assign(job, { resolve, reject }); });
    job.stop = () => {
      waiting.delete(job);
      job.resolve(null);
    };
    waiting.add(job);
    queueMicrotask(startNext);
    return job;
  };
};

/** 워커가 만든 채널들을 재생할 수 있는 소리로 바꾼다. */
const toBuffer = (channels, sampleRate) => {
  const out = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate });
  channels.forEach((channel, c) => out.copyToChannel(channel, c));
  return out;
};

/** 소리를 만들지 못한 까닭과 할 일. 워커 파일을 받지 못했을 때는 브라우저가 오류에 글(message)을 주지 않는다. 나머지는 거의 메모리가 모자란 것이다. */
const failText = (error) => (error.message
  ? '메모리가 모자랄 수 있으니 다른 탭이나 앱을 닫고 다시 재생해 보세요.'
  : '인터넷 연결을 확인하고 다시 재생해 보세요. 그래도 안 되면 저장하고 페이지를 새로 고치세요.');

/** 이 브라우저가 풀지 못한 소리를 쓰는 클립에 보일 글 */
const UNREAD_TEXT = '이 브라우저가 이 소리를 열지 못해 들리지 않습니다. 클립과 원본 파일은 저장해도 사라지지 않으니, 소리를 넣었던 브라우저에서 열면 다시 들립니다.';

/**
 * @param {object} options
 * @param {(clip: object, reason: string) => void} options.onFail 늘이거나 피치를 조절하지 못했을 때 부른다.
 * @param {() => object[]} options.inUse 지금 쓰는 클립들(급한 것부터). 여기에 없는 클립의 계산은 그만두고, 만들어 둔 소리는 오래된 것부터 지운다.
 */
export const createLibrary = ({ onFail, inUse }) => {
  const sources = new Map();
  const listeners = new Set();
  let uses = 0;   // 만든 소리를 쓴 순서를 적는 번호

  let telling = false;   // 곧 알리려고 하는지

  /**
   * 달라졌다고 구독자에게 알린다. 프로젝트를 열며 클립을 모두 맡길 때처럼 잇달아 부르면 끝난 뒤 한 번만 알린다.
   * 알릴 때마다 화면을 다시 그리고 재생을 다시 예약하므로, 클립마다 알리면 여는 동안 화면이 멈춘다.
   */
  const notify = () => {
    if (telling) return;
    telling = true;
    queueMicrotask(() => {
      telling = false;
      listeners.forEach((listener) => listener());
    });
  };

  const entryOf = (clip) => sources.get(clip.sourceId)?.stretched.get(renderKey(clip));

  /** 지금 쓰는 클립들의 만든 소리(만드는 중인 것도). 급한 것부터다. */
  const entriesInUse = () => new Set(inUse().map(entryOf).filter(Boolean));

  // 키 감지 워커는 늘이기 워커와 따로 두어 서로 기다리지 않게 한다.
  const stretch = createJobs(() => new Worker(new URL('./stretch-worker.js', import.meta.url), { type: 'module' }), {
    most: ROOMY ? 2 : 1,
    pick: (waiting) => [...entriesInUse()].map((entry) => entry.job).find((job) => waiting.includes(job)) ?? waiting[0],
  });
  const findKey = createJobs(() => new Worker(new URL('./key-worker.js', import.meta.url), { type: 'module' }));

  /** 소리의 키를 워커에서 감지한다. 감지하지 못하면 null로 끝난다. */
  const runDetectKey = (buffer) => findKey(buffer).done.catch(() => null);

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

  /** 푼 소리를 보관한다. 이때부터 클립에서 쓸 수 있다. 같은 프로젝트를 또 열어 벌써 있는 소리면 늘여 둔 것까지 그대로 쓴다. */
  const keep = (source) => {
    const known = sources.get(source.id);
    if (known?.buffer) return known;
    sources.set(source.id, source);
    return source;
  };

  /**
   * 이 브라우저가 풀지 못한 소리(다른 브라우저에서 넣은 AIFF 등)를 파일 그대로 보관한다. buffer가 없는 소리가 된다.
   * 클립은 소리 없이 자리를 지키고, 저장하면 파일이 그대로 들어가서 이 형식을 푸는 브라우저에서 열면 다시 들린다.
   * 같은 프로젝트를 연 다른 탭에서 벌써 풀어 두었으면 그것을 쓴다.
   * @param {{ id, name, type, bytes }} file
   * @param {number} duration 소리의 길이(초). 알 수 없으므로 클립들이 쓰는 데까지로 본다.
   */
  const keepUnread = (file, duration) => {
    const known = sources.get(file.id);
    if (known?.buffer) return;
    sources.set(file.id, {
      ...file, buffer: null, duration: Math.max(duration, known?.duration ?? 0), peaks: new Float32Array(0), perPeak: 1, stretched: new Map(),
      bpm: null, bpmFrom: 'detect', key: null, keyFrom: 'detect',
    });
  };

  const get = (id) => sources.get(id);

  /** 이 브라우저가 풀지 못한 소리를 쓰는 클립인지 */
  const isUnread = (clip) => sources.get(clip.sourceId)?.buffer === null;

  /** 방식만 다르게 만들어 둔 소리 가운데 마지막에 쓴 것. 새 방식의 소리를 만드는 동안 대신 들려준다. */
  const standIn = (stretched, clip) => [...stretched]
    .filter(([key, { buffer }]) => buffer && key.startsWith(shapeKey(clip)))
    .map(([, entry]) => entry)
    .sort((a, b) => b.used - a.used)[0];

  /**
   * 클립에서 쓸 소리. 늘이거나 피치를 조절한 소리가 아직 준비되지 않았으면 계산을 시작하고, 방식만 다른 소리나 원본을 돌려준다.
   * ready가 false면 늘이지 않은 원본이라, 쓰는 쪽이 빠르기를 바꿔 길이를 맞춘다.
   * @returns {{ buffer: AudioBuffer, ready: boolean } | null} 낼 소리가 없으면 null
   */
  const bufferFor = (clip) => {
    const source = sources.get(clip.sourceId);
    if (!source?.buffer) return null;
    if (isPlain(clip)) return { buffer: source.buffer, ready: true };

    const entry = entryOf(clip);
    // 만들지 못한 것(failed)은 여기서 다시 하지 않는다. 재생을 예약할 때마다 불려서 끝없이 되풀이된다.
    if (!entry) prepare(clip);
    const made = entry?.buffer ? entry : standIn(source.stretched, clip);
    if (!made) return { buffer: source.buffer, ready: false };
    made.used = (uses += 1);
    return { buffer: made.buffer, ready: true };
  };

  /** 만든 소리를 지운다. 만드는 중이면 그만둔다. */
  const drop = (stretched, key) => {
    const { job } = stretched.get(key);
    stretched.delete(key);
    job.stop();
  };

  /** 쓰는 클립이 없어진 계산을 그만둔다. 늘이기 비율이나 방식을 잇달아 바꾸면 마지막 것만 만들면 된다. */
  const dropStale = () => {
    const wanted = entriesInUse();
    sources.forEach(({ stretched }) => stretched.forEach((entry, key) => {
      if (!wanted.has(entry) && !entry.buffer && !entry.failed) drop(stretched, key);
    }));
  };

  /** 지금 쓰지 않는 만든 소리(실행 취소하면 다시 쓰는 것 등)가 SPARE_BYTES를 넘으면 쓴 지 오래된 것부터 지운다. 지운 것은 쓸 때 다시 만든다. */
  const dropOld = () => {
    const wanted = entriesInUse();
    let bytes = 0;
    [...sources.values()]
      .flatMap(({ stretched }) => [...stretched].map(([key, entry]) => ({ stretched, key, entry })))
      .filter(({ entry }) => entry.buffer && !wanted.has(entry))
      .sort((a, b) => b.entry.used - a.entry.used)
      .forEach(({ stretched, key, entry: { buffer } }) => {
        bytes += buffer.length * buffer.numberOfChannels * 4;
        if (bytes > SPARE_BYTES) drop(stretched, key);
      });
  };

  /**
   * 늘이거나 피치를 조절한 소리를 미리 계산한다. 끝나면 구독자에게 알린다. 만들지 못했던 것이면 다시 해 본다.
   * 돌려주는 약속은 만들지 못해도 오류 없이 끝난다. 못 만들었는지는 failure로 본다.
   */
  const prepare = (clip) => {
    const source = sources.get(clip.sourceId);
    if (!source?.buffer || isPlain(clip)) return Promise.resolve();
    const existing = entryOf(clip);
    if (existing && !existing.failed) return existing.promise;

    const job = stretch(source.buffer, { ratio: clip.ratio, pitch: pitchOf(clip), mode: modeOf(clip), coherence: coherenceOf(clip) });
    const entry = { buffer: null, failed: null, promise: null, job, used: (uses += 1) };
    entry.promise = job.done.then((channels) => {
      if (!channels) return;   // 그만둔 계산이다.
      entry.buffer = toBuffer(channels, source.buffer.sampleRate);
      dropOld();
    }).catch((error) => {
      entry.failed = failText(error);
      onFail(clip, entry.failed);
    }).then(notify);
    source.stretched.set(renderKey(clip), entry);
    queueMicrotask(dropStale);   // 부른 쪽이 이 클립을 프로젝트에 넣은 다음에 본다.
    notify();
    return entry.promise;
  };

  const isPending = (clip) => {
    const entry = entryOf(clip);
    return Boolean(entry && !entry.buffer && !entry.failed);
  };

  /** 소리를 열지 못했거나, 늘이거나 피치를 조절하지 못한 클립이면 그 까닭과 할 일(화면에 보일 글), 아니면 null */
  const failure = (clip) => (isUnread(clip) ? UNREAD_TEXT : entryOf(clip)?.failed ?? null);

  /** clips가 쓰지 않는 소리와, 늘이거나 피치를 조절한 소리를 지운다. */
  const prune = (clips) => {
    const ids = new Set(clips.map((clip) => clip.sourceId));
    const used = new Set(clips.map(entryOf));
    sources.forEach(({ stretched }, id) => {
      stretched.forEach((entry, key) => { if (!used.has(entry)) drop(stretched, key); });
      if (!ids.has(id)) sources.delete(id);
    });
  };

  const clear = () => sources.clear();

  const all = () => [...sources.values()];

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { decode, keep, keepUnread, get, all, bufferFor, prepare, isPending, isUnread, failure, prune, clear, subscribe };
};
