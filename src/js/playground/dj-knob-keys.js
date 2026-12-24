// DJ 타임라인의 효과 노브 단축키(Q W E R T). 키를 누르는 방법에 따라 노브를 다르게 돌린다.
//
// - 톡 누르기: 정해진 수치(단계)로 한 번 옮긴다.
// - 꾹 누르기: 누르고 있는 동안 1%씩 옮기고, 떼면 멈춘다. 끝(100%)이나 끔(0)에 닿아도 멈춘다.
// - 끝에서 다시 누르기: 방향을 바꿔 끔까지 되돌아온다. 그래서 키 하나로 올리고 내릴 수 있다. 끔에 닿으면 다시 원래 방향으로 간다.
//
// 톡 누르기는 키를 뗄 때 옮긴다. 누르는 순간 옮기면 꾹 눌러 조금만 올리려던 때에도 한 단계를 먼저 건너뛴다.

import { paramOf } from './envelope.js';

const HOLD_AFTER = 220;   // 이보다 오래 누르고 있으면 꾹 누른 것으로 본다(ms)
const HOLD_EVERY = 40;    // 꾹 누르는 동안 1%를 옮기는 간격(ms). 0%에서 100%까지 4초
const HOLD_LATE = 200;    // 화면이 멈칫해 이보다 많이 밀렸으면 따라잡지 않고 거기서부터 다시 잰다(ms)

/**
 * @param {object} knobs read(key): { value }, live(): 지금 노브를 움직일 수 있는지,
 *   step(key, dir): 한 단계 돌리기(움직였으면 true), move(key, value): 그 값에 놓기(움직였으면 true)
 */
export const createKnobKeys = ({ read, live, step, move }) => {
  const held = new Map();   // 누르고 있는 키(event.code) → { key, dir(누른 방향), way(실제로 도는 방향), since(누른 시각), due(다음에 1% 옮길 시각. 아직 꾹 누른 것이 아니면 null), done(끝에 닿음) }
  const back = new Map();   // 끝에서 되돌아오는 중인 노브 → { dir, value(키로 마지막에 놓은 값) }

  const valueOf = (key) => paramOf(key).scale.fit(read(key).value);
  const endOf = (key, dir) => (dir > 0 ? paramOf(key).scale.max : paramOf(key).scale.min);

  /**
   * dir 방향의 키를 눌렀을 때 노브가 실제로 돌 방향. 끝에 있거나 되돌아오는 중이면 반대쪽이다.
   * 되돌아오던 노브를 그사이 마우스 같은 다른 것으로 옮겼으면(값이 달라졌으면) 처음처럼 dir 방향이다.
   */
  const wayOf = (key, dir) => {
    const value = valueOf(key);
    const last = back.get(key);
    const turned = value === endOf(key, dir) || (last?.dir === dir && last.value === value);
    return value !== 0 && turned ? -dir : dir;
  };

  /** 옮긴 뒤: 되돌아오는 중이면 그 값을 기억한다. 끔에 닿으면 잊어서 다음에는 다시 dir 방향으로 간다. */
  const remember = ({ key, dir, way }) => {
    const value = valueOf(key);
    if (way !== dir && value !== 0) back.set(key, { dir, value });
    else back.delete(key);
  };

  /** 1% 옮긴다. 끝이나 끔에 닿으면 멈춘다(필터의 가운데를 지나치지 않게). */
  const turn = (hold) => {
    const { key, way } = hold;
    const from = valueOf(key);
    const to = paramOf(key).scale.fit(from + way);
    hold.done = to === from || !live() || !move(key, to);
    if (hold.done) return;
    remember(hold);
    hold.done = to === 0 || to === endOf(key, way);
  };

  /**
   * 매 화면마다: 꾹 누르고 있는 노브를 때가 됐으면 1% 옮긴다. 화면이 늦어 밀렸으면 다음 화면들에서 1%씩 이어 옮겨 따라잡는다.
   * 타이머로 돌리지 않는다. 키를 누르고 있으면 되풀이 입력이 계속 들어오는데, Chrome은 입력 바로 뒤의 타이머를 미루어 노브가 느려진다.
   */
  const frame = () => {
    const now = performance.now();
    held.forEach((hold) => {
      if (hold.due === null) {
        if (now - hold.since < HOLD_AFTER || !live()) return;   // 정지 중에는 돌지 않는다. 떼면 톡 누른 것처럼 다루어 재생하는 동안 움직인다고 알린다.
        hold.due = now;
      }
      if (now - hold.due > HOLD_LATE) hold.due = now;
      if (hold.done || hold.due > now) return;
      turn(hold);
      hold.due += HOLD_EVERY;
    });
  };

  const release = (code) => {
    frame();   // 화면이 늦어 아직 꾹 누른 것으로 치지 못했을 수 있다
    const hold = held.get(code);
    if (!hold) return;
    held.delete(code);
    if (hold.due === null && step(hold.key, hold.way)) remember(hold);
  };

  /** 누르고 있던 것을 모두 그만둔다. 톡 누른 것으로 치지 않는다. */
  const cancel = () => held.clear();

  // 키를 누른 뒤 다른 곳에 포커스가 가도 떼는 것은 늘 받는다. 창을 벗어나면 떼는 것을 알 수 없으므로 그만둔다.
  window.addEventListener('keyup', (event) => release(event.code));
  window.addEventListener('blur', cancel);

  return {
    /** 키 code로 노브 key를 dir 방향(1, Shift와 함께면 -1)으로 누르기 시작했다. 떼는 것은 여기서 받는다. */
    press: (code, key, dir) => {
      if (!held.has(code)) held.set(code, { key, dir, way: wayOf(key, dir), since: performance.now(), due: null, done: false });
    },
    frame,
    cancel,
  };
};
