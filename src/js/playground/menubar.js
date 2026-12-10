// 맨 위 메뉴 줄(파일, 편집, 보기 …). 데스크톱 프로그램의 메뉴처럼 동작한다.
//
//   메뉴 이름을 누르면 열리고, 열린 채로 다른 메뉴 이름에 마우스를 올리면 그 메뉴로 바뀐다.
//   ← → 로 옆 메뉴, ↑ ↓ 로 항목을 옮기고, Enter로 고르고, Esc로 닫는다.
//   F10을 누르면 메뉴 줄로 들어간다.

/**
 * 지금 상태에 맞게 메뉴 항목을 끄고(disabled) 체크 표시를 한다.
 * labels에 글이 있으면 항목 이름을 그 글로 바꾸고, 없으면 HTML에 적은 원래 이름으로 돌린다.
 * 메뉴 줄과 오른쪽 클릭 메뉴(context-menu.js)가 함께 쓴다.
 */
export const applyMenuState = (menu, { disabled, checked, labels = {} }) => {
  menu.querySelectorAll('[data-act]').forEach((item) => {
    const { act } = item.dataset;
    const name = item.querySelector('span');
    if (name) {
      item.dataset.label ??= name.textContent;
      name.textContent = labels[act] || item.dataset.label;
    }
    item.disabled = disabled.has(act);
    if (item.getAttribute('role') === 'menuitemcheckbox') item.setAttribute('aria-checked', String(Boolean(checked[act])));
  });
};

/**
 * @param {HTMLElement} root  role="menubar"
 * @param {object} options
 * @param {(act: string) => void} options.onAction
 * @param {() => { disabled: Set<string>, checked: Record<string, boolean>, labels?: Record<string, string> }} options.getState
 *        메뉴를 열 때마다 불러 항목을 끄거나(disabled) 체크 표시를 하고, 이름이 바뀌는 항목(labels)을 채운다.
 */
export const createMenubar = (root, { onAction, getState }) => {
  const tops = [...root.querySelectorAll('.mb-top')];
  let current = -1;   // 열려 있는 메뉴 번호. 닫혀 있으면 -1

  const menuOf = (i) => tops[i].nextElementSibling;
  const itemsOf = (menu) => [...menu.querySelectorAll('[role^="menuitem"]:not([disabled]):not([hidden])')];

  /** 지금 상태에 맞게 항목을 끄고 체크 표시를 한다. */
  const refresh = (menu) => applyMenuState(menu, getState());

  const close = ({ focusTop = false } = {}) => {
    if (current < 0) return;
    const top = tops[current];
    menuOf(current).hidden = true;
    top.setAttribute('aria-expanded', 'false');
    top.classList.remove('open');
    current = -1;
    if (focusTop) top.focus();
  };

  const open = (i, { focusItem = null } = {}) => {
    close();
    current = i;
    const menu = menuOf(i);
    refresh(menu);
    menu.hidden = false;
    tops[i].setAttribute('aria-expanded', 'true');
    tops[i].classList.add('open');
    tops[i].focus();
    const items = itemsOf(menu);
    if (focusItem === 'first') items[0]?.focus();
    if (focusItem === 'last') items[items.length - 1]?.focus();
  };

  const wrap = (i) => (i + tops.length) % tops.length;

  /** 메뉴 줄에서 손을 뗀다. 포커스가 남아 있으면 Space 같은 단축키를 메뉴가 가로챈다. */
  const leave = () => {
    close();
    if (root.contains(document.activeElement)) document.activeElement.blur();
  };

  /* ---------- 마우스 ---------- */

  tops.forEach((top, i) => {
    top.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      if (current === i) leave();
      else open(i);
    });
    // 메뉴가 하나 열려 있으면, 다른 메뉴 이름에 올리기만 해도 그 메뉴로 바뀐다.
    top.addEventListener('pointerenter', () => {
      if (current >= 0 && current !== i) open(i);
    });
  });

  root.addEventListener('click', (event) => {
    const item = event.target.closest('.mb-menu [data-act]');
    if (!item || item.disabled) return;
    leave();
    onAction(item.dataset.act);
  });

  // 메뉴 밖을 누르거나 창을 벗어나면 닫는다. 트랙 화면처럼 이벤트를 멈추는 곳도 있어 먼저(캡처 단계에서) 받는다.
  document.addEventListener('pointerdown', (event) => {
    if (current >= 0 && !root.contains(event.target)) leave();
  }, true);
  window.addEventListener('blur', () => close());

  /* ---------- 키보드 ---------- */

  root.addEventListener('keydown', (event) => {
    const topIndex = tops.indexOf(event.target);
    const inMenu = current >= 0 && menuOf(current).contains(event.target);
    let handled = true;

    if (topIndex >= 0) {
      if (['Enter', ' ', 'ArrowDown'].includes(event.key)) open(topIndex, { focusItem: 'first' });
      else if (event.key === 'ArrowUp') open(topIndex, { focusItem: 'last' });
      else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const next = wrap(topIndex + (event.key === 'ArrowRight' ? 1 : -1));
        if (current >= 0) open(next);
        else tops[next].focus();
      } else if (event.key === 'Escape') leave();
      else handled = false;
    } else if (inMenu) {
      const items = itemsOf(menuOf(current));
      const at = items.indexOf(event.target);
      if (event.key === 'ArrowDown') items[(at + 1) % items.length]?.focus();
      else if (event.key === 'ArrowUp') items[(at - 1 + items.length) % items.length]?.focus();
      else if (event.key === 'Home') items[0]?.focus();
      else if (event.key === 'End') items[items.length - 1]?.focus();
      else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        open(wrap(current + (event.key === 'ArrowRight' ? 1 : -1)), { focusItem: 'first' });
      } else if (event.key === 'Escape') close({ focusTop: true });
      else if (event.key === 'Tab') {
        close();
        handled = false;
      } else if (event.key === 'Enter' || event.key === ' ') event.target.click();
      else handled = false;
    } else handled = false;

    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  // F10: 메뉴 줄로 들어간다 (윈도우 프로그램과 같다).
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'F10') return;
    event.preventDefault();
    if (current >= 0) close();
    tops[0].focus();
  });

  return { close, isOpen: () => current >= 0 };
};
