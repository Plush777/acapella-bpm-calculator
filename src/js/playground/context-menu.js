// 오른쪽 클릭 메뉴. 메뉴 줄의 메뉴(편집, 트랙 …) 항목을 그대로 복사해 마우스 자리에 띄운다.
// 항목을 따로 적지 않으므로, 메뉴 줄의 메뉴를 고치면 오른쪽 클릭 메뉴도 함께 바뀐다.
// 모양은 메뉴 줄 메뉴(.mb-menu)와 같고, 자리만 마우스 위치에 고정(.cm-menu)한다.
// 그래프 점 메뉴처럼 메뉴 줄에 없는 메뉴는 항목 HTML과 고를 때 부를 함수(onPick)를 따로 받아 띄운다.
//
//   ↑ ↓ Home End 로 항목을 옮기고, Enter로 고르고, Esc나 메뉴 밖을 누르면 닫는다.

import { applyMenuState } from './menubar.js';

const EDGE = 4;   // 창 끝에서 이만큼은 띄운다(px).

const NOT_TEXT = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

/** 글자를 넣는 칸인지(input의 글 종류, textarea, 고칠 수 있는 요소) */
const isTextField = (el) => (el.matches?.('input') && !NOT_TEXT.has(el.type))
  || el.matches?.('textarea') || el.isContentEditable;

/**
 * @param {HTMLElement} host  메뉴를 붙일 곳(.pg 안)
 * @param {object} options
 * @param {(act: string) => void} options.onAction
 * @param {() => { disabled: Set<string>, checked: Record<string, boolean> }} options.getState
 */
export const createContextMenu = (host, { onAction, getState }) => {
  const menu = document.createElement('div');
  menu.className = 'mb-menu cm-menu';
  menu.setAttribute('role', 'menu');
  menu.tabIndex = -1;
  menu.hidden = true;
  host.append(menu);

  const itemsOf = () => [...menu.querySelectorAll('[role^="menuitem"]:not([disabled]):not([hidden])')];

  const isOpen = () => !menu.hidden;

  let pick = null;   // 따로 받은 메뉴를 고를 때 부를 함수. 메뉴 줄 메뉴면 null

  const close = () => {
    if (!isOpen()) return;
    menu.hidden = true;
    menu.replaceChildren();
    pick = null;
  };

  /**
   * source(메뉴 줄의 .mb-menu, 또는 항목 HTML 글) 항목으로 (x, y)에 메뉴를 연다. 오른쪽이나 아래로 넘치면 반대쪽으로 편다.
   * label은 화면 읽기 프로그램이 읽을 메뉴 이름이다. onPick을 주면 항목을 고를 때 onAction 대신 부른다.
   */
  const open = (source, x, y, label, onPick = null) => {
    menu.innerHTML = typeof source === 'string' ? source : source.innerHTML;
    menu.setAttribute('aria-label', label);
    pick = onPick;
    if (!onPick) applyMenuState(menu, getState());
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.hidden = false;
    const { width, height } = menu.getBoundingClientRect();
    const left = x + width > window.innerWidth - EDGE ? x - width : x;
    const top = y + height > window.innerHeight - EDGE ? y - height : y;
    menu.style.left = `${Math.max(EDGE, left)}px`;
    menu.style.top = `${Math.max(EDGE, top)}px`;
    // 메뉴에 포커스를 두어 바로 키보드로 고를 수 있게 한다. 항목은 ↓를 누르면 처음 것에 간다.
    menu.focus({ preventScroll: true });
  };

  menu.addEventListener('click', (event) => {
    const item = event.target.closest('[data-act]');
    if (!item || item.disabled) return;
    const handler = pick || onAction;
    close();
    handler(item.dataset.act);
  });

  // 메뉴 위에서 다시 오른쪽 클릭해도 브라우저 메뉴가 뜨지 않게 한다.
  menu.addEventListener('contextmenu', (event) => event.preventDefault());

  menu.addEventListener('keydown', (event) => {
    const items = itemsOf();
    const at = items.indexOf(document.activeElement);
    let handled = true;
    if (event.key === 'ArrowDown') items[(at + 1) % items.length]?.focus();
    else if (event.key === 'ArrowUp') items[at <= 0 ? items.length - 1 : at - 1]?.focus();
    else if (event.key === 'Home') items[0]?.focus();
    else if (event.key === 'End') items[items.length - 1]?.focus();
    else if ((event.key === 'Enter' || event.key === ' ') && at >= 0) items[at].click();
    else if (event.key === 'Escape' || event.key === 'Tab') close();
    else handled = false;
    // 메뉴 안에서 누른 키가 재생(Space) 같은 전역 단축키로 가지 않게 막는다.
    event.stopPropagation();
    if (handled) event.preventDefault();
  });

  // 메뉴 밖을 누르거나, 창을 벗어나거나, 크기를 바꾸거나, 화면을 스크롤하면 닫는다.
  // 트랙 화면처럼 이벤트를 멈추는 곳도 있어 먼저(캡처 단계에서) 받는다.
  document.addEventListener('pointerdown', (event) => {
    if (isOpen() && !menu.contains(event.target)) close();
  }, true);
  document.addEventListener('scroll', (event) => {
    if (!menu.contains(event.target)) close();
  }, true);
  document.addEventListener('wheel', close, { capture: true, passive: true });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);

  // 플레이그라운드 어디서든 브라우저의 오른쪽 클릭 메뉴(뒤로, 새로 고침, 검사 …)를 띄우지 않는다.
  // 트랙 화면은 위의 편집, 트랙 메뉴를 띄우고(arranger.js), 그 밖의 곳은 아무것도 뜨지 않는다.
  // 글을 고치는 칸(이름, 템포 숫자 등)만은 잘라 내기, 복사, 붙여넣기를 쓸 수 있게 브라우저 메뉴를 둔다.
  document.addEventListener('contextmenu', (event) => {
    if (!isTextField(event.target)) event.preventDefault();
  });

  return { open, close, isOpen };
};
