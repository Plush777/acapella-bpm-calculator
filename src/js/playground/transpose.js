// 피치 조절 창. 고른 클립의 음을 반음 단위로 올리거나 내린다. 길이는 그대로다.
//
//   Cakewalk의 Transpose처럼 넣은 숫자만큼 지금 피치에 더한다. +3이면 반음 3개 올라가고, 이미 +2인 클립은 +5가 된다.
//   여러 클립을 골랐으면 클립마다 그만큼 옮긴다. 클립 피치는 원래 음에서 -12 ~ +12반음(한 옥타브)까지라 넘으면 끝 값에서 멈춘다.
//   숫자 칸에 바로 넣거나 막대를 끌어 정한다. 창을 열면 +1(반음 하나 올리기)이 놓여 있다.
//   위쪽에 지금 키와 바꾼 키를 카드 두 장(before → after)으로 나란히 보이고, 화살표 아래에 옮기는 양을 적는다.
//
//   const result = await dialog.open({ pitch, pitches, key, keyFrom })
//     pitch: 마지막에 고른 클립의 지금 피치(반음), pitches: 고른 클립 모두의 지금 피치,
//     key: 원본 키(모르면 null), keyFrom: 원본 키를 어디서 얻었는지
//   result: { amount: 더할 반음, key: 고른 원본 키(모름이면 null), keyChanged } 또는 취소하면 null

import { ALL_KEYS, camelotOf, KEY_FROM, keyLabel, keyName, keyValue, parseKeyValue, shiftKey } from './key.js';
import { clamp, MAX_PITCH, MIN_PITCH, pitchText } from './project.js';

