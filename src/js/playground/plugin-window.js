// 플러그인 창. 콘솔의 플러그인 칸을 누르면 뜨는, 노브가 있는 작은 창이다. 한 번에 하나만 뜬다.
// 들으면서 돌리는 창이라 뒤쪽을 막지 않는다. 재생(Space), 실행 취소 같은 단축키와 콘솔을 그대로 쓰고, 창은 제목 줄을 끌어 옮긴다.
// 위쪽 그림은 지금 노브 값이면 소리가 어떻게 바뀌는지 보여 준다. Bass 부스터는 높이마다 키우는 크기와 더하는 배음,
// 디스토션은 부드러운 물결(사인파)이 찌그러진 모양이다.

import { bindMixControls, knobHtml, setKnob } from './console.js';
import { distortionShape, PLUG } from './plugin-fx.js';
import { pluginOf, PLUGINS, toneHz } from './plugins.js';
import { clamp, dbToGain, trackOf } from './project.js';

const EDGE = 8;           // 창을 화면 끝에서 이만큼은 띄운다(px).
const ABOVE = 46;         // 콘솔의 플러그인 칸에서 창 아래까지(콘솔 이름 바 28px과 조금 더)
const WIDTH = 320;        // 그림의 크기(playground.html의 viewBox)
const HEIGHT = 100;

const pathOf = (points) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;

/* ---------- Bass 부스터의 그림 ---------- */

const LOW_HZ = 20;        // 왼쪽 끝과
const HIGH_HZ = 1000;     // 오른쪽 끝의 높이
const ZERO = 62;          // 0dB의 자리
const PER_DB = 3;         // 1dB의 높이
const xOf = (hz) => (WIDTH * Math.log(hz / LOW_HZ)) / Math.log(HIGH_HZ / LOW_HZ);
const hzAt = (x) => LOW_HZ * (HIGH_HZ / LOW_HZ) ** (x / WIDTH);

/** 고른 높이 둘레를 키우는 크기(dB). 처리기의 bell 필터와 같은 모양이다. */
const boostAt = (hz, { amount, freq }) => {
  const lift = dbToGain(amount / 2);
  const w = hz / freq;
  const flat = (1 - w * w) ** 2;
  const width = w / PLUG.bass.q;
  return 10 * Math.log10((flat + (width * lift) ** 2) / (flat + (width / lift) ** 2));
};

const bassGraph = (params) => {
  const { second, third, fourth } = PLUG.bass;
  const curve = Array.from({ length: WIDTH / 4 + 1 }, (_, i) => [i * 4, ZERO - PER_DB * (boostAt(hzAt(i * 4), params) + params.output)]);
  const bars = [second, third, fourth].map((size, i) => {
    const x = xOf(params.freq * (i + 2)).toFixed(1);
    return `<path class="plug-harmonic" d="M${x} ${HEIGHT}V${(HEIGHT - 0.7 * params.harmonics * size).toFixed(1)}"/>`;
  });
  return `<path class="plug-grid" d="M0 ${ZERO}H${WIDTH}M0 ${ZERO - 12 * PER_DB}H${WIDTH}${[50, 100, 200, 500].map((hz) => `M${xOf(hz).toFixed(1)} 0V${HEIGHT}`).join('')}"/>
    <text class="plug-mark" x="4" y="${ZERO + 10}">0dB</text><text class="plug-mark" x="4" y="${ZERO - 12 * PER_DB - 3}">+12</text>
    ${[50, 100, 200, 500].map((hz) => `<text class="plug-mark" x="${(xOf(hz) + 3).toFixed(1)}" y="${HEIGHT - 4}">${hz}Hz</text>`).join('')}
    ${bars.join('')}
    <path class="plug-fill" d="${pathOf(curve)}V${ZERO}H0Z"/><path class="plug-line" d="${pathOf(curve)}"/>`;
};

/* ---------- 디스토션의 그림 ---------- */

const STEPS = 128;        // 물결 하나를 나누는 수
const WAVES = 1.5;        // 보여 줄 물결 수
const WAVE_HZ = 500;      // 이 높이의 소리로 보고 톤이 깎는 만큼 모서리를 둥글린다.
const SIZE = 0.7;         // 들어가는 물결의 크기
const UNIT = 46;          // 크기 1의 높이

