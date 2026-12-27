// 저장한 프로젝트 창. Windows 대화상자처럼 목록(표)에서 칸을 고르고 오른쪽 단추로 열기, 이름변경, 지우기 등을 한다.
// 더블클릭이나 Enter는 열기, F2는 이름변경, Delete는 지우기, 위아래 화살표는 고르기다.
// 창 전체에서 고른 칸은 하나다. 한쪽 목록에서 고르면 다른 쪽 목록의 선택이 풀리고, 그쪽 단추가 꺼진다.
// (클라우드 칸을 골라 놓고 '이름변경'을 눌렀는데 이 브라우저 칸 이름이 바뀌는 일이 없게)
// 실제 저장과 열기는 main.js가 넘겨준 actions가 한다.
// cloud를 넘기면 아래에 클라우드 구역(로그인, 클라우드 목록)을 보인다.

import { cloudState, isTooBig } from './cloud-sync.js';
import { isPhone } from './phone.js';

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export const sizeText = (bytes) => {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
};

export const timeText = (ms) => new Date(ms).toLocaleString('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});

/** 목록에 적는 저장 시각. 목록이 좁으면 올해 것은 연도를, 지난해까지의 것은 시각을 감춘다(playground.css의 .c-far). */
const timeCell = (ms) => {
  const text = timeText(ms);
  if (new Date(ms).getFullYear() === new Date().getFullYear()) {
    const at = text.indexOf(' ') + 1;
    return `<span class="c-far">${text.slice(0, at)}</span>${text.slice(at)}`;
  }
  const at = text.lastIndexOf(' ');
  return `${text.slice(0, at)}<span class="c-far">${text.slice(at)}</span>`;
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ list, currentId, openIds?, open, rename, remove, download }} actions
 * @param {{ watchUser, prepareSignIn, signIn, signOut, list, upload, uploading, failed, receive, remove, message } | null} cloud
 */
