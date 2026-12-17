// DJ 플레이 모드에서 녹음한 믹스들. 녹음을 끝낼 때마다 한 줄씩 생기고, 들어 보고 WAV로 저장하거나 트랙에 놓는다.
// 창으로 막지 않고 줄로 두는 것은, 녹음을 끝낸 뒤에도 음악이 계속 나가고 있어 덱을 만져야 하기 때문이다.
// 저장하거나 버릴 때까지 남아 있고, 창을 닫으면 사라진다(저장하지 않은 것이 있으면 main.js가 닫기 전에 묻는다).

import { clockText, escapeHtml, icon } from './dj-deck.js';
import { newId } from './project.js';
import { download, safeName } from './project-file.js';

const two = (n) => String(n).padStart(2, '0');

/** '믹스 2026-12-17 15.30'. 파일 이름에 쌍점을 쓸 수 없어 점으로 적는다. */
const defaultName = (date = new Date()) => `믹스 ${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}.${two(date.getMinutes())}`;

const sizeText = (bytes) => `${(bytes / 2 ** 20).toFixed(bytes < 10 * 2 ** 20 ? 1 : 0)}MB`;

/**
 * @param {object} deps root: 줄을 놓을 칸, toast, confirmAsk, place(file): 프로젝트의 새 트랙에 놓기
 */
export const createTakes = ({ root, toast, confirmAsk, place }) => {
  let takes = [];      // { id, blob, seconds, sampleRate, name, kept(저장하거나 놓았는지), audio, url }

  const render = () => {
    root.hidden = !takes.length;
    root.innerHTML = takes.map((take) => `<li class="take" data-id="${take.id}">
      <button type="button" class="cbtn small take-play" data-act="play" title="녹음한 믹스 들어 보기" aria-label="들어 보기">${icon('play')}</button>
      <input class="take-name" type="text" value="${escapeHtml(take.name)}" aria-label="믹스 이름" spellcheck="false">
      <input class="take-seek" type="range" min="0" max="${take.seconds}" step="0.01" value="0" aria-label="들어 볼 자리">
      <output class="take-info"></output>
      <span class="take-acts">
        <button type="button" class="ibtn take-save" data-act="save">${icon('export')}WAV로 저장</button>
        <button type="button" class="ibtn" data-act="place" title="이 프로젝트의 새 트랙에 클립으로 놓습니다.">트랙에 놓기</button>
        <button type="button" class="cbtn small" data-act="drop" title="이 믹스를 지웁니다." aria-label="이 믹스 지우기">${icon('close')}</button>
      </span>
    </li>`).join('');
    frame();
  };

  const takeOf = (el) => takes.find((take) => take.id === el.closest('.take')?.dataset.id);

  const stop = (take) => take.audio?.pause();

  /** 들어 볼 때 쓰는 재생기. 처음 들을 때 만든다. */
  const audioOf = (take) => {
    take.url ??= URL.createObjectURL(take.blob);
    take.audio ??= new Audio(take.url);
    return take.audio;
  };

  const toggle = (take) => {
    if (!audioOf(take).paused) {
      stop(take);
      return;
    }
    takes.forEach(stop);   // 한 번에 하나만 들려준다
    take.audio.play().catch(() => toast('이 브라우저에서 녹음을 들려줄 수 없습니다. WAV로 저장해 들어 보세요.'));
  };

  const drop = async (take) => {
    const ok = take.kept || await confirmAsk('믹스 지우기', `'${take.name}' 믹스를 저장하지 않고 지울까요? 되돌릴 수 없습니다.`, { ok: '지우기', danger: true });
    if (!ok) return;
    stop(take);
    if (take.url) URL.revokeObjectURL(take.url);
    takes = takes.filter((t) => t !== take);
    render();
  };

  const acts = {
    play: toggle,
    save: (take) => {
      download(take.blob, `${safeName(take.name)}.wav`);
      take.kept = true;
      toast(`'${take.name}' 믹스를 WAV 파일로 내보냈습니다.`);
    },
    place: async (take) => {
      stop(take);
      await place(new File([take.blob], `${safeName(take.name)}.wav`, { type: 'audio/wav' }));
      take.kept = true;
    },
    drop,
  };

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (button) acts[button.dataset.act](takeOf(button));
  });
  root.addEventListener('input', ({ target }) => {
    const take = takeOf(target);
    if (target.matches('.take-name')) take.name = target.value.trim() || take.name;
    else audioOf(take).currentTime = Number(target.value);
  });
  root.addEventListener('keydown', (event) => {
    if (event.target.matches('.take-name') && event.key === 'Enter') event.target.blur();
  });

  /** 매 화면마다: 들어 보는 자리 */
  function frame() {
    takes.forEach((take) => {
      const row = root.querySelector(`.take[data-id="${take.id}"]`);
      const at = take.audio?.currentTime ?? 0;
      const playing = Boolean(take.audio && !take.audio.paused);
      const seek = row.querySelector('.take-seek');
      if (playing) seek.value = String(at);
      const text = `${clockText(at)} / ${clockText(take.seconds)}, ${take.sampleRate / 1000}kHz 16비트, ${sizeText(take.blob.size)}`;
      const info = row.querySelector('.take-info');
      if (info.textContent !== text) info.textContent = text;
      const use = row.querySelector('.take-play use');
      const href = `img/icons.svg#${playing ? 'stop' : 'play'}`;
      if (use.getAttribute('href') !== href) use.setAttribute('href', href);
    });
  }

  return {
    /** 녹음한 믹스({ blob, seconds, sampleRate })를 한 줄 더한다. */
    add: (recorded) => {
      takes = [...takes, { ...recorded, id: newId('take'), name: defaultName(), kept: false, audio: null, url: null }];
      render();
    },
    frame,
    stop: () => takes.forEach(stop),
    hasUnsaved: () => takes.some((take) => !take.kept),
  };
};
