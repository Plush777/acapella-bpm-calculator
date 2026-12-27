// 탭 줄. 브라우저 탭처럼 여러 프로젝트를 열어 두고 오간다. 믹스도 열면 제 탭이 하나 생긴다(이름은 고칠 수 없다).
// 그리기와 마우스 입력만 맡고, 실제로 탭을 바꾸고 닫고 이름을 바꾸는 일은 main.js가 넘겨준 actions가 한다.
//
//   누르기              그 탭으로 바꾸기
//   이름 더블클릭       이름 고치기 (Enter 확정, Esc 취소)
//   × 또는 가운데 버튼  탭 닫기
//   + 버튼, 빈 곳 더블클릭  새 탭
//   ← → (탭에 포커스)  옆 탭으로 옮기기
//   마우스 올리기       전체 이름 툴팁

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/studio-icons.svg#${name}"/></svg>`;

const DOUBLE_CLICK_MS = 400;   // 두 번 누른 것으로 보는 간격
const TIP_DELAY_MS = 450;      // 마우스를 올리고 툴팁이 뜨기까지

/**
 * @param {HTMLElement} root
 * @param {{ select: (id) => void, close: (id) => void, add: () => void, rename: (id, name) => void, redraw: () => void }} actions
 *   redraw: 탭 줄을 다시 그려 달라고 한다(render를 부른다)
 */
