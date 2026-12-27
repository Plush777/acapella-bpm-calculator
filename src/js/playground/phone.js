// 폰 화면. 창의 폭이 900px 이하거나(세로로 든 폰) 손가락으로 쓰는 낮은 화면이면(가로로 눕힌 폰)
// 메뉴 줄, 탭 줄, 컨트롤 바, 콘솔 경계 대신 손가락으로 쓰는 부품을 보인다. 눕혀도 부품과 쓰는 법은 같고 자리만 바뀐다(시간 줄은 맨 위 줄 옆, 폭이 넉넉하면 재생 줄도 그 옆, 퍼포먼스는 트랙 화면의 왼쪽, 편집 판은 오른쪽). 자리는 CSS만 정한다.
// 넓은 화면은 바뀌지 않는다. 모양은 playground.css의 '폰 화면' 구역에 있고, 명령은 메뉴 줄과 같은 것(main.js의 commands)을 부른다.
//
//   맨 위 줄(.ph-top)       메뉴 서랍, 화면 바꾸기(어레인지, 콘솔, 믹스), 저장
//   시간 줄(.ph-clock)      시간, 템포, 박자를 크게 보인다(누르면 프로젝트 설정).
//                           콘솔에서는 템포와 박자 자리에 위치 막대(.ph-seek, phone-seek.js)를 둔다.
//   퍼포먼스 바(.ph-djt) 어레인지 안의 퍼포먼스를 펴고 접는다. 넓은 화면의 컨트롤 바에 있는 퍼포먼스 단추와 같다.
//   눈금자 줄의 왼쪽 끝     스냅
//   클립 편집 줄(.ph-tools) 클립을 고르면 뜬다. 자르기(재생선 자리), BPM에 맞추기, 늘이기, 피치, 페이드, 게인, 복사, 붙여넣기, 지우기
//                           복사한 다음에는 고른 클립이 없어도 붙여넣기와 취소가 남아, 붙여넣을 자리를 누르고 바로 넣거나 그만둘 수 있다.
//   트랙 편집 줄            트랙 머리를 누르면 클립 편집 줄 자리에 뜬다. 뮤트, 솔로, 이름, 오토메이션, 읽기, 게인 그래프, 위아래로 옮기기, 지우기.
//                           폰의 트랙 머리에는 아이콘과 이름, 미터만 있고 나머지는 모두 여기서 한다.
//   편집 판                 늘이기, 피치, 페이드, 게인을 누르면 뜬다. 인스펙터의 칸을 그대로 쓰고, 고른 도구의 줄(data-tool)만 보인다.
//   재생 줄(.ph-bar)        파일 가져오기, 실행 취소, 처음으로, 재생, 반복 구간, 다시 실행, 메트로놈
//
// 트랙 화면을 손가락으로 다루는 법(톡 눌러 고르기, 고른 클립만 끌기, 두 손가락으로 확대)은 arranger.js가 맡는다.

import { byId } from '../views/dom.js';
import { applyMenuState } from './menubar.js';

// 폰 화면이 되는 창의 폭(px). playground.css의 '폰 화면' 구역과 대화상자들의 @media에도 같은 값을 적는다. 믹스의 덱 쌓기(dj-play.js)도 이 폭을 쓴다.
export const PHONE_WIDTH = 900;

// playground.css의 '폰 화면' 구역과 같은 조건이다.
// 눕힌 폰은 손가락으로 쓰는 화면만 본다. PC에서 창을 낮게 줄인 것은 폭만 보고 정한다. 폭을 막은 것은 태블릿에서 화면 키보드가 떠 낮아진 것을 폰으로 보지 않으려는 것이다.
// 눕혀도 폭이 900px 이하인 폰은 두 조건에 다 든다. 그때는 눕힌 것으로 본다.
const LYING = '(min-width: 561px) and (max-width: 1023px) and (max-height: 500px) and (pointer: coarse)';
const PHONE = window.matchMedia(`(max-width: ${PHONE_WIDTH}px), ${LYING}`);
const STEP_WAIT = 350;   // -/+ 단추를 잇달아 누르는 동안 기다리는 시간(ms). 늘이기와 피치는 누를 때마다 소리를 다시 계산하므로 다 누른 뒤에 한 번만 한다.

/** 지금 폰 화면인지 */
export const isPhone = () => PHONE.matches;

/** 편집 판을 여는 도구와 판의 이름 */
const TOOLS = { stretch: '늘이기', pitch: '피치', fade: '페이드', gain: '게인' };

