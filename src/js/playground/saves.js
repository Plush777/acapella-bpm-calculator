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
 * @param {{ watchUser, signIn, signUp, signOut, resetPassword, list, upload, receive, remove, message } | null} cloud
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
  const busy = new Set();   // 올리거나 받는 중인 칸 id

  /** 기기 칸이 클라우드와 어떤 관계인지: 'none' 올린 적 없음, 'same' 같음, 'newer' 기기가 더 최근 */
  const cloudState = (item) => {
    const remote = cloudItems.find((entry) => entry.id === item.id);
    if (!remote) return 'none';
    return item.savedAt > remote.savedAt ? 'newer' : 'same';
  };

  const uploadButton = (item) => {
    if (!user || cloudError) return '';
    if (busy.has(item.id)) return '<button type="button" class="ibtn" disabled>올리는 중…</button>';
    const state = cloudState(item);
    if (state === 'same') return '<span class="save-badge cloud-badge" title="클라우드에 올린 것과 같습니다">클라우드에 있음</span>';
    const title = state === 'newer' ? '바뀐 내용을 클라우드에 다시 올리기' : '클라우드에 올리기';
    return `<button type="button" class="ibtn" data-act="upload" title="${title}">${icon('save')}${state === 'newer' ? '다시 올리기' : '올리기'}</button>`;
  };

  const rowHtml = (item) => {
    const current = item.id === actions.currentId();
    const open = !current && actions.openIds().has(item.id);
    return `<li class="save-row${current ? ' current' : ''}" data-id="${escape(item.id)}">
      <button type="button" class="save-main" data-act="open" title="열기">
        <span class="save-name">${escape(item.name)}</span>
        <span class="save-meta">${metaText(item)}</span>
      </button>
      ${current ? '<span class="save-badge">지금 연 프로젝트</span>' : ''}
      ${open ? '<span class="save-badge open">다른 탭에 열림</span>' : ''}
      <span class="save-actions">
        ${uploadButton(item)}
        <button type="button" class="ibtn" data-act="rename">이름 바꾸기</button>
        <button type="button" class="ibtn" data-act="download" title="${escape(item.name)}.abpm 파일로 내려받기">${icon('export')}파일로 받기</button>
        <button type="button" class="ibtn danger" data-act="remove" title="지우기" aria-label="${escape(item.name)} 지우기">${icon('trash')}</button>
      </span>
    </li>`;
  };

  const cloudRowHtml = (item) => {
    const local = items.find((entry) => entry.id === item.id);
    let label = '';
    if (local) label = local.savedAt > item.savedAt ? '기기에 더 최근 저장이 있음' : '기기에 있음';
    const receive = busy.has(item.id)
      ? '<button type="button" class="ibtn" disabled>받는 중…</button>'
      : `<button type="button" class="ibtn" data-act="receive" title="기기 저장 목록으로 받기">${icon('export')}기기로 받기</button>`;
    return `<li class="save-row" data-id="${escape(item.id)}">
      <div class="save-main static">
        <span class="save-name">${escape(item.name)}</span>
        <span class="save-meta">${metaText(item)}</span>
      </div>
      ${label ? `<span class="save-badge cloud-badge">${label}</span>` : ''}
      <span class="save-actions">
        ${receive}
        <button type="button" class="ibtn danger" data-act="cloud-remove" title="클라우드에서 지우기" aria-label="${escape(item.name)} 클라우드에서 지우기">${icon('trash')}</button>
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
      : '<li class="save-empty">아직 올린 프로젝트가 없습니다. 위 목록에서 <b>올리기</b>를 누르면 여기에 올라갑니다.</li>';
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
    else if (act === 'upload') runBusy(item.id, () => cloud.upload(item.id));
  });

  dialog.querySelector('[data-act="save-now"]').addEventListener('click', () => actions.save());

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

    const field = (name) => loginEl.elements.namedItem(name);
    const say = (text, ok = false) => {
      cloudMsgEl.textContent = text;
      cloudMsgEl.classList.toggle('ok', ok);
    };

    /** 로그인 칸의 단추를 누르는 동안에는 다시 누르지 못하게 한다. */
    const attempt = async (work) => {
      const buttons = loginEl.querySelectorAll('button');
      buttons.forEach((button) => { button.disabled = true; });
      say('');
      try {
        await work(field('email').value.trim(), field('password').value);
      } catch (error) {
        say(cloud.message(error));
      } finally {
        buttons.forEach((button) => { button.disabled = false; });
      }
    };

    loginEl.addEventListener('submit', (event) => {
      event.preventDefault();
      attempt((email, password) => cloud.signIn(email, password));
    });
    loginEl.querySelector('[data-act="sign-up"]').addEventListener('click', () => {
      if (!loginEl.reportValidity()) return;
      attempt((email, password) => cloud.signUp(email, password));
    });
    loginEl.querySelector('[data-act="reset"]').addEventListener('click', () => {
      if (!field('email').reportValidity()) return;
      attempt(async (email) => {
        await cloud.resetPassword(email);
        say(`${email}로 비밀번호 재설정 메일을 보냈습니다.`, true);
      });
    });
    accountEl.querySelector('[data-act="sign-out"]').addEventListener('click', () => cloud.signOut());

    cloud.watchUser((next) => {
      user = next;
      if (user) {
        field('password').value = '';
        say('');
      }
      if (dialog.open) render();
    }).catch(() => say('클라우드에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'));
  }

  const open = async () => {
    await render();
    if (!dialog.open) dialog.showModal();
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
