// 계산기와 DAW를 잇는다. 플레이그라운드의 입구는 계산기다.
//
// playground.html은 주소에 ?daw가 없으면 계산기(calculator.html?start)로 보낸다.
// 계산기는 ?start로 들어왔고 작업하던 기록(이 브라우저에 저장한 프로젝트, 지난번에 열어 둔 프로젝트 탭)이 있으면 DAW로 갈지 묻는다.
// 주소로 계산기를 바로 연 때(?start 없음)는 묻지 않는다. 계산기만 쓰려는 사람을 DAW로 끌고 가지 않으려는 것이다.

import { createAsk } from '../playground/ask.js';
import { isApp } from '../playground/platform.js';
import { byId } from '../views/dom.js';

const TABS_KEY = 'acapella-playground-tabs';        // DAW가 다음에 다시 열 프로젝트 탭들 (playground/main.js, localStorage)
const CURRENT_KEY = 'acapella-playground-current';  // 탭이 생기기 전에 기억하던 마지막 프로젝트 (playground/project-file.js)
const DB_NAME = 'acapella-playground';               // 저장한 프로젝트가 든 데이터베이스 (playground/project-file.js)
const STORES = ['saves', 'projects'];                // 저장 목록, 목록이 생기기 전의 저장 칸 하나

/**
 * DAW 주소. mode가 'new'면 DAW가 계산기의 반주 BPM으로 새 프로젝트를 만든다(playground/main.js의 startFromCalculator).
 * 앱용 빌드는 DAW를 index.html로 담는다(vite.config.js).
 */
export const dawUrl = (mode = '') => `${isApp() ? 'index.html' : 'playground.html'}?daw${mode ? `=${mode}` : ''}`;

/** 지난번에 열어 둔 프로젝트 탭이 있는지. DAW는 저장한 프로젝트의 탭만 기억한다. */
const hasOpenTabs = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(TABS_KEY));
    return (Array.isArray(stored?.ids) && stored.ids.length > 0) || Boolean(localStorage.getItem(CURRENT_KEY));
  } catch {
    return false;
  }
};

/** 이 브라우저에 저장한 프로젝트가 하나라도 있는지. 읽지 못하면 없는 것으로 본다. */
const hasSaves = () => new Promise((resolve) => {
  let request;
  try {
    request = indexedDB.open(DB_NAME);
  } catch {
    resolve(false);
    return;
  }
  // 데이터베이스가 없으면 열면서 새로 만들게 된다. 빈 것을 남기지 않게 그만둔다(onerror로 간다).
  request.onupgradeneeded = () => request.transaction.abort();
  request.onerror = () => resolve(false);
  request.onsuccess = () => {
    const db = request.result;
    const names = STORES.filter((name) => db.objectStoreNames.contains(name));
    if (!names.length) {
      db.close();
      resolve(false);
      return;
    }
    const tx = db.transaction(names, 'readonly');
    const counts = names.map((name) => tx.objectStore(name).count());
    tx.oncomplete = () => {
      db.close();
      resolve(counts.some((count) => count.result > 0));
    };
    tx.onabort = () => {
      db.close();
      resolve(false);
    };
  };
});

/** DAW로 가는 두 단추(오른쪽 위 'DAW로 바로 가기', 'DAW에서 이어서 하기' 판)의 주소를 맞춘다. */
export const bindDawLinks = () => {
  byId('daw').href = dawUrl();
  byId('daw-new').href = dawUrl('new');
};

/** 플레이그라운드 입구(?start)로 들어왔고 작업하던 기록이 있으면 DAW로 갈지 묻는다. 취소하면 계산기에 머문다. */
export const askDawAtEntry = async () => {
  if (!new URLSearchParams(window.location.search).has('start')) return;
  // 새로고침할 때 또 묻지 않게 주소에서 ?start를 뺀다.
  window.history.replaceState(null, '', window.location.pathname);
  if (!hasOpenTabs() && !(await hasSaves())) return;
  const { confirm } = createAsk(byId('ask'));
  if (await confirm('DAW로 이동', '작업하던 기록이 있어서 DAW로 바로 이동합니다. 이동할까요?', { ok: '이동' })) {
    window.location.href = dawUrl();
  }
};
