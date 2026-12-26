// 디제잉 장비 부품. 퍼포먼스(dj-timeline.js)와 믹스(dj-play.js, 덱 두 개와 믹서)가 함께 쓴다.
// 여기에는 모양과 손동작만 있다. 무엇을 움직이는지는 부르는 쪽이 정한다.
// - createKnobs: 효과 노브 다섯. 노브 위에 이름과 단축키 글자, 아래에 값과 그 양옆의 화살표 단추(< 0% >)를 둔다. 화살표는 한 단계(25%)씩 옮긴다. EQ에는 addEqArrows로 붙인다.
//   노브 다섯은 덱 안이 아니라 맨 위의 가로 줄(fxRowHtml)에 놓는다.
// - bindTouch: 터치 패드. 누르고 있는 동안만 필터와 고른 효과를 건다. 효과 고르기(fxPickHtml) 옆의 ON/OFF 단추는 고른 효과를 패드 가운데 값으로 켜 둔다.
// - bindPlatter: 레코드판. 손이 돌린 만큼을 초로 알려 준다.

import { knobHtml, knobSvg } from './console.js';
import { DJ_PARAMS, paramOf } from './envelope.js';
import { clamp, formatDb } from './project.js';

const KNOB_TRAVEL = 150;         // 노브를 끝에서 끝까지 돌리는 데 드는 픽셀(콘솔 노브와 같다)
const CENTER = 8;                // 터치 패드 가운데에서 필터를 끈 채로 두는 폭(필터 값)
const MIDDLE = 50;               // 터치 패드 한가운데 높이의 효과 값(%). FX ON 단추를 켜면 고른 효과를 이 값으로 건다
const TURN = 1.8;                // 레코드판이 한 바퀴 도는 시간(초). 1분에 33과 1/3바퀴
const ARM = [4.2, 29.4];         // 바늘이 판의 바깥 홈과 안쪽 홈에 닿는 톤암 각도
const EQ = [['high', 'HI'], ['mid', 'MID'], ['low', 'LO']];

export const LOOPS = [1, 2, 4, 8, 16, 32];   // 반복 길이(박)

// 화살표 단추와 단축키가 옮겨 다니는 노브 자리(단계). 0은 왼쪽 끝, 0.5는 가운데, 1은 오른쪽 끝이다.
// 노브를 마우스나 방향키로 돌리기는 번거로워서 rekordbox처럼 클릭이나 키 한 번으로 이 자리에 놓는다.
export const STEPS = [0, 0.25, 0.5, 0.75, 1];

export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/studio-icons.svg#${name}"/></svg>`;
export const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** 노브 자리 at(0~1)에서 dir쪽(1은 오른쪽, -1은 왼쪽)으로 다음 단계. 단계 사이에 있으면 가까운 쪽이 아니라 dir쪽 단계다. 끝이면 null */
export const stepFrom = (at, dir) => (dir > 0 ? STEPS.find((s) => s > at + 0.001) : STEPS.findLast((s) => s < at - 0.001)) ?? null;

const arrowHtml = (dir, tip, at) => `<button type="button" class="cbtn dj-arrow" tabindex="-1" data-dir="${dir}"
      aria-disabled="${stepFrom(at, dir) === null}" aria-label="${tip}" title="${tip}">${icon('chevron')}</button>`;

/**
 * 노브의 값과 그 양옆의 화살표 단추(< 0% >). 누르면 왼쪽이나 오른쪽으로 한 단계 옮긴다.
 * 키보드는 단축키와 노브의 방향키로 다루므로 Tab으로는 건너뛴다.
 * 끝에 닿으면 흐려지기만 한다. disabled로 끄면 방금 누른 단추에서 포커스가 사라져 이어서 치는 단축키를 놓칠 수 있다.
 * out은 값 칸, tips는 [왼쪽, 오른쪽] 단추를 읽어 줄 글, at은 지금 자리(0~1)
 */
const arrowsHtml = (out, [left, right], at) => `<span class="dj-arrows">${arrowHtml(-1, left, at)}${out}${arrowHtml(1, right, at)}</span>`;

/** 화살표 단추의 흐림을 지금 자리 at에 맞춘다. 그쪽으로 더 갈 단계가 없으면 흐리다. */
const showArrows = (cell, at) => cell.querySelectorAll('.dj-arrow').forEach((button) => {
  const end = String(stepFrom(at, Number(button.dataset.dir)) === null);
  if (button.getAttribute('aria-disabled') !== end) button.setAttribute('aria-disabled', end);
});

/** 이름 옆에 적는 단축키 글자 */
export const keyHtml = (key) => (key ? `<kbd class="dj-key">${key}</kbd>` : '');

