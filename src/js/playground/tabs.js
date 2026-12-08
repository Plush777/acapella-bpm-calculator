// 프로젝트 탭 줄. 브라우저 탭처럼 여러 프로젝트를 열어 두고 오간다.
// 그리기와 마우스 입력만 맡고, 실제로 탭을 바꾸고 닫는 일은 main.js가 넘겨준 actions가 한다.
//
//   누르기              그 탭으로 바꾸기
//   × 또는 가운데 버튼  탭 닫기
//   + 버튼, 빈 곳 더블클릭  새 탭
//   ← → (탭에 포커스)  옆 탭으로 옮기기

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

/**
 * @param {HTMLElement} root
 * @param {{ select: (id) => void, close: (id) => void, add: () => void }} actions
 */
export const createTabs = (root, actions) => {
  root.setAttribute('role', 'tablist');
  root.setAttribute('aria-label', '열린 프로젝트');

  /** @param {{ id, title, dirty, active }[]} tabs */
  const render = (tabs) => {
    const focused = root.contains(document.activeElement) ? document.activeElement.closest('.ptab')?.dataset.id : null;
    root.innerHTML = `${tabs.map((tab) => `
      <div class="ptab${tab.active ? ' active' : ''}${tab.dirty ? ' dirty' : ''}" data-id="${escape(tab.id)}">
        <button type="button" class="ptab-main" role="tab" aria-selected="${tab.active}" tabindex="${tab.active ? 0 : -1}"
          title="${escape(tab.title)}${tab.dirty ? ' (저장하지 않음)' : ''}">
          ${icon('wave')}<span class="ptab-title">${escape(tab.title)}</span>
        </button>
        <button type="button" class="ptab-close" data-act="close" title="탭 닫기" aria-label="${escape(tab.title)} 탭 닫기">
          <span class="ptab-dot" aria-hidden="true"></span>${icon('close')}
        </button>
      </div>`).join('')}
      <button type="button" class="ptab-new" data-act="add" title="새 탭" aria-label="새 탭">${icon('plus')}</button>`;
    if (focused) root.querySelector(`.ptab[data-id="${CSS.escape(focused)}"] .ptab-main`)?.focus();
    root.querySelector('.ptab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="add"]')) {
      actions.add();
      return;
    }
    const tab = event.target.closest('.ptab');
    if (!tab) return;
    if (event.target.closest('[data-act="close"]')) actions.close(tab.dataset.id);
    else actions.select(tab.dataset.id);
  });

  // 가운데 버튼으로 누르면 닫는다(브라우저와 같다). 누를 때 자동 스크롤이 켜지지 않게 막는다.
  root.addEventListener('mousedown', (event) => {
    if (event.button === 1 && event.target.closest('.ptab')) event.preventDefault();
  });
  root.addEventListener('auxclick', (event) => {
    const tab = event.target.closest('.ptab');
    if (event.button === 1 && tab) actions.close(tab.dataset.id);
  });

  // 탭이 없는 빈 곳을 더블클릭하면 새 탭
  root.addEventListener('dblclick', (event) => {
    if (event.target === root) actions.add();
  });

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const tabs = [...root.querySelectorAll('.ptab')];
    const index = tabs.findIndex((tab) => tab.contains(event.target));
    if (index < 0) return;
    event.preventDefault();
    const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    actions.select(next.dataset.id);
  });

  // 세로 휠로도 탭 줄을 옆으로 넘긴다.
  root.addEventListener('wheel', (event) => {
    if (root.scrollWidth <= root.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    root.scrollLeft += event.deltaY;
    event.preventDefault();
  }, { passive: false });

  return { render };
};
