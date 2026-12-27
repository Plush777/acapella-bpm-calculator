// 믹스. 덱 두 개에 곡을 하나씩 올려 따로 재생하며 이어 섞는다. 프로젝트의 재생선과는 상관없다.
// 맨 위에 덱 A와 덱 B의 효과 노브 줄을 반씩 나란히 두고(콘솔처럼 바만 남기고 접을 수 있다), 그 아래 두 덱의 파형을 위아래로 놓은 박 맞춤 칸(dj-lanes.js),
// 그 아래 왼쪽부터 덱 A, 믹서, 덱 B,
// 그 아래에 효과음 패드와 곡 목록이 있다. 소리는 play-engine.js가 낸다.
// 좁은 화면(폰, 작은 창)에서는 덱 A, 믹서, 덱 B를 위아래로 쌓고, 덱마다 제 효과 노브 줄과 효과음 패드를 덱 안에 넣는다(fitStack).
//
// - 덱마다 재생 / 정지, 자리, 템포, 반복, 효과가 따로다. 정지하면 멈춘 자리에 그대로 선다.
// - 믹서의 크로스페이더로 왼쪽 곡에서 오른쪽 곡으로 넘어간다. 가운데에서는 둘 다 들린다.
// - SYNC를 켜면 다른 덱의 템포를 따라가고 박을 맞춘다.
// - REC를 켜고 재생하면 들리는 소리가 그대로 담기고, 끄면 아래에 한 줄로 남아 WAV나 MP3로 저장할 수 있다(dj-takes.js).
//   덱에 곡이 하나도 없으면 REC를 켤 수 없다.
// - 재생 중인 덱에는 곡을 올리지 않는다. 틀고 있던 곡이 잘못 눌러서 끊기지 않게 한다.
// - 곡이 없는 덱은 재생 줄(처음으로, 재생, 반복, SYNC, 템포)을 끈다. 그 덱의 효과 노브 줄과 터치 패드도 흐리게 두고 누를 수 없다.
// - 효과 노브와 EQ 노브는 값 양옆의 화살표 단추나 단축키로 0, 25, 50, 75, 100% 자리를 한 단계씩 옮긴다(dj-deck.js의 STEPS).
//   단축키는 꾹 누르면 1%씩 돌고, 끝에서 다시 누르면 되돌아온다. 퍼포먼스와 같다(dj-knob-keys.js).

import { bindMixControls, createHolds, drawLevelBar, drawVertical, faderDb, faderValue, setKnob } from './console.js';
import {
  addEqArrows, bindPlatter, bindTouch, bindWave, channelHtml, clockText, createKnobs, createWave, eqHtml, eqKeysOf, fxKeysOf, fxRowHtml, icon, keyHtml,
  knobAt, knobKeyOf, knobValueAt, loopHtml, LOOPS, moveDeck, platterHtml, setText, showEq, showLoop, stepFrom, touchHtml, waveHtml,
} from './dj-deck.js';
import { bindKeysTip, createKnobKeys } from './dj-knob-keys.js';
import { createLanes, lanesHtml } from './dj-lanes.js';
import { createSongs, SONG_TYPE } from './dj-songs.js';
import { createTakes } from './dj-takes.js';
import { PHONE_WIDTH } from './phone.js';
import { createPlayEngine } from './play-engine.js';
import { formatDb } from './project.js';
import { SAMPLE_TYPE } from './samples.js';
import { bpmText } from './tempo.js';

const SIDES = ['a', 'b'];
export const COLORS = { a: '#4a90e2', b: '#e5743c' };   // 덱 A, B의 색. 덱 아래 패드의 글자 칸에도 쓴다(dj.js).
const EQ_CUT = 24;           // 믹스의 EQ는 왼쪽으로 끝까지 돌리면 이만큼(dB) 깎는다. 곡을 넘길 때 저음을 바꿔치기할 수 있게 콘솔보다 깊다.
const RATE_STEPS = 1000;     // 템포 슬라이더 한쪽의 칸 수
const RATE_MAX = 50;         // 템포 슬라이더 끝의 값(%)
const FX_FOLD_KEY = 'acapella-playground-dj-fx-folded';   // 접어 둔 효과 노브 줄. 두 덱 모두면 '1', 한 덱만이면 그 덱('a', 'b')이고, 모두 펴 두었으면 두지 않는다.

// 덱을 위아래로 쌓을 폭. 창이 폰 화면이 되는 폭(900px) 이하이거나, 창은 넓어도 옆의 패널에 밀려 믹스의 폭이 STACK_WIDTH 이하면 쌓는다.
// 이보다 좁으면 덱 둘과 믹서를 한 줄에 놓을 자리가 없다. 폭이 900px를 넘게 눕힌 폰은 폰 화면이어도 쌓지 않으므로 isPhone을 쓰지 않는다.
const STACK_WINDOW = window.matchMedia(`(max-width: ${PHONE_WIDTH}px)`);
const STACK_WIDTH = 860;

const nameOf = (side) => `덱 ${side.toUpperCase()}`;

/* ---------- 단축키: 효과, EQ(dj-deck.js의 knobKeyOf), 크로스페이더 ---------- */

// 크로스페이더를 덱 A 쪽(-1)이나 덱 B 쪽(1)으로 한 단계. 노브처럼 A 끝, 1/4, 가운데, 3/4, B 끝 다섯 자리(STEPS)를 옮긴다.
const CROSS_KEYS = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * 믹스에서 키(event.code)가 다루는 것. 아니면 null
 * { side, fx: 효과 key } | { side, eq: 'high' | 'mid' | 'low' } | { cross: -1 | 1 }
 */
