// 프로젝트의 모양과 계산. 시간 단위는 초, 볼륨은 dB, 팬은 -1(왼쪽)부터 1(오른쪽)까지다.

import { DEFAULT_COHERENCE, DEFAULT_MODE } from './stretch-modes.js';
import { nearestBeatTime, sectionAt } from './tempo-map.js';

export const TRACK_COLORS = ['#4a90e2', '#e2574c', '#57b65f', '#e8a93b', '#9c6ade', '#3fb5c2', '#e5743c', '#8f9ba8'];

export const MIN_DB = -60;          // 이보다 작으면 소리를 끈다.
export const MAX_DB = 6;
export const MIN_RATIO = 0.25;      // 클립을 1/4까지 줄이거나
export const MAX_RATIO = 4;         // 4배까지 늘릴 수 있다.
export const MIN_CLIP = 0.05;
export const MIN_PITCH = -12;       // 피치는 원래 음에서 반음으로 위아래 한 옥타브까지 옮긴다.
export const MAX_PITCH = 12;        // 더 옮기면 보컬이 너무 부자연스러워진다.

let counter = 0;
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const dbToGain = (db) => (db <= MIN_DB ? 0 : 10 ** (db / 20));

export const gainToDb = (gain) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);

export const formatDb = (db) => (db <= MIN_DB || !Number.isFinite(db) ? '-∞' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`);

export const formatPan = (pan) => {
  const value = Math.round(pan * 100);
  if (value === 0) return 'C';
  return value < 0 ? `L${-value}` : `R${value}`;
};

/*
 * 내보내기 형식. 브라우저는 소리를 늘 32비트 float로 계산하고 재생은 장치의 샘플레이트로 하므로,
 * 이 값은 WAV·스템으로 내보낼 때만 쓴다.
 */
export const SAMPLE_RATES = [44100, 48000, 88200, 96000];
export const BIT_DEPTHS = [16, 24, 32];   // 32는 float
export const DEFAULT_FORMAT = { sampleRate: 44100, bitDepth: 16 };

/** 44.1kHz · 24비트 같은 글 */
export const formatText = ({ sampleRate, bitDepth }) => {
  const khz = sampleRate % 1000 ? (sampleRate / 1000).toFixed(1) : String(sampleRate / 1000);
  return `${khz}kHz · ${bitDepth === 32 ? '32비트 float' : `${bitDepth}비트`}`;
};

/** 지원하지 않는 값이면 기본값으로 바꾼다(예전 파일이나 망가진 값). */
export const normalizeFormat = (format = {}) => ({
  sampleRate: SAMPLE_RATES.includes(format.sampleRate) ? format.sampleRate : DEFAULT_FORMAT.sampleRate,
  bitDepth: BIT_DEPTHS.includes(format.bitDepth) ? format.bitDepth : DEFAULT_FORMAT.bitDepth,
});

export const createTrack = (index, name) => ({
  id: newId('t'),
  name: name || `트랙 ${index + 1}`,
  color: TRACK_COLORS[index % TRACK_COLORS.length],
  volume: 0,
  pan: 0,
  mute: false,
  solo: false,
  phase: false,                     // 위상 반전
  eq: { low: 0, mid: 0, high: 0 },  // 각 대역 ±12dB
  plugins: [],                      // 넣은 플러그인. 소리가 지나는 순서대로 [{ type, on, params }] (plugins.js)
  // 오토메이션 그래프. volume: [{ t: 프로젝트 시간(초), db }]. 페이더 뒤에서 한 번 더 곱해진다(envelope.js).
  // pan: 같은 모양이고 db 칸에 -100(L)~100(R)을 담는다. 팬 노브 값에 더해진다.
  // lanes: 레인으로 둔 항목(위에서부터). 레인이 있는 항목의 그래프만 소리에 쓴다. 없던 예전 파일은 볼륨 하나다.
  // read: 항목별 오토메이션 읽기(끄면 그 그래프를 소리에 쓰지 않는다). 예전 파일은 true/false 하나다(envelope.js의 isReading).
  automation: { volume: [], pan: [], lanes: ['volume'], read: { volume: true, pan: true } },
});

export const createProject = (bpm = 120) => ({
  name: '새 프로젝트',
  bpm,                // 처음(1마디)부터의 템포
  tempoChanges: [],   // 그 뒤에 템포가 바뀌는 마디 [{ bar: 마디(0부터), bpm }] (tempo-map.js)
  beatsPerBar: 4,
  metronome: true,
  snap: true,
  loop: { on: false, start: 0, end: (60 / bpm) * 4 * 4 },
  master: { volume: 0, mute: false, solo: false },
  metronomeBus: { volume: 0, solo: false },   // 콘솔의 메트로놈 칸. 켜고 끄기(M)는 metronome이 맡는다.
  tempos: {},   // 원본 소리마다 사용자가 정한 템포 { [원본 id]: { bpm, from } }
  keys: {},     // 원본 소리마다 사용자가 고른 음악 키 { [원본 id]: { tonic: 0(C)~11, mode: 'major' | 'minor', from } }
  exportFormat: { ...DEFAULT_FORMAT },   // WAV·스템 내보내기의 샘플레이트와 비트 깊이
  tracks: [createTrack(0)],
  clips: [],
});

/* ---------- 박자 ---------- */

/** 가장 가까운 박에 붙인다. 템포가 구간마다 다르면 그 자리의 박이다. */
export const snapTime = (project, time, force = false) => (project.snap || force ? nearestBeatTime(project, time) : time);

/** 그 시간의 마디와 박. bar와 inBar(마디 안의 몇 번째 박)는 0부터 세고, phase는 그 박이 지나간 만큼(0~1)이다. */
export const beatAt = (project, time) => {
  const section = sectionAt(project, time);
  const beats = Math.max(0, time - section.start) / section.beat;
  const whole = Math.floor(beats + 1e-9);
  return {
    bar: section.bar + Math.floor(whole / project.beatsPerBar),
    inBar: whole % project.beatsPerBar,
    phase: Math.max(0, beats - whole),
  };
};

/** 1.1.000 형식의 마디.박.틱 */
export const barsBeats = (project, time) => {
  const { bar, inBar, phase } = beatAt(project, time);
  return `${bar + 1}.${inBar + 1}.${String(Math.floor(phase * 960)).padStart(3, '0')}`;
};

export const clock = (time) => {
  const t = Math.max(0, time);
  const minutes = Math.floor(t / 60);
  const seconds = t - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${seconds.toFixed(3).padStart(6, '0')}`;
};

