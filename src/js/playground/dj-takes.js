// DJ 플레이 모드에서 녹음한 믹스들. 녹음을 끝낼 때마다 한 줄씩 생기고, 들어 보고 WAV나 MP3로 저장하거나 트랙에 놓는다.
// 창으로 막지 않고 줄로 두는 것은, 녹음을 끝낸 뒤에도 음악이 계속 나가고 있어 덱을 만져야 하기 때문이다.
// 저장하거나 버릴 때까지 남아 있고, 창을 닫으면 사라진다(저장하지 않은 것이 있으면 main.js가 닫기 전에 묻는다).

import { clockText, escapeHtml, icon } from './dj-deck.js';
import { encodeMp3, MP3_KBPS } from './mp3.js';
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
  let takes = [];      // { id, blob, seconds, sampleRate, name, kept(저장하거나 놓았는지), audio, url,
  //   mp3(바꿔 둔 MP3. 이름만 고쳐 다시 저장할 때 또 바꾸지 않는다), job(MP3로 바꾸는 중 { ratio, cancel }) }

  const render = () => {
    root.hidden = !takes.length;
    root.innerHTML = takes.map((take) => `<li class="take" data-id="${take.id}">
      <button type="button" class="cbtn small take-play" data-act="play" title="녹음한 믹스 들어 보기" aria-label="들어 보기">${icon('play')}</button>
      <input class="take-name" type="text" value="${escapeHtml(take.name)}" aria-label="믹스 이름" spellcheck="false">
      <input class="take-seek" type="range" min="0" max="${take.seconds}" step="0.01" value="0" aria-label="들어 볼 자리">
      <output class="take-info"></output>
      <span class="take-acts">
        <button type="button" class="ibtn take-save" data-act="save" title="녹음한 소리 그대로 저장합니다. 파일이 큽니다(1분에 약 11MB).">${icon('export')}WAV로 저장</button>
        <button type="button" class="ibtn take-mp3" data-act="mp3" title="작은 파일로 바꿔 저장합니다(${MP3_KBPS}kbps, 1분에 약 2.4MB). 보내거나 휴대폰에 넣을 때 알맞습니다.">MP3로 저장</button>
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
    take.audio.play().catch(() => toast('이 브라우저에서 녹음을 들려줄 수 없습니다. 파일로 저장해 들어 보세요.'));
  };

  const drop = async (take) => {
    const ask = take.job ? 'MP3로 바꾸는 것을 그만두고 지울까요?' : '저장하지 않고 지울까요?';
    const ok = (take.kept && !take.job) || await confirmAsk('믹스 지우기', `'${take.name}' 믹스를 ${ask} 되돌릴 수 없습니다.`, { ok: '지우기', danger: true });
    if (!ok) return;
    take.job?.cancel();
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
    mp3: async (take) => {
      if (take.job) return;
      if (!take.mp3) {
        const { done, cancel } = encodeMp3(take.blob, {
          sampleRate: take.sampleRate, onProgress: (ratio) => { take.job.ratio = ratio; },
        });
        take.job = { ratio: 0, cancel };
        frame();
        try {
          take.mp3 = await done;
        } catch {
          toast('MP3로 바꾸지 못했습니다. WAV로 저장해 주세요.', 5000);
          return;
        } finally {
          take.job = null;
          frame();
        }
      }
      download(take.mp3, `${safeName(take.name)}.mp3`);
      take.kept = true;
      toast(`'${take.name}' 믹스를 MP3 파일로 내보냈습니다.`);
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

  /** 매 화면마다: 들어 보는 자리, MP3로 바꾼 만큼 */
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
      const mp3 = row.querySelector('.take-mp3');
      const label = take.job ? `MP3 만드는 중 ${Math.floor(take.job.ratio * 100)}%` : 'MP3로 저장';
      if (mp3.textContent !== label) mp3.textContent = label;
      mp3.disabled = Boolean(take.job);
    });
  }

  return {
    /** 녹음한 믹스({ blob, seconds, sampleRate })를 한 줄 더한다. */
    add: (recorded) => {
      takes = [...takes, { ...recorded, id: newId('take'), name: defaultName(), kept: false, audio: null, url: null, mp3: null, job: null }];
      render();
    },
    frame,
    stop: () => takes.forEach(stop),
    hasUnsaved: () => takes.some((take) => !take.kept || take.job),
  };
};
