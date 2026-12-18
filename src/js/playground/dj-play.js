// DJ 플레이 모드. 덱 두 개에 곡을 하나씩 올려 따로 재생하며 이어 섞는다. 프로젝트의 재생선과는 상관없다.
// 왼쪽부터 덱 A, 믹서, 덱 B이고 그 아래에 효과음 패드와 곡 목록이 있다. 소리는 play-engine.js가 낸다.
//
// - 덱마다 재생 / 정지, 자리, 템포, 반복, 효과가 따로다. 정지하면 멈춘 자리에 그대로 선다.
// - 믹서의 크로스페이더로 왼쪽 곡에서 오른쪽 곡으로 넘어간다. 가운데에서는 둘 다 들린다.
// - SYNC를 켜면 다른 덱의 템포를 따라가고 박을 맞춘다.
// - REC를 켜고 재생하면 들리는 믹스가 그대로 담기고, 끄면 아래에 한 줄로 남아 WAV나 MP3로 저장할 수 있다(dj-takes.js).
// - 재생 중인 덱에는 곡을 올리지 않는다. 틀고 있던 곡이 잘못 눌러서 끊기지 않게 한다.

import { bindMixControls, createHolds, drawLevelBar, drawVertical, faderDb, faderValue } from './console.js';
import {
  bindPlatter, bindTouch, bindWave, channelHtml, clockText, createKnobs, createWave, eqHtml, icon, loopHtml, LOOPS, moveDeck, platterHtml,
  setText, showLoop, touchHtml, waveHtml,
} from './dj-deck.js';
import { createSongs, SONG_TYPE } from './dj-songs.js';
import { createTakes } from './dj-takes.js';
import { createPlayEngine } from './play-engine.js';
import { formatDb } from './project.js';
import { SAMPLE_TYPE } from './samples.js';
import { bpmText } from './tempo.js';

const SIDES = ['a', 'b'];
export const COLORS = { a: '#4a90e2', b: '#e5743c' };   // 덱 A, B의 색. 덱 아래 패드의 글자 칸에도 쓴다(dj.js).
const EQ_CUT = 24;           // 플레이 모드의 EQ는 왼쪽으로 끝까지 돌리면 이만큼(dB) 깎는다. 곡을 넘길 때 저음을 바꿔치기할 수 있게 콘솔보다 깊다.
const RATE_STEPS = 1000;     // 템포 슬라이더 한쪽의 칸 수
const RATE_MAX = 50;         // 템포 슬라이더 끝의 값(%)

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
      <label class="deck-tempo" title="템포. 레코드판처럼 빠르게 하면 음높이도 함께 올라갑니다. 방향키는 0.1%씩, 더블클릭하면 원래 빠르기로 돌아갑니다.">
        <span>템포</span><input class="deck-rate" type="range" min="${-RATE_STEPS}" max="${RATE_STEPS}" step="1" value="0" aria-label="덱 ${name} 템포">
        <output class="deck-percent"></output>
      </label>
    </div>
    <div class="deck-body">
      <div class="dj-knobs deck-knobs"></div>
      ${touchHtml(`덱 ${name}`)}
      ${platterHtml(name, '잡으면 음악이 멈추고, 돌리면 판 돌아가는 소리와 함께 재생 위치가 앞뒤로 움직입니다. 놓으면 그 자리에서 이어 재생합니다.')}
    </div>
  </section>`;
};

const eqTitle = `왼쪽으로 끝까지 돌리면 그 소리를 ${EQ_CUT}dB 깎고, 오른쪽은 12dB까지 키웁니다. 더블클릭하면 0으로 돌아갑니다.`;
const faderTitle = '이 덱의 볼륨입니다. 더블클릭하면 0dB로 돌아갑니다.';

const mixerHtml = () => `<section class="booth-mixer" aria-label="믹서">
    <div class="booth-channels">${
  eqHtml('a', '덱 A', eqTitle, EQ_CUT)}${channelHtml('a', '덱 A', faderTitle)}${
  channelHtml('b', '덱 B', faderTitle)}${eqHtml('b', '덱 B', eqTitle, EQ_CUT)}</div>
    <div class="booth-cross" title="크로스페이더: 왼쪽 끝은 덱 A만, 오른쪽 끝은 덱 B만 들리고 가운데에서는 둘 다 들립니다. 더블클릭하면 가운데로 돌아갑니다.">
      <span aria-hidden="true">A</span><input class="booth-xfader" type="range" min="-100" max="100" step="1" value="0" aria-label="크로스페이더"><span aria-hidden="true">B</span>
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
 * @param {object} deps host: createDj가 받은 것(getProject, engine, library, toast, confirmAsk, sampleFile, placeFile),
 *   root: 덱과 믹서를 그릴 곳, onChange(): 재생이나 녹음 상태가 바뀌어 REC 단추와 상태 글을 다시 그려야 할 때
 */