/** @param {HTMLDialogElement} dialog */
export const createTranspose = (dialog) => {
  const form = dialog.querySelector('#tp-form');
  const rangeEl = dialog.querySelector('#tp-range');
  const amountEl = dialog.querySelector('#tp-amount');
  const changeEl = dialog.querySelector('#tp-change');
  const beforeCodeEl = dialog.querySelector('#tp-before-code');
  const beforeNameEl = dialog.querySelector('#tp-before-name');
  const afterEl = dialog.querySelector('#tp-after');
  const codeEl = dialog.querySelector('#tp-key-code');
  const nameEl = dialog.querySelector('#tp-key-name');
  const sourceEl = dialog.querySelector('#tp-source');
  const fromEl = dialog.querySelector('#tp-from');
  const afterFromEl = dialog.querySelector('#tp-after-from');
  const noteEl = dialog.querySelector('#tp-note');
  let settle = null;
  let current = 0;         // 마지막에 고른 클립의 지금 피치. 카드 두 장은 이 클립으로 보인다.
  let pitches = [0];       // 고른 클립 모두의 지금 피치. 끝 값을 넘는 클립이 있는지 본다.
  let openedKey = null;    // 창을 열 때의 원본 키 값(select 값). 바꿨는지 보려고 둔다.
  let openedFrom = '';

  // 원본 키 목록: 모름 + 카멜롯 순서 24키
  sourceEl.innerHTML = `<option value="">모름</option>${ALL_KEYS
    .map((key) => `<option value="${keyValue(key)}">${keyLabel(key)}</option>`).join('')}`;

  const finish = (value) => {
    if (!settle) return;
    const done = settle;
    settle = null;
    dialog.close();
    done(value);
  };

  /** 옮길 양(반음). 막대와 숫자 칸은 늘 같은 값이고, 막대 값을 기준으로 읽는다. */
  const amount = () => Number(rangeEl.value);

  /** 막대, 화살표 아래 글, 지금 키와 바꾼 키 카드(before / after), 아래 설명을 지금 값에 맞춘다. 숫자 칸은 건드리지 않는다. */
  const render = () => {
    const value = amount();
    const target = clamp(current + value, MIN_PITCH, MAX_PITCH);   // 마지막에 고른 클립이 옮겨 갈 피치

    // 막대는 가운데(0)에서 손잡이까지 채운다.
    const at = ((value - MIN_PITCH) / (MAX_PITCH - MIN_PITCH)) * 100;
    rangeEl.style.setProperty('--from', `${Math.min(50, at)}%`);
    rangeEl.style.setProperty('--to', `${Math.max(50, at)}%`);

    // 두 카드 사이 화살표 아래: 몇 반음 올리거나 내리는지
    changeEl.innerHTML = value
      ? `<b>${pitchText(value)}반음</b><small>${value > 0 ? '올리기' : '내리기'}</small>`
      : '<b>그대로</b><small>&nbsp;</small>';

    // before: 지금 키, after: 옮긴 뒤의 키. 원본 키를 모르면 '?'다. 옮기지 않으면 after를 흐리게 둔다.
    // 카드 아래 작은 글: 원본 키를 어디서 얻었는지와, 원래 음에서 모두 얼마나 옮겨 있는지
    const source = parseKeyValue(sourceEl.value);
    const now = source && shiftKey(source, current);
    const next = source && shiftKey(source, target);
    beforeCodeEl.textContent = now ? camelotOf(now) : '?';
    beforeNameEl.textContent = now ? keyName(now) : '모름';
    codeEl.textContent = next ? camelotOf(next) : '?';
    nameEl.textContent = next ? keyName(next) : '원본 키를 고르세요';
    afterEl.classList.toggle('same', target === current);
    const from = sourceEl.value === openedKey ? (KEY_FROM[openedFrom] || '') : KEY_FROM.user;
    fromEl.textContent = [from, current && `원본에서 ${pitchText(current)}반음`].filter(Boolean).join(', ') || '\u00a0';
    fromEl.classList.toggle('guess', from === KEY_FROM.detect);
    afterFromEl.textContent = target ? `원본에서 ${pitchText(target)}반음` : '원본 그대로';

    // 여러 클립을 골랐을 때와, 끝 값(-12 ~ +12)을 넘어 덜 옮겨지는 클립이 있을 때만 알린다.
    const notes = [];
    if (pitches.length > 1) notes.push(`고른 클립 ${pitches.length}개를 ${value ? `각각 ${pitchText(value)}반음씩 옮깁니다` : '그대로 둡니다'}.`);
    if (value && pitches.some((pitch) => pitch + value > MAX_PITCH || pitch + value < MIN_PITCH)) {
      notes.push(`피치는 원본에서 ${MIN_PITCH} ~ +${MAX_PITCH}반음까지라 넘는 클립은 끝 값에서 멈춥니다.`);
    }
    noteEl.textContent = notes.join(' ');
    noteEl.hidden = !notes.length;
    rangeEl.setAttribute('aria-valuetext', `${pitchText(value)}반음${next ? `, ${keyLabel(now)}에서 ${keyLabel(next)}로` : ''}`);
  };

  /** 숫자 칸을 막대 값으로 맞춘다. 범위 밖이나 소수를 넣었으면 막대가 받아들인 값으로 바뀐다. */
  const showAmount = () => {
    amountEl.value = String(amount());
  };

  const submit = () => {
    const key = parseKeyValue(sourceEl.value);
    finish({ amount: amount(), key, keyChanged: sourceEl.value !== openedKey });
  };

  // Esc와 제목 줄 X, 취소 단추는 아무것도 바꾸지 않고 닫는다.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(null);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) finish(null);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  // 숫자 칸이나 막대에 포커스가 있어도 Enter로 바로 확인한다.
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.target.matches('select, button')) {
      event.preventDefault();
      submit();
    }
  });

  rangeEl.addEventListener('input', () => {
    showAmount();
    render();
  });
  // 숫자 칸에 넣는 대로 막대를 옮긴다. '-'만 넣은 것처럼 아직 숫자가 아니면 기다린다. 범위 밖이면 끝 값에 둔다.
  amountEl.addEventListener('input', () => {
    const value = Number(amountEl.value);
    if (amountEl.value.trim() === '' || !Number.isFinite(value)) return;
    rangeEl.value = String(clamp(Math.round(value), MIN_PITCH, MAX_PITCH));
    render();
  });
  amountEl.addEventListener('blur', showAmount);
  sourceEl.addEventListener('change', render);

  /** 창을 연다. 숫자 칸은 +1(반음 하나 올리기)이고, 바로 다른 숫자를 쳐 넣을 수 있게 골라 둔다. */
  const open = ({ pitch = 0, pitches: all = [pitch], key = null, keyFrom = '' }) => new Promise((resolve) => {
    settle = resolve;
    current = pitch;
    pitches = all;
    rangeEl.value = '1';
    showAmount();
    openedKey = key ? keyValue(key) : '';
    openedFrom = key ? keyFrom : '';
    sourceEl.value = openedKey;
    render();
    dialog.showModal();
    amountEl.focus();
    amountEl.select();
  });

  return { open, isOpen: () => dialog.open };
};
