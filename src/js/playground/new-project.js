// 새 프로젝트 창. 이름, 템포, 박자, 내보내기 형식(샘플레이트, 비트 깊이), 트랙 구성(템플릿)을 정한다.
// 같은 창을 '프로젝트 설정'으로도 쓴다. 이때는 트랙 구성이 숨고 지금 프로젝트의 값으로 채운다.
//
//   const options = await dialog.open({ name, bpm })                         새 프로젝트
//   const options = await dialog.open({ edit: true, name, bpm, beatsPerBar, exportFormat, tempoNote })   프로젝트 설정
//   tempoNote: 템포 칸 아래에 덧붙일 설명(중간에 템포를 바꾼 프로젝트)
//   options: { name, bpm, beatsPerBar, exportFormat, tracks } 또는 취소하면 null
//
// 새 프로젝트에서 고른 박자, 내보내기 형식, 트랙 구성은 기억해 두고 다음에 창을 열 때 다시 고른다.
// 템포는 늘 계산기 BPM에서 시작한다.

import { DEFAULT_FORMAT, normalizeFormat } from './project.js';
import { MAX_BPM, MIN_BPM } from './tempo-map.js';

const MEMORY_KEY = 'acapella-playground-new-project';

const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem(MEMORY_KEY)) || {};
  } catch {
    return {};
  }
};

const remember = (value) => {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(value));
  } catch {
    // 기억하지 못하면 다음에 기본값으로 열 뿐이다.
  }
};

/** @param {HTMLDialogElement} dialog */
export const createNewProject = (dialog) => {
  const form = dialog.querySelector('#np-form');
  const titleEl = dialog.querySelector('#np-title');
  const okEl = dialog.querySelector('#np-ok');
  const nameEl = dialog.querySelector('#np-name');
  const bpmEl = dialog.querySelector('#np-bpm');
  const bpmNoteEl = dialog.querySelector('#np-bpm-note');
  const meterEl = dialog.querySelector('#np-meter');
  const rateEl = dialog.querySelector('#np-rate');
  const depthEl = dialog.querySelector('#np-depth');
  const msgEl = dialog.querySelector('#np-msg');
  const templatesEl = dialog.querySelector('#np-templates');
  const radios = () => [...dialog.querySelectorAll('input[name="np-template"]')];
  let settle = null;
  let editing = false;

  const finish = (value) => {
    if (!settle) return;
    const done = settle;
    settle = null;
    dialog.close();
    done(value);
  };

  const submit = () => {
    const bpm = parseFloat(bpmEl.value);
    if (!(bpm >= MIN_BPM && bpm <= MAX_BPM)) {
      msgEl.textContent = `템포는 ${MIN_BPM}부터 ${MAX_BPM}까지 넣을 수 있습니다.`;
      bpmEl.focus();
      bpmEl.select();
      return;
    }
    const tracks = Number(radios().find((radio) => radio.checked)?.value) || 1;
    const beatsPerBar = Number(meterEl.value);
    const exportFormat = normalizeFormat({ sampleRate: Number(rateEl.value), bitDepth: Number(depthEl.value) });
    if (!editing) remember({ tracks, beatsPerBar, exportFormat });
    finish({ name: nameEl.value.trim() || nameEl.placeholder, bpm, beatsPerBar, exportFormat, tracks });
  };

  // Esc와 제목 줄 X, 취소 단추는 아무것도 바꾸지 않고 닫는다.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(null);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) finish(null);
  });

  // 입력칸에서 Enter, 만들기(적용) 단추 모두 이 submit으로 온다.
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  // 트랙 구성을 더블클릭하면 그대로 만든다(데스크톱 DAW의 템플릿 목록처럼).
  templatesEl.addEventListener('dblclick', (event) => {
    const row = event.target.closest('.np-template');
    if (!row) return;
    row.querySelector('input').checked = true;
    submit();
  });

  bpmEl.addEventListener('input', () => { msgEl.textContent = ''; });

  /** 창을 열고 고른 값을 돌려준다. 취소하면 null. */
  const open = ({
    edit = false, name = '새 프로젝트', bpm = 120, beatsPerBar, exportFormat, tempoNote = '',
  } = {}) => new Promise((resolve) => {
    settle = resolve;
    editing = edit;
    const memory = edit ? {} : remembered();
    const format = normalizeFormat(exportFormat || memory.exportFormat || DEFAULT_FORMAT);

    titleEl.textContent = edit ? '프로젝트 설정' : '새 프로젝트';
    okEl.textContent = edit ? '적용' : '만들기';
    nameEl.value = edit ? name : '';
    nameEl.placeholder = name;
    bpmEl.value = String(Math.round(bpm * 100) / 100);
    bpmNoteEl.textContent = tempoNote;
    bpmNoteEl.hidden = !tempoNote;
    meterEl.value = String(beatsPerBar || memory.beatsPerBar || 4);
    if (!meterEl.value) meterEl.value = '4';
    rateEl.value = String(format.sampleRate);
    depthEl.value = String(format.bitDepth);

    // 트랙 구성은 새 프로젝트에서만 고른다.
    templatesEl.hidden = edit;
    dialog.querySelector('#np-template-label').hidden = edit;
    const wanted = String(memory.tracks || 1);
    radios().forEach((radio) => { radio.checked = radio.value === wanted; });
    if (!radios().some((radio) => radio.checked)) radios()[0].checked = true;

    msgEl.textContent = '';
    dialog.showModal();
    nameEl.focus();
    if (edit) nameEl.select();
  });

  return { open, isOpen: () => dialog.open };
};