export const createPlay = ({ host, root, onChange }) => {
  const { toast } = host;
  const sound = createPlayEngine({ engine: host.engine });
  const songsEl = document.getElementById('dj-songs');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const levels = createHolds();
  const views = {};
  let focus = 'a';        // 마지막에 만진 덱. Space가 이 덱을 재생하고 멈추고, 숫자 키 1~9가 이 덱의 패드를 누른다.
  let armed = false;      // REC를 켰는지. 멈춰 있을 때 켜면 첫 재생부터 담는다.
  let built = false;

  const deckOf = (side) => sound.decks[side];
  const nameOf = (side) => `덱 ${side.toUpperCase()}`;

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
      toast(`${clockText(take.seconds)} 길이의 믹스를 녹음했습니다. ${leaving ? '플레이 모드를 다시 열면 파일로 저장할 수 있습니다.' : '위에서 WAV나 MP3로 저장하세요.'}`, 5000);
    } else if (recording) toast('녹음된 소리가 없어 남기지 않았습니다.');
    onChange();
  };

  /** REC. 재생 중에 켜면 바로 담기 시작하고, 멈춰 있을 때 켜면 재생(이나 패드)을 기다린다. */
  const toggleRec = () => {
    if (armed) {
      stopTape();
      return;
    }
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
      if (deckOf(to).isPlaying()) toast(`${nameOf(to)}가 재생 중이라 '${song.name}' 곡을 올리지 않았습니다.`);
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

  /* ---------- 화면 만들기 ---------- */

  const build = () => {
    built = true;
    root.innerHTML = deckHtml('a') + mixerHtml() + deckHtml('b');
    const mixer = root.querySelector('.booth-mixer');

    SIDES.forEach((side) => {
      const deck = deckOf(side);
      const el = root.querySelector(`.deck[data-side="${side}"]`);
      const channel = mixer.querySelector(`.booth-ch[data-side="${side}"]`);
      const at = (selector) => el.querySelector(selector);
      const fx = {
        read: (key) => ({ value: deck.fx[key], latched: false }),
        write: (key, value) => {
          deck.setFx(key, value);
          return true;
        },
        live: () => true,
      };
      const wave = at('.deck-wave');
      const view = {
        el,
        channel,
        wave,
        scrub: null,   // 파형을 끄는 동안의 자리(초)
        song: at('.deck-song'),
        bpm: at('.deck-bpm'),
        time: at('.deck-time'),
        rate: at('.deck-rate'),
        percent: at('.deck-percent'),
        play: at('.booth-play'),
        loop: at('[data-act="loop"]'),
        shorter: at('[data-act="shorter"]'),
        longer: at('[data-act="longer"]'),
        sync: at('.deck-sync'),
        fader: channel.querySelector('.fader'),
        db: channel.querySelector('.booth-db'),
        meter: channel.querySelector('canvas'),
        knobs: createKnobs(at('.deck-knobs'), fx),
        touch: bindTouch(el, fx),
        drawWave: createWave(wave),
      };
      views[side] = view;
      [el, channel, mixer.querySelector(`.booth-eq[data-side="${side}"]`)].forEach((part) => part.style.setProperty('--c', COLORS[side]));
      bindPlatter(el, deck);
      // 재생 중에는 손을 뗄 때 한 번만 옮겨 소리가 잘게 끊기지 않게 한다.
      bindWave(wave, (ratio, done) => {
        if (!deck.song) return;
        view.scrub = ratio * deck.song.duration;
        if (done || !deck.isPlaying()) deck.seek(view.scrub);
        if (done) view.scrub = null;
      });

      el.addEventListener('pointerdown', () => { focus = side; });
      el.addEventListener('click', (event) => {
        const act = event.target.closest('button[data-act]')?.dataset.act;
        if (act) acts[act](side);
      });
      const tempo = (value) => {
        deck.setTempo(value);
        render();
      };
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

    bindMixControls(mixer, (el, value) => {
      const { side } = el.closest('[data-side]').dataset;
      focus = side;
      if (el.matches('.fader')) {
        deckOf(side).setVolume(value);
        setText(views[side].db, formatDb(value));
      } else {
        const db = value > 0 ? value / 2 : value;   // 키우는 쪽은 12dB까지만
        deckOf(side).setEq(el.dataset.k.slice(3), db);
        el.setAttribute('aria-valuetext', `${formatDb(db)}dB`);
      }
    });

    const xfader = mixer.querySelector('.booth-xfader');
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

    bindDrop(document.getElementById('dj-booth'));
    bindDrop(songsEl);
    new ResizeObserver(() => { if (!root.hidden) renderWaves(); }).observe(root);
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
      view.el.classList.toggle('empty', !song);
      view.song.textContent = loading[side] ? `'${loading[side].name}' 올리는 중…` : song?.name ?? '곡을 끌어 놓거나 아래 목록에서 올립니다';   // 빈 덱은 곡을 어떻게 올리는지 흐린 글로 알린다
      view.song.title = song?.name ?? '';
      view.play.querySelector('use').setAttribute('href', `img/icons.svg#${playing ? 'stop' : 'play'}`);
      view.play.setAttribute('aria-label', `${name} ${playing ? '정지' : '재생'}`);
      const bpm = deck.bpm();
      view.bpm.textContent = bpm ? bpm.toFixed(1) : '-';
      view.percent.textContent = percentText(deck.tempo);
      view.rate.value = String(rateValue(deck.tempo));
      view.rate.setAttribute('aria-valuetext', `${percentText(deck.tempo)}${bpm ? `, ${bpmText(bpm)} BPM` : ''}`);
      view.sync.setAttribute('aria-pressed', String(deck.sync));
      view.loop.setAttribute('aria-pressed', String(Boolean(loop)));
      view.loop.setAttribute('aria-label', `${name} ${beats}박 반복`);
      view.loop.querySelector('b').textContent = String(beats);
      view.shorter.disabled = beats === LOOPS[0];
      view.longer.disabled = beats === LOOPS[LOOPS.length - 1];
      view.fader.value = faderValue(deck.volume);
      setText(view.db, formatDb(deck.volume));
      showLoop(view.wave, loop && song ? loop.start / song.duration : null, loop && song ? loop.end / song.duration : 0);
    });
    renderWaves();
    onChange();
  }

  /** 매 화면마다: 판, 바늘, 재생선, 노브, 미터, 녹음 줄 */
  const frame = () => {
    SIDES.forEach((side) => {
      const deck = deckOf(side);
      const view = views[side];
      const total = deck.song?.duration ?? 0;
      const at = view.scrub ?? deck.position();
      // 움직임을 줄이면 판이 저절로 돌지 않는다. 손으로 돌릴 때만 따라온다.
      moveDeck(view.el, total ? at / total : 0, still.matches && deck.isMoving() && !deck.isHeld() ? null : at);
      setText(view.time, total ? `${clockText(Math.max(0, at))} / ${clockText(total)}` : '');
      view.knobs.draw();
      view.touch.draw();
      drawVertical(view.meter, levels.hold(side, deck.levels()));
    });
    drawLevelBar(views.out, levels.hold('out', sound.masterLevels()));
    takes.frame();
  };

  /* ---------- 열고 닫기 ---------- */

  return {
    /** 플레이 모드를 연다. 소리 처리기를 쓸 수 없는 브라우저면 false */
    open: async () => {
      if (!(await sound.open())) return false;
      if (!built) build();
      songsEl.hidden = false;
      songs.open();
      render();
      return true;
    },
    /** 닫는다. 덱을 멈추고 녹음을 마친다. 올린 곡과 녹음한 믹스는 그대로 있다. */
    close: async () => {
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
    /** 마지막에 만진 덱('a', 'b'). Space와 숫자 키 1~9가 이 덱에 듣는다. */
    focused: () => focus,
    toggleRec,
    isArmed: () => armed,
    isPlaying: () => built && sound.isPlaying(),
    /** 녹음한 시간(초). 녹음 중이 아니면 null */
    taped: () => sound.taped(),
    /** 덱 side의 효과음 패드 소리를 내고 멈추는 함수를 돌려준다. REC를 켜고 기다리는 중이면 여기서부터 담는다. */
    playOneShot: (side, buffer, onEnd) => {
      if (armed) startTape();
      focus = side;
      const stop = sound.playOneShot(side, buffer, onEnd);
      onChange();
      return stop;
    },
    addFiles: (files) => songs.add(files),
    hasUnsaved: () => takes.hasUnsaved() || sound.taped() !== null,
  };
};