/* ---------- 트랙 ---------- */

/** 퍼포먼스에서 녹화한 효과음 클립이 놓이는 트랙(track.djPads)의 이름 */
export const PAD_TRACK_NAME = 'DJ 효과음';

export const trackOf = (project, id) => project.tracks.find((track) => track.id === id);

export const anySolo = (project) => project.tracks.some((track) => track.solo);

/** 뮤트와 솔로를 따져 실제로 소리가 나는지 */
export const isAudible = (project, track) => !track.mute && (!anySolo(project) || track.solo);

/**
 * 마스터와 메트로놈 칸(버스)의 소리를 낼지. 한쪽을 솔로하면 다른 쪽이 꺼진다.
 * 마스터 M은 마스터를 끄고, 메트로놈 M은 메트로놈 끄기(project.metronome)다.
 * 재생할 때만 쓰고 내보내기에는 쓰지 않는다(마스터를 꺼 둔 채 내보내면 빈 파일이 되므로).
 */
export const busAudible = (project, id) => {
  const master = project.master ?? {};
  const metro = project.metronomeBus ?? {};
  const solo = master.solo || metro.solo;
  if (id === 'master') return !master.mute && (!solo || master.solo);
  return project.metronome && (!solo || metro.solo);
};

/* ---------- 클립 ---------- */

export const clipOf = (project, id) => project.clips.find((clip) => clip.id === id);

export const clipEnd = (clip) => clip.start + clip.length;

export const projectEnd = (project) => project.clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);

const NO_FADE = { length: 0, shape: 'linear' };

