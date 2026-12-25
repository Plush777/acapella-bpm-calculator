// DJ 타임라인. 트랙 화면 위에 펴는 디제잉 효과 판이다. 컨트롤 바의 'DJ 타임라인' 단추로 켜고 끈다(main.js).
// 두 곡을 섞는 것은 DJ 모드(dj-play.js)가 맡는다.
//
// - 재생, 자리, 반복, EQ, 볼륨은 여기에 두지 않는다. 컨트롤 바와 콘솔의 것을 그대로 쓴다. 그래서 들리는 것도 M, S를 따르는 프로젝트 전체다.
// - 효과 노브와 터치 패드는 왼쪽 칸의 트랙 고르기에서 고른 트랙에 건다. 녹화하면 그래프로 남는다(dj.js).
//   노브는 멈춰 있을 때 미리 맞춰 두었다가 재생하면서 단축키로 걸 수 있고, 정지해도 맞춘 값이 남는다(dj-settings.js).
//   효과 노브 다섯은 가로 한 줄로 놓고, 값 양옆의 화살표(< 0% >)나 단축키(Q W E R T, dj-knob-keys.js)로 돌린다.
// - 왼쪽 칸(.djt-side)은 아래 트랙 헤더와 폭을 맞춘다. 맨 위 줄은 아래 '트랙 N' 줄처럼 이름 오른쪽 끝에 REC를 두고,
//   그 아래에 트랙 고르기, 터치 패드 효과 고르기, 패드의 두 단추(DJ FX 종류 설정, 소리 멈춤)를 둔다.
//   트랙 고르기는 여기서 고르거나 ↑ ↓ 키로 옮길 때만 바뀐다(moveTrack). 트랙 화면에서 트랙이나 클립을 눌러도 따라 움직이지 않는다.
// - 오른쪽(.djt-main)은 왼쪽 끝에 터치 패드를 세우고, 그 옆에 효과 노브 줄과 효과음 패드 줄을 쌓는다. 터치 패드는 두 줄에 걸쳐 낮은 판에서도 문지를 만큼 높다.
//   높이는 정해져 있다. 끌어서 바꾸게 하면 높이마다 배치가 달라져 부품의 자리를 외울 수 없다.
//   레코드판은 DJ 모드에만 둔다. 여기서는 재생선을 트랙 화면에서 바로 옮길 수 있다.
// - 폰에서는 보기 단추(.djt-view)로 하나씩 본다(fitPhone, showView). 다 펴면 판이 화면의 절반을 차지해 트랙 화면이 좁아진다.
//   세로로 들면(data-phone="tall") 터치 패드, 효과 노브, 효과음 패드 가운데 하나와 거기에 쓰는 고르기만 보인다.
//   터치 패드 옆에는 고른 효과음 패드 네 개까지를 함께 두어, 문지르면서 다른 손가락으로 칠 수 있다(dj.js의 quick).
//   가로로 눕히면(data-phone="wide") 트랙 화면을 숨기고, 왼쪽에 터치 패드나 효과 노브, 오른쪽에 효과음 패드를 늘 둔다.

import {
  bindTouch, createKnobs, escapeHtml, freeSelect, fxKeysOf, fxPickHtml, fxRowHtml, touchHtml,
} from './dj-deck.js';
import { bindKeysTip, createKnobKeys } from './dj-knob-keys.js';
import { DJ_PARAMS } from './envelope.js';
import { isLying, isPhone } from './phone.js';

const NARROW = 560;    // 넓은 화면이어도 옆의 패널에 밀려 DJ 타임라인의 폭이 이만큼(px)이거나 더 좁으면 세로로 든 폰의 배치로 둔다.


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

  main.insertAdjacentHTML('beforeend', touchHtml('고른 트랙', ''));
  // 멈춰 있는 동안 터치 패드에 보이는 안내. 폰에서만 보인다. 손가락으로는 툴팁을 볼 수 없어, 눌러도 아무 일이 없는 까닭을 알기 어렵다.
  main.querySelector('.deck-pad').insertAdjacentHTML('beforeend', '<span class="djt-hint">재생하면서 문지르면 효과가 걸립니다</span>');
  const hint = main.querySelector('.djt-hint');
  hint.addEventListener('animationend', () => hint.classList.remove('nudge'));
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
    if (!width) return;   // 접혀 있어 잴 수 없다. 펼 때 다시 본다(main.js의 showTimeline).
    const tall = isPhone() || width <= NARROW;
    const next = isLying() ? 'wide' : tall ? 'tall' : null;
    if (next === (booth.dataset.phone ?? null)) return;
    if (next) booth.dataset.phone = next;
    else delete booth.dataset.phone;
    showView();
  };

  // 보기 단추: 터치 패드, 효과 노브, 효과음 패드 가운데 하나를 보인다. 넓은 화면에서는 모두 보이고 단추가 없다.
  const views = [...side.querySelectorAll('.djt-view [data-view]')];
  const viewOf = (name) => views.find(({ dataset }) => dataset.view === name);
  let picked = 'touch';

  /** 고른 보기를 보인다. 눕힌 폰에서는 효과음 패드가 늘 보이고 그 단추가 없으므로 터치 패드를 보인다. 다시 세우면 효과음으로 돌아온다. */
  function showView() {
    const now = picked === 'pads' && booth.dataset.phone === 'wide' ? 'touch' : picked;
    root.dataset.view = now;
    views.forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.view === now)));
  }
  showView();
  new ResizeObserver(fitPhone).observe(booth);   // 창 크기를 바꾸거나 인스펙터를 여닫아 폭이 바뀔 때
  side.querySelector('.djt-view').addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    if (!button) return;
    picked = button.dataset.view;
    showView();
  });

  /** 보기 단추에 불을 켜고 끈다. note는 불이 켜져 있을 때 화면 읽기 프로그램이 읽을 말이다. */
  const light = (button, lit, note) => {
    if (lit === button.classList.contains('lit')) return;
    button.classList.toggle('lit', lit);
    if (lit) button.setAttribute('aria-label', `${button.textContent} (${note})`);
    else button.removeAttribute('aria-label');
  };
  const hush = side.querySelector('.dj-pad-tools [data-act="hush"]');   // 나는 패드 소리가 있을 때만 켜진다(dj.js)

  /** 걸린 효과가 있으면 효과 노브 단추에, 나는 패드 소리가 있으면 효과음 단추에 불을 켠다. 다른 것을 보는 동안에는 보이지 않아 잊기 쉽다. */
  const showLit = () => {
    if (!booth.dataset.phone) return;
    light(viewOf('knobs'), DJ_PARAMS.some(({ key }) => fx.heard(key) !== 0), '걸린 효과 있음');
    light(viewOf('pads'), !hush.disabled, '나는 소리 있음');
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
    fitPhone,
    /** 멈춰 있을 때 터치 패드를 눌렀다: 가운데의 안내를 잠깐 밝혀 재생해야 함을 알린다(폰). 넓은 화면에는 안내가 없어 아무 일도 없다. */
    nudgeHint: () => { if (hint.checkVisibility()) hint.classList.add('nudge'); },
    render: () => {
      renderPicker();
      renderTarget();
    },
    /** 매 화면마다: 꾹 누른 단축키, 노브, 터치 패드, 폰의 보기 단추에 켜는 불 */
    frame: () => {
      keys.frame();
      knobs.draw();
      touch.draw();
      showLit();
    },
  };
};
