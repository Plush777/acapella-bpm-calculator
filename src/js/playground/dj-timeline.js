// DJ 타임라인. 트랙 화면 위에 펴는 디제잉 효과 판이다. 컨트롤 바의 'DJ 타임라인' 단추로 켜고 끈다(main.js).
// 두 곡을 섞는 것은 DJ 모드(dj-play.js)가 맡는다.
//
// - 재생, 자리, 반복, EQ, 볼륨은 여기에 두지 않는다. 컨트롤 바와 콘솔의 것을 그대로 쓴다. 그래서 들리는 것도 M, S를 따르는 프로젝트 전체다.
// - 효과 노브와 터치 패드는 트랙 화면에서 고른 트랙에 건다. 녹화하면 그래프로 남는다(dj.js).
//   노브는 멈춰 있을 때 미리 맞춰 두었다가 재생하면서 단축키로 걸 수 있고, 정지해도 맞춘 값이 남는다(dj-settings.js).
//   효과 노브 다섯은 맨 위에 가로 한 줄로 놓고, 값 양옆의 화살표(< 0% >)나 단축키(Q W E R T, dj-knob-keys.js)로 돌린다.
// - 왼쪽 칸(.djt-side)은 아래 트랙 헤더와 폭을 맞춘다. 트랙 고르기, REC, 터치 패드 효과 고르기, 그 아래에 정사각형 터치 패드를 둔다.
//   넓은 창에서 터치 패드가 옆으로 길게 퍼지지 않고, 효과를 고르는 곳 바로 아래에서 누르게 하려는 것이다.
//   트랙 고르기는 트랙 화면에서 마지막에 고른 트랙과 늘 같다. 어느 쪽에서 골라도 함께 바뀐다. ↑ ↓ 키로도 위아래 트랙으로 옮긴다(moveTrack).
// - 레코드판은 재생선을 따라 돈다. 잡으면 음악이 멈추고, 돌리면 그 빠르기대로 곡 소리가 앞뒤로 난다. 떼면 그 자리에서 이어 재생한다.
//   소리는 engine.js와 turntable.js가 낸다.
// - 효과음 패드와 레코드판은 오른쪽의 한 판(.djt-deck)에 나란히 놓는다. 패드의 두 단추(DJ FX 종류 설정, 소리 멈춤)는 패드 옆에 있다.
// - 아래 경계를 끌면 높이가 바뀐다(main.js의 split-timeline). 터치 패드, 효과음 패드, 레코드판이 함께 늘고 준다.
//   끝까지 줄이면(.low) 터치 패드와 레코드판을 숨기고 노브와 낮은 효과음 패드만 남긴다.

import {
  bindPlatter, bindTouch, createKnobs, escapeHtml, freeSelect, fxKeysOf, fxPickHtml, fxRowHtml, moveDeck, platterHtml, touchHtml,
} from './dj-deck.js';
import { bindKeysTip, createKnobKeys } from './dj-knob-keys.js';
import { clamp, projectEnd } from './project.js';

const DECK_MIN = 96;   // 판을 가장 낮게 줄인 높이(px). 이 절반보다 낮게 줄이면 터치 패드와 레코드판을 숨긴다. playground.css의 .djt-deck과 같다.
const GAP = 8;         // 판 사이 틈(px). playground.css의 .djt-main과 같다.

/**
 * @param {object} deps host: createDj가 받은 것 그대로다. root: 판(#djt-panel), fx: 효과 노브와 터치 패드가 쓸 것(dj-settings.js의 fx)
 */
