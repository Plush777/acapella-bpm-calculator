// 프로젝트 파일에서 읽은 값을 다듬는다. 파일은 다른 사람이 만든 것이거나 망가진 것일 수 있어서, 적힌 값을 그대로 믿지 않는다.
//
// - 없는 값은 처음 값으로 채운다. 그 기능이 생기기 전에 만든 예전 파일도 그래서 열린다.
// - 숫자는 숫자가 맞는지 보고, 범위 밖이면 끝 값으로 맞춘다. 템포나 박자가 0이면 마디 눈금을 끝없이 그리다가 화면이 멈춘다.
// - id와 색은 이 앱이 쓰는 모양만 받는다. 화면의 HTML에 들어가는 값이라, 다른 글을 넣어 둔 파일을 열면 그 글이 코드로 실행될 수 있다.
//
// 모르는 이름의 값은 지우지 않고 그대로 둔다. 새 판에서 더한 값을 예전 판에서 열었다가 저장해도 사라지지 않는다.
// 순수 함수만 둔다. 소개 영상을 찍는 스크립트가 project-file.js를 Node에서 불러온다.

import { AUTO_PARAMS, CLIP_GAIN, SHAPES } from './envelope.js';
import { normalizePlugins } from './plugins.js';
import {
  clamp, createProject, createTrack, MAX_DB, MAX_RATIO, MIN_DB, MIN_RATIO, newId, normalizeFormat, pitchOf,
} from './project.js';
import { coherenceOf, modeOf } from './stretch-modes.js';
import { MAX_BPM, MIN_BPM, normalizeTempoChanges } from './tempo-map.js';

const MAX_TIME = 24 * 60 * 60;   // 클립과 반복 구간을 둘 수 있는 가장 먼 자리(초). 터무니없이 먼 값도 눈금을 그리다가 멈추게 한다.
const MAX_BEATS = 16;            // 한 마디의 박 수
const EQ_DB = 12;                // 콘솔 EQ 노브의 범위(위아래로 dB)

const ID = /^[\w:-]+$/;               // newId가 짓는 모양(영문자와 숫자)을 넉넉히 받는다
const COLOR = /^#[0-9a-f]{6}$/i;

const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
const asList = (value) => (Array.isArray(value) ? value : []);
const asText = (value, fallback) => (typeof value === 'string' ? value : fallback);
const asId = (value, fallback) => (ID.test(asText(value, '')) ? value : fallback);

/** 숫자가 아니면 fallback, 범위 밖이면 끝 값 */
const asNumber = (value, fallback, min, max) => (Number.isFinite(value) ? clamp(value, min, max) : fallback);

/** 그래프의 점들. 시간이나 값이 숫자가 아닌 점은 빼고 시간 순서로 둔다. 값의 범위는 그래프의 눈금(scale)이 정한다. */
const cleanPoints = (saved, { min, max }) => asList(saved)
  .filter((point) => Number.isFinite(point?.t) && Number.isFinite(point.db))
  .map(({ shape, ...point }) => ({
    ...point, db: clamp(point.db, min, max), ...(Object.hasOwn(SHAPES, asText(shape, '')) && { shape }),
  }))
  .sort((a, b) => a.t - b.t);

const cleanTrack = (saved, i) => {
  const track = asObject(saved);
  const base = createTrack(i);
  const eq = asObject(track.eq);
  const band = (value) => asNumber(value, 0, -EQ_DB, EQ_DB);
  // 오토메이션이 없던 예전 파일, 팬 그래프와 레인 목록이 없던 예전 파일
  const automation = { volume: [], pan: [], lanes: ['volume'], read: { volume: true }, ...asObject(track.automation) };
  const graphs = AUTO_PARAMS.filter(({ key }) => automation[key]).map(({ key, scale }) => [key, cleanPoints(automation[key], scale)]);
  return {
    ...base,
    ...track,
    id: asId(track.id, base.id),
    name: asText(track.name, base.name),
    color: COLOR.test(asText(track.color, '')) ? track.color : base.color,
    volume: asNumber(track.volume, 0, MIN_DB, MAX_DB),
    pan: asNumber(track.pan, 0, -1, 1),
    mute: Boolean(track.mute),
    solo: Boolean(track.solo),
    phase: Boolean(track.phase),
    eq: { low: band(eq.low), mid: band(eq.mid), high: band(eq.high) },
    plugins: normalizePlugins(track.plugins),   // 플러그인이 없던 예전 파일은 빈 목록
    automation: {
      ...automation,
      ...Object.fromEntries(graphs),
      lanes: asList(automation.lanes),
      // 항목별로 나누기 전의 예전 파일은 true/false 하나다(envelope.js의 isReading).
      read: typeof automation.read === 'object' ? asObject(automation.read) : automation.read !== false,
    },
  };
};