/** 콘솔 모양 노브(.knob, data-min, data-max)의 지금 자리(0~1) */
export const knobAt = (knob) => {
  const { min, max, value } = knob.dataset;
  return (Number(value) - Number(min)) / (Number(max) - Number(min));
};

/** 콘솔 모양 노브의 자리 at(0~1)에 해당하는 값 */
export const knobValueAt = (knob, at) => Number(knob.dataset.min) + at * (Number(knob.dataset.max) - Number(knob.dataset.min));

/* ---------- 노브 단축키 ---------- */

// 효과 노브와 EQ 노브의 단축키. Q 줄은 효과, Z 줄은 EQ이고, 키보드 왼쪽이 덱 A, 오른쪽이 덱 B다(패드는 숫자 줄이 A, 가운데 줄이 B).
// 퍼포먼스의 효과 노브는 덱 A의 키를 쓴다. 패드도 덱 A와 같은 숫자 줄이다. EQ는 콘솔에 있어 키가 없다.
// 이미 쓰는 I(인스펙터), X(콘솔), B(샘플 브라우저)는 건너뛴다. 글자는 노브 이름 옆에 적는다.
// 톡 누르면 한 단계(25%) 오른쪽으로, Shift와 함께 누르면 왼쪽으로 돌린다. 꺼진 효과는 처음 누르면 50%로 켠다.
// 꾹 누르면 1%씩 돌고, 끝에서 다시 누르면 되돌아온다(dj-knob-keys.js).
const FX_KEYS = { a: 'QWERT', b: 'YUOP[' };   // Filter, Echo, Reverb, Flanger, Phaser 순서(DJ_PARAMS)
const EQ_KEYS = { a: 'ZCV', b: 'NM,' };       // HI, MID, LO 순서
const BANDS = EQ.map(([band]) => band);

const codeOf = (char) => ({ '[': 'BracketLeft', ',': 'Comma' })[char] ?? `Key${char}`;
const fxNames = () => DJ_PARAMS.map(({ key }) => key);
/** 글자 묶음을 이름마다 { 이름: 글자 }로 */
const labelsOf = (chars, names) => Object.fromEntries(names.map((name, i) => [name, chars[i]]));

/** 덱 side의 효과 노브마다 적을 단축키 글자 { filter: 'Q', … } */
export const fxKeysOf = (side) => labelsOf(FX_KEYS[side], fxNames());
/** 덱 side의 EQ 노브마다 적을 단축키 글자 { high: 'Z', mid: 'C', low: 'V' } */
export const eqKeysOf = (side) => labelsOf(EQ_KEYS[side], BANDS);

/** 키(event.code)가 돌리는 노브. { side, fx: 효과 key } | { side, eq: 'high' | 'mid' | 'low' }, 아니면 null */
export const knobKeyOf = (code) => {
  for (const side of ['a', 'b']) {
    const fx = [...FX_KEYS[side]].findIndex((char) => codeOf(char) === code);
    if (fx >= 0) return { side, fx: fxNames()[fx] };
    const eq = [...EQ_KEYS[side]].findIndex((char) => codeOf(char) === code);
    if (eq >= 0) return { side, eq: BANDS[eq] };
  }
  return null;
};

/** EQ 노브 아래에 적는 dB. 칸이 좁아 소수점 아래가 0이면 뺀다(+6, -24). */
const eqText = (db) => formatDb(db).replace('.0', '');

/**
 * 이미 그린 EQ 노브 칸(eqHtml의 .knob-cell)마다 값, 화살표 단추, 단축키 글자를 붙인다.
 * name은 '덱 A'처럼 읽어 줄 이름이다. 노브는 0dB에 있다.
 */
export const addEqArrows = (root, name, keys) => root.querySelectorAll('.knob-cell').forEach((cell) => {
  const knob = cell.querySelector('.knob');
  const band = knob.dataset.k.slice(3);
  const label = EQ.find(([b]) => b === band)[1];
  const tips = ['깎기', '키우기'].map((what) => `${name} EQ ${label} 한 단계 ${what}`);
  knob.insertAdjacentHTML('afterend', arrowsHtml(`<output class="dj-knob-out" title="${label}를 키우거나 깎은 크기(dB)">${eqText(0)}</output>`, tips, knobAt(knob)));
  cell.querySelector('.knob-lab').insertAdjacentHTML('beforeend', keyHtml(keys[band]));
});

/** 콘솔 모양 EQ 노브 아래의 값(db)과 화살표 단추를 노브의 지금 자리에 맞춘다. */
export const showEq = (knob, db) => {
  const cell = knob.parentElement;
  setText(cell.querySelector('.dj-knob-out'), eqText(db));
  showArrows(cell, knobAt(knob));
};

/* ---------- 모양 ---------- */

