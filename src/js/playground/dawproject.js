// 프로젝트를 DAWproject(.dawproject) 파일로 만든다. Bitwig과 PreSonus가 공개한 DAW 사이 교환 형식이다.
// https://github.com/bitwig/dawproject
//
// 파일 모양: ZIP 안에 project.xml(프로젝트 설명), metadata.xml(제목), audio/ 폴더(소리 WAV)
//
// 옮기는 것: 템포, 박자, 트랙(이름, 색, 볼륨, 팬, 뮤트, 솔로, 3밴드 EQ), 마스터 볼륨,
//           클립(위치, 길이, 잘라 낸 앞부분, 타임 스트레치 비율)
// 옮기지 못하는 것: 위상 반전(형식에 없다), 반복 구간, 메트로놈

import { dbToGain, MIN_DB } from './project.js';
import { encodeWav } from './wav.js';
import { createZip } from './zip.js';
import { safeName } from './project-file.js';

export const DAWPROJECT_EXTENSION = '.dawproject';

// engine.js의 EQ와 같은 주파수다.
const EQ_BANDS = [
  { key: 'low', type: 'lowShelf', freq: 200 },
  { key: 'mid', type: 'bell', freq: 1000, q: 0.8 },
  { key: 'high', type: 'highShelf', freq: 5000 },
];

const xml = (text) => String(text).replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[ch]));

const num = (value) => String(Number(value.toFixed(9)));

const attrs = (map) => Object.entries(map)
  .filter(([, value]) => value !== undefined && value !== null)
  .map(([key, value]) => ` ${key}="${xml(typeof value === 'number' ? num(value) : value)}"`)
  .join('');

const tag = (name, map, children) => (children === undefined
  ? `<${name}${attrs(map)}/>`
  : `<${name}${attrs(map)}>${children}</${name}>`);

/**
 * @param {object} project
 * @param {{ get: (id) => { name, buffer, duration } }} library
 * @param {{ name: string, version: string }} app
 * @returns {{ blob: () => Promise<Blob>, warnings: string[] }}
 */
