// 디제잉. 화면이 둘이고, 한 번에 하나만 보인다.
//
// - 퍼포먼스: 트랙 화면 위에 펴는 판. 판에서 고른 트랙에 디제잉 효과(필터, 에코, 리버브, 플랜저, 페이저)와 효과음을 입힌다(dj-timeline.js).
//   재생은 컨트롤 바의 프로젝트 재생 그대로다.
// - 믹스: 프로젝트와 상관없이 덱 두 개에 곡을 올려 따로 재생하며 섞는다(dj-play.js). 여기서는 REC 단추, 상태 글, 패드만 맡는다.
//   패드는 덱 A와 덱 B 아래에 한 벌씩 있고, 두 벌이 같은 소리를 낸다. 소리는 그 덱의 EQ, 볼륨, 크로스페이더, 효과를 지난다.
//   단축키도 덱마다 따로다: 덱 A는 숫자 줄 1~0, 덱 B는 가운데(홈) 줄 A~;. 효과, EQ 단축키는 dj-deck.js, 크로스페이더는 dj-play.js에 있다.
//   REC는 덱에 곡이 하나 이상 올라가야 켤 수 있다. 퍼포먼스도 프로젝트에 클립이 있어야 켤 수 있다.
//
// 퍼포먼스:
// - 효과 노브는 판의 트랙 고르기에서 고른 트랙에 건다. 멈춰 있을 때 미리 맞춰 둘 수 있고, 정지해도 0으로 돌아가지 않는다(dj-settings.js).
// - 녹화(REC)를 켜고 재생하면 돌린 움직임을 정지할 때 그 트랙의 오토메이션 그래프(Filter, Echo, Reverb, Flanger, Phaser 레인)로 남긴다.
//   그래프는 볼륨, 팬 그래프처럼 점을 옮기고 지우며 고친다. 녹화한 구간에 있던 점은 새 움직임으로 바뀐다.
// - 패드를 누르면 효과음이 바로 나고, 녹화 중이면 'DJ 효과음' 트랙의 그 자리에 클립으로 놓인다.
//   녹화하지 않을 때는 소리가 나는 동안만 그 자리에 클립 모양으로 보인다(arranger.js의 setShots). 재생 중이든 멈춰 있든 같다.
// - 효과음이 나는 동안에는 그 패드를 다시 누를 수 없다. 끝나거나 '소리 멈춤'을 누르면 풀린다.
//   재생을 시작하거나 정지해도 나던 효과음이 끝난다. 믹스의 패드는 겹쳐 누를 수 있다.
// - 녹화 한 번(재생부터 정지까지)은 실행 취소 한 번으로 되돌린다.
// - 패드마다 소리가 네 가지(Vox는 다섯 가지) 있다(dj-sounds.js). '효과음 종류 설정' 창(dj-kinds.js)에서 하나를 고르고, 오디오 파일을 끌어 놓으면 그 소리로 바꾼다.
//   고른 것과 파일은 이 브라우저에 기억한다.
// - 소리마다 녹음된 크기가 달라서, 풀 때 음량을 재어 서로 비슷한 크기로 낸다(loudness.js). 놓는 클립에는 같은 값을 클립 게인으로 적는다.

import { loadKind, PAD_SOUNDS } from './dj-sounds.js';
import { BARS, barsOf } from './dj-bars.js';
import { clockText, escapeHtml, setText } from './dj-deck.js';
import { createKinds } from './dj-kinds.js';
import { COLORS as DECK_COLORS, createPlay } from './dj-play.js';
import { AUDIO_FILE } from './dj-songs.js';
import { createTimeline } from './dj-timeline.js';
import { createKnobSettings } from './dj-settings.js';
import { defaultPair, DJ_PARAMS, pasteRange, paramOf, pointsOf, readMap, lanesOf } from './envelope.js';
import { createDb } from './idb.js';
import { computePeaks } from './library.js';
import { padGain } from './loudness.js';
import { loudnessOf } from './loudness-job.js';
import { missingFile } from './missing-file.js';
import { isPhone } from './phone.js';
import { SAMPLE_TYPE } from './samples.js';
import { createClip, createTrack, dbToGain, newId, PAD_TRACK_NAME } from './project.js';

const PAD_TYPE = 'dj-pad=1';     // 패드 소리임을 알리는 표시. library.js가 템포와 키를 찾지 않는다.
const JUMP = 0.5;                // 재생 위치가 이보다 크게 건너뛰면(반복, 재생선 옮기기) 기록을 새 구간으로 나눈다(초).
const SIMPLIFY = 0.004;          // 녹화한 점을 줄일 때 그래프 높이(0~1)로 이만큼 안 차이는 점은 뺀다.
const HOLD = 0.1;                // 노브를 이보다 오래 멈춰 두었으면 그동안을 평평하게 남긴다(초). 짧으면 이어 돌린 것으로 보고 비스듬히 잇는다.