/**
 * 효과 노브 줄 하나. 맨 위에 노브 다섯을 가로로 나란히 둔다(rekordbox의 FX 줄처럼).
 * 퍼포먼스는 줄 하나가 전체 너비를 쓰고, 믹스는 덱 A와 덱 B의 줄을 반씩 나란히 둔다.
 * letter를 주면 바깥쪽에 덱의 색으로 덱 글자 칸을 세운다(아래 효과음 패드와 같다). 노브는 createKnobs로 안쪽 .deck-knobs에 그린다.
 */
export const fxRowHtml = (side, name, letter = '') => `<div class="booth-fx-deck" data-side="${side}" role="group" aria-label="${name} 효과">${
  letter ? `<span class="deck-letter" aria-hidden="true" title="${name}의 효과 노브">${letter}</span>` : ''}<div class="dj-knobs deck-knobs"></div></div>`;

/** 터치 패드로 걸 효과 고르기와 ON/OFF 단추. name은 '덱 A'처럼 읽어 줄 이름이다. */
export const fxPickHtml = (name, tip = `켜면 고른 효과를 터치 패드 한가운데 값(${MIDDLE}%)으로 걸어 둡니다. 다시 누르면 끕니다.`) => {
  const fx = DJ_PARAMS.filter(({ key }) => key !== 'filter');
  return `<div class="deck-fx">
        <label><span>FX</span><select class="dj-track" aria-label="${name} 터치 패드 효과">${
  fx.map(({ key, label }) => `<option value="${key}">${label}</option>`).join('')}</select></label>
        <button type="button" class="cbtn deck-fx-on" aria-pressed="false" aria-label="${name} 고른 효과 켜기"
          title="${tip}">OFF</button>
      </div>`;
};

/** 터치 패드. 믹스는 바로 아래에 효과 고르기를 두고, 퍼포먼스는 왼쪽 칸에 따로 둔다(pick: ''). */
export const touchHtml = (name, pick = fxPickHtml(name)) => `<div class="deck-touch">
      <div class="deck-pad" title="누르고 있는 동안만 효과가 걸립니다. 좌우는 Filter(왼쪽 LP, 오른쪽 HP), 위로 갈수록 FX에서 고른 효과가 세집니다."><span class="deck-pad-fx"></span><i class="deck-dot"></i></div>
      ${pick}
    </div>`;

/**
 * 고르기(select)를 마우스로 바꿨으면 포커스를 놓는다. 포커스가 남아 있으면 이어서 누르는 단축키(Space, 효과, 패드)를 고르기가 가져간다.
 * 키보드로 고르는 중이면 이어서 고를 수 있게 그대로 둔다.
 */
export const freeSelect = (select) => {
  let byMouse = false;
  select.addEventListener('pointerdown', () => { byMouse = true; });
  select.addEventListener('keydown', () => { byMouse = false; });
  select.addEventListener('change', () => { if (byMouse) select.blur(); });
};

/**
 * 레코드판. title은 마우스를 올리면 보일 설명이다.
 * letter는 판 가운데에 적을 글자이고 판과 함께 돈다. 흰 눈금과 가운데 핀이 판이 도는 것을 보인다.
 * hub를 켜면(믹스) 곡이 있는 동안 그 가운데를 템포 칸(.deck-hub)으로 바꾼다. 곡이 없는 덱(.deck.empty)은 위와 같은 모양이다.
 * 템포 칸은 숫자를 크게 쓰도록 넓힌 원(흐린 덱 색 바탕에 덱 색 테두리)에 돌지 않게 얹고, 숫자를 가리는 눈금과 핀은 두지 않는다.
 */
export const platterHtml = (letter, title, { hub = false } = {}) => `<div class="deck-platter" title="${title}">
    <svg class="deck-disc" viewBox="0 0 180 180" aria-hidden="true">
      <circle cx="90" cy="90" r="90" fill="#0c0c0d"/>
      ${[86, 81, 76, 71, 66, 61, 56, 51, 46, 41].map((r) => `<circle class="deck-groove" cx="90" cy="90" r="${r}"/>`).join('')}
      <g class="deck-face">
        <circle class="deck-label" cx="90" cy="90" r="31"/>
        <path class="deck-mark" d="M90 61v10"/>
        <text class="deck-name" x="90" y="107">${letter}</text>
        <circle cx="90" cy="90" r="3" fill="#d9d9dc"/>
      </g>
      ${hub ? '<circle class="deck-label hub" cx="90" cy="90" r="38"/>' : ''}
    </svg>
    <i class="deck-shine"></i>
    ${hub ? '<span class="deck-hub" aria-hidden="true"><b></b><small>BPM</small></span>' : ''}
    <svg class="deck-arm" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="182" cy="22" r="15" fill="#2a2a2d" stroke="#0c0c0d"/>
      <g class="deck-arm-turn"><path d="M182 8v104l-5 12" class="deck-tube"/><path d="M173 117h8v17h-8z" class="deck-shell"/></g>
      <circle cx="182" cy="22" r="7" fill="#b9b9be" stroke="#3a3a3d"/>
    </svg>
  </div>`;

