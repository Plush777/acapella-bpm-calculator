// DJ 화면. 두 가지 모드가 있다.
//
// - 타임라인: 프로젝트의 트랙 하나를 덱에 올려 디제잉 효과(필터, 에코, 리버브, 플랜저, 페이저)와 효과음을 입힌다(dj-booth.js).
// - 플레이: 프로젝트와 상관없이 덱 두 개에 곡을 올려 따로 재생하며 섞는다(dj-play.js). 여기서는 REC 단추, 상태 글, 패드만 함께 쓴다.
//   패드는 덱 A와 덱 B 아래에 한 벌씩 있고, 두 벌이 같은 소리를 낸다. 소리는 그 덱의 EQ, 볼륨, 크로스페이더, 효과를 지난다.
//   단축키도 덱마다 따로다: 덱 A는 숫자 줄 1~0, 덱 B는 가운데(홈) 줄 A~;. 효과, EQ 단축키는 dj-deck.js, 크로스페이더는 dj-play.js에 있다.
//   REC는 덱에 곡이 하나 이상 올라가야 켤 수 있다. 타임라인 모드도 덱에 올린 트랙에 소리가 있어야 켤 수 있다.
//
// 타임라인 모드:
// - 효과 노브는 덱에 올린 트랙에 건다. 재생 중에 돌리면 정지할 때까지 그 값으로 붙잡는다(래치, engine.js).
// - 녹화(REC)를 켜고 재생하면 돌린 움직임을 정지할 때 그 트랙의 오토메이션 그래프(Filter, Echo, Reverb, Flanger, Phaser 레인)로 남긴다.
//   그래프는 볼륨, 팬 그래프처럼 점을 옮기고 지우며 고친다. 녹화한 구간에 있던 점은 새 움직임으로 바뀐다.
// - 패드를 누르면 효과음이 바로 나고, 녹화 중이면 'DJ 효과음' 트랙의 그 자리에 클립으로 놓인다.
// - 녹화 한 번(재생부터 정지까지)은 실행 취소 한 번으로 되돌린다.
// - 패드마다 소리가 네 가지(Vox는 다섯 가지) 있다(dj-sounds.js). 'DJ FX 종류 설정' 창(dj-kinds.js)에서 하나를 고르고, 오디오 파일을 끌어 놓으면 그 소리로 바꾼다.
//   고른 것과 파일은 이 브라우저에 기억한다.

import { loadKind, PAD_SOUNDS } from './dj-sounds.js';
import { BARS, barsOf } from './dj-bars.js';
import { createBooth } from './dj-booth.js';
import { clockText, escapeHtml, setText } from './dj-deck.js';
import { createKinds } from './dj-kinds.js';
import { COLORS as DECK_COLORS, createPlay } from './dj-play.js';
import { AUDIO_FILE } from './dj-songs.js';
import { DJ_PARAMS, dbAt, pasteRange, paramOf, pointsOf, readMap, readPoints, lanesOf } from './envelope.js';
import { createDb } from './idb.js';
import { SAMPLE_TYPE } from './samples.js';
import { createClip, createTrack } from './project.js';

const PAD_TRACK_NAME = 'DJ 효과음';
const PAD_TYPE = 'dj-pad=1';     // 패드 소리임을 알리는 표시. library.js가 템포와 키를 찾지 않는다.
const JUMP = 0.5;                // 재생 위치가 이보다 크게 건너뛰면(반복, 재생선 옮기기) 기록을 새 구간으로 나눈다(초).
const SIMPLIFY = 0.004;          // 녹화한 점을 줄일 때 그래프 높이(0~1)로 이만큼 안 차이는 점은 뺀다.
const HOLD = 0.1;                // 노브를 이보다 오래 멈춰 두었으면 그동안을 평평하게 남긴다(초). 짧으면 이어 돌린 것으로 보고 비스듬히 잇는다.

// 패드에 바꿔 넣은 소리는 이 브라우저(IndexedDB)에 패드 자리(key)마다 { name, type, bytes }로 둔다.
const db = createDb('acapella-playground-dj', ['pads']);

// 패드마다 고른 소리 { 패드 자리: 소리 id }. 사용자가 넣은 파일이면 OWN이고, 고르지 않은 패드는 적지 않는다.
const PICKS_KEY = 'acapella-playground-dj-kinds';
const OWN = 'own';

// 패드 단축키. 패드에 이 글자를 적는다. 타임라인 모드와 플레이 모드의 덱 A는 숫자 줄, 덱 B는 가운데(홈) 줄이다.
// 덱 B에 홈 줄을 쓰는 것은 플레이 모드에서 쓰는 다른 단축키(Space, I, X, B, Esc)와 겹치지 않고 Shift 없이 칠 수 있어서다.
// 열 번째 패드(Vox)는 숫자 줄의 0, 홈 줄의 L 오른쪽 ;이다. 자판 순서 그대로라 손이 옆으로 한 칸만 간다.
const PAD_KEYS = { a: '1234567890', b: 'ASDFGHJKL;' };

