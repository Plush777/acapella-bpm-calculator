// 효과 노브와 EQ 노브의 단축키(dj-deck.js의 knobKeyOf). DJ 타임라인과 DJ 모드가 함께 쓴다. 키를 누르는 방법에 따라 노브를 다르게 돌린다.
//
// - 톡 누르기: 정해진 수치(단계)로 한 번 옮긴다. DJ 타임라인에서 미리 맞춰 둔 세팅값이 기다리고 있으면 그 값으로 건다(dj-settings.js).
// - 꾹 누르기: 누르고 있는 동안 1%씩 옮기고, 떼면 멈춘다. 끝(100%)이나 0(효과는 끔, EQ는 0dB)에 닿아도 멈춘다.
// - 꾹 누른 채 ← →: 왼쪽으로 줄이고 오른쪽으로 키운다. 한 번 누르면 1%, 누르고 있으면 이어서 옮긴다. 마우스로 돌리듯 양쪽으로 자유롭게 간다.
//   방향키를 누르는 순간 저절로 옮기던 것은 멈추고, 그 키를 뗄 때까지 방향키만 듣는다.
// - 끝에서 다시 누르기: 방향을 바꿔 0까지 되돌아온다. 그래서 키 하나로 올리고 내릴 수 있다. 0에 닿으면 다시 원래 방향으로 간다.
//
// 톡 누르기는 키를 뗄 때 옮긴다. 누르는 순간 옮기면 꾹 눌러 조금만 올리려던 때에도 한 단계를 먼저 건너뛴다.
// 누르는 방법은 화면의 ⓘ에도 적어 두고, 여기의 bindKeysTip으로 띄운다.

import { clamp } from './project.js';

const HOLD_AFTER = 220;   // 이보다 오래 누르고 있으면 꾹 누른 것으로 본다(ms)
const HOLD_EVERY = 40;    // 꾹 누르는 동안 1%를 옮기는 간격(ms). 0%에서 100%까지 4초
const HOLD_LATE = 200;    // 화면이 멈칫해 이보다 많이 밀렸으면 따라잡지 않고 거기서부터 다시 잰다(ms)
const ARROWS = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * 노브 하나(knob)는 이런 묶음이다. 되돌아오는 중인지를 노브마다 기억하므로 같은 노브면 늘 같은 묶음을 준다.
 * { min, max: 양 끝의 값(%, 정수). 가운데가 0인 노브는 -100~100,
 *   value(): 지금 값(%, 정수), live(): 지금 움직일 수 있는지,
 *   ready(): 세팅값이 걸리기를 기다리는지(없어도 된다). 그러면 step이 그 값으로 건다,
 *   step(dir): 한 단계 돌리기(움직였으면 true), move(value): 그 값에 놓기(움직였으면 true) }
 */
