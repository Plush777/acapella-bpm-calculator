// 프로젝트를 파일 하나로 묶고 푼다. 브라우저 저장소(IndexedDB)에도 같은 모양으로 넣는다.
//
// 파일 모양: 'ABPMPRJ1' (8바이트) + 설명 길이 (4바이트) + 설명(JSON) + 소리 파일들을 이어 붙인 것
// DJ 패드 효과음은 이 파일에서 MP3를 바로 꺼내 가지 못하게 암호화해 넣고, 설명의 그 소리에 sealed: true를 적는다.

import { seal, unseal } from './dj-seal.js';
import { normalizePlugins } from './plugins.js';
import { createProject, createTrack, normalizeFormat } from './project.js';
import { normalizeTempoChanges } from './tempo-map.js';

const MAGIC = 'ABPMPRJ1';
const DB_NAME = 'acapella-playground';
const STORE = 'projects';
const LAST = 'last';

// DJ 패드 효과음의 열쇠(32글자). 바꾸면 그 전에 저장한 프로젝트의 효과음을 풀 수 없으므로 바꾸지 않는다.
const PAD_KEY = new TextEncoder().encode('.wavmix playground dj pad sound1');

export const EXTENSION = '.abpm';

/** @param {object} project @param {{ id, name, type, bytes }[]} sources */
export const packProject = (project, sources) => {
  const used = new Set(project.clips.map((clip) => clip.sourceId));
  const list = sources.filter((source) => used.has(source.id)).map(({ id, name, type, bytes }) => (
    /dj-pad/.test(type) ? { id, name, type, bytes: seal(bytes, PAD_KEY), sealed: true } : { id, name, type, bytes }));
  const header = new TextEncoder().encode(JSON.stringify({
    version: 1,
    project,
    sources: list.map(({ bytes, ...source }) => ({ ...source, size: bytes.byteLength })),
  }));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, header.byteLength, true);
  return new Blob([MAGIC, size, header, ...list.map((source) => source.bytes)], { type: 'application/octet-stream' });
};

/** 마스터와 메트로놈에서 팬을 뺀다. 두 칸의 팬 노브는 꺼져 있어 돌릴 수 없으므로, 예전에 팬을 돌려 저장한 파일도 가운데로 연다. */
const withoutPan = ({ pan, ...bus } = {}) => bus;

/** 예전 파일이나 빠진 값이 있어도 열리도록 기본값을 채운다. */
const normalize = (project) => ({
  // 스냅, 메트로놈, 박자 같은 값이 없는 예전 파일은 새 프로젝트의 기본값을 쓴다.
  ...createProject(project.bpm),
  ...project,
  tempoChanges: normalizeTempoChanges(project.tempoChanges),   // 중간에 템포를 바꾸는 기능 전에 만든 파일에는 없다.
  loop: { on: false, start: 0, end: 8, ...project.loop },
  // mute, solo가 없는 예전 파일은 켜짐, 솔로 아님
  master: { volume: 0, mute: false, solo: false, ...withoutPan(project.master) },
  metronomeBus: { volume: 0, solo: false, ...withoutPan(project.metronomeBus) },
  tempos: { ...project.tempos },
  keys: { ...project.keys },   // 원본 키를 고르는 기능 전에 만든 파일에는 없다.
  exportFormat: normalizeFormat(project.exportFormat),   // 이 값이 없는 예전 파일은 44.1kHz · 16비트
  tracks: project.tracks.map((track, i) => ({
    ...createTrack(i),
    ...track,
    eq: { low: 0, mid: 0, high: 0, ...track.eq },
    plugins: normalizePlugins(track.plugins),   // 플러그인이 없던 예전 파일은 빈 목록
    // 오토메이션이 없던 예전 파일, 팬 그래프와 레인 목록이 없던 예전 파일
    automation: { volume: [], pan: [], lanes: ['volume'], read: { volume: true }, ...track.automation },
  })),
});

/** @returns {Promise<{ project, sources: { id, name, type, bytes }[] }>} */
export const unpackProject = async (blob) => {
  const bytes = await blob.arrayBuffer();
  const magic = new TextDecoder().decode(bytes.slice(0, 8));
  if (magic !== MAGIC) throw new Error('플레이그라운드 프로젝트 파일이 아닙니다.');
  const headerSize = new DataView(bytes, 8, 4).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.slice(12, 12 + headerSize)));

  let offset = 12 + headerSize;
  const sources = header.sources.map(({ id, name, type, size, sealed }) => {
    const part = bytes.slice(offset, offset + size);
    offset += size;
    return { id, name, type, bytes: sealed ? unseal(part, PAD_KEY) : part };   // 암호화하기 전에 저장한 파일에는 sealed가 없다.
  });
  return { project: normalize(header.project), sources };
};

