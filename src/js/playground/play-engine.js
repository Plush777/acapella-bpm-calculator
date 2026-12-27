// 믹스의 소리. 덱 두 개가 프로젝트의 재생선과 상관없이 따로 돈다.
//
//   덱: 곡 전체(처리기 dj-deck) → 음량 맞추기 → EQ → 볼륨 페이더 → 크로스페이더 → 디제잉 효과 → 플레이 마스터(리미터) → 스피커
//   효과음 패드: 패드 소리 → 그 덱의 EQ부터 같은 길
//
// - 채널, 효과, 리미터는 프로젝트 재생과 같은 것(engine.js의 createChannel)을 써서 소리가 같다. 크로스페이더는 채널의
//   오토메이션 게인(auto) 자리에 건다. 마스터는 프로젝트의 것과 따로라 프로젝트의 마스터 페이더나 뮤트에 영향받지 않는다.
// - 곡마다 녹음된 크기가 달라서, 덱에 올릴 때 잰 음량으로 기준 크기에 맞추고 효과음이 들릴 자리(헤드룸)를 비운다(loudness.js).
//   페이더와 따로라 페이더 값은 그대로다.
// - 에코와 리버브도 덱마다 따로 둔다. 에코 간격이 그 덱의 템포를 따라야 하기 때문이다.
// - 템포를 바꾸면 레코드판처럼 음높이도 함께 바뀐다.
// - SYNC를 켠 덱은 다른 덱의 템포를 따라가고, 재생을 시작하거나 자리를 옮길 때 박을 맞춘다.
//   멈춰 있는 덱이 소리 나는 덱의 빠르기를 바꾸지는 않는다(keepPace).
// - 녹음(startTape)은 마스터에서 나가는 소리를 그대로 16비트로 받아 WAV로 만든다.

import { beatNear } from './dj-beats.js';
import { loadDjFx } from './dj-fx.js';
import { createChannel, createReturns, effectOf, LIVE_SMOOTH } from './engine.js';
import { DJ_PARAMS } from './envelope.js';
import { songGain } from './loudness.js';
import { startShot } from './one-shot.js';
import { clamp, dbToGain, gainToDb } from './project.js';
import { createHandPace, RECORD } from './turntable.js';
import { wavHeader } from './wav.js';

const START = 0.03;        // SYNC로 시작할 때 두는 여유(초). 다른 덱의 박을 미리 셈해 그 시각에 맞춰 시작한다.
const SETTLE = 120;        // 판에서 손을 뗀 뒤 제 빠르기가 되어 박을 맞추기까지(ms)
const MAX_TEMPO = 0.5;     // 템포는 원래 빠르기의 50%까지 빠르거나 느리게
const TAPE = 16384;        // 녹음 토막 하나의 길이(샘플)
const TAPE_JOIN = 64;      // 토막을 이만큼 모으면 Blob 하나로 묶는다. 큰 Blob은 브라우저가 디스크로 옮겨 둘 수 있다.
const TAPE_BYTES = 2 ** 32 - 2 ** 20;   // WAV 파일 하나의 한계(4GB)
const QUIET = 10 ** (-72 / 20);         // 녹음 끝에서 잘라 낼 무음의 크기
const TAIL = 0.5;          // 녹음 끝에 남기는 여유(초)

/** 값을 -half부터 half 사이로 감는다. */
const wrap = (value, size) => value - Math.round(value / size) * size;

/** 크로스페이더. 가운데에서는 둘 다 그대로이고, 한쪽으로 밀면 반대쪽만 작아져 끝에서 소리가 없어진다. at은 -1(A만)~1(B만) */
const fadeDb = (away) => (away > 0 ? gainToDb(Math.cos((away * Math.PI) / 2)) : 0);