/** 원본 길이가 duration인 소스로 만든 새 클립 */
export const createClip = ({ trackId, sourceId, name, start, duration }) => ({
  id: newId('c'),
  trackId,
  sourceId,
  name,
  start: Math.max(0, start),
  offset: 0,            // 늘인 소리에서 클립이 시작하는 위치
  length: duration,     // 클립 길이 (늘인 뒤 기준)
  ratio: 1,             // 늘인 비율. 1.1이면 원본보다 10% 길다.
  pitch: 0,             // 피치(반음). 길이는 그대로 두고 음높이만 바꾼다. 이 값이 없는 예전 파일은 0이다.
  stretchMode: DEFAULT_MODE,      // 늘이거나 피치를 조절할 때 소리를 만드는 방식(stretch-modes.js)
  coherence: DEFAULT_COHERENCE,   // 음높이 일관성(0~100). '믹스 고급' 방식에만 쓴다.
  gain: [],             // 클립 게인 그래프 [{ t: 늘인 소리 안의 시간(offset과 같은 기준), db }]. 비면 0dB
  fadeIn: { ...NO_FADE },    // 페이드 인. 클립 처음부터 잰 길이(초)와 곡선. 이 값이 없는 예전 파일은 페이드가 없다.
  fadeOut: { ...NO_FADE },   // 페이드 아웃. 클립 끝에서부터 잰 길이(초)와 곡선
});

/** 페이드 곡선과 메뉴에 보일 이름. 뜻은 그래프의 구간 모양과 같다(fade.js). */
export const FADE_SHAPES = { linear: '직선', slow: '느린 곡선', fast: '빠른 곡선' };

/** 페이드 두 가지의 이름 */
export const FADES = { fadeIn: '페이드 인', fadeOut: '페이드 아웃' };

/** 빠진 값이나 모르는 곡선이 있어도 쓸 수 있게 채운다. */
const readFade = (fade) => ({
  length: Math.max(0, Number(fade?.length) || 0),
  shape: Object.hasOwn(FADE_SHAPES, fade?.shape ?? '') ? fade.shape : 'linear',
});

/**
 * 클립에 실제로 걸리는 페이드 { fadeIn, fadeOut }. 둘은 겹치지 않는다.
 * 클립 끝을 잘라 두 페이드의 합이 클립보다 길어졌으면 같은 비율로 줄여 맞춘다. 저장한 길이는 그대로라 다시 늘이면 되돌아온다.
 */
export const fadesOf = (clip) => {
  const fadeIn = readFade(clip.fadeIn);
  const fadeOut = readFade(clip.fadeOut);
  const total = fadeIn.length + fadeOut.length;
  if (total <= clip.length) return { fadeIn, fadeOut };
  const fit = clip.length / total;
  return { fadeIn: { ...fadeIn, length: fadeIn.length * fit }, fadeOut: { ...fadeOut, length: fadeOut.length * fit } };
};

/** 한쪽 페이드(side: 'fadeIn', 'fadeOut')를 늘일 수 있는 가장 긴 길이. 반대쪽 페이드 앞에서 멈춘다. */
export const maxFade = (clip, side) => clip.length - fadesOf(clip)[side === 'fadeIn' ? 'fadeOut' : 'fadeIn'].length;

/** 한쪽 페이드의 길이나 곡선(change: { length?, shape? })을 바꾼다. */
export const withFade = (clip, side, change) => {
  const fades = fadesOf(clip);
  const next = { ...fades[side], ...change };
  return { ...clip, ...fades, [side]: { ...next, length: clamp(next.length, 0, maxFade(clip, side)) } };
};

/** 클립을 늘이거나 줄인다. 잘라 낸 위치와 길이, 클립 게인 그래프의 점, 페이드 길이도 같은 비율로 바뀐다. */
export const stretchClip = (clip, ratio) => {
  const next = clamp(ratio, MIN_RATIO, MAX_RATIO);
  const scale = next / clip.ratio;
  const gain = clip.gain?.map((p) => ({ ...p, t: p.t * scale }));
  const { fadeIn, fadeOut } = fadesOf(clip);
  return {
    ...clip,
    ratio: next,
    offset: clip.offset * scale,
    length: clip.length * scale,
    fadeIn: { ...fadeIn, length: fadeIn.length * scale },
    fadeOut: { ...fadeOut, length: fadeOut.length * scale },
    ...(gain && { gain }),
  };
};

