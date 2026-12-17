// DJ 타임라인 모드의 큰 화면. 인스펙터의 DJ 칸(dj.js)을 화면 위쪽에 크게 편 것이다. 왼쪽이 덱, 오른쪽이 믹서이고 아래에 효과음 패드가 있다.
// 가져온 곡에 디제잉 효과를 입히는 곳이라 덱은 하나다. 두 곡을 섞는 것은 플레이 모드(dj-play.js)가 맡는다.
//
// - 덱에는 프로젝트의 트랙 하나를 올리고, 프로젝트의 재생선을 그대로 쓴다.
// - 효과 노브와 터치 패드는 재생하는 동안 움직이고 정지할 때까지 붙잡는다. 녹화하면 그래프로 남는다(dj.js의 turn).
// - 믹서의 EQ와 볼륨 페이더, 덱의 M/S는 콘솔에 있는 것과 같은 값이다. 녹화에는 남지 않는다.
// - 레코드판을 잡으면 음악이 멈추고, 돌리면 그 빠르기대로 곡 소리가 앞뒤로 나며 재생선이 따라 움직인다. 떼면 그 자리에서 이어 재생한다.
//   정지하면 판이 느려지며 선다. 소리는 engine.js와 turntable.js가 낸다.
// - 파형을 누르거나 끌면 재생선을 그 자리로 옮긴다. 재생 중에는 손을 뗄 때 옮긴다.

import { bindMixControls, drawVertical, faderValue, setKnob } from './console.js';
import {
  bindPlatter, bindTouch, bindWave, channelHtml, clockText, createKnobs, createWave, eqHtml, icon, loopHtml, LOOPS, moveDeck, platterHtml,
  setText, showLoop, touchHtml, waveHtml,
} from './dj-deck.js';
import { CLIP_GAIN, dbAt, isFlat } from './envelope.js';
import { barSeconds, beatSeconds, clamp, clipEnd, dbToGain, formatDb, MAX_DB, projectEnd } from './project.js';

/* ---------- 모양 ---------- */

const deckHtml = () => `<section class="deck" data-side="a" aria-label="덱">
    <div class="deck-top">
      <label class="dj-lab" for="booth-track">대상</label>
      <select class="dj-track" id="booth-track" title="덱에 올려 효과를 걸 트랙. 재생하는 동안에는 바꿀 수 없습니다."></select>
      <output class="deck-time"></output>
      <button type="button" class="msr mute" data-act="mute" title="뮤트: 이 덱의 소리를 끕니다." aria-label="덱 뮤트">M</button>
      <button type="button" class="msr solo" data-act="solo" title="솔로: 이 덱만 듣습니다." aria-label="덱 솔로">S</button>
    </div>
    ${waveHtml('누르거나 끌면 재생선을 그 자리로 옮깁니다.')}
    <div class="deck-body">
      <div class="dj-knobs deck-knobs"></div>
      ${touchHtml('덱')}
      ${platterHtml('DJ', '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생 위치가 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.')}
    </div>
  </section>`;

const mixerHtml = () => `<section class="booth-mixer" aria-label="믹서">
    <div class="booth-channels">
      ${eqHtml('a', '덱', '콘솔의 EQ와 같은 값입니다(±12dB). 녹화에는 남지 않습니다.')}
      ${channelHtml('a', '덱', '콘솔의 볼륨 페이더와 같은 값입니다. 녹화에는 남지 않습니다.')}
    </div>
    <div class="booth-transport">
      <button type="button" class="cbtn" data-act="start" title="처음으로 (Home)" aria-label="처음으로">${icon('rewind')}</button>
      <button type="button" class="cbtn play booth-play" data-act="play" title="재생 / 정지 (Space)">${icon('play')}</button>
    </div>
    <div class="booth-transport">${loopHtml('덱')}</div>
  </section>`;

/* ---------- 파형 ---------- */

/** 프로젝트 처음부터 span초까지 트랙의 파형 높이(0~1)를 width칸으로. 클립 게인까지 곱한, 들리는 크기다. */
const waveOf = (clips, library, span, width) => {
  const heights = new Float32Array(width);
  clips.forEach((clip) => {
    const source = library.get(clip.sourceId);
    if (!source) return;
    const { peaks, perPeak } = source;
    const flat = isFlat(clip.gain);
    const last = Math.min(width, Math.ceil((clipEnd(clip) / span) * width));
    for (let x = Math.floor((clip.start / span) * width); x < last; x += 1) {
      const from = clip.offset + Math.max(0, (x * span) / width - clip.start);   // 늘인 소리 안의 자리
      const p0 = Math.floor(from / clip.ratio / perPeak);
      const p1 = Math.max(p0 + 1, Math.ceil((from + span / width) / clip.ratio / perPeak));
      let max = 0;
      for (let p = p0; p < p1 && p < peaks.length; p += 1) if (peaks[p] > max) max = peaks[p];
      const gain = flat ? 1 : dbToGain(dbAt(clip.gain, from, CLIP_GAIN));
      heights[x] = Math.max(heights[x], Math.min(1, max * gain));
    }
  });
  return heights;
};

