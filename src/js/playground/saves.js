// 저장한 프로젝트 창. 목록을 그리고 열기, 이름 바꾸기, 파일로 받기, 지우기를 연결한다.
// 실제 저장과 열기는 main.js가 넘겨준 actions가 한다.

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

const sizeText = (bytes) => {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
};

const timeText = (ms) => new Date(ms).toLocaleString('ko-KR', {
  year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ list, currentId, openIds, open, save, rename, remove, download }} actions
 */
export const createSaves = (dialog, actions) => {
  const listEl = dialog.querySelector('#save-list');
  const countEl = dialog.querySelector('#saves-count');
  dialog.querySelector('#saves-origin').textContent = window.location.host || '이 앱';
  let items = [];

  const rowHtml = (item) => {
    const current = item.id === actions.currentId();
    const open = !current && actions.openIds().has(item.id);
    return `<li class="save-row${current ? ' current' : ''}" data-id="${escape(item.id)}">
      <button type="button" class="save-main" data-act="open" title="열기">
        <span class="save-name">${escape(item.name)}</span>
        <span class="save-meta">${timeText(item.savedAt)} · 트랙 ${item.tracks} · 클립 ${item.clips} · ${sizeText(item.size)}</span>
      </button>
      ${current ? '<span class="save-badge">지금 연 프로젝트</span>' : ''}
      ${open ? '<span class="save-badge open">다른 탭에 열림</span>' : ''}
      <span class="save-actions">
        <button type="button" class="ibtn" data-act="rename">이름 바꾸기</button>
        <button type="button" class="ibtn" data-act="download" title="${escape(item.name)}.abpm 파일로 내려받기">${icon('export')}파일로 받기</button>
        <button type="button" class="ibtn danger" data-act="remove" title="지우기" aria-label="${escape(item.name)} 지우기">${icon('trash')}</button>
      </span>
    </li>`;
  };

  const render = async () => {
    items = await actions.list();
    countEl.textContent = items.length ? `${items.length}개` : '';
    listEl.innerHTML = items.length
      ? items.map(rowHtml).join('')
      : '<li class="save-empty">아직 저장한 프로젝트가 없습니다. <kbd>Ctrl</kbd><kbd>S</kbd>를 누르면 지금 프로젝트가 여기에 저장됩니다.</li>';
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
  });

  dialog.querySelector('[data-act="save-now"]').addEventListener('click', () => actions.save());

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