export const playControlOf = (code) => (CROSS_KEYS[code] ? { cross: CROSS_KEYS[code] } : knobKeyOf(code));

/* ---------- 템포 슬라이더: 가운데 둘레를 잘게, 끝으로 갈수록 크게 ---------- */

const percentOf = (value) => {
  const x = value / RATE_STEPS;
  return Math.abs(x) < 0.04 ? 0 : Math.sign(x) * x * x * RATE_MAX;
};
const rateValue = (tempo) => {
  const percent = (tempo - 1) * 100;
  return Math.round(Math.sign(percent) * Math.sqrt(Math.abs(percent) / RATE_MAX) * RATE_STEPS);
};
const percentText = (tempo) => `${tempo >= 1 ? '+' : ''}${((tempo - 1) * 100).toFixed(1)}%`;

/* ---------- 모양 ---------- */

/** 효과 노브를 접고 펴는 단추. panel은 접을 칸의 id */
const foldHtml = (panel) => `<button type="button" class="cbtn small booth-fx-fold" aria-controls="${panel}">${icon('chevron')}</button>`;

/** 덱을 쌓았을 때 덱 안에 두는 칸의 이름 줄. 덱이 길어 위쪽의 곡 이름이 보이지 않아도 어느 덱의 것인지 알게 작은 덱 글자 칸을 붙인다. */
const partBarHtml = (side, title, more = '') => `<div class="booth-fx-bar">
        <span class="booth-fx-title"><span class="deck-letter" aria-hidden="true">${side.toUpperCase()}</span>${title}</span>${more}
      </div>`;

const deckHtml = (side) => {
  const name = side.toUpperCase();
  return `<section class="deck" data-side="${side}" aria-label="덱 ${name}">
    <div class="deck-top">
      <span class="deck-letter" aria-hidden="true">${name}</span>
      <span class="deck-song"></span>
      <output class="deck-bpm" title="지금 템포(BPM). 원래 템포는 곡 목록에서 고칩니다."></output>
      <output class="deck-time"></output>
    </div>
    ${waveHtml('누르거나 끌면 이 덱의 재생 자리를 옮깁니다.')}
    <div class="deck-run">
      <button type="button" class="cbtn" data-act="start" title="곡의 처음으로" aria-label="덱 ${name} 처음으로">${icon('rewind')}</button>
      <button type="button" class="cbtn play booth-play" data-act="play" title="덱 ${name} 재생 / 정지. Space는 마지막에 만진 덱에 듣습니다.">${icon('play')}</button>
      ${loopHtml(`덱 ${name}`)}
      <button type="button" class="cbtn deck-sync" data-act="sync" aria-pressed="false" title="켜면 다른 덱의 템포를 따라가고, 재생을 시작할 때 박을 맞춥니다. 템포를 손으로 바꾸면 풀립니다.">SYNC</button>
      <label class="deck-tempo" title="템포. 레코드판처럼 빠르게 하면 음높이도 함께 올라갑니다. 방향키는 0.1%씩, 더블클릭하거나 RESET을 누르면 곡의 원래 템포로 돌아갑니다.">
        <span>템포</span><input class="deck-rate" type="range" min="${-RATE_STEPS}" max="${RATE_STEPS}" step="1" value="0" aria-label="덱 ${name} 템포">
        <output class="deck-percent"></output>
      </label>
      <button type="button" class="cbtn deck-reset" data-act="reset" aria-label="덱 ${name} 템포를 원래대로"
        title="템포를 곡의 원래 빠르기(0%)로 되돌립니다. 템포 슬라이더를 더블클릭해도 됩니다.">RESET</button>
    </div>
    <div class="deck-body">
      ${touchHtml(`덱 ${name}`)}
      ${platterHtml(name, '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생 위치가 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.', { hub: true })}
    </div>
    <div class="deck-part" data-part="fx">
      ${partBarHtml(side, '효과 노브', foldHtml(`deck-fx-${side}`))}
      <div class="booth-fx" id="deck-fx-${side}"></div>
    </div>
    <div class="deck-part" data-part="pads">
      ${partBarHtml(side, '효과음 패드')}
    </div>
  </section>`;
};

/**
 * 맨 위의 효과 노브 줄: 덱 A와 덱 B의 줄을 반씩 나란히. 접고 펴는 바(#booth-fx-bar)는 playground.html에 있고, 접으면 바만 남는다.
 * 덱을 쌓으면 줄이 덱 안의 칸(.deck-part)으로 옮겨 가고 이 칸과 바는 감춘다.
 */
const fxHtml = () => `<section class="booth-fx-panel" aria-label="효과 노브">
    <div class="booth-fx" id="booth-fx">${SIDES.map((side) => fxRowHtml(side, nameOf(side), side.toUpperCase())).join('')}</div>
  </section>`;

/** EQ 노브 값을 dB로. 왼쪽은 EQ_CUT까지 깎고, 키우는 쪽은 절반(12dB)까지만 */
const eqDb = (value) => (value > 0 ? value / 2 : value);

