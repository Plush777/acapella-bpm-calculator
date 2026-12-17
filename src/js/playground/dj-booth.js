// DJ 크게 보기. 인스펙터의 DJ 칸(dj.js)을 화면 위쪽에 크게 편 것이다. 왼쪽부터 덱 A, 믹서, 덱 B이고 아래에 효과음 패드가 있다.
//
// - 덱마다 트랙 하나를 올린다. 두 덱은 프로젝트의 재생선 하나를 함께 쓴다. 따로 재생하지 않고, 섞는 것은 믹서로 한다.
// - 효과 노브, 터치 패드, 크로스페이더는 재생하는 동안 움직이고 정지할 때까지 붙잡는다. 녹화하면 그래프로 남는다(dj.js의 turn).
//   크로스페이더는 두 트랙의 볼륨 그래프와 따로 소리를 줄이고, 녹화할 때만 볼륨 그래프에 더해 남긴다.
// - 믹서의 EQ와 볼륨 페이더, 덱의 M/S는 콘솔에 있는 것과 같은 값이다. 녹화에는 남지 않는다.
// - 레코드판을 잡으면 음악이 멈추고, 돌리면 그 빠르기대로 곡 소리가 앞뒤로 나며 재생선이 따라 움직인다. 떼면 그 자리에서 이어 재생한다.
//   정지하면 판이 느려지며 선다. 소리는 engine.js와 turntable.js가 낸다.
// - 파형을 누르거나 끌면 재생선을 그 자리로 옮긴다. 재생 중에는 손을 뗄 때 옮긴다.

import { bindMixControls, drawVertical, faderValue, knobHtml, setKnob } from './console.js';
import { CLIP_GAIN, CROSS, dbAt, DJ_PARAMS, isFlat, paramOf } from './envelope.js';
import { barSeconds, beatSeconds, clamp, clipEnd, dbToGain, formatDb, gainToDb, MAX_DB, projectEnd } from './project.js';

const SIDES = ['a', 'b'];
const EQ = [['high', 'HI'], ['mid', 'MID'], ['low', 'LO']];
const TURN = 1.8;                       // 레코드판이 한 바퀴 도는 시간(초). 1분에 33과 1/3바퀴
const ARM = [4.2, 29.4];                // 바늘이 판의 바깥 홈과 안쪽 홈에 닿는 톤암 각도
const CENTER = 8;                       // 터치 패드 가운데에서 필터를 끈 채로 두는 폭(필터 값)
const LOOPS = [1, 2, 4, 8, 16, 32];     // 반복 길이(박)

const time = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

/* ---------- 크로스페이더 ---------- */

// 가운데에서는 둘 다 그대로(0dB)이고, 한쪽으로 밀면 반대쪽 덱만 작아져 끝에서 소리가 없어진다. at은 -1(덱 A만)~1(덱 B만)이다.
const fadeDb = (away) => (away > 0 ? gainToDb(Math.cos((away * Math.PI) / 2)) : 0);
const crossDb = (at) => ({ a: fadeDb(at), b: fadeDb(-at) });

/* ---------- 모양 ---------- */