/** 파형 칸. 지나온 곳(deck-done)과 남은 곳(deck-rest)을 겹쳐 그리고 재생선과 반복 구간을 얹는다. */
export const waveHtml = (title) => `<div class="deck-wave" title="${title}">
    <canvas class="deck-rest"></canvas><canvas class="deck-done"></canvas>
    <i class="deck-loop" hidden></i><i class="deck-line"></i>
  </div>`;

/** 반복 단추 묶음: 짧게, 반복(길이를 보인다), 길게 */
export const loopHtml = (name) => `<span class="seg-group deck-loops" role="group" aria-label="${name} 반복">
    <button type="button" class="cbtn" data-act="shorter" title="반복 길이를 반으로" aria-label="반복 길이를 반으로">${icon('minus')}</button>
    <button type="button" class="cbtn cycle" data-act="loop" aria-pressed="false" title="지금 박부터 이 길이(박)만큼 되풀이합니다. 다시 누르면 풀립니다.">${icon('loop')}<b></b></button>
    <button type="button" class="cbtn" data-act="longer" title="반복 길이를 두 배로" aria-label="반복 길이를 두 배로">${icon('plus')}</button>
  </span>`;

/** 믹서의 EQ 노브 셋. range는 노브가 도는 범위다. 값, 화살표 단추, 단축키 글자는 그린 뒤 addEqArrows로 붙인다. */
export const eqHtml = (side, name, title, range) => `<div class="booth-eq" data-side="${side}" title="${title}">${
  EQ.map(([band, label]) => `<div class="knob-cell">${
    knobHtml({ key: `eq.${band}`, min: -range, max: range, step: 0.5, value: 0, label: `${name} EQ ${label}`, size: 'md' })
  }<span class="knob-lab">${label}</span></div>`).join('')}</div>`;

/** 믹서의 볼륨 페이더와 미터 */
export const channelHtml = (side, name, title) => `<div class="booth-ch" data-side="${side}">
    <div class="fader-area">
      <div class="fader-slot"><input class="fader" type="range" min="0" max="1000" step="1" data-k="volume" data-default="0"
        aria-label="${name} 볼륨" title="${title}"></div>
      <span class="vmeter" aria-hidden="true"><canvas width="13" height="140"></canvas></span>
    </div>
    <output class="booth-db"></output>
  </div>`;

/* ---------- 그리기 ---------- */

/** 칸마다 높이(0~1)를 가운데에서 위아래로 뻗은 막대로 그린다. */
const paintWave = (canvas, heights, height, color) => {
  canvas.width = heights.length;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  heights.forEach((h, x) => {
    const half = Math.max(0.5, (h * height * 0.94) / 2);
    ctx.fillRect(x, height / 2 - half, 1, half * 2);
  });
};

/**
 * 파형 칸(waveHtml)을 그리는 함수를 만든다. 폭이나 keys가 그대로면 다시 그리지 않는다.
 * draw(keys, color, heightsOf): heightsOf(width)는 칸마다 높이(0~1)를 돌려준다.
 */
export const createWave = (wave) => {
  let drawn = null;
  return (keys, color, heightsOf) => {
    const { clientWidth, clientHeight } = wave;
    if (!clientWidth) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const now = [...keys, color, clientWidth, scale];
    if (drawn?.length === now.length && drawn.every((value, i) => value === now[i])) return;
    drawn = now;
    const heights = heightsOf(Math.round(clientWidth * scale));
    const height = Math.round(clientHeight * scale);
    paintWave(wave.querySelector('.deck-rest'), heights, height, '#77777d');
    paintWave(wave.querySelector('.deck-done'), heights, height, color);
  };
};

/** 파형 칸의 반복 구간. from, to는 0~1이고 from이 null이면 숨긴다. */
export const showLoop = (wave, from, to) => {
  const bar = wave.querySelector('.deck-loop');
  bar.hidden = from === null;
  if (from === null) return;
  const [a, b] = [from, to].map((v) => clamp(v, 0, 1) * 100);
  bar.style.left = `${a}%`;
  bar.style.width = `${b - a}%`;
};

const setVar = (el, name, value) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };

/**
 * 판과 바늘, 파형의 재생선을 자리에 맞춘다.
 * @param {number} ratio 곡에서 지금 자리(0~1)
 * @param {number | null} seconds 판의 각도를 정하는 시간(초). null이면 판을 그대로 둔다(움직임 줄이기).
 */