const eqTitle = (side) => {
  const { high: hi, mid, low: lo } = eqKeysOf(side);
  return `왼쪽으로 끝까지 돌리면 그 소리를 ${EQ_CUT}dB 깎고, 오른쪽은 12dB까지 키웁니다. 더블클릭하면 0으로 돌아갑니다. `
    + `값 양옆의 화살표를 누르면 한 단계씩 옮깁니다. ${hi}(HI), ${mid}(MID), ${lo}(LO) 키를 톡 누르면 한 단계, 꾹 누르면 1%씩 키웁니다. `
    + '끝에서 다시 누르면 0까지 되돌아옵니다. Shift와 함께 누르면 깎습니다.';
};
const faderTitle = '이 덱의 볼륨입니다. 더블클릭하면 0dB로 돌아갑니다.';

const eqOf = (side) => eqHtml(side, nameOf(side), eqTitle(side), EQ_CUT);

const mixerHtml = () => `<section class="booth-mixer" aria-label="믹서">
    <div class="booth-channels">${
  eqOf('a')}${channelHtml('a', '덱 A', faderTitle)}${channelHtml('b', '덱 B', faderTitle)}${eqOf('b')}</div>
    <div class="booth-cross" title="크로스페이더: 왼쪽 끝은 덱 A만, 오른쪽 끝은 덱 B만 들리고 가운데에서는 둘 다 들립니다. 더블클릭하면 가운데로 돌아갑니다. ← → 키는 한 단계(25%)씩 옮깁니다.">
      ${keyHtml('←')}<span aria-hidden="true">A</span><input class="booth-xfader" type="range" min="-100" max="100" step="1" value="0" aria-label="크로스페이더"
        aria-keyshortcuts="ArrowLeft ArrowRight"><span aria-hidden="true">B</span>${keyHtml('→')}
    </div>
    <label class="booth-master" title="나가는 소리 전체의 볼륨입니다. 녹음에도 이 크기로 담깁니다. 더블클릭하면 0dB로 돌아갑니다.">
      <span>마스터</span>
      <input class="booth-level" type="range" min="0" max="1000" step="1" aria-label="플레이 마스터 볼륨">
      <span class="hmeter booth-out" aria-hidden="true"><canvas width="90" height="9"></canvas></span>
    </label>
  </section>`;

/* ---------- 파형 ---------- */

/** 곡 전체의 파형 높이(0~1)를 width칸으로 */
const waveOf = (song, width) => {
  const heights = new Float32Array(width);
  if (!song) return heights;
  const { peaks } = song;
  for (let x = 0; x < width; x += 1) {
    const to = Math.max(Math.floor((x * peaks.length) / width) + 1, Math.floor(((x + 1) * peaks.length) / width));
    let max = 0;
    for (let p = Math.floor((x * peaks.length) / width); p < to; p += 1) if (peaks[p] > max) max = peaks[p];
    heights[x] = Math.min(1, max);
  }
  return heights;
};

/* ---------- 화면 ---------- */

/**
 * @param {object} deps host: createDj가 받은 것(getProject, engine, library, toast, confirmAsk, sampleFile, placeFile, claimSound),
 *   root: 덱과 믹서를 그릴 곳, onChange(): 재생이나 녹음 상태가 바뀌어 REC 단추와 상태 글을 다시 그려야 할 때
 */