export const createKnobKeys = () => {
  // 누르고 있는 키(event.code) → { knob, dir(누른 방향), way(실제로 도는 방향), since(누른 시각),
  //   due(다음에 1% 옮길 시각. 아직 꾹 누른 것이 아니면 null), done(끝에 닿음), steered(방향키로 돌림) }
  const held = new Map();
  const back = new Map();   // 끝에서 되돌아오는 중인 노브 → { dir, value(키로 마지막에 놓은 값) }
  const arrows = [];        // 노브 키와 함께 누르고 있는 방향키들. 마지막에 누른 것을 따른다.
  let arrowDue = 0;         // 누르고 있는 방향키로 다음에 1% 옮길 시각
  let pressedAt = 0;        // 마지막으로 키를 누른 시각. 화면이 멈칫해 늦게 처리해도 톡과 꾹을 실제로 누른 시간으로 가린다.

  const endOf = (knob, dir) => (dir > 0 ? knob.max : knob.min);
  const isReady = (knob) => Boolean(knob.ready?.());

  /**
   * dir 방향의 키를 눌렀을 때 노브가 실제로 돌 방향. 끝에 있거나 되돌아오는 중이면 반대쪽이다.
   * 되돌아오던 노브를 그사이 마우스 같은 다른 것으로 옮겼으면(값이 달라졌으면) 처음처럼 dir 방향이다.
   * 세팅값이 기다리고 있으면 아직 걸리지 않은 것이라, 끝(100%)에 맞춰 두었어도 되돌아가지 않는다.
   */
  const wayOf = (knob, dir) => {
    if (isReady(knob)) return dir;
    const value = knob.value();
    const last = back.get(knob);
    const turned = value === endOf(knob, dir) || (last?.dir === dir && last.value === value);
    return value !== 0 && turned ? -dir : dir;
  };

  /** 옮긴 뒤: 되돌아오는 중이면 그 값을 기억한다. 0에 닿으면 잊어서 다음에는 다시 dir 방향으로 간다. */
  const remember = ({ knob, dir, way }) => {
    const value = knob.value();
    if (way !== dir && value !== 0) back.set(knob, { dir, value });
    else back.delete(knob);
  };

  /** 1% 옮긴다. 끝이나 0에 닿으면 멈춘다(필터와 EQ의 가운데를 지나치지 않게). 세팅값이 기다리고 있으면 그 값부터 건다. */
  const turn = (hold) => {
    const { knob, way } = hold;
    if (isReady(knob)) {
      hold.done = !knob.step(way);
      return;
    }
    const from = knob.value();
    const to = clamp(from + way, knob.min, knob.max);
    hold.done = to === from || !knob.live() || !knob.move(to);
    if (hold.done) return;
    remember(hold);
    hold.done = to === 0 || to === endOf(knob, way);
  };

  /** 누르고 있는 노브를 모두 방향키 쪽으로 1% 옮긴다. 꾹 누르기와 달리 0에서 멈추지 않는다. */
  const steer = () => held.forEach((hold) => {
    const { knob } = hold;
    hold.steered = true;
    const from = knob.value();
    const to = clamp(from + arrows.at(-1).way, knob.min, knob.max);
    if (to !== from || isReady(knob)) knob.move(to);
    back.delete(knob);
  });

  /**
   * 매 화면마다: 꾹 누르고 있는 노브를 때가 됐으면 1% 옮긴다. 화면이 늦어 밀렸으면 다음 화면들에서 1%씩 이어 옮겨 따라잡는다.
   * 타이머로 돌리지 않는다. 키를 누르고 있으면 되풀이 입력이 계속 들어오는데, Chrome은 입력 바로 뒤의 타이머를 미루어 노브가 느려진다.
   */
  const frame = (now = performance.now()) => {
    if (arrows.length && held.size) {
      if (now - arrowDue > HOLD_LATE) arrowDue = now;
      if (arrowDue <= now) {
        steer();
        arrowDue += HOLD_EVERY;
      }
      return;
    }
    held.forEach((hold) => {
      if (hold.steered) return;
      if (hold.due === null) {
        // 움직일 수 없을 때(곡이 없는 덱)는 돌지 않는다. 떼면 톡 누른 것처럼 다루어 왜 움직이지 않는지 한 번 알린다.
        if (now - hold.since < HOLD_AFTER || !hold.knob.live()) return;
        hold.due = now;
      }
      if (now - hold.due > HOLD_LATE) hold.due = now;
      if (hold.done || hold.due > now) return;
      turn(hold);
      hold.due += HOLD_EVERY;
    });
  };

  /** 키 code를 at 시각에 뗐다. */
  const release = (code, at = performance.now()) => {
    if (arrows.some((arrow) => arrow.code === code)) {
      arrows.splice(arrows.findIndex((arrow) => arrow.code === code), 1);
      arrowDue = at + HOLD_AFTER;   // 두 방향키를 함께 누르다 하나를 뗐으면 남은 쪽을 처음 누른 것처럼
      return;
    }
    if (!held.has(code)) return;
    frame(at);   // 화면이 늦어 아직 꾹 누른 것으로 치지 못했을 수 있다
    const hold = held.get(code);
    held.delete(code);
    if (!held.size) arrows.length = 0;
    if (hold.due === null && !hold.steered && hold.knob.step(hold.way)) remember(hold);
  };

  /** 누르고 있던 것을 모두 그만둔다. 톡 누른 것으로 치지 않는다. */
  const cancel = () => {
    held.clear();
    arrows.length = 0;
  };

  /** 누르고 있던 것을 지금 뗀 것으로 친다. 톡 누른 것이면 여기서 한 단계 옮긴다. */
  const finish = () => [...held.keys()].forEach((code) => release(code));

  /** 노브들이 다른 것(다른 트랙)을 맡게 됐다. 누르고 있던 것도, 되돌아오던 것도 잊는다. */
  const reset = () => {
    cancel();
    back.clear();
  };

  // 노브 키를 누르고 있는 동안 ← →는 그 노브의 것이다. 포커스가 있는 노브나 페이더, DJ 모드의 크로스페이더가 가져가지 않게
  // 가장 먼저(캡처 단계에서) 받는다.
  window.addEventListener('keydown', (event) => {
    pressedAt = event.timeStamp;
    const way = ARROWS[event.code];
    if (!way || !held.size || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || arrows.some(({ code }) => code === event.code)) return;
    arrows.push({ code: event.code, way });
    steer();
    arrowDue = performance.now() + HOLD_AFTER;
  }, true);
  // 키를 누른 뒤 다른 곳에 포커스가 가도 떼는 것은 늘 받는다. 창을 벗어나면 떼는 것을 알 수 없으므로 그만둔다.
  window.addEventListener('keyup', (event) => release(event.code, event.timeStamp));
  window.addEventListener('blur', cancel);

  return {
    /** 키 code로 노브 knob을 dir 방향(1, Shift와 함께면 -1)으로 누르기 시작했다. 떼는 것은 여기서 받는다. */
    press: (code, knob, dir) => {
      if (held.has(code)) return;
      // 다른 노브를 방향키로 돌리는 중에 누른 노브는 처음부터 방향키를 따른다.
      held.set(code, { knob, dir, way: wayOf(knob, dir), since: pressedAt, due: null, done: false, steered: arrows.length > 0 });
    },
    frame: () => frame(),
    cancel,
    finish,
    reset,
  };
};

/**
 * 단축키 설명 ⓘ(button)에 마우스를 올리거나 포커스하면 그 아래에 설명 상자(box, .dj-keys-tip)를 띄운다.
 * 판은 넘치면 안에서 스크롤하고 다른 칸 위에 얹히므로, 상자는 잘리지 않게 판 밖(페이지 끝)에 두고 자리만 ⓘ에 맞춘다.
 * @returns {() => void} 상자를 숨기는 함수. 판을 접을 때 부른다.
 */
export const bindKeysTip = (button, box) => {
  const show = () => {
    const at = button.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = box;
    box.style.left = `${clamp(at.right - offsetWidth, 8, Math.max(8, window.innerWidth - offsetWidth - 8))}px`;
    box.style.top = `${clamp(at.bottom + 6, 8, Math.max(8, window.innerHeight - offsetHeight - 8))}px`;
    box.classList.add('show');
  };
  const hide = () => box.classList.remove('show');
  ['mouseenter', 'focus'].forEach((type) => button.addEventListener(type, show));
  button.addEventListener('mouseleave', () => { if (document.activeElement !== button) hide(); });
  button.addEventListener('blur', hide);
  return hide;
};
