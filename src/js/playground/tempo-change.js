// 템포 바꾸기 창. 어느 마디부터 몇 BPM으로 할지 정한다. 눈금자 오른쪽 클릭, 눈금자의 템포 표시, 편집 메뉴에서 연다.
//
//   const result = await dialog.open({ bar, sections });
//   bar: 마디(0부터), sections: 지금 템포 구간들(tempo-map.js의 tempoSections)
//   result: { bar, bpm } 그 마디부터 bpm으로 / { remove: true } 이 마디의 템포 바꾸기를 지우기 / null 취소
//
// 이미 템포를 바꾼 마디면 그 값을 고치는 창이 된다. 이때 시작 마디를 고치면 그 자리로 옮긴다.
// 1마디(프로젝트의 처음 템포)는 옮기거나 지울 수 없다.

import { bpmText } from './tempo.js';
import { MAX_BPM, MIN_BPM } from './tempo-map.js';

const MAX_BAR = 9999;

/** @param {HTMLDialogElement} dialog */
export const createTempoChange = (dialog) => {
  const form = dialog.querySelector('#tm-form');
  const titleEl = dialog.querySelector('#tm-title');
  const barEl = dialog.querySelector('#tm-bar');
  const bpmEl = dialog.querySelector('#tm-bpm');
  const msgEl = dialog.querySelector('#tm-msg');
  const beforeEl = dialog.querySelector('#tm-before');
  const removeEl = dialog.querySelector('#tm-remove');
  let settle = null;

  const finish = (value) => {
    if (!settle) return;
    const done = settle;
    settle = null;
    dialog.close();
    done(value);
  };

  const refuse = (el, message) => {
    msgEl.textContent = message;
    el.focus();
    el.select();
  };

  const submit = () => {
    const bar = Number(barEl.value);
    const bpm = parseFloat(bpmEl.value);
    if (!(Number.isInteger(bar) && bar >= 1 && bar <= MAX_BAR)) refuse(barEl, `시작 마디는 1부터 ${MAX_BAR}까지 정수로 넣을 수 있습니다.`);
    else if (!(bpm >= MIN_BPM && bpm <= MAX_BPM)) refuse(bpmEl, `템포는 ${MIN_BPM}부터 ${MAX_BPM}까지 넣을 수 있습니다.`);
    else finish({ bar: bar - 1, bpm });
  };

  // Esc와 제목 줄 X, 취소 단추는 아무것도 바꾸지 않고 닫는다.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(null);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) finish(null);
  });
  removeEl.addEventListener('click', () => finish({ remove: true }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  form.addEventListener('input', () => { msgEl.textContent = ''; });

  /** 창을 열고 정한 값을 돌려준다. 취소하면 null. */
  const open = ({ bar, sections }) => new Promise((resolve) => {
    settle = resolve;
    const section = sections.findLast((s) => s.bar <= bar);
    const edit = section.bar === bar;
    titleEl.textContent = edit ? '템포 고치기' : '템포 바꾸기';
    barEl.value = String(bar + 1);
    barEl.disabled = bar === 0;
    bpmEl.value = bpmText(section.bpm);
    // 바로 앞 구간의 템포. 여기서 무엇으로 바뀌는지 견줄 수 있게 보인다.
    const before = edit ? sections[section.index - 1] : section;
    beforeEl.textContent = before ? `바로 앞은 ${bpmText(before.bpm)} BPM입니다.` : '프로젝트의 처음 템포입니다.';
    removeEl.hidden = !edit || bar === 0;
    msgEl.textContent = '';
    dialog.showModal();
    bpmEl.focus();
    bpmEl.select();
  });

  return { open, isOpen: () => dialog.open };
};