/* ---------- 큰 화면 ---------- */

/**
 * @param {object} deps dj.js가 넘기는 것들. host는 createDj가 받은 것 그대로다.
 *   root: 이 화면의 덱과 믹서를 그릴 곳, target(): 덱에 올린 트랙, choose(id): 덱에 올리기,
 *   fillTracks(select, track): 트랙 고르기 칸 채우기, fx: 효과 노브와 터치 패드가 쓸 { read, write, live, how }
 */
export const createBooth = ({ host, root, target, choose, fillTracks, fx }) => {
  const { engine, library, view, actions } = host;
  root.innerHTML = deckHtml() + mixerHtml();

  const at = (selector) => root.querySelector(selector);
  const deck = at('.deck');
  const mixer = at('.booth-mixer');
  const wave = at('.deck-wave');
  const fader = at('.fader');
  const db = at('.booth-db');
  const select = at('#booth-track');
  const timeOut = at('.deck-time');
  const meter = at('.vmeter canvas');
  const playButton = at('.booth-play');
  const loopButton = at('[data-act="loop"]');
  const knobs = createKnobs(at('.deck-knobs'), fx);
  const drawWave = createWave(wave);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  bindTouch(deck, fx);
  select.addEventListener('change', () => choose(select.value));

  /** 덱의 파형과 레코드판이 보이는 전체 길이(초). 클립이 없으면 네 마디 */
  const span = () => projectEnd(host.getProject()) || barSeconds(host.getProject()) * 4;

  /* ---------- 재생선 옮기기: 파형 ---------- */

  let scrub = null;   // 끄는 동안의 자리(초). 재생 중에는 손을 뗄 때 한 번만 옮겨 소리가 잘게 끊기지 않게 한다.
  const playhead = () => scrub ?? view.playhead;

  bindWave(wave, (ratio, done) => {
    scrub = ratio * span();
    if (done || !engine.isPlaying()) host.seek(scrub);
    if (done) scrub = null;
  });

  /* ---------- 레코드판 ---------- */

  let slip = 0;        // 판의 각도가 재생선보다 앞서 있는 만큼(초). 정지하면 재생선은 시작한 자리로 가도 판은 돌던 데서 이어 선다.
  let spin = null;     // 정지한 뒤 판이 느려지며 서는 동안 { from(그때의 slip), since(ms), seconds }

  /** 정지했다. 판은 at(초)에서 seconds초 동안 느려지며 선다. 재생선은 이미 시작한 자리로 돌아가 있다. */
  const coast = (stopped, seconds) => {
    if (stopped === null || still.matches) return;
    slip += stopped - view.playhead;
    spin = seconds ? { from: slip, since: performance.now(), seconds } : null;
  };

  /** 판의 각도(초로 센 것). 빠르기가 곧게 줄어드는 동안 나아간 거리는 t - t²/2T다. */
  const platterTime = (now) => {
    if (engine.isPlaying()) spin = null;   // 서기 전에 다시 재생하면 바로 제 빠르기로 돈다
    if (spin) {
      const t = Math.min((performance.now() - spin.since) / 1000, spin.seconds);
      slip = spin.from + t - (t * t) / (2 * spin.seconds);
      if (t >= spin.seconds) spin = null;
    }
    return now + slip;
  };

  // 재생 중이면 잡는 순간 음악이 멈추고, 돌리는 빠르기대로 곡 소리가 앞뒤로 나고, 떼면 그 자리에서 이어 재생한다.
  // 정지 중에는 소리를 들으며 재생선만 옮긴다.
  let hand = 0;            // 손이 판을 둔 자리(초)
  let wasPlaying = false;
  bindPlatter(deck, {
    grab: () => {
      if (engine.isHeld()) return false;
      spin = null;
      wasPlaying = engine.isPlaying();
      hand = engine.grab(view.playhead);
      return true;
    },
    turn: (seconds) => {
      if (!engine.isHeld()) return;   // 잡고 있는 사이 정지하거나 다른 자리로 옮겼으면 판을 놓친 것이다
      hand = clamp(hand + seconds, 0, span());
      engine.turn(hand);
      if (!wasPlaying) host.seek(hand);   // 재생 중에는 화면을 그릴 때마다 재생선이 따라온다(main.js의 frame)
    },
    release: () => {
      const from = engine.release();
      if (from !== null) view.playFrom = from;   // 정지하면 돌아올 자리. 재생 중에 재생선을 옮겼을 때와 같다.
    },
  });

  /* ---------- 믹서: EQ와 볼륨은 콘솔과 같은 값을 바꾼다 ---------- */

  bindMixControls(mixer, (el, value, final) => {
    const track = target();
    if (!track) return;
    if (el === fader) db.textContent = formatDb(value);
    actions.mix(track.id, el.dataset.k, value, final);
  });

  /* ---------- 재생과 반복 ---------- */

  let beats = 4;   // 반복을 켤 때 쓸 길이(박)

  /** 지금 반복 길이(박). 반복을 켜 두었으면 그 구간의 길이다. */
  const loopBeats = () => {
    const project = host.getProject();
    const { on, start, end } = project.loop;
    return on ? Math.round(((end - start) / beatSeconds(project)) * 100) / 100 : beats;
  };

  const toggleLoop = () => {
    const project = host.getProject();
    if (project.loop.on) {
      actions.setLoop({ ...project.loop, on: false });
      return;
    }
    const beat = beatSeconds(project);
    const start = Math.floor(view.playhead / beat + 1e-6) * beat;
    actions.setLoop({ on: true, start, end: start + beats * beat });
  };

  const resizeLoop = (dir) => {
    const now = loopBeats();
    const next = dir > 0 ? LOOPS.find((n) => n > now) : LOOPS.findLast((n) => n < now);
    if (!next) return;
    beats = next;
    const project = host.getProject();
    const { on, start } = project.loop;
    if (!on) {
      render();
      return;
    }
    const length = next * beatSeconds(project);
    const head = view.playhead;
    actions.setLoop({ on, start, end: start + length });
    // 짧게 줄여 재생선이 구간 밖에 남으면 박을 지키며 구간 안으로 옮긴다. 그대로 두면 반복을 빠져나간다.
    if (engine.isPlaying() && head >= start + length) host.seek(start + ((head - start) % length));
  };

  const acts = {
    start: () => host.seek(0),
    play: () => host.togglePlay(),
    loop: toggleLoop,
    shorter: () => resizeLoop(-1),
    longer: () => resizeLoop(1),
  };

  root.addEventListener('click', (event) => {
    const act = event.target.closest('button[data-act]')?.dataset.act;
    if (!act) return;
    if (acts[act]) acts[act]();
    else if (target()) actions.toggleTrack(target().id, act);   // 덱의 M, S
  });

  /* ---------- 그리기 ---------- */

  const renderWave = () => {
    const { clips } = host.getProject();
    const track = target();
    drawWave([clips, track?.id, span()], track?.color ?? '#77777d', (width) => (
      waveOf(clips.filter((clip) => clip.trackId === track?.id), library, span(), width)));
  };

  /** 트랙, 콘솔 값, 반복, 파형을 다시 그린다. 프로젝트가 바뀔 때마다 부른다. */
  function render() {
    const track = target();
    const playing = engine.isPlaying();
    const { loop } = host.getProject();

    fillTracks(select, track);
    [deck, mixer].forEach((part) => {
      part.classList.toggle('empty', !track);
      part.style.setProperty('--c', track?.color ?? '#77777d');
    });
    deck.querySelectorAll('.msr').forEach((button) => {
      button.disabled = !track;
      button.setAttribute('aria-pressed', String(Boolean(track?.[button.dataset.act])));
    });
    mixer.querySelectorAll('.knob:not(.turning)').forEach((knob) => {
      const value = track?.eq[knob.dataset.k.slice(3)] ?? 0;
      if (Number(knob.dataset.value) !== value) setKnob(knob, value);
    });
    const volume = track?.volume ?? 0;
    fader.value = faderValue(volume);
    fader.disabled = !track;
    db.textContent = formatDb(Math.min(volume, MAX_DB));
    showLoop(wave, loop.on ? loop.start / span() : null, loop.end / span());
    renderWave();

    playButton.querySelector('use').setAttribute('href', `img/icons.svg#${playing ? 'stop' : 'play'}`);
    playButton.setAttribute('aria-label', playing ? '정지' : '재생');
    const length = loopBeats();
    loopButton.setAttribute('aria-pressed', String(loop.on));
    loopButton.setAttribute('aria-label', `${length}박 반복`);
    loopButton.querySelector('b').textContent = String(length);
    at('[data-act="shorter"]').disabled = length <= LOOPS[0];
    at('[data-act="longer"]').disabled = length >= LOOPS[LOOPS.length - 1];
  }

  /** 매 화면마다: 레코드판, 바늘, 파형의 재생선, 노브, 미터 */
  const frame = () => {
    const now = playhead();
    const total = span();
    // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
    const turned = platterTime(now);
    moveDeck(deck, now / total, still.matches && engine.isPlaying() && !engine.isHeld() && scrub === null ? null : turned);
    setText(timeOut, `${clockText(now)} / ${clockText(total)}`);
    knobs.draw();
    const track = target();
    drawVertical(meter, (track && host.levelOf(track.id)) || { shown: [], peak: -Infinity });
  };

  // 창이나 패널 크기가 바뀌면 파형을 새 폭으로 다시 그린다.
  new ResizeObserver(() => {
    if (!root.hidden) renderWave();
  }).observe(root);

  return { render, frame, coast };
};