const deckHtml = (side) => {
  const name = side.toUpperCase();
  const fx = DJ_PARAMS.filter(({ key }) => key !== 'filter');
  return `<section class="deck" data-side="${side}" aria-label="덱 ${name}">
    <div class="deck-top">
      <span class="deck-letter" aria-hidden="true">${name}</span>
      <select class="dj-track" aria-label="덱 ${name}에 올릴 트랙" title="덱 ${name}에 올릴 트랙. 재생하는 동안에는 바꿀 수 없습니다. 다른 덱의 트랙을 고르면 두 덱을 서로 바꿉니다."></select>
      <output class="deck-time"></output>
      <button type="button" class="msr mute" data-act="mute" title="뮤트: 이 덱의 소리를 끕니다." aria-label="덱 ${name} 뮤트">M</button>
      <button type="button" class="msr solo" data-act="solo" title="솔로: 이 덱만 듣습니다." aria-label="덱 ${name} 솔로">S</button>
    </div>
    <div class="deck-wave" title="누르거나 끌면 재생선을 그 자리로 옮깁니다. 두 덱은 재생선 하나를 함께 씁니다.">
      <canvas class="deck-rest"></canvas><canvas class="deck-done"></canvas>
      <i class="deck-loop"></i><i class="deck-line"></i>
    </div>
    <div class="deck-body">
      <div class="dj-knobs deck-knobs"></div>
      <div class="deck-touch">
        <div class="deck-pad" title="누르고 있는 동안만 효과가 걸립니다. 좌우는 Filter(왼쪽 LP, 오른쪽 HP), 위로 갈수록 아래에서 고른 효과가 세집니다."><span class="deck-pad-fx"></span><i class="deck-dot"></i></div>
        <label class="deck-fx"><span>FX</span><select class="dj-track" aria-label="덱 ${name} 터치 패드 효과">${
  fx.map(({ key, label }) => `<option value="${key}">${label}</option>`).join('')}</select></label>
      </div>
      <div class="deck-platter" title="잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생 위치가 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.">
        <svg class="deck-disc" viewBox="0 0 180 180" aria-hidden="true">
          <circle cx="90" cy="90" r="90" fill="#0c0c0d"/>
          ${[86, 81, 76, 71, 66, 61, 56, 51, 46, 41].map((r) => `<circle class="deck-groove" cx="90" cy="90" r="${r}"/>`).join('')}
          <circle class="deck-label" cx="90" cy="90" r="31"/>
          <path class="deck-mark" d="M90 61v10"/>
          <text class="deck-name" x="90" y="107">${name}</text>
          <circle cx="90" cy="90" r="3" fill="#d9d9dc"/>
        </svg>
        <i class="deck-shine"></i>
        <svg class="deck-arm" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="182" cy="22" r="15" fill="#2a2a2d" stroke="#0c0c0d"/>
          <g class="deck-arm-turn"><path d="M182 8v104l-5 12" class="deck-tube"/><path d="M173 117h8v17h-8z" class="deck-shell"/></g>
          <circle cx="182" cy="22" r="7" fill="#b9b9be" stroke="#3a3a3d"/>
        </svg>
      </div>
    </div>
  </section>`;
};

const eqHtml = (side) => `<div class="booth-eq" data-side="${side}" title="콘솔의 EQ와 같은 값입니다(±12dB). 녹화에는 남지 않습니다.">${
  EQ.map(([band, label]) => `<div class="knob-cell">${
    knobHtml({ key: `eq.${band}`, min: -12, max: 12, step: 0.5, value: 0, label: `덱 ${side.toUpperCase()} EQ ${label}`, size: 'md' })
  }<span class="knob-lab">${label}</span></div>`).join('')}</div>`;

const channelHtml = (side) => `<div class="booth-ch" data-side="${side}">
    <div class="fader-area">
      <div class="fader-slot"><input class="fader" type="range" min="0" max="1000" step="1" data-k="volume" data-default="0"
        aria-label="덱 ${side.toUpperCase()} 볼륨" title="콘솔의 볼륨 페이더와 같은 값입니다. 녹화에는 남지 않습니다."></div>
      <span class="vmeter" aria-hidden="true"><canvas width="13" height="140"></canvas></span>
    </div>
    <output class="booth-db"></output>
  </div>`;