/** -/+ 단추를 붙일 인스펙터의 숫자 칸과 한 번에 움직일 만큼. from은 칸이 비어 있을 때 시작할 값이다. */
const STEPS = {
  'ins-ratio': { by: 1, from: 100, name: '늘이기 비율' },
  'ins-bpm': { by: 1, from: 120, name: '원본 템포' },
  'ins-coherence': { by: 10, from: 50, name: '음높이 일관성' },
  'ins-pitch': { by: 1, from: 0, name: '피치' },
  'ins-fade-in': { by: 0.1, from: 0, name: '페이드 인' },
  'ins-fade-out': { by: 0.1, from: 0, name: '페이드 아웃' },
};

/** 폰 화면에 없는 것을 다루는 메뉴 항목. 콘솔은 화면 바꾸기로, 탭 닫기는 열린 프로젝트 목록의 X로 한다. */
const NOT_ON_PHONE = ['inspector', 'samples', 'console', 'close-tab'];

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/studio-icons.svg#${name}"/></svg>`;

/**
 * @param {object} deps
 * @param {(act: string) => void} deps.onAction  메뉴 줄과 같은 명령
 * @param {() => object} deps.getState   메뉴 상태(disabled, checked, labels)에 아래를 더한 것
 *        view: 보이는 화면('tracks'(어레인지) | 'dj'(퍼포먼스를 편 어레인지) | 'console' | 'decks'(믹스)), playing, dirty,
 *        clips: 고른 클립 수, fit: { text, disabled } BPM에 맞추기 단추, track: 고른 트랙(없으면 undefined)
 * @param {(id: string, name: string) => void} deps.renameTrack
 * @param {(view: string) => void} deps.showView   화면 바꾸기
 * @param {() => object[]} deps.getTabs   열린 탭들(탭 줄에 그리는 것과 같다)
 * @param {(id: string) => void} deps.selectTab
 * @param {(id: string) => void} deps.closeTab
 * @param {(amount: number) => void} deps.shiftGain   고른 클립의 게인을 amount dB만큼 옮긴다
 * @param {(id: string) => void} deps.onGroup   메뉴 서랍에서 묶음을 펼쳤다. id는 메뉴 줄에 있는 그 메뉴 단추의 id
 * @param {(tool: string | null) => void} deps.onTool   편집 판의 도구가 바뀌었다(판을 닫으면 null)
 * @param {() => void} deps.onRoom   편집 줄이나 판이 떠서 트랙 화면이 낮아졌거나, 고른 트랙의 자리가 바뀌었다
 * @param {() => void} deps.onChange   폰 화면이 되거나 넓은 화면으로 돌아갔다
 */
