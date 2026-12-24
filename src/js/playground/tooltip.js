// 툴팁. 브라우저가 띄우는 기본 title 툴팁 대신 DAW 모양의 상자(.pg-tip)를 띄운다.
//
// 글은 지금까지처럼 요소의 title에 적는다. 새 단추를 더하거나 title을 바꾸는 쪽은 이 파일을 몰라도 된다.
// 마우스가 올라온 동안만 그 요소의 title을 빈 값으로 두어 기본 툴팁을 막고, 벗어나면 되돌린다.
// (지우지 않고 비우는 까닭: 지우면 브라우저가 바깥 요소의 title을 대신 띄운다. 늘 비워 두면 화면 낭독기가 읽을 글이 없다.)
//
//   마우스를 올리고 잠시 멈추기   툴팁 보이기. 하나를 보다가 옆 요소로 옮기면 바로 보인다.
//   누르기, 키 누르기, 스크롤     숨기기. 그 요소를 벗어났다가 다시 올 때까지 띄우지 않는다.
//   손가락(터치)                  띄우지 않는다(기본 툴팁과 같다).

const DELAY_MS = 450;   // 마우스를 올리고 툴팁이 뜨기까지(탭 이름 툴팁과 같다)
const REST_MS = 80;     // 이만큼은 마우스가 멈춰 있어야 띄운다. 지나가는 길에는 뜨지 않는다.
const WARM_MS = 300;    // 툴팁이 사라지고 이 안에 다른 요소로 오면 기다리지 않고 띄운다.
const GAP = 6;          // 요소와 툴팁 사이(px)
const EDGE = 6;         // 화면 끝과 툴팁 사이(px)
const WIDE = 140;       // 이보다 넓은 요소(눈금자, 목록 줄)는 가운데 대신 마우스가 있는 가로 자리에 맞춘다.
const TALL = 48;        // 이보다 높은 요소(파형, 레코드판)는 아래 끝 대신 마우스 바로 아래에 띄운다.
const AWAY = 32;        // 마우스 자리에 띄운 툴팁은 마우스가 이만큼 움직이면 숨긴다. 보려는 곳을 가리지 않게 한다.

const sameBox = (a, b) => ['left', 'top', 'width', 'height'].every((key) => Math.abs(a[key] - b[key]) < 2);

