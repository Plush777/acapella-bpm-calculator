// DJ 타임라인 모드의 덱. 가져온 곡에 디제잉 효과를 입히는 곳이라 덱은 하나다. 두 곡을 섞는 것은 플레이 모드(dj-play.js)가 맡는다.
//
// - 덱에는 프로젝트의 트랙 하나를 올리고, 재생하면 그 트랙만 들린다. 트랙 화면의 M, S는 따르지 않는다.
//   '함께 듣기'를 켜면 다른 트랙도 M, S대로 같이 들린다. 반주에 맞춰 효과를 넣을 때 쓰고, 효과와 녹화는 그대로 덱의 트랙에만 걸린다.
// - 재생, 자리, 반복 구간은 덱이 따로 가진다. 컨트롤 바(프로젝트 재생)와 서로 건드리지 않는다.
//   소리가 겹치지 않도록, 한쪽을 재생하면 다른 쪽은 멈춘다.
// - 정지하면 판이 느려지며 선 자리에 그대로 선다. 트랙 끝에 닿으면 스스로 멈춘다.
// - 효과 노브와 터치 패드는 덱이 재생하는 동안 움직이고 정지할 때까지 붙잡는다. 녹화하면 그래프로 남는다(dj.js).
//   효과 노브 다섯은 덱 위(DJ 화면 머리 줄 바로 아래)에 가로 한 줄로 놓는다.
// - 오른쪽 세로 믹서의 EQ와 볼륨 페이더는 콘솔의 그 트랙 칸과 같은 값이고 모양도 같다. 녹화에는 남지 않는다.
// - 효과 노브와 세로 믹서의 EQ는 플레이 모드처럼 아래의 단계 단추나 단축키(덱 A와 같은 Q W E R T, Z C V)로 한 단계씩 돌린다.
// - 덱에 올린 트랙에 소리(클립)가 없으면 함께 듣기, 처음으로, 재생, 반복을 끈다.
// - 레코드판을 잡으면 음악이 멈추고, 돌리면 그 빠르기대로 곡 소리가 앞뒤로 난다. 떼면 그 자리에서 이어 재생한다.
//   소리는 engine.js와 turntable.js가 낸다.

import { bindMixControls, drawStripMeter, eqRowHtml, faderHtml, faderValue, setKnob } from './console.js';
import {
  addEqSteps, bindPlatter, bindTouch, bindWave, clockText, createKnobs, createWave, eqKeysOf, escapeHtml, fxKeysOf, fxRowHtml, icon, knobAt, knobValueAt,
  loopHtml, LOOPS, moveDeck, platterHtml, setText, showEqSteps, showLoop, stepFrom, touchHtml, waveHtml,
} from './dj-deck.js';
import { CLIP_GAIN, dbAt, isFlat } from './envelope.js';
import { barSeconds, beatSeconds, clamp, clipEnd, dbToGain, formatDb, MAX_DB } from './project.js';

/* ---------- 모양 ---------- */

const EQ_KEYS = eqKeysOf('a');   // 세로 믹서의 EQ 단축키. 플레이 모드의 덱 A와 같다.

