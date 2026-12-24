// DJ 타임라인. 트랙 화면 위에 펴는 디제잉 효과 판이다. 컨트롤 바의 'DJ 타임라인' 단추로 켜고 끈다(main.js).
// 두 곡을 섞는 것은 DJ 모드(dj-play.js)가 맡는다.
//
// - 재생, 자리, 반복, EQ, 볼륨은 여기에 두지 않는다. 컨트롤 바와 콘솔의 것을 그대로 쓴다. 그래서 들리는 것도 M, S를 따르는 프로젝트 전체다.
// - 효과 노브와 터치 패드는 트랙 화면에서 고른 트랙에 건다. 재생하는 동안 움직이고 정지할 때까지 붙잡는다. 녹화하면 그래프로 남는다(dj.js).
//   효과 노브 다섯은 맨 위에 가로 한 줄로 놓고, 값 양옆의 화살표(< 0% >)나 단축키(Q W E R T, dj-knob-keys.js)로 돌린다.
// - 왼쪽 칸(.djt-side)은 아래 트랙 헤더와 폭을 맞춘다. 트랙 고르기, 터치 패드 효과 고르기, REC, 효과음 패드의 두 단추, 녹화 상태를 모아 둔다.
//   트랙 고르기는 트랙 화면에서 고른 트랙과 늘 같다. 어느 쪽에서 골라도 함께 바뀐다.
// - 레코드판은 재생선을 따라 돈다. 잡으면 음악이 멈추고, 돌리면 그 빠르기대로 곡 소리가 앞뒤로 난다. 떼면 그 자리에서 이어 재생한다.
//   소리는 engine.js와 turntable.js가 낸다.
// - 아래 경계를 끌면 높이가 바뀐다(main.js의 split-timeline). 늘고 주는 것은 터치 패드와 레코드판이고, 끝까지 줄이면 둘을 숨기고 노브와 패드만 남긴다.

import {
  bindPlatter, bindTouch, createKnobs, escapeHtml, freeSelect, fxKeysOf, fxPickHtml, fxRowHtml, moveDeck, platterHtml, touchHtml,
} from './dj-deck.js';
import { createKnobKeys } from './dj-knob-keys.js';
import { clamp, projectEnd } from './project.js';

const DECK_MIN = 96;   // 터치 패드와 레코드판을 가장 낮게 줄인 높이(px). 이 절반보다 낮게 줄이면 둘을 숨긴다. playground.css의 .djt-deck과 같다.
const GAP = 8;         // 판 사이 틈과 왼쪽 칸의 안쪽 여백(px). playground.css의 .djt-main, .djt-side와 같다.

const rigHtml = () => `<div class="booth-fx">${fxRowHtml('a', '고른 트랙')}</div>
  <section class="deck djt-deck" aria-label="터치 패드와 레코드판">
    <div class="deck-body">
      ${touchHtml('고른 트랙', '')}
      ${platterHtml('DJ', '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생선이 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.')}
    </div>
  </section>`;

/** 노브 설명에 덧붙일 단축키 설명. 전체 설명은 노브 줄 오른쪽 끝의 ⓘ(#djt-keys-tip)에 있다. */
const keyTip = (key, letter) => (key === 'filter'
  ? `${letter} 키를 톡 누르면 HP 쪽으로 한 단계, 꾹 누르면 1씩 돌립니다. HP 100에서 다시 누르면 끔까지 되돌아옵니다. Shift+${letter}는 LP 쪽입니다.`
  : `${letter} 키를 톡 누르면 한 단계(50, 75, 100%), 꾹 누르면 1%씩 올립니다. 100%에서 다시 누르면 내려갑니다. Shift+${letter}는 내립니다.`);

/**
 * @param {object} deps host: createDj가 받은 것 그대로다. root: 판(#djt-panel), fx: 효과 노브와 터치 패드가 쓸 { read, write, live, how }
 */