// 패드에 바꿔 넣은 소리는 이 브라우저(IndexedDB)에 패드 자리(key)마다 { name, type, bytes }로 둔다.
const db = createDb('acapella-playground-dj', ['pads']);

/** 패드에 바꿔 넣은 소리의 수와, 모두 지우기. 로그아웃할 때 쓴다(main.js). */
export const countPads = () => db('pads', 'readonly', (pads) => pads.count());
export const clearPads = () => db('pads', 'readwrite', (pads) => pads.clear());

// 패드마다 고른 소리 { 패드 자리: 소리 id }. 사용자가 넣은 파일이면 OWN이고, 고르지 않은 패드는 적지 않는다.
const PICKS_KEY = 'acapella-playground-dj-kinds';
const OWN = 'own';

// 세로로 든 폰의 터치 패드 옆에 둘 패드들의 자리(key). 문지르면서 다른 손가락으로 친다. 열 개를 다 두면 이름을 읽을 수 없을 만큼 좁아 네 개까지만 둔다.
const QUICK_KEY = 'acapella-playground-dj-quick';
const QUICK_MAX = 4;

// 패드 단축키. 패드에 이 글자를 적는다. 퍼포먼스와 믹스의 덱 A는 숫자 줄, 덱 B는 가운데(홈) 줄이다.
// 덱 B에 홈 줄을 쓰는 것은 믹스에서 쓰는 다른 단축키(Space, I, X, B, Esc)와 겹치지 않고 Shift 없이 칠 수 있어서다.
// 열 번째 패드(Vox)는 숫자 줄의 0, 홈 줄의 L 오른쪽 ;이다. 자판 순서 그대로라 손이 옆으로 한 칸만 간다.
const PAD_KEYS = { a: '1234567890', b: 'ASDFGHJKL;' };

/** 믹스에서 키(event.code)가 누르는 패드 { side, i }. 패드 키가 아니면 null */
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
 *   getProject(), view, engine, library,
 *   pickTrack(id): 트랙 화면에서 그 트랙을 고르고 보이게 하기,
 *   claimSound(): 소리를 내기 시작했다고 다른 브라우저 창에 알려 그쪽 소리를 멈추게 하기,
 *   toast(text, ms), toastDone(text, ms): 결과가 화면에 보이는 일의 알림(폰에서는 띄우지 않는다),
 *   confirmAsk(title, message, options), menu(html, x, y, label, onPick), placeFile(file): 새 트랙에 놓기,
 *   showShots(shots): 나고 있는 효과음을 트랙 화면에 클립 모양으로 보이기(arranger.js의 setShots),
 *   sampleFile(id): 받은 샘플을 File로, apply(next): 실행 취소 기록 없이 바꾸기,
 *   finishTake(without, next, info): 녹화 한 번을 실행 취소 한 번으로 남기기. without(p)는 프로젝트 p에서 녹화가 놓은 것을 뺀 것
 */
