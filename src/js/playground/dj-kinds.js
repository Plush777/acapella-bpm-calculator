// 'DJ FX 종류 설정' 창. 효과음 패드마다 네 가지 소리를 들어 보고 하나를 고른다.
//
// - 재생 단추는 들어 보기만 한다. 이름을 누르면 그 소리를 들려주며 바로 고른다(휴대폰의 벨 소리 고르기처럼).
// - 사용자가 파일을 넣은 패드에는 '내 파일' 칸이 하나 더 있다. 다른 소리를 골라도 파일은 지우지 않는다.

import { escapeHtml } from './dj-deck.js';

/** 길이: 1분 안쪽은 소수 첫째 자리까지, 넘으면 분:초 */
const lengthText = (seconds) => (seconds < 60
  ? `${seconds.toFixed(1)}초` : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`);

const iconOf = (name) => `<svg class="icon" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

/**
 * @param {HTMLDialogElement} dialog
 * @param {object} host
 *   pads(): [{ name, picked, choices: [{ id, name, seconds }] }] 패드마다 고를 수 있는 소리와 지금 고른 소리의 id,
 *   choose(pad, id): 고르기, play(pad, id, onEnd): 소리를 내고 멈추는 함수를 돌려준다(Promise)
 */
export const createKinds = (dialog, { pads, choose, play }) => {
  const list = dialog.querySelector('#fxk-list');
  const message = dialog.querySelector('#fxk-msg');
  let sounding = null;   // 들어 보는 소리 { cell, stop }. 한 번에 하나만 낸다.

  const mark = (cell, on) => {
    cell.classList.toggle('playing', on);
    const button = cell.querySelector('.fxk-play');
    button.setAttribute('aria-label', `${button.dataset.name} ${on ? '멈추기' : '들어 보기'}`);
    button.innerHTML = iconOf(on ? 'stop' : 'play');
  };

  const stop = () => {
    if (!sounding) return;
    const { cell, stop: silence } = sounding;
    sounding = null;
    mark(cell, false);
    silence?.();
  };

  const listen = async (cell) => {
    stop();
    const mine = { cell, stop: null };
    sounding = mine;
    mark(cell, true);
    message.textContent = '';
    const finish = () => { if (sounding === mine) stop(); };
    const silence = await play(Number(cell.dataset.pad), cell.dataset.id, finish).catch(() => null);
    if (!silence) {
      if (sounding === mine) message.textContent = '소리를 받지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.';
      finish();
    } else if (sounding === mine) mine.stop = silence;
    else silence();   // 소리를 받는 동안 다른 것을 눌렀거나 창을 닫았다
  };

  const render = () => {
    list.innerHTML = pads().map(({ name, picked, choices }, i) => `<div class="fxk-row" role="radiogroup" aria-labelledby="fxk-pad-${i}">
        <h3 class="fxk-pad" id="fxk-pad-${i}"><kbd>${i + 1}</kbd>${escapeHtml(name)}</h3>
        <div class="fxk-kinds">${choices.map((choice) => `<div class="fxk-kind" data-pad="${i}" data-id="${choice.id}">
          <button type="button" class="fxk-play" data-name="${escapeHtml(choice.name)}" aria-label="${escapeHtml(choice.name)} 들어 보기">${iconOf('play')}</button>
          <label class="fxk-pick" title="${escapeHtml(choice.name)}"><input type="radio" name="fxk-${i}"${choice.id === picked ? ' checked' : ''}>
            <span class="fxk-name">${escapeHtml(choice.name)}</span>${choice.seconds ? `<small>${lengthText(choice.seconds)}</small>` : ''}</label>
        </div>`).join('')}</div>
      </div>`).join('');
  };

  list.addEventListener('click', (event) => {
    const cell = event.target.closest('.fxk-kind');
    if (!cell) return;
    if (event.target.closest('.fxk-play')) {
      if (sounding?.cell === cell) stop();
      else listen(cell);
    } else if (event.target.matches('input')) {
      // 이름을 누르거나 화살표 키로 옮기면 라디오에 click이 온다. 듣고 있던 소리를 고르면 끊지 않고 이어 들려준다.
      choose(Number(cell.dataset.pad), cell.dataset.id);
      if (sounding?.cell !== cell) listen(cell);
    }
  });

  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) dialog.close();
  });
  dialog.addEventListener('close', stop);

  return {
    /** 창을 연다. index를 주면 그 패드의 줄부터 보인다. */
    open: (index = 0) => {
      render();
      message.textContent = '';
      dialog.showModal();
      const picked = list.children[index].querySelector('input:checked');
      picked.focus({ preventScroll: true });
      list.children[index].scrollIntoView({ block: 'nearest' });
    },
    isOpen: () => dialog.open,
  };
};
