// DJ 타임라인. 트랙 화면 위에 펴는 디제잉 효과 판이다. 컨트롤 바의 'DJ 타임라인' 단추로 켜고 끈다(main.js).
// 두 곡을 섞는 것은 DJ 모드(dj-play.js)가 맡는다.
//
// - 재생, 자리, 반복, EQ, 볼륨은 여기에 두지 않는다. 컨트롤 바와 콘솔의 것을 그대로 쓴다. 그래서 들리는 것도 M, S를 따르는 프로젝트 전체다.
// - 효과 노브와 터치 패드는 왼쪽 칸의 트랙 고르기에서 고른 트랙에 건다. 녹화하면 그래프로 남는다(dj.js).
//   노브는 멈춰 있을 때 미리 맞춰 두었다가 재생하면서 단축키로 걸 수 있고, 정지해도 맞춘 값이 남는다(dj-settings.js).
//   효과 노브 다섯은 맨 위에 가로 한 줄로 놓고, 값 양옆의 화살표(< 0% >)나 단축키(Q W E R T, dj-knob-keys.js)로 돌린다.
// - 왼쪽 칸(.djt-side)은 아래 트랙 헤더와 폭을 맞춘다. 맨 위 줄은 아래 '트랙 N' 줄처럼 이름 오른쪽 끝에 REC를 두고,
//   그 아래에 트랙 고르기, 터치 패드 효과 고르기, 패드의 두 단추(DJ FX 종류 설정, 소리 멈춤)를 둔다.
//   트랙 고르기는 여기서 고르거나 ↑ ↓ 키로 옮길 때만 바뀐다(moveTrack). 트랙 화면에서 트랙이나 클립을 눌러도 따라 움직이지 않는다.
// - 정사각형 터치 패드와 그 오른쪽의 효과음 패드는 한 판(.djt-deck)에 나란히 놓는다. 넓은 창에서도 터치 패드가 옆으로 길게 퍼지지 않는다.
//   레코드판은 DJ 모드에만 둔다. 여기서는 재생선을 트랙 화면에서 바로 옮길 수 있다.
// - 아래 경계를 끌면 높이가 바뀐다(main.js의 split-timeline). 터치 패드와 효과음 패드가 함께 늘고 준다.
//   끝까지 줄여도 터치 패드는 숨기지 않는다. 낮은 판(.low)에서는 노브 줄과 효과음 패드 줄의 왼쪽에 두 줄에 걸쳐 세운다.
// - 폰에서는 효과음 패드를 늘 보이게 두고, 터치 패드와 효과 노브는 보기 단추(.djt-view)로 하나씩 본다(fitPhone).
//   세로로 들면 위아래로(data-phone="tall"), 가로로 눕히면 트랙 화면을 숨기고 양옆으로(data-phone="wide") 놓는다.

import {
  bindTouch, createKnobs, escapeHtml, freeSelect, fxKeysOf, fxPickHtml, fxRowHtml, touchHtml,
} from './dj-deck.js';
import { bindKeysTip, createKnobKeys } from './dj-knob-keys.js';
import { DJ_PARAMS } from './envelope.js';

const DECK_MIN = 70;   // 기억하는 높이에서 가장 낮은 값(px). 세로로 든 폰의 가장 낮은 터치 패드(playground.css의 --djt-min)와 같다. 넓은 화면은 CSS가 96px에서 막는다.
const DECK_LOW = 48;   // 이보다(px) 낮게 줄이면 끝까지 줄인 모양(.low)으로 바꾼다.
const GAP = 8;         // 판 사이 틈(px). playground.css의 .djt-main과 같다.
const PHONE = 560;     // DJ 타임라인의 폭이 이만큼(px)이거나 더 좁으면 세로로 든 폰의 배치로 둔다.
// 가로로 눕힌 폰. 손가락으로 쓰는 화면만 본다. PC에서 창을 낮게 줄였다고 트랙 화면이 사라지면 안 된다.
const LYING = matchMedia(`(pointer: coarse) and (max-height: 500px) and (min-width: ${PHONE + 1}px)`);

/**
 * @param {object} deps host: createDj가 받은 것 그대로다. root: 판(#djt-panel), fx: 효과 노브와 터치 패드가 쓸 것(dj-settings.js의 fx)
 */