/** 톤이 높은 소리를 깎은 물결. 앞에서 뒤로, 뒤에서 앞으로 한 번씩 걸러 물결이 옆으로 밀리지 않게 한다. */
const smooth = (wave, hz) => {
  const step = 1 - Math.exp((-2 * Math.PI * hz) / (WAVE_HZ * STEPS));
  const run = (list) => {
    let level = 0;
    return [...list, ...list].map((x) => { level += step * (x - level); return level; }).slice(STEPS);
  };
  return run(run(wave).reverse()).reverse();
};

const distortionGraph = ({ drive, tone, mix, output, mode }) => {
  const { gain, bend, back } = distortionShape(drive / 100, mode === 'hard');
  const sine = Array.from({ length: STEPS }, (_, i) => SIZE * Math.sin((2 * Math.PI * i) / STEPS));
  const bent = smooth(sine.map((x) => bend(x * gain) * back), toneHz(tone));
  const middle = bent.reduce((sum, x) => sum + x, 0) / STEPS;   // 처리기처럼 한쪽으로 쏠린 만큼을 뺀다.
  const level = dbToGain(output);
  const wet = mix / 100;
  const draw = (valueAt) => pathOf(Array.from({ length: STEPS * WAVES + 1 }, (_, i) => (
    [(i * WIDTH) / (STEPS * WAVES), HEIGHT / 2 - UNIT * valueAt(i % STEPS)])));
  return `<path class="plug-grid" d="M0 ${HEIGHT / 2}H${WIDTH}"/>
    <path class="plug-dry" d="${draw((i) => sine[i])}"/>
    <path class="plug-line" d="${draw((i) => level * (sine[i] + wet * (bent[i] - middle - sine[i])))}"/>`;
};

const GRAPHS = { bass: bassGraph, distortion: distortionGraph };

/* ---------- 창 ---------- */

/**
 * @param {HTMLDialogElement} dialog
 * @param {object} options
 * @param {(trackId: string, type: string) => Element | null} options.slotOf 콘솔에서 이 플러그인을 여는 단추. 창을 그 위에 띄우고, 닫으면 포커스를 돌려준다.
 * @param {HTMLElement} options.menubar 맨 위 메뉴 줄
 */