export const createPlayEngine = ({ engine }) => {
  let context = null;
  let master = null;
  let tape = null;          // 녹음 중 { node, parts(Blob), chunks, bytes, since }
  const decks = {};
  const mix = { cross: 0, master: 0 };

  /* ---------- 덱 ---------- */

  const createDeck = (side) => {
    const returns = createReturns(context, master.input);
    const channel = createChannel(context, master.input, true, returns);
    const node = new AudioWorkletNode(context, 'dj-deck', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: RECORD,
    });
    const trim = context.createGain();   // 곡의 음량 맞추기와 헤드룸. 효과음 패드는 거치지 않는다.
    node.connect(trim).connect(channel.input);
    const rate = context.sampleRate;

    const deck = {
      side,
      song: null,
      tempo: 1,           // 원래 빠르기의 몇 배로 돌릴지
      sync: false,
      loop: null,         // 반복 구간 { start, end }(곡의 초)
      beats: 4,           // 반복 길이(박)
      eq: { low: 0, mid: 0, high: 0 },
      volume: 0,
      fx: Object.fromEntries(DJ_PARAMS.map(({ key }) => [key, 0])),
    };
    const other = () => decks[side === 'a' ? 'b' : 'a'];

    // 처리기가 알려 준 자리. 명령을 보낸 뒤에는 그 명령까지 받은 소식(serial)만 믿는다. 옛 소식을 믿으면 화면이 잠깐 되돌아간다.
    let serial = 0;
    let last = { pos: 0, speed: 0, mode: 'stop', playing: false, time: 0 };
    let held = false;
    let pace = null;
    const post = (type, data = {}, transfer = []) => {
      serial += 1;
      node.port.postMessage({ type, serial, ...data }, transfer);
    };
    node.port.onmessage = ({ data }) => {
      if (data.serial < serial) return;
      const ended = last.playing && !data.playing;   // 멈추라고 하지 않았는데 멈췄으면 곡이 끝난 것이다
      last = { pos: data.pos / rate, speed: data.speed, mode: data.mode, playing: data.playing, time: data.frame / rate };
      if (ended) deck.onEnd?.();
    };

    /** 자리 from에서 to로 갈 때 반복 끝을 지나면 처음으로 돌린 자리. 끝을 넘긴 채로 두면 반복이 풀린다. */
    const inLoop = (from, to) => {
      const { loop } = deck;
      return loop && from < loop.end && to >= loop.end ? loop.start + ((to - loop.start) % (loop.end - loop.start)) : to;
    };

    /** 오디오 시각 time(없으면 지금)에 판이 있을 자리(곡의 초) */
    const position = (time = context.currentTime) => {
      const at = last.pos + last.speed * (time - last.time > 0 ? time - last.time : 0);
      return Math.min(inLoop(last.pos, at), deck.song?.duration ?? 0);
    };

    const bpm = () => (deck.song?.bpm ? deck.song.bpm * deck.tempo : null);

    const applyTempo = () => {
      node.port.postMessage({ type: 'rate', rate: deck.tempo });
      const now = bpm();
      if (!now) return;
      channel.fx.setTempo(now);
      returns.setTempo(now);
    };

    /** 다른 덱과 템포가 같아지는 빠르기. 템포가 두 배쯤 다르면 두 배나 절반으로 본다(70과 140). 맞출 수 없으면 null */
    const matched = () => {
      const [mine, theirs] = [deck.song?.bpm, other().bpm()];
      if (!mine || !theirs) return null;
      let ratio = theirs / mine;
      while (ratio > Math.SQRT2) ratio /= 2;
      while (ratio < Math.SQRT1_2) ratio *= 2;
      return clamp(ratio, 1 - MAX_TEMPO, 1 + MAX_TEMPO);
    };

    /**
     * 오디오 시각 time에 자리 at에 있으면 다른 덱의 박과 맞으려면 얼마나 옮겨야 하는지(곡의 초, 앞뒤로 반 박 안).
     * 두 덱 가운데 더 잦은 박에 맞춘다.
     */
    const offBeat = (at, time) => {
      const mate = other();
      if (!deck.song?.bpm || !mate.song?.bpm) return 0;
      const theirs = mate.position(time);
      const since = (d, pos) => (pos - beatNear(d.song, pos)) / d.tempo;   // 박에서 지난 실제 시간
      const beat = Math.min(60 / bpm(), 60 / mate.bpm());
      return wrap(since(mate, theirs) - since(deck, at), beat) * deck.tempo;
    };

    /** 자리를 at에서 to로 조금 옮긴다. 판을 잡고 있을 때도 된다. */
    const nudge = (at, to, time = context.currentTime) => {
      post('nudge', { by: (to - at) * rate });
      last = { ...last, pos: to, time };
    };

    /** SYNC가 켜져 있고 두 덱이 함께 돌고 있으면 박을 맞춘다. */
    const align = () => {
      if (!deck.sync || held || last.mode !== 'play' || !other().isPlaying()) return;
      const now = context.currentTime;
      const at = position(now);
      const by = offBeat(at, now);
      if (Math.abs(by) >= 0.002) nudge(at, inLoop(at, at + by), now);
    };

    /**
     * 멈춰 있는 이 덱의 곡이나 템포가 달라지기 전에 부른다. 소리가 나는 다른 덱이 이 덱을 따라가고(SYNC) 있으면 거꾸로 이 덱이 따라가게 한다.
     * 그대로 두면 다음 곡을 올리는 순간 듣고 있던 소리의 빠르기가 바뀐다.
     */
    const keepPace = () => {
      const mate = other();
      if (last.playing || !mate.sync || !mate.isPlaying()) return;
      mate.sync = false;
      deck.sync = true;
    };

    /** 휩쓸기 효과(플랜저, 페이저)를 곡의 자리에 맞춘다. */
    const syncFx = (at, time) => channel.fx.sync(time, at / deck.tempo);

    Object.assign(deck, {
      position,
      bpm,
      isPlaying: () => last.playing,
      isMoving: () => last.mode !== 'stop',
      isHeld: () => held,
      levels: () => channel.meter.read().peaks,
      /** 이 덱의 효과음 패드. 곡과 같은 채널 입구로 넣어 EQ, 볼륨 페이더, 크로스페이더, 디제잉 효과를 함께 거친다. 멈추는 함수를 돌려준다. */
      shoot: (sound, onEnd) => startShot(context, sound, channel.input, onEnd),
      /** 곡을 올린다. channels는 곡의 소리(Float32Array 하나나 둘)이고 처리기로 넘긴다. */
      load: (song, channels) => {
        deck.song = song;
        deck.loop = null;
        deck.tempo = 1;
        trim.gain.value = dbToGain(songGain(song.loudness));
        post('load', { channels }, channels.map((channel_) => channel_.buffer));
        last = { pos: 0, speed: 0, mode: 'stop', playing: false, time: 0 };
        keepPace();
        if (deck.sync) deck.tempo = matched() ?? 1;
        applyTempo();
        other().follow();
      },
      play: () => {
        if (!deck.song || last.playing) return;
        const now = context.currentTime;
        if (last.mode === 'brake') {   // 판이 서기 전에 다시 누르면 그 자리에서 제 빠르기로 돌아온다
          post('play', { from: null, when: null });
          last = { ...last, playing: true };
          setTimeout(align, SETTLE);
          return;
        }
        let at = position();
        if (at >= deck.song.duration - 0.01) at = 0;   // 끝까지 들은 곡은 처음부터
        const when = now + START;
        if (deck.sync && other().isPlaying()) at = inLoop(at, at + offBeat(at, when));
        post('play', { from: at * rate, when });
        last = { pos: at, speed: deck.tempo, mode: 'play', playing: true, time: when };
        syncFx(at, when);
      },
      /** 멈춘다. 판이 느려지며 선 자리에 그대로 있다. */
      stop: () => {
        if (!last.playing) return;
        post('stop');
        last = { ...last, playing: false, mode: held ? 'hand' : 'brake' };
      },
      /** 소리를 짧게 잦아들게 하고 바로 세운다. */
      cut: () => {
        held = false;
        post('cut');
        last = { ...last, pos: position(), speed: 0, playing: false, mode: 'stop', time: 0 };
      },
      seek: (at) => {
        if (!deck.song || held) return;
        const to = clamp(at, 0, deck.song.duration);
        post('seek', { to: to * rate });
        last = { ...last, pos: to, time: context.currentTime };
        if (last.playing) syncFx(to, last.time);
        align();
      },
      grab: () => {
        if (!deck.song || held) return false;
        held = true;
        pace = createHandPace();
        post('grab');
        last = { ...last, pos: position(), time: context.currentTime, speed: 0, mode: 'hand' };
        return true;
      },
      turn: (seconds) => {
        // 자리를 옮기는 명령이 아니라서 번호를 올리지 않는다. 올리면 손을 움직이는 내내 자리 소식을 믿지 못한다.
        if (held) node.port.postMessage({ type: 'turn', by: seconds * rate, seconds: pace() });
      },
      release: () => {
        if (!held) return;
        held = false;
        post('release');
        if (!last.playing) return;
        last = { ...last, mode: 'play' };
        setTimeout(align, SETTLE);
      },
      /** 템포를 원래 빠르기의 몇 배로 할지. 손으로 바꾸면 SYNC가 풀린다. */
      setTempo: (tempo) => {
        keepPace();
        deck.sync = false;
        deck.tempo = clamp(tempo, 1 - MAX_TEMPO, 1 + MAX_TEMPO);
        applyTempo();
        other().follow();
      },
      /** SYNC를 켜거나 끈다. 켜면 다른 덱의 SYNC는 끈다(서로 따라갈 수는 없다). 맞출 수 없으면 false */
      setSync: (on) => {
        if (on && matched() === null) return false;
        deck.sync = on;
        if (!on) return true;
        other().sync = false;
        deck.tempo = matched();
        applyTempo();
        align();
        return true;
      },
      /** 다른 덱의 템포가 바뀌었다. SYNC가 켜져 있으면 따라간다. */
      follow: () => {
        const to = deck.sync ? matched() : null;
        if (to === null || to === deck.tempo) return;
        deck.tempo = to;
        applyTempo();
      },
      /** 곡 목록에서 템포를 고쳤다. */
      retempo: () => {
        keepPace();
        if (deck.sync) deck.tempo = matched() ?? deck.tempo;
        applyTempo();
        other().follow();
      },
      setEq: (band, db) => {
        deck.eq = { ...deck.eq, [band]: db };
        channel.apply(deck, true, { smooth: LIVE_SMOOTH });
      },
      setVolume: (db) => {
        deck.volume = db;
        channel.apply(deck, true, { smooth: LIVE_SMOOTH });
      },
      setFx: (key, value) => {
        deck.fx[key] = value;
        channel.dj[key].forEach(([param, map]) => {
          param.setTargetAtTime(map(effectOf(key, value)), context.currentTime, LIVE_SMOOTH);
        });
      },
      setCross: (at) => {
        channel.auto.gain.setTargetAtTime(dbToGain(fadeDb(side === 'a' ? at : -at)), context.currentTime, LIVE_SMOOTH);
      },
      /** 반복을 켜거나(지금 박부터 beats박) 끈다. */
      toggleLoop: () => {
        if (!deck.song) return;
        if (deck.loop) deck.loop = null;
        else {
          const beat = 60 / (deck.song.bpm || 120);
          const at = position();
          const near = beatNear(deck.song, at);
          const start = Math.max(0, near > at + 0.02 ? near - beat : near);
          deck.loop = { start, end: start + deck.beats * beat };
        }
        sendLoop();
      },
      /** 반복 길이(박)를 바꾼다. 반복 중이면 시작 자리는 두고 끝만 옮긴다. */
      setBeats: (beats) => {
        deck.beats = beats;
        if (!deck.loop) return;
        const { start } = deck.loop;
        const length = (beats * 60) / (deck.song.bpm || 120);
        deck.loop = { start, end: start + length };
        sendLoop();
        // 짧게 줄여 지금 자리가 구간 밖에 남으면 박을 지키며 구간 안으로 옮긴다.
        const at = position();
        if (at < deck.loop.end) return;
        const to = start + ((at - start) % length);
        if (held) nudge(at, to);
        else deck.seek(to);
      },
    });

    function sendLoop() {
      const { loop } = deck;
      node.port.postMessage({ type: 'loop', loop: loop && { start: loop.start * rate, end: loop.end * rate } });
    }

    channel.apply(deck);
    return deck;
  };

  /* ---------- 녹음 ---------- */

  /** 마스터에서 나가는 소리를 받아 두기 시작한다. onFull은 WAV 하나에 담을 수 있는 만큼 찼을 때 부른다. */
  const startTape = (onFull) => {
    if (tape) return;
    const node = new AudioWorkletNode(context, 'dj-tape', {
      numberOfInputs: 1, numberOfOutputs: 0, processorOptions: { size: TAPE, quiet: QUIET },
    });
    master.output.connect(node);
    const now = { node, parts: [], chunks: [], bytes: 0, since: context.currentTime, finish: null };
    node.port.onmessage = ({ data }) => {
      now.chunks.push(data.data);
      now.bytes += data.data.byteLength;
      if (now.chunks.length >= TAPE_JOIN) now.parts.push(new Blob(now.chunks.splice(0)));
      if (data.done) now.finish(data);
      else if (now.bytes > TAPE_BYTES && tape === now) onFull();
    };
    tape = now;
  };

  /** 녹음을 마치고 WAV로 만든다. 멈춘 뒤의 긴 무음은 조금만 남기고 자른다. 소리가 하나도 없으면 null */
  const stopTape = async () => {
    if (!tape) return null;
    const { node, parts, chunks } = tape;
    const done = new Promise((resolve) => { tape.finish = resolve; });
    tape = null;
    node.port.postMessage('end');
    const { frames, last } = await done;
    master.output.disconnect(node);
    if (!last) return null;
    const { sampleRate } = context;
    const keep = Math.min(frames, last + Math.round(TAIL * sampleRate));
    const sound = new Blob([...parts, ...chunks]).slice(0, keep * 4);   // 왼쪽과 오른쪽이 2바이트씩
    const header = wavHeader({ channels: 2, frames: keep, sampleRate, bitDepth: 16 });
    return { blob: new Blob([header, sound], { type: 'audio/wav' }), seconds: keep / sampleRate, sampleRate };
  };

  /* ---------- 믹서 ---------- */

  /** 처음 열 때 장치를 만든다. 처리기를 쓸 수 없는 브라우저이거나 처리기 파일을 받지 못했으면 false. 다음에 열 때 다시 해 본다. */
  const open = async () => {
    context = engine.ensureContext();
    if (master) return true;
    if (!(await loadDjFx(context))) return false;
    if (master) return true;   // 불러오는 동안 또 눌렀다
    master = createChannel(context, context.destination, true, null, { limit: true });
    master.apply({ volume: mix.master });
    decks.a = createDeck('a');
    decks.b = createDeck('b');
    return true;
  };

  return {
    open,
    decks,
    mix,
    context: () => context,
    isReady: () => Boolean(master),
    isPlaying: () => Object.values(decks).some((deck) => deck.isPlaying()),
    setCross: (at) => {
      mix.cross = at;
      Object.values(decks).forEach((deck) => deck.setCross(at));
    },
    setMaster: (db) => {
      mix.master = db;
      master.apply({ volume: db }, true, { smooth: LIVE_SMOOTH });
    },
    masterLevels: () => master.meter.read().peaks,
    /** 덱 side('a', 'b')의 효과음 패드. 그 덱의 채널을 지나 마스터로 나가고 녹음에도 담긴다. 멈추는 함수를 돌려준다. */
    playOneShot: (side, sound, onEnd) => decks[side].shoot(sound, onEnd),
    startTape,
    stopTape,
    /** 녹음한 시간(초). 녹음 중이 아니면 null */
    taped: () => (tape ? context.currentTime - tape.since : null),
  };
};
