// 확인 창. 브라우저 기본 confirm 대신 플레이그라운드 모양(저장한 프로젝트 창과 같은 Logic 색)으로 묻는다.
//
//   const choice = await ask({ title, message, items, buttons, cancelValue })
//   buttons: [{ label, value, kind: 'default' | 'danger' | '' }]  왼쪽부터 놓는다. 'default'는 파랑이고 처음 포커스를 받는다.
//   Esc나 제목 줄의 X를 누르면 cancelValue를 돌려준다.

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** @param {HTMLDialogElement} dialog */
export const createAsk = (dialog) => {
  const titleEl = dialog.querySelector('#ask-title');
  const messageEl = dialog.querySelector('#ask-message');
  const itemsEl = dialog.querySelector('#ask-items');
  const buttonsEl = dialog.querySelector('#ask-buttons');
  let settle = null;      // 지금 열린 질문에 답하는 함수
  let cancelValue;
  let queue = Promise.resolve();   // 질문이 겹치면 앞의 것에 답한 뒤 다음을 연다.

  const finish = (value) => {
    if (!settle) return;
    const done = settle;
    settle = null;
    dialog.close();
    done(value);
  };

  // Esc: 창을 바로 닫지 않고 '취소'로 답한다.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(cancelValue);
  });
  dialog.querySelector('[data-act="close"]').addEventListener('click', () => finish(cancelValue));

  let values = [];
  buttonsEl.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-index]');
    if (button) finish(values[Number(button.dataset.index)]);
  });

  const show = ({ title, message, items = [], buttons, cancelValue: cancel }) => new Promise((resolve) => {
    settle = resolve;
    cancelValue = cancel;
    values = buttons.map((button) => button.value);
    dialog.classList.toggle('danger', buttons.some((button) => button.kind === 'danger'));
    titleEl.textContent = title;
    messageEl.textContent = message;
    itemsEl.hidden = !items.length;
    itemsEl.innerHTML = items.map((item) => `<li>${escape(item)}</li>`).join('');
    buttonsEl.innerHTML = buttons.map((button, i) => (
      `<button type="button" class="win-btn${button.kind ? ` ${button.kind}` : ''}" data-index="${i}">${escape(button.label)}</button>`
    )).join('');
    dialog.showModal();
    // 파란 기본 단추가 없으면(지우기처럼 되돌릴 수 없는 질문) 습관적으로 Enter를 눌러도 지워지지 않게 첫 단추(취소)에 둔다.
    (buttonsEl.querySelector('.default') ?? buttonsEl.firstElementChild)?.focus();
  });

  /** 질문을 띄우고 누른 단추의 value를 돌려준다. */
  const ask = (options) => {
    const answer = queue.then(() => show(options));
    queue = answer.catch(() => {});
    return answer;
  };

  /** 예/아니오로 묻는다. danger면 확인 단추를 빨갛게 한다. */
  const confirm = (title, message, { ok = '확인', cancel = '취소', danger = false, items } = {}) => ask({
    title,
    message,
    items,
    buttons: [{ label: cancel, value: false }, { label: ok, value: true, kind: danger ? 'danger' : 'default' }],
    cancelValue: false,
  });

  return { ask, confirm, isOpen: () => dialog.open };
};