/** 자리와 길이를 읽을 수 있는 클립인지. 아니면 놓을 곳을 알 수 없어 뺀다. */
const isPlaced = (clip) => Number.isFinite(clip?.start) && Number.isFinite(clip.length) && clip.length > 0;

const cleanClip = (clip, trackId) => ({
  ...clip,
  id: asId(clip.id, newId('c')),
  trackId,
  name: asText(clip.name, '클립'),
  start: clamp(clip.start, 0, MAX_TIME),
  offset: asNumber(clip.offset, 0, 0, MAX_TIME),
  length: Math.min(clip.length, MAX_TIME),
  ratio: asNumber(clip.ratio, 1, MIN_RATIO, MAX_RATIO),
  pitch: pitchOf(clip),
  stretchMode: modeOf(clip),   // 늘이기 방식을 고르는 기능 전에 만든 파일에는 없다.
  coherence: coherenceOf(clip),
  gain: cleanPoints(clip.gain, CLIP_GAIN),
});

/** 마스터와 메트로놈 칸. 두 칸의 팬 노브는 꺼져 있어 돌릴 수 없으므로 팬은 뺀다. 예전에 팬을 돌려 저장한 파일도 가운데로 연다. */
const cleanBus = (saved) => {
  const { pan, ...bus } = asObject(saved);
  return { ...bus, volume: asNumber(bus.volume, 0, MIN_DB, MAX_DB), solo: Boolean(bus.solo) };
};

const cleanLoop = (saved) => {
  const loop = asObject(saved);
  const start = asNumber(loop.start, 0, 0, MAX_TIME);
  return { on: Boolean(loop.on), start, end: Math.max(start, asNumber(loop.end, 8, 0, MAX_TIME)) };
};

/** 원본 소리마다 적어 둔 값(템포, 키) 가운데 쓸 수 있는 것만 남긴다. */
const keepUsable = (saved, usable) => Object.fromEntries(Object.entries(asObject(saved)).filter(([, value]) => usable(value)));

const isTempo = (tempo) => Number.isFinite(tempo?.bpm) && tempo.bpm >= MIN_BPM && tempo.bpm <= MAX_BPM;
const isKey = (key) => Number.isInteger(key?.tonic) && key.tonic >= 0 && key.tonic < 12 && ['major', 'minor'].includes(key.mode);

/** 파일에서 읽은 프로젝트(JSON)를 이 앱이 쓸 수 있는 모양으로 다듬는다. */
export const normalizeProject = (saved) => {
  const project = asObject(saved);
  const bpm = asNumber(project.bpm, 120, MIN_BPM, MAX_BPM);
  const base = createProject(bpm);   // 스냅, 메트로놈, 박자 같은 값이 없는 예전 파일은 새 프로젝트의 기본값을 쓴다.
  const savedTracks = asList(project.tracks);
  const tracks = savedTracks.map(cleanTrack);
  const trackIds = new Map(savedTracks.map((track, i) => [track?.id, tracks[i].id]));   // 새 id를 받은 트랙의 클립도 따라가게
  return {
    ...base,
    ...project,
    name: asText(project.name, base.name),
    bpm,
    tempoChanges: normalizeTempoChanges(project.tempoChanges),   // 중간에 템포를 바꾸는 기능 전에 만든 파일에는 없다.
    beatsPerBar: Number.isInteger(project.beatsPerBar) ? clamp(project.beatsPerBar, 1, MAX_BEATS) : base.beatsPerBar,
    metronome: Boolean(project.metronome ?? base.metronome),
    snap: Boolean(project.snap ?? base.snap),
    loop: cleanLoop(project.loop),
    master: { ...cleanBus(project.master), mute: Boolean(project.master?.mute) },   // 마스터 뮤트가 없던 예전 파일은 켜짐
    metronomeBus: cleanBus(project.metronomeBus),
    tempos: keepUsable(project.tempos, isTempo),
    keys: keepUsable(project.keys, isKey),   // 원본 키를 고르는 기능 전에 만든 파일에는 없다.
    exportFormat: normalizeFormat(asObject(project.exportFormat)),   // 이 값이 없는 예전 파일은 44.1kHz, 16비트
    tracks,
    clips: asList(project.clips)
      .filter((clip) => isPlaced(clip) && trackIds.has(clip.trackId))
      .map((clip) => cleanClip(clip, trackIds.get(clip.trackId))),
  };
};