export const createPlay = ({ host, root, onChange }) => {
  const { toast } = host;
  const sound = createPlayEngine({ engine: host.engine });
  const songsEl = document.getElementById('dj-songs');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const levels = createHolds();
  const views = {};
  const keys = createKnobKeys();
  const keysTip = document.getElementById('djp-keys-btn');   // 노브 단축키 설명 ⓘ
  const hideTip = bindKeysTip(keysTip, document.getElementById('djp-keys-tip'));
  let focus = 'a';        // 마지막에 만진 덱. Space가 이 덱을 재생하고 멈춘다.
  let armed = false;      // REC를 켰는지. 멈춰 있을 때 켜면 첫 재생부터 담는다.
  let built = false;

  const deckOf = (side) => sound.decks[side];

  /* ---------- 녹음 ---------- */

  const takes = createTakes({
    root: document.getElementById('booth-takes'), toast, confirmAsk: host.confirmAsk, place: host.placeFile,
  });

  const startTape = () => sound.startTape(() => {
    toast('한 번에 녹음할 수 있는 만큼(4GB) 담아 여기서 끊었습니다.', 6000);
    stopTape();
  });

  const stopTape = async (leaving = false) => {
    armed = false;
    const recording = sound.taped() !== null;
    const take = await sound.stopTape();
    if (take) {
      takes.add(take);
      toast(`${clockText(take.seconds)} 길이로 녹음했습니다. ${leaving ? '믹스를 다시 열면 파일로 저장할 수 있습니다.' : '위에서 WAV나 MP3로 저장하세요.'}`, 5000);
    } else if (recording) toast('녹음된 소리가 없어 남기지 않았습니다.');
    onChange();
  };

  /** 덱에 곡이 하나라도 있는지 */
  const hasSong = () => SIDES.some((side) => deckOf(side).song);

  /** REC를 누를 수 있는지. 곡이 하나도 없으면 켤 수 없고, 이미 켰거나 녹음 중이면 끌 수 있게 둔다. */
  const canRec = () => armed || sound.taped() !== null || hasSong();

  /** REC. 재생 중에 켜면 바로 담기 시작하고, 멈춰 있을 때 켜면 재생(이나 패드)을 기다린다. */
  const toggleRec = () => {
    if (armed) {
      stopTape();
      return;
    }
    if (!canRec()) return;
    armed = true;
    if (sound.isPlaying()) startTape();
    onChange();
  };

  /* ---------- 덱 다루기 ---------- */

  const play = (side) => {
    const deck = deckOf(side);
    if (!deck.song) {
      toast(`${nameOf(side)}에 곡을 먼저 올려 주세요. 아래 목록에서 ${side.toUpperCase()}를 누르거나 파일을 끌어 놓습니다.`);
      return;
    }
    if (deck.isPlaying()) deck.stop();
    else {
      if (armed) startTape();
      deck.play();
      host.claimSound();   // 다른 브라우저 창의 소리는 멈추게 한다
    }
    render();
  };

  const toggleSync = (side) => {
    const deck = deckOf(side);
    if (!deck.setSync(!deck.sync)) toast('두 덱에 모두 템포를 아는 곡이 있어야 맞출 수 있습니다. 템포는 곡 목록에서 넣습니다.', 4000);
    render();
  };

  const resizeLoop = (side, dir) => {
    const deck = deckOf(side);
    const next = LOOPS[LOOPS.indexOf(deck.beats) + dir];
    if (next) deck.setBeats(next);
    render();
  };

  /** 템포를 value(원래 빠르기의 몇 배)로. 손으로 바꾸면 SYNC가 풀린다. */
  const setTempo = (side, value) => {
    deckOf(side).setTempo(value);
    render();
  };

  const acts = {
    start: (side) => deckOf(side).seek(0),
    play,
    sync: toggleSync,
    loop: (side) => {
      deckOf(side).toggleLoop();
      render();
    },
    shorter: (side) => resizeLoop(side, -1),
    longer: (side) => resizeLoop(side, 1),
    reset: (side) => setTempo(side, 1),
  };

  /* ---------- 효과, EQ, 크로스페이더를 한 단계씩 (화살표 단추와 단축키) ---------- */

  /** EQ 노브 하나를 value(노브 값)로 놓고 소리에 건다. 노브를 돌릴 때와 화살표 단추, 단축키가 함께 쓴다. */
  const setEq = (knob, value) => {
    const { side } = knob.closest('[data-side]').dataset;
    const db = eqDb(value);
    deckOf(side).setEq(knob.dataset.k.slice(3), db);
    knob.setAttribute('aria-valuetext', `${formatDb(db)}dB`);
    showEq(knob, db);
  };

  /** EQ 노브를 value(노브 값)에 놓는다. */
  const moveEq = (knob, value) => {
    setKnob(knob, value);
    setEq(knob, value);
  };

  /** EQ 노브를 dir쪽으로 한 단계 옮긴다. 더 갈 단계가 없으면 false */
  const stepEq = (knob, dir) => {
    const next = stepFrom(knobAt(knob), dir);
    if (next !== null) moveEq(knob, knobValueAt(knob, next));
    return next !== null;
  };

  /** 단축키로 돌릴 EQ 노브 묶음(dj-knob-keys.js). 가운데(0dB)에서 양 끝까지를 -100~100%로 센다. */
  const eqKey = (knob) => ({
    min: -100,
    max: 100,
    value: () => Math.round((Number(knob.dataset.value) / EQ_CUT) * 100),
    live: () => true,   // 믹서라 곡이 없는 덱도 늘 듣는다
    step: (dir) => stepEq(knob, dir),
    move: (value) => {
      moveEq(knob, (value * EQ_CUT) / 100);
      return true;
    },
  });

  const crossTo = (value) => {
    views.xfader.value = String(value);
    views.xfader.dispatchEvent(new Event('input'));
  };

  /**
   * 단축키 code를 누르기 시작했다. control은 playControlOf가 찾은 것, dir은 1(오른쪽, 키우기)이나 -1(Shift, 왼쪽)이다.
   * 효과와 EQ 노브는 톡, 꾹 누르기를 dj-knob-keys.js가 가린다. 크로스페이더는 방향마다 키가 따로 있어 누르는 순간 한 단계 옮긴다.
   * 곡이 없는 덱의 효과는 노브처럼 듣지 않고 곡을 먼저 올리라고 알린다. EQ와 크로스페이더는 믹서라 늘 듣는다.
   * 패드처럼 Space가 듣는 덱(마지막에 만진 덱)은 바꾸지 않는다. 한 덱을 Space로 다루며 다른 덱의 효과를 키로 걸 수 있다.
   */
  const press = (code, control, dir) => {
    if (!built) return;
    if (control.cross) {
      const next = stepFrom((Number(views.xfader.value) + 100) / 200, control.cross);
      if (next !== null) crossTo(next * 200 - 100);
      return;
    }
    const { knobs, eq } = views[control.side];
    keys.press(code, control.eq ? eq[control.eq] : knobs.byKey[control.fx], dir);
  };

  /* ---------- 곡 올리기 ---------- */

  const loading = { a: null, b: null };   // 풀고 있는 곡. 그사이 다른 곡을 고르면 나중 것을 올린다.

  /** 곡을 덱에 올린다. side가 null이면 비었거나 멈춰 있는 덱을 고른다. */
  const load = async (side, song) => {
    const to = side ?? SIDES.find((s) => !deckOf(s).song) ?? SIDES.find((s) => !deckOf(s).isPlaying()) ?? null;
    if (to === null || deckOf(to).isPlaying()) {
      toast(to === null ? '두 덱이 모두 재생 중입니다. 하나를 멈춘 뒤 올려 주세요.' : `${nameOf(to)}가 재생 중입니다. 멈춘 뒤 올려 주세요.`);
      return;
    }
    focus = to;
    loading[to] = song;
    render();
    try {
      const channels = await songs.channelsOf(song);
      if (loading[to] !== song) return;
      if (!channels) toast(`'${song.name}' 곡의 파일이 이 브라우저에 없어 목록에서 뺐습니다. 다시 쓰려면 파일을 더해 주세요.`, 5000);
      else if (deckOf(to).isPlaying()) toast(`${nameOf(to)}가 재생 중이라 '${song.name}' 곡을 올리지 않았습니다.`);
      else deckOf(to).load(song, channels);
    } catch {
      toast(`'${song.name}' 곡을 열 수 없습니다.`, 4000);
    }
    if (loading[to] === song) loading[to] = null;
    render();
    songs.render();
  };

  const songs = createSongs({
    root: songsEl,
    host,
    load,
    loaded: (side) => deckOf(side)?.song ?? null,
    onTempo: (song) => {
      SIDES.forEach((side) => { if (deckOf(side).song?.id === song.id) deckOf(side).retempo(); });
      render();
    },
  });

  /* ----- 끌어 놓기: 덱에 놓으면 그 덱에, 다른 곳에 놓으면 목록에 ----- */

  const droppable = (event) => [...(event.dataTransfer?.types ?? [])].some((type) => ['Files', SAMPLE_TYPE, SONG_TYPE].includes(type));
  const mark = (deck) => SIDES.forEach((side) => views[side].el.classList.toggle('drop', views[side].el === deck));

  const bindDrop = (area) => {
    // 덱 안의 효과음 패드가 받은 것은 아래의 처리까지 오지 않는다. 덱의 표시가 남지 않게 먼저 지우고, 덱이 받을 것이면 아래에서 다시 켠다.
    ['dragover', 'drop'].forEach((type) => area.addEventListener(type, () => mark(null), true));
    area.addEventListener('dragover', (event) => {
      if (!droppable(event)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'copy';
      mark(event.target.closest('.deck'));
    });
    area.addEventListener('dragleave', (event) => {
      if (!area.contains(event.relatedTarget)) mark(null);
    });
    area.addEventListener('drop', async (event) => {
      if (!droppable(event)) return;
      event.preventDefault();
      event.stopPropagation();
      mark(null);
      const side = event.target.closest('.deck')?.dataset.side ?? null;
      const { dataTransfer } = event;
      const song = songs.find(dataTransfer.getData(SONG_TYPE));
      if (song) {
        if (side) load(side, song);
        return;
      }
      const files = [...dataTransfer.files];
      const sample = dataTransfer.getData(SAMPLE_TYPE);
      const file = sample ? await host.sampleFile(sample).catch(() => null) : null;
      if (sample && !file) {
        toast('받지 않은 샘플은 덱에 올릴 수 없습니다.');
        return;
      }
      const added = await songs.add(file ? [file] : files);
      if (side && added.length) load(side, added[0]);
    });
  };

  /* ---------- 효과 노브 줄 접기 ---------- */

  // 접는 바는 셋이다: 두 덱의 줄을 함께 접는 맨 위의 바와, 덱을 쌓았을 때 제 덱의 줄만 접는 덱 안의 바 둘.
  // 접었는지는 덱마다 기억하고, 맨 위의 바는 두 덱을 모두 접었을 때 접힌 것으로 본다.
  const folded = { a: false, b: false };
  let foldBars = [];   // { el: 바(접으면 .folded가 붙는다), fold: 단추, sides: 접는 덱들, name: 읽어 줄 이름 }

  const isFolded = ({ sides }) => sides.every((side) => folded[side]);
  const foldTip = (bar) => `${bar.name} ${isFolded(bar) ? '펼치기' : '접기'}`;

  /** 접은 동안 걸려 있는 효과가 있으면 바에 노란 불을 켠다. 노브가 보이지 않아 효과를 켜 둔 것을 잊기 쉽다. */
  const showFxLamps = () => foldBars.forEach((bar) => {
    const lit = isFolded(bar) && bar.sides.some((side) => deckOf(side).song && Object.values(deckOf(side).fx).some(Boolean));
    const label = `${foldTip(bar)}${lit ? ' (걸린 효과 있음)' : ''}`;
    if (bar.fold.getAttribute('aria-label') === label) return;
    bar.fold.setAttribute('aria-label', label);
    bar.el.classList.toggle('lit', lit);
  });

  /** 접은 덱(folded)에 맞춰 세 바를 다시 그린다. 접어도 걸어 둔 효과는 그대로 걸려 있고 단축키도 듣는다. */
  const showFolds = () => {
    foldBars.forEach((bar) => {
      bar.el.classList.toggle('folded', isFolded(bar));
      bar.fold.setAttribute('aria-expanded', String(!isFolded(bar)));
      bar.fold.title = foldTip(bar);
    });
    showFxLamps();
  };

  const toggleFx = (bar) => {
    const next = !isFolded(bar);
    bar.sides.forEach((side) => { folded[side] = next; });
    showFolds();
    const closed = SIDES.filter((side) => folded[side]);
    try {
      if (closed.length) localStorage.setItem(FX_FOLD_KEY, closed.length === SIDES.length ? '1' : closed[0]);
      else localStorage.removeItem(FX_FOLD_KEY);
    } catch { /* 기억하지 못해도 괜찮다 */ }
  };

  /** 콘솔처럼 바의 단추를 누르거나 바를 더블클릭하면 접고 편다. 지난번에 접어 두었으면 접힌 채로 연다. */
  const bindFold = () => {
    const barOf = (el, sides, name) => ({ el, sides, name, fold: el.querySelector('.booth-fx-fold') });
    foldBars = [
      barOf(document.getElementById('booth-fx-bar'), SIDES, '효과 노브'),
      ...SIDES.map((side) => barOf(root.querySelector(`.deck[data-side="${side}"] .deck-part[data-part="fx"] .booth-fx-bar`), [side], `${nameOf(side)} 효과 노브`)),
    ];
    foldBars.forEach((bar) => {
      bar.fold.addEventListener('click', () => toggleFx(bar));
      bar.el.addEventListener('dblclick', (event) => {
        if (!event.target.closest('button')) toggleFx(bar);
      });
    });
    let saved = null;
    try { saved = localStorage.getItem(FX_FOLD_KEY); } catch { /* 읽지 못하면 편 채로 둔다 */ }
    SIDES.forEach((side) => { folded[side] = saved === '1' || saved === side; });
    showFolds();
  };

  /* ---------- 덱 쌓기 (좁은 화면) ---------- */

  const booth = document.getElementById('dj-booth');
  const stage = booth.parentElement;   // 믹스가 놓이는 자리. 믹스와 폭이 같고, 믹스를 닫아 두어도 잴 수 있다.

  /**
   * 폭이 좁으면 덱을 위아래로 쌓고(data-stack), 덱마다 효과 노브 줄과 효과음 패드를 그 덱 안으로 옮긴다. 넓으면 제자리로 돌려놓는다.
   * 두 덱의 노브와 패드를 따로 모아 두면 덱에서 멀어져, 노브와 패드가 덱마다 한 벌이라는 것을 알기 어렵다.
   * 모양만 옮기지 않고 요소를 옮기므로 Tab과 화면 읽기 프로그램의 순서도 보이는 순서와 같다. 모양은 playground.css의 [data-stack] 규칙에 있다.
   */
  const fitStack = () => {
    const width = stage.offsetWidth;
    if (!width) return;   // 작업 화면이 가려져 있으면 잴 수 없다. 보이면 다시 부른다.
    const stack = STACK_WINDOW.matches || width <= STACK_WIDTH;
    if (stack === booth.hasAttribute('data-stack')) return;
    const focused = document.activeElement;
    booth.toggleAttribute('data-stack', stack);
    const tools = booth.querySelector('.booth-pads .dj-pad-tools');
    SIDES.forEach((side) => {
      const { el, fxRow, pads } = views[side];
      if (stack) {
        el.querySelector('.deck-part[data-part="fx"] .booth-fx').append(fxRow);
        el.querySelector('.deck-part[data-part="pads"]').append(pads);
      } else {
        root.querySelector('.booth-fx-panel .booth-fx').append(fxRow);
        tools[side === 'a' ? 'before' : 'after'](pads);
      }
    });
    foldBars[stack ? 1 : 0].el.querySelector('.booth-fx-title').after(keysTip);   // 단축키 설명 ⓘ는 늘 '효과 노브' 이름 옆에 둔다
    // 옮긴 요소는 포커스를 잃는다. 노브나 패드를 쓰던 중이었으면 되돌린다. 접는 단추는 배치마다 따로라, 감춰진 것 대신 지금 보이는 단추로 옮긴다.
    if (foldBars.some(({ fold }) => fold === focused)) foldBars[stack ? 1 : 0].fold.focus({ preventScroll: true });
    else if (focused !== document.activeElement && booth.contains(focused)) focused.focus({ preventScroll: true });
  };

  /* ---------- 화면 만들기 ---------- */

  const build = () => {
    built = true;
    root.innerHTML = fxHtml() + lanesHtml() + deckHtml('a') + mixerHtml() + deckHtml('b');
    bindFold();
    views.lanes = createLanes(root.querySelector('.booth-lanes'), sound.decks, COLORS);
    const mixer = root.querySelector('.booth-mixer');

    SIDES.forEach((side) => {
      const deck = deckOf(side);
      const el = root.querySelector(`.deck[data-side="${side}"]`);
      const channel = mixer.querySelector(`.booth-ch[data-side="${side}"]`);
      const fxRow = root.querySelector(`.booth-fx-deck[data-side="${side}"]`);
      const at = (selector) => el.querySelector(selector);
      const fx = {
        read: (key) => ({ value: deck.fx[key], latched: false }),
        write: (key, value) => {
          if (!deck.song) {   // 곡이 없는 덱의 노브와 터치 패드는 누를 수 없으므로 단축키로만 여기에 온다
            toast(`${nameOf(side)}에 곡을 먼저 올려 주세요. 효과는 곡이 있는 덱에 겁니다.`);
            return false;
          }
          deck.setFx(key, value);
          return true;
        },
        live: () => Boolean(deck.song),
      };
      const wave = at('.deck-wave');
      const view = {
        el,
        channel,
        wave,
        scrub: null,   // 파형을 끄는 동안의 자리(초)
        song: at('.deck-song'),
        bpm: at('.deck-bpm'),
        hub: at('.deck-hub b'),   // 레코드판 가운데의 템포
        time: at('.deck-time'),
        body: at('.deck-body'),
        rate: at('.deck-rate'),
        percent: at('.deck-percent'),
        start: at('[data-act="start"]'),
        play: at('.booth-play'),
        loop: at('[data-act="loop"]'),
        shorter: at('[data-act="shorter"]'),
        longer: at('[data-act="longer"]'),
        sync: at('.deck-sync'),
        reset: at('.deck-reset'),
        fader: channel.querySelector('.fader'),
        db: channel.querySelector('.booth-db'),
        meter: channel.querySelector('canvas'),
        fxRow,
        pads: booth.querySelector(`.booth-pad-deck[data-side="${side}"]`),
        knobs: createKnobs(fxRow.querySelector('.deck-knobs'), { ...fx, keys: fxKeysOf(side) }),
        eq: Object.fromEntries([...mixer.querySelectorAll(`.booth-eq[data-side="${side}"] .knob`)].map((knob) => [knob.dataset.k.slice(3), eqKey(knob)])),
        touch: bindTouch(el, fx),
        drawWave: createWave(wave),
      };
      views[side] = view;
      [el, channel, fxRow, mixer.querySelector(`.booth-eq[data-side="${side}"]`)].forEach((part) => part.style.setProperty('--c', COLORS[side]));
      bindPlatter(el, deck);
      // 재생 중에는 손을 뗄 때 한 번만 옮겨 소리가 잘게 끊기지 않게 한다.
      bindWave(wave, (ratio, done) => {
        if (!deck.song) return;
        view.scrub = ratio * deck.song.duration;
        if (done || !deck.isPlaying()) deck.seek(view.scrub);
        if (done) view.scrub = null;
      });

      // 효과음 패드는 Space가 듣는 덱을 바꾸지 않는다. 덱을 쌓으면 패드가 덱 안에 있으므로 가려낸다.
      [el, fxRow].forEach((part) => part.addEventListener('pointerdown', (event) => {
        if (!view.pads.contains(event.target)) focus = side;
      }));
      el.addEventListener('click', (event) => {
        const act = event.target.closest('button[data-act]')?.dataset.act;
        if (act) acts[act](side);
      });
      const tempo = (value) => setTempo(side, value);
      view.rate.addEventListener('input', () => tempo(1 + percentOf(Number(view.rate.value)) / 100));
      view.rate.addEventListener('dblclick', () => tempo(1));
      view.rate.addEventListener('keydown', (event) => {
        const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
        if (!dir) return;
        event.preventDefault();
        tempo(Math.round((deck.tempo + dir * (event.shiftKey ? 0.01 : 0.001)) * 1000) / 1000);
      });
      deck.onEnd = render;
    });

    views.mixer = mixer;
    mixer.querySelectorAll('.booth-eq').forEach((eq) => addEqArrows(eq, nameOf(eq.dataset.side), eqKeysOf(eq.dataset.side)));
    bindMixControls(mixer, (el, value) => {
      const { side } = el.closest('[data-side]').dataset;
      focus = side;
      if (el.matches('.fader')) {
        deckOf(side).setVolume(value);
        setText(views[side].db, formatDb(value));
      } else setEq(el, value);
    });
    // EQ 값 양옆의 화살표 단추: 누른 쪽의 다음 단계로 옮긴다.
    mixer.addEventListener('click', (event) => {
      const button = event.target.closest('.dj-arrow');
      if (!button) return;
      const knob = button.closest('.knob-cell').querySelector('.knob');
      focus = knob.closest('[data-side]').dataset.side;
      stepEq(knob, Number(button.dataset.dir));
    });

    const xfader = mixer.querySelector('.booth-xfader');
    views.xfader = xfader;
    const cross = () => {
      const at = Number(xfader.value) / 100;
      sound.setCross(at);
      xfader.setAttribute('aria-valuetext', at ? `덱 ${at < 0 ? 'A' : 'B'} 쪽 ${Math.round(Math.abs(at) * 100)}%` : '가운데');
    };
    xfader.addEventListener('input', cross);
    xfader.addEventListener('dblclick', () => {
      xfader.value = '0';
      cross();
    });

    const master = mixer.querySelector('.booth-level');
    master.value = faderValue(sound.mix.master);
    views.out = mixer.querySelector('.booth-out canvas');
    const setMaster = () => {
      const db = faderDb(master);
      sound.setMaster(db);
      master.setAttribute('aria-valuetext', `${formatDb(db)}dB`);
    };
    master.addEventListener('input', setMaster);
    master.addEventListener('dblclick', () => {
      master.value = faderValue(0);
      setMaster();
    });

    bindDrop(booth);
    bindDrop(songsEl);
    new ResizeObserver(() => { if (!root.hidden) renderWaves(); }).observe(root);
    fitStack();
    new ResizeObserver(fitStack).observe(stage);   // 창 크기를 바꾸거나 샘플 브라우저를 여닫아 폭이 바뀔 때
    // 창이 900px 이하가 되면 폰 화면이라 왼쪽 세로 단추 줄(32px)이 숨는다. 창이 꼭 그만큼 줄면 믹스의 폭은 그대로라 위에서 알지 못한다.
    STACK_WINDOW.addEventListener('change', fitStack);
  };

  /* ---------- 그리기 ---------- */

  const renderWaves = () => SIDES.forEach((side) => {
    const { song } = deckOf(side);
    views[side].drawWave([song], COLORS[side], (width) => waveOf(song, width));
  });

  /** 곡, 재생 단추, 템포, 반복을 다시 그린다. */
  function render() {
    if (!built) return;
    SIDES.forEach((side) => {
      const deck = deckOf(side);
      const view = views[side];
      const { song, loop, beats } = deck;
      const playing = deck.isPlaying();
      const name = nameOf(side);
      [view.el, view.fxRow].forEach((part) => part.classList.toggle('empty', !song));
      // 곡이 없으면 재생 줄을 끄고 노브, 터치 패드, 레코드판은 Tab으로도 닿지 않게 한다.
      [view.start, view.play, view.loop, view.sync, view.rate].forEach((control) => { control.disabled = !song; });
      view.body.inert = !song;
      view.fxRow.inert = !song;
      view.song.textContent = loading[side] ? `'${loading[side].name}' 올리는 중…` : song?.name ?? '곡을 끌어 놓거나 아래 목록에서 올립니다';   // 빈 덱은 곡을 어떻게 올리는지 흐린 글로 알린다
      view.song.title = song?.name ?? '';
      view.play.querySelector('use').setAttribute('href', `img/studio-icons.svg#${playing ? 'stop' : 'play'}`);
      view.play.setAttribute('aria-label', `${name} ${playing ? '정지' : '재생'}`);
      const bpm = deck.bpm();
      view.bpm.textContent = bpm ? bpm.toFixed(1) : '-';
      view.hub.textContent = view.bpm.textContent;
      view.percent.textContent = percentText(deck.tempo);
      view.rate.value = String(rateValue(deck.tempo));
      view.rate.setAttribute('aria-valuetext', `${percentText(deck.tempo)}${bpm ? `, ${bpmText(bpm)} BPM` : ''}`);
      view.sync.setAttribute('aria-pressed', String(deck.sync));
      view.loop.setAttribute('aria-pressed', String(Boolean(loop)));
      view.loop.setAttribute('aria-label', `${name} ${beats}박 반복`);
      view.loop.querySelector('b').textContent = String(beats);
      view.shorter.disabled = !song || beats === LOOPS[0];
      view.longer.disabled = !song || beats === LOOPS[LOOPS.length - 1];
      view.reset.disabled = !song || deck.tempo === 1;
      view.fader.value = faderValue(deck.volume);
      setText(view.db, formatDb(deck.volume));
      showLoop(view.wave, loop && song ? loop.start / song.duration : null, loop && song ? loop.end / song.duration : 0);
    });
    renderWaves();
    onChange();
  }

  /** 매 화면마다: 꾹 누른 단축키, 판, 바늘, 재생선, 박 맞춤 칸, 노브, 접은 효과 노브 줄의 불, 미터, 녹음 줄 */
  const frame = () => {
    keys.frame();
    const places = {};   // 덱마다 지금 자리(곡의 초)
    SIDES.forEach((side) => {
      const deck = deckOf(side);
      const view = views[side];
      const total = deck.song?.duration ?? 0;
      const at = view.scrub ?? deck.position();
      places[side] = at;
      // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
      moveDeck(view.el, total ? at / total : 0, still.matches && deck.isMoving() && !deck.isHeld() ? null : at);
      setText(view.time, total ? `${clockText(Math.max(0, at))} / ${clockText(total)}` : '');
      view.knobs.draw();
      view.touch.draw();
      drawVertical(view.meter, levels.hold(side, deck.levels()));
    });
    showFxLamps();
    views.lanes.draw(places);
    drawLevelBar(views.out, levels.hold('out', sound.masterLevels()));
    takes.frame();
  };

  /* ---------- 열고 닫기 ---------- */

  return {
    /** 믹스를 연다. 소리 처리기를 쓸 수 없는 브라우저이거나 처리기 파일을 받지 못했으면 false */
    open: async () => {
      if (!(await sound.open())) return false;
      if (!built) build();
      songsEl.hidden = false;
      songs.open();
      render();
      return true;
    },
    /** 닫는다. 누르고 있던 단축키를 그만두고, 덱을 멈추고 녹음을 마친다. 올린 곡과 녹음한 소리는 그대로 있다. */
    close: async () => {
      keys.cancel();
      hideTip();
      SIDES.forEach((side) => deckOf(side).cut());
      takes.stop();
      songsEl.hidden = true;
      if (armed) await stopTape(true);
    },
    render: () => {
      render();
      songs.render();
    },
    frame,
    toggle: () => play(focus),
    /** 단축키 code로 효과나 EQ 노브, 크로스페이더를 누르기 시작했다. control은 playControlOf가 찾은 것, dir은 1이나 -1(Shift) */
    press,
    toggleRec,
    /** REC를 누를 수 있는지(덱에 곡이 있거나, 이미 켰거나 녹음 중) */
    canRec,
    isArmed: () => armed,
    isPlaying: () => built && sound.isPlaying(),
    /** 재생 중인 덱을 모두 멈춘다. 다른 브라우저 창에서 재생을 시작했을 때 부른다. 녹음은 그대로 둔다. */
    stop: () => {
      if (!built) return;
      SIDES.forEach((side) => { if (deckOf(side).isPlaying()) deckOf(side).stop(); });
      render();
    },
    /** 녹음한 시간(초). 녹음 중이 아니면 null */
    taped: () => sound.taped(),
    /** 덱 side의 효과음 패드 소리를 내고 멈추는 함수를 돌려준다. REC를 켜고 기다리는 중이면 여기서부터 담는다. */
    playOneShot: (side, shot, onEnd) => {
      if (armed) startTape();
      const stop = sound.playOneShot(side, shot, onEnd);
      onChange();
      return stop;
    },
    addFiles: (files) => songs.add(files),
    hasUnsaved: () => takes.hasUnsaved() || sound.taped() !== null,
  };
};