export const moveDeck = (el, ratio, seconds) => {
  const at = clamp(ratio, 0, 1);
  if (seconds !== null) setVar(el, '--turn', `${(((seconds / TURN) * 360) % 360).toFixed(1)}deg`);
  setVar(el, '--arm', `${(ARM[0] + (ARM[1] - ARM[0]) * at).toFixed(2)}deg`);
  setVar(el, '--at', `${(at * 100).toFixed(3)}%`);
};

export const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

/* ---------- 효과 노브 ---------- */

const KNOB_TIPS = {
  filter: 'Filter: 왼쪽으로 돌리면 높은 소리를 깎는 LP, 오른쪽으로 돌리면 낮은 소리를 깎는 HP입니다. 가운데는 끔입니다.',
  echo: 'Echo: 반 박 간격으로 소리가 되풀이되고, 되풀이될수록 가늘고 어두워집니다. 올렸다가 내려도 메아리는 자연스럽게 사라집니다.',
  reverb: 'Reverb: 길게 남는 넓은 울림을 더합니다(약 9초, 높은 소리는 더 빨리 사라집니다). 올렸다가 내려도 울림은 자연스럽게 사라집니다.',
  flanger: 'Flanger: 소리가 비행기 지나가듯 쉬익 하고 휘감깁니다. 저음까지 함께 휘감으며 8박에 한 번 오르내리고, 50%가 기본 소리이며 그 위로 올릴수록 세집니다.',
  phaser: 'Phaser: 골 셋이 물결치듯 오르내리며 소리가 출렁입니다. 8박에 한 번 오르내리고, 50%가 기본 소리이며 그 위로 올릴수록 세집니다.',
};

/** 노브 설명에 덧붙일 단축키 설명. 필터는 가운데가 끔이라 키 하나로 HP 쪽, Shift로 LP 쪽에 놓는다. 전체 설명은 화면의 ⓘ에 있다. */
const keyTip = (key, letter) => (key === 'filter'
  ? `${letter} 키를 톡 누르면 HP 쪽으로 한 단계, 꾹 누르면 1씩 돌립니다. 누른 채 ← →로 줄이고 키웁니다. HP 100에서 다시 누르면 끔까지 되돌아옵니다. Shift+${letter}는 LP 쪽입니다.`
  : `${letter} 키를 톡 누르면 한 단계(${MIDDLE}, 75, 100%), 꾹 누르면 1%씩 올립니다. 누른 채 ← →로 줄이고 키웁니다. 100%에서 다시 누르면 내려갑니다. Shift+${letter}는 내립니다.`);

/** 효과 노브의 화살표 단추를 읽어 줄 글 [왼쪽, 오른쪽] */
const fxTips = ({ label, scale }) => (scale.min < 0
  ? [`${label} LP 쪽으로 한 단계`, `${label} HP 쪽으로 한 단계`]
  : [`${label} 한 단계(25%) 내리기`, `${label} 한 단계(25%) 올리기`]);

const fxKnobHtml = (param, note, keys) => {
  const { key, label, scale } = param;
  return `<div class="dj-knob-cell">
    <span class="knob-lab">${label}${keyHtml(keys[key])}</span>
    <div class="knob md dj-knob" role="slider" tabindex="0" aria-label="${label}"
      title="${KNOB_TIPS[key]} 위아래로 끌어 돌리고(Shift는 세밀하게), 더블클릭하면 끕니다. 값 양옆의 화살표를 누르면 한 단계(25%)씩 옮깁니다.${keys[key] ? ` ${keyTip(key, keys[key])}` : ''}${note && ` ${note}`}"
      aria-valuemin="${scale.min}" aria-valuemax="${scale.max}" aria-valuenow="0" aria-valuetext="${scale.text(0)}"
      ${keys[key] ? `aria-keyshortcuts="${keys[key]} Shift+${keys[key]}" ` : ''}data-k="${key}" data-value="0">${knobSvg(0, scale.min, scale.max)}</div>
    ${arrowsHtml(`<output class="dj-knob-out" data-k="${key}">${scale.text(0)}</output>`, fxTips(param), scale.toLevel(0))}
  </div>`;
};

/**
 * 효과 노브 다섯 개를 el 안에 만든다.
 * @param {object} deck read(key): { value, latched(붙잡아 건 값인지), waiting(맞춰 두었지만 아직 걸지 않았는지), ready(누르면 걸릴 세팅값, 없으면 0) }.
 *   waiting과 ready는 퍼포먼스에만 있다(dj-settings.js). write(key, value): 움직였으면 true,
 *   live(): 지금 노브를 움직일 수 있는지, note: 설명 끝에 붙일 말, keys: 노브마다 적을 단축키 글자 { filter: 'Q', … }
 * @returns {{ draw: () => void, byKey: object }} draw는 노브를 지금 값에 맞춘다.
 *   byKey는 단축키로 돌릴 노브 묶음(dj-knob-keys.js)을 효과 이름마다 { filter: { min, max, value, … }, … }로 담는다.
 */