export const createTimeline = ({ host, root, fx }) => {
  const { view } = host;
  const side = root.querySelector('.djt-side');
  const main = root.querySelector('.djt-main');
  root.querySelector('.djt-fx').innerHTML = fxPickHtml(
    '고른 트랙',
    '켜면 고른 효과를 노브에 맞춰 둔 값으로 걸어 둡니다. 맞춘 값이 없으면 터치 패드 한가운데 값(50%)입니다. 다시 누르면 끕니다.',
  );
  main.insertAdjacentHTML('afterbegin', `<div class="booth-fx">${fxRowHtml('a', '고른 트랙')}</div>`);

  const fxBox = main.querySelector('.booth-fx');
  const deck = main.querySelector('.djt-deck');
  deck.querySelector('.deck-body').insertAdjacentHTML('beforeend', touchHtml('고른 트랙', ''));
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

  /**
   * 효과를 걸 트랙(view.djTrack). 트랙 화면에서 고른 트랙(view.track)과는 따로다. 편집하느라 다른 트랙을 눌러도 효과를 걸 트랙이 바뀌지 않게 한다.
   * 아직 고르지 않았거나 그 트랙을 지웠으면 소리가 있는 첫 트랙('DJ 효과음' 트랙은 빼고)으로 정해 둔다.
   * 정해 두지 않으면 클립을 다른 트랙으로 옮길 때 저절로 바뀐다. 소리가 아직 없으면 맨 위 트랙을 보이기만 하고, 트랙이 하나도 없으면 null
   */
  const track = () => {
    const { tracks, clips } = host.getProject();
    const chosen = tracks.find(({ id }) => id === view.djTrack);
    if (chosen) return chosen;
    const first = tracks.find(({ id, djPads }) => !djPads && clips.some((clip) => clip.trackId === id));
    if (first) view.djTrack = first.id;
    return first ?? tracks[0] ?? null;
  };

  /**
   * 효과를 걸 트랙을 바꾼다. 트랙 화면에서도 그 트랙을 골라 어느 줄인지 보인다. 두 손으로 치면 효과 키를 떼기 전에 트랙을 바꾸기도 한다.
   * 톡 누르기는 뗄 때 옮기므로, 그대로 두면 앞 트랙에 걸려던 효과가 새 트랙에 걸린다. 그래서 바꾸기 전에 앞 트랙에서 마친다.
   */
  const pick = (id) => {
    keys.finish();
    view.djTrack = id;
    host.pickTrack(id);
    renderTarget();
  };

  freeSelect(picker);
  picker.addEventListener('change', () => pick(picker.value));

  // 노브 줄 오른쪽 끝의 단축키 설명 ⓘ
  fxRow.append(document.getElementById('djt-keys-btn').content.cloneNode(true));
  const hideTip = bindKeysTip(fxRow.querySelector('.dj-keys-btn'), document.getElementById('djt-keys-tip'));

  /* ---------- 폰의 배치 ---------- */

  const booth = root.closest('.booth');

  /** 폰의 배치인지 정해 data-phone에 적는다. 세로로 들었으면 tall, 가로로 눕혔으면 wide, 넓은 화면이면 없다. 모양은 모두 playground.css에 있다. */
  const fitPhone = () => {
    const width = booth.offsetWidth;
    if (!width) return;   // 접혀 있어 잴 수 없다. 펼 때 다시 본다.
    const next = LYING.matches ? 'wide' : width <= PHONE ? 'tall' : null;
    if (next === (booth.dataset.phone ?? null)) return;
    if (next) booth.dataset.phone = next;
    else delete booth.dataset.phone;
  };
  new ResizeObserver(fitPhone).observe(booth);   // 창 크기는 그대로인데 인스펙터를 여닫아 폭이 바뀔 때

  // 보기 단추: 터치 패드와 효과 노브 가운데 하나를 보인다. 넓은 화면에서는 둘 다 보이고 단추가 없다.
  const views = [...side.querySelectorAll('.djt-view [data-view]')];
  const knobsView = views.find(({ dataset }) => dataset.view === 'knobs');
  side.querySelector('.djt-view').addEventListener('click', (event) => {
    const picked = event.target.closest('[data-view]');
    if (!picked) return;
    views.forEach((el) => el.setAttribute('aria-pressed', String(el === picked)));
    root.classList.toggle('view-knobs', picked === knobsView);
  });

  /** 걸린 효과가 있으면 효과 노브 단추에 불을 켠다. 터치 패드를 보는 동안에는 노브가 보이지 않아 효과를 켜 둔 것을 잊기 쉽다. */
  const showLit = () => {
    if (!booth.dataset.phone) return;
    const lit = DJ_PARAMS.some(({ key }) => fx.heard(key) !== 0);
    if (lit === knobsView.classList.contains('lit')) return;
    knobsView.classList.toggle('lit', lit);
    if (lit) knobsView.setAttribute('aria-label', '효과 노브 (걸린 효과 있음)');
    else knobsView.removeAttribute('aria-label');
  };

  /* ---------- 높이 ---------- */

  // 기억하는 높이(--djt-deck)는 판에서 효과음 패드 한 줄의 몫을 뺀 것이다. 세로로 든 폰에서는 터치 패드(효과 노브) 자리의 높이가 된다.
  // 그래서 창 폭이 달라져도 같은 값을 쓸 수 있다.
  let size = 0;

  /** 기억하는 높이를 뺀 나머지 rest(px)와, 끝까지 줄인 높이 min(px). 글자 높이 때문에 나오는 소수는 정수로 맞춘다(경계를 옮길 때마다 1px씩 늘어나지 않게). */
  const sizes = () => {
    fitPhone();   // 창 크기가 바뀐 바로 뒤에도 부르므로, 재기 전에 배치부터 맞춘다
    const topOf = (el) => el.getBoundingClientRect().top;
    const style = getComputedStyle(deck);
    const px = (name) => parseFloat(style.getPropertyValue(name));
    // 폰에서는 효과음 패드가 맨 아래에 온다. 창이 낮으면 터치 패드 자리가 기억하는 높이보다 낮게 줄어 있으므로 지금 높이를 재서 뺀다.
    if (booth.dataset.phone) {
      const area = Math.max(...[deck.querySelector('.deck-touch'), fxBox].map((el) => el.getBoundingClientRect().height));
      const rest = Math.round(pads.getBoundingClientRect().bottom - topOf(root) - area);
      return { rest, min: rest + px('--djt-min') + GAP };
    }
    // 오른쪽 폭에 따라 판에 더하는 높이(--djt-more)와 끝까지 줄였을 때 노브 줄 아래의 높이(--djt-low)가 다르다. 값은 playground.css에만 둔다.
    // 끝까지 줄이면 판의 상자가 없어지므로(display: contents) 판의 위쪽은 노브 줄의 아래로 잰다.
    const top = Math.round(fxBox.getBoundingClientRect().bottom - topOf(main)) + GAP;
    return { rest: top + px('--djt-more'), min: top + px('--djt-low') + GAP };
  };

  /** 기억하는 높이(px)를 정한다. 아주 낮으면 끝까지 줄인 모양으로 바꾸고 0을 돌려준다. */
  const setDeck = (height) => {
    size = height < DECK_LOW ? 0 : Math.max(DECK_MIN, Math.round(height));
    root.classList.toggle('low', !size);
    root.style.setProperty('--djt-deck', `${size}px`);
    return size;
  };

  /* ---------- 그리기 ---------- */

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
    if (aimed !== (now?.id ?? null)) keys.reset();   // 트랙을 지우거나 탭을 바꾼 때에도 앞 트랙에서 누르던 키가 새 트랙을 움직이지 않게
    aimed = now?.id ?? null;
    root.style.setProperty('--c', now?.color ?? '#77777d');   // 왼쪽 칸의 색 조각
    root.classList.toggle('empty', !now);   // 효과를 걸 트랙이 없으면 터치 패드를 흐린다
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
    /** 판 전체를 height(px)로 바꾼다. 기억할 높이를 돌려준다(끝까지 줄였으면 0). */
    resize: (height) => setDeck(height - sizes().rest - GAP),
    /** 기억한 높이가 deckHeight(px)일 때 판 전체의 높이. 0이면 끝까지 줄인 높이다. */
    heightFor: (deckHeight) => {
      const { rest, min } = sizes();
      return Math.max(min, deckHeight ? rest + deckHeight + GAP : 0);
    },
    render: () => {
      renderPicker();
      renderTarget();
    },
    /** 매 화면마다: 꾹 누른 단축키, 노브, 터치 패드, 폰의 효과 노브 단추에 켜는 불 */
    frame: () => {
      keys.frame();
      knobs.draw();
      touch.draw();
      showLit();
    },
  };
};