export const createDj = (host) => {
  const { engine, library } = host;
  // 화면마다 바깥 상자. 패드와 두 단추(효과음 종류 설정, 소리 멈춤)는 두 화면에 따로 있다.
  const screens = { timeline: document.getElementById('dj-timeline'), play: document.getElementById('dj-booth') };
  const padsEl = document.getElementById('dj-pads');   // 퍼포먼스의 패드 한 벌
  // 믹스의 덱 A, B 패드 묶음
  const deckPads = Object.fromEntries([...screens.play.querySelectorAll('.booth-pad-deck')].map((el) => [el.dataset.side, el]));
  Object.entries(deckPads).forEach(([side, el]) => el.style.setProperty('--c', DECK_COLORS[side]));
  // 패드 묶음 셋. 믹스의 묶음은 좁은 화면에서 덱 안으로 옮겨 가므로(dj-play.js의 fitStack), 패드 줄(.booth-pads)이 아니라 묶음에서 손동작을 받는다.
  const padSets = [padsEl, ...Object.values(deckPads)];
  const hushButtons = Object.values(screens).map((el) => el.querySelector('.dj-pad-tools [data-act="hush"]'));
  const fileInput = document.getElementById('dj-pad-file');

  let armed = false;      // 녹화 단추를 켰는지. 켠 채로 재생하는 동안 기록한다.
  let take = null;        // 기록 중인 녹화 { segs: Map(트랙 id → Map(항목 → 구간들)), clips: 놓은 클립 id들, track: 새로 만든 'DJ 효과음' 트랙 id }
  let mode = null;        // 보이는 화면: 'timeline'(퍼포먼스), 'play'(믹스), 둘 다 닫혀 있으면 null

  const padTrack = (project = host.getProject()) => project.tracks.find((track) => track.djPads) || null;

  /* ---------- 노브 ---------- */

  const settings = createKnobSettings({
    engine,
    view: host.view,
    getProject: host.getProject,
    track: () => timeline.track(),
    record: (...args) => record(...args),
    toast: host.toast,
    toastDone: host.toastDone,
    onIdleTouch: () => timeline.nudgeHint(),
  });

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
    if (!take || !engine.isPlaying() || engine.isHeld()) return;
    const t = engine.position();
    host.getProject().tracks.forEach((track) => DJ_PARAMS.forEach(({ key }) => {
      const value = engine.latchedValue(track.id, key);
      if (value !== null) record(track.id, key, t, value);
    }));
  };

  const startTake = () => {
    if (take) return;
    take = { segs: new Map(), clips: new Set(), track: null };
  };

  /** 프로젝트 p에서 이번 녹화가 놓은 효과음 클립과, 그것만 있던 새 트랙을 뺀다. 뺄 것이 없으면 p를 그대로 돌려준다. */
  const withoutTake = ({ clips, track }) => (p) => {
    const left = p.clips.filter(({ id }) => !clips.has(id));
    const emptied = Boolean(track) && p.tracks.some(({ id }) => id === track) && !left.some(({ trackId }) => trackId === track);
    if (left.length === p.clips.length && !emptied) return p;
    return { ...p, clips: left, tracks: emptied ? p.tracks.filter(({ id }) => id !== track) : p.tracks };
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
    const placed = next.clips.filter(({ id }) => done.clips.has(id)).length;   // 녹화하는 동안 되돌리거나 지운 것은 빼고 센다
    if (!written.length && !placed) return;
    host.finishTake(withoutTake(done), next, { written, clips: placed });
  };

  /** 프로젝트에 들을 것이 있는지. 없으면 REC를 켤 수 없다. */
  const hasClips = () => host.getProject().clips.length > 0;

  /** 퍼포먼스의 녹화 단추. 재생 중에 켜면 그때부터 기록하고, 끄면 그때까지 기록한 것을 남긴다. */
  const toggleRec = () => {
    if (!armed && !hasClips()) return;
    armed = !armed;
    if (armed) preparePads();
    if (engine.isPlaying()) {
      if (armed) startTake();
      else finishTake();
    }
    render();
  };

  /* ---------- 패드 ---------- */

  // 패드마다 { key, name(기본 이름), kinds, pick: 고른 소리 id, custom: 사용자가 넣은 파일 { name, type, bytes } | null,
  // sound: 풀어 둔 소리 { buffer, db(크기 맞추기), peaks와 perPeak(파형 요약) } | null, sourceId, job }
  const picks = readPicks();
  const pads = PAD_SOUNDS.map((sound) => ({ ...sound, pick: picks[sound.key] ?? null, custom: null, sound: null, sourceId: null, job: null }));

  /** 사용자가 넣은 파일로 소리를 내는지. 파일을 둔 채 다른 소리를 고를 수 있다. */
  const isOwn = (pad, pick = pad.pick) => Boolean(pad.custom) && (pick === null || pick === OWN);
  /** 고른 기본 소리. 고르지 않았으면 첫 번째 */
  const kindOf = (pad, pick = pad.pick) => pad.kinds.find((kind) => kind.id === pick) ?? pad.kinds[0];

  const padName = (pad) => (isOwn(pad) ? baseName(pad.custom.name) : pad.name);

  /** 패드가 놓인 덱('a', 'b'). 퍼포먼스의 패드면 null */
  const sideOf = (el) => el.closest('.booth-pad-deck')?.dataset.side ?? null;
  /** 패드 판: 퍼포먼스는 한 벌, 믹스는 덱마다 */
  const boardOf = (side) => (side ? deckPads[side].querySelector('.dj-pads') : padsEl);

  /** 패드 열 개. keys는 패드마다 적을 단축키 글자 */
  const padsHtml = (keys, note = '') => pads.map((pad, i) => `<button type="button" class="dj-pad${isOwn(pad) ? ' custom' : ''}" data-i="${i}"
        title="${escapeHtml(isOwn(pad) ? padName(pad) : `${pad.name}: ${kindOf(pad).name}`)} (${keys[i]} 키). 누르면 소리가 나고, 녹화 중이면 함께 남습니다.${note} 오디오 파일을 끌어 놓거나 오른쪽 클릭해 소리를 바꿉니다.">
        <kbd class="dj-pad-key">${keys[i]}</kbd><span class="dj-pad-name">${escapeHtml(padName(pad))}</span>
      </button>`).join('');

  // 판 셋에 같은 패드를 그린다(단축키 글자만 다르다). 보이는 것은 지금 화면의 판뿐이다.
  const renderPads = () => {
    padsEl.innerHTML = padsHtml(PAD_KEYS.a, ' 소리가 끝나야 다시 누를 수 있습니다.');
    Object.entries(deckPads).forEach(([side, el]) => { el.querySelector('.dj-pads').innerHTML = padsHtml(PAD_KEYS[side]); });
    renderShots();   // 다시 그려도 소리가 나는 패드의 불은 켜 둔다.
    showQuick();
  };

  // 터치 패드 옆에 둘 패드의 번호(0부터). 고른 적이 없으면 앞의 네 개다. 모두 빼 두었으면 빈 채로 두고, 그때는 터치 패드가 폭을 다 쓴다.
  const loadQuick = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(QUICK_KEY));
      if (Array.isArray(saved)) return pads.map((_, i) => i).filter((i) => saved.includes(pads[i].key)).slice(0, QUICK_MAX);
    } catch { /* 읽지 못하면 처음 네 개 */ }
    return pads.map((_, i) => i).slice(0, QUICK_MAX);
  };
  let quick = loadQuick();

  /** 터치 패드 옆에 둘 패드에 표시(.quick)를 붙인다. 같은 패드 열 개를 그대로 쓰고, 터치 패드를 볼 때 나머지를 CSS로 감춘다. */
  const showQuick = () => [...padsEl.children].forEach((el, i) => el.classList.toggle('quick', quick.includes(i)));

  /** 패드 i를 터치 패드 옆에 두거나 뺀다. 이미 네 개면 바꾸지 않고 false */
  const toggleQuick = (i) => {
    const on = quick.includes(i);
    if (!on && quick.length >= QUICK_MAX) return false;
    quick = on ? quick.filter((n) => n !== i) : [...quick, i].sort((a, b) => a - b);
    try {
      localStorage.setItem(QUICK_KEY, JSON.stringify(quick.map((n) => pads[n].key)));
    } catch { /* 기억하지 못해도 이번에는 고른 패드가 보인다 */ }
    showQuick();
    return true;
  };

  /** 소리 파일의 내용. pick을 주면 그 소리, 주지 않으면 지금 고른 소리 */
  const bytesOf = (pad, pick = pad.pick) => (isOwn(pad, pick) ? Promise.resolve(pad.custom.bytes) : loadKind(kindOf(pad, pick)));

  const decode = async (pad, pick) => {
    const bytes = await bytesOf(pad, pick);
    return engine.ensureContext().decodeAudioData(bytes.slice(0));
  };

  /** 패드 소리를 풀고 음량을 잰다. pick을 주면 그 소리, 주지 않으면 지금 고른 소리 */
  const prepare = async (pad, pick) => {
    const buffer = await decode(pad, pick);
    return { buffer, db: padGain(await loudnessOf(buffer)), ...computePeaks(buffer) };
  };

  /** 패드에서 낼 소리 { buffer, db, peaks, perPeak }. 한 번 준비한 것은 다시 쓴다. */
  const soundOf = (pad) => {
    if (pad.sound) return Promise.resolve(pad.sound);
    if (!pad.job) {
      const job = prepare(pad);
      pad.job = job;
      // 푸는 동안 다른 소리로 바꿨으면(job이 달라졌으면) 옛 소리를 담아 두지 않는다.
      job.then((sound) => { if (pad.job === job) pad.sound = sound; }, () => {})
        .finally(() => { if (pad.job === job) pad.job = null; });
    }
    return pad.job;
  };

  /** 녹화를 켜거나 퍼포먼스, 믹스를 열 때 패드 소리를 미리 받아 풀어 둔다. 처음 누를 때 늦게 나지 않게 한다. */
  const preparePads = () => pads.forEach((pad) => soundOf(pad).catch(() => {}));

  /** 클립으로 놓을 수 있게 패드 소리를 프로젝트 소리 보관함(library)에 넣는다. 저장하면 프로젝트 파일에 함께 들어간다. */
  const sourceOf = async (pad) => {
    if (pad.sourceId && library.get(pad.sourceId)) return library.get(pad.sourceId);
    const own = isOwn(pad);
    const name = own ? pad.custom.name : `${pad.name} ${kindOf(pad).name}.mp3`;
    const type = `${own ? pad.custom.type || 'audio/wav' : 'audio/mpeg'}; ${PAD_TYPE}`;
    const bytes = await bytesOf(pad);
    const source = library.keep(await library.decode(engine.ensureContext(), { name, bytes, type }));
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
    if (take) take.track = track.id;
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
  // { id, pad(누른 패드 번호), side(믹스에서 누른 덱, 퍼포먼스는 null), sound(내고 있는 소리), name(누를 때의 패드 이름), at(누른 자리, 프로젝트 시간),
  //   stop, since(시작한 시각), heard(멈출 때까지 난 시간, 멈추지 않았으면 null), clipId(녹화하며 놓은 클립) }
  const shots = new Set();
  const waiting = new Map();   // 퍼포먼스에서 누른 패드 번호 → 그때 기다린 소리 { job: pad.job }. 누를 때마다 새로 만든다.

  /** 멈추지 않은 소리. '소리 멈춤'을 누르면 뚝 끊기지 않게 잠깐 줄어들지만, 그동안은 이미 끝난 것으로 본다. */
  const sounding = () => [...shots].filter((shot) => shot.heard === null);

  /**
   * 퍼포먼스의 패드 i가 아직 나고 있는지. 나는 동안에는 다시 누를 수 없다. 처음 누른 소리를 받는 동안도 같다.
   * 그사이 패드의 소리를 다른 것으로 바꿨으면 새 소리는 아직 나지 않은 것이라 누를 수 있다.
   */
  const isBusy = (i) => {
    const { job, sound } = pads[i];
    return (job !== null && waiting.get(i)?.job === job) || sounding().some((shot) => shot.side === null && shot.pad === i && shot.sound === sound);
  };

  /**
   * 퍼포먼스에서 나고 있는 소리를 트랙 화면에 클립 모양으로 보인다. 색은 누른 패드의 색(CSS의 --pc)이다.
   * 녹화하며 진짜 클립을 놓은 소리는 그 클립이 보이므로 뺀다.
   */
  const showShots = () => host.showShots(sounding().filter((shot) => shot.side === null && !shot.clipId).map((shot) => ({
    id: shot.id,
    name: shot.name,
    start: shot.at,
    length: shot.sound.buffer.duration,
    color: getComputedStyle(padsEl.children[shot.pad]).getPropertyValue('--pc'),
    source: shot.sound,
    gain: dbToGain(shot.sound.db),
    elapsed: () => shot.heard ?? engine.ensureContext().currentTime - shot.since,
  })));

  /**
   * '소리 멈춤' 단추를 켜고 끄고, 소리가 나는 패드에 불(.on)을 켠다. DJ 컨트롤러의 샘플러 패드처럼 끝날 때까지 켜져 있다.
   * 퍼포먼스의 패드는 그동안 다시 누를 수 없다고도 알린다. disabled로 막으면 오른쪽 클릭 메뉴와 파일 놓기까지 막혀서 aria-disabled로 둔다.
   */
  const renderShots = () => {
    const now = sounding();
    hushButtons.forEach((button) => { button.disabled = !now.length; });
    const lit = new Set(now.map((shot) => `${shot.side}:${shot.pad}`));
    padSets.forEach((set) => set.querySelectorAll('.dj-pad').forEach((el) => {
      const side = sideOf(el);
      el.classList.toggle('on', lit.has(`${side}:${el.dataset.i}`));
      if (side === null) el.setAttribute('aria-disabled', String(isBusy(Number(el.dataset.i))));
    }));
    showShots();
  };

  /** 패드 i의 소리 sound를 내고 나고 있는 소리로 기억한다. at은 누른 자리, start는 끝났을 때 부를 함수를 받아 멈추는 함수를 돌려준다. */
  const shoot = (i, side, sound, at, start) => {
    const shot = {
      id: newId('x'), pad: i, side, sound, name: padName(pads[i]), at, stop: null, since: engine.ensureContext().currentTime, heard: null, clipId: null,
    };
    shot.stop = start(() => {
      shots.delete(shot);
      renderShots();
    });
    shots.add(shot);
    renderShots();
    return shot;
  };

  /** 나고 있는 패드 소리를 모두 멈춘다. 눌렀지만 아직 받는 중인 소리도 내지 않는다. 녹화 중이면 놓은 클립도 들은 데까지로 줄인다. */
  const hush = () => {
    waiting.clear();
    if (!shots.size) return;
    const now = engine.ensureContext().currentTime;
    const heard = new Map();
    shots.forEach((shot) => {
      if (shot.heard !== null) return;
      shot.heard = now - shot.since;
      shot.stop();
      if (take && shot.clipId) heard.set(shot.clipId, shot.heard);
    });
    renderShots();
    if (!heard.size) return;
    const project = host.getProject();
    host.apply({
      ...project,
      clips: project.clips.map((clip) => (heard.has(clip.id) ? { ...clip, length: Math.min(clip.length, heard.get(clip.id)) } : clip)),
    });
  };
  hushButtons.forEach((button) => button.addEventListener('click', hush));

  /**
   * 패드 i를 누른다. 소리를 바로 내고, 녹화 중이면 누른 자리에 클립을 놓는다.
   * 퍼포먼스에서는 그 패드의 소리가 끝날 때까지 다시 누른 것을 받지 않는다. 숫자 키와 오른쪽 클릭 메뉴의 들어 보기도 여기로 온다.
   * 믹스에서는 덱 side('a', 'b')의 패드다.
   */
  const trigger = async (i, side = null) => {
    const pad = pads[i];
    if (!pad) return;
    const deck = mode === 'play' ? side ?? 'a' : null;
    if (deck === null && isBusy(i)) return;
    flash(i, deck);
    const recording = Boolean(take) && engine.isPlaying();
    const at = recording ? engine.position() : null;
    const mine = { job: soundOf(pad) };
    if (deck === null) waiting.set(i, mine);
    let sound;
    try {
      sound = await mine.job;
    } catch {
      host.toast(isOwn(pad) ? `'${padName(pad)}' 소리를 열 수 없습니다. 다른 오디오 파일로 바꿔 주세요.`
        : `'${padName(pad)}' 소리를 받지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.`, 4000);
      return;
    }
    if (deck === null && waiting.get(i) !== mine) return;   // 받는 동안 재생, 정지, 소리 멈춤을 눌렀거나, 바꾼 소리로 다시 눌렀다
    const here = at ?? engine.position() ?? host.view.playhead;
    if (mode === 'play') {
      const to = deck ?? 'a';   // 소리를 받는 동안 퍼포먼스에서 믹스로 바뀌었으면 덱 A
      shoot(i, to, sound, here, (onEnd) => play.playOneShot(to, sound, onEnd));
      return;
    }
    const trackId = recording ? ensurePadTrack() : padTrack()?.id ?? null;
    const shot = shoot(i, null, sound, here, (onEnd) => engine.playOneShot(sound, trackId, onEnd));
    if (!recording) return;
    const source = await sourceOf(pad);
    const project = host.getProject();
    if (!take || !project.tracks.some((track) => track.id === trackId)) return;
    const duration = Math.min(source.duration, shot.heard ?? Infinity);
    const clip = createClip({ trackId, sourceId: source.id, name: padName(pad), start: at, duration });
    // 다시 재생하거나 내보낼 때도 누를 때와 같은 크기로 난다.
    if (sound.db) clip.gain = defaultPair(0, source.duration).map((point) => ({ ...point, db: sound.db }));
    shot.clipId = clip.id;
    showShots();   // 이제 진짜 클립이 보인다
    take.clips.add(clip.id);
    host.apply({ ...project, clips: [...project.clips, clip] });
  };

  const onPads = (type, handler) => padSets.forEach((set) => set.addEventListener(type, handler));

  onPads('pointerdown', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el || event.button !== 0) return;
    event.preventDefault();   // 누르는 순간 바로 내고, 뒤따르는 click은 무시한다(아래 detail)
    el.focus();
    trigger(Number(el.dataset.i), sideOf(el));
  });
  // 키보드(Enter, Space)로 누른 것만 받는다. 마우스는 위 pointerdown이 이미 냈다.
  onPads('click', (event) => {
    const el = event.target.closest('.dj-pad');
    if (el && event.detail === 0) trigger(Number(el.dataset.i), sideOf(el));
  });

  /* ----- 패드 소리 바꾸기 ----- */

  /** 패드에서 낼 소리를 고르고 이 브라우저에 기억한다. pick은 소리 id, OWN(사용자가 넣은 파일), null(기본) */
  const pickKind = (pad, pick) => {
    pad.pick = pick;
    pad.sound = null;
    pad.job = null;
    pad.sourceId = null;
    try {
      localStorage.setItem(PICKS_KEY, JSON.stringify(Object.fromEntries(pads.filter((p) => p.pick).map((p) => [p.key, p.pick]))));
    } catch { /* 기억하지 못해도 이번에는 고른 소리가 난다 */ }
    renderPads();
    soundOf(pad).catch(() => {});   // 처음 누를 때 늦지 않게 미리 받아 둔다. 못 받았으면 누를 때 다시 받고 알린다.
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
    host.toastDone(`${pads.indexOf(pad) + 1}번 패드를 '${baseName(file.name)}' 소리로 바꿨습니다. 이 브라우저에 기억해 둡니다.`);
  };

  let picking = null;   // 파일 고르기 창으로 바꿀 패드
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (picking && file) assignFile(picking, file);
    picking = null;
  });

  onPads('contextmenu', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el) return;
    event.preventDefault();
    const pad = pads[Number(el.dataset.i)];
    const side = sideOf(el);
    const item = (act, label, disabled = false) => `<button type="button" role="menuitem" data-act="${act}"${disabled ? ' disabled' : ''}><span>${label}</span></button>`;
    host.menu(
      item('play', '들어 보기', side === null && isBusy(pads.indexOf(pad))) + item('kinds', '효과음 종류 설정…') + item('file', '오디오 파일로 바꾸기…')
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
          host.toastDone(`${pads.indexOf(pad) + 1}번 패드를 기본 소리(${pad.kinds[0].name})로 되돌렸습니다.`);
        }
      },
    );
  });

  // 오디오 파일이나 샘플 브라우저의 '받은 샘플'을 패드에 끌어 놓으면 그 소리로 바꾼다. 믹스에서는 두 덱의 그 패드가 함께 바뀐다.
  // 그 밖의 것(믹스의 곡 목록에서 끌어 온 곡)은 받지 않고 넘겨, 패드가 덱 안에 있을 때 그 덱에 올라가게 한다(dj-play.js의 bindDrop).
  const hasSound = ({ dataTransfer }) => [...(dataTransfer?.types || [])].some((type) => type === 'Files' || type === SAMPLE_TYPE);

  onPads('dragover', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el || !hasSound(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    event.currentTarget.querySelectorAll('.dj-pad.drop').forEach((p) => p !== el && p.classList.remove('drop'));
    el.classList.add('drop');
  });
  onPads('dragleave', (event) => {
    event.target.closest?.('.dj-pad')?.classList.remove('drop');
  });
  onPads('drop', async (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el || !hasSound(event)) return;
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
    pad.sound = null;
    pad.job = null;
  })).then(renderPads);

  /* ----- 효과음 종류 설정 창 ----- */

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
    quick: () => ({
      picked: quick,
      max: QUICK_MAX,
      // 터치 패드 옆에 패드를 두는 것은 폰 배치의 퍼포먼스뿐이다. 그 밖에서는 고르는 칸을 보이지 않는다.
      shown: mode !== 'play' && (isPhone() || 'phone' in screens.timeline.dataset),
    }),
    toggleQuick,
    measure: (i) => ownWave(pads[i]),
    choose: (i, id) => pickKind(pads[i], id),
    // 프로젝트의 마스터로 낸다. 믹스에서 녹음하고 있어도 들어 보는 소리는 담기지 않는다.
    play: async (i, id, onEnd) => engine.playOneShot(await prepare(pads[i], id), null, onEnd),
  });
  Object.values(screens).forEach((el) => el.querySelector('.dj-pad-tools [data-act="kinds"]').addEventListener('click', () => kinds.open()));

  /* ---------- 그리기 ---------- */

  // 퍼포먼스의 맨 위 줄에서 이름 대신 보일 짧은 글
  const recState = () => {
    if (take) return '녹화 중';
    return armed ? '대기: 재생하면 시작' : '';
  };

  // 녹화하지 않을 때는 상태 글을 비운다. 쓰는 법은 단추 툴팁에 있다.
  const statusText = () => {
    if (mode === 'play') {
      if (play.taped() !== null) return '녹음 중: REC를 다시 누르면 파일로 저장할 수 있습니다.';
      return play.isArmed() ? '녹음 대기: 재생하면 그때부터 소리를 담습니다.' : '';
    }
    if (take) return '녹화 중: 정지하면 그래프와 클립으로 남습니다.';
    return armed ? '녹화 대기: 재생하면 기록을 시작합니다.' : '';
  };

  // 녹음은 퍼포먼스에서는 그래프로, 믹스에서는 소리로 남는다.
  const REC_TIPS = {
    timeline: "녹화: 켜고 재생하면 노브 움직임은 고른 트랙의 오토메이션 그래프로, 패드는 'DJ 효과음' 트랙의 클립으로 남습니다.",
    play: '녹음: 켜고 재생하면 들리는 소리가 그대로 담깁니다. 다시 누르면 녹음을 마치고 WAV나 MP3로 저장할 수 있습니다.',
  };

  // 켤 수 없을 때 녹화 단추 설명에 덧붙이는 말
  const REC_OFF = {
    timeline: '트랙에 오디오를 놓으면 켤 수 있습니다.',
    play: '덱에 곡을 하나 이상 올리면 켤 수 있습니다.',
  };

  /**
   * 지금 화면의 녹화 단추와 상태 글.
   * 들을 것이 없으면(믹스는 덱에 곡이 하나도 없으면, 퍼포먼스는 프로젝트에 클립이 없으면) REC를 끈다. 이미 켰으면 끌 수 있게 둔다.
   */
  const renderRec = () => {
    if (!mode) return;
    const { button, status } = recs[mode];
    const live = mode === 'play' ? play.taped() !== null : Boolean(take);
    const off = mode === 'play' ? !play.canRec() : !armed && !take && !hasClips();
    button.setAttribute('aria-pressed', String(mode === 'play' ? play.isArmed() : armed));
    button.classList.toggle('live', live);
    button.disabled = off;
    button.title = off ? `${REC_TIPS[mode]} ${REC_OFF[mode]}` : REC_TIPS[mode];
    if (mode === 'play' && !live) recTime.textContent = '';
    if (mode === 'timeline') setText(screens.timeline.querySelector('.djt-title'), recState() || '퍼포먼스');
    setText(status, statusText());
  };

  /** 녹화 단추와 지금 화면을 다시 그린다. 프로젝트가 바뀌거나 재생, 정지할 때마다 부른다. 닫혀 있으면 열 때 그린다. */
  function render() {
    if (!mode) return;
    renderRec();
    screens.timeline.classList.toggle('playing', engine.isPlaying());
    (mode === 'play' ? play : timeline).render();
  }

  renderPads();

  /* ---------- 두 화면 ---------- */

  const timeline = createTimeline({ host, root: document.getElementById('djt-panel'), fx: settings.fx });
  const play = createPlay({ host, root: document.getElementById('booth-play'), onChange: () => renderRec() });

  // 화면마다 REC 단추와 상태 글
  const recs = {
    timeline: { button: screens.timeline.querySelector('.dj-rec'), status: screens.timeline.querySelector('.dj-status') },
    play: { button: document.getElementById('dj-rec'), status: document.getElementById('dj-rec-status') },   // 믹스의 것은 탭 줄 오른쪽 끝에 있다
  };
  const recTime = document.getElementById('dj-rec-time');   // 믹스에서 녹음한 시간
  recs.timeline.button.addEventListener('click', toggleRec);
  recs.play.button.addEventListener('click', play.toggleRec);

  /**
   * 퍼포먼스나 믹스를 펴거나(이름) 둘 다 닫는다(null). 배치는 main.js가 바꾼다.
   * 퍼포먼스를 닫아도 프로젝트 재생은 이어진다. 보이지 않는 채로 걸리거나 적히지 않게, 녹화하던 것은 그때까지 남기고
   * REC를 끄고 붙잡은 효과를 푼다. 노브에 맞춰 둔 값은 남는다. 믹스를 떠나면 두 덱이 멈추고 녹음이 끝난다.
   * @returns {Promise<boolean>} 펴지 못했으면 false
   */
  const setMode = async (next) => {
    if (next === mode) return true;
    if (next === 'play' && !(await play.open())) {
      host.toast(engine.ensureContext().audioWorklet
        ? missingFile('믹스를 여는')
        : '이 브라우저에서는 믹스를 쓸 수 없습니다. Chrome이나 Edge 최신 버전에서 열어 주세요.', 5000);
      return false;
    }
    if (next === mode) return true;   // 여는 동안 또 눌러 이미 열렸다. 이대로 가면 아래에서 방금 연 믹스를 닫아 곡 목록이 숨는다
    const was = mode;
    if (was === 'timeline') {
      timeline.cancelKeys();
      finishTake();
      armed = false;
      engine.unlatch();
      settings.release();
      renderRec();
    }
    mode = next;
    Object.entries(screens).forEach(([name, el]) => { el.hidden = name !== next; });
    if (was) hush();   // 닫거나 화면을 바꾸면 '소리 멈춤' 단추도 사라지거나 다른 소리를 맡는다
    if (was === 'play') play.close().then(renderRec);
    if (next) {
      preparePads();
      engine.ensureContext();   // 소리 처리기를 미리 불러, 처음 누른 효과나 효과음이 늦지 않게 한다
    }
    render();
    return true;
  };

  return {
    render,
    /** 매 화면마다, 화면이 가려져 있는 동안에도: 걸어 둔 노브 값을 붙잡고 녹화를 적는다 */
    keep: () => {
      settings.keep();
      sample();
    },
    /** 매 화면마다: 노브와 판 그리기 */
    frame: () => {
      if (mode === 'play') {
        play.frame();
        const taped = play.taped();
        if (taped !== null) setText(recTime, clockText(taped));
      } else if (mode) timeline.frame();
    },
    /**
     * 프로젝트 재생을 시작했다. 멈춘 채 눌러 둔 효과음은 정지할 때처럼 끝낸다.
     * 정지하기 전에 걸려 있던 노브를 다시 걸고, REC를 켜 두었으면 여기서부터 기록한다.
     */
    onPlay: () => {
      if (mode !== 'play') hush();
      settings.keep();
      if (armed) startTake();
      render();
    },
    /** 프로젝트를 곧 정지한다. 정지하면 소리 엔진이 붙잡은 값을 풀므로 그 전에 마저 적고 녹화를 마친다. */
    onStopping: finishTake,
    /** 정지했다. 놓은 클립은 소리 길이 그대로 둔다. 그래서 녹화를 마친 뒤에 패드 소리를 멈춘다. */
    onStopped: () => {
      settings.onStopped();
      hush();
      render();
    },
    /** 단축키로 패드를 누른다. trigger(i): 퍼포먼스의 숫자 키, trigger(i, side): 믹스의 덱 side(playPadOf로 찾는다) */
    trigger,
    /** '효과음 종류 설정' 창 */
    openKinds: () => kinds.open(),
    isPicking: () => kinds.isOpen(),
    /** 나고 있는 패드 소리를 모두 멈춘다. */
    hush,
    /** 다른 프로젝트로 옮겨 간다. 그 프로젝트의 트랙으로 나던 패드 소리를 멈춘다. 믹스는 프로젝트와 상관없어 그대로 둔다. */
    leave: () => {
      if (mode !== 'play') hush();
    },
    setMode,
    /** 퍼포먼스를 녹화하고 있고 그사이 돌리거나 누른 것이 있는지. 녹화를 마쳐야 프로젝트에 들어가므로, 그 전에 나가면 사라진다. */
    isTaking: () => Boolean(take && (take.segs.size || take.clips.size)),
    /** 보이는 화면: 'timeline'(퍼포먼스), 'play'(믹스). 둘 다 닫혀 있으면 null */
    mode: () => mode,
    timeline,
    play,
  };
};