export const createTabs = (root, actions) => {
  root.setAttribute('role', 'tablist');
  root.setAttribute('aria-label', '열린 탭');

  let last = [];          // 마지막으로 그린 탭들
  let editing = null;     // 이름을 고치는 중인 탭 id. 그동안은 다시 그리지 않는다.
  let lastClick = { id: null, at: 0 };

  // 전체 이름 툴팁. 탭 줄은 옆으로 넘어가므로(overflow) 탭 안이 아니라 body에 띄운다.
  const tip = document.createElement('div');
  tip.className = 'ptab-tip';
  tip.id = 'ptab-tip';
  tip.setAttribute('role', 'tooltip');
  document.body.append(tip);
  let tipTimer = 0;
  let tipFor = null;

  const hideTip = () => {
    clearTimeout(tipTimer);
    tipFor = null;
    tip.classList.remove('show');
  };

  const showTip = (tabEl) => {
    const info = last.find((tab) => tab.id === tabEl.dataset.id);
    if (!info || editing) return;
    tip.textContent = info.dirty ? `${info.title} (저장하지 않음)` : info.title;
    tip.classList.add('show');
    const box = tabEl.getBoundingClientRect();
    const width = tip.offsetWidth;
    const left = Math.max(6, Math.min(box.left, window.innerWidth - width - 6));
    tip.style.left = `${left}px`;
    tip.style.top = `${box.bottom + 6}px`;
  };

  /** 이름이 칸보다 길면 끝을 그라데이션으로 흐리게 한다(말줄임표 대신). */
  const markClipped = () => {
    root.querySelectorAll('.ptab-title').forEach((el) => {
      el.classList.toggle('clipped', el.scrollWidth > el.clientWidth + 1);
    });
  };

  /** @param {{ id, title, dirty, active, icon, fixed }[]} tabs icon은 이름 앞 그림(없으면 파형), fixed는 이름을 고칠 수 없는 탭 */
  const render = (tabs) => {
    last = tabs;
    if (editing) return;
    const focused = root.contains(document.activeElement) ? document.activeElement.closest('.ptab')?.dataset.id : null;
    root.innerHTML = `${tabs.map((tab) => `
      <div class="ptab${tab.active ? ' active' : ''}${tab.dirty ? ' dirty' : ''}" data-id="${escape(tab.id)}">
        <button type="button" class="ptab-main" role="tab" aria-selected="${tab.active}" tabindex="${tab.active ? 0 : -1}">
          ${icon(tab.icon ?? 'wave')}<span class="ptab-title">${escape(tab.title)}</span>
        </button>
        <button type="button" class="ptab-close" data-act="close" title="탭 닫기" aria-label="${escape(tab.title)} 탭 닫기">
          <span class="ptab-dot" aria-hidden="true"></span>${icon('close')}
        </button>
      </div>`).join('')}
      <button type="button" class="ptab-new" data-act="add" title="새 탭" aria-label="새 탭">${icon('plus')}</button>`;
    if (focused) root.querySelector(`.ptab[data-id="${CSS.escape(focused)}"] .ptab-main`)?.focus();
    root.querySelector('.ptab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    markClipped();
    if (tipFor && !root.querySelector(`.ptab[data-id="${CSS.escape(tipFor)}"]`)) hideTip();
  };

  /** 탭 이름 자리에 입력칸을 열어 이름을 고친다. */
  const startRename = (id) => {
    const tabEl = root.querySelector(`.ptab[data-id="${CSS.escape(id)}"]`);
    const info = last.find((tab) => tab.id === id);
    const title = tabEl?.querySelector('.ptab-title');
    if (!title || !info || info.fixed || editing) return;
    hideTip();
    editing = id;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ptab-input';
    input.value = info.title;
    input.spellcheck = false;
    input.setAttribute('aria-label', '프로젝트 이름');
    title.replaceWith(input);
    tabEl.classList.add('editing');
    input.focus();
    input.select();

    let done = false;
    /** keep이면 적은 이름으로 바꾸고, 아니면 그만둔다. byKey는 키보드로 끝냈는지(그러면 탭에 포커스를 돌려준다) */
    const finish = (keep, byKey) => {
      if (done) return;
      done = true;
      editing = null;
      const name = input.value.trim();
      // 다른 탭을 눌러서 끝났으면 누르고 있는 탭이 새것으로 바뀌지 않게, 이름 칸만 바로 거두고 다시 그리기는 main.js에 맡긴다.
      input.replaceWith(title);
      tabEl.classList.remove('editing');
      if (byKey) root.querySelector(`.ptab[data-id="${CSS.escape(id)}"] .ptab-main`)?.focus();
      actions.redraw();
      if (keep && name && name !== info.title) actions.rename(id, name);
    };
    input.addEventListener('keydown', (event) => {
      if (!event.ctrlKey && !event.metaKey) event.stopPropagation();   // 탭 줄의 ← → 이동과 전역 단축키가 받지 않게. Ctrl+S는 저장으로 넘긴다
      if (event.key === 'Enter') finish(true, true);
      else if (event.key === 'Escape') finish(false, true);
    });
    input.addEventListener('blur', () => finish(true, false));
    // 입력칸 안을 누르고 끄는 것은 탭 바꾸기나 다시 고치기로 치지 않는다.
    ['click', 'dblclick', 'mousedown'].forEach((type) => input.addEventListener(type, (event) => event.stopPropagation()));
  };

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="add"]')) {
      actions.add();
      return;
    }
    const tab = event.target.closest('.ptab');
    if (!tab) return;
    hideTip();
    if (event.target.closest('[data-act="close"]')) {
      actions.close(tab.dataset.id);
      return;
    }
    // 첫 클릭에 탭이 바뀌며 다시 그려지므로 브라우저의 dblclick 대신 두 클릭 간격으로 더블클릭을 잡는다.
    const now = performance.now();
    const twice = lastClick.id === tab.dataset.id && now - lastClick.at < DOUBLE_CLICK_MS;
    lastClick = twice ? { id: null, at: 0 } : { id: tab.dataset.id, at: now };
    if (twice) startRename(tab.dataset.id);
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

  // 탭이 없는 빈 곳을 더블클릭하면 새 탭, 탭 이름을 더블클릭하면 이름 고치기.
  // 위의 클릭 간격으로 이미 고치기를 시작했으면 startRename이 그냥 돌아간다.
  root.addEventListener('dblclick', (event) => {
    if (event.target === root) {
      if (last.length) actions.add();   // 빈 화면에서는 + 단추도 숨기므로 열지 않는다.
      return;
    }
    const tab = event.target.closest?.('.ptab');
    if (tab && !event.target.closest('[data-act="close"]')) startRename(tab.dataset.id);
  });

  root.addEventListener('keydown', (event) => {
    const tab = event.target.closest('.ptab');
    if (!tab) return;
    // F2: 키보드로 이름 고치기
    if (event.key === 'F2') {
      event.preventDefault();
      startRename(tab.dataset.id);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;   // Ctrl+← →는 트랙 화면의 확대, 축소다
    const tabs = [...root.querySelectorAll('.ptab')];
    const index = tabs.indexOf(tab);
    event.preventDefault();
    const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    actions.select(next.dataset.id);
  });

  // 툴팁: 탭에 마우스를 잠시 올려 두면 전체 이름을 보인다.
  root.addEventListener('mouseover', (event) => {
    const tab = event.target.closest('.ptab');
    if (!tab || event.target.closest('[data-act="close"]')) {
      if (tipFor) hideTip();
      return;
    }
    if (tipFor === tab.dataset.id) return;
    hideTip();
    tipFor = tab.dataset.id;
    tipTimer = setTimeout(() => showTip(tab), TIP_DELAY_MS);
  });
  root.addEventListener('mouseleave', hideTip);
  root.addEventListener('mousedown', hideTip);
  root.addEventListener('scroll', hideTip);

  // 세로 휠로도 탭 줄을 옆으로 넘긴다.
  root.addEventListener('wheel', (event) => {
    if (root.scrollWidth <= root.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    root.scrollLeft += event.deltaY;
    event.preventDefault();
  }, { passive: false });

  // 창 폭이 바뀌면 탭 폭도 바뀌므로 흐림 표시를 다시 정한다.
  new ResizeObserver(markClipped).observe(root);

  return { render };
};