export const createTimeline = ({ host, root, fx }) => {
  const { engine, view } = host;
  const side = root.querySelector('.djt-side');
  const main = root.querySelector('.djt-main');
  root.querySelector('.djt-fx').innerHTML = fxPickHtml('고른 트랙');
  main.insertAdjacentHTML('afterbegin', rigHtml());

  const deck = main.querySelector('.djt-deck');
  const pads = main.querySelector('.booth-pads');
  const picker = side.querySelector('.djt-target select');
  const fxRow = main.querySelector('.booth-fx-deck');
  const knobs = createKnobs(fxRow.querySelector('.deck-knobs'), { ...fx, keys: fxKeysOf('a'), tipOf: keyTip });
  const keys = createKnobKeys({ read: fx.read, live: fx.live, step: knobs.step, move: knobs.move });
  const touch = bindTouch(root, fx);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  /**
   * 효과를 걸 트랙: 트랙 화면에서 고른 트랙. 아직 고르지 않았으면 소리가 있는 첫 트랙('DJ 효과음' 트랙은 빼고)이다.
   * 트랙이 하나도 없으면 null
   */
  const track = () => {
    const { tracks, clips } = host.getProject();
    return tracks.find(({ id }) => id === view.track)
      ?? tracks.find(({ id, djPads }) => !djPads && clips.some((clip) => clip.trackId === id))
      ?? tracks[0]
      ?? null;
  };

  freeSelect(picker);
  picker.addEventListener('change', () => host.pickTrack(picker.value));

  /* ---------- 노브 단축키 설명 ---------- */

  // 판은 넘치면 안에서 스크롤하고 트랙 화면 위에 얹히므로, 설명 상자는 잘리지 않게 판 밖(#djt-keys-tip)에 두고 ⓘ 아래에 띄운다.
  fxRow.append(document.getElementById('djt-keys-btn').content.cloneNode(true));
  const tipButton = fxRow.querySelector('.win-tip-btn');
  const tipBox = document.getElementById('djt-keys-tip');
  const showTip = () => {
    const at = tipButton.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = tipBox;
    tipBox.style.left = `${clamp(at.right - offsetWidth, 8, Math.max(8, window.innerWidth - offsetWidth - 8))}px`;
    tipBox.style.top = `${clamp(at.bottom + 6, 8, Math.max(8, window.innerHeight - offsetHeight - 8))}px`;
    tipBox.classList.add('show');
  };
  const hideTip = () => tipBox.classList.remove('show');
  ['mouseenter', 'focus'].forEach((type) => tipButton.addEventListener(type, showTip));
  tipButton.addEventListener('mouseleave', () => { if (document.activeElement !== tipButton) hideTip(); });
  tipButton.addEventListener('blur', hideTip);

  /* ---------- 높이 ---------- */

  const heightOf = (el) => el.getBoundingClientRect().height;
  /** 터치 패드와 레코드판을 뺀 높이 rest(px)와, 판을 끝까지 줄인 높이 min(px) */
  const sizes = () => {
    // 왼쪽 칸의 내용 높이. 칸은 오른쪽만큼 늘어나 있을 수 있어 가장 아래 부품까지 잰다.
    const left = Math.max(...[...side.children].map((el) => el.getBoundingClientRect().bottom)) - side.getBoundingClientRect().top + GAP;
    const right = pads.getBoundingClientRect().bottom - main.getBoundingClientRect().top - (deck.hidden ? 0 : heightOf(deck) + GAP);
    // 폭이 좁으면 왼쪽 칸이 위로 올라가 두 칸의 높이를 더한다.
    const stacked = getComputedStyle(root).flexDirection === 'column';
    // 글자 높이 때문에 소수가 나온다. 정수로 맞춰 두지 않으면 경계를 옮길 때마다 1px씩 늘어난다.
    const rest = Math.round(stacked ? left + right : right);
    return { rest, min: Math.max(rest, Math.round(left)) };
  };

  /** 터치 패드와 레코드판의 높이(px)를 정한다. 아주 낮으면 숨기고 0을 돌려준다. */
  const setDeck = (height) => {
    const next = height < DECK_MIN / 2 ? 0 : Math.max(DECK_MIN, Math.round(height));
    deck.hidden = !next;
    root.style.setProperty('--djt-deck', `${next}px`);
    return next;
  };

  /* ---------- 레코드판 ---------- */

  // 재생 중이면 잡는 순간 음악이 멈추고, 돌리는 빠르기대로 곡 소리가 앞뒤로 나고, 떼면 그 자리에서 이어 재생한다.
  // 정지 중에는 소리를 들으며 재생선만 옮긴다.
  let hand = 0;   // 손이 판을 둔 자리(초)
  bindPlatter(deck, {
    grab: () => {
      if (engine.isHeld()) return false;
      host.claimSound();   // 판을 잡아 내는 소리도 다른 창과 겹치지 않게
      hand = engine.grab(view.playhead);
      return true;
    },
    turn: (seconds) => {
      if (!engine.isHeld()) return;   // 잡고 있는 사이 정지하거나 다른 자리로 옮겼으면 판을 놓친 것이다
      hand = clamp(hand + seconds, 0, Math.max(projectEnd(host.getProject()), hand));
      engine.turn(hand);
      if (!engine.isPlaying()) host.scrub(hand);   // 재생 중이면 재생선이 판을 따라온다(main.js의 frame)
    },
    release: () => engine.release(),
  });

  /* ---------- 그리기 ---------- */

  let shown;       // 지난 화면에 보인 트랙. 트랙 화면에서 고르는 것은 다시 그리지 않고 표시만 바꾸므로 매 화면마다 견준다.
  let listed = '';   // 고르기에 담은 트랙 목록. 그대로면 다시 만들지 않는다(펼쳐 둔 목록이 닫히지 않게).

  /** 트랙 고르기의 목록을 프로젝트의 트랙에 맞춘다. */
  const renderPicker = () => {
    const { tracks } = host.getProject();
    const html = tracks.map(({ id, name }, i) => `<option value="${escapeHtml(id)}">${i + 1}. ${escapeHtml(name)}</option>`).join('')
      || '<option value="">트랙 없음</option>';
    if (html === listed) return;
    listed = html;
    picker.innerHTML = html;
    picker.disabled = !tracks.length;
  };

  const renderTarget = () => {
    const now = track();
    if (now === shown) return;
    shown = now;
    root.style.setProperty('--c', now?.color ?? '#77777d');   // 왼쪽 칸의 색 조각과 레코드판 가운데
    deck.classList.toggle('empty', !now);
    picker.value = now?.id ?? '';
  };

  return {
    track,
    /** 단축키 code로 효과 노브 key를 누르기 시작했다. dir은 1이나 -1(Shift). 톡, 꾹 누르기는 dj-knob-keys.js가 가린다. */
    press: keys.press,
    /** 판을 접는다. 누르고 있던 단축키를 그만두고 설명을 닫는다. */
    cancelKeys: () => {
      keys.cancel();
      hideTip();
    },
    setDeck,
    /** 판 전체를 height(px)로 바꾼다. 늘고 준 터치 패드와 레코드판의 높이를 돌려준다(숨겼으면 0). */
    resize: (height) => setDeck(height - sizes().rest - GAP),
    /** 터치 패드와 레코드판이 deckHeight(px)일 때 판 전체의 높이. 0이면 둘을 숨긴 높이다. */
    heightFor: (deckHeight) => {
      const { rest, min } = sizes();
      return Math.max(min, deckHeight ? rest + deckHeight + GAP : 0);
    },
    render: () => {
      shown = undefined;   // 트랙 이름이나 색이 바뀌었을 수 있다
      renderPicker();
      renderTarget();
    },
    /** 매 화면마다: 효과를 걸 트랙, 꾹 누른 단축키, 레코드판과 바늘, 노브, 터치 패드 */
    frame: () => {
      renderTarget();
      keys.frame();
      const now = view.playhead;
      const end = projectEnd(host.getProject());
      // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
      moveDeck(deck, end ? now / end : 0, still.matches && engine.isPlaying() && !engine.isHeld() ? null : now);
      knobs.draw();
      touch.draw();
    },
  };
};