/** 클립의 피치(반음). 예전 파일처럼 값이 없으면 0이고, 범위 밖 값은 끝 값으로 맞춘다. */
export const pitchOf = (clip) => clamp(Math.round(clip.pitch) || 0, MIN_PITCH, MAX_PITCH);

/** 길이를 늘이거나 줄인 클립인지. 아니면 길이는 원본 그대로다(피치만 조절했을 수 있다). */
export const isStretched = (clip) => Math.abs(clip.ratio - 1) >= 1e-6;

/** 원본 소리를 그대로 쓰는 클립인지(늘이지도 피치를 조절하지도 않았는지) */
export const isPlain = (clip) => !isStretched(clip) && !pitchOf(clip);

/** 피치를 semitones(반음)로 정한다. 정수로 맞추고, 범위 밖이면 끝 값으로 맞춘다. */
export const transposeClip = (clip, semitones) => ({
  ...clip, pitch: clamp(Math.round(semitones) || 0, MIN_PITCH, MAX_PITCH),
});

/** +3, -2, 0 같은 반음 글 */
export const pitchText = (semitones) => `${semitones > 0 ? '+' : ''}${semitones}`;

/** 오른쪽 끝을 끌어 길이를 바꾼다. 소리가 있는 곳까지만 늘어난다. */
export const trimEnd = (clip, length, duration) => {
  const full = duration * clip.ratio;
  return { ...clip, length: clamp(length, MIN_CLIP, full - clip.offset) };
};

/**
 * 왼쪽 끝을 끌어 시작 위치를 바꾼다. 끝 위치는 그대로다. 소리가 있는 곳까지만 늘어난다.
 * offset은 0보다 작아지지 않게 한다. 끝까지 되돌리면 소수 계산 때문에 -0.0000000000000001 같은 값이 나오는데,
 * 브라우저는 0보다 작은 자리에서 소리를 내지 못하고 재생이 통째로 멈춘다.
 */
export const trimStart = (clip, start) => {
  const end = clipEnd(clip);
  const earliest = Math.max(0, clip.start - clip.offset);
  const latest = Math.max(earliest, end - MIN_CLIP);   // MIN_CLIP보다 짧은 소리는 earliest가 더 뒤에 있다.
  const next = clamp(start, earliest, latest);
  return { ...clip, start: next, offset: Math.max(0, clip.offset + (next - clip.start)), length: end - next };
};

/**
 * time 위치에서 클립을 둘로 나눈다. 앞 조각은 원래 id를 그대로 쓰고, 뒤 조각은 새 id를 받는다.
 * 클립 게인 그래프는 두 조각이 같은 것을 나눠 가진다(점의 시간이 소리 기준이라 자른 자리에서 이어진다).
 * 페이드 인은 앞 조각에, 페이드 아웃은 뒤 조각에 남는다. 페이드 도중을 자르면 그 조각의 길이까지로 짧아진다.
 * 어느 한쪽이 너무 짧아지면 나누지 않고 null을 돌려준다.
 */
export const splitClip = (clip, time) => {
  const cut = time - clip.start;
  if (cut < MIN_CLIP || clip.length - cut < MIN_CLIP) return null;
  const rest = clip.length - cut;
  const { fadeIn, fadeOut } = fadesOf(clip);
  return [
    { ...clip, length: cut, fadeIn: { ...fadeIn, length: Math.min(fadeIn.length, cut) }, fadeOut: { ...NO_FADE } },
    {
      ...clip,
      id: newId('c'),
      start: time,
      offset: clip.offset + cut,
      length: rest,
      fadeIn: { ...NO_FADE },
      fadeOut: { ...fadeOut, length: Math.min(fadeOut.length, rest) },
    },
  ];
};