/* ---------- 브라우저 저장소: 저장한 프로젝트 목록 ---------- */
//
// 프로젝트마다 한 칸씩 저장한다. 칸 모양: { id, name, savedAt, clips, tracks, size, blob }
// 예전에는 'projects' 저장소의 'last' 칸 하나에만 저장했다. 처음 열 때 그 칸을 목록으로 옮긴다.

const SAVES = 'saves';
const CURRENT_KEY = 'acapella-playground-current';   // 마지막으로 열거나 저장한 칸 id (localStorage)

const openDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 2);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    if (!db.objectStoreNames.contains(SAVES)) db.createObjectStore(SAVES, { keyPath: 'id' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** 요청이 받아들여졌을 때가 아니라 다 쓴 다음(oncomplete)에 끝난다. 저장 공간이 모자라면 요청이 성공한 뒤에도 취소된다(onabort). */
const transact = async (name, mode, run) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const request = run(tx.objectStore(name));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);   // 요청이 실패했을 때도 여기로 온다
  }).finally(() => db.close());
};

/** 파일 앞머리의 설명(JSON)만 읽는다. 소리는 읽지 않는다. */
const readHeader = async (blob) => {
  const head = await blob.slice(0, 12).arrayBuffer();
  if (new TextDecoder().decode(head.slice(0, 8)) !== MAGIC) throw new Error('플레이그라운드 프로젝트 파일이 아닙니다.');
  const size = new DataView(head, 8, 4).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(await blob.slice(12, 12 + size).arrayBuffer()));
  return { header, size };
};

/** 소리는 그대로 두고 파일 안의 프로젝트 이름만 바꾼다. */
const renameBlob = async (blob, name) => {
  const { header, size } = await readHeader(blob);
  const next = new TextEncoder().encode(JSON.stringify({ ...header, project: { ...header.project, name } }));
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, next.byteLength, true);
  return new Blob([MAGIC, length, next, blob.slice(12 + size)], { type: blob.type || 'application/octet-stream' });
};

const describe = ({ blob, ...meta }) => meta;

/** 저장한 프로젝트 목록. 최근에 저장한 것부터. 소리 데이터는 빼고 돌려준다. */
export const listSaves = async () => {
  const all = await transact(SAVES, 'readonly', (store) => store.getAll());
  return all.map(describe).sort((a, b) => b.savedAt - a.savedAt);
};

export const getSave = (id) => transact(SAVES, 'readonly', (store) => store.get(id));

/** 프로젝트를 칸에 넣는다. 같은 id가 있으면 덮어쓴다. savedAt은 클라우드에서 받을 때 올린 시각을 그대로 쓰려고 넘긴다. */
export const putSave = async (id, project, blob, savedAt = Date.now()) => {
  const entry = {
    id,
    name: project.name,
    savedAt,
    clips: project.clips.length,
    tracks: project.tracks.length,
    size: blob.size,
    blob,
  };
  await transact(SAVES, 'readwrite', (store) => store.put(entry));
  return describe(entry);
};

export const deleteSave = (id) => transact(SAVES, 'readwrite', (store) => store.delete(id));

/** 칸의 이름을 바꾼다. 다음에 열거나 파일로 받을 때도 새 이름이 되도록 파일 안 이름도 바꾼다. */
export const renameSave = async (id, name) => {
  const entry = await getSave(id);
  if (!entry) return;
  const blob = await renameBlob(entry.blob, name);
  await transact(SAVES, 'readwrite', (store) => store.put({ ...entry, name, blob }));
};

/**
 * 예전 방식으로 하나만 저장해 둔 프로젝트가 있으면 목록으로 옮기고 그 칸의 id를 돌려준다. 망가진 저장이면 옮기지 않고 지운다.
 * 저장 공간이 모자라 옮기지 못하면 오류를 내고, 예전 것은 다음에 옮길 수 있게 남겨 둔다.
 */
export const migrateLegacy = async (id) => {
  const blob = await transact(STORE, 'readonly', (store) => store.get(LAST)).catch(() => null);
  if (!blob) return null;
  const project = await readHeader(blob).then(({ header }) => normalize(header.project)).catch(() => null);
  if (project) await putSave(id, project, blob);
  await transact(STORE, 'readwrite', (store) => store.delete(LAST));
  return project ? id : null;
};

export const getCurrentSave = () => {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
};

export const setCurrentSave = (id) => {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id);
    else localStorage.removeItem(CURRENT_KEY);
  } catch {
    // 저장하지 못하면 다음에 빈 프로젝트로 시작할 뿐이다.
  }
};

/* ---------- 파일 내려받기 ---------- */

export const download = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const safeName = (name) => (name || '프로젝트').replace(/[\\/:*?"<>|]+/g, '_').trim() || '프로젝트';
