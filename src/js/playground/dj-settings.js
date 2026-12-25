// DJ 타임라인 노브의 세팅값. 트랙마다, 효과마다 노브를 어디에 맞춰 두었는지와 그 값이 소리에 걸려 있는지를 기억한다.
//
// - 멈춰 있을 때 노브를 맞추면 세팅값이 되어 기다린다(대기). 재생하면서 단축키나 노브를 누르면 그 값으로 걸린다.
// - 재생하면서 노브를 돌리면 바로 걸리고, 소리 엔진이 그 값을 붙잡는다(래치, engine.js).
// - 정지해도 노브는 0으로 돌아가지 않는다. 걸려 있던 값은 걸린 채로 두었다가 다음 재생에서 이어서 건다(keep).
//   그 항목에 그래프가 있으면 걸지 않고 대기로 둔다. 방금 녹화한 움직임이 노브에 가려 들리지 않으면 안 된다.
// - 재생하면서 0으로 끈 노브는 단축키를 다시 누르면 세팅값으로 걸리고, 정지하면 세팅값으로 돌아와 기다린다.
// - 이 창에만 기억한다. 프로젝트 파일에는 녹화한 그래프만 남는다.

import { dbAt, isFlat, paramOf, readPoints } from './envelope.js';

const UNSET = { at: null, set: null, on: false };

/**
 * @param {object} deps engine, view(재생선), getProject(), track(): 효과를 걸 트랙(없으면 null),
 *   record(trackId, key, t, value): 녹화 중이면 적기, toast(text, ms), toastDone(text, ms): 폰에서는 띄우지 않는 알림,
 *   onIdleTouch(): 멈춰 있을 때 터치 패드를 눌렀다
 */
