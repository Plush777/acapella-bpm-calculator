// 조옮김 창. 고른 클립의 음높이를 반음 단위로 올리거나 내린다(Cakewalk의 Transpose 창 참고).
// 넣은 양은 지금 음높이에 더한다. +2반음인 클립에 3을 넣으면 +5반음이 된다. 길이는 그대로다.
//
//   const amount = await dialog.open({ pitches: [0, 2] })   고른 클립들의 지금 조옮김(반음)
//   amount: 더할 반음(정수) 또는 취소하면 null

import { MAX_PITCH, MIN_PITCH, pitchText } from './project.js';

// 한 번에 옮길 수 있는 양. 맨 아래(-24)에서 맨 위(+24)까지 한 번에 갈 수 있게 한다.
const MAX_AMOUNT = MAX_PITCH - MIN_PITCH;

/** @param {HTMLDialogElement} dialog */
export const createTranspose = (dialog) => {
  const form = dialog.querySelector('#tp-form');
  const amountEl = dialog.querySelector('#tp-amount');
  const nowEl = dialog.querySelector('#tp-now');
  const afterEl = dialog.querySelector('#tp-after');
  const msgEl = dialog.querySelector('#tp-msg');
  let settle = null;
  let pitches = [];

  const finish = (value) => {
    if (!settle) return;
    const done = settle;
    settle = null;
    dialog.close();
    done(value);
  };

  /** '+2반음', 여러 클립이면 '-1 ~ +3반음' */
  const rangeText = (values) => {
    const low = Math.min(...values);
    const high = Math.max(...values);
    return low === high ? `${pitchText(low)}반음` : `${pitchText(low)} ~ ${pitchText(high)}반음`;
  };

  const clampPitch = (value) => Math.min(MAX_PITCH, Math.max(MIN_PITCH, value));

  /** 넣은 양으로 바꾼 뒤의 음높이를 미리 보여 준다. 읽을 수 없는 값이면 null을 돌려준다. */
  const readAmount = () => {
    const amount = Number(amountEl.value);
    const ok = amountEl.value.trim() !== '' && Number.isInteger(amount) && Math.abs(amount) <= MAX_AMOUNT;
    afterEl.textContent = ok ? rangeText(pitches.map((p) => clampPitch(p + amount))) : '-';
    return ok ? amount : null;
  };

  const submit = () => {
    const amount = readAmount();
    if (amount === null) {
      msgEl.textContent = `-${MAX_AMOUNT}부터 ${MAX_AMOUNT}까지 정수(반음)로 넣어 주세요.`;
      amountEl.focus();
      amountEl.select();
      return;
    }
    finish(amount);
  };

  // Esc와 제목 줄 X, 취소 단추는 아무것도 바꾸지 않고 닫는다.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(null);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) finish(null);
  });

  // 입력칸에서 Enter, 확인 단추 모두 이 submit으로 온다.
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  amountEl.addEventListener('input', () => {
    msgEl.textContent = '';
    readAmount();
  });

  /** 창을 열고 더할 반음을 돌려준다. 취소하면 null. */
  const open = ({ pitches: values }) => new Promise((resolve) => {
    settle = resolve;
    pitches = values.length ? values : [0];
    nowEl.textContent = rangeText(pitches);
    amountEl.value = '0';
    msgEl.textContent = '';
    readAmount();
    dialog.showModal();
    amountEl.focus();
    amountEl.select();
  });

  return { open, isOpen: () => dialog.open };
};