export const createSaves = (dialog, actions, cloud = null) => {
  const $ = (selector) => dialog.querySelector(selector);
  const localTable = $('#save-list');
  const localWrap = $('#save-list-wrap');
  const localSide = $('#save-side');
  const countEl = $('#saves-count');
  $('#saves-origin').textContent = window.location.host || '이 앱';

  const cloudEl = $('#cloud');
  const loginEl = $('#cloud-login');
  const accountEl = $('#cloud-account');
  const cloudPane = $('#cloud-pane');
  const cloudTable = $('#cloud-list');
  const cloudWrap = $('#cloud-list-wrap');
  const cloudSide = $('#cloud-side');
  const cloudCountEl = $('#cloud-count');
  const cloudMsgEl = $('#cloud-msg');

  let items = [];
  let cloudItems = [];
  let cloudError = '';
  let cloudReady = false;     // 이 계정의 클라우드 목록을 받은 적이 있는지
  let checking = false;       // 클라우드 목록을 받는 중인지
  let settled = new Map();    // 두 목록이 다 온 뒤 마지막으로 그린 관계. id → { savedAt, name, state }
  let user = null;
  let active = 'local';       // 지금 고르고 있는 목록: 'local' | 'cloud'. 다른 쪽은 고른 칸이 없다.
  let selectedLocal = null;   // 고른 이 브라우저 칸 id
  let selectedCloud = null;   // 고른 클라우드 칸 id

  /** 받아 둔 클라우드 목록을 버리고 아직 받지 않은 상태로 되돌린다. */
  const forgetCloud = () => {
    cloudItems = [];
    cloudError = '';
    cloudReady = false;
    checking = false;
    settled = new Map();
  };

  /** side 목록의 id 칸을 고르고, 다른 목록의 선택은 푼다. */
  const select = (side, id) => {
    active = side;
    selectedLocal = side === 'local' ? id : null;
    selectedCloud = side === 'cloud' ? id : null;
  };
  let renaming = false;
  const busy = new Set();     // 받거나 지우는 중인 클라우드 칸 id

  const signedIn = () => Boolean(cloud && user && !cloudError);

  /**
   * 이 브라우저 칸이 클라우드와 어떤 관계인지(cloud-sync.js).
   * 클라우드 목록을 받는 동안에는 전에 그린 관계를 그대로 쓰고, 그사이 바뀐 칸은 'checking'이다. 새 칸을 예전 목록과 견주면 틀린 말이 보인다.
   */
  const cloudStateOf = (item) => {
    if (!checking) return cloudState(item, cloudItems.find((entry) => entry.id === item.id));
    const before = settled.get(item.id);
    return before?.savedAt === item.savedAt && before.name === item.name ? before.state : 'checking';
  };

  /** 이 브라우저 목록의 '클라우드' 칸에 쓸 글자와 색. 클라우드에 있는 것이 어떤 버전인지 적는다. */
  const cloudCell = (item) => {
    if (cloud.uploading(item.id)) return { text: '저장 중…', kind: 'busy' };
    const state = cloudStateOf(item);
    if (state === 'checking') return { text: '확인 중…', kind: 'busy' };
    if (state === 'same') return { text: '저장됨', kind: 'ok' };
    if (state === 'older') return { text: '최신 버전', kind: 'muted' };
    if (state === 'differ') return { text: '다른 버전', kind: 'fail' };
    if (isTooBig(item)) return { text: '너무 큼', kind: 'fail' };
    if (cloud.failed(item.id)) return { text: '저장 실패', kind: 'fail' };
    return state === 'newer' ? { text: '이전 버전', kind: 'muted' } : { text: '없음', kind: 'muted' };
  };

  /** 클라우드 목록의 '이 브라우저' 칸에 쓸 글자와 색. 이 브라우저에 있는 것이 어떤 버전인지 적는다. */
  const localCell = (item) => {
    if (busy.has(item.id)) return { text: '처리 중…', kind: 'busy' };
    const local = items.find((entry) => entry.id === item.id);
    if (!local) return { text: '', kind: 'muted' };
    return {
      same: { text: '있음', kind: 'ok' },
      newer: { text: '최신 버전', kind: 'muted' },
      older: { text: '이전 버전', kind: 'muted' },
      differ: { text: '다른 버전', kind: 'fail' },
    }[cloudStateOf(local)] ?? { text: '확인 중…', kind: 'busy' };
  };

  const rowOf = (table, id) => [...table.querySelectorAll('tr[data-id]')].find((row) => row.dataset.id === id);

  /* ---------- 그리기 ---------- */

  /** 열 이름 옆 ⓘ 단추. 설명 상자(id)는 창에 있고 bindTips가 띄운다. */
  const tipButton = (id, label) => `<button type="button" class="win-tip-btn in-head" data-tip="${id}" aria-label="${label}" aria-describedby="${id}">`
    + '<svg class="icon" aria-hidden="true"><use href="img/studio-icons.svg#info"/></svg></button>';

  const emptyRow = (cols, text) => `<tr class="empty"><td colspan="${cols}">${text}</td></tr>`;

  const paintLocal = () => {
    const withCloud = signedIn();
    const openIds = actions.openIds?.() ?? new Set();
    countEl.textContent = items.length ? `(${items.length})` : '';
    const rows = items.map((item) => {
      const current = item.id === actions.currentId();
      const note = current ? '열려 있음' : openIds.has(item.id) ? '다른 탭' : '';
      const cell = withCloud ? cloudCell(item) : null;
      const selected = item.id === selectedLocal;
      return `<tr data-id="${escape(item.id)}" class="${selected ? 'selected' : ''}${current ? ' current' : ''}" aria-selected="${selected}">
        <td class="c-name"><span class="name">${escape(item.name)}</span>${note ? `<span class="row-note">(${note})</span>` : ''}</td>
        <td class="c-time">${timeCell(item.savedAt)}</td>
        <td class="c-num">${item.tracks}</td>
        <td class="c-num">${item.clips}</td>
        <td class="c-num c-size">${sizeText(item.size)}</td>
        ${cell ? `<td class="c-state ${cell.kind}">${cell.text}</td>` : ''}
      </tr>`;
    }).join('');
    localTable.innerHTML = `<thead><tr>
        <th class="c-name">이름</th><th class="c-time">저장한 시각</th><th class="c-num">트랙</th><th class="c-num">클립</th><th class="c-num c-size">크기</th>
        ${withCloud ? `<th class="c-state">클라우드${tipButton('tip-state-local', '클라우드 열 설명')}</th>` : ''}
      </tr></thead>
      <tbody>${rows || emptyRow(withCloud ? 6 : 5, `아직 저장한 프로젝트가 없습니다. ${isPhone() ? '저장 단추를' : 'Ctrl+S를'} 누르면 지금 프로젝트가 여기에 저장됩니다.`)}</tbody>`;
  };

  const paintCloud = () => {
    if (!cloud) return;
    loginEl.hidden = Boolean(user);
    accountEl.hidden = !user;
    cloudPane.hidden = !user;
    if (!user) {
      cloudCountEl.textContent = '';
      return;
    }
    $('#cloud-email').textContent = user.email;
    cloudCountEl.textContent = cloudItems.length ? `(${cloudItems.length})` : '';
    const rows = cloudItems.map((item) => {
      const state = localCell(item);
      const selected = item.id === selectedCloud;
      return `<tr data-id="${escape(item.id)}" class="${selected ? 'selected' : ''}" aria-selected="${selected}">
        <td class="c-name"><span class="name">${escape(item.name)}</span></td>
        <td class="c-time">${timeCell(item.savedAt)}</td>
        <td class="c-num">${item.tracks}</td>
        <td class="c-num">${item.clips}</td>
        <td class="c-num c-size">${sizeText(item.size)}</td>
        <td class="c-state ${state.kind}">${state.text}</td>
      </tr>`;
    }).join('');
    let body = rows;
    if (cloudError) body = emptyRow(6, escape(cloudError));
    else if (!cloudReady) body = emptyRow(6, '클라우드 목록을 불러오는 중…');
    else if (!rows) body = emptyRow(6, '아직 클라우드에 저장한 프로젝트가 없습니다. 프로젝트를 저장하면 여기에도 자동으로 저장됩니다.');
    cloudTable.innerHTML = `<thead><tr>
        <th class="c-name">이름</th><th class="c-time">저장한 시각</th><th class="c-num">트랙</th><th class="c-num">클립</th><th class="c-num c-size">크기</th><th class="c-state">이 브라우저${tipButton('tip-state-cloud', '이 브라우저 열 설명')}</th>
      </tr></thead>
      <tbody>${body}</tbody>`;
  };

  /** 고른 칸에 따라 오른쪽 단추를 켜고 끈다. */
  const paintButtons = () => {
    const item = items.find((entry) => entry.id === selectedLocal);
    const button = (side, act) => side.querySelector(`[data-act="${act}"]`);
    ['open', 'rename', 'download', 'remove'].forEach((act) => { button(localSide, act).disabled = !item || renaming; });
    const upload = button(localSide, 'upload');
    upload.hidden = !signedIn();
    upload.disabled = !item || renaming || !signedIn() || cloud.uploading(item.id) || ['same', 'checking'].includes(cloudStateOf(item));
    if (!cloud) return;
    const remote = cloudItems.find((entry) => entry.id === selectedCloud);
    ['receive', 'cloud-remove'].forEach((act) => { button(cloudSide, act).disabled = !remote || busy.has(remote.id); });
  };

  /** side 목록에서 처음 고를 칸: 이 브라우저 목록은 지금 연 프로젝트, 아니면 맨 위 칸 */
  const firstOf = (side) => (side === 'local'
    ? (items.find((item) => item.id === actions.currentId()) ?? items[0])?.id
    : cloudItems[0]?.id) ?? null;

  /** 고르고 있는 목록에서 고른 칸이 사라졌으면(지웠거나 처음 열 때) 다른 칸을 고른다. 다른 목록은 고르지 않는다. */
  const keepSelection = () => {
    if (active === 'local' && !items.some((item) => item.id === selectedLocal)) select('local', firstOf('local'));
    if (active === 'cloud' && !cloudItems.some((item) => item.id === selectedCloud)) select('cloud', firstOf('cloud'));
  };

  const paint = () => {
    if (renaming) return;   // 이름을 고치는 동안에는 입력 칸이 지워지지 않게 다시 그리지 않는다.
    if (signedIn() && !checking) settled = new Map(items.map((item) => [item.id, { savedAt: item.savedAt, name: item.name, state: cloudStateOf(item) }]));
    keepSelection();
    paintLocal();
    paintCloud();
    paintButtons();
  };

  /**
   * 고른 칸의 색과 단추만 바꾼다. 누를 때마다 표를 다시 만들면 누른 줄이 손을 떼기 전에 사라져서,
   * 더블클릭이 줄이 아니라 표에서 일어난 것으로 들어와 열리지 않는다.
   */
  const paintSelection = () => {
    [[localTable, selectedLocal], [cloudTable, selectedCloud]].forEach(([table, id]) => {
      table.querySelectorAll('tr[data-id]').forEach((row) => {
        const on = row.dataset.id === id;
        row.classList.toggle('selected', on);
        row.setAttribute('aria-selected', String(on));
      });
    });
    paintButtons();
  };

  // 목록을 겹쳐 읽을 때 가장 나중에 읽기 시작한 것만 쓴다. 늦게 온 예전 목록이 새 목록을 덮지 않게 한다.
  let localTurn = 0;
  let cloudTurn = 0;

  /** 클라우드 목록을 받아 그린다. 받는 동안에는 전에 받은 목록을 그대로 보인다. 전에 실패했으면 '불러오는 중'부터 다시 보인다. */
  const loadCloud = async () => {
    if (!cloud || !user) return;
    cloudTurn += 1;
    const now = cloudTurn;
    if (cloudError) forgetCloud();
    checking = true;
    let list = [];
    let failure = '';
    try {
      list = await cloud.list();
    } catch (error) {
      failure = cloud.message(error, '클라우드 목록을 불러오지 못했습니다.');
    }
    if (now !== cloudTurn) return;
    cloudItems = list;
    cloudError = failure;
    cloudReady = true;
    checking = false;
    paint();
  };

  const loadLocal = async () => {
    localTurn += 1;
    const now = localTurn;
    const list = await actions.list();
    if (now === localTurn) items = list;
    paint();
  };

  /** 두 목록을 다시 읽는다. local은 이 브라우저의 목록을 그렸을 때, all은 클라우드 목록까지 그렸을 때 끝난다. */
  const load = () => {
    const remote = loadCloud();
    const local = loadLocal();
    return { local, all: Promise.all([local, remote]) };
  };

  /** 이 브라우저의 목록은 금방 나오므로 그것만 기다린다. 인터넷이 느려도 창이 바로 열리고, 클라우드 목록은 도착하면 채워진다. */
  const render = () => load().local;

  /* ---------- 고르기와 키보드 ---------- */

  const scrollToSelected = (wrap) => wrap.querySelector('tr.selected')?.scrollIntoView({ block: 'nearest' });

  /** 표 하나(이 브라우저 또는 클라우드)에 클릭, 더블클릭, 키보드를 붙인다. */
  const bindList = (wrap, { side, list, get, set, activate, keys }) => {
    // Tab으로 들어오거나 빈 곳을 눌러 이 목록으로 옮겨 오면 이 목록의 칸을 고른다(다른 목록의 선택은 풀린다).
    wrap.addEventListener('focus', () => {
      if (active === side || renaming) return;
      select(side, firstOf(side));
      paintSelection();
    });
    wrap.addEventListener('mousedown', (event) => {
      const row = event.target.closest('tr[data-id]');
      if (!row || renaming) return;
      set(row.dataset.id);
      paintSelection();
    });
    wrap.addEventListener('dblclick', (event) => {
      const row = event.target.closest('tr[data-id]');
      if (row && !renaming) activate(row.dataset.id);
    });
    wrap.addEventListener('keydown', (event) => {
      if (event.target !== wrap || renaming) return;
      const all = list();
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step !== undefined || event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        if (!all.length) return;
        let next = all.findIndex((item) => item.id === get()) + (step ?? 0);
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = all.length - 1;
        set(all[Math.max(0, Math.min(all.length - 1, next))].id);
        paintSelection();
        scrollToSelected(wrap);
        return;
      }
      const run = keys[event.key];
      if (run && get()) {
        event.preventDefault();
        run(get());
      }
    });
  };

  const removeLocal = (id) => {
    const item = items.find((entry) => entry.id === id);
    if (item) actions.remove(item.id, item.name);
  };

  /** 고른 칸의 이름을 표 안에서 바로 고친다. Enter나 포커스를 옮기면 바꾸고, Esc를 누르면 그만둔다. */
  const startRename = (id) => {
    const item = items.find((entry) => entry.id === id);
    if (!item || renaming) return;
    select('local', id);
    paint();
    const cell = rowOf(localTable, id)?.querySelector('.c-name');
    if (!cell) return;
    renaming = true;
    paintButtons();
    const input = Object.assign(document.createElement('input'), {
      type: 'text', className: 'win-input', value: item.name, spellcheck: false,
    });
    input.setAttribute('aria-label', '새 프로젝트 이름');
    cell.replaceChildren(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async (apply) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (apply && name && name !== item.name) await actions.rename(item.id, name);
      renaming = false;
      await render();
      if (dialog.open) localWrap.focus();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') {
        // Esc가 창까지 닫지 않게 한다.
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
  };

  bindList(localWrap, {
    side: 'local',
    list: () => items,
    get: () => selectedLocal,
    set: (id) => select('local', id),
    activate: (id) => actions.open(id),
    keys: { Enter: (id) => actions.open(id), F2: startRename, Delete: removeLocal },
  });

  localSide.addEventListener('click', (event) => {
    const act = event.target.closest('button[data-act]')?.dataset.act;
    const item = items.find((entry) => entry.id === selectedLocal);
    if (!act || !item) return;
    if (act === 'open') actions.open(item.id);
    else if (act === 'rename') startRename(item.id);
    else if (act === 'download') actions.download(item.id);
    else if (act === 'upload') cloud.upload(item.id);
    else if (act === 'remove') removeLocal(item.id);
  });

  $('[data-act="close"]').addEventListener('click', () => dialog.close());

  /* ---------- 열 이름 옆 ⓘ 설명 ---------- */
  // 표는 다시 그릴 때마다 바뀌므로 창에서 한꺼번에 받는다. 마우스를 올리거나 눌러 포커스하면 ⓘ 아래 왼쪽에 띄운다.
  let tipTimer = 0;
  const hideTips = () => {
    clearTimeout(tipTimer);
    dialog.querySelectorAll('.win-tip-box.floating.show').forEach((box) => box.classList.remove('show'));
  };
  const showTip = (button, delay) => {
    const box = dialog.querySelector(`#${button.dataset.tip}`);
    if (!box) return;
    hideTips();
    tipTimer = setTimeout(() => {
      const area = dialog.getBoundingClientRect();
      const at = button.getBoundingClientRect();
      const left = Math.max(8, Math.min(at.right - area.left - box.offsetWidth + 6, area.width - box.offsetWidth - 8));
      let top = at.bottom - area.top + 6;
      if (top + box.offsetHeight > area.height - 8) top = at.top - area.top - box.offsetHeight - 6;   // 아래에 자리가 없으면 위로
      Object.assign(box.style, { left: `${left}px`, top: `${Math.max(8, top)}px` });
      box.classList.add('show');
    }, delay);
  };
  const tipOf = (event) => event.target.closest?.('.win-tip-btn[data-tip]');
  dialog.addEventListener('mouseover', (event) => { const b = tipOf(event); if (b) showTip(b, 150); });
  dialog.addEventListener('mouseout', (event) => { if (tipOf(event) && !tipOf(event).contains(event.relatedTarget)) hideTips(); });
  dialog.addEventListener('focusin', (event) => { const b = tipOf(event); if (b) showTip(b, 0); });
  dialog.addEventListener('focusout', (event) => { if (tipOf(event)) hideTips(); });
  // ⓘ를 눌러도 표의 칸 고르기나 열 정렬로 넘어가지 않게 한다.
  dialog.addEventListener('mousedown', (event) => { if (tipOf(event)) event.stopPropagation(); }, true);
  dialog.addEventListener('scroll', hideTips, true);
  dialog.addEventListener('close', hideTips);

  /* ---------- 클라우드 ---------- */

  /** 클라우드 칸 하나를 받거나 지우는 동안 단추를 끄고 '처리 중…'으로 보인다. */
  const runBusy = async (id, work) => {
    if (busy.has(id)) return;
    busy.add(id);
    paint();
    try {
      await work();
    } finally {
      await load().all.catch(() => {});   // 새 목록이 올 때까지 '처리 중…'으로 둔다. 방금 지운 칸을 또 누르지 않게
      busy.delete(id);
      paint();
    }
  };

  if (cloud) {
    cloudEl.hidden = false;
    const receive = (id) => {
      const item = cloudItems.find((entry) => entry.id === id);
      if (item) runBusy(item.id, () => cloud.receive(item));
    };
    const removeRemote = (id) => {
      const item = cloudItems.find((entry) => entry.id === id);
      if (item) runBusy(item.id, () => cloud.remove(item));
    };

    bindList(cloudWrap, {
      side: 'cloud',
      list: () => cloudItems,
      get: () => selectedCloud,
      set: (id) => select('cloud', id),
      activate: receive,
      keys: { Enter: receive, Delete: removeRemote },
    });

    cloudSide.addEventListener('click', (event) => {
      const act = event.target.closest('button[data-act]')?.dataset.act;
      if (!act || !selectedCloud) return;
      if (act === 'receive') receive(selectedCloud);
      else if (act === 'cloud-remove') removeRemote(selectedCloud);
    });

    const say = (text) => { cloudMsgEl.textContent = text; };

    // Google 로그인 창이 열려 있는 동안에는 단추를 다시 누르지 못하게 한다.
    const signInButton = loginEl.querySelector('[data-act="sign-in"]');
    signInButton.addEventListener('click', async () => {
      signInButton.disabled = true;
      say('');
      try {
        await cloud.signIn();
      } catch (error) {
        say(cloud.message(error));
      } finally {
        signInButton.disabled = false;
      }
    });
    accountEl.querySelector('[data-act="sign-out"]').addEventListener('click', () => cloud.signOut());

    cloud.watchUser((next) => {
      user = next;
      // 다른 계정의 목록이 잠깐이라도 보이지 않게 비운다. 받는 중이던 것도 버린다.
      cloudTurn += 1;
      forgetCloud();
      if (user) say('');
      if (dialog.open) render();
    }).catch(() => say('클라우드에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'));
  }

  const open = async () => {
    // 창을 새로 열 때는 이 브라우저 목록에서 지금 연 프로젝트를 고른 채 시작한다.
    if (!dialog.open) select('local', null);
    await render();
    if (dialog.open) return;
    dialog.showModal();
    if (!user) cloud?.prepareSignIn();   // 창에 로그인 단추가 보인다
    // 열자마자 닫기(X) 단추에 포커스 테두리가 생기지 않게 이 브라우저 목록에 포커스를 둔다. 바로 화살표로 고를 수 있다.
    localWrap.focus();
    scrollToSelected(localWrap);
  };

  const close = () => dialog.close();

  /** 창이 열려 있을 때만 목록을 다시 그린다. */
  const refresh = () => (dialog.open ? render() : Promise.resolve());

  /** id 칸의 이름을 바로 고칠 수 있게 입력 칸을 연다. 새 이름으로 저장한 뒤에 쓴다. */
  const rename = (id) => startRename(id);

  return { open, close, refresh, rename, isOpen: () => dialog.open };
};
