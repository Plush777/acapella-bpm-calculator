// 시작점. 상태, 화면, 입력을 이어 붙인다.

import { percent2 } from './core/format.js';
import { activeRatio, fitRatio } from './core/selectors.js';
import { dehydrate, hydrate, reducer } from './core/state.js';
import { createStore } from './core/store.js';
import { createClickPlayer } from './features/click-player.js';
import { attachCopy } from './features/clipboard.js';
import { askDawAtEntry, bindDawLinks } from './features/daw.js';
import { createHintToast } from './features/hint-toast.js';
import { attachSheet } from './features/sheet.js';
import { createSoloPlay } from './features/solo-play.js';
import { load, save } from './features/storage.js';
import { byId, on, onButton, setHidden, setText } from './views/dom.js';
import { renderDrift } from './views/drift.js';
import { renderPlayButton } from './views/player.js';
import { halfOrDoubleHint, renderRatio, renderTempo } from './views/tempo.js';
import { hidePlayhead, renderTimeline, showPlayhead } from './views/timeline.js';

const INPUTS = ['bi', 'bv', 'olen'];
const VIEWS = [renderTempo, renderRatio, renderDrift, renderTimeline];

const { dispatch, getState, subscribe } = createStore(reducer, hydrate(load()));

const hintToast = createHintToast(byId('toast'), byId('sheet'));

const render = (state) => {
  VIEWS.forEach((view) => view(state));
  hintToast(halfOrDoubleHint(state));
};

/* ---------- 메트로놈 ---------- */

const songOf = (state) => ({
  instBpm: state.bpm.bi,
  vocalBpm: state.bpm.bv,
  ratio: activeRatio(state),
  bars: state.bars,
  beatsPerBar: state.beatsPerBar,
});

const isSameSong = (a, b) => JSON.stringify(songOf(a)) === JSON.stringify(songOf(b));

// 다른 브라우저 창이나 탭의 계산기, DAW에서 재생을 시작하면 여기 박자 소리를 멈추고 알린다(solo-play.js).
// 알림은 힌트 알림과 같은 자리(#toast)를 잠깐 빌려 쓴다.
let soloTimer = 0;
const solo = createSoloPlay({
  onTakenOver: () => {
    if (!player.isPlaying()) return;
    player.stop();
    const toast = byId('toast');
    toast.textContent = '다른 창에서 재생을 시작해서 여기 재생을 멈췄습니다.';
    toast.classList.add('show');
    clearTimeout(soloTimer);
    soloTimer = setTimeout(() => toast.classList.remove('show'), 4000);
  },
});

const player = createClickPlayer({
  onStart: () => {
    renderPlayButton(true);
    solo.claim();   // 다른 창의 소리는 멈추게 한다
  },
  onStop: () => {
    renderPlayButton(false);
    hidePlayhead();
  },
  onProgress: (time) => showPlayhead(getState(), time),
  onUnsupported: () => setHidden('playerr', false),
});

/* ---------- 입력 연결 ---------- */

const bindInputs = () => {
  INPUTS.forEach((id) =>
    on(id, 'input', ({ target }) => dispatch({ type: 'field', id, value: target.value })));

  on('meter', 'change', ({ target }) => dispatch({ type: 'meter', value: Number(target.value) }));
  onButton('bars', ({ dataset }) => dispatch({ type: 'bars', value: Number(dataset.v) }));
  onButton('mode', ({ dataset }) => dispatch({ type: 'mode', value: dataset.v }));
  onButton('scale', ({ dataset }) => dispatch({ type: 'vocalScale', factor: Number(dataset.v) }));

  on('play', 'click', () => player.toggle(songOf(getState())));
};

const bindFeatures = () => {
  attachSheet(byId('sheet'), {
    opener: byId('settings'),
    closers: [byId('sheet-close'), byId('sheet-done')],
    content: byId('options'),
    wideSlot: byId('options-home'),
    narrowSlot: byId('sheet-body'),
  });

  attachCopy(byId('copy'), byId('copybox'), () => percent2(fitRatio(getState())));

  new ResizeObserver(() => renderTimeline(getState())).observe(byId('tl'));
};

/* ---------- 화면 보이기 ---------- */

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** 화면에 쓰인 글자의 글꼴을 미리 받아 둔다. 글꼴이 바뀌면서 화면이 흔들리지 않게 하려는 것이다. 굵기는 한 파일에 모두 들어 있다. */
const loadFonts = () => {
  if (!document.fonts) return Promise.resolve();
  return document.fonts.load('16px "Inter Variable"', document.body.textContent).catch(() => {});
};

/** 내용과 글꼴이 모두 준비된 다음 한 번에 보여 준다. 늦어도 1.5초 뒤에는 보여 준다. */
const revealWhenReady = () =>
  Promise.race([loadFonts(), wait(1500)]).then(() => {
    document.documentElement.classList.remove('loading');
  });

/* ---------- 시작 ---------- */

subscribe((next, prev) => {
  if (!isSameSong(next, prev)) player.stop();
  render(next);
  save(dehydrate(next));
});

bindInputs();
bindFeatures();
bindDawLinks();
render(getState());
byId('boot').remove();
// 화면이 보인 뒤에 묻는다. 플레이그라운드 입구로 들어왔고 작업하던 기록이 있으면 DAW로 갈지 묻는다.
revealWhenReady().then(askDawAtEntry);
