// 인스펙터 세로 단추 줄의 순서. 내용 단추를 위아래로 끌어 자리를 바꾸고, 바꾼 순서를 이 브라우저에 기억한다.
// 맨 위의 인스펙터 열고 닫기 단추는 이 묶음 밖에 있어 늘 제자리다.
// 바꾼 적이 없으면 playground.html에 적힌 순서가 처음 순서다.

const ORDER_KEY = 'acapella-playground-inspector-order';   // 내용 이름(data-insp)을 위에서부터 적은 배열
const DRAG_START = 5;   // 이만큼(px) 움직여야 끌기로 본다. 누르다가 손이 조금 흔들린 것은 누르기로 둔다.

/** @param {HTMLElement} list 내용 단추([role=tab][data-insp])가 세로로 놓인 묶음 */
export const createInspectorOrder = (list) => {
  /** 지금 보이는 순서대로의 단추 */
  const tabs = () => [...list.querySelectorAll('[role="tab"]')];

  const restore = () => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(ORDER_KEY)); } catch { /* 읽지 못하면 처음 순서로 둔다 */ }
    if (!Array.isArray(saved)) return;
    const found = tabs();
    const keys = found.map((tab) => tab.dataset.insp);
    const order = [...new Set(saved)].filter((key) => keys.includes(key));
    // 순서를 기억한 뒤에 새로 생긴 단추는 처음 순서에서 바로 위에 있던 단추 다음에 끼운다.
    keys.forEach((key, i) => {
      if (!order.includes(key)) order.splice(i ? order.indexOf(keys[i - 1]) + 1 : 0, 0, key);
    });
    list.append(...order.map((key) => found[keys.indexOf(key)]));
  };

  /** 단추를 to번째 자리로 옮기고 기억한다. 옮기는 단추는 그대로 두고 둘레의 단추를 옮겨, 포커스가 풀리지 않게 한다. */
  const move = (tab, to) => {
    const all = tabs();
    const from = all.indexOf(tab);
    if (to === from || to < 0 || to >= all.length) return;
    if (to > from) tab.before(...all.slice(from + 1, to + 1));
    else tab.after(...all.slice(to, from));
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(tabs().map((el) => el.dataset.insp)));
    } catch { /* 기억하지 못하면 다음에 처음 순서로 열린다 */ }
  };

  let dragged = false;   // 방금 끌었는지. 손을 뗄 때 따라오는 click으로 내용이 열리지 않게 한다.

  /**
   * 끄는 동안 단추들을 놓았을 때의 순서로 미리 보인다. 끄는 단추는 놓일 칸에 파란 점선으로 들어가 있고, 지나친 단추는 한 칸씩 비켜선다.
   * 손을 따라오는 것은 줄 바깥의 이름표(아이콘과 이름)다. 손 아래에 두면 정작 놓일 칸을 가린다.
   * 자리는 끄는 동안 바뀌지 않는 offsetTop으로 셈한다(transform은 여기에 들지 않는다).
   */
  list.addEventListener('pointerdown', (event) => {
    dragged = false;
    const tab = event.target.closest('[role="tab"]');
    if (!tab || event.button !== 0 || !event.isPrimary) return;
    const all = tabs();
    const tops = all.map((el) => el.offsetTop);
    const from = all.indexOf(tab);
    const startY = event.clientY;
    let tag = null;   // 손을 따라오는 이름표
    let to = from;
    tab.setPointerCapture(event.pointerId);

    const start = () => {
      dragged = true;
      tag = document.createElement('div');
      tag.className = 'insp-drag-tag';
      tag.setAttribute('aria-hidden', 'true');
      tag.append(tab.querySelector('.icon').cloneNode(true), tab.getAttribute('aria-label'));
      list.append(tag);
      tab.classList.add('insp-dragging');
      list.classList.add('insp-moving');
    };

    const onMove = (ev) => {
      if (!tag && Math.abs(ev.clientY - startY) < DRAG_START) return;
      if (!tag) start();
      // 이름표는 단추 묶음의 위아래 끝을 넘지 않는다.
      const at = Math.min(tops[tops.length - 1], Math.max(tops[0], tops[from] + ev.clientY - startY));
      tag.style.top = `${at}px`;
      const far = tops.map((top) => Math.abs(top - at));
      to = far.indexOf(Math.min(...far));   // 이름표와 가장 가까운 칸
      all.forEach((el, i) => {
        let next = i;
        if (el === tab) next = to;
        else if (i > from && i <= to) next = i - 1;
        else if (i < from && i >= to) next = i + 1;
        el.style.transform = next === i ? '' : `translateY(${tops[next] - tops[i]}px)`;
      });
    };

    const onEnd = (ev) => {
      tab.removeEventListener('pointermove', onMove);
      tab.removeEventListener('pointerup', onEnd);
      tab.removeEventListener('pointercancel', onEnd);
      if (!tag) return;
      tag.remove();
      tab.classList.remove('insp-dragging');
      list.classList.remove('insp-moving');
      all.forEach((el) => { el.style.transform = ''; });
      if (ev.type === 'pointerup') move(tab, to);   // 끊겼으면(pointercancel) 제자리에 둔다
    };

    tab.addEventListener('pointermove', onMove);
    tab.addEventListener('pointerup', onEnd);
    tab.addEventListener('pointercancel', onEnd);
  });

  // 단추의 click보다 먼저 받는다. 키보드로 누른 click(detail 0)은 막지 않는다.
  list.addEventListener('click', (event) => {
    if (!dragged || event.detail === 0) return;
    dragged = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  // 키보드로는 단추에서 Alt+↑ ↓로 한 칸씩 옮긴다.
  list.addEventListener('keydown', (event) => {
    const dir = event.altKey && { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const tab = event.target.closest('[role="tab"]');
    if (!dir || !tab) return;
    event.preventDefault();
    event.stopPropagation();
    move(tab, tabs().indexOf(tab) + dir);
  });

  restore();
  return { tabs };
};