export const createKnobs = (el, { read, write, live, note = '', keys = {} }) => {
  el.innerHTML = DJ_PARAMS.map((param) => fxKnobHtml(param, note, keys)).join('');

  /**
   * 노브 하나의 모양을 값에 맞춘다. 걸려 있으면(latched) 둘레가 노랗고, 세팅값이 기다리는 중이면(waiting) 점선이다.
   * 노브가 세팅값과 다른 자리에 있으면(0으로 껐거나 그래프를 따라 도는 중) 세팅값 자리에 눈금을 긋는다.
   */
  const show = (key, { value, latched, waiting = false, ready = 0 }) => {
    const knob = el.querySelector(`.dj-knob[data-k="${key}"]`);
    const { scale } = paramOf(key);
    const rounded = scale.fit(value);
    const mark = ready && ready !== rounded ? ready : null;
    const text = `${scale.text(rounded)}${waiting ? ', 대기' : ''}`;
    knob.classList.toggle('latched', latched);
    knob.classList.toggle('waiting', waiting);
    if (knob.getAttribute('aria-valuetext') !== text) knob.setAttribute('aria-valuetext', text);
    const drawn = `${rounded} ${mark ?? ''}`;
    if (knob.dataset.drawn === drawn) return;
    knob.dataset.drawn = drawn;
    knob.dataset.value = String(rounded);
    knob.innerHTML = knobSvg(rounded, scale.min, scale.max, mark);
    knob.setAttribute('aria-valuenow', String(rounded));
    el.querySelector(`.dj-knob-out[data-k="${key}"]`).textContent = scale.text(rounded);
    showArrows(knob.parentElement, scale.toLevel(rounded));
  };

  const draw = () => DJ_PARAMS.forEach(({ key }) => show(key, read(key)));

  const move = (key, value) => {
    if (!write(key, value)) return false;
    show(key, read(key));
    return true;
  };

  /**
   * 한 단계 돌린다. 꺼져 있는 효과(필터 말고)를 올리면 25%가 아니라 FX ON과 같은 50%로 켠다.
   * 세팅값이 기다리고 있으면 단계로 옮기지 않고 그 값으로 건다. Shift(dir -1)는 세팅값이 그쪽(LP)일 때만이고, 아니면 꺼진 자리에서 돌린다.
   */
  const step = (key, dir) => {
    const { scale } = paramOf(key);
    const { value, waiting, ready = 0 } = read(key);
    if (ready && (dir > 0 || Math.sign(ready) === dir)) return move(key, ready);
    const at = scale.toLevel(ready && waiting ? 0 : value);
    const to = dir > 0 && scale.min === 0 && at === 0 ? MIDDLE / 100 : stepFrom(at, dir);
    return to !== null && move(key, scale.toValue(to));
  };

  // 화살표 단추: 누른 쪽의 다음 단계로 옮긴다. 모든 단계에 놓을 수 있도록, 단축키와 달리 꺼진 효과도 25%부터 올린다.
  el.addEventListener('click', (event) => {
    const button = event.target.closest('.dj-arrow');
    if (!button) return;
    const { k } = button.closest('.dj-knob-cell').querySelector('.dj-knob').dataset;
    const { scale } = paramOf(k);
    const to = stepFrom(scale.toLevel(read(k).value), Number(button.dataset.dir));
    if (to !== null) move(k, scale.toValue(to));
  });

  const turnKnob = (event, knob) => {
    event.preventDefault();
    knob.focus();
    knob.setPointerCapture(event.pointerId);
    knob.classList.add('turning');
    const { scale } = paramOf(knob.dataset.k);
    const startY = event.clientY;
    const start = Number(knob.dataset.value);
    let turned = false;
    const onMove = (ev) => {
      const travel = ev.shiftKey ? KNOB_TRAVEL * 4 : KNOB_TRAVEL;
      const value = scale.fit(start + ((startY - ev.clientY) * (scale.max - scale.min)) / travel);
      if (value === Number(knob.dataset.value)) return;
      turned = true;
      move(knob.dataset.k, value);
    };
    const onUp = () => {
      knob.removeEventListener('pointermove', onMove);
      knob.removeEventListener('pointerup', onUp);
      knob.removeEventListener('pointercancel', onUp);
      knob.removeEventListener('lostpointercapture', onUp);
      knob.classList.remove('turning');
      // 돌리지 않고 누르기만 했으면 단축키처럼 기다리던 세팅값을 건다.
      const { ready } = read(knob.dataset.k);
      if (!turned && ready) move(knob.dataset.k, ready);
    };
    knob.addEventListener('pointermove', onMove);
    knob.addEventListener('pointerup', onUp);
    knob.addEventListener('pointercancel', onUp);
    knob.addEventListener('lostpointercapture', onUp);   // 돌리는 중에 믹스의 배치가 바뀌어 노브가 옮겨지면(dj-play.js의 fitStack) 떼는 것이 여기로 오지 않는다
  };

  /** 누른 자리가 돌릴 노브. 폰에서는 노브가 손가락보다 작아 칸 어디를 끌어도 돈다(화살표 단추는 빼고). 그런 칸인지는 CSS의 touch-action이 정한다. */
  const knobAtPoint = (target) => {
    const cell = target.closest('.dj-knob-cell');
    if (!cell || target.closest('.dj-arrow')) return null;
    return target.closest('.dj-knob') ?? (getComputedStyle(cell).touchAction === 'none' ? cell.querySelector('.dj-knob') : null);
  };

  el.addEventListener('pointerdown', (event) => {
    const knob = event.button === 0 && knobAtPoint(event.target);
    if (knob) turnKnob(event, knob);
  });
  // 더블클릭하면 효과를 끈다(0).
  el.addEventListener('dblclick', (event) => {
    const knob = event.target.closest('.dj-knob');
    if (knob) move(knob.dataset.k, 0);
  });
  // 키보드: 위, 오른쪽은 올리고 아래, 왼쪽은 내린다. Shift를 누르면 10씩, Home은 끔(0)
  el.addEventListener('keydown', (event) => {
    const knob = event.target.closest('.dj-knob');
    if (!knob) return;
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (!dir && event.key !== 'Home') return;
    event.preventDefault();
    event.stopPropagation();
    move(knob.dataset.k, dir ? Number(knob.dataset.value) + dir * (event.shiftKey ? 10 : 2) : 0);
  });

  const byKey = Object.fromEntries(DJ_PARAMS.map(({ key, scale }) => [key, {
    min: scale.min,
    max: scale.max,
    value: () => scale.fit(read(key).value),
    ready: () => Boolean(read(key).ready),
    live,
    step: (dir) => step(key, dir),
    move: (value) => move(key, value),
  }]));

  return { draw, byKey };
};