/** 플레이 모드에서 키(event.code)가 누르는 패드 { side, i }. 패드 키가 아니면 null */
export const playPadOf = (code) => {
  const char = code === 'Semicolon' ? ';' : /^(?:Digit|Key)(.)$/.exec(code)?.[1];
  if (!char) return null;
  const side = Object.keys(PAD_KEYS).find((s) => PAD_KEYS[s].includes(char));
  return side ? { side, i: PAD_KEYS[side].indexOf(char) } : null;
};

const readPicks = () => {
  try {
    return JSON.parse(localStorage.getItem(PICKS_KEY)) || {};
  } catch {
    return {};
  }
};

const baseName = (name) => name.replace(/\.[^.]+$/, '');

/**
 * 녹화한 점을 줄인다(더글라스-포이커). 그래프 높이로 eps보다 덜 벗어나는 점은 빼도 선 모양이 거의 같다.
 * 매 화면마다 기록해 점이 아주 많으므로, 그래프에서 고치기 쉽게 줄여서 넣는다.
 */
const simplify = (points, scale, eps = SIMPLIFY) => {
  if (points.length < 3) return points;
  const level = (p) => scale.toLevel(p.db);
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1;
    let far = eps;
    for (let i = a + 1; i < b; i += 1) {
      const u = (points[i].t - points[a].t) / (points[b].t - points[a].t || 1);
      const line = level(points[a]) + (level(points[b]) - level(points[a])) * u;
      const distance = Math.abs(level(points[i]) - line);
      if (distance > far) {
        far = distance;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = true;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
};

/**
 * @param {object} host main.js가 넘기는 것들
 *   getProject(), view, engine, library, actions(콘솔과 같은 조작), levelOf(id), clearPeak(id), stopProject(): 프로젝트 재생 멈추기,
 *   claimSound(): 덱 재생을 시작했다고 다른 브라우저 창에 알려 그쪽 소리를 멈추게 하기,
 *   toast(text, ms), confirmAsk(title, message, options), menu(html, x, y, label, onPick), placeFile(file): 새 트랙에 놓기,
 *   sampleFile(id): 받은 샘플을 File로, apply(next): 실행 취소 기록 없이 바꾸기,
 *   finishTake(base, next, info): 녹화 한 번을 실행 취소 한 번으로 남기기
 */
export const createDj = (host) => {
  const { engine, library } = host;
  const recButton = document.getElementById('dj-rec');
  const recTime = document.getElementById('dj-rec-time');
  const status = document.getElementById('dj-status');
  const padsRow = document.getElementById('booth-pads');
  const padsEl = document.getElementById('dj-pads');   // 타임라인 모드의 패드 한 줄
  // 플레이 모드의 덱 A, B 패드 묶음
  const deckPads = Object.fromEntries([...padsRow.querySelectorAll('.booth-pad-deck')].map((el) => [el.dataset.side, el]));
  Object.entries(deckPads).forEach(([side, el]) => el.style.setProperty('--c', DECK_COLORS[side]));
  const hushButton = document.getElementById('dj-hush');
  const fileInput = document.getElementById('dj-pad-file');

  let armed = false;      // 녹화 단추를 켰는지. 켠 채로 재생하는 동안 기록한다.
  let take = null;        // 기록 중인 녹화 { base, segs: Map(트랙 id → Map(항목 → 구간들)), clips }
  let mode = null;        // 펴 놓은 모드: 'timeline', 'play', 닫혀 있으면 null

  const padTrack = (project = host.getProject()) => project.tracks.find((track) => track.djPads) || null;

  /* ---------- 노브 ---------- */

  /** 노브에 보일 값: 붙잡은 값이 있으면 그 값, 없으면 덱 자리의 그래프 값 */
  const read = (key) => {
    const track = booth.track();
    if (!track) return { value: 0, latched: false };
    const latched = engine.latchedValue(track.id, key);
    if (latched !== null) return { value: latched, latched: true };
    return { value: dbAt(readPoints(track, key), booth.head(), paramOf(key).scale), latched: false };
  };

  let warned = false;
  /** 덱에 올린 트랙의 항목 key를 value로 움직인다. 덱이 재생 중일 때만 소리에 걸고, 녹화 중이면 기록한다. 움직였으면 true */
  const write = (key, value) => {
    const track = booth.track();
    if (!track) return false;
    if (!engine.isDeckPlaying()) {
      if (!warned) host.toast('효과 노브, 터치 패드, FX ON/OFF는 덱을 재생하는 동안 움직입니다. REC를 켜고 재생하면 움직임이 그래프로 남습니다.', 4000);
      warned = true;
      return false;
    }
    const fitted = paramOf(key).scale.fit(value);
    engine.latch(track.id, key, fitted);
    // 레코드판을 잡고 있는 동안은 위치가 앞뒤로 오가므로 적지 않는다. 손을 떼면 그 자리부터 다시 적는다.
    if (!engine.isHeld()) record(track.id, key, engine.deckPosition(), fitted);
    return true;
  };

  const fx = { read, write, live: () => engine.isDeckPlaying(), how: '덱을 재생하는 동안' };

  /* ---------- 녹화: 노브 움직임을 구간마다 점으로 모은다 ---------- */

  /** 구간을 닫는다. 마지막 값을 끝 자리 점으로 남긴다. */
  const closeSeg = (seg) => {
    if (seg.closed) return;
    const last = seg.points[seg.points.length - 1];
    if (seg.lastT - last.t > 0.001) seg.points.push({ t: seg.lastT, db: seg.lastV });
    seg.closed = true;
  };

  /**
   * 트랙의 항목 key가 프로젝트 시간 t에 value였다고 적는다. 값이 그대로면 점을 더하지 않고 시간만 늘린다.
   * 재생 위치가 뒤로 가거나 크게 건너뛰면(반복 구간, 자리 옮기기) 앞 구간을 닫고 새 구간을 연다.
   */
  const record = (trackId, key, t, value) => {
    if (!take || t === null) return;
    if (!take.segs.has(trackId)) take.segs.set(trackId, new Map());
    const byKey = take.segs.get(trackId);
    if (!byKey.has(key)) byKey.set(key, []);
    const list = byKey.get(key);
    const pass = engine.passBounds();
    let seg = list[list.length - 1];
    if (!seg || seg.closed || t < seg.lastT - 0.005 || t - seg.lastT > JUMP) {
      if (seg && !seg.closed) {
        // 반복 구간 끝에서 처음으로 돌아왔으면 앞 구간을 반복 끝까지 늘인다. 화면이 몇 ms 늦게 적어서 생기는 틈을 메운다.
        if (Number.isFinite(seg.passTo) && seg.passTo - seg.lastT < JUMP) seg.lastT = seg.passTo;
        closeSeg(seg);
      }
      // 반복이나 자리를 옮긴 바로 뒤라면 새 구간을 그 재생 구간 처음부터 시작한다. 그래야 반복할 때 처음 몇 ms가 꺼지지 않는다.
      const start = seg && pass && t - pass.from < JUMP ? pass.from : t;
      list.push({ points: [{ t: start, db: value }], lastT: t, lastV: value, closed: false, passTo: pass?.to });
      return;
    }
    seg.passTo = pass?.to;
    if (value !== seg.lastV) {
      const last = seg.points[seg.points.length - 1];
      // 노브를 한동안 멈춰 두었으면 그동안은 평평하게 두고, 다시 돌린 순간부터 새 값으로 잇는다.
      // 돌리는 중의 짧은 멈춤(마우스 움직임 사이)은 계단이 되지 않게 그냥 비스듬히 잇는다.
      if (seg.lastT - last.t > HOLD) seg.points.push({ t: seg.lastT, db: seg.lastV });
      const end = seg.points[seg.points.length - 1];
      if (t - end.t < 0.001) end.db = value;
      else seg.points.push({ t, db: value });
    }
    seg.lastT = Math.max(seg.lastT, t);
    seg.lastV = value;
  };

  /** 매 화면마다: 붙잡은 값은 손을 떼고 있어도 계속 적는다(정지하거나 녹화를 끌 때까지). */
  const sample = () => {
    if (!take || !engine.isDeckPlaying() || engine.isHeld()) return;
    const t = engine.deckPosition();
    host.getProject().tracks.forEach((track) => DJ_PARAMS.forEach(({ key }) => {
      const value = engine.latchedValue(track.id, key);
      if (value !== null) record(track.id, key, t, value);
    }));
  };

  const startTake = () => {
    if (take) return;
    take = { base: host.getProject(), segs: new Map(), clips: 0 };
  };

  /** 녹화를 마친다. 모은 움직임을 움직인 트랙의 그래프에 넣고, 녹화 한 번을 실행 취소 한 번으로 남긴다. */
  const finishTake = () => {
    if (!take) return;
    sample();   // 마지막 순간까지 적고 마친다
    const done = take;
    take = null;
    let next = host.getProject();
    const written = [];   // 그래프를 남긴 트랙마다 { trackId, keys }
    done.segs.forEach((byKey, trackId) => {
      if (!next.tracks.some((track) => track.id === trackId)) return;
      byKey.forEach((list, key) => {
        const { scale } = paramOf(key);
        const track = next.tracks.find((t) => t.id === trackId);
        let points = pointsOf(track, key);
        list.forEach((seg) => {
          closeSeg(seg);
          const pts = simplify(seg.points, scale);
          const start = pts[0].t;
          const copied = {
            unit: scale.unit,
            length: pts[pts.length - 1].t - start,
            points: pts.map((p) => ({ t: p.t - start, db: scale.fit(p.db) })),
          };
          points = pasteRange(points, copied, start, scale);
        });
        const lanes = lanesOf(track);
        next = {
          ...next,
          tracks: next.tracks.map((t) => (t.id === trackId ? {
            ...t,
            automation: {
              ...t.automation,
              [key]: points,
              lanes: lanes.includes(key) ? lanes : [...lanes, key],
              read: { ...readMap(t), [key]: true },   // 녹화한 것이 들리도록 읽기를 켠다
            },
          } : t)),
        };
      });
      written.push({ trackId, keys: [...byKey.keys()] });
    });
    render();
    if (!written.length && !done.clips) return;
    host.finishTake(done.base, next, { written, clips: done.clips });
  };

  /** 녹화 단추. 재생 중에 켜면 그때부터 기록하고, 끄면 그때까지 기록한 것을 남긴다. */
  const toggleRec = () => {
    if (mode === 'play') {
      play.toggleRec();
      return;
    }
    if (!armed && !booth.hasSound()) return;
    armed = !armed;
    if (armed) preparePads();
    if (engine.isDeckPlaying()) {
      if (armed) startTake();
      else finishTake();
    }
    render();
  };
  recButton.addEventListener('click', toggleRec);

  /* ---------- 패드 ---------- */

  // 패드마다 { key, name(기본 이름), kinds, pick: 고른 소리 id, custom: 사용자가 넣은 파일 { name, type, bytes } | null, buffer, sourceId, job }
  const picks = readPicks();
  const pads = PAD_SOUNDS.map((sound) => ({ ...sound, pick: picks[sound.key] ?? null, custom: null, buffer: null, sourceId: null, job: null }));

  /** 사용자가 넣은 파일로 소리를 내는지. 파일을 둔 채 다른 소리를 고를 수 있다. */
  const isOwn = (pad, pick = pad.pick) => Boolean(pad.custom) && (pick === null || pick === OWN);
  /** 고른 기본 소리. 고르지 않았으면 첫 번째 */
  const kindOf = (pad, pick = pad.pick) => pad.kinds.find((kind) => kind.id === pick) ?? pad.kinds[0];

  const padName = (pad) => (isOwn(pad) ? baseName(pad.custom.name) : pad.name);

  /** 패드가 놓인 덱('a', 'b'). 타임라인 모드의 패드면 null */
  const sideOf = (el) => el.closest('.booth-pad-deck')?.dataset.side ?? null;
  /** 패드 판: 타임라인 모드는 한 줄, 플레이 모드는 덱마다 */
  const boardOf = (side) => (side ? deckPads[side].querySelector('.dj-pads') : padsEl);

  /** 패드 열 개. keys는 패드마다 적을 단축키 글자 */
  const padsHtml = (keys) => pads.map((pad, i) => `<button type="button" class="dj-pad${isOwn(pad) ? ' custom' : ''}" data-i="${i}"
        title="${escapeHtml(isOwn(pad) ? padName(pad) : `${pad.name}: ${kindOf(pad).name}`)} (${keys[i]} 키). 누르면 소리가 나고, 녹화 중이면 함께 남습니다. 오디오 파일을 끌어 놓거나 오른쪽 클릭해 소리를 바꿉니다.">
        <kbd class="dj-pad-key">${keys[i]}</kbd><span class="dj-pad-name">${escapeHtml(padName(pad))}</span>
      </button>`).join('');

  // 판 셋에 같은 패드를 그린다(단축키 글자만 다르다). 보이는 것은 지금 모드의 판뿐이다.
  const renderPads = () => {
    padsEl.innerHTML = padsHtml(PAD_KEYS.a);
    Object.entries(deckPads).forEach(([side, el]) => { el.querySelector('.dj-pads').innerHTML = padsHtml(PAD_KEYS[side]); });
    renderShots();   // 다시 그려도 소리가 나는 패드의 불은 켜 둔다.
  };

  /** 소리 파일의 내용. pick을 주면 그 소리, 주지 않으면 지금 고른 소리 */
  const bytesOf = (pad, pick = pad.pick) => (isOwn(pad, pick) ? Promise.resolve(pad.custom.bytes) : loadKind(kindOf(pad, pick)));

  const decode = async (pad, pick) => {
    const bytes = await bytesOf(pad, pick);
    return engine.ensureContext().decodeAudioData(bytes.slice(0));
  };

  /** 패드 소리(AudioBuffer)를 푼다. 한 번 푼 것은 다시 쓴다. */
  const bufferOf = (pad) => {
    if (pad.buffer) return Promise.resolve(pad.buffer);
    if (!pad.job) {
      const job = decode(pad);
      pad.job = job;
      // 푸는 동안 다른 소리로 바꿨으면(job이 달라졌으면) 옛 소리를 담아 두지 않는다.
      job.then((buffer) => { if (pad.job === job) pad.buffer = buffer; }, () => {})
        .finally(() => { if (pad.job === job) pad.job = null; });
    }
    return pad.job;
  };

  /** 녹화를 켜거나 DJ 화면을 열 때 패드 소리를 미리 받아 풀어 둔다. 처음 누를 때 늦게 나지 않게 한다. */
  const preparePads = () => pads.forEach((pad) => bufferOf(pad).catch(() => {}));

  /** 클립으로 놓을 수 있게 패드 소리를 프로젝트 소리 보관함(library)에 넣는다. 저장하면 프로젝트 파일에 함께 들어간다. */
  const sourceOf = async (pad) => {
    if (pad.sourceId && library.get(pad.sourceId)) return library.get(pad.sourceId);
    const own = isOwn(pad);
    const name = own ? pad.custom.name : `${pad.name} ${kindOf(pad).name}.mp3`;
    const type = `${own ? pad.custom.type || 'audio/wav' : 'audio/mpeg'}; ${PAD_TYPE}`;
    const bytes = await bytesOf(pad);
    const source = await library.add(engine.ensureContext(), { name, bytes, type });
    pad.sourceId = source.id;
    return source;
  };

  /** 'DJ 효과음' 트랙. 없으면 맨 아래에 새로 만든다(녹화 한 번의 실행 취소에 함께 들어간다). */
  const ensurePadTrack = () => {
    const found = padTrack();
    if (found) return found.id;
    const project = host.getProject();
    const track = { ...createTrack(project.tracks.length, PAD_TRACK_NAME), djPads: true };
    host.apply({ ...project, tracks: [...project.tracks, track] });
    return track.id;
  };

  /** 누른 패드를 잠깐 그 패드의 색으로 꽉 차게 빛낸다(숫자 키로 눌렀을 때도 보이게) */
  const flash = (i, side) => {
    const el = boardOf(side).querySelector(`.dj-pad[data-i="${i}"]`);
    if (!el) return;
    el.classList.add('hit');
    clearTimeout(el.hitTimer);
    el.hitTimer = setTimeout(() => el.classList.remove('hit'), 140);
  };

  /* ----- 나고 있는 패드 소리 ----- */

  // 2분짜리 사이렌처럼 긴 소리도 있어서, 내고 있는 소리를 기억해 두고 멈출 수 있게 한다.
  // { pad(누른 패드 번호), side(플레이 모드에서 누른 덱, 타임라인은 null), stop, since(시작한 시각), heard(멈출 때까지 난 시간, 멈추지 않았으면 null), clipId(녹화하며 놓은 클립) }
  const shots = new Set();

  /** '소리 멈춤' 단추를 켜고 끄고, 소리가 나는 패드에 불(.on)을 켠다. DJ 컨트롤러의 샘플러 패드처럼 끝날 때까지 켜져 있다. */
  const renderShots = () => {
    hushButton.disabled = !shots.size;
    const lit = new Set([...shots].map((shot) => `${shot.side}:${shot.pad}`));
    padsRow.querySelectorAll('.dj-pad').forEach((el) => el.classList.toggle('on', lit.has(`${sideOf(el)}:${el.dataset.i}`)));
  };

  /** 패드 i의 소리를 내고 나고 있는 소리로 기억한다. start는 끝났을 때 부를 함수를 받아 멈추는 함수를 돌려준다. */
  const shoot = (i, side, start) => {
    const shot = { pad: i, side, stop: null, since: engine.ensureContext().currentTime, heard: null, clipId: null };
    shot.stop = start(() => {
      shots.delete(shot);
      renderShots();
    });
    shots.add(shot);
    renderShots();
    return shot;
  };

  /** 나고 있는 패드 소리를 모두 멈춘다. 녹화 중이면 놓은 클립도 들은 데까지로 줄인다. */
  const hush = () => {
    if (!shots.size) return;
    const now = engine.ensureContext().currentTime;
    const heard = new Map();
    shots.forEach((shot) => {
      if (shot.heard !== null) return;
      shot.heard = now - shot.since;
      shot.stop();
      if (take && shot.clipId) heard.set(shot.clipId, shot.heard);
    });
    if (!heard.size) return;
    const project = host.getProject();
    host.apply({
      ...project,
      clips: project.clips.map((clip) => (heard.has(clip.id) ? { ...clip, length: Math.min(clip.length, heard.get(clip.id)) } : clip)),
    });
  };
  hushButton.addEventListener('click', hush);

  /**
   * 패드 i를 누른다. 소리를 바로 내고, 녹화 중이면 누른 자리에 클립을 놓는다.
   * 플레이 모드에서는 덱 side('a', 'b')의 패드다.
   */
  const trigger = async (i, side = null) => {
    const pad = pads[i];
    if (!pad) return;
    const deck = mode === 'play' ? side ?? 'a' : null;
    flash(i, deck);
    const recording = Boolean(take) && engine.isDeckPlaying();
    const at = recording ? engine.deckPosition() : null;
    let buffer;
    try {
      buffer = await bufferOf(pad);
    } catch {
      host.toast(isOwn(pad) ? `'${padName(pad)}' 소리를 열 수 없습니다. 다른 오디오 파일로 바꿔 주세요.`
        : `'${padName(pad)}' 소리를 받지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.`, 4000);
      return;
    }
    if (mode === 'play') {
      const to = deck ?? 'a';   // 소리를 받는 동안 타임라인에서 플레이로 바뀌었으면 덱 A
      shoot(i, to, (onEnd) => play.playOneShot(to, buffer, onEnd));
      return;
    }
    const trackId = recording ? ensurePadTrack() : padTrack()?.id ?? null;
    const shot = shoot(i, null, (onEnd) => engine.playOneShot(buffer, trackId, onEnd));
    if (!recording) return;
    const source = await sourceOf(pad);
    const project = host.getProject();
    if (!take || !project.tracks.some((track) => track.id === trackId)) return;
    const duration = Math.min(source.duration, shot.heard ?? Infinity);
    const clip = createClip({ trackId, sourceId: source.id, name: padName(pad), start: at, duration });
    shot.clipId = clip.id;
    take.clips += 1;
    host.apply({ ...project, clips: [...project.clips, clip] });
  };

  padsRow.addEventListener('pointerdown', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el || event.button !== 0) return;
    event.preventDefault();   // 누르는 순간 바로 내고, 뒤따르는 click은 무시한다(아래 detail)
    el.focus();
    trigger(Number(el.dataset.i), sideOf(el));
  });
  // 키보드(Enter, Space)로 누른 것만 받는다. 마우스는 위 pointerdown이 이미 냈다.
  padsRow.addEventListener('click', (event) => {
    const el = event.target.closest('.dj-pad');
    if (el && event.detail === 0) trigger(Number(el.dataset.i), sideOf(el));
  });

  /* ----- 패드 소리 바꾸기 ----- */

  /** 패드에서 낼 소리를 고르고 이 브라우저에 기억한다. pick은 소리 id, OWN(사용자가 넣은 파일), null(기본) */
  const pickKind = (pad, pick) => {
    pad.pick = pick;
    pad.buffer = null;
    pad.job = null;
    pad.sourceId = null;
    try {
      localStorage.setItem(PICKS_KEY, JSON.stringify(Object.fromEntries(pads.filter((p) => p.pick).map((p) => [p.key, p.pick]))));
    } catch { /* 기억하지 못해도 이번에는 고른 소리가 난다 */ }
    renderPads();
    bufferOf(pad).catch(() => {});   // 처음 누를 때 늦지 않게 미리 받아 둔다. 못 받았으면 누를 때 다시 받고 알린다.
  };

  const savePad = async (pad, custom) => {
    pad.custom = custom;
    pickKind(pad, custom ? OWN : null);
    await db('pads', 'readwrite', (store) => (custom ? store.put(custom, pad.key) : store.delete(pad.key))).catch(() => {});
  };

  const assignFile = async (pad, file) => {
    if (!file || !(file.type.startsWith('audio/') || AUDIO_FILE.test(file.name))) {
      host.toast('mp3, wav 같은 오디오 파일만 패드에 넣을 수 있습니다.');
      return;
    }
    const bytes = await file.arrayBuffer();
    try {
      await engine.ensureContext().decodeAudioData(bytes.slice(0));
    } catch {
      host.toast(`'${file.name}' 파일을 열 수 없습니다.`);
      return;
    }
    await savePad(pad, { name: file.name, type: file.type, bytes });
    host.toast(`${pads.indexOf(pad) + 1}번 패드를 '${baseName(file.name)}' 소리로 바꿨습니다. 이 브라우저에 기억해 둡니다.`);
  };

  let picking = null;   // 파일 고르기 창으로 바꿀 패드
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (picking && file) assignFile(picking, file);
    picking = null;
  });

  padsRow.addEventListener('contextmenu', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el) return;
    event.preventDefault();
    const pad = pads[Number(el.dataset.i)];
    const side = sideOf(el);
    const item = (act, label, disabled = false) => `<button type="button" role="menuitem" data-act="${act}"${disabled ? ' disabled' : ''}><span>${label}</span></button>`;
    host.menu(
      item('play', '들어 보기') + item('kinds', 'DJ FX 종류 설정…') + item('file', '오디오 파일로 바꾸기…')
        + item('reset', `기본 소리로 되돌리기 (${pad.kinds[0].name})`, !pad.custom && kindOf(pad) === pad.kinds[0]),
      event.clientX, event.clientY, `${padName(pad)} 패드`,
      (act) => {
        if (act === 'play') trigger(pads.indexOf(pad), side);
        if (act === 'kinds') kinds.open(pads.indexOf(pad));
        if (act === 'file') {
          picking = pad;
          fileInput.click();
        }
        if (act === 'reset') {
          savePad(pad, null);
          host.toast(`${pads.indexOf(pad) + 1}번 패드를 기본 소리(${pad.kinds[0].name})로 되돌렸습니다.`);
        }
      },
    );
  });

  // 오디오 파일이나 샘플 브라우저의 '받은 샘플'을 패드에 끌어 놓으면 그 소리로 바꾼다. 플레이 모드에서는 두 덱의 그 패드가 함께 바뀐다.
  padsRow.addEventListener('dragover', (event) => {
    const el = event.target.closest('.dj-pad');
    const types = [...(event.dataTransfer?.types || [])];
    if (!el || !(types.includes('Files') || types.includes(SAMPLE_TYPE))) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    padsRow.querySelectorAll('.dj-pad.drop').forEach((p) => p !== el && p.classList.remove('drop'));
    el.classList.add('drop');
  });
  padsRow.addEventListener('dragleave', (event) => {
    event.target.closest?.('.dj-pad')?.classList.remove('drop');
  });
  padsRow.addEventListener('drop', async (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el) return;
    event.preventDefault();
    event.stopPropagation();
    el.classList.remove('drop');
    const pad = pads[Number(el.dataset.i)];
    const sample = event.dataTransfer.getData(SAMPLE_TYPE);
    const file = sample ? await host.sampleFile(sample).catch(() => null) : event.dataTransfer.files[0];
    if (file) assignFile(pad, file);
    else host.toast('받지 않은 샘플은 패드에 넣을 수 없습니다.');
  });

  // 지난번에 바꿔 넣은 패드 소리를 불러온다.
  Promise.all(pads.map(async (pad) => {
    const custom = await db('pads', 'readonly', (store) => store.get(pad.key)).catch(() => null);
    if (!custom || pad.custom) return;
    pad.custom = custom;
    // 파일을 읽기 전에 기본 소리를 먼저 풀어 두었으면 버린다.
    pad.buffer = null;
    pad.job = null;
  })).then(renderPads);

  /* ----- DJ FX 종류 설정 창 ----- */

  // 사용자가 넣은 파일의 길이와 파형. 기본 소리는 미리 만들어 두었고(dj-peaks.js), 넣은 파일만 창을 열 때 한 번 풀어 둔다.
  const ownWaves = new WeakMap();   // pad.custom → Promise<{ seconds, bars }>
  const ownWave = (pad) => {
    const { custom } = pad;
    if (!ownWaves.has(custom)) {
      const job = decode(pad, OWN).then((buffer) => ({
        seconds: buffer.duration,
        bars: barsOf(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)), BARS),
      }));
      job.catch(() => ownWaves.delete(custom));
      ownWaves.set(custom, job);
    }
    return ownWaves.get(custom);
  };

  const kinds = createKinds(document.getElementById('dj-kinds'), {
    pads: () => pads.map((pad) => ({
      name: pad.name,
      picked: isOwn(pad) ? OWN : kindOf(pad).id,
      choices: [...pad.kinds, ...(pad.custom ? [{ id: OWN, name: baseName(pad.custom.name), own: true }] : [])],
    })),
    measure: (i) => ownWave(pads[i]),
    choose: (i, id) => pickKind(pads[i], id),
    // 프로젝트의 마스터로 낸다. 플레이 모드에서 믹스를 녹음하고 있어도 들어 보는 소리는 담기지 않는다.
    play: async (i, id, onEnd) => engine.playOneShot(await decode(pads[i], id), null, onEnd),
  });
  document.getElementById('dj-kinds-open').addEventListener('click', () => kinds.open());

  /* ---------- 그리기 ---------- */

  const statusText = () => {
    if (mode === 'play') {
      if (play.taped() !== null) return '녹음 중: 들리는 믹스를 그대로 담고 있습니다. REC를 다시 누르면 WAV나 MP3로 저장할 수 있습니다.';
      if (play.isArmed()) return '녹음 대기: 재생하면 그때부터 믹스를 담습니다.';
      return '';   // 녹음하지 않을 때는 머리 줄에 안내 글을 두지 않는다(타임라인과 같다)
    }
    if (take) return '녹화 중: 노브 움직임과 패드를 기록합니다. 정지하면 그래프와 클립으로 남습니다.';
    if (armed) return '녹화 대기: 덱을 재생하면 기록을 시작합니다.';
    // 녹화하지 않을 때는 머리 줄에 안내 글을 두지 않는다. 쓰는 법은 단추 툴팁에 있다.
    return '';
  };

  // 녹음은 타임라인에서는 그래프로, 플레이에서는 소리로 남는다.
  const REC_TIPS = {
    timeline: "녹화: 켜고 덱을 재생하면 노브 움직임은 덱에 올린 트랙의 오토메이션 그래프로, 패드는 'DJ 효과음' 트랙의 클립으로 남습니다.",
    play: '녹음: 켜고 재생하면 들리는 믹스가 그대로 담깁니다. 다시 누르면 녹음을 마치고 WAV나 MP3로 저장할 수 있습니다.',
  };

  // 켤 수 없을 때 녹화 단추 설명에 덧붙이는 말
  const REC_OFF = {
    timeline: '덱에 소리가 있는 트랙을 올리면 켤 수 있습니다.',
    play: '덱에 곡을 하나 이상 올리면 켤 수 있습니다.',
  };

  /**
   * 녹화 단추와 상태 글. 두 모드가 함께 쓴다.
   * 덱에 들을 것이 없으면(플레이는 곡이 하나도 없으면, 타임라인은 올린 트랙에 소리가 없으면) REC를 끈다. 이미 켰으면 끌 수 있게 둔다.
   */
  const renderRec = () => {
    const live = mode === 'play' ? play.taped() !== null : Boolean(take);
    const off = mode === 'play' ? !play.canRec() : !armed && !take && !booth.hasSound();
    const tip = REC_TIPS[mode] ?? REC_TIPS.timeline;
    recButton.setAttribute('aria-pressed', String(mode === 'play' ? play.isArmed() : armed));
    recButton.classList.toggle('live', live);
    recButton.disabled = off;
    recButton.title = off ? `${tip} ${REC_OFF[mode] ?? REC_OFF.timeline}` : tip;
    if (!live) recTime.textContent = '';
    setText(status, statusText());
  };

  /** 녹화 단추와 지금 모드의 덱을 다시 그린다. 프로젝트가 바뀔 때마다 부른다. 닫혀 있으면 열 때 그린다. */
  function render() {
    if (!mode) return;
    renderRec();
    boothEl.classList.toggle('playing', engine.isDeckPlaying());
    (mode === 'play' ? play : booth).render();
  }

  renderPads();

  /* ---------- 두 모드 ---------- */

  const boothEl = document.getElementById('dj-booth');
  const panes = { timeline: document.getElementById('booth-timeline'), play: document.getElementById('booth-play') };
  const booth = createBooth({
    host,
    root: panes.timeline,
    fx,
    onStart: () => {
      if (armed) startTake();
      render();
    },
    onStopping: sample,   // 붙잡은 값을 마지막 순간까지 적는다. 정지하면 값이 풀린다.
    // 놓은 클립은 소리 길이 그대로 둔다. 그래서 기록을 끝낸 뒤에 패드 소리를 멈춘다.
    onStopped: () => {
      finishTake();
      hush();
      render();
    },
    onChange: () => renderRec(),   // 올린 트랙이 바뀌면 REC를 켤 수 있는지도 바뀐다
  });
  const play = createPlay({ host, root: panes.play, onChange: () => renderRec() });

  /**
   * 모드를 펴거나(이름) DJ 화면을 닫는다(null). 배치는 main.js가 바꾼다.
   * 타임라인을 떠나면 덱이 멈추고 녹화하던 것은 남는다. 플레이를 떠나면 두 덱이 멈추고 녹음이 끝난다.
   * @returns {Promise<boolean>} 펴지 못했으면 false
   */
  const setMode = async (next) => {
    if (next === mode) return true;
    if (next === 'play' && !(await play.open())) {
      host.toast('이 브라우저에서는 플레이 모드를 쓸 수 없습니다. Chrome이나 Edge 최신 버전에서 열어 주세요.', 5000);
      return false;
    }
    const was = mode;
    if (was === 'timeline') booth.stop({ brake: false });
    mode = next;
    boothEl.hidden = !next;
    Object.entries(panes).forEach(([name, el]) => { el.hidden = name !== next; });
    boothEl.classList.toggle('free', next === 'play');   // 노브와 패드를 늘 움직일 수 있다
    // 플레이 모드는 덱마다 패드를 두고, 타임라인 모드는 한 줄만 둔다.
    padsEl.hidden = next === 'play';
    Object.values(deckPads).forEach((el) => { el.hidden = next !== 'play'; });
    padsRow.classList.toggle('two', next === 'play');
    if (was) hush();   // 닫거나 모드를 바꾸면 '소리 멈춤' 단추도 사라지거나 다른 소리를 맡는다
    if (was === 'play') play.close().then(renderRec);
    if (next === 'timeline') booth.open();
    if (next) {
      preparePads();
      engine.ensureContext();   // 레코드판 소리를 내는 처리기를 미리 불러, 정지한 채 처음 돌려도 소리가 나게 한다
    }
    render();
    return true;
  };

  return {
    render,
    /** 매 화면마다: 녹화 기록과 노브 표시 */
    frame: () => {
      sample();
      if (mode === 'play') {
        play.frame();
        const taped = play.taped();
        if (taped !== null) setText(recTime, clockText(taped));
      } else if (mode) booth.frame();
    },
    /** 단축키로 패드를 누른다. trigger(i): 타임라인의 숫자 키, trigger(i, side): 플레이 모드의 덱 side(playPadOf로 찾는다) */
    trigger,
    /** 'DJ FX 종류 설정' 창 */
    openKinds: () => kinds.open(),
    isPicking: () => kinds.isOpen(),
    /** 나고 있는 패드 소리를 모두 멈춘다. 프로젝트를 정지할 때도 부른다. */
    hush,
    /** 다른 프로젝트로 옮겨 간다. 덱을 비우고, 그 프로젝트의 트랙으로 나던 패드 소리도 멈춘다. 플레이 모드는 프로젝트와 상관없어 그대로 둔다. */
    leave: () => {
      booth.eject();
      if (mode !== 'play') hush();
    },
    setMode,
    /** 펴 놓은 모드: 'timeline', 'play'. 닫혀 있으면 null */
    mode: () => mode,
    /** 타임라인 모드의 덱 */
    deck: booth,
    play,
  };
};
