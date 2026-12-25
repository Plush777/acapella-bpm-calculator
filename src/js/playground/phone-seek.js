// 폰의 콘솔에서 시간 줄 오른쪽에 두는 위치 막대(.ph-seek). 곡 전체에서 지금 어디인지 보이고, 누르거나 끌면 그 자리로 간다.
// 콘솔이 트랙 화면을 다 덮어 눈금자와 재생선이 보이지 않으므로, 듣고 싶은 데를 찾으려고 트랙 화면에 다녀오지 않아도 되게 한다.
//
// 재생선은 손을 뗄 때 한 번만 옮긴다. 끄는 동안 계속 옮기면 재생 중에 소리가 잘게 끊긴다. 그동안은 막대와 시간만 손가락을 따라간다.
// 브라우저의 막대(input type=range)를 쓰지 않는 까닭: 아이폰은 손잡이를 잡아 끌 때만 움직이고, 막대를 톡 누르면 그리로 가지 않는다.

import { byId } from '../views/dom.js';
import { clamp, clock } from './project.js';

/** 키보드로 옮기는 만큼(초). 맨 처음으로 가는 Home은 화면 전체의 단축키가 맡는다. */
const KEY_STEPS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, End: Infinity };

/** 분:초 */
const minutes = (time) => clock(Math.floor(time)).slice(0, -4);

/**
 * @param {object} deps
 * @param {() => number} deps.getEnd   곡의 길이(초). 클립이 없으면 0이고, 그때는 누를 수 없다.
 * @param {(time: number) => number} deps.snap   손가락으로 고른 시간을 스냅에 맞춘다
 * @param {(time: number) => void} deps.onSeek   재생선을 옮긴다
 */
export const createPhoneSeek = ({ getEnd, snap, onSeek }) => {
  const root = byId('ph-seek');
  const rail = byId('ph-seek-rail');
  const total = byId('ph-seek-total');
  let held = null;    // 끄는 동안 손가락이 가리키는 시간. 끌지 않으면 null
  let finger = null;  // 끌고 있는 손가락(pointerId). 다른 손가락이 함께 닿아도 따라가지 않는다.
  let drawn = '';

  const timeAt = (clientX) => {
    const { left, width } = rail.getBoundingClientRect();
    const end = getEnd();
    return clamp(snap(clamp((clientX - left) / width, 0, 1) * end), 0, end);
  };

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || finger !== null || !getEnd()) return;
    finger = event.pointerId;
    root.setPointerCapture(finger);
    root.classList.add('held');
    held = timeAt(event.clientX);
  });
  root.addEventListener('pointermove', (event) => {
    if (event.pointerId === finger) held = timeAt(event.clientX);
  });
  /** 손을 떼면 옮기고, 끊겼으면(전화가 오거나 화면을 돌렸을 때) 그대로 둔다. */
  const drop = (event) => {
    if (event.pointerId !== finger) return;
    const time = held;
    finger = null;
    held = null;
    root.classList.remove('held');
    if (event.type === 'pointerup') onSeek(time);
  };
  root.addEventListener('pointerup', drop);
  root.addEventListener('pointercancel', drop);

  root.addEventListener('keydown', (event) => {
    const step = KEY_STEPS[event.key];
    if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const end = getEnd();
    if (end) onSeek(clamp(Number(root.getAttribute('aria-valuenow')) + step, 0, end));
  });

  /** 막대를 time(초)에 맞춘다. 화면을 그릴 때마다 부르므로 바뀐 것이 있을 때만 고친다. */
  const draw = (time) => {
    const end = getEnd();
    const at = end ? Math.min(1, time / end) : 0;
    const key = `${at.toFixed(4)}|${end}`;
    if (key === drawn) return;
    drawn = key;
    rail.style.setProperty('--at', at.toFixed(4));
    total.textContent = `전체 ${minutes(end)}`;
    root.setAttribute('aria-disabled', String(!end));
    root.setAttribute('aria-valuemax', end.toFixed(1));
    root.setAttribute('aria-valuenow', (at * end).toFixed(1));
    root.setAttribute('aria-valuetext', `${minutes(at * end)}, 전체 ${minutes(end)}`);
  };

  return { draw, held: () => held };
};
