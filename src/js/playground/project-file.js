// 프로젝트를 파일 하나로 묶고 푼다. 브라우저 저장소(IndexedDB)에도 같은 모양으로 넣는다.
//
// 파일 모양: 'ABPMPRJ1' (8바이트) + 설명 길이 (4바이트) + 설명(JSON) + 소리 파일들을 이어 붙인 것
// DJ 패드 효과음은 이 파일에서 MP3를 바로 꺼내 가지 못하게 암호화해 넣고, 설명의 그 소리에 sealed: true를 적는다.

import { forgetAllSynced, forgetSynced, keepSynced } from './cloud-sync.js';
import { seal, unseal } from './dj-seal.js';
import { normalizeProject } from './project-check.js';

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

/** 설명에 프로젝트와 소리 목록이 제대로 들어 있는지 */
const isWhole = ({ project, sources }) => Array.isArray(project?.tracks) && Array.isArray(sources)
  && sources.every((source) => source?.id && Number.isInteger(source.size) && source.size >= 0);

/** 파일 앞머리의 설명(JSON)만 읽는다. 소리는 읽지 않는다. size는 설명의 길이라, 소리는 파일의 12 + size 자리부터 있다. */
const readHeader = async (blob) => {
  const head = await blob.slice(0, 12).arrayBuffer();
  if (new TextDecoder().decode(head.slice(0, 8)) !== MAGIC) throw new Error('플레이그라운드 프로젝트 파일이 아닙니다.');
  const size = head.byteLength < 12 ? 0 : new DataView(head).getUint32(8, true);
  const header = await blob.slice(12, 12 + size).text().then(JSON.parse).catch(() => null);
  if (!header || !isWhole(header)) throw new Error('프로젝트 파일이 손상되어 열 수 없습니다.');
  return { header, size };
};

/** 파일에 든 프로젝트만 읽는다. 소리는 읽지 않는다. */
export const readProject = async (blob) => normalizeProject((await readHeader(blob)).header.project);

/**
 * 프로젝트와 소리를 모두 꺼낸다. 소리는 하나씩 읽는다. 파일을 통째로 읽으면 브라우저가 한 번에 읽을 수 있는 2GB를 넘는 프로젝트는 열리지 않고,
 * 그보다 작아도 소리가 메모리에 두 벌씩 올라간다.
 * @returns {Promise<{ project, sources: { id, name, type, bytes }[] }>}
 */