/* ---------- 터치 패드와 레코드판 ---------- */

/**
 * 터치 패드(touchHtml). 누르는 동안만 필터와 고른 효과를 걸고, 떼면 누르기 전 값으로 돌린다.
 * 옆의 ON/OFF 단추는 고른 효과를 패드 한가운데 값(MIDDLE)으로 켜 두거나 끈다(0). 처음에는 꺼져 있다.
 * 단추는 따로 상태를 두지 않고 고른 효과가 지금 걸려 있는지(0보다 큰지)를 보인다. 노브나 그래프로 건 것도 켜짐으로 보인다.
 * @param {Element} el 덱. 퍼포먼스는 효과 고르기가 왼쪽 칸에 따로 있어 판 전체를 준다
 * @param {object} deck createKnobs와 같은 read, write. 퍼포먼스는 세팅값과 섞이지 않게 아래를 따로 준다(dj-settings.js).
 *   heard(key): 지금 들리는 값, flip(key, on, middle): 켜고 끄기,
 *   touch(key, value): 누르는 동안 움직이기(걸 수 없으면 false), untouch([[key, 누르기 전 값], …]): 떼기
 * @returns {{ draw: () => void }} draw는 ON/OFF 단추를 지금 값에 맞춘다. 노브와 함께 매 화면마다 부른다.
 */
