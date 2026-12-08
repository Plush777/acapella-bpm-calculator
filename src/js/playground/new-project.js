// 새 프로젝트 창. 이름, 템포, 박자, 트랙 구성(템플릿)을 정해 새 탭에 프로젝트를 만든다.
//
//   const options = await newProject.open({ name, bpm })
//   options: { name, bpm, beatsPerBar, tracks } 또는 취소하면 null
//
// 고른 박자와 트랙 구성은 기억해 두고 다음에 창을 열 때 다시 고른다. 템포는 늘 계산기 BPM에서 시작한다.

const MEMORY_KEY = 'acapella-playground-new-project';
const MIN_BPM = 20;
const MAX_BPM = 400;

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
  const nameEl = dialog.querySelector('#np-name');
  const bpmEl = dialog.querySelector('#np-bpm');
  const meterEl = dialog.querySelector('#np-meter');
  const msgEl = dialog.querySelector('#np-msg');
  const radios = () => [...dialog.querySelectorAll('input[name="np-template"]')];
  let settle = null;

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
    remember({ tracks, beatsPerBar });
    finish({ name: nameEl.value.trim() || nameEl.placeholder, bpm, beatsPerBar, tracks });
  };

  // Esc와 제목 줄 X, 취소 단추는 아무것도 만들지 않고 닫는다.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(null);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) finish(null);
  });

  // 입력칸에서 Enter, 만들기 단추 모두 이 submit으로 온다.
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  // 트랙 구성을 더블클릭하면 그대로 만든다(데스크톱 DAW의 템플릿 목록처럼).
  dialog.querySelector('.np-templates').addEventListener('dblclick', (event) => {
    const row = event.target.closest('.np-template');
    if (!row) return;
    row.querySelector('input').checked = true;
    submit();
  });

  bpmEl.addEventListener('input', () => { msgEl.textContent = ''; });

  /** 창을 열고 고른 값을 돌려준다. 취소하면 null. */
  const open = ({ name = '새 프로젝트', bpm = 120 } = {}) => new Promise((resolve) => {
    settle = resolve;
    const memory = remembered();
    nameEl.value = '';
    nameEl.placeholder = name;
    bpmEl.value = String(Math.round(bpm * 100) / 100);
    meterEl.value = String(memory.beatsPerBar || 4);
    if (!meterEl.value) meterEl.value = '4';
    const wanted = String(memory.tracks || 1);
    radios().forEach((radio) => { radio.checked = radio.value === wanted; });
    if (!radios().some((radio) => radio.checked)) radios()[0].checked = true;
    msgEl.textContent = '';
    dialog.showModal();
    nameEl.focus();
  });

  return { open, isOpen: () => dialog.open };
};
