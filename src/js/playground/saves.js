// 저장한 프로젝트 창. 목록을 그리고 열기, 이름 바꾸기, 파일로 받기, 지우기를 연결한다.
// 실제 저장과 열기는 main.js가 넘겨준 actions가 한다.
// cloud를 넘기면 아래에 클라우드 칸(로그인, 올린 프로젝트 목록)을 보인다.

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

const sizeText = (bytes) => {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
};

const timeText = (ms) => new Date(ms).toLocaleString('ko-KR', {
  year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

const metaText = (item) => `${timeText(item.savedAt)} · 트랙 ${item.tracks} · 클립 ${item.clips} · ${sizeText(item.size)}`;

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ list, currentId, openIds, open, save, rename, remove, download }} actions
 * @param {{ watchUser, signIn, signOut, list, upload, uploading, failed, receive, remove, message } | null} cloud
 */
export const createSaves = (dialog, actions, cloud = null) => {
  const listEl = dialog.querySelector('#save-list');
  const countEl = dialog.querySelector('#saves-count');
  dialog.querySelector('#saves-origin').textContent = window.location.host || '이 앱';
  let items = [];

  // 클라우드 칸
  const cloudEl = dialog.querySelector('#cloud');
  const loginEl = dialog.querySelector('#cloud-login');
  const accountEl = dialog.querySelector('#cloud-account');
  const cloudListEl = dialog.querySelector('#cloud-list');
  const cloudCountEl = dialog.querySelector('#cloud-count');
  const cloudMsgEl = dialog.querySelector('#cloud-msg');
  let user = null;
  let cloudItems = [];
  let cloudError = '';
  const busy = new Set();   // 받거나 지우는 중인 클라우드 칸 id

  /** 기기 칸이 클라우드와 어떤 관계인지: 'none' 올린 적 없음, 'same' 같음, 'newer' 기기가 더 최근 */
  const cloudState = (item) => {
    const remote = cloudItems.find((entry) => entry.id === item.id);
    if (!remote) return 'none';
    return item.savedAt > remote.savedAt ? 'newer' : 'same';
  };

  const tag = (text, kind = '', iconName = '') => `<span class="save-badge ${kind}">${iconName ? icon(iconName) : ''}${text}</span>`;

  /**
   * 기기 칸의 클라우드 상태: 이름 옆 표시와, 필요할 때만 보이는 '저장' 단추.
   * 로그인해 있으면 저장할 때 자동으로 올라가므로 보통은 '클라우드 저장됨' 표시만 보인다.
   * 올리지 못했거나 로그인 전에 저장한 칸에만 단추를 보인다.
   */
  const cloudStatus = (item) => {
    if (!user || cloudError) return { tag: '', button: '' };
    if (cloud.uploading(item.id)) return { tag: tag('클라우드에 저장하는 중…', 'cloud-badge pending', 'cloud-up'), button: '' };
    if (cloudState(item) === 'same') return { tag: tag('클라우드 저장됨', 'cloud-badge', 'cloud-check'), button: '' };
    const failed = cloud.failed(item.id);
    const title = failed ? '클라우드에 다시 저장' : cloudState(item) === 'newer' ? '바뀐 내용을 클라우드에 저장' : '클라우드에 저장';
    return {
      tag: failed ? tag('클라우드 저장 실패', 'fail') : tag('클라우드에 없음', 'muted'),
      button: `<button type="button" class="ibtn accent" data-act="upload" title="${title}">${icon('cloud-up')}${failed ? '다시 저장' : '저장'}</button>`,
    };
  };

  const rowHtml = (item) => {
    const current = item.id === actions.currentId();
    const open = !current && actions.openIds().has(item.id);
    const status = cloudStatus(item);
    return `<li class="save-row${current ? ' current' : ''}" data-id="${escape(item.id)}">
      <button type="button" class="save-main" data-act="open" title="열기">
        <span class="save-title">
          <span class="save-name">${escape(item.name)}</span>
          ${current ? tag('지금 연 프로젝트') : ''}
          ${open ? tag('다른 탭에 열림', 'open') : ''}
          ${status.tag}
        </span>
        <span class="save-meta">${metaText(item)}</span>
      </button>
      <span class="save-actions">
        ${status.button}
        <button type="button" class="ibtn" data-act="rename" title="이름 변경">${icon('pencil')}이름변경</button>
        <button type="button" class="ibtn" data-act="download" title="${escape(item.name)}.abpm 파일로 내려받기">${icon('export')}파일로 받기</button>
        <span class="save-sep" aria-hidden="true"></span>
        <button type="button" class="ibtn icon-only danger" data-act="remove" title="이 기기에서 지우기" aria-label="${escape(item.name)} 지우기">${icon('trash')}</button>
      </span>
    </li>`;
  };

  const cloudRowHtml = (item) => {
    const local = items.find((entry) => entry.id === item.id);
    let label = '';
    if (local) label = local.savedAt > item.savedAt ? tag('기기에 더 최근 저장이 있음', 'muted') : tag('기기에 있음', 'cloud-badge', 'check');
    const receive = busy.has(item.id)
      ? '<button type="button" class="ibtn" disabled>받는 중…</button>'
      : `<button type="button" class="ibtn" data-act="receive" title="기기 저장 목록으로 받기">${icon('export')}기기로 받기</button>`;
    return `<li class="save-row" data-id="${escape(item.id)}">
      <div class="save-main static">
        <span class="save-title">
          <span class="save-name">${escape(item.name)}</span>
          ${label}
        </span>
        <span class="save-meta">${metaText(item)}</span>
      </div>
      <span class="save-actions">
        ${receive}
        <span class="save-sep" aria-hidden="true"></span>
        <button type="button" class="ibtn icon-only danger" data-act="cloud-remove" title="클라우드에서 지우기" aria-label="${escape(item.name)} 클라우드에서 지우기">${icon('trash')}</button>
      </span>
    </li>`;
  };

  const renderLocal = () => {
    countEl.textContent = items.length ? `${items.length}개` : '';
    listEl.innerHTML = items.length
      ? items.map(rowHtml).join('')
      : '<li class="save-empty">아직 저장한 프로젝트가 없습니다. <kbd>Ctrl</kbd><kbd>S</kbd>를 누르면 지금 프로젝트가 여기에 저장됩니다.</li>';
  };

  const renderCloud = () => {
    if (!cloud) return;
    loginEl.hidden = Boolean(user);
    accountEl.hidden = !user;
    cloudListEl.hidden = !user;
    if (!user) {
      cloudCountEl.textContent = '';
      return;
    }
    accountEl.querySelector('#cloud-email').textContent = user.email;
    cloudCountEl.textContent = cloudItems.length ? `${cloudItems.length}개` : '';
    if (cloudError) cloudListEl.innerHTML = `<li class="save-empty">${escape(cloudError)}</li>`;
    else cloudListEl.innerHTML = cloudItems.length
      ? cloudItems.map(cloudRowHtml).join('')
      : '<li class="save-empty">아직 클라우드에 저장한 프로젝트가 없습니다. 프로젝트를 저장하면 여기에도 자동으로 저장됩니다.</li>';
  };

  /** 목록을 새로 불러오지 않고 지금 가진 것으로 다시 그린다. */
  const paint = () => {
    renderLocal();
    renderCloud();
  };

  const loadCloud = async () => {
    cloudError = '';
    cloudItems = [];
    if (!cloud || !user) return;
    try {
      cloudItems = await cloud.list();
    } catch (error) {
      cloudError = cloud.message(error, '클라우드 목록을 불러오지 못했습니다.');
    }
  };

  const render = async () => {
    [items] = await Promise.all([actions.list(), loadCloud()]);
    paint();
  };

  /** 칸 하나를 올리거나 받는 동안 버튼을 '…중'으로 바꿔 둔다. */
  const runBusy = async (id, work) => {
    if (busy.has(id)) return;
    busy.add(id);
    paint();
    try {
      await work();
    } finally {
      busy.delete(id);
      await render();
    }
  };

  /** 이름 칸을 입력 칸으로 바꾼다. Enter나 포커스를 옮기면 바꾸고, Esc를 누르면 그만둔다. */
  const startRename = (row, item) => {
    const main = row.querySelector('.save-main');
    const input = Object.assign(document.createElement('input'), {
      type: 'text', className: 'save-input', value: item.name, spellcheck: false,
    });
    input.setAttribute('aria-label', '새 프로젝트 이름');
    main.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async (apply) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (apply && name && name !== item.name) await actions.rename(item.id, name);
      render();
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

  listEl.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    const row = event.target.closest('.save-row');
    if (!button || !row) return;
    const item = items.find((entry) => entry.id === row.dataset.id);
    if (!item) return;
    const act = button.dataset.act;
    if (act === 'open') actions.open(item.id);
    else if (act === 'rename') startRename(row, item);
    else if (act === 'download') actions.download(item.id);
    else if (act === 'remove') actions.remove(item.id, item.name);
    else if (act === 'upload') cloud.upload(item.id);
  });

  dialog.querySelector('[data-act="close"]').addEventListener('click', () => dialog.close());

  if (cloud) {
    cloudEl.hidden = false;

    cloudListEl.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-act]');
      const row = event.target.closest('.save-row');
      if (!button || !row) return;
      const item = cloudItems.find((entry) => entry.id === row.dataset.id);
      if (!item) return;
      if (button.dataset.act === 'receive') runBusy(item.id, () => cloud.receive(item));
      else if (button.dataset.act === 'cloud-remove') runBusy(item.id, () => cloud.remove(item));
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
      if (user) say('');
      if (dialog.open) render();
    }).catch(() => say('클라우드에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'));
  }

  const open = async () => {
    await render();
    if (dialog.open) return;
    dialog.showModal();
    // 열자마자 닫기(X) 단추에 포커스 테두리가 생기지 않게 창 자체에 포커스를 둔다. Tab을 누르면 단추로 옮겨 간다.
    dialog.focus();
  };

  const close = () => dialog.close();

  /** 창이 열려 있을 때만 목록을 다시 그린다. */
  const refresh = () => (dialog.open ? render() : Promise.resolve());

  /** id 칸의 이름을 바로 고칠 수 있게 입력 칸을 연다. */
  const rename = (id) => {
    const row = [...listEl.querySelectorAll('.save-row')].find((el) => el.dataset.id === id);
    const item = items.find((entry) => entry.id === id);
    if (row && item) startRename(row, item);
  };

  return { open, close, refresh, rename, isOpen: () => dialog.open };
};