export const bindTouch = (el, {
  read, write, heard = (key) => read(key).value, flip = (key, on, middle) => write(key, on ? middle : 0),
  touch = write, untouch = (values) => values.forEach(([key, value]) => write(key, value)),
}) => {
  const pad = el.querySelector('.deck-pad');
  const fx = el.querySelector('.deck-fx select');
  const onButton = el.querySelector('.deck-fx-on');
  const dot = pad.querySelector('.deck-dot');
  const showFx = () => { pad.querySelector('.deck-pad-fx').textContent = paramOf(fx.value).label; };
  const isOn = (key = fx.value) => heard(key) > 0;

  /**
   * ON/OFF 단추와 패드의 켜짐 표시를 지금 값에 맞춘다.
   * 켜져 있으면 손을 떼고 있어도 패드에 불빛 점이 효과가 걸린 자리(좌우는 Filter, 높이는 고른 효과 값)에 남는다.
   */
  const draw = () => {
    const on = isOn();
    if (onButton.getAttribute('aria-pressed') !== String(on)) {
      onButton.setAttribute('aria-pressed', String(on));
      onButton.textContent = on ? 'ON' : 'OFF';
      pad.classList.toggle('on', on);
    }
    if (!on || pad.classList.contains('held')) return;   // 누르는 동안은 손끝이 점을 옮긴다
    const left = `${(heard('filter') + 100) / 2}%`;
    const top = `${100 - heard(fx.value)}%`;
    if (dot.style.left !== left) dot.style.left = left;
    if (dot.style.top !== top) dot.style.top = top;
  };

  onButton.addEventListener('click', () => {
    flip(fx.value, !isOn(), MIDDLE);
    draw();
  });

  // 켜 둔 채로 효과를 바꾸면 앞의 효과는 끄고 새로 고른 효과를 켠다. 꺼져 있으면 이름만 바뀐다.
  let picked = fx.value;
  fx.addEventListener('change', () => {
    if (isOn(picked) && flip(picked, false, MIDDLE)) flip(fx.value, true, MIDDLE);
    picked = fx.value;
    showFx();
    draw();
  });
  freeSelect(fx);
  showFx();

  pad.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const key = fx.value;
    const before = ['filter', key].map((param) => [param, heard(param)]);
    const move = (ev) => {
      const { left, top, width, height } = pad.getBoundingClientRect();
      const x = clamp((ev.clientX - left) / width, 0, 1);
      const y = clamp((ev.clientY - top) / height, 0, 1);
      const filter = x * 200 - 100;
      dot.style.left = `${x * 100}%`;
      dot.style.top = `${y * 100}%`;
      return touch('filter', Math.abs(filter) < CENTER ? 0 : filter) && touch(key, (1 - y) * 100);
    };
    if (!move(event)) return;   // 지금은 효과를 걸 수 없다
    pad.setPointerCapture(event.pointerId);
    pad.classList.add('held');
    const end = () => {
      pad.removeEventListener('pointermove', move);
      pad.removeEventListener('pointerup', end);
      pad.removeEventListener('pointercancel', end);
      pad.classList.remove('held');
      untouch(before);
    };
    pad.addEventListener('pointermove', move);
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
  });

  return { draw };
};

/**
 * 레코드판(platterHtml)을 손으로 돌린다.
 * @param {Element} el 덱
 * @param {object} hand grab(): 잡았다(false면 잡지 못했다), turn(seconds): 판을 이만큼(초) 돌렸다, release(): 뗐다
 */
export const bindPlatter = (el, { grab, turn, release }) => {
  const platter = el.querySelector('.deck-platter');
  platter.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || grab() === false) return;
    event.preventDefault();
    platter.setPointerCapture(event.pointerId);
    platter.classList.add('held');
    const { left, top, width } = platter.getBoundingClientRect();
    const angle = (ev) => Math.atan2(ev.clientY - (top + width * 0.53), ev.clientX - (left + width * 0.47));
    let last = angle(event);
    const move = (ev) => {
      const now = angle(ev);
      let by = now - last;
      if (by > Math.PI) by -= 2 * Math.PI;
      if (by < -Math.PI) by += 2 * Math.PI;
      last = now;
      if (by) turn((by / (2 * Math.PI)) * TURN);
    };
    const end = () => {
      platter.removeEventListener('pointermove', move);
      platter.removeEventListener('pointerup', end);
      platter.removeEventListener('pointercancel', end);
      platter.classList.remove('held');
      release();
    };
    platter.addEventListener('pointermove', move);
    platter.addEventListener('pointerup', end);
    platter.addEventListener('pointercancel', end);
  });
};

/**
 * 파형 칸을 누르거나 끌어 자리를 옮긴다.
 * @param {object} hand go(ratio, done): 손이 있는 자리(0~1). done은 손을 뗐을 때만 true다.
 */
export const bindWave = (wave, go) => {
  wave.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    wave.setPointerCapture(event.pointerId);
    wave.classList.add('held');
    const { left, width } = wave.getBoundingClientRect();
    const ratio = (ev) => clamp((ev.clientX - left) / width, 0, 1);
    let last = ratio(event);
    const move = (ev) => {
      last = ratio(ev);
      go(last, false);
    };
    const end = () => {
      wave.removeEventListener('pointermove', move);
      wave.removeEventListener('pointerup', end);
      wave.removeEventListener('pointercancel', end);
      wave.classList.remove('held');
      go(last, true);
    };
    wave.addEventListener('pointermove', move);
    wave.addEventListener('pointerup', end);
    wave.addEventListener('pointercancel', end);
    go(last, false);
  });
};
