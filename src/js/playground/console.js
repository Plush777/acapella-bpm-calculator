// 맨 아래 콘솔. 트랙마다 플러그인 칸 2개, EQ 노브 3개, 팬 노브, 볼륨 페이더와 dB 눈금, 레벨 미터, M/S/R/Ø 버튼,
// 맨 아래 이름표를 두고 오른쪽 마스터 칸에 마스터와 메트로놈을 둔다. 두 칸 사이 경계(main.js)를 끌어 마스터 칸 폭을 바꾼다.

import { beatLampsHtml, drawBeatLamps } from './beat-lamp.js';
import { elementOf, fill } from './dom.js';
import { PLUGIN_TYPES, PLUGINS, plugText } from './plugins.js';
import { beatAt, busAudible, formatDb, formatPan, gainToDb, MAX_DB, MIN_DB } from './project.js';
import { createVu, vuHtml } from './vu.js';

const BANDS = [['low', 'LO'], ['mid', 'MID'], ['high', 'HI']];
const SCALE = [6, 0, -6, -12, -18, -24, -36, -60];      // 페이더 왼쪽 dB 눈금
const METER_SCALE = [-3, -9, -15, -21, -27, -33, -39];   // 미터 옆 파란 눈금: 0dB보다 몇 dB 아래인지
const scaleMark = (db, text) => `<span style="bottom:${meterLevel(db) * 100}%">${text}</span>`;
const METER_OFF = 0.16;         // 꺼진 LED에 비치는 제 색의 진하기
const LED = 4;                  // LED 한 칸(불 3px + 틈 1px). playground.css의 .vmeter::after, .hmeter::after와 같아야 한다.
const HOLD_MS = 1200;           // 가장 큰 값을 잠시 붙잡아 보여 준다.
const FALL_DB_PER_FRAME = 1.2;  // 미터가 내려오는 속도
const KNOB_TRAVEL = 150;        // 노브를 끝에서 끝까지 돌리는 데 드는 픽셀
const ANGLE = 135;              // 노브가 돌아가는 각도(가운데에서 양쪽으로)

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const formatEq = (db) => (db === 0 ? '0' : `${db > 0 ? '+' : ''}${db}`);

/*
 * 페이더 곡선. dB를 그대로 나누면 자주 쓰는 0dB 근처가 위에 몰리므로,
 * 소리 크기(배율)의 네제곱근을 써서 0dB 근처를 넓게 쓴다. 미터와 눈금도 같은 곡선을 쓴다.
 */
const MAX_GAIN = 10 ** (MAX_DB / 20);
const FLOOR = (10 ** (MIN_DB / 20) / MAX_GAIN) ** 0.25;

/**
 * 미터 피크(최대 레벨) 숫자의 툴팁. 콘솔과 트랙 헤더가 함께 쓴다.
 * 브라우저 툴팁은 정해진 폭에서 아무 데서나 줄을 바꾸므로, 뜻 단위로 줄을 직접 나눈다.
 */
export const PEAK_TITLE = [
  '미터 피크(Meter Peak)',
  '지금까지 가장 컸던 소리 크기(dB)입니다.',
  '',
  '0dB은 디지털 소리가 담을 수 있는 최대라서,',
  '0을 넘으면 소리가 찌그러졌다는 뜻으로',
  '빨갛게 바뀝니다.',
  '',
  '누르면 기록을 지우고 다시 잽니다.',
].join('\n');

/** dB를 높이 비율(0~1)로 */
export const meterLevel = (db) => {
  if (!(db > MIN_DB)) return 0;
  const x = (10 ** (db / 20) / MAX_GAIN) ** 0.25;
  return Math.max(0, Math.min(1, (x - FLOOR) / (1 - FLOOR)));
};

/** 높이 비율을 dB로. 0.1dB 단위로 맞춘다. */
const levelToDb = (level) => {
  if (level <= 0) return MIN_DB;
  const x = level * (1 - FLOOR) + FLOOR;
  return Math.max(MIN_DB, Math.min(MAX_DB, Math.round(200 * Math.log10(MAX_GAIN * x ** 4)) / 10));
};