const deckHtml = () => `<section class="deck" data-side="a" aria-label="덱">
    <div class="deck-top">
      <label class="dj-lab" for="booth-track">트랙</label>
      <select class="dj-track" id="booth-track" title="덱에 올릴 트랙. 효과와 녹화는 이 트랙에 걸립니다. 덱을 재생하는 동안에는 바꿀 수 없습니다."></select>
      <button type="button" class="cbtn booth-with" data-act="others" aria-pressed="false"
        title="켜면 다른 트랙도 함께 들립니다(트랙 화면의 M, S대로). 반주에 맞춰 효과를 넣을 때 씁니다. 효과와 녹화는 덱에 올린 트랙에만 걸립니다.">함께 듣기</button>
      <span class="booth-transport" role="group" aria-label="덱 재생">
        <button type="button" class="cbtn" data-act="start" title="트랙의 소리가 시작하는 곳으로 (Home)" aria-label="덱 처음으로">${icon('rewind')}</button>
        <button type="button" class="cbtn play booth-play" data-act="play" title="덱 재생 / 정지 (Space)">${icon('play')}</button>
      </span>
      ${loopHtml('덱')}
      <output class="deck-time"></output>
    </div>
    ${waveHtml('누르거나 끌면 덱의 재생 위치를 그 자리로 옮깁니다.')}
    <div class="deck-body">
      ${touchHtml('덱')}
      ${platterHtml('DJ', '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생 위치가 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.')}
      <div class="booth-strip" role="group" aria-label="덱 믹서"
        title="콘솔의 이 트랙 칸과 같은 값입니다. 녹화에는 남지 않습니다. EQ는 노브 아래 칸 다섯을 누르거나 ${EQ_KEYS.high}(HI), ${EQ_KEYS.mid}(MID), ${EQ_KEYS.low}(LO) 키로 한 단계씩 키우고, Shift와 함께 누르면 깎습니다.">
        ${eqRowHtml('덱', { low: 0, mid: 0, high: 0 })}
        ${faderHtml('덱', 0)}
      </div>
    </div>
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

/* ---------- 덱 ---------- */

/**
 * @param {object} deps dj.js가 넘기는 것들. host는 createDj가 받은 것 그대로다.
 *   root: 덱을 그릴 곳, fx: 효과 노브와 터치 패드가 쓸 { read, write, live, how },
 *   onStart(): 재생을 시작했다, onStopping(): 곧 멈춘다(붙잡은 효과 값을 아직 읽을 수 있다), onStopped(): 멈췄다,
 *   onChange(): 다시 그렸다(올린 트랙이 바뀌었을 수 있어 REC 단추를 다시 그린다)
 */
export const createBooth = ({ host, root, fx, onStart, onStopping, onStopped, onChange }) => {
  const { engine, library, view, actions } = host;
  root.innerHTML = `<div class="booth-fx">${fxRowHtml('a', '덱')}</div>${deckHtml()}`;   // 효과 노브 줄은 덱 위에 전체 너비로

  const at = (selector) => root.querySelector(selector);
  const deck = at('.deck');
  const strip = at('.booth-strip');
  const wave = at('.deck-wave');
  const fader = at('.fader');
  const db = strip.querySelector('[data-out="volume"]');
  const select = at('#booth-track');
  const timeOut = at('.deck-time');
  const playButton = at('.booth-play');
  const loopButton = at('[data-act="loop"]');
  const othersButton = at('[data-act="others"]');
  const startButton = at('[data-act="start"]');
  const shorterButton = at('[data-act="shorter"]');
  const longerButton = at('[data-act="longer"]');
  const knobs = createKnobs(at('.booth-fx .deck-knobs'), { ...fx, steps: true, keys: fxKeysOf('a') });
  addEqSteps(strip.querySelector('.eq'), '덱', EQ_KEYS);
  const drawWave = createWave(wave);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touch = bindTouch(deck, fx);

  /* ---------- 덱에 올린 트랙 ---------- */

  let loaded = null;     // 올린 트랙 id
  let chosen = false;    // 사용자가 덱에서 직접 골랐는지. 아니면 소리 없는 트랙 대신 소리 있는 트랙을 올린다.
  let seen = null;       // 지난번에 덱을 열 때 트랙 화면에서 고른 상태였던 트랙. 그 뒤 새로 골랐으면 그 트랙을 올린다.

  const track = () => host.getProject().tracks.find(({ id }) => id === loaded) ?? null;
  const clipsOf = (id) => host.getProject().clips.filter((clip) => clip.trackId === id);
  /** 덱에 올린 트랙에 소리(클립)가 있는지 */
  const hasSound = () => clipsOf(loaded).length > 0;

  /** 덱의 전체 길이(초): 프로젝트 처음부터 이 트랙의 마지막 클립 끝까지. 클립이 없으면 네 마디 */
  const span = () => Math.max(0, ...clipsOf(loaded).map(clipEnd)) || barSeconds(host.getProject()) * 4;

  /** 트랙의 소리가 시작하는 곳(초) */
  const cue = () => {
    const starts = clipsOf(loaded).map((clip) => clip.start);
    return starts.length ? Math.min(...starts) : 0;
  };

  const load = (id) => {
    loaded = id;
    place = cue();
    coast = null;
    loopFrom = null;
  };

  /** 알아서 올릴 트랙: 트랙 화면에서 새로 고른 트랙, 올려 둔 트랙, 소리가 있는 첫 트랙 순서다. 효과음 트랙은 뺀다. */
  const best = () => {
    const { tracks } = host.getProject();
    const songs = tracks.filter(({ id, djPads }) => !djPads && clipsOf(id).length);
    return (view.track !== seen && songs.find(({ id }) => id === view.track))
      || songs.find(({ id }) => id === loaded)
      || songs[0]
      || track()
      || tracks[0]
      || null;
  };

  /** 덱을 편다. */
  const open = () => {
    const next = best();
    seen = view.track;
    if (next?.id !== loaded) {
      chosen = false;
      load(next?.id ?? null);
    }
  };

  select.addEventListener('change', () => {
    if (engine.isDeckPlaying()) return;
    chosen = true;
    load(select.value);
    render();
  });

  /* ---------- 재생 ---------- */

  let place = 0;         // 덱의 자리(초). 재생 중에는 engine이 알려 주는 자리를 따라간다.
  let coast = null;      // 정지한 뒤 판이 느려지며 서는 동안 { from(초), since(ms), seconds }
  let scrub = null;      // 파형을 끄는 동안의 자리(초). 재생 중에는 손을 뗄 때 한 번만 옮겨 소리가 잘게 끊기지 않게 한다.
  let loopFrom = null;   // 반복 구간이 시작하는 자리(초). 반복을 껐으면 null
  let beats = 4;         // 반복 길이(박)
  let others = false;    // 다른 트랙도 함께 들을지(함께 듣기). 페이지를 다시 열면 꺼진다.

  const loopNow = () => ({
    on: loopFrom !== null, start: loopFrom ?? 0, end: (loopFrom ?? 0) + beats * beatSeconds(host.getProject()),
  });
  const owner = () => ({ trackId: loaded, loop: loopNow, others: () => others });

  /** 덱의 지금 자리(초). 판이 서는 동안에는 빠르기가 곧게 줄어드니 나아간 거리는 t - t²/2T다. */
  const head = () => {
    const playing = engine.deckPosition();
    if (playing !== null) {
      place = playing;
    } else if (coast) {
      const t = Math.min((performance.now() - coast.since) / 1000, coast.seconds);
      place = Math.min(span(), coast.from + t - (t * t) / (2 * coast.seconds));
      if (t >= coast.seconds) coast = null;
    }
    return place;
  };

  const play = () => {
    if (!clipsOf(loaded).length) {
      host.toast(track()
        ? `'${track().name}' 트랙에는 소리가 없습니다. 덱에서 다른 트랙을 고르거나, 아래 트랙 화면에 오디오 파일을 끌어 놓으세요.`
        : '덱에 올릴 트랙이 없습니다. 아래 트랙 화면에 오디오 파일을 끌어 놓으세요.', 4000);
      return;
    }
    host.stopProject();
    const from = head() >= span() - 0.02 ? cue() : place;   // 끝에 서 있으면 처음부터
    coast = null;
    engine.playDeck(from, owner());
    host.claimSound();   // 다른 브라우저 창의 소리는 멈추게 한다
    onStart();
  };

  /** 정지. brake면 판이 느려지며 서는 소리를 내고, 아니면 바로 조용해진다. */
  const stop = ({ brake = true } = {}) => {
    if (!engine.isDeckPlaying()) return;
    onStopping();
    place = Math.min(span(), engine.deckPosition());
    const seconds = engine.stop({ brake });
    coast = seconds ? { from: place, since: performance.now(), seconds } : null;
    onStopped();
  };

  const toggle = () => (engine.isDeckPlaying() ? stop() : play());

  /** 덱의 자리를 time초로 옮긴다. 재생 중이면 거기서 이어 재생한다. */
  const seek = (time) => {
    place = clamp(time, 0, span());
    coast = null;
    if (engine.isDeckPlaying()) engine.playDeck(place, owner());
  };

  const toStart = () => seek(cue());

  bindWave(wave, (ratio, done) => {
    scrub = ratio * span();
    if (done || !engine.isDeckPlaying()) seek(scrub);
    if (done) scrub = null;
  });

  /* ---------- 레코드판 ---------- */

  // 재생 중이면 잡는 순간 음악이 멈추고, 돌리는 빠르기대로 곡 소리가 앞뒤로 나고, 떼면 그 자리에서 이어 재생한다.
  // 정지 중에는 소리를 들으며 자리만 옮긴다.
  let hand = 0;            // 손이 판을 둔 자리(초)
  bindPlatter(deck, {
    grab: () => {
      if (engine.isHeld()) return false;
      host.stopProject();
      host.claimSound();   // 판을 잡아 내는 소리도 다른 창과 겹치지 않게
      const from = head();
      coast = null;
      hand = engine.grab(from, owner());
      return true;
    },
    turn: (seconds) => {
      if (!engine.isHeld()) return;   // 잡고 있는 사이 정지하거나 다른 자리로 옮겼으면 판을 놓친 것이다
      hand = clamp(hand + seconds, 0, span());
      engine.turn(hand);
      if (!engine.isDeckPlaying()) place = hand;
    },
    release: () => engine.release(),
  });

  /* ---------- 반복 ---------- */

  /** 바꾼 반복 구간을 재생 중인 소리와 화면에 반영한다. */
  const applyLoop = (fold = false) => {
    if (engine.isDeckPlaying()) engine.refresh({ fold });
    render();
  };

  const toggleLoop = () => {
    const beat = beatSeconds(host.getProject());
    loopFrom = loopFrom === null ? Math.floor(head() / beat + 1e-6) * beat : null;
    applyLoop();
  };

  const resizeLoop = (dir) => {
    const next = LOOPS[LOOPS.indexOf(beats) + dir];
    if (!next) return;
    beats = next;
    applyLoop(true);   // 짧게 줄여 바늘이 구간 밖에 남으면 안으로 옮긴다. 그대로 두면 반복을 빠져나간다.
  };

  const toggleOthers = () => {
    others = !others;
    engine.syncMix();   // 다른 트랙은 늘 함께 돌고 있으므로 소리 크기만 바뀐다
    render();
  };

  const acts = { start: toStart, play: toggle, others: toggleOthers, loop: toggleLoop, shorter: () => resizeLoop(-1), longer: () => resizeLoop(1) };
  root.addEventListener('click', (event) => acts[event.target.closest('button[data-act]')?.dataset.act]?.());

  /* ---------- 세로 믹서: EQ와 볼륨은 콘솔과 같은 값을 바꾼다 ---------- */

  bindMixControls(strip, (el, value, final) => {
    if (!track()) return;
    if (el === fader) db.textContent = formatDb(value);
    else showEqSteps(el);
    actions.mix(loaded, el.dataset.k, value, final);
  });

  /** EQ 노브를 자리 at(0~1)에 놓는다. 단계 단추와 단축키가 쓰고, 한 번이 실행 취소 한 번이다. */
  const placeEq = (knob, at) => {
    if (!track()) return;
    const value = knobValueAt(knob, at);
    setKnob(knob, value);
    showEqSteps(knob);
    actions.mix(loaded, knob.dataset.k, value, true);
  };
  strip.addEventListener('click', (event) => {
    const button = event.target.closest('.dj-step');
    if (button) placeEq(button.closest('.knob-cell').querySelector('.knob'), Number(button.dataset.at));
  });

  /**
   * 단축키 하나(dj-deck.js의 knobKeyOf가 찾은 것)로 한 단계 돌린다. dir은 1(오른쪽, 키우기)이나 -1(Shift, 왼쪽).
   * 효과 노브는 마우스로 돌릴 때처럼 덱을 재생하는 동안에만 움직인다.
   */
  const nudge = ({ fx: key, eq: band }, dir) => {
    if (key) {
      knobs.step(key, dir);
      return;
    }
    const knob = strip.querySelector(`.knob[data-k="eq.${band}"]`);
    const next = stepFrom(knobAt(knob), dir);
    if (next !== null) placeEq(knob, next);
  };
  strip.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.vmeter, .peak')) host.clearPeak(loaded);
  });

  /* ---------- 그리기 ---------- */

  const renderWave = () => {
    drawWave([host.getProject().clips, loaded, span()], track()?.color ?? '#77777d', (width) => waveOf(clipsOf(loaded), library, span(), width));
  };

  /** 트랙, 콘솔 값, 반복, 파형을 다시 그린다. 프로젝트가 바뀔 때마다 부른다. */
  function render() {
    // 올린 트랙을 지웠거나, 아직 소리가 없는 트랙을 알아서 올려 둔 사이 다른 트랙에 소리가 생겼으면 다시 정한다.
    if (!track() || (!chosen && !clipsOf(loaded).length)) {
      stop({ brake: false });
      const next = best()?.id ?? null;
      chosen = false;
      if (next !== loaded) load(next);
    }
    const now = track();
    const playing = engine.isDeckPlaying();
    const loop = loopNow();

    const { tracks } = host.getProject();
    select.innerHTML = (now ? '' : '<option value="" selected>트랙 없음</option>')
      + tracks.map(({ id, name }, i) => `<option value="${id}"${id === loaded ? ' selected' : ''}>${i + 1}. ${escapeHtml(name)}</option>`).join('');
    select.disabled = playing || !now;   // 효과를 붙잡은 채 트랙을 바꾸면 어느 트랙 효과인지 헷갈린다
    deck.classList.toggle('empty', !now);
    deck.style.setProperty('--c', now?.color ?? '#77777d');
    strip.querySelectorAll('.knob:not(.turning)').forEach((knob) => {
      const value = now?.eq[knob.dataset.k.slice(3)] ?? 0;
      if (Number(knob.dataset.value) !== value) setKnob(knob, value);
      showEqSteps(knob);
    });
    const volume = now?.volume ?? 0;
    fader.value = faderValue(volume);
    db.textContent = formatDb(Math.min(volume, MAX_DB));
    showLoop(wave, loop.on ? loop.start / span() : null, loop.end / span());
    renderWave();

    // 소리가 없는 트랙이면 재생 줄을 끈다. 재생 중에 클립을 지웠으면 멈출 수 있게 둔다.
    const off = !hasSound() && !playing;
    [othersButton, startButton, playButton, loopButton].forEach((button) => { button.disabled = off; });
    playButton.querySelector('use').setAttribute('href', `img/icons.svg#${playing ? 'stop' : 'play'}`);
    playButton.setAttribute('aria-label', playing ? '덱 정지' : '덱 재생');
    othersButton.setAttribute('aria-pressed', String(others));
    loopButton.setAttribute('aria-pressed', String(loop.on));
    loopButton.setAttribute('aria-label', `${beats}박 반복`);
    loopButton.querySelector('b').textContent = String(beats);
    shorterButton.disabled = off || beats === LOOPS[0];
    longerButton.disabled = off || beats === LOOPS[LOOPS.length - 1];
    onChange?.();
  }

  /** 매 화면마다: 레코드판, 바늘, 파형의 재생선, 노브, 미터 */
  const frame = () => {
    const total = span();
    const real = head();
    const now = scrub ?? real;
    // 트랙 끝까지 다 들려줬다. 반복하는 동안에는 구간 끝에서 되돌아가므로 멈추지 않는다.
    if (engine.isDeckPlaying() && !engine.isHeld() && real >= total && engine.passBounds().to === Infinity) stop({ brake: false });
    // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
    const auto = engine.isDeckPlaying() || coast;
    moveDeck(deck, now / total, still.matches && auto && !engine.isHeld() && scrub === null ? null : now);
    setText(timeOut, `${clockText(now)} / ${clockText(total)}`);
    knobs.draw();
    touch.draw();
    drawStripMeter(strip, host.levelOf(loaded));
  };

  // 창이나 패널 크기가 바뀌면 파형을 새 폭으로 다시 그린다.
  new ResizeObserver(() => {
    if (!root.hidden) renderWave();
  }).observe(root);

  return {
    render,
    frame,
    open,
    track,
    head,
    toggle,
    stop,
    toStart,
    toggleLoop,
    /** 단축키로 효과 노브나 세로 믹서의 EQ를 한 단계 돌린다. control은 knobKeyOf가 찾은 것, dir은 1이나 -1(Shift) */
    nudge,
    hasSound,
    isLooping: () => loopFrom !== null,
    /** 화면에 보이는 재생 자리(초). 파형을 끄는 동안에는 손이 있는 자리다. 올린 트랙이 없으면 null */
    needle: () => (track() ? scrub ?? head() : null),
    /** 다른 프로젝트로 옮겨 간다. 다음에 펼 때 새로 올린다. */
    eject: () => {
      stop({ brake: false });
      load(null);
      chosen = false;
      seen = null;
    },
  };
};