export const createKnobSettings = ({ engine, view, getProject, track, record, toast, toastDone, onIdleTouch }) => {
  // 트랙 id → 항목 → { at: 노브가 있는 값, set: 세팅값, on: 소리에 걸었는지(정지 중이면 재생할 때 걸지) }.
  // 맞춘 적이 없으면 null. 정지 중에는 at과 set이 늘 같다.
  const byTrack = new Map();
  let hand = null;      // 터치 패드를 누르는 동안 { id: 누르기 시작한 트랙, keys: 움직이는 항목들 }
  const told = new Set();   // 한 번 알린 안내

  const fit = (key, value) => paramOf(key).scale.fit(value);
  const settingOf = (id, key) => byTrack.get(id)?.get(key) ?? UNSET;
  const put = (id, key, setting) => {
    if (!byTrack.has(id)) byTrack.set(id, new Map());
    byTrack.get(id).set(key, setting);
  };
  const tellOnce = (text, tell = toast) => {
    if (told.has(text)) return;
    told.add(text);
    tell(text, 5000);
  };

  /** 그 항목에 들리는 그래프가 있는지. 0에 놓인 점만 있으면 없는 것과 같다. */
  const hasGraph = (t, key) => !isFlat(readPoints(t, key));
  /** 재생선 자리의 그래프 값 */
  const graphAt = (t, key) => dbAt(readPoints(t, key), view.playhead, paramOf(key).scale);

  /** 소리에 걸고, 녹화 중이면 적는다. 레코드판을 잡고 있는 동안은 위치가 앞뒤로 오가므로 적지 않는다. 손을 떼면 그 자리부터 다시 적는다. */
  const hear = (id, key, value) => {
    engine.latch(id, key, value);
    if (!engine.isHeld()) record(id, key, engine.position(), value);
  };

  /**
   * 노브에 보일 것. { value: 노브 자리, latched: 걸려 있는지, waiting: 맞춰 두었지만 아직 걸지 않았는지,
   *   ready: 단축키나 노브를 누르면 걸릴 세팅값(없으면 0. 정지 중에는 걸 수 없으므로 늘 0) }
   */
  const read = (key) => {
    const t = track();
    if (!t) return { value: 0, latched: false, waiting: false, ready: 0 };
    const { at, set, on } = settingOf(t.id, key);
    if (!engine.isPlaying()) return { value: at ?? graphAt(t, key), latched: on, waiting: !on && Boolean(at), ready: 0 };

    const now = engine.latchedValue(t.id, key);
    if (now !== null && hand?.id === t.id && hand.keys.has(key)) return { value: now, latched: true, waiting: false, ready: 0 };
    if (on) return { value: at, latched: true, waiting: false, ready: at ? 0 : set ?? 0 };
    const ready = set ?? 0;
    // 그래프가 있으면 노브는 그래프를 따라 움직인다. 터치 패드를 쓴 뒤에는 떼면서 붙잡아 둔 값에 선다.
    if (hasGraph(t, key)) return { value: now ?? graphAt(t, key), latched: now !== null, waiting: false, ready };
    return { value: ready, latched: false, waiting: ready !== 0, ready };
  };

  /** 지금 들리는 값. 정지 중이면 재생할 때 들릴 값이다. 대기 중인 세팅값은 들리지 않으므로 치지 않는다. */
  const heard = (key) => {
    const t = track();
    if (!t) return 0;
    const { at, on } = settingOf(t.id, key);
    return (engine.isPlaying() ? engine.latchedValue(t.id, key) : null) ?? (on ? at : graphAt(t, key));
  };

  /** 노브를 value로 돌린다. 재생 중이면 바로 걸고, 멈춰 있으면 세팅값으로 둔다. 트랙이 없으면 false */
  const write = (key, value) => {
    const t = track();
    if (!t) return false;
    const to = fit(key, value);
    if (engine.isPlaying()) {
      put(t.id, key, { at: to, set: settingOf(t.id, key).set, on: true });
      hear(t.id, key, to);
      return true;
    }
    put(t.id, key, { at: to, set: to, on: false });
    if (to) tellOnce('세팅값으로 맞춰 두었습니다. 재생하면서 단축키나 노브를 누르면 이 값으로 걸립니다.');
    return true;
  };

  /** 효과 key를 켜거나 끈다(FX ON/OFF). 켤 때 세팅값이 있으면 그 값으로, 없으면 middle로 건다. 멈춰 있을 때 켜면 재생할 때 바로 걸린다. */
  const flip = (key, on, middle) => {
    const t = track();
    if (!t) return false;
    const { at, set } = settingOf(t.id, key);
    if (engine.isPlaying()) return write(key, on ? set || middle : 0);
    const value = at || middle;
    put(t.id, key, { at: value, set: value, on });
    return true;
  };

  /* ---------- 터치 패드: 누르는 동안만 걸고 세팅값은 바꾸지 않는다 ---------- */

  /** 누르는 동안 항목 key를 value로. 재생 중이 아니면 걸 수 없으므로 알리고 false */
  const touch = (key, value) => {
    const id = hand?.id ?? track()?.id;
    if (!id) return false;
    if (!engine.isPlaying()) {
      // 폰에서는 패드 가운데에 쓰는 법이 적혀 있으므로 알림을 띄우지 않고 그 글을 밝힌다.
      onIdleTouch();
      tellOnce('터치 패드는 재생하는 동안 누릅니다. 노브는 멈춰 있을 때도 미리 맞춰 둘 수 있습니다.', toastDone);
      return false;
    }
    // 누른 채 트랙을 바꿔도(↑ ↓) 누르기 시작한 트랙을 끝까지 움직인다. 앞 트랙에 효과가 남거나 새 트랙이 움직이지 않게
    hand ??= { id, keys: new Set() };
    hand.keys.add(key);
    hear(id, key, fit(key, value));
    return true;
  };

  /** 뗐다. values([항목, 누르기 전에 들리던 값]들)로 돌린다. */
  const untouch = (values) => {
    if (hand && engine.isPlaying()) values.forEach(([key, value]) => touch(key, value));
    hand = null;
  };

  /* ---------- 재생과 정지 ---------- */

  /**
   * 재생 중에 매 화면마다: 걸어 둔 값이 소리 엔진에 아직 없으면 건다. 재생을 막 시작했거나,
   * 처음 재생이라 효과 처리기를 그제야 다 불러왔을 때다.
   */
  const keep = () => {
    if (!engine.isPlaying()) return;
    getProject().tracks.forEach(({ id }) => byTrack.get(id)?.forEach(({ at, on }, key) => {
      if (on && engine.latchedValue(id, key) === null) engine.latch(id, key, at);
    }));
  };

  /** 정지했거나 판을 접었다. 노브를 지금 값(0으로 꺼 두었으면 세팅값)에 두고, 걸린 채로 둘지 정한다. */
  const settle = (stay) => {
    hand = null;
    getProject().tracks.forEach((t) => byTrack.get(t.id)?.forEach(({ at, set, on }, key) => {
      const value = at || set || null;
      put(t.id, key, { at: value, set: value, on: stay && on && Boolean(at) && !hasGraph(t, key) });
    }));
  };

  return {
    /** 효과 노브와 터치 패드(dj-deck.js의 createKnobs, bindTouch)가 쓴다. */
    fx: { read, write, heard, flip, touch, untouch, live: () => Boolean(track()) },
    keep,
    /** 정지했다. 녹화한 그래프를 프로젝트에 넣은 뒤에 부른다. */
    onStopped: () => settle(true),
    /** 판을 접었다. 보이지 않는 채로 걸리지 않게 모두 대기로 둔다. 다시 펴면 세팅값이 그대로 보인다. */
    release: () => settle(false),
  };
};