const FADER_STEPS = 1000;
/** 페이더(0~1000) 값과 dB. 믹스의 페이더도 같은 곡선을 쓴다. */
export const faderValue = (db) => String(Math.round(meterLevel(db) * FADER_STEPS));
export const faderDb = (fader) => levelToDb(Number(fader.value) / FADER_STEPS);

/* ---------- 노브 ---------- */

// 노브 값은 화면 단위로 다룬다. 팬은 -100~100, 프로젝트에는 -1~1로 넣는다.
const toModel = (key, value) => (key === 'pan' ? value / 100 : value);
const toUi = (key, value) => (key === 'pan' ? Math.round(value * 100) : value);

const display = (key, value) => {
  if (key === 'volume') return formatDb(value);
  if (key === 'pan') return formatPan(value / 100);
  return plugText(key, value) ?? formatEq(value);
};

const polar = (r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [16 + r * Math.cos(a), 16 + r * Math.sin(a)];
};

const arc = (r, from, to) => {
  if (to - from < 0.5) return '';
  const [x1, y1] = polar(r, from);
  const [x2, y2] = polar(r, to);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/** 패널에 인쇄한 눈금. 양 끝과 가운데(큰 눈금), 그 사이(작은 눈금)로 나눈다. */
const tickPath = (angles) => angles.map((deg) => {
  const [x1, y1] = polar(15.2, deg);
  const [x2, y2] = polar(16.8, deg);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`;
}).join('');
const TICKS = tickPath([-ANGLE, 0, ANGLE]);
const TICKS_MINOR = tickPath([-4, -3, -2, -1, 1, 2, 3, 4].map((i) => (i * ANGLE) / 5));

/**
 * 노브 그림. 실제 믹서의 노브처럼 톱니가 있는 검은 몸통에 깎은 알루미늄 윗면을 얹은 모양이다.
 * 몸통과 윗면은 빛이 늘 위에서 비치도록 돌리지 않고 CSS(.knob::before, ::after)가 그린다. 여기서는 그 위에 얹을
 * 눈금, 가운데(0)에서 지금 값까지 빛나는 호, 값에 맞춰 돌아가는 톱니와 지시선을 그린다.
 * 디제잉 효과 노브(dj-deck.js)도 같은 모양을 쓴다. mark를 주면 그 값 자리에 눈금(세팅값)을 하나 더 긋는다.
 */
export const knobSvg = (value, min, max, mark = null) => {
  const angleOf = (v) => -ANGLE + ((v - min) / (max - min)) * 2 * ANGLE;
  const angle = angleOf(value);
  const zero = angleOf(Math.max(min, Math.min(max, 0)));
  const lit = arc(13.4, Math.min(zero, angle), Math.max(zero, angle));
  return `<svg viewBox="0 0 32 32" aria-hidden="true">
    <path class="k-tick" d="${TICKS}"/><path class="k-tick minor" d="${TICKS_MINOR}"/>
    <path class="k-track" d="${arc(13.4, -ANGLE, ANGLE)}"/>
    <path class="k-glow" d="${lit}"/><path class="k-value" d="${lit}"/>${
  mark === null ? '' : `<path class="k-mark" d="M16 4.6V0.4" transform="rotate(${angleOf(mark).toFixed(1)} 16 16)"/>`}
    <circle class="k-cap" cx="16" cy="16" r="11"/>
    <g transform="rotate(${angle.toFixed(1)} 16 16)">
      <circle class="k-grip" cx="16" cy="16" r="10.1" pathLength="60"/>
      <path class="k-ptr-cap" d="M16 13.5V8.6"/><path class="k-ptr" d="M16 8.2V5.4"/>
    </g>
  </svg>`;
};

/**
 * 값을 바꾸는 노브. 믹스의 EQ 노브(dj-deck.js)와 플러그인 창(plugin-window.js)도 함께 쓴다. reset은 더블클릭하면 돌아갈 값이다.
 * off면 모양만 보이는 꺼진 노브다. 포커스가 가지 않고, 누르거나 끌어도 CSS(.knob[aria-disabled])가 받지 않는다.
 */
export const knobHtml = ({ key, min, max, step, value, label, size, reset = 0, off = false }) =>
  `<div class="knob ${size}" role="slider" ${off ? 'aria-disabled="true"' : 'tabindex="0"'} aria-label="${label}"
    aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${display(key, value)}"
    data-k="${key}" data-min="${min}" data-max="${max}" data-step="${step}" data-value="${value}" data-default="${reset}">${knobSvg(value, min, max)}</div>`;

export const setKnob = (knob, value) => {
  const { min, max } = knob.dataset;
  knob.dataset.value = String(value);
  knob.innerHTML = knobSvg(value, Number(min), Number(max));
  knob.setAttribute('aria-valuenow', String(value));
  knob.setAttribute('aria-valuetext', display(knob.dataset.k, value));
};

/** 미터의 LED 색. 낮은 소리는 초록, -6dB부터 노랑, 0dB을 넘으면 빨강이다. 레벨 자리마다 색이 정해져 있다. */
const ledColors = (ctx, x, y) => {
  const gradient = ctx.createLinearGradient(0, y, x, 0);
  gradient.addColorStop(0, '#2fae3f');
  gradient.addColorStop(meterLevel(-18), '#46d052');
  gradient.addColorStop(meterLevel(-6), '#e3d33b');
  gradient.addColorStop(meterLevel(-0.5), '#e8a23a');
  gradient.addColorStop(meterLevel(0), '#ec3d32');
  return gradient;
};

/**
 * 가로 레벨 미터. 컨트롤 바의 마스터 미터와 트랙 헤더 미터가 함께 쓴다.
 * 위아래 두 줄이 왼쪽과 오른쪽 채널이고, 흰 세로 선이 미터 피크다(0을 넘으면 빨갛다).
 * 여기서는 켜진 LED와 꺼진 LED의 색만 칠한다. LED를 칸으로 나누는 틈은 CSS(.hmeter::after, .tmeter::after)가 얹는다.
 */
export const drawLevelBar = (canvas, state) => {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const row = (height - 1) / 2;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = ledColors(ctx, width, 0);
  ctx.globalAlpha = METER_OFF;
  [0, 1].forEach((c) => ctx.fillRect(0, c * (row + 1), width, row));
  ctx.globalAlpha = 1;
  if (!state) return;
  state.shown.forEach((db, c) => ctx.fillRect(0, c * (row + 1), meterLevel(db) * width, row));
  ctx.fillStyle = state.peak > 0 ? '#ff5a4f' : '#f2f2f2';
  if (state.peak > MIN_DB) ctx.fillRect(Math.floor((meterLevel(state.peak) * (width - 1)) / LED) * LED, 0, LED, height);
};

// LED 한 칸이 캔버스에서 차지하는 높이. 캔버스는 화면에 놓인 높이에 맞춰 조금 줄어들므로,
// 매 화면마다 재지 않게 처음 보일 때 한 번 재어 둔다.
const leds = new WeakMap();
const ledHeight = (canvas) => {
  if (!leds.has(canvas) && canvas.clientHeight) leds.set(canvas, (LED * canvas.height) / canvas.clientHeight);
  return leds.get(canvas) || LED;
};

/** 세로 레벨 미터. 콘솔의 스트립과 믹스의 믹서가 함께 쓴다. */
export const drawVertical = (canvas, state) => {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const bar = (width - 1) / 2;
  const led = ledHeight(canvas);
  // 꺼진 LED에도 제 색이 희미하게 비친다. 칸 사이 틈과 윤기는 CSS(.vmeter::after)가 얹는다.
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = ledColors(ctx, 0, height);
  ctx.globalAlpha = METER_OFF;
  [0, 1].forEach((c) => ctx.fillRect(c * (bar + 1), 0, bar, height));
  ctx.globalAlpha = 1;
  state.shown.forEach((db, c) => {
    const h = Math.round((meterLevel(db) * height) / led) * led;   // LED는 한 칸씩 켜진다.
    ctx.fillRect(c * (bar + 1), height - h, bar, h);
  });

  if (state.peak > MIN_DB) {
    ctx.fillStyle = state.peak > 0 ? '#ff4a3d' : '#e9e9e9';
    const at = Math.floor((meterLevel(state.peak) * (height - 1)) / led);   // 미터 피크가 있는 LED 한 칸
    ctx.fillRect(0, height - (at + 1) * led, width, led);
  }
};

/* ---------- 채널 스트립 ---------- */

/** 볼륨 페이더, 눈금, 미터. 볼륨 값과 최대 레벨은 페이더 아래에 둔다. */
const faderHtml = (name, volume) => `
  <div class="fader-area">
    <div class="db-scale" aria-hidden="true">
      ${SCALE.map((db) => scaleMark(db, db === MIN_DB ? '∞' : Math.abs(db))).join('')}
    </div>
    <div class="fader-slot">
      <input class="fader" type="range" min="0" max="${FADER_STEPS}" step="1" value="${faderValue(volume)}"
        data-k="volume" data-default="0" aria-label="${name} 볼륨">
    </div>
    <div class="meter-scale" aria-hidden="true">
      ${METER_SCALE.map((db) => scaleMark(db, -db)).join('')}
    </div>
    <span class="vmeter" aria-hidden="true"><canvas width="13" height="160"></canvas></span>
  </div>
  <div class="readouts">
    <output class="db" data-out="volume" title="볼륨">${formatDb(volume)}</output>
    <output class="peak" title="${PEAK_TITLE}">-∞</output>
  </div>`;

/** 팬 노브. pan은 -1~1이다. 마스터와 메트로놈은 팬을 쓰지 않아 가운데에 둔 꺼진 노브(off)를 놓는다. */
const panHtml = (name, pan = 0, off = false) => `
  <div class="slot-label">PAN</div>
  <div class="pan-cell" title="${off ? `${name}에는 팬을 쓰지 않습니다. 좌우 위치는 트랙마다 정합니다.` : '소리의 좌우 위치 (L100–C–R100)'}">
    ${knobHtml({ key: 'pan', min: -100, max: 100, step: 1, value: toUi('pan', pan), label: `${name} 팬`, size: 'md', off })}
    <output class="pan-out" data-out="pan">${formatPan(pan)}</output>
  </div>`;

const button = (act, text, on, title) =>
  `<button type="button" class="msr ${act}" data-act="${act}" aria-pressed="${on}" title="${title}">${text}</button>`;

/**
 * 플러그인 칸. 플러그인 종류만큼 칸이 있고, 넣은 것부터 소리가 지나는 순서대로 채운다. 넣은 칸은 전원 불과 이름(누르면 창이 뜬다)이고,
 * 빈 칸 가운데 첫 칸은 넣을 플러그인을 고르는 단추다. 마스터와 메트로놈에는 플러그인을 넣지 않으므로 그 단추를 꺼 둔다(off).
 */
const plugSlotsHtml = (name, plugins, off = false) => {
  const rows = plugins.map(({ type, on }) => {
    const { label } = PLUGINS[type];
    return `<div class="plug-slot" data-plug="${type}">
      <button type="button" class="plug-lamp" data-plug-act="power" aria-pressed="${on}" title="${label} ${on ? '끄기' : '켜기'}" aria-label="${name} ${label} 켜기"></button>
      <button type="button" class="plug-open" data-plug-act="open" title="${label} 창 열기" aria-label="${name} ${label} 창 열기">${label}</button>
    </div>`;
  });
  if (rows.length < PLUGIN_TYPES.length) {
    rows.push(`<button type="button" class="plug-slot plug-add" data-plug-act="menu" title="${off ? `${name}에는 플러그인을 넣지 않습니다.` : '이 트랙에 플러그인 넣기'}" aria-label="${name}에 플러그인 넣기" aria-haspopup="menu"${off ? ' disabled' : ''}>+ 플러그인</button>`);
  }
  while (rows.length < PLUGIN_TYPES.length) rows.push('<span class="plug-slot" aria-hidden="true"></span>');
  return `<div class="plug-slots">${rows.join('')}</div>`;
};

/** EQ 노브 셋(LO, MID, HI) 한 줄 */
const eqRowHtml = (name, eq) => `<div class="slot-label">EQ</div>
    <div class="eq" title="3밴드 EQ (±12dB)">${BANDS.map(([band, label]) => `<div class="knob-cell">
      ${knobHtml({ key: `eq.${band}`, min: -12, max: 12, step: 0.5, value: eq[band], label: `${name} EQ ${label}`, size: 'sm' })}
      <span class="knob-lab">${label}</span></div>`).join('')}</div>`;

/** 세로 미터와 미터 피크 숫자를 지금 소리 크기(createHolds의 값)로 그린다. 아직 잰 것이 없으면 빈 미터다. */
const drawStripMeter = (strip, state) => {
  drawVertical(strip.querySelector('.vmeter canvas'), state ?? { shown: [], peak: MIN_DB });
  const out = strip.querySelector('.peak');
  const text = formatDb(state?.max ?? MIN_DB);
  if (out.textContent !== text) out.textContent = text;
  out.classList.toggle('over', Boolean(state?.over));
};

const stripHtml = (track, i) => {
  const name = escape(track.name);

  return `<div class="strip" data-id="${escape(track.id)}" style="--c:${escape(track.color)}">
    ${plugSlotsHtml(name, track.plugins)}
    ${eqRowHtml(name, track.eq)}
    ${panHtml(name, track.pan)}
    ${faderHtml(name, track.volume)}
    <div class="strip-btns">
      ${button('mute', 'M', track.mute, '뮤트')}${button('solo', 'S', track.solo, '솔로')}
      ${button('phase', 'Ø', track.phase, '위상 반전')}
    </div>
    <div class="strip-name" title="${name}"><span class="strip-num">${i + 1}</span>${name}</div>
  </div>`;
};

/*
 * 마스터, 메트로놈 칸의 플러그인 칸과 팬은 트랙 칸과 모양을 맞추려고 놓은 것이고 꺼져 있다. EQ 자리에는 마스터는 VU 미터를,
 * 메트로놈은 박자 램프를 놓아 페이더 길이와 높이를 트랙 칸과 같게 한다. 눕힌 폰에서는 꺼진 칸을 빼고 그 자리까지 미터와 램프가 쓴다(CSS).
 */
const busTopHtml = (name, panel) => `${plugSlotsHtml(name, [], true)}
    ${panHtml(name, 0, true)}
    ${panel}`;

const masterHtml = (master) => `<div class="strip master" data-id="master">
    ${busTopHtml('마스터', vuHtml())}
    ${faderHtml('마스터', master.volume)}
    <div class="strip-btns">
      ${button('mute', 'M', !!master.mute, '마스터 뮤트')}${button('solo', 'S', !!master.solo, '마스터 솔로 (메트로놈을 끕니다)')}
    </div>
    <div class="strip-name">마스터</div>
  </div>`;

/** 메트로놈 칸. M은 메트로놈 끄기(컨트롤 바의 메트로놈 단추와 같은 값), S는 마스터를 끄고 메트로놈만 듣기다. */
const metronomeHtml = (bus, on, beatsPerBar) => `<div class="strip master strip-metro" data-id="metronome">
    ${busTopHtml('메트로놈', beatLampsHtml(beatsPerBar))}
    ${faderHtml('메트로놈', bus.volume)}
    <div class="strip-btns">
      ${button('mute', 'M', !on, '메트로놈 끄기')}${button('solo', 'S', !!bus.solo, '메트로놈 솔로 (마스터를 끕니다)')}
    </div>
    <div class="strip-name">메트로놈</div>
  </div>`;

/* ---------- 노브와 페이더 다루기 ---------- */

/**
 * root 안의 노브(.knob)와 페이더(.fader)를 끌기, 방향키, 더블클릭으로 다룬다. 콘솔과 믹스의 믹서가 함께 쓴다.
 * @param {(el: Element, value: number, final: boolean) => void} change 값이 바뀔 때. value는 화면 단위, final은 손을 뗐을 때 true
 */
export const bindMixControls = (root, change) => {
  /* ----- 페이더 (기본 입력 칸) ----- */

  root.addEventListener('input', ({ target }) => {
    if (target.classList.contains('fader')) change(target, faderDb(target), false);
  });

  root.addEventListener('change', ({ target }) => {
    if (target.classList.contains('fader')) change(target, faderDb(target), true);
  });

  /* ----- 노브: 위아래로 끌어 돌린다 ----- */

  const quantize = (knob, value) => {
    const { min, max, step } = knob.dataset;
    const snapped = Math.round(value / Number(step)) * Number(step);
    return Math.max(Number(min), Math.min(Number(max), Number(snapped.toFixed(3))));
  };

  const turnKnob = (event, knob) => {
    event.preventDefault();
    knob.focus();
    knob.setPointerCapture(event.pointerId);
    knob.classList.add('turning');
    const startY = event.clientY;
    const start = Number(knob.dataset.value);
    const span = Number(knob.dataset.max) - Number(knob.dataset.min);
    let moved = false;

    const onMove = (ev) => {
      const travel = ev.shiftKey ? KNOB_TRAVEL * 4 : KNOB_TRAVEL;
      const value = quantize(knob, start + ((startY - ev.clientY) * span) / travel);
      if (value === Number(knob.dataset.value)) return;
      moved = true;
      setKnob(knob, value);
      change(knob, value, false);
    };
    const onUp = () => {
      knob.removeEventListener('pointermove', onMove);
      knob.removeEventListener('pointerup', onUp);
      knob.removeEventListener('pointercancel', onUp);
      knob.classList.remove('turning');
      if (moved) change(knob, Number(knob.dataset.value), true);
    };
    knob.addEventListener('pointermove', onMove);
    knob.addEventListener('pointerup', onUp);
    knob.addEventListener('pointercancel', onUp);
  };

  root.addEventListener('keydown', (event) => {
    const knob = event.target.closest('.knob');
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (!knob || !dir || event.ctrlKey || event.metaKey || event.altKey) return;   // Ctrl+← →는 트랙 화면의 확대, 축소다
    event.preventDefault();
    const step = Number(knob.dataset.step) * (event.shiftKey ? 10 : 1);
    const value = quantize(knob, Number(knob.dataset.value) + dir * step);
    setKnob(knob, value);
    change(knob, value, true);
  });

  // 더블클릭하면 처음 값으로. 콘솔은 모두 0이고, 플러그인 노브는 저마다 다르다.
  root.addEventListener('dblclick', (event) => {
    const el = event.target.closest('.knob, .fader');
    if (!el) return;
    const value = Number(el.dataset.default);
    if (el.classList.contains('knob')) setKnob(el, value);
    else el.value = faderValue(value);
    change(el, value, true);
  });

  root.addEventListener('pointerdown', (event) => {
    const knob = event.target.closest('.knob');
    if (knob) turnKnob(event, knob);
  });
};

/* ---------- 콘솔 ---------- */

/**
 * 왼쪽, 오른쪽 소리 크기(배율)를 받아 dB로 바꾸고, 미터가 떨어지는 빠르기와 붙잡아 둘 피크를 정한다.
 * 콘솔과 믹스의 미터가 함께 쓴다. id마다 따로 기억한다.
 */
export const createHolds = () => {
  const holds = new Map();
  const hold = (id, peaks) => {
    const now = performance.now();
    const state = holds.get(id) || { shown: [MIN_DB, MIN_DB], peak: MIN_DB, peakAt: 0, over: false, max: MIN_DB };
    state.shown = peaks.map((gain, c) => Math.max(gainToDb(gain), state.shown[c] - FALL_DB_PER_FRAME, MIN_DB));
    const top = Math.max(...peaks.map(gainToDb));
    if (top >= state.peak || now - state.peakAt > HOLD_MS) {
      state.peak = Math.max(top, MIN_DB);
      state.peakAt = now;
    }
    state.max = Math.max(state.max ?? MIN_DB, top);
    if (top > 0) state.over = true;
    holds.set(id, state);
    return state;
  };
  return { hold, get: (id) => holds.get(id) };
};

export const createConsole = ({ root, getProject, actions }) => {
  const { hold, get: levelOf } = createHolds();   // levelOf: 칸 하나(트랙 id, 'master', 'metronome')의 지금 소리 크기와 미터 피크
  const moveVu = createVu();

  const looks = new WeakMap();   // 채널 스트립 → 그것을 만든 HTML. 노브나 페이더를 움직여 모습이 달라지면 지운다.

  /**
   * pane의 채널 스트립들을 htmls에 맞춘다. 그대로인 것은 두고 바뀐 것만 새로 만든다.
   * 클립을 고칠 때도 콘솔을 함께 그리는데, 스트립마다 노브와 눈금이 많아 모두 새로 만들면 트랙이 많을 때 화면이 멈칫한다.
   */
  const showStrips = (pane, htmls) => {
    const old = [...pane.children];
    fill(pane, htmls.map((html, i) => {
      if (old[i] && looks.get(old[i]) === html) return old[i];
      const strip = elementOf(html);
      looks.set(strip, html);
      return strip;
    }));
  };

  const render = () => {
    const project = getProject();
    // 두 칸과 그 사이 경계는 playground.html에 있다. 경계에 붙은 끌기 처리가 사라지지 않게 칸 안만 바꾼다.
    showStrips(root.querySelector('.strip-list'), project.tracks.map(stripHtml));
    showStrips(root.querySelector('.bus-pane'), [
      masterHtml(project.master),
      metronomeHtml(project.metronomeBus ?? { volume: 0 }, project.metronome, project.beatsPerBar),
    ]);
  };

  const stripOf = (el) => el.closest('.strip');

  const showValue = (strip, key, value) => {
    const out = strip.querySelector(`[data-out="${key}"]`);
    if (out) out.textContent = display(key, value);
  };

  /** 노브나 페이더 값을 바꾼다. value는 화면 단위다. */
  const change = (el, value, final) => {
    const strip = stripOf(el);
    const { k: key } = el.dataset;
    looks.delete(strip);
    showValue(strip, key, value);
    actions.mix(strip.dataset.id, key, toModel(key, value), final);
  };

  bindMixControls(root, change);

  root.addEventListener('pointerdown', (event) => {
    // 미터나 미터 피크를 누르면 넘침 표시를 지운다.
    if (event.target.closest('.vmeter, .peak')) clearPeak(stripOf(event.target).dataset.id);
  });

  root.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-act]');
    if (btn) actions.toggleTrack(stripOf(btn).dataset.id, btn.dataset.act);
  });

  /* ----- 플러그인 칸 ----- */

  root.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-plug-act]');
    if (!btn) return;
    const { id } = stripOf(btn).dataset;
    const type = btn.parentElement.dataset.plug;
    if (btn.dataset.plugAct === 'power') actions.togglePlugin(id, type);
    else if (btn.dataset.plugAct === 'open') actions.openPlugin(id, type);
    else {
      const { left, bottom } = btn.getBoundingClientRect();
      actions.pluginMenu(id, null, left, bottom + 2);
    }
  });

  // 넣은 플러그인을 오른쪽 클릭하면 열기, 끄기, 빼기 메뉴가 뜬다.
  root.addEventListener('contextmenu', (event) => {
    const slot = event.target.closest('[data-plug]');
    if (slot) actions.pluginMenu(stripOf(slot).dataset.id, slot.dataset.plug, event.clientX, event.clientY);
  });

  /** 플러그인 창을 여는 단추. 없으면 null */
  const slotOf = (id, type) => root.querySelector(`.strip[data-id="${id}"] [data-plug="${type}"] .plug-open`);

  /* ---------- 레벨 미터 ---------- */

  /** 미터 피크(지금까지 가장 컸던 값)와 넘침 표시를 지운다. 콘솔과 트랙 헤더의 숫자가 함께 지워진다. */
  const clearPeak = (id) => {
    const state = levelOf(id);
    if (state) {
      state.over = false;
      state.max = MIN_DB;
    }
  };

  /** @param {{ master: number[], masterAverage: number, metronome: number[], tracks: Map<string, number[]> } | null} levels */
  const drawMeters = (levels) => {
    moveVu(root.querySelector('.vu'), levels?.masterAverage ?? 0);
    root.querySelectorAll('.strip').forEach((strip) => {
      const { id } = strip.dataset;
      const peaks = (id === 'master' || id === 'metronome' ? levels?.[id] : levels?.tracks.get(id)) || [0, 0];
      drawStripMeter(strip, hold(id, peaks));
    });
  };

  /**
   * 메트로놈 칸의 박자 램프. position은 재생 위치(초)이고, 멈춰 있으면 null이다.
   * 소리 엔진과 같은 기준(busAudible)으로 메트로놈이 꺼져 있으면(M, 마스터 솔로) 램프도 끈다.
   */
  const drawBeat = (position) => {
    const project = getProject();
    const on = position !== null && busAudible(project, 'metronome');
    drawBeatLamps(root.querySelector('.beat-panel'), on ? beatAt(project, position) : null);
  };

  return { render, drawMeters, drawBeat, levelOf, clearPeak, slotOf };
};
