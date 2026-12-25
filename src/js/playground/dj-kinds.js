// 'DJ FX 종류 설정' 창. 효과음 패드마다 네다섯 가지 소리를 들어 보고 하나를 고른다.
//
// - 샘플 목록처럼 소리마다 한 줄이다: 재생 단추, 이름과 꼬리표, 파형, 길이, 고른 표시. 맨 위에 열 이름이 있다.
// - 패드마다 묶음을 하나 두고 묶음끼리 틈을 띄운다. 묶음의 머리 줄에 번호와 이름을 한 번만 적고 그 아래에 네 소리를 놓는다.
// - 재생 단추는 들어 보기만 한다. 줄을 누르면 그 소리를 들려주며 바로 고른다(휴대폰의 벨 소리 고르기처럼).
// - 사용자가 파일을 넣은 패드에는 '내 파일' 줄이 하나 더 있다. 다른 소리를 골라도 파일은 지우지 않는다.
// - 세로로 든 폰에서는 맨 위에 '터치 패드 옆에 둘 패드' 칸이 하나 더 있다. 작은 패드 열 개를 눌러 네 개까지 켜고 끈다.

// 길이는 DJ 모드의 곡 목록과 같은 분:초(0:02, 2:00)로 적는다(clockText).
import { clockText, escapeHtml } from './dj-deck.js';

