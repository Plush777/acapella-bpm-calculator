// 프로젝트를 파일 하나로 묶고 푼다. 브라우저 저장소(IndexedDB)에도 같은 모양으로 넣는다.
//
// 파일 모양: 'ABPMPRJ1' (8바이트) + 설명 길이 (4바이트) + 설명(JSON) + 소리 파일들을 이어 붙인 것

import { createProject, createTrack } from './project.js';

const MAGIC = 'ABPMPRJ1';
const DB_NAME = 'acapella-playground';
const STORE = 'projects';
const LAST = 'last';

export const EXTENSION = '.abpm';

/** @param {object} project @param {{ id, name, type, bytes }[]} sources */
export const packProject = (project, sources) => {
  const used = new Set(project.clips.map((clip) => clip.sourceId));
  const list = sources.filter((source) => used.has(source.id));
  const header = new TextEncoder().encode(JSON.stringify({
    version: 1,
    project,
    sources: list.map(({ id, name, type, bytes }) => ({ id, name, type, size: bytes.byteLength })),
  }));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, header.byteLength, true);
  return new Blob([MAGIC, size, header, ...list.map((source) => source.bytes)], { type: 'application/octet-stream' });
};

/** 예전 파일이나 빠진 값이 있어도 열리도록 기본값을 채운다. */
const normalize = (project) => ({
  // 스냅, 메트로놈, 박자 같은 값이 없는 예전 파일은 새 프로젝트의 기본값을 쓴다.
  ...createProject(project.bpm),
  ...project,
  loop: { on: false, start: 0, end: 8, ...project.loop },
  master: { volume: 0, ...project.master },
  tempos: { ...project.tempos },
  tracks: project.tracks.map((track, i) => ({ ...createTrack(i), ...track, eq: { low: 0, mid: 0, high: 0, ...track.eq } })),
});

/** @returns {Promise<{ project, sources: { id, name, type, bytes }[] }>} */
export const unpackProject = async (blob) => {
  const bytes = await blob.arrayBuffer();
  const magic = new TextDecoder().decode(bytes.slice(0, 8));
  if (magic !== MAGIC) throw new Error('플레이그라운드 프로젝트 파일이 아닙니다.');
  const headerSize = new DataView(bytes, 8, 4).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.slice(12, 12 + headerSize)));

  let offset = 12 + headerSize;
  const sources = header.sources.map(({ id, name, type, size }) => {
    const part = bytes.slice(offset, offset + size);
    offset += size;
    return { id, name, type, bytes: part };
  });
  return { project: normalize(header.project), sources };
};

/* ---------- 브라우저 저장소 ---------- */

const openDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const transact = async (mode, run) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = run(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).finally(() => db.close());
};

export const saveToBrowser = (blob) => transact('readwrite', (store) => store.put(blob, LAST));

export const loadFromBrowser = () => transact('readonly', (store) => store.get(LAST)).catch(() => null);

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
