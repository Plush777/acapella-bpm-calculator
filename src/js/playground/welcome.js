// 시작 화면. 플레이그라운드에 처음 들어오면 탭 줄 맨 앞의 '시작 화면' 탭으로 열린다(VS Code의 Welcome 탭처럼).
//
// '처음 들어온 것'은 브라우저 탭이나 앱을 닫았다가 다시 연 때다. 새로고침은 처음으로 치지 않는다.
// 그래서 이번 방문에서 시작 화면이 어땠는지(열림, 보고 있음)를 sessionStorage에 적는다.
// sessionStorage는 새로고침해도 남고 브라우저 탭이나 앱을 닫으면 지워진다. 새로고침하면 적어 둔 그대로 다시 연다.
//
// 이 파일은 시작 화면 안(최근 프로젝트 목록, 로그인 안내, 체크 상자)만 맡는다.
// 탭 줄에 올리고 내리는 일과 data-act 단추(새 프로젝트… 등)는 main.js가 한다.

import { isApp } from './platform.js';

const PREF_KEY = 'acapella-playground-welcome';             // 'off'면 열 때 시작 화면을 보이지 않는다 (localStorage)
const SESSION_KEY = 'acapella-playground-welcome-session';  // 이번 방문의 시작 화면 상태 { open, active } (sessionStorage)
const RECENT_LIMIT = 5;                                      // 최근 프로젝트를 몇 개까지 보일지. 나머지는 '더 보기…'

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const timeText = (ms) => new Date(ms).toLocaleString('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});

/** 플레이그라운드를 열 때 시작 화면을 보일지(체크 상자). 처음에는 켜져 있다. */
const showOnStartup = () => {
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return true;
  }
};

/**
 * 시작할 때 시작 화면을 어떻게 열지. null이면 열지 않는다.
 * 이번 방문에 적어 둔 것이 있으면(새로고침) 그대로, 없으면(처음 들어옴) 체크 상자를 따라 보고 있는 탭으로 연다.
 * @returns {{ active: boolean } | null}
 */
export const welcomeAtStart = () => {
  let session = null;
  try {
    session = JSON.parse(sessionStorage.getItem(SESSION_KEY));
  } catch {
    session = null;
  }
  if (session) return session.open ? { active: Boolean(session.active) } : null;
  return showOnStartup() ? { active: true } : null;
};

/** 지금 시작 화면 상태를 이번 방문 기록에 적는다. 새로고침하면 이 상태로 다시 연다. */
export const rememberWelcome = (open, active) => {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ open, active: open && active }));
  } catch {
    // 적지 못하면 새로고침할 때 처음 들어온 것처럼 다시 열릴 뿐이다.
  }
};

/**
 * @param {HTMLElement} root  #welcome
 * @param {{ list: () => Promise<{ id, name, savedAt, tracks }[]>, open: (id) => void }} actions
 */
export const createWelcome = (root, actions) => {
  const $ = (selector) => root.querySelector(selector);
  const recentEl = $('#wl-recent');
  const emptyEl = $('#wl-recent-empty');
  const moreEl = $('#wl-recent-more');
  const cloudEl = $('#wl-cloud');
  const startupEl = $('#wl-startup');

  // 앱에는 계산기가 없다(웹에만 있다).
  if (isApp()) $('#wl-calc')?.remove();

  startupEl.checked = showOnStartup();
  startupEl.addEventListener('change', () => {
    try {
      if (startupEl.checked) localStorage.removeItem(PREF_KEY);
      else localStorage.setItem(PREF_KEY, 'off');
    } catch {
      // 기억하지 못하면 다음에도 처음 값(보이기)으로 열린다.
    }
  });

  recentEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-save-id]');
    if (button) actions.open(button.dataset.saveId);
  });

  let asked = 0;   // 목록을 여러 번 부르면 마지막에 부른 것만 그린다.

  /** 최근 프로젝트(이 브라우저에 저장한 것, 최근에 저장한 것부터)를 다시 읽어 그린다. */
  const refresh = async () => {
    const turn = ++asked;
    let items = [];
    try {
      items = await actions.list();
    } catch {
      items = [];
    }
    if (turn !== asked) return;
    recentEl.innerHTML = items.slice(0, RECENT_LIMIT).map((item) => `
      <li>
        <button type="button" class="wl-recent-btn" data-save-id="${escape(item.id)}" title="'${escape(item.name)}' 열기">
          <span class="wl-recent-name">${escape(item.name)}</span>
          <span class="wl-recent-meta">${escape(timeText(item.savedAt))} 저장, 트랙 ${Number(item.tracks) || 0}개</span>
        </button>
      </li>`).join('');
    recentEl.hidden = !items.length;
    emptyEl.hidden = Boolean(items.length);
    moreEl.hidden = items.length <= RECENT_LIMIT;
  };

  /** 로그인 안내 상자. 클라우드를 쓸 수 있고 로그인하지 않았을 때만 보인다. */
  const setCloud = ({ enabled, signedIn }) => {
    cloudEl.hidden = !enabled || signedIn;
  };

  /** 키보드로 연 때(메뉴) 첫 단추로 포커스를 옮긴다. */
  const focus = () => $('.wl-link')?.focus();

  return { refresh, setCloud, focus };
};