export const createPhone = ({
  onAction, getState, renameTrack, showView, getTabs, selectTab, closeTab, shiftGain, onGroup, onTool, onRoom, onChange,
}) => {
  const tools = byId('ph-tools');
  const trackTools = byId('ph-track-tools');
  const rename = byId('ph-rename');
  const nameInput = byId('ph-track-name');
  const sheet = byId('inspector');
  const menu = byId('ph-menu');
  const menuBody = byId('ph-menu-body');
  const projects = byId('ph-projects');
  const groups = byId('ph-groups');
  let tool = null;             // 편집 판에 보이는 도구. 닫혀 있으면 null
  let openGroup = 'mb-file';   // 메뉴 서랍에서 펼쳐 둔 메뉴. 다음에 열 때도 펼쳐 둔다.
  let pasting = false;         // 복사하고 아직 붙여넣지 않았는지
  let trackOpen = false;       // 트랙 편집 줄을 열어 두었는지
  let renaming = null;         // 이름을 고치는 중인 트랙 { id, name }

  /** 명령을 부른다. 복사하면 붙여넣기 단추를 남겨 두고, 붙여넣으면 거둔다. */
  const act = (name) => {
    if (name === 'copy') pasting = true;
    if (name === 'paste') pasting = false;
    onAction(name);
    render();
    if (name.startsWith('move-track')) onRoom();
  };

  /* ---------- 편집 판의 -/+ 단추 ---------- */

  let pending = null;   // 아직 넣지 않은 값 { input, value, timer }

  /** 기다리던 값을 칸에 넣는다. 칸에 직접 친 것과 같은 길(change)로 들어간다. */
  const flush = () => {
    if (!pending) return;
    const { input, value, timer } = pending;
    clearTimeout(timer);
    pending = null;
    input.value = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const step = (input, dir) => {
    const { by, from } = STEPS[input.id];
    if (pending && pending.input !== input) flush();
    const now = pending?.value ?? input.value;
    const wanted = (now === '' ? from : Number(now) + dir * by);
    const max = input.max === '' ? Infinity : Number(input.max);
    const value = String(Number(Math.min(max, Math.max(Number(input.min), wanted)).toFixed(2)));
    clearTimeout(pending?.timer);
    input.value = value;
    pending = { input, value, timer: setTimeout(flush, STEP_WAIT) };
  };

  const stepButton = (dir, name, press) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ph-step';
    button.setAttribute('aria-label', `${name} ${dir < 0 ? '줄이기' : '늘리기'}`);
    button.innerHTML = icon(dir < 0 ? 'minus' : 'plus');
    button.addEventListener('click', press);
    return button;
  };

  Object.entries(STEPS).forEach(([id, { name }]) => {
    const input = byId(id);
    input.before(stepButton(-1, name, () => step(input, -1)));
    input.after(stepButton(1, name, () => step(input, 1)));
  });
  // 게인은 숫자 칸이 없어 값의 양옆에 붙인다. 한 번에 1dB씩 그래프 전체를 옮긴다.
  byId('ins-gain').before(stepButton(-1, '게인', () => shiftGain(-1)));
  byId('ins-gain').after(stepButton(1, '게인', () => shiftGain(1)));

  // 다른 곳을 누르면 바로 넣는다. 기다리는 사이 다른 클립을 고르면 그 클립에 들어가기 때문이다.
  document.addEventListener('pointerdown', (event) => {
    if (pending && !event.target.closest('.ph-step')) flush();
  }, true);

  /* ---------- 편집 판 ---------- */

  const setTool = (next) => {
    if (next === tool) return;
    flush();
    tool = next;
    if (tool) {
      sheet.dataset.phTool = tool;
      byId('ph-sheet-name').textContent = TOOLS[tool];
      sheet.scrollTop = 0;
    } else delete sheet.dataset.phTool;
    tools.querySelectorAll('[data-tool]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.tool === tool)));
    onTool(tool);
    if (tool) onRoom();
  };

  byId('ph-sheet-close').addEventListener('click', () => setTool(null));

  // 붙여넣기 취소: 붙여넣기를 기다리던 줄만 거둔다. 복사한 것은 남아 있어 클립 편집 줄이나 메뉴에서 여전히 붙여넣을 수 있다.
  byId('ph-paste-cancel').addEventListener('click', () => {
    pasting = false;
    render();
  });

  tools.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act], [data-tool]');
    if (!button) return;
    const { act: name, tool: picked } = button.dataset;
    if (name) act(name);
    else if (getState().clips > 1) onAction('transpose');   // 여러 클립의 피치는 창에서 한 번에 조절한다
    else setTool(picked === tool ? null : picked);
  });

  /* ---------- 트랙 편집 줄 ---------- */

  const saveName = () => {
    const name = nameInput.value.trim();
    if (!renaming || !name || name === renaming.name) return;
    const { id } = renaming;
    renaming.name = name;
    renameTrack(id, name);
  };

  /** 이름 칸을 track의 것으로 연다. null이면 적은 이름을 넣고 닫는다. */
  const setRenaming = (track) => {
    saveName();
    renaming = track && { id: track.id, name: track.name };
    rename.hidden = !track;
    byId('ph-rename-open').setAttribute('aria-pressed', String(Boolean(track)));
    if (!track) return;
    nameInput.value = track.name;
    nameInput.focus();
    nameInput.select();
  };

  nameInput.addEventListener('change', saveName);
  nameInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    nameInput.value = renaming.name;   // 고치지 않은 것으로 하고 닫는다
    setRenaming(null);
  });
  rename.addEventListener('submit', (event) => {
    event.preventDefault();
    setRenaming(null);
  });

  trackTools.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.act) act(button.dataset.act);
    else setRenaming(renaming ? null : getState().track);
  });

  /** 트랙 화면을 톡 눌렀다. 트랙 머리면 편집 줄을 열고, 열어 둔 트랙을 다시 눌렀거나 다른 곳이면 닫는다. */
  const tapHead = (on, again) => {
    trackOpen = on && !(again && trackOpen);
    render();
  };

  /* ---------- 알림의 자리 ---------- */

  const stage = document.querySelector('.stage');
  const mixer = byId('console');
  const toastBox = byId('toast');

  /**
   * 알림을 보고 있는 화면(어레인지, 콘솔, 믹스)의 맨 아래 가운데에 둔다. 재생 줄과 편집 줄, 편집 판의 바로 위라 누르던 것을 가리지 않는다.
   * 편집 줄이 뜨거나 판이 열려 화면이 낮아지면 따라 올라간다. 모양은 playground.css의 '폰 화면' 구역에 있다.
   */
  const placeToast = () => {
    if (!isPhone()) return;
    const { left, bottom, width } = (document.body.dataset.phView === 'console' ? mixer : stage).getBoundingClientRect();
    const set = (name, value) => (width ? toastBox.style.setProperty(name, `${value}px`) : toastBox.style.removeProperty(name));   // 열린 프로젝트가 없으면 창의 맨 아래
    set('--toast-x', left + width / 2);
    set('--toast-y', bottom);
    set('--toast-w', width);
  };
  const roomWatch = new ResizeObserver(placeToast);
  roomWatch.observe(stage);
  roomWatch.observe(mixer);

  /* ---------- 단추 상태 ---------- */

  const timelineBar = byId('ph-djt');
  const bars = [byId('ph-top'), byId('ph-bar'), byId('ph-clock'), byId('ph-snap'), timelineBar];

  /** 단추를 지금 상태에 맞춘다. 프로젝트나 고른 클립, 화면이 바뀔 때마다 부른다. */
  const render = () => {
    if (!isPhone()) return;
    const state = getState();
    document.body.dataset.phView = state.view;
    byId('ph-views').querySelectorAll('[data-view]').forEach((el) => {
      el.setAttribute('aria-pressed', String(el.dataset.view === (state.view === 'dj' ? 'tracks' : state.view)));   // 퍼포먼스는 어레인지 안에 있다
    });
    timelineBar.setAttribute('aria-expanded', String(state.view === 'dj'));
    const acts = (root) => (root.matches('[data-act]') ? [root] : [...root.querySelectorAll('[data-act]')]);
    [...bars, tools, trackTools].flatMap(acts).forEach((el) => {
      const name = el.dataset.act;
      el.disabled = state.disabled.has(name);
      if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', String(state.checked[name] || false));   // 읽기는 일부만 켜져 있으면 mixed
    });
    byId('ph-playicon').setAttribute('href', `img/studio-icons.svg#${state.playing ? 'stop' : 'play'}`);
    byId('ph-play').setAttribute('aria-label', state.playing ? '정지' : '재생');
    byId('ph-save').classList.toggle('dirty', state.dirty);
    byId('ph-save').setAttribute('aria-label', state.dirty ? '저장 (저장하지 않은 내용 있음)' : '저장');

    const wasHidden = tools.hidden && trackTools.hidden;
    const toPaste = pasting && !state.disabled.has('paste');
    const editable = state.view === 'tracks' || state.view === 'dj';   // 편집 줄은 트랙 화면이 보일 때 뜬다. 퍼포먼스를 볼 때도 트랙 화면이 함께 있다.
    if (!editable || state.clips || !state.track) trackOpen = false;
    const opening = trackOpen && trackTools.hidden;
    trackTools.hidden = !trackOpen;
    if (opening) trackTools.scrollLeft = 0;   // 전에 옆으로 밀어 두었어도 맨 앞의 뮤트, 솔로부터 보인다
    trackTools.classList.toggle('pasting', toPaste);
    if (renaming && (!trackOpen || state.track.id !== renaming.id)) setRenaming(null);
    tools.hidden = trackOpen || !editable || !(state.clips || toPaste);
    tools.classList.toggle('many', state.clips > 1);
    tools.classList.toggle('paste-only', !state.clips);
    byId('ph-fit').textContent = state.fit.text;
    byId('ph-fit').closest('button').disabled = state.fit.disabled;
    if (tools.hidden || state.clips !== 1) setTool(null);
    placeToast();
    if (wasHidden && !(tools.hidden && trackTools.hidden)) onRoom();
  };

  byId('ph-views').addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    if (button) showView(button.dataset.view);
  });
  bars.forEach((bar) => bar.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    if (button) act(button.dataset.act);
  }));

  /* ---------- 메뉴 서랍 ---------- */

  const projectsHtml = () => getTabs().map(({ id, title, dirty, active, icon: name }) => `
    <div class="ph-project${active ? ' active' : ''}" data-id="${escape(id)}">
      <button type="button" class="ph-project-main"${active ? ' aria-current="true"' : ''}>${icon(name ?? 'wave')}<span>${escape(title)}</span>${
        dirty ? '<i class="ph-dot" role="img" aria-label="저장하지 않은 내용 있음"></i>' : ''}</button>
      <button type="button" class="ph-btn" data-close aria-label="${escape(title)} 닫기">${icon('close')}</button>
    </div>`).join('');

  /** 새로 여는 줄. 믹스는 열려 있으면 위의 목록에 탭으로 있으므로 여는 줄을 뺀다. 열린 프로젝트가 없어 화면 바꾸기가 숨은 때에도 여기서 열 수 있다. */
  const newHtml = () => `
    <button type="button" class="ph-new" data-act="new">${icon('plus')}새 프로젝트…</button>${
      getTabs().some((tab) => tab.fixed) ? '' : `
    <button type="button" class="ph-new" data-act="dj-play">${icon('dj')}믹스 열기</button>`}`;

  /** 메뉴 줄의 메뉴 하나를 접었다 펴는 묶음으로 옮긴다. 항목을 따로 적지 않아, 메뉴 줄을 고치면 여기도 함께 바뀐다. */
  const groupOf = (item) => {
    const top = item.querySelector('.mb-top');
    const group = document.createElement('details');
    group.name = 'ph-menu-group';   // 한 번에 하나만 펼친다
    group.dataset.group = top.id;
    group.open = top.id === openGroup;
    const summary = document.createElement('summary');
    const name = document.createElement('span');
    name.textContent = item.matches('.mb-account') ? `계정: ${top.querySelector('#mb-user-name').textContent}` : top.textContent;
    summary.innerHTML = icon(top.dataset.icon) + icon('chevron');
    summary.firstChild.after(name);
    const list = item.querySelector('.mb-menu').cloneNode(true);
    list.className = 'ph-menu-list';
    ['hidden', 'role', 'aria-labelledby'].forEach((name) => list.removeAttribute(name));
    list.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    list.querySelectorAll('[role="menuitem"]').forEach((el) => el.removeAttribute('role'));
    list.querySelectorAll(NOT_ON_PHONE.map((act) => `[data-act="${act}"]`).join()).forEach((el) => el.remove());
    applyMenuState(list, getState());
    list.querySelectorAll('[role="menuitemcheckbox"]').forEach((el) => el.setAttribute('role', 'switch'));   // 메뉴가 아닌 곳에서는 켜고 끄는 단추다
    group.append(summary, list);
    return group;
  };

  const openMenu = () => {
    projects.innerHTML = projectsHtml() + newHtml();
    groups.replaceChildren(...[...byId('menubar').querySelectorAll('.mb-item:not([hidden])')].map(groupOf));
    menu.showModal();
    menuBody.scrollTop = 0;
    (menuBody.querySelector('.ph-project.active .ph-project-main') || menuBody.querySelector('.ph-new')).focus({ preventScroll: true });
  };

  byId('ph-menu-open').addEventListener('click', openMenu);
  byId('ph-menu-close').addEventListener('click', () => menu.close());
  menu.addEventListener('click', (event) => {
    const { target } = event;
    if (target === menu) menu.close();   // 서랍 바깥(뒤쪽)을 눌렀다
    const project = target.closest('.ph-project');
    const item = target.closest('[data-act]');
    if (project) {
      menu.close();
      (target.closest('[data-close]') ? closeTab : selectTab)(project.dataset.id);
    } else if (item && !item.disabled) {
      menu.close();
      act(item.dataset.act);
    }
  });
  menuBody.addEventListener('toggle', ({ target }) => {
    if (!target.open) return;
    openGroup = target.dataset.group;
    onGroup(openGroup);
  }, true);

  // 창을 넓히면 넓은 화면으로 돌아간다. 폰에서만 뜨는 것은 닫는다. 폰을 눕히거나 세우는 것은 여전히 폰 화면이라 여기로 오지 않고, 보던 것이 그대로 남는다.
  PHONE.addEventListener('change', () => {
    if (!isPhone()) {
      menu.close();
      setTool(null);
      delete document.body.dataset.phView;
    }
    onChange();
    render();
  });

  return { render, openTool: setTool, tapHead, isOpen: () => menu.open };
};
