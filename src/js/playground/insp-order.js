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

  /** 끄는 동안 놓일 자리에 파란 선을 보이고, 손을 떼면 옮긴다. 트랙 순서 바꾸기(arranger.js)와 같은 방식이다. */
  list.addEventListener('pointerdown', (event) => {
    dragged = false;
    const tab = event.target.closest('[role="tab"]');
    if (!tab || event.button !== 0 || !event.isPrimary) return;
    const startY = event.clientY;
    const from = tabs().indexOf(tab);
    let marker = null;
    let to = from;
    tab.setPointerCapture(event.pointerId);

    const onMove = (ev) => {
      if (!marker && Math.abs(ev.clientY - startY) < DRAG_START) return;
      if (!marker) {
        dragged = true;
        marker = document.createElement('div');
        marker.className = 'insp-drop';
        list.append(marker);
        tab.classList.add('insp-dragging');
        list.classList.add('insp-moving');
      }
      const rects = tabs().map((el) => el.getBoundingClientRect());
      // 놓을 틈: 마우스보다 가운데가 위에 있는 단추 수(0이면 맨 위, rects.length면 맨 아래)
      const gap = rects.filter((r) => (r.top + r.bottom) / 2 < ev.clientY).length;
      to = gap > from ? gap - 1 : gap;
      // 선은 단추 사이 4px 틈의 한가운데에 둔다.
      const y = gap < rects.length ? rects[gap].top - 3 : rects[rects.length - 1].bottom + 1;
      marker.style.top = `${y - list.getBoundingClientRect().top}px`;
      marker.hidden = to === from;
    };

    const onEnd = (ev) => {
      tab.removeEventListener('pointermove', onMove);
      tab.removeEventListener('pointerup', onEnd);
      tab.removeEventListener('pointercancel', onEnd);
      if (!marker) return;
      marker.remove();
      tab.classList.remove('insp-dragging');
      list.classList.remove('insp-moving');
      if (ev.type === 'pointerup') move(tab, to);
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