const inBox = (box, { x, y }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

/** 페이지 전체의 title 툴팁을 바꾼다. 한 번만 부른다. */
export const createTooltip = () => {
  // 열린 대화상자보다 위에 띄우려면 popover가 있어야 한다. 없는 옛 브라우저에서는 기본 툴팁을 그대로 쓴다.
  if (!HTMLElement.prototype.showPopover) return;

  const tip = document.createElement('div');
  tip.className = 'pg-tip';
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual');
  document.body.append(tip);

  let target = null;      // 마우스가 올라와 있는, title이 있는 요소
  let text = '';          // 비워 두기 전의 title
  let quiet = false;      // 이 요소에서는 벗어날 때까지 띄우지 않는다.
  let pressed = null;     // 마지막에 누른 요소의 자리
  let released = null;    // 마우스 단추를 뗀 자리. 마우스가 움직이면 null
  let timer = 0;
  let point = { x: 0, y: 0 };
  let movedAt = 0;
  let shownAt = null;     // 툴팁을 띄웠을 때의 마우스 자리. 숨어 있으면 null
  let hiddenAt = -Infinity;

  const hide = () => {
    clearTimeout(timer);
    if (!shownAt) return;
    shownAt = null;
    hiddenAt = performance.now();
    tip.hidePopover();
  };

  const hush = () => {
    hide();
    quiet = true;
  };

  /** 글을 넣는다. 줄을 나눠 적은 글은 첫 줄이 이름이라 굵게 한다. */
  const fill = () => {
    const [head, ...rest] = text.split('\n');
    tip.textContent = rest.length ? `\n${rest.join('\n')}` : head;
    if (!rest.length) return;
    const name = document.createElement('b');
    name.textContent = head;
    tip.prepend(name);
  };

  const place = () => {
    const box = target.getBoundingClientRect();
    const tall = box.height > TALL;
    const center = box.width > WIDE ? point.x : box.left + box.width / 2;
    const below = tall ? point.y + 20 : box.bottom + GAP;
    const above = (tall ? point.y - 10 : box.top - GAP) - tip.offsetHeight;
    const left = Math.max(EDGE, Math.min(center - tip.offsetWidth / 2, window.innerWidth - tip.offsetWidth - EDGE));
    const top = below + tip.offsetHeight <= window.innerHeight - EDGE ? below : Math.max(EDGE, above);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  };

  const show = () => {
    if (!target?.getClientRects().length) return;   // 기다리는 사이 다시 그려져 없어졌거나 숨었다.
    if (performance.now() - movedAt < REST_MS) {
      timer = setTimeout(show, REST_MS);
      return;
    }
    fill();
    tip.showPopover();
    shownAt = { ...point };
    place();
  };

  const wait = (ms) => {
    clearTimeout(timer);
    if (text && !quiet) timer = setTimeout(show, ms);
  };

  // 올라와 있는 동안 다른 코드가 title을 바꾸면(재생/정지, 인스펙터 열기/닫기) 새 글을 가져오고 다시 비운다.
  const watcher = new MutationObserver(() => take());

  const take = () => {
    text = (target.getAttribute('title') ?? '').trim();
    if (text) target.setAttribute('title', '');
    watcher.takeRecords();   // 방금 비운 것은 바뀐 것으로 치지 않는다.
    if (!text) hide();
    else if (shownAt) {
      fill();
      place();
    } else wait(DELAY_MS);
  };

  const leave = () => {
    if (!target) return;
    hide();
    watcher.disconnect();
    if (text && target.getAttribute('title') === '') target.setAttribute('title', text);
    target = null;
    text = '';
  };

  const enter = (el, event) => {
    target = el;
    // 누르면 다시 그려지는 단추(M, S 등)는 같은 자리에 새 요소가 생긴다. 방금 누른 단추로 보고 툴팁을 다시 띄우지 않는다.
    // 끌어다 놓은 것(클립의 템포, 키 표시)은 자리가 바뀐다. 놓은 뒤 마우스가 그대로면 역시 띄우지 않는다.
    const dropped = released && released.x === point.x && released.y === point.y;   // pointermove보다 먼저 오므로 여기서도 견준다.
    quiet = event.buttons !== 0 || Boolean(dropped || (pressed && sameBox(pressed, el.getBoundingClientRect())));
    const warm = performance.now() - hiddenAt < WARM_MS;
    watcher.observe(el, { attributes: true, attributeFilter: ['title'] });
    take();
    if (warm) wait(REST_MS);
  };

  // 모두 잡는 단계(capture)에서 받는다. 안쪽에서 이벤트를 막는 부품(이름 입력칸, 노브)에서도 듣게 한다.
  const listen = (type, listener) => document.addEventListener(type, listener, { capture: true, passive: true });

  listen('pointerover', (event) => {
    const el = event.pointerType === 'touch' ? null : event.target.closest?.('[title]') ?? null;
    if (el && el === target) return;
    point = { x: event.clientX, y: event.clientY };
    movedAt = performance.now();
    leave();
    // 누른 자리를 벗어났을 때만 잊는다. 단추가 다시 그려질 때는 마우스가 그대로여도 바깥 요소를 한 번 거쳐 온다.
    if (pressed && !inBox(pressed, point)) pressed = null;
    if (el) enter(el, event);
  });

  listen('pointermove', (event) => {
    if (released && (event.clientX !== released.x || event.clientY !== released.y)) released = null;
    if (!target) return;
    point = { x: event.clientX, y: event.clientY };
    movedAt = performance.now();
    if (!shownAt || Math.hypot(point.x - shownAt.x, point.y - shownAt.y) <= AWAY) return;
    const box = target.getBoundingClientRect();
    if (box.width > WIDE || box.height > TALL) hush();
  });

  // 마우스가 창 밖으로 나갔다.
  listen('pointerout', (event) => {
    if (!event.relatedTarget) leave();
  });

  listen('pointerdown', () => {
    pressed = target?.getBoundingClientRect() ?? null;
    hush();
  });
  listen('pointerup', (event) => {
    released = { x: event.clientX, y: event.clientY };
  });
  ['keydown', 'wheel', 'dragstart'].forEach((type) => listen(type, hush));

  // 재생하는 동안 트랙 화면이 스스로 넘어가도, 넘어가는 칸 밖에 있는 단추의 툴팁은 그대로 둔다.
  listen('scroll', (event) => {
    if (target && event.target.contains(target)) hush();
  });

  window.addEventListener('blur', hush);
};