const iconOf = (name, cls = '') => `<svg class="icon${cls && ` ${cls}`}" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

// 쉬는 동안은 파형 모양 표시, 줄에 마우스를 올리면 재생 표시(CSS가 둘 중 하나를 보인다), 나는 동안은 정지 표시
const IDLE_ICONS = iconOf('wave', 'fxk-idle') + iconOf('play', 'fxk-go');

/** 막대 높이(0~1)를 SVG 경로로. 칸 폭에 맞춰 늘어나고, 소리가 없는 곳도 가는 선으로 남는다. */
const wavePath = (bars) => bars.map((v, i) => {
  const h = Math.max(1.5, v * 32);
  return `M${i * 3} ${((32 - h) / 2).toFixed(1)}h2v${h.toFixed(1)}h-2z`;
}).join('');

/** 파형 칸. 아래는 회색, 위는 들어 보는 동안 왼쪽부터 채워지는 파랑이다. */
const waveHtml = (bars) => {
  if (!bars?.length) return '';
  const svg = (cls) => `<svg class="${cls}" viewBox="0 0 ${bars.length * 3} 32" preserveAspectRatio="none" aria-hidden="true"><path d="${wavePath(bars)}"/></svg>`;
  return svg('fxk-rest') + svg('fxk-done');
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {object} host
 *   pads(): [{ name, picked, choices: [{ id, name, seconds, bars, own }] }] 패드마다 고를 수 있는 소리와 지금 고른 소리의 id.
 *     bars는 파형 막대 높이(0~1)이고, own(사용자가 넣은 파일)이면 seconds와 bars 없이 온다.
 *   quick(): 터치 패드 옆에 둘 패드 { picked: [번호], max, shown }. shown은 창을 열 때 고르는 칸을 보일지,
 *   toggleQuick(pad): 터치 패드 옆에 두거나 뺀다. 자리가 없으면 false,
 *   measure(pad): 사용자가 넣은 파일의 { seconds, bars }(Promise),
 *   choose(pad, id): 고르기, play(pad, id, onEnd): 소리를 내고 멈추는 함수를 돌려준다(Promise)
 */
export const createKinds = (dialog, { pads, quick, toggleQuick, measure, choose, play }) => {
  const list = dialog.querySelector('#fxk-list');
  const message = dialog.querySelector('#fxk-msg');
  let sounding = null;   // 들어 보는 소리 { cell, stop }. 한 번에 하나만 낸다.

  const mark = (cell, on) => {
    cell.classList.toggle('playing', on);
    if (!on) cell.classList.remove('sounding');
    const button = cell.querySelector('.fxk-play');
    const label = `${button.dataset.name} ${on ? '멈추기' : '들어 보기'}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = on ? iconOf('stop') : IDLE_ICONS;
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
    } else if (sounding === mine) {
      mine.stop = silence;
      cell.classList.add('sounding');   // 소리가 실제로 나기 시작했을 때부터 파형을 채운다(받는 동안은 기다린다)
    } else silence();   // 소리를 받는 동안 다른 것을 눌렀거나 창을 닫았다
  };

  const kindHtml = (i, picked) => (choice, n) => {
    const tags = [choice.own ? '내 파일' : n === 0 && '기본'].filter(Boolean);
    const name = escapeHtml(choice.name);
    return `<div class="fxk-kind" data-pad="${i}" data-id="${choice.id}"${choice.seconds ? ` style="--len: ${choice.seconds}s"` : ''}>
        <button type="button" class="fxk-play" data-name="${name}" aria-label="${name} 들어 보기" title="${name} 들어 보기">${IDLE_ICONS}</button>
        <label class="fxk-pick"><input type="radio" name="fxk-${i}"${choice.id === picked ? ' checked' : ''}>
          <span class="fxk-title"><span class="fxk-name" title="${name}">${name}</span><span class="fxk-tags">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}</span></span>
          <span class="fxk-wave">${waveHtml(choice.bars)}</span>
          <span class="fxk-len">${choice.seconds ? clockText(choice.seconds) : ''}</span>
          ${iconOf('check', 'fxk-check')}</label>
      </div>`;
  };

  /** 사용자가 넣은 파일은 창을 열 때 풀어서 길이와 파형을 채운다. 그사이 다시 그렸으면 버린다. */
  const fillOwn = (cell) => {
    measure(Number(cell.dataset.pad)).then(({ seconds, bars }) => {
      if (!cell.isConnected) return;
      cell.style.setProperty('--len', `${seconds}s`);
      cell.querySelector('.fxk-wave').innerHTML = waveHtml(bars);
      cell.querySelector('.fxk-len').textContent = clockText(seconds);
    }, () => {});
  };

  /** '터치 패드 옆에 둘 패드' 칸. DJ 타임라인의 패드와 같은 모양(.dj-pad)이고, 둔 것만 색이 들어온다. */
  const quickHtml = () => {
    if (!quick().shown) return '';
    return `<section class="fxk-quick" role="group" aria-labelledby="fxk-quick-title">
        <h3 class="fxk-pad" id="fxk-quick-title">터치 패드 옆에 둘 패드<span class="fxk-count"></span></h3>
        <div class="fxk-quicks">${pads().map(({ name }, i) => `<button type="button" class="dj-pad fxk-q" data-quick="${i}">
          <kbd class="dj-pad-key" aria-hidden="true">${i + 1}</kbd><span class="dj-pad-name">${escapeHtml(name)}</span>${iconOf('check')}</button>`).join('')}</div>
      </section>`;
  };

  /** 그 칸의 켜짐과 개수를 지금 고른 것에 맞춘다. */
  const showQuick = () => {
    const { picked, max } = quick();
    list.querySelectorAll('.fxk-q').forEach((el, i) => el.setAttribute('aria-pressed', String(picked.includes(i))));
    list.querySelectorAll('.fxk-count').forEach((el) => { el.textContent = `${picked.length} / ${max}`; });
  };

  const render = () => {
    list.innerHTML = `${quickHtml()}<div class="fxk-head" aria-hidden="true"><span></span><span>소리</span><span></span><span>길이</span><span></span></div>
      <div class="fxk-rows">${pads().map(({ name, picked, choices }, i) => `<section class="fxk-row" role="radiogroup" aria-labelledby="fxk-pad-${i}">
        <h3 class="fxk-pad" id="fxk-pad-${i}"><kbd>${i + 1}</kbd>${escapeHtml(name)}</h3>
        ${choices.map(kindHtml(i, picked)).join('')}
      </section>`).join('')}</div>`;
    showQuick();
    list.querySelectorAll('.fxk-kind[data-id="own"]').forEach(fillOwn);
  };

  list.addEventListener('click', (event) => {
    const small = event.target.closest('.fxk-q');
    if (small) {
      const done = toggleQuick(Number(small.dataset.quick));
      message.textContent = done ? '' : `${quick().max}개까지 둘 수 있습니다. 바꿀 패드를 먼저 눌러 빼 주세요.`;
      showQuick();
      return;
    }
    const cell = event.target.closest('.fxk-kind');
    if (!cell) return;
    if (event.target.closest('.fxk-play')) {
      if (sounding?.cell === cell) stop();
      else listen(cell);
    } else if (event.target.matches('input')) {
      // 줄을 누르거나 화살표 키로 옮기면 라디오에 click이 온다. 듣고 있던 소리를 고르면 끊지 않고 이어 들려준다.
      choose(Number(cell.dataset.pad), cell.dataset.id);
      if (sounding?.cell !== cell) listen(cell);
    } else if (!event.target.closest('label')) {
      cell.querySelector('input').click();   // 패드 번호나 칸 사이 틈을 눌러도 고른다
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
      const group = list.querySelector('.fxk-rows').children[index];
      group.querySelector('input:checked').focus({ preventScroll: true });
      // 첫 패드면 열 이름까지 보이게 맨 위에서, 아니면 그 패드의 묶음이 맨 위에 오게(.fxk-row의 scroll-margin-top만큼 띄워서)
      if (index) group.scrollIntoView({ block: 'start' });
      else list.scrollTop = 0;
    },
    isOpen: () => dialog.open,
  };
};
