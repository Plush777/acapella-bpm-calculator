// 불러온 소리를 모아 둔다. 원본 파일, 풀어 놓은 소리, 파형 요약, 늘이거나 피치를 조절한 소리를 함께 보관한다.

import { newId, pitchOf } from './project.js';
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

// 늘인 비율과 피치가 같은 클립은 만든 소리를 함께 쓴다.
const renderKey = (clip) => `${clip.ratio.toFixed(5)}|${pitchOf(clip)}`;

/** 원본 소리를 그대로 쓰는 클립인지(늘이지도 피치를 조절하지도 않았는지) */
const isPlain = (clip) => Math.abs(clip.ratio - 1) < 1e-6 && !pitchOf(clip);

/**
 * 워커에 소리를 하나씩 차례로 맡긴다. 앞의 것이 끝난 뒤에 다음 것을 보내므로, 베낀 소리가 한꺼번에 쌓이지 않고 무엇이 실패했는지도 안다.
 * 실패하면(메모리가 모자라거나 워커 파일을 받지 못했을 때) 그것만 오류로 끝내고, 다음 것은 새 워커에 맡긴다.
 * @param {() => Worker} open 워커를 새로 만드는 함수
 */
const createJobs = (open) => {
  let worker = null;
  let last = Promise.resolve();

  const send = (buffer, options) => new Promise((resolve, reject) => {
    const fail = (error) => {
      worker.terminate();
      worker = null;
      reject(error);
    };
    worker ??= open();
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = fail;
    worker.onmessageerror = () => fail(new Error('결과를 읽지 못함'));
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
    worker.postMessage({ ...options, channels, sampleRate: buffer.sampleRate }, channels.map((channel) => channel.buffer));
  });

  return (buffer, options) => {
    const job = last.then(() => send(buffer, options));
    last = job.catch(() => {});
    return job;
  };
};

/** 소리를 만들지 못한 까닭과 할 일. 워커 파일을 받지 못했을 때는 브라우저가 오류에 글(message)을 주지 않는다. 나머지는 거의 메모리가 모자란 것이다. */
const failText = (error) => (error.message
  ? '메모리가 모자랄 수 있으니 다른 탭이나 앱을 닫고 다시 재생해 보세요.'
  : '인터넷 연결을 확인하고 다시 재생해 보세요. 그래도 안 되면 저장하고 페이지를 새로 고치세요.');

/** 이 브라우저가 풀지 못한 소리를 쓰는 클립에 보일 글 */
const UNREAD_TEXT = '이 브라우저가 이 소리를 열지 못해 들리지 않습니다. 클립과 원본 파일은 저장해도 사라지지 않으니, 소리를 넣었던 브라우저에서 열면 다시 들립니다.';

/** @param {{ onFail: (clip: object, reason: string) => void }} options onFail: 늘이거나 피치를 조절하지 못했을 때 부른다. */
export const createLibrary = ({ onFail }) => {
  const sources = new Map();
  const listeners = new Set();

  const notify = () => listeners.forEach((listener) => listener());

  // 키 감지 워커는 늘이기 워커와 따로 두어 서로 기다리지 않게 한다.
  const stretch = createJobs(() => new Worker(new URL('./stretch-worker.js', import.meta.url), { type: 'module' }));
  const findKey = createJobs(() => new Worker(new URL('./key-worker.js', import.meta.url), { type: 'module' }));

  const runStretch = async (buffer, ratio, pitch) => {
    const result = await stretch(buffer, { ratio, pitch });
    const out = new AudioBuffer({
      length: result[0].length,
      numberOfChannels: result.length,
      sampleRate: buffer.sampleRate,
    });
    result.forEach((channel, c) => out.copyToChannel(channel, c));
    return out;
  };

  /** 소리의 키를 워커에서 감지한다. 감지하지 못하면 null로 끝난다. */
  const runDetectKey = (buffer) => findKey(buffer).catch(() => null);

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

  /**
   * 클립에서 쓸 소리. 늘이거나 피치를 조절한 소리가 아직 준비되지 않았으면 원본을 돌려주고, 계산을 시작한다.
   * @returns {{ buffer: AudioBuffer, ready: boolean } | null} 낼 소리가 없으면 null
   */
  const bufferFor = (clip) => {
    const source = sources.get(clip.sourceId);
    if (!source?.buffer) return null;
    if (isPlain(clip)) return { buffer: source.buffer, ready: true };

    const entry = source.stretched.get(renderKey(clip));
    if (entry?.buffer) return { buffer: entry.buffer, ready: true };
    // 만들지 못한 것(failed)은 여기서 다시 하지 않는다. 재생을 예약할 때마다 불려서 끝없이 되풀이된다.
    if (!entry) prepare(clip);
    return { buffer: source.buffer, ready: false };
  };

  /**
   * 늘이거나 피치를 조절한 소리를 미리 계산한다. 끝나면 구독자에게 알린다. 만들지 못했던 것이면 다시 해 본다.
   * 돌려주는 약속은 만들지 못해도 오류 없이 끝난다. 못 만들었는지는 failure로 본다.
   */
  const prepare = (clip) => {
    const source = sources.get(clip.sourceId);
    if (!source?.buffer || isPlain(clip)) return Promise.resolve();
    const key = renderKey(clip);
    const existing = source.stretched.get(key);
    if (existing && !existing.failed) return existing.promise;

    const entry = { buffer: null, failed: null, promise: null };
    entry.promise = runStretch(source.buffer, clip.ratio, pitchOf(clip)).then((buffer) => {
      entry.buffer = buffer;
    }, (error) => {
      entry.failed = failText(error);
      onFail(clip, entry.failed);
    }).then(notify);
    source.stretched.set(key, entry);
    notify();
    return entry.promise;
  };

  const entryOf = (clip) => sources.get(clip.sourceId)?.stretched.get(renderKey(clip));

  const isPending = (clip) => {
    const entry = entryOf(clip);
    return Boolean(entry && !entry.buffer && !entry.failed);
  };

  /** 소리를 열지 못했거나, 늘이거나 피치를 조절하지 못한 클립이면 그 까닭과 할 일(화면에 보일 글), 아니면 null */
  const failure = (clip) => (isUnread(clip) ? UNREAD_TEXT : entryOf(clip)?.failed ?? null);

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
        const { buffer, failed } = stretched.get(key);
        if (!keys.has(key) && (buffer || failed)) stretched.delete(key);
      });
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
