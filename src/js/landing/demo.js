// 맞춰 보기: 아카펠라와 비트의 BPM을 넣고, 아카펠라 길이를 맞추기 전과 맞춘 뒤를 그림과 소리로 견준다.
// 계산은 계산기와 같은 함수(core/calc.js)를 쓴다. 계산기의 '반주'가 여기의 비트다. 코드에서 vocal은 아카펠라다.

import { driftOver, spanSeconds, stretchRatio } from '../core/calc.js';
import { createCounter } from '../views/count.js';
import { BARS, renderBeat, renderVocal } from './sounds.js';
import { t } from './lang.js';

const RATE = 24000;
const LEAD_IN = 0.08;
const byId = (id) => document.getElementById(id);

/** 들려줄 소리. 만드는 데 0.2초쯤 걸리므로 같은 빠르기는 다시 만들지 않는다. */
const cache = new Map();
const soundOf = (kind, bpm) => {
  const key = `${kind} ${bpm}`;
  if (!cache.has(key)) {
    if (cache.size > 6) cache.clear();
    cache.set(key, (kind === 'beat' ? renderBeat : renderVocal)(60 / bpm, RATE));
  }
  return cache.get(key);
};

export const createDemo = () => {
  const time = byId('demo-time');
  const playhead = byId('demo-playhead');
  const button = byId('demo-play');
  const result = byId('demo-result');
  const inputs = { vocal: byId('demo-vocal'), beat: byId('demo-beat') };
  const modes = [...byId('demo').querySelectorAll('.ld-seg button')];

  const song = { vocal: 73, beat: 67, fit: false };
  let playing = null;   // { context, frame }

  // 비율 숫자는 계산기와 같은 방법으로 앞의 값에서 새 값까지 세며 바뀐다.
  // 처음에는 결과 칸이 나타나기 시작할 때(reveal.js) 0부터 센다. 숨어 있는 동안 세면 다 센 뒤에야 보인다.
  const ratioCounter = createCounter(byId('demo-ratio'), (value) => `${value.toFixed(2)}%`);
  let counting = !document.documentElement.classList.contains('ld-motion');

  /** 시간 축의 길이(초). 비트와 보컬 가운데 긴 쪽에 맞춘다. 맞추기 전후로 축이 그대로여야 늘어나는 것이 보인다. */
  const axis = () => Math.max(spanSeconds(song.beat, BARS, 4), spanSeconds(song.vocal, BARS, 4));

  const render = () => {
    const ratio = stretchRatio(song.beat, song.vocal);
    const percent = (ratio * 100).toFixed(2);
    const beatSpan = spanSeconds(song.beat, BARS, 4);
    const vocalSpan = song.fit ? beatSpan : spanSeconds(song.vocal, BARS, 4);
    time.style.setProperty('--beat-width', `${(beatSpan / axis()) * 100}%`);
    time.style.setProperty('--vocal-width', `${(vocalSpan / axis()) * 100}%`);
    modes.forEach((mode) => mode.setAttribute('aria-pressed', String(mode.dataset.fit === String(song.fit))));

    const { sec } = driftOver({ instBpm: song.beat, vocalBpm: song.vocal, ratio: 1, bars: BARS, beatsPerBar: 4 });
    const same = percent === '100.00';
    if (counting) ratioCounter.countTo(ratio * 100);
    else byId('demo-ratio').textContent = `${percent}%`;
    byId('demo-ratio-sr').textContent = `${percent}%`;
    byId('demo-say').textContent = same ? t('demo.same') : t('demo.match', { ratio: percent });
    byId('demo-drift').textContent = same ? '' : t(sec > 0 ? 'demo.ahead' : 'demo.behind', { bars: BARS, sec: Math.abs(sec).toFixed(2) });
    // 단추는 아이콘만 있는 동그라미라, 이름(들어 보기, 멈추기)은 낭독기와 툴팁이 읽는 aria-label, title에 적는다.
    const label = t(playing ? 'demo.stop' : 'demo.play');
    button.setAttribute('aria-label', label);
    button.title = label;
    byId('demo-play-icon').setAttribute('href', `img/icons.svg#${playing ? 'stop' : 'play'}`);
  };

  const stop = () => {
    if (!playing) return;
    cancelAnimationFrame(playing.frame);
    playing.context.close().catch(() => {});
    playing = null;
    playhead.hidden = true;
    render();
  };

  /** 두 소리를 함께 시작하고, 끝날 때까지 재생선을 옮긴다. */
  const start = (current) => {
    const { context } = current;
    const tracks = [
      [soundOf('beat', song.beat), 0.63],
      [soundOf('vocal', song.fit ? song.beat : song.vocal), 0.6],
    ];
    const startAt = context.currentTime + LEAD_IN;
    tracks.forEach(([samples, level]) => {
      const buffer = context.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(samples, 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = level;
      source.connect(gain).connect(context.destination);
      source.start(startAt);
    });
    if (context.state === 'suspended') context.resume();

    const end = Math.max(...tracks.map(([samples]) => samples.length / RATE));
    const length = axis();
    playhead.hidden = false;
    const follow = () => {
      if (playing !== current) return;
      const elapsed = context.currentTime - startAt;
      if (elapsed >= end) { stop(); return; }
      playhead.style.transform = `translateX(${(Math.max(0, elapsed) / length) * time.clientWidth}px)`;
      current.frame = requestAnimationFrame(follow);
    };
    follow();
  };

  const play = () => {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    // 아이폰에서 무음 스위치가 켜져 있어도 들리게 한다. 지원하지 않는 브라우저는 그냥 지나간다.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    // 누른 순간에 만들어야 브라우저가 소리를 막지 않는다.
    const current = { context: new Context(), frame: 0 };
    playing = current;
    render();
    // 단추가 먼저 바뀌어 보이도록 화면을 한 번 그린 다음 소리를 만든다.
    requestAnimationFrame(() => setTimeout(() => { if (playing === current) start(current); }));
  };

  button.addEventListener('click', () => (playing ? stop() : play()));

  // 듣는 중에 바꾸면 바꾼 쪽을 처음부터 다시 들려준다.
  modes.forEach((mode) => mode.addEventListener('click', () => {
    const again = Boolean(playing);
    stop();
    song.fit = mode.dataset.fit === 'true';
    render();
    if (again) play();
  }));

  const readable = (input) => input.validity.valid && Number.isFinite(input.valueAsNumber);
  Object.entries(inputs).forEach(([name, input]) => {
    // 새로고침해도 브라우저가 입력칸 값을 남겨 두므로 그 값에서 시작한다.
    if (readable(input)) song[name] = input.valueAsNumber;
    input.addEventListener('input', () => {
      if (!readable(input)) return;   // 다 적을 때까지 앞의 값을 둔다.
      stop();
      song[name] = input.valueAsNumber;
      render();
    });
    // 쓸 수 없는 값으로 칸을 떠나면 마지막으로 쓴 값으로 돌린다.
    input.addEventListener('change', () => { if (!readable(input)) input.value = song[name]; });
  });

  result.addEventListener('animationstart', (event) => {
    if (counting || event.target !== result) return;
    counting = true;
    render();
  });

  // 다른 탭으로 가면 멈춘다. 플레이그라운드를 새 창으로 열 때 소리가 겹치지 않게 한다.
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

  render();
  return { render };
};