export const unpackProject = async (blob) => {
  const { header, size: headerSize } = await readHeader(blob);
  const sources = [];
  let offset = 12 + headerSize;
  for (const { id, name, type, size, sealed } of header.sources) {
    const part = await blob.slice(offset, offset + size).arrayBuffer();
    offset += size;
    // 암호화하기 전에 저장한 파일에는 sealed가 없다.
    sources.push({ id: String(id), name: String(name ?? ''), type: String(type ?? ''), bytes: sealed ? unseal(part, PAD_KEY) : part });
  }
  return { project: normalizeProject(header.project), sources };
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

/**
 * 칸을 읽고 이어서 고친다. 한 거래(transaction) 안에서 하므로 그사이 다른 창이 끼어들지 못한다.
 * change(store, stored)의 stored는 지금 칸에 든 것이다(없으면 undefined).
 * @returns 고치기 전에 칸에 들어 있던 것
 */
const update = (id, change) => transact(SAVES, 'readwrite', (store) => {
  const request = store.get(id);
  request.onsuccess = () => change(store, request.result);
  return request;
});

/**
 * 프로젝트를 칸에 넣는다. 같은 id가 있으면 덮어쓴다. savedAt은 클라우드에서 받을 때 올린 시각을 그대로 쓰려고 넘긴다.
 * base를 넘기면 칸에 그 버전 { savedAt, name }이 들어 있을 때만 덮어쓴다(빈 칸이어야 하면 null). 다른 버전이 들어 있으면 쓰지 않고 other로 알린다.
 * 이름만 바꾸면 저장한 시각은 그대로라서(renameSave) 이름도 본다. 그냥 덮어쓰면 다른 창에서 바꾼 이름이 되돌아간다. name을 빼고 넘기면 이름은 보지 않는다.
 * @returns 넣은 칸의 정보. 넣지 않았으면 { other: 칸에 들어 있는 것의 정보 }
 */
export const putSave = async (id, project, blob, { savedAt = Date.now(), base } = {}) => {
  const entry = {
    id,
    name: project.name,
    savedAt,
    clips: project.clips.length,
    tracks: project.tracks.length,
    size: blob.size,
    blob,
  };
  const isOther = (stored) => base !== undefined && stored
    && (stored.savedAt !== base?.savedAt || (base.name !== undefined && stored.name !== base.name));
  const before = await update(id, (store, stored) => {
    if (!isOther(stored)) store.put(entry);
  });
  if (isOther(before)) return { other: describe(before) };
  if (before) keepSynced(before);
  return describe(entry);
};

export const deleteSave = async (id) => {
  await transact(SAVES, 'readwrite', (store) => store.delete(id));
  forgetSynced(id);
};

/** 저장한 프로젝트를 모두 지운다. 목록으로 옮기지 못한 예전 저장과, 칸에 관해 따로 적어 둔 것도 함께 지운다. 로그아웃할 때 쓴다. */
export const clearSaves = async () => {
  await transact(SAVES, 'readwrite', (store) => store.clear());
  await transact(STORE, 'readwrite', (store) => store.clear());
  forgetAllSynced();
  setCurrentSave(null);
};

/**
 * 칸의 이름을 바꾼 것(next)을 만들어 write로 쓴다. 만드는 사이에 다른 버전이 저장되었으면 그것으로 다시 한다.
 * @returns 바꾸기 전의 칸. 칸이 없으면 undefined
 */
const replaceSave = async (id, name, write) => {
  const entry = await getSave(id);
  if (!entry) return undefined;
  const blob = await renameBlob(entry.blob, name);
  const next = { ...entry, name, size: blob.size, blob };
  const before = await update(id, (store, stored) => {
    if (stored?.savedAt === entry.savedAt) write(store, next);
  });
  return before && before.savedAt !== entry.savedAt ? replaceSave(id, name, write) : entry;
};

/** 칸의 이름을 바꾼다. 다음에 열거나 파일로 받을 때도 새 이름이 되도록 파일 안 이름도 바꾼다. */
export const renameSave = async (id, name) => {
  const before = await replaceSave(id, name, (store, next) => store.put(next));
  if (before) keepSynced(before);
};

/** 칸을 새 id와 이름으로 옮긴다. 원래 칸은 없어진다. */
export const moveSave = async (id, { id: nextId, name }) => {
  await replaceSave(id, name, (store, next) => {
    store.delete(id);
    store.put({ ...next, id: nextId });
  });
  forgetSynced(id);
};

/**
 * 예전 방식으로 하나만 저장해 둔 프로젝트가 있으면 목록으로 옮기고 그 칸의 id를 돌려준다. 망가진 저장이면 옮기지 않고 지운다.
 * 저장 공간이 모자라 옮기지 못하면 오류를 내고, 예전 것은 다음에 옮길 수 있게 남겨 둔다.
 */
export const migrateLegacy = async (id) => {
  const blob = await transact(STORE, 'readonly', (store) => store.get(LAST)).catch(() => null);
  if (!blob) return null;
  const project = await readHeader(blob).then(({ header }) => normalizeProject(header.project)).catch(() => null);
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

/**
 * 파일로 내려받고 저장했는지 알려 준다. PC 앱은 저장할 곳을 묻는 창에서 취소할 수 있어, 그 결과를 기다린다.
 * 브라우저는 저장했는지 알려 주지 않으므로 늘 true다.
 * @returns {Promise<boolean>}
 */
export const download = (blob, filename) => new Promise((resolve) => {
  const url = URL.createObjectURL(blob);
  const app = window.pgApp;
  if (app?.onDownloadDone) {
    const forget = app.onDownloadDone((done) => {
      if (done.url !== url) return;
      forget();
      resolve(done.saved);
    });
  } else resolve(true);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

export const safeName = (name) => (name || '프로젝트').replace(/[\\/:*?"<>|]+/g, '_').trim() || '프로젝트';