const mixerHtml = () => `<section class="booth-mixer" aria-label="믹서">
    <div class="booth-channels">${eqHtml('a')}${channelHtml('a')}${channelHtml('b')}${eqHtml('b')}</div>
    <div class="booth-cross" title="크로스페이더: 왼쪽 끝은 덱 A만, 오른쪽 끝은 덱 B만 들립니다. 재생하는 동안 움직이고, 녹화하면 두 트랙의 볼륨 그래프로 남습니다. 더블클릭하거나 정지하면 가운데로 돌아갑니다.">
      <span aria-hidden="true">A</span><input class="booth-xfader" type="range" min="-100" max="100" step="1" value="0" aria-label="크로스페이더"><span aria-hidden="true">B</span>
    </div>
    <div class="booth-transport">
      <button type="button" class="cbtn" data-act="start" title="처음으로 (Home)" aria-label="처음으로">${icon('rewind')}</button>
      <button type="button" class="cbtn play booth-play" data-act="play" title="재생 / 정지 (Space)">${icon('play')}</button>
      <span class="seg-group" role="group" aria-label="반복">
        <button type="button" class="cbtn" data-act="shorter" title="반복 길이를 반으로" aria-label="반복 길이를 반으로">${icon('minus')}</button>
        <button type="button" class="cbtn cycle booth-loop" data-act="loop" aria-pressed="false" title="지금 박부터 이 길이(박)만큼 되풀이합니다. 다시 누르면 풀립니다.">${icon('loop')}<b></b></button>
        <button type="button" class="cbtn" data-act="longer" title="반복 길이를 두 배로" aria-label="반복 길이를 두 배로">${icon('plus')}</button>
      </span>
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

const paintWave = (canvas, heights, height, color) => {
  canvas.width = heights.length;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  heights.forEach((h, x) => {
    const half = Math.max(0.5, (h * height * 0.94) / 2);
    ctx.fillRect(x, height / 2 - half, 1, half * 2);
  });
};

/* ---------- 큰 화면 ---------- */

/**
 * @param {object} deps dj.js가 넘기는 것들. host는 createDj가 받은 것 그대로다.
 *   deckTrack(side): 덱에 올린 트랙, setDeck(side, id), fillTracks(select, track): 트랙 고르기 칸 채우기,
 *   createKnobs(el, getTrack): 효과 노브 묶음, turn(track, key, value): 재생 중에 움직이기, valueOf(track, key): 지금 값
 */
export const createBooth = ({ host, deckTrack, setDeck, fillTracks, createKnobs, turn, valueOf }) => {
  const { engine, library, view, actions } = host;
  const root = document.getElementById('dj-booth');
  const decksEl = document.getElementById('booth-decks');
  decksEl.innerHTML = deckHtml('a') + mixerHtml() + deckHtml('b');

  const mixer = decksEl.querySelector('.booth-mixer');
  const xfader = mixer.querySelector('.booth-xfader');
  const playButton = mixer.querySelector('.booth-play');
  const loopButton = mixer.querySelector('.booth-loop');

  const decks = Object.fromEntries(SIDES.map((side) => {
    const el = decksEl.querySelector(`.deck[data-side="${side}"]`);
    const at = (selector) => el.querySelector(selector);
    const channel = mixer.querySelector(`.booth-ch[data-side="${side}"]`);
    return [side, {
      side,
      el,
      channel,
      eq: mixer.querySelector(`.booth-eq[data-side="${side}"]`),
      select: at('.deck-top .dj-track'),
      time: at('.deck-time'),
      wave: at('.deck-wave'),
      pad: at('.deck-pad'),
      fx: at('.deck-fx select'),
      platter: at('.deck-platter'),
      fader: channel.querySelector('.fader'),
      db: channel.querySelector('.booth-db'),
      meter: channel.querySelector('canvas'),
      knobs: createKnobs(at('.deck-knobs'), () => deckTrack(side)),
      drawn: null,   // 마지막에 그린 파형의 조건. 같으면 다시 그리지 않는다.
    }];
  }));
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const eachDeck = (run) => SIDES.forEach((side) => run(decks[side], deckTrack(side)));
  const sideOf = (el) => el.closest('[data-side]').dataset.side;

  /** 덱의 파형과 레코드판이 보이는 전체 길이(초). 클립이 없으면 네 마디 */
  const span = () => projectEnd(host.getProject()) || barSeconds(host.getProject()) * 4;

  /* ---------- 재생선 옮기기: 파형 ---------- */

  let scrub = null;   // 끄는 동안의 자리(초). 재생 중에는 손을 뗄 때 한 번만 옮겨 소리가 잘게 끊기지 않게 한다.
  const playhead = () => scrub ?? view.playhead;

  const dragTime = (event, el, timeOf) => {
    if (event.button !== 0) return;
    event.preventDefault();
    el.setPointerCapture(event.pointerId);
    const go = (ev) => {
      const to = timeOf(ev);
      if (to === null) return;
      scrub = clamp(to, 0, span());
      if (!engine.isPlaying()) host.seek(scrub);
    };
    const end = () => {
      el.removeEventListener('pointermove', go);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.classList.remove('held');
      if (scrub !== null && engine.isPlaying()) host.seek(scrub);
      scrub = null;
    };
    el.classList.add('held');
    el.addEventListener('pointermove', go);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    go(event);
  };

  const grabWave = (event, { wave }) => dragTime(event, wave, (ev) => {
    const { left, width } = wave.getBoundingClientRect();
    return ((ev.clientX - left) / width) * span();
  });

  /* ---------- 레코드판 ---------- */

  let slip = 0;        // 판의 각도가 재생선보다 앞서 있는 만큼(초). 정지하면 재생선은 시작한 자리로 가도 판은 돌던 데서 이어 선다.
  let spin = null;     // 정지한 뒤 판이 느려지며 서는 동안 { from(그때의 slip), since(ms), seconds }

  /** 정지했다. 판은 at(초)에서 seconds초 동안 느려지며 선다. 재생선은 이미 시작한 자리로 돌아가 있다. */
  const coast = (at, seconds) => {
    if (at === null || still.matches) return;
    slip += at - view.playhead;
    spin = seconds ? { from: slip, since: performance.now(), seconds } : null;
  };

  /** 판의 각도(초로 센 것). 빠르기가 곧게 줄어드는 동안 나아간 거리는 t - t²/2T다. */
  const platterTime = (at) => {
    if (engine.isPlaying()) spin = null;   // 서기 전에 다시 재생하면 바로 제 빠르기로 돈다
    if (spin) {
      const t = Math.min((performance.now() - spin.since) / 1000, spin.seconds);
      slip = spin.from + t - (t * t) / (2 * spin.seconds);
      if (t >= spin.seconds) spin = null;
    }
    return at + slip;
  };

  /**
   * 판을 잡아 돌린다. 재생 중이면 잡는 순간 음악이 멈추고, 돌리는 빠르기대로 곡 소리가 앞뒤로 나고, 떼면 그 자리에서 이어 재생한다.
   * 정지 중에는 소리를 들으며 재생선만 옮긴다.
   */
  const grabPlatter = (event, { platter }) => {
    if (event.button !== 0 || engine.isHeld()) return;
    event.preventDefault();
    platter.setPointerCapture(event.pointerId);
    platter.classList.add('held');
    spin = null;
    const { left, top, width } = platter.getBoundingClientRect();
    const angle = (ev) => Math.atan2(ev.clientY - (top + width * 0.53), ev.clientX - (left + width * 0.47));
    const playing = engine.isPlaying();
    let to = engine.grab(view.playhead);
    let last = angle(event);
    const move = (ev) => {
      const now = angle(ev);
      let by = now - last;
      if (by > Math.PI) by -= 2 * Math.PI;
      if (by < -Math.PI) by += 2 * Math.PI;
      last = now;
      if (!by || !engine.isHeld()) return;   // 잡고 있는 사이 정지하거나 다른 자리로 옮겼으면 판을 놓친 것이다
      to = clamp(to + (by / (2 * Math.PI)) * TURN, 0, span());
      engine.turn(to);
      if (!playing) host.seek(to);   // 재생 중에는 화면을 그릴 때마다 재생선이 따라온다(main.js의 frame)
    };
    const end = () => {
      platter.removeEventListener('pointermove', move);
      platter.removeEventListener('pointerup', end);
      platter.removeEventListener('pointercancel', end);
      platter.classList.remove('held');
      const from = engine.release();
      if (from !== null) view.playFrom = from;   // 정지하면 돌아올 자리. 재생 중에 재생선을 옮겼을 때와 같다.
    };
    platter.addEventListener('pointermove', move);
    platter.addEventListener('pointerup', end);
    platter.addEventListener('pointercancel', end);
  };

  /* ---------- 터치 패드: 누르는 동안만 필터와 고른 효과를 건다 ---------- */

  const grabPad = (event, { side, pad, fx }) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const track = deckTrack(side);
    const key = fx.value;
    const before = track && [['filter', valueOf(track, 'filter').value], [key, valueOf(track, key).value]];
    const dot = pad.querySelector('.deck-dot');
    const move = (ev) => {
      const { left, top, width, height } = pad.getBoundingClientRect();
      const x = clamp((ev.clientX - left) / width, 0, 1);
      const y = clamp((ev.clientY - top) / height, 0, 1);
      const filter = x * 200 - 100;
      dot.style.left = `${x * 100}%`;
      dot.style.top = `${y * 100}%`;
      return turn(track, 'filter', Math.abs(filter) < CENTER ? 0 : filter) && turn(track, key, (1 - y) * 100);
    };
    if (!move(event)) return;   // 트랙이 없거나 재생 중이 아니면 걸지 않는다
    pad.setPointerCapture(event.pointerId);
    pad.classList.add('held');
    const end = () => {
      pad.removeEventListener('pointermove', move);
      pad.removeEventListener('pointerup', end);
      pad.removeEventListener('pointercancel', end);
      pad.classList.remove('held');
      if (engine.isPlaying()) before.forEach(([param, value]) => turn(track, param, value));   // 누르기 전 값으로
    };
    pad.addEventListener('pointermove', move);
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
  };

  decksEl.addEventListener('pointerdown', (event) => {
    const deck = decks[event.target.closest('.deck')?.dataset.side];
    if (!deck) return;
    if (deck.wave.contains(event.target)) grabWave(event, deck);
    else if (deck.platter.contains(event.target)) grabPlatter(event, deck);
    else if (deck.pad.contains(event.target)) grabPad(event, deck);
  });

  /** 터치 패드 위쪽에 지금 고른 효과 이름을 보인다. */
  const showFx = ({ pad, fx }) => { pad.querySelector('.deck-pad-fx').textContent = paramOf(fx.value).label; };
  SIDES.forEach((side) => showFx(decks[side]));

  decksEl.addEventListener('change', ({ target }) => {
    if (target.matches('.deck-top .dj-track')) setDeck(sideOf(target), target.value);
    else if (target.matches('.deck-fx select')) showFx(decks[sideOf(target)]);
  });

  /* ---------- 믹서 ---------- */

  // EQ와 볼륨은 콘솔과 같은 값을 바꾼다.
  bindMixControls(mixer, (el, value, final) => {
    const deck = decks[sideOf(el)];
    const track = deckTrack(deck.side);
    if (!track) return;
    if (el === deck.fader) deck.db.textContent = formatDb(value);
    actions.mix(track.id, el.dataset.k, value, final);
  });

  let cross = 0;           // 손으로 옮긴 크로스페이더 자리(-1~1). 붙잡고 있는 동안만 쓴다.
  let crossHeld = false;

  const moveCross = (at) => {
    const tracks = { a: deckTrack('a'), b: deckTrack('b') };
    const db = crossDb(at);
    if (turn(tracks.a, CROSS.key, db.a) && turn(tracks.b, CROSS.key, db.b)) cross = at;
  };

  /** 크로스페이더를 놓을 자리. 정지하면 붙잡은 값이 풀리므로 가운데로 돌아온다. */
  const crossNow = () => {
    const a = deckTrack('a');
    return a && engine.latchedValue(a.id, CROSS.key) !== null ? cross : 0;
  };

  xfader.addEventListener('input', () => moveCross(Number(xfader.value) / 100));
  xfader.addEventListener('dblclick', () => moveCross(0));
  xfader.addEventListener('pointerdown', () => { crossHeld = true; });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => xfader.addEventListener(type, () => { crossHeld = false; }));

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
    const at = view.playhead;
    actions.setLoop({ on, start, end: start + length });
    // 짧게 줄여 재생선이 구간 밖에 남으면 박을 지키며 구간 안으로 옮긴다. 그대로 두면 반복을 빠져나간다.
    if (engine.isPlaying() && at >= start + length) host.seek(start + ((at - start) % length));
  };

  const acts = {
    start: () => host.seek(0),
    play: () => host.togglePlay(),
    loop: toggleLoop,
    shorter: () => resizeLoop(-1),
    longer: () => resizeLoop(1),
  };

  decksEl.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const { act } = button.dataset;
    if (acts[act]) acts[act]();
    else if (deckTrack(sideOf(button))) actions.toggleTrack(deckTrack(sideOf(button)).id, act);   // 덱의 M, S
  });

  /* ---------- 그리기 ---------- */

  const drawWave = (deck, track) => {
    const { clientWidth, clientHeight } = deck.wave;
    if (!clientWidth) return;
    const { clips } = host.getProject();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const key = [clips, track?.id, track?.color, clientWidth, scale, span()];
    if (deck.drawn?.every((value, i) => value === key[i])) return;
    deck.drawn = key;
    const heights = waveOf(clips.filter((clip) => clip.trackId === track?.id), library, span(), Math.round(clientWidth * scale));
    const height = Math.round(clientHeight * scale);
    paintWave(deck.wave.querySelector('.deck-rest'), heights, height, '#77777d');
    paintWave(deck.wave.querySelector('.deck-done'), heights, height, track?.color ?? '#77777d');
  };

  /** 트랙, 콘솔 값, 반복, 파형을 다시 그린다. 프로젝트가 바뀔 때마다 부른다. */
  function render() {
    const project = host.getProject();
    const playing = engine.isPlaying();
    const { loop } = project;
    root.classList.toggle('playing', playing);

    eachDeck((deck, track) => {
      const { el, eq, channel, wave } = deck;
      fillTracks(deck.select, track);
      [el, eq, channel].forEach((part) => {
        part.classList.toggle('empty', !track);
        part.style.setProperty('--c', track?.color ?? '#77777d');
      });
      el.querySelectorAll('.msr').forEach((button) => {
        button.disabled = !track;
        button.setAttribute('aria-pressed', String(Boolean(track?.[button.dataset.act])));
      });
      eq.querySelectorAll('.knob:not(.turning)').forEach((knob) => {
        const value = track?.eq[knob.dataset.k.slice(3)] ?? 0;
        if (Number(knob.dataset.value) !== value) setKnob(knob, value);
      });
      const volume = track?.volume ?? 0;
      deck.fader.value = faderValue(volume);
      deck.fader.disabled = !track;
      deck.db.textContent = formatDb(Math.min(volume, MAX_DB));
      const [from, to] = [loop.start, loop.end].map((t) => clamp(t / span(), 0, 1) * 100);
      const bar = wave.querySelector('.deck-loop');
      bar.hidden = !loop.on;
      bar.style.left = `${from}%`;
      bar.style.width = `${to - from}%`;
      drawWave(deck, track);
    });

    xfader.disabled = !deckTrack('a') || !deckTrack('b');
    playButton.querySelector('use').setAttribute('href', `img/icons.svg#${playing ? 'stop' : 'play'}`);
    playButton.setAttribute('aria-label', playing ? '정지' : '재생');
    const length = loopBeats();
    loopButton.setAttribute('aria-pressed', String(loop.on));
    loopButton.setAttribute('aria-label', `${length}박 반복`);
    loopButton.querySelector('b').textContent = String(length);
    mixer.querySelector('[data-act="shorter"]').disabled = length <= LOOPS[0];
    mixer.querySelector('[data-act="longer"]').disabled = length >= LOOPS[LOOPS.length - 1];
  }

  const set = (el, name, value) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };

  /** 매 화면마다: 레코드판, 바늘, 파형의 재생선, 노브, 미터, 크로스페이더 */
  const frame = () => {
    const at = playhead();
    const total = span();
    const ratio = clamp(at / total, 0, 1);
    // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
    const turned = still.matches && engine.isPlaying() && !engine.isHeld() && scrub === null
      ? null : `${(((platterTime(at) / TURN) * 360) % 360).toFixed(1)}deg`;
    eachDeck((deck, track) => {
      if (turned) set(deck.el, '--turn', turned);
      set(deck.el, '--arm', `${(ARM[0] + (ARM[1] - ARM[0]) * ratio).toFixed(2)}deg`);
      set(deck.el, '--at', `${(ratio * 100).toFixed(3)}%`);
      const text = `${time(at)} / ${time(total)}`;
      if (deck.time.textContent !== text) deck.time.textContent = text;
      deck.knobs.draw();
      drawVertical(deck.meter, (track && host.levelOf(track.id)) || { shown: [], peak: -Infinity });
    });
    if (!crossHeld) {
      const value = String(Math.round(crossNow() * 100));
      if (xfader.value !== value) xfader.value = value;
    }
    const x = Number(xfader.value);
    const text = x ? `덱 ${x < 0 ? 'A' : 'B'} 쪽 ${Math.abs(x)}%` : '가운데';
    if (xfader.getAttribute('aria-valuetext') !== text) xfader.setAttribute('aria-valuetext', text);
  };

  // 창이나 패널 크기가 바뀌면 파형을 새 폭으로 다시 그린다.
  new ResizeObserver(() => {
    if (!root.hidden) eachDeck(drawWave);
  }).observe(decksEl);

  return { render, frame, coast, show: (open) => { root.hidden = !open; } };
};
