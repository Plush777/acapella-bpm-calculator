// 패널 경계 손잡이. 끌어서 크기를 바꾸고, 방향키로 조금씩 바꾸고, 더블클릭하면 처음 크기로 돌아간다.

const STEP = 10;        // 방향키 한 번에 바뀌는 크기
const BIG_STEP = 40;    // Shift + 방향키

/**
 * @param {HTMLElement} handle
 * @param {object} options
 * @param {'x'|'y'} options.axis      x면 좌우로 끌어 폭을, y면 위아래로 끌어 높이를 바꾼다.
 * @param {() => number} options.get
 * @param {(size: number, wanted: number) => void} options.set   size는 min과 max 안으로 맞춘 크기, wanted는 맞추기 전의 크기
 * @param {() => number} options.min
 * @param {() => number} options.max
 * @param {number | (() => number)} options.initial   더블클릭했을 때 돌아갈 크기 (창 크기에 따라 바뀌면 함수로 준다)
 * @param {boolean} [options.invert] 끄는 방향과 크기가 반대로 바뀔 때 (아래 패널의 위쪽 경계)
 * @param {() => void} [options.onEnd] 다 바꾼 뒤 (저장할 때 쓴다)
 */
export const attachSplitter = (handle, { axis, get, set, min, max, initial, invert = false, label, onEnd = () => {} }) => {
  handle.setAttribute('role', 'separator');
  handle.setAttribute('tabindex', '0');
  handle.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal');
  handle.setAttribute('aria-label', label);
  handle.title = `${label} (끌어서 조절, 더블클릭하면 처음 크기)`;

  const apply = (size) => {
    const next = Math.round(Math.min(max(), Math.max(min(), size)));
    set(next, size);
    handle.setAttribute('aria-valuenow', String(next));
    handle.setAttribute('aria-valuemin', String(Math.round(min())));
    handle.setAttribute('aria-valuemax', String(Math.round(max())));
  };

  const pointOf = (event) => (axis === 'x' ? event.clientX : event.clientY);

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const start = get();
    const from = pointOf(event);
    handle.classList.add('active');
    document.body.classList.add(`resizing-${axis}`);

    const onMove = (ev) => {
      const delta = pointOf(ev) - from;
      apply(start + (invert ? -delta : delta));
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      handle.classList.remove('active');
      document.body.classList.remove(`resizing-${axis}`);
      onEnd();
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });

  handle.addEventListener('dblclick', () => {
    apply(typeof initial === 'function' ? initial() : initial);
    onEnd();
  });

  handle.addEventListener('keydown', (event) => {
    const keys = axis === 'x' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
    const dir = keys[event.key];
    if (!dir || event.ctrlKey || event.metaKey || event.altKey) return;   // Ctrl+← →는 트랙 화면의 확대, 축소다
    event.preventDefault();
    const step = (event.shiftKey ? BIG_STEP : STEP) * dir * (invert ? -1 : 1);
    apply(get() + step);
    onEnd();
  });

  return { apply };
};