export const buildDawProject = (project, library, app) => {
  let counter = 0;
  const nextId = () => `id${(counter += 1)}`;
  const beats = (seconds) => (seconds * project.bpm) / 60;
  const volume = (db) => (db <= MIN_DB ? 0 : dbToGain(db));
  const warnings = [];

  // 클립에 쓰인 소리만 WAV로 담는다. 같은 이름이 있으면 번호를 붙인다.
  const files = new Map();      // 소리 id → { path, source }
  const taken = new Set();
  project.clips.forEach((clip) => {
    if (files.has(clip.sourceId)) return;
    const source = library.get(clip.sourceId);
    if (!source) return;
    const base = safeName(source.name.replace(/\.[^.]+$/, ''));
    let path = `audio/${base}.wav`;
    for (let n = 2; taken.has(path.toLowerCase()); n += 1) path = `audio/${base} ${n}.wav`;
    taken.add(path.toLowerCase());
    files.set(clip.sourceId, { path, source });
  });

  const masterId = nextId();

  const channelParams = (item) => [
    tag('Mute', { value: String(Boolean(item.mute)), id: nextId(), name: 'Mute' }),
    tag('Pan', { max: 1, min: 0, unit: 'normalized', value: ((item.pan ?? 0) + 1) / 2, id: nextId(), name: 'Pan' }),
  ];

  const eqDevice = (track) => {
    const eq = track.eq || {};
    if (EQ_BANDS.every(({ key }) => !eq[key])) return '';
    const bands = EQ_BANDS.map(({ key, type, freq, q }) => tag('Band', { type }, [
      tag('Freq', { unit: 'hertz', value: freq, id: nextId(), name: 'Frequency' }),
      tag('Gain', { unit: 'decibel', value: eq[key] || 0, id: nextId(), name: 'Gain' }),
      q ? tag('Q', { unit: 'linear', value: q, id: nextId(), name: 'Q' }) : '',
    ].join(''))).join('');
    return tag('Devices', {}, tag('Equalizer', { deviceName: 'EQ', deviceRole: 'audioFX', loaded: 'true', id: nextId(), name: 'EQ' }, bands));
  };

  const trackIds = new Map();
  const tracks = project.tracks.map((track) => {
    const id = nextId();
    trackIds.set(track.id, id);
    if (track.phase) warnings.push(`'${track.name}' 트랙의 위상 반전은 DAWproject에 담을 수 없어 빠졌습니다.`);
    const channel = tag('Channel', {
      audioChannels: 2, destination: masterId, role: 'regular', solo: String(Boolean(track.solo)), id: nextId(), name: track.name,
    }, [
      eqDevice(track),
      ...channelParams(track),
      tag('Volume', { max: 2, min: 0, unit: 'linear', value: volume(track.volume), id: nextId(), name: 'Volume' }),
    ].join(''));
    return tag('Track', { contentType: 'audio', loaded: 'true', id, name: track.name, color: track.color }, channel);
  });

  const master = tag('Channel', { audioChannels: 2, role: 'master', solo: 'false', id: masterId, name: 'Master' }, [
    tag('Mute', { value: 'false', id: nextId(), name: 'Mute' }),
    tag('Volume', { max: 2, min: 0, unit: 'linear', value: volume(project.master.volume), id: nextId(), name: 'Volume' }),
  ].join(''));

  // 클립 하나: 바깥은 박 단위 위치와 길이, 안쪽 Warps는 늘인 소리의 박 위치를 원본 초 위치에 잇는다.
  const clipXml = (clip) => {
    const file = files.get(clip.sourceId);
    if (!file) return '';
    const { buffer } = file.source;
    const audio = tag('Audio', {
      algorithm: 'stretch', channels: buffer.numberOfChannels, duration: buffer.duration, sampleRate: buffer.sampleRate, id: nextId(),
    }, tag('File', { path: file.path }));
    const warps = tag('Warps', { contentTimeUnit: 'seconds', timeUnit: 'beats', id: nextId() }, [
      audio,
      tag('Warp', { time: 0, contentTime: 0 }),
      tag('Warp', { time: beats(buffer.duration * clip.ratio), contentTime: buffer.duration }),
    ].join(''));
    return tag('Clip', {
      time: beats(clip.start),
      duration: beats(clip.length),
      contentTimeUnit: 'beats',
      playStart: beats(clip.offset),
      fadeTimeUnit: 'beats',
      fadeInTime: 0,
      fadeOutTime: 0,
      name: clip.name,
    }, warps);
  };

  const lanes = project.tracks.map((track) => {
    const clips = project.clips.filter((clip) => clip.trackId === track.id).sort((a, b) => a.start - b.start);
    return tag('Lanes', { track: trackIds.get(track.id), id: nextId() }, tag('Clips', { id: nextId() }, clips.map(clipXml).join('')));
  }).join('');

  const projectXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${tag('Project', { version: '1.0' }, [
    tag('Application', { name: app.name, version: app.version }),
    tag('Transport', {}, [
      tag('Tempo', { max: 666, min: 20, unit: 'bpm', value: project.bpm, id: nextId(), name: 'Tempo' }),
      tag('TimeSignature', { denominator: 4, numerator: project.beatsPerBar, id: nextId() }),
    ].join('')),
    tag('Structure', {}, [...tracks, master].join('')),
    tag('Arrangement', { id: nextId() }, tag('Lanes', { timeUnit: 'beats', id: nextId() }, lanes)),
  ].join(''))}\n`;

  const metadataXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${tag('MetaData', {}, tag('Title', {}, xml(project.name)))}\n`;

  const audioFiles = [...files.values()].map(({ path, source }) => ({ path, wav: encodeWav(source.buffer) }));
  return {
    warnings,
    /** WAV를 바이트로 읽어 ZIP으로 묶는다. */
    blob: async () => createZip([
      { name: 'project.xml', data: projectXml },
      { name: 'metadata.xml', data: metadataXml },
      ...await Promise.all(audioFiles.map(async ({ path, wav }) => ({ name: path, data: new Uint8Array(await wav.arrayBuffer()) }))),
    ]),
  };
};