export const createTimeline = ({ host, root, fx }) => {
  const { engine, view } = host;
  const side = root.querySelector('.djt-side');
  const main = root.querySelector('.djt-main');
  root.querySelector('.djt-fx').innerHTML = fxPickHtml(
    '고른 트랙',
    '켜면 고른 효과를 노브에 맞춰 둔 값으로 걸어 둡니다. 맞춘 값이 없으면 터치 패드 한가운데 값(50%)입니다. 다시 누르면 끕니다.',
  );
  side.querySelector('.djt-fx').insertAdjacentHTML('afterend', touchHtml('고른 트랙', ''));
  main.insertAdjacentHTML('afterbegin', `<div class="booth-fx">${fxRowHtml('a', '고른 트랙')}</div>`);

  const deck = main.querySelector('.djt-deck');
  deck.querySelector('.deck-body').insertAdjacentHTML('beforeend', platterHtml(
    'DJ',
    '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생선이 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.',
  ));
  const pads = deck.querySelector('.dj-pads');
  const picker = side.querySelector('.djt-target select');
  const fxRow = main.querySelector('.booth-fx-deck');
  const knobs = createKnobs(fxRow.querySelector('.deck-knobs'), {
    ...fx,
    keys: fxKeysOf('a'),
    note: '멈춰 있을 때 맞춰 두면 둘레가 점선이 되고, 재생하면서 이 키나 노브를 누르면 그 값으로 걸립니다. 정지해도 값은 그대로 남습니다.',
  });
  const keys = createKnobKeys();
  const touch = bindTouch(root, fx);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  let last = null;   // 마지막으로 고른 트랙의 id

  /**
   * 효과를 걸 트랙: 트랙 화면에서 고른 트랙. 트랙 바깥을 눌러 풀었으면 마지막에 고른 트랙이다(치는 도중에 다른 트랙으로 튀지 않게).
   * 아직 고르지 않았으면 소리가 있는 첫 트랙('DJ 효과음' 트랙은 빼고)이다. 트랙이 하나도 없으면 null
   */
  const track = () => {
    const { tracks, clips } = host.getProject();
    last = view.track ?? last;
    return tracks.find(({ id }) => id === last)
      ?? tracks.find(({ id, djPads }) => !djPads && clips.some((clip) => clip.trackId === id))
      ?? tracks[0]
      ?? null;
  };

  /**
   * 효과를 걸 트랙을 바꾼다. 두 손으로 치면 효과 키를 떼기 전에 트랙을 바꾸기도 한다.
   * 톡 누르기는 뗄 때 옮기므로, 그대로 두면 앞 트랙에 걸려던 효과가 새 트랙에 걸린다. 그래서 바꾸기 전에 앞 트랙에서 마친다.
   */
  const pick = (id) => {
    keys.finish();
    host.pickTrack(id);
    renderTarget();
  };

  freeSelect(picker);
  picker.addEventListener('change', () => pick(picker.value));

  // 노브 줄 오른쪽 끝의 단축키 설명 ⓘ
  fxRow.append(document.getElementById('djt-keys-btn').content.cloneNode(true));
  const hideTip = bindKeysTip(fxRow.querySelector('.dj-keys-btn'), document.getElementById('djt-keys-tip'));

  /* ---------- 높이 ---------- */

  // 기억하는 높이(--djt-deck)는 판에서 효과음 패드 한 줄의 몫을 뺀 것이다. 휴대폰 폭에서는 터치 패드와 레코드판 줄의 높이가 된다.
  // 그래서 창 폭이 달라져도 같은 값을 쓸 수 있다.
  let size = 0;

  /** 기억하는 높이를 뺀 나머지 rest(px)와, 끝까지 줄인 높이 min(px). 글자 높이 때문에 나오는 소수는 정수로 맞춘다(경계를 옮길 때마다 1px씩 늘어나지 않게). */
  const sizes = () => {
    const bottomOf = (el) => el.getBoundingClientRect().bottom;
    const topOf = (el) => el.getBoundingClientRect().top;
    // 휴대폰 폭에서는 모두 위아래로 쌓고 효과음 패드가 맨 아래에 온다.
    if (getComputedStyle(root).display === 'grid') {
      const rest = Math.round(bottomOf(pads) - topOf(root) + GAP) - (size ? size + GAP : 0);
      return { rest, min: rest };
    }
    // 오른쪽 폭에 따라 판에 더하는 높이(--djt-more)와 끝까지 줄였을 때의 판 높이(--djt-low)가 다르다. 값은 playground.css에만 둔다.
    const style = getComputedStyle(deck);
    const px = (name) => parseFloat(style.getPropertyValue(name));
    const top = Math.round(topOf(deck) - topOf(main));
    return { rest: top + px('--djt-more'), min: top + px('--djt-low') + GAP };
  };

  /** 기억하는 높이(px)를 정한다. 아주 낮으면 터치 패드와 레코드판을 숨기고 0을 돌려준다. */
  const setDeck = (height) => {
    size = height < DECK_MIN / 2 ? 0 : Math.max(DECK_MIN, Math.round(height));
    root.classList.toggle('low', !size);
    root.style.setProperty('--djt-deck', `${size}px`);
    return size;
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
  let aimed = null;  // 지금 효과를 걸 트랙의 id. 트랙 이름이나 색만 바뀐 것과 다른 트랙으로 바뀐 것을 가린다.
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

  function renderTarget() {
    const now = track();
    if (now === shown) return;
    shown = now;
    if (aimed !== (now?.id ?? null)) keys.reset();   // 트랙 화면에서 바로 고른 때에도 앞 트랙에서 누르던 키가 새 트랙을 움직이지 않게
    aimed = now?.id ?? null;
    root.style.setProperty('--c', now?.color ?? '#77777d');   // 왼쪽 칸의 색 조각과 레코드판 가운데
    root.classList.toggle('empty', !now);   // 효과를 걸 트랙이 없으면 터치 패드와 레코드판을 흐린다
    picker.value = now?.id ?? '';
  }

  return {
    track,
    /** 단축키 code로 효과 노브 key를 누르기 시작했다. dir은 1이나 -1(Shift). 톡, 꾹 누르기는 dj-knob-keys.js가 가린다. */
    press: (code, key, dir) => keys.press(code, knobs.byKey[key], dir),
    /** 효과를 걸 트랙을 위(-1)나 아래(1) 트랙으로 옮긴다(↑ ↓ 키). 맨 위나 맨 아래면 그대로 둔다. */
    moveTrack: (dir) => {
      const { tracks } = host.getProject();
      const to = tracks[tracks.indexOf(track()) + dir];
      if (to) pick(to.id);
    },
    /** 판을 접는다. 누르고 있던 단축키를 그만두고 설명을 닫는다. */
    cancelKeys: () => {
      keys.cancel();
      hideTip();
    },
    setDeck,
    /** 판 전체를 height(px)로 바꾼다. 기억할 높이를 돌려준다(터치 패드와 레코드판을 숨겼으면 0). */
    resize: (height) => setDeck(height - sizes().rest - GAP),
    /** 기억한 높이가 deckHeight(px)일 때 판 전체의 높이. 0이면 터치 패드와 레코드판을 숨긴 높이다. */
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