export const createPluginWindow = (dialog, { getProject, actions, slotOf, menubar }) => {
  const partOf = (name) => dialog.querySelector(`.plug-${name}`);
  const bar = dialog.querySelector('.win-titlebar');
  let shown = null;   // 보이는 플러그인 { trackId, type }
  let place = null;   // 창을 놓은 자리 { left, bottom }. 닫았다 열어도 그 자리에 뜬다. 종류마다 높이가 달라도 아래(콘솔)를 가리지 않게 아래쪽을 기억한다.

  const isOpen = () => dialog.open;

  const close = () => {
    if (!dialog.open) return;
    const inside = dialog.contains(document.activeElement);
    const slot = slotOf(shown.trackId, shown.type);
    dialog.close();
    if (inside) slot?.focus({ preventScroll: true });
  };

  /** 놓은 자리에 두되 화면 밖으로 나가거나 메뉴 줄 밑으로 들어가지 않게 한다. 제목 줄이 가려지면 닫거나 옮길 수 없다. */
  const put = () => {
    const { offsetWidth, offsetHeight } = dialog;
    const top = menubar.getBoundingClientRect().bottom + EDGE;
    dialog.style.left = `${clamp(place.left, EDGE, Math.max(EDGE, window.innerWidth - offsetWidth - EDGE))}px`;
    dialog.style.top = `${clamp(place.bottom - offsetHeight, top, Math.max(top, window.innerHeight - offsetHeight - EDGE))}px`;
  };

  /** 플러그인 종류에 맞게 노브와 단추를 놓는다. 값은 render가 채운다. */
  const build = () => {
    const { knobs, modes } = PLUGINS[shown.type];
    partOf('knobs').innerHTML = knobs.map(({ key, label, min, max, step, value, title }) => `<div class="plug-cell" title="${title}">
        <span class="plug-label">${label}</span>
        ${knobHtml({ key: `${shown.type}.${key}`, min, max, step, value, label, size: 'md', reset: value })}
        <output class="plug-value"></output></div>`).join('');
    partOf('modes').hidden = !modes.length;
    partOf('modes').innerHTML = modes.map(({ key, label, title }) => (
      `<button type="button" class="cbtn" data-mode="${key}" title="${title}">${label}</button>`)).join('');
  };

  /** 지금 값으로 다시 그린다. 실행 취소나 탭 바꾸기로 그 플러그인이 없어졌으면 닫는다. */
  const render = () => {
    if (!dialog.open) return;
    const track = trackOf(getProject(), shown.trackId);
    const plugin = pluginOf(track, shown.type);
    if (!plugin) {
      close();
      return;
    }
    const { type, on, params } = plugin;
    const { label, knobs } = PLUGINS[type];
    dialog.style.setProperty('--c', track.color);
    dialog.classList.toggle('off', !on);
    partOf('name').textContent = label;
    partOf('track').textContent = track.name;
    const power = partOf('power');
    power.setAttribute('aria-pressed', String(on));
    power.title = `${label} ${on ? '끄기' : '켜기'}`;
    power.setAttribute('aria-label', power.title);
    partOf('graph').innerHTML = GRAPHS[type](params);
    dialog.querySelectorAll('.plug-cell').forEach((cell, i) => {
      const value = params[knobs[i].key];
      const knob = cell.querySelector('.knob');
      if (Number(knob.dataset.value) !== value) setKnob(knob, value);
      cell.querySelector('.plug-value').textContent = knobs[i].text(value);
    });
    dialog.querySelectorAll('[data-mode]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === params.mode));
    });
    // 플러그인이 둘이면 소리가 지나는 순서를 보여 주고 바꿀 수 있게 한다.
    const two = track.plugins.length > 1;
    partOf('order').textContent = two ? track.plugins.map((p) => PLUGINS[p.type].label).join(' → ') : '';
    dialog.querySelector('[data-act="flip"]').hidden = !two;
  };

  /** 트랙에 넣은 플러그인의 창을 연다. 이미 떠 있으면 그 자리에서 내용만 바꾼다. */
  const open = (trackId, type) => {
    shown = { trackId, type };
    build();
    if (!dialog.open) dialog.show();
    render();
    if (!place) {
      // 처음에는 콘솔 바로 위에, 누른 플러그인 칸에 맞춰 띄운다. 콘솔이 숨어 있으면 화면 가운데다.
      const slot = slotOf(trackId, type)?.getBoundingClientRect();
      place = slot?.height
        ? { left: slot.left, bottom: slot.top - ABOVE }
        : { left: (window.innerWidth - dialog.offsetWidth) / 2, bottom: (window.innerHeight + dialog.offsetHeight) / 2 };
    }
    put();
    dialog.querySelector('.knob').focus({ preventScroll: true });
  };

  bindMixControls(dialog, (knob, value, final) => {
    actions.turnPlugin(shown.trackId, shown.type, knob.dataset.k.split('.')[1], value, final);
    render();
  });

  dialog.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !shown) return;
    const { trackId, type } = shown;
    const { act, mode } = button.dataset;
    if (act === 'close') close();
    else if (act === 'power') actions.togglePlugin(trackId, type);
    else if (act === 'flip') actions.flipPlugins(trackId);
    else if (act === 'remove') actions.removePlugin(trackId, type);
    else if (mode) actions.turnPlugin(trackId, type, 'mode', mode, true);
    if (mode) render();
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    // 창을 만지다 누른 Delete가 뒤에서 고른 클립을 지우지 않게 한다.
    if (event.key === 'Delete' || event.key === 'Backspace') event.stopPropagation();
  });

  // 제목 줄을 끌어 창을 옮긴다.
  bar.addEventListener('pointerdown', (event) => {
    if (event.button || event.target.closest('button')) return;
    const { left, bottom } = dialog.getBoundingClientRect();
    const [x, y] = [event.clientX - left, event.clientY - bottom];
    bar.setPointerCapture(event.pointerId);
    const onMove = (ev) => {
      place = { left: ev.clientX - x, bottom: ev.clientY - y };
      put();
    };
    bar.addEventListener('pointermove', onMove);
    bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', onMove), { once: true });
  });
  window.addEventListener('resize', () => { if (dialog.open) put(); });

  return { open, close, render, isOpen };
};
