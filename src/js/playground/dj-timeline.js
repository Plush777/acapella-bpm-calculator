// DJ 타임라인. 트랙 화면 위에 펴는 디제잉 효과 판이다. 컨트롤 바의 'DJ 타임라인' 단추로 켜고 끈다(main.js).
// 두 곡을 섞는 것은 DJ 모드(dj-play.js)가 맡는다.
//
// - 재생, 자리, 반복, EQ, 볼륨은 여기에 두지 않는다. 컨트롤 바와 콘솔의 것을 그대로 쓴다. 그래서 들리는 것도 M, S를 따르는 프로젝트 전체다.
// - 효과 노브와 터치 패드는 트랙 화면에서 고른 트랙에 건다. 재생하는 동안 움직이고 정지할 때까지 붙잡는다. 녹화하면 그래프로 남는다(dj.js).
//   효과 노브 다섯은 맨 위에 가로 한 줄로 놓고, 값 양옆의 화살표(< 0% >)나 단축키(Q W E R T)로 한 단계씩 돌린다.
// - 가운데에는 REC와 효과를 걸 트랙의 이름, 녹화 상태를 둔다.
// - 레코드판은 재생선을 따라 돈다. 잡으면 음악이 멈추고, 돌리면 그 빠르기대로 곡 소리가 앞뒤로 난다. 떼면 그 자리에서 이어 재생한다.
//   소리는 engine.js와 turntable.js가 낸다.

import { bindPlatter, bindTouch, createKnobs, fxKeysOf, fxRowHtml, icon, moveDeck, platterHtml, setText, touchHtml } from './dj-deck.js';
import { clamp, projectEnd } from './project.js';

const panelHtml = () => `<div class="booth-fx">${fxRowHtml('a', '고른 트랙')}</div>
  <section class="deck djt-deck" aria-label="터치 패드와 레코드판">
    <div class="deck-body">
      ${touchHtml('고른 트랙')}
      <div class="djt-rec">
        <p class="djt-target" title="효과 노브와 터치 패드가 걸리는 트랙입니다. 트랙 화면에서 다른 트랙을 누르면 바뀝니다."><i></i><span></span></p>
        <button type="button" class="dj-rec" aria-pressed="false">${icon('record')}REC</button>
        <p class="dj-status" aria-live="polite"></p>
      </div>
      ${platterHtml('DJ', '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생선이 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.')}
    </div>
  </section>`;

/**
 * @param {object} deps host: createDj가 받은 것 그대로다. root: 판을 그릴 곳, fx: 효과 노브와 터치 패드가 쓸 { read, write, live, how }
 */
export const createTimeline = ({ host, root, fx }) => {
  const { engine, view } = host;
  root.innerHTML = panelHtml();

  const deck = root.querySelector('.deck');
  const target = root.querySelector('.djt-target');
  const targetName = target.querySelector('span');
  const knobs = createKnobs(root.querySelector('.deck-knobs'), { ...fx, steps: 'arrows', keys: fxKeysOf('a') });
  const touch = bindTouch(deck, fx);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  /**
   * 효과를 걸 트랙: 트랙 화면에서 고른 트랙. 아직 고르지 않았으면 소리가 있는 첫 트랙('DJ 효과음' 트랙은 빼고)이다.
   * 트랙이 하나도 없으면 null
   */
  const track = () => {
    const { tracks, clips } = host.getProject();
    return tracks.find(({ id }) => id === view.track)
      ?? tracks.find(({ id, djPads }) => !djPads && clips.some((clip) => clip.trackId === id))
      ?? tracks[0]
      ?? null;
  };

  /* ---------- 레코드판 ---------- */

  // 재생 중이면 잡는 순간 음악이 멈추고, 돌리는 빠르기대로 곡 소리가 앞뒤로 나고, 떼면 그 자리에서 이어 재생한다.
  // 정지 중에는 소리를 들으며 재생선만 옮긴다.
  let hand = 0;   // 손이 판을 둔 자리(초)
  bindPlatter(deck, {
    grab: () => {
      if (engine.isHeld()) return false;
      host.claimSound();   // 판을 잡아 내는 소리도 다른 창과 겹치지 않게
      hand = engine.grab(view.playhead);
      return true;
    },
    turn: (seconds) => {
      if (!engine.isHeld()) return;   // 잡고 있는 사이 정지하거나 다른 자리로 옮겼으면 판을 놓친 것이다
      hand = clamp(hand + seconds, 0, Math.max(projectEnd(host.getProject()), hand));
      engine.turn(hand);
      if (!engine.isPlaying()) host.scrub(hand);   // 재생 중이면 재생선이 판을 따라온다(main.js의 frame)
    },
    release: () => engine.release(),
  });

  /* ---------- 그리기 ---------- */

  let shown;   // 지난 화면에 보인 트랙. 트랙을 고르는 것은 다시 그리지 않고 표시만 바꾸므로 매 화면마다 견준다.

  const renderTarget = () => {
    const now = track();
    if (now === shown) return;
    shown = now;
    const { tracks } = host.getProject();
    deck.style.setProperty('--c', now?.color ?? '#77777d');
    deck.classList.toggle('empty', !now);
    setText(targetName, now ? `${tracks.indexOf(now) + 1}. ${now.name}` : '트랙 없음');
  };

  return {
    track,
    /** 단축키로 효과 노브 key를 한 단계 돌린다. dir은 1이나 -1(Shift) */
    step: knobs.step,
    render: () => {
      shown = undefined;   // 트랙 순서가 바뀌면 번호도 바뀐다
      renderTarget();
    },
    /** 매 화면마다: 효과를 걸 트랙, 레코드판과 바늘, 노브, 터치 패드 */
    frame: () => {
      renderTarget();
      const now = view.playhead;
      const end = projectEnd(host.getProject());
      // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
      moveDeck(deck, end ? now / end : 0, still.matches && engine.isPlaying() && !engine.isHeld() ? null : now);
      knobs.draw();
      touch.draw();
    },
  };
};
