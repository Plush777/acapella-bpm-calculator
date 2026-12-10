// 피치 조절 창. 고른 클립의 키를 피치 막대(슬라이더)로 올리거나 내린다. 길이는 그대로다.
//
//   기본 단위는 카멜롯 휠 한 칸('한 키')이고, '반음'을 켜면 반음 단위로 움직인다. 범위는 휠 한 바퀴(-6 ~ +6)다.
//   막대 값은 원본에서 얼마나 옮겼는지(절댓값)이고, 창을 열면 지금 값에서 한 키 올린 자리에 놓인다.
//   위쪽에 원본 키와 바꾼 키를 카드 두 장(before → after)으로 나란히 보이고, 화살표 아래에 옮기는 양을 적는다.
//
//   const result = await dialog.open({ pitch, key, keyFrom, count })
//     pitch: 지금 피치(반음), key: 원본 키(모르면 null), keyFrom: 원본 키를 어디서 얻었는지, count: 고른 클립 수
//   result: { pitch: 바꿀 피치(반음), key: 고른 원본 키(모름이면 null), keyChanged } 또는 취소하면 null

import {
  ALL_KEYS, camelotOf, KEY_FROM, keyLabel, keyName, keyValue, MAX_STEPS, parseKeyValue, semitonesToSteps, shiftKey,
  stepsToSemitones,
} from './key.js';
import { pitchText } from './project.js';

const MEMORY_KEY = 'acapella-playground-transpose';   // '반음'을 켜 두었는지 기억한다.

const rememberedSemitone = () => {
  try {
    return localStorage.getItem(MEMORY_KEY) === 'semitone';
  } catch {
    return false;
  }
};

const rememberSemitone = (on) => {
  try {
    localStorage.setItem(MEMORY_KEY, on ? 'semitone' : 'camelot');
  } catch {
    // 기억하지 못하면 다음에 카멜롯 칸으로 열 뿐이다.
  }
};

/** @param {HTMLDialogElement} dialog */
export const createTranspose = (dialog) => {
  const form = dialog.querySelector('#tp-form');
  const rangeEl = dialog.querySelector('#tp-range');
  const amountEl = dialog.querySelector('#tp-amount');
  const changeEl = dialog.querySelector('#tp-change');
  const semitoneEl = dialog.querySelector('#tp-semitone');
  const beforeCodeEl = dialog.querySelector('#tp-before-code');
  const beforeNameEl = dialog.querySelector('#tp-before-name');
  const afterEl = dialog.querySelector('#tp-after');
  const codeEl = dialog.querySelector('#tp-key-code');
  const nameEl = dialog.querySelector('#tp-key-name');
  const sourceEl = dialog.querySelector('#tp-source');
  const fromEl = dialog.querySelector('#tp-from');
  const noteEl = dialog.querySelector('#tp-note');
  let settle = null;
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

  /** 막대 값을 반음으로. 카멜롯 칸이면 휠 칸을 반음으로 바꾼다. */
  const semitones = () => {
    const value = Number(rangeEl.value);
    return semitoneEl.checked ? value : stepsToSemitones(value);
  };

  /** 막대, 값 글자, 원본 키와 바꾼 키 카드(before / after)를 지금 값에 맞춘다. */
  const render = () => {
    const value = Number(rangeEl.value);
    const semis = semitones();
    const steps = semitonesToSteps(semis);
    const unit = semitoneEl.checked ? '반음' : '칸';

    // 막대는 가운데(0)에서 손잡이까지 채운다.
    const at = ((value + MAX_STEPS) / (MAX_STEPS * 2)) * 100;
    rangeEl.style.setProperty('--from', `${Math.min(50, at)}%`);
    rangeEl.style.setProperty('--to', `${Math.max(50, at)}%`);
    amountEl.innerHTML = `<b>${pitchText(value)}</b><small>${unit}</small>`;

    // 두 카드 사이 화살표 아래: 얼마나 옮기는지. 휠 칸과 반음이 달라 헷갈리지 않게 둘 다 적는다.
    changeEl.innerHTML = semis
      ? `<b>${pitchText(steps)}칸</b><small>${pitchText(semis)}반음</small>`
      : '<b>그대로</b><small>0반음</small>';

    // before: 원본 키와 어디서 얻었는지. after: 옮긴 뒤의 키. 옮기지 않았으면 after를 흐리게 둔다.
    const source = parseKeyValue(sourceEl.value);
    const key = source && shiftKey(source, semis);
    beforeCodeEl.textContent = source ? camelotOf(source) : '?';
    beforeNameEl.textContent = source ? keyName(source) : '모름';
    codeEl.textContent = key ? camelotOf(key) : '?';
    nameEl.textContent = key ? keyName(key) : '원본 키를 고르세요';
    afterEl.classList.toggle('same', !semis);
    fromEl.textContent = sourceEl.value === openedKey ? (KEY_FROM[openedFrom] || '') : KEY_FROM.user;
    fromEl.classList.toggle('guess', fromEl.textContent === KEY_FROM.detect);
    rangeEl.setAttribute('aria-valuetext', `${pitchText(value)}${unit}${key ? `, ${keyLabel(source)}에서 ${keyLabel(key)}로` : ''}`);
  };

  /**
   * '반음'은 막대 한 칸의 크기만 바꾼다. 막대 숫자와 손잡이 자리는 그대로 두고 단위만 바꾸므로
   * +1칸(한 키, 9B)에서 켜면 +1반음(3B)이 되고, 바꾼 키 카드도 함께 바뀐다.
   */
  const switchUnit = () => {
    rememberSemitone(semitoneEl.checked);
    render();
  };

  const submit = () => {
    const key = parseKeyValue(sourceEl.value);
    finish({ pitch: semitones(), key, keyChanged: sourceEl.value !== openedKey });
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
  // 막대나 '반음' 칸에 포커스가 있어도 Enter로 바로 확인한다(브라우저는 글 칸에서만 Enter로 보낸다).
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.target.matches('select, button')) {
      event.preventDefault();
      submit();
    }
  });

  rangeEl.addEventListener('input', render);
  semitoneEl.addEventListener('change', switchUnit);
  sourceEl.addEventListener('change', render);

  /** 창을 연다. 막대는 지금 값에서 한 키(반음을 켰으면 반음 하나) 올린 자리에 놓인다. */
  const open = ({ pitch = 0, key = null, keyFrom = '', count = 1 }) => new Promise((resolve) => {
    settle = resolve;
    semitoneEl.checked = rememberedSemitone();
    const now = semitoneEl.checked ? pitch : semitonesToSteps(pitch);
    rangeEl.value = String(Math.min(MAX_STEPS, now + 1));
    openedKey = key ? keyValue(key) : '';
    openedFrom = key ? keyFrom : '';
    sourceEl.value = openedKey;
    // 추정값이면 정확하지 않을 수 있다고 알린다. 태그나 이름에 적힌 값, 직접 고른 값은 그대로 믿는다.
    const guess = key && keyFrom === 'detect' ? ' 원본 키는 소리를 듣고 어림한 값이라, 다르면 아래 목록에서 고쳐 주세요.' : '';
    noteEl.textContent = count > 1
      ? `고른 클립 ${count}개를 모두 이 값으로 맞춥니다. 길이는 그대로 두고 키만 바꿉니다.${guess}`
      : `길이는 그대로 두고 키만 바꿉니다.${guess}`;
    render();
    dialog.showModal();
    rangeEl.focus();
  });

  return { open, isOpen: () => dialog.open };
};
