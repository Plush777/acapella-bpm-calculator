// 인스펙터의 DJ 칸. 재생하면서 디제잉 효과(필터, 에코, 리버브, 플랜저, 페이저)를 돌리고 효과음 패드를 누른다.
//
// - 효과 노브는 '대상' 트랙에 건다. 재생 중에 돌리면 정지할 때까지 그 값으로 붙잡는다(래치, engine.js).
// - 녹화(REC)를 켜고 재생하면 돌린 움직임을 정지할 때 그 트랙의 오토메이션 그래프(Filter, Echo, Reverb, Flanger, Phaser 레인)로 남긴다.
//   그래프는 볼륨, 팬 그래프처럼 점을 옮기고 지우며 고친다. 녹화한 구간에 있던 점은 새 움직임으로 바뀐다.
// - 패드를 누르면 효과음이 바로 나고, 녹화 중이면 'DJ 효과음' 트랙의 그 자리에 클립으로 놓인다.
// - 녹화 한 번(재생부터 정지까지)은 실행 취소 한 번으로 되돌린다.
// - 패드 소리는 기본으로 합성한 소리(dj-sounds.js)이고, 오디오 파일을 끌어 놓으면 이 브라우저에 기억해 두고 그 소리로 바꾼다.
// - '크게 보기'를 누르면 덱 두 개와 믹서가 있는 큰 화면(dj-booth.js)을 편다. 덱 A는 이 칸의 '대상' 트랙이고, 덱 B는 다른 트랙이다.
//   녹화 단추, 상태 글, 패드는 하나뿐이라 큰 화면으로 옮겨 갔다가 돌아온다. 재생, 붙잡은 값, 녹화는 그대로 이어진다.

import { knobSvg } from './console.js';
import { PAD_SOUNDS } from './dj-sounds.js';
import { createBooth } from './dj-booth.js';
import { CROSS, DJ_PARAMS, dbAt, pasteRange, paramOf, pointsOf, readMap, readPoints, lanesOf } from './envelope.js';
import { SAMPLE_TYPE } from './samples.js';
import { createClip, createTrack, MIN_DB } from './project.js';
import { encodeWav } from './wav.js';

const PAD_TRACK_NAME = 'DJ 효과음';
const PAD_TYPE = 'dj-pad=1';     // 패드 소리임을 알리는 표시. library.js가 템포와 키를 찾지 않는다.
const KNOB_TRAVEL = 150;         // 노브를 끝에서 끝까지 돌리는 데 드는 픽셀(콘솔 노브와 같다)
const LIVE_KEYS = [CROSS, ...DJ_PARAMS].map(({ key }) => key);   // 재생 중에 붙잡고 녹화하는 항목: 크로스페이더와 디제잉 효과
const JUMP = 0.5;                // 재생 위치가 이보다 크게 건너뛰면(반복, 재생선 옮기기) 기록을 새 구간으로 나눈다(초).
const SIMPLIFY = 0.004;          // 녹화한 점을 줄일 때 그래프 높이(0~1)로 이만큼 안 차이는 점은 뺀다.
const HOLD = 0.1;                // 노브를 이보다 오래 멈춰 두었으면 그동안을 평평하게 남긴다(초). 짧으면 이어 돌린 것으로 보고 비스듬히 잇는다.

// 패드에 바꿔 넣은 소리는 이 브라우저(IndexedDB)에 패드 자리(key)마다 { name, type, bytes }로 둔다.
const DB_NAME = 'acapella-playground-dj';
const openDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('pads');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const dbDo = async (mode, run) => {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pads', mode);
      const request = run(tx.objectStore('pads'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const baseName = (name) => name.replace(/\.[^.]+$/, '');
const AUDIO_FILE = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|webm|aif|aiff)$/i;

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
 *   getProject(), view, engine, library, actions(콘솔과 같은 조작), levelOf(id), seek(t), togglePlay(),
 *   toast(text, ms), menu(html, x, y, label, onPick),
 *   sampleFile(id): 받은 샘플을 File로, apply(next): 실행 취소 기록 없이 바꾸기,
 *   finishTake(base, next, info): 녹화 한 번을 실행 취소 한 번으로 남기기, isVisible(): 인스펙터의 DJ 칸이 보이는지
 */
export const createDj = (host) => {
  const { engine, library, view } = host;
  const root = document.getElementById('insp-dj');
  const trackSelect = document.getElementById('dj-track');
  const recButton = document.getElementById('dj-rec');
  const status = document.getElementById('dj-status');
  const knobsEl = document.getElementById('dj-knobs');
  const padsEl = document.getElementById('dj-pads');
  const fileInput = document.getElementById('dj-pad-file');

  let armed = false;      // 녹화 단추를 켰는지. 켠 채로 재생하는 동안 기록한다.
  let take = null;        // 기록 중인 녹화 { base, segs: Map(트랙 id → Map(항목 → 구간들)), clips }
  let chosen = null;      // 사용자가 고른 대상(덱 A) 트랙 id. 없거나 지워졌으면 알아서 고른다.
  let chosenB = null;     // 크게 보기에서 고른 덱 B 트랙 id
  let locked = null;      // 재생하는 동안 고정한 두 덱의 트랙 { a, b }. 재생 중에 다른 트랙을 눌러도 효과와 녹화가 옮겨 가지 않게 한다.
  let booth = null;       // 크게 보기 화면(dj-booth.js). 처음 열 때 만든다.
  let big = false;        // 크게 보고 있는지
  let pinned = null;      // 크게 보는 동안 덱 A에 둘 트랙 id. 아래 트랙 화면에서 다른 트랙을 눌러도 덱이 바뀌지 않게 한다.

  /* ---------- 대상 트랙 ---------- */

  const padTrack = (project = host.getProject()) => project.tracks.find((track) => track.djPads) || null;

  /** 효과를 걸 트랙. 고른 트랙이 없으면 트랙 화면에서 고른 트랙, 그것도 없으면 클립이 있는 첫 트랙(효과음 트랙은 빼고) */
  const target = () => {
    const { tracks, clips } = host.getProject();
    const byId = (id) => tracks.find((track) => track.id === id);
    return byId(locked?.a)
      || byId(chosen)
      || (big && byId(pinned))
      || (byId(view.track)?.djPads ? null : byId(view.track))
      || tracks.find((track) => !track.djPads && clips.some((clip) => clip.trackId === track.id))
      || tracks[0]
      || null;
  };

  /** 덱 B에 올릴 트랙. 고른 트랙이 없으면 덱 A가 아닌 트랙 가운데 클립이 있는 첫 트랙, 그것도 없으면 빈 트랙. 트랙이 하나뿐이면 null */
  const deckB = () => {
    const { tracks, clips } = host.getProject();
    const a = target();
    const free = tracks.filter((track) => track.id !== a?.id);
    const byId = (id) => free.find((track) => track.id === id);
    return byId(locked?.b)
      || byId(chosenB)
      || free.find((track) => !track.djPads && clips.some((clip) => clip.trackId === track.id))
      || free.find((track) => !track.djPads)
      || null;
  };

  const deckTrack = (side) => (side === 'b' ? deckB() : target());

  /** 덱에 트랙을 올린다. 다른 덱에 있던 트랙을 고르면 두 덱을 서로 바꾼다. */
  const setDeck = (side, id) => {
    if (engine.isPlaying()) return;
    const [a, b] = [target()?.id ?? null, deckB()?.id ?? null];
    if (side === 'b') {
      if (id === a) chosen = b;
      chosenB = id;
    } else {
      if (id === b) chosenB = a;
      chosen = id;
    }
    render();
  };

  /* ---------- 노브 ---------- */

  // 노브 설명. 끝에 돌리는 법을 붙인다.
  const KNOB_TIPS = {
    filter: 'Filter: 왼쪽으로 돌리면 높은 소리를 깎는 LP, 오른쪽으로 돌리면 낮은 소리를 깎는 HP입니다. 가운데는 끔입니다.',
    echo: 'Echo: 반 박 간격으로 소리가 되풀이되고, 되풀이될수록 가늘고 어두워집니다. 올렸다가 내려도 메아리는 자연스럽게 사라집니다.',
    reverb: 'Reverb: 길게 남는 넓은 울림을 더합니다(약 9초, 높은 소리는 더 빨리 사라집니다). 올렸다가 내려도 울림은 자연스럽게 사라집니다.',
    flanger: 'Flanger: 소리가 비행기 지나가듯 쉬익 하고 휘감깁니다. 저음까지 함께 휘감으며 8박에 한 번 오르내리고, 50%가 기본 소리이며 그 위로 올릴수록 세집니다.',
    phaser: 'Phaser: 골 셋이 물결치듯 오르내리며 소리가 출렁입니다. 8박에 한 번 오르내리고, 50%가 기본 소리이며 그 위로 올릴수록 세집니다.',
  };
  const knobHtml = ({ key, label, scale }) => `<div class="dj-knob-cell">
      <div class="knob md dj-knob" role="slider" tabindex="0" aria-label="${label}"
        title="${KNOB_TIPS[key]} 재생하는 동안 위아래로 끌어 돌리고(Shift는 세밀하게), 더블클릭하면 끕니다."
        aria-valuemin="${scale.min}" aria-valuemax="${scale.max}" aria-valuenow="0" aria-valuetext="${scale.text(0)}"
        data-k="${key}" data-value="0">${knobSvg(0, scale.min, scale.max)}</div>
      <span class="knob-lab">${label}</span>
      <output class="dj-knob-out" data-k="${key}">${scale.text(0)}</output>
    </div>`;

  /** 노브에 보일 값: 붙잡은 값이 있으면 그 값, 없으면 재생선 자리의 그래프 값 */
  const valueOf = (track, key) => {
    const latched = engine.latchedValue(track.id, key);
    if (latched !== null) return { value: latched, latched: true };
    return { value: dbAt(readPoints(track, key), view.playhead, paramOf(key).scale), latched: false };
  };

  let warned = false;
  /** track의 항목 key를 value로 움직인다. 재생 중일 때만 소리에 걸고, 녹화 중이면 기록한다. 움직였으면 true */
  const turn = (track, key, value) => {
    if (!track) return false;
    if (!engine.isPlaying()) {
      if (!warned) host.toast(`효과 노브${big ? ', 터치 패드, 크로스페이더' : ''}는 재생하는 동안 움직입니다. 녹화(REC)를 켜고 재생하면 움직임이 그래프로 남습니다.`, 4000);
      warned = true;
      return false;
    }
    const fitted = paramOf(key).scale.fit(value);
    engine.latch(track.id, key, fitted);
    recordLive(track, key, engine.position(), fitted);
    return true;
  };

  /**
   * 효과 노브 다섯 개를 el 안에 만든다. getTrack이 주는 트랙에 건다. 이 칸과 크게 보기의 두 덱이 함께 쓴다.
   * draw()는 노브를 그 트랙의 지금 값에 맞춘다.
   */
  const createKnobs = (el, getTrack) => {
    el.innerHTML = DJ_PARAMS.map(knobHtml).join('');

    /** 노브 하나의 모양을 값에 맞춘다. latched면 재생 중에 붙잡은 값이라 표시를 바꾼다. */
    const show = (key, value, latched) => {
      const knob = el.querySelector(`.dj-knob[data-k="${key}"]`);
      const { scale } = paramOf(key);
      const rounded = scale.fit(value);
      knob.classList.toggle('latched', latched);
      if (knob.dataset.value === String(rounded)) return;
      knob.dataset.value = String(rounded);
      knob.innerHTML = knobSvg(rounded, scale.min, scale.max);
      knob.setAttribute('aria-valuenow', String(rounded));
      knob.setAttribute('aria-valuetext', scale.text(rounded));
      el.querySelector(`.dj-knob-out[data-k="${key}"]`).textContent = scale.text(rounded);
    };

    const draw = () => {
      const track = getTrack();
      DJ_PARAMS.forEach(({ key }) => {
        const { value, latched } = track ? valueOf(track, key) : { value: 0, latched: false };
        show(key, value, latched);
      });
    };

    const move = (key, value) => {
      if (turn(getTrack(), key, value)) show(key, value, true);
    };

    const turnKnob = (event, knob) => {
      event.preventDefault();
      knob.focus();
      knob.setPointerCapture(event.pointerId);
      knob.classList.add('turning');
      const { scale } = paramOf(knob.dataset.k);
      const startY = event.clientY;
      const start = Number(knob.dataset.value);
      const onMove = (ev) => {
        const travel = ev.shiftKey ? KNOB_TRAVEL * 4 : KNOB_TRAVEL;
        const value = scale.fit(start + ((startY - ev.clientY) * (scale.max - scale.min)) / travel);
        if (value !== Number(knob.dataset.value)) move(knob.dataset.k, value);
      };
      const onUp = () => {
        knob.removeEventListener('pointermove', onMove);
        knob.removeEventListener('pointerup', onUp);
        knob.removeEventListener('pointercancel', onUp);
        knob.classList.remove('turning');
      };
      knob.addEventListener('pointermove', onMove);
      knob.addEventListener('pointerup', onUp);
      knob.addEventListener('pointercancel', onUp);
    };

    el.addEventListener('pointerdown', (event) => {
      const knob = event.target.closest('.dj-knob');
      if (knob && event.button === 0) turnKnob(event, knob);
    });
    // 더블클릭하면 효과를 끈다(0).
    el.addEventListener('dblclick', (event) => {
      const knob = event.target.closest('.dj-knob');
      if (knob) move(knob.dataset.k, 0);
    });
    // 키보드: 위, 오른쪽은 올리고 아래, 왼쪽은 내린다. Shift를 누르면 10씩, Home은 끔(0)
    el.addEventListener('keydown', (event) => {
      const knob = event.target.closest('.dj-knob');
      if (!knob) return;
      const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
      if (!dir && event.key !== 'Home') return;
      event.preventDefault();
      event.stopPropagation();
      move(knob.dataset.k, dir ? Number(knob.dataset.value) + dir * (event.shiftKey ? 10 : 2) : 0);
    });

    return { draw };
  };

  const knobs = createKnobs(knobsEl, target);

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
   * 재생 위치가 뒤로 가거나 크게 건너뛰면(반복 구간, 재생선 옮기기) 앞 구간을 닫고 새 구간을 연다.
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
      // 반복이나 재생선을 옮긴 바로 뒤라면 새 구간을 그 재생 구간 처음부터 시작한다. 그래야 반복할 때 처음 몇 ms가 꺼지지 않는다.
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

  /** 붙잡은 값을 적는다. 크로스페이더는 그 자리의 볼륨 그래프에 더해, 들리는 크기 그대로 볼륨 그래프로 남긴다. */
  const recordLive = (track, key, t, value) => {
    // 레코드판을 잡고 있는 동안은 위치가 앞뒤로 오가므로 적지 않는다. 손을 떼면 그 자리부터 다시 적는다.
    if (!take || t === null || engine.isHeld()) return;
    if (key !== CROSS.key) {
      record(track.id, key, t, value);
      return;
    }
    const { scale } = CROSS;
    const db = value <= MIN_DB ? MIN_DB : scale.fit(value + dbAt(readPoints(track, 'volume'), t, scale));
    record(track.id, 'volume', t, db);
  };

  /** 매 화면마다: 붙잡은 값은 손을 떼고 있어도 계속 적는다(정지하거나 녹화를 끌 때까지). */
  const sample = () => {
    if (!take || !engine.isPlaying() || engine.isHeld()) return;
    const t = engine.position();
    host.getProject().tracks.forEach((track) => LIVE_KEYS.forEach((key) => {
      const value = engine.latchedValue(track.id, key);
      if (value !== null) recordLive(track, key, t, value);
    }));
  };

  const startTake = () => {
    if (take || !target()) return;
    take = { base: host.getProject(), segs: new Map(), clips: 0 };
    render();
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
    armed = !armed;
    if (armed) preparePads();
    if (engine.isPlaying()) {
      if (armed) startTake();
      else finishTake();
    }
    render();
  };
  recButton.addEventListener('click', toggleRec);

  trackSelect.addEventListener('change', () => setDeck('a', trackSelect.value));

  /* ---------- 패드 ---------- */

  // 패드마다 { key, name(기본 이름), make, custom: { name, type, bytes } | null, buffer, sourceId }
  const pads = PAD_SOUNDS.map((sound) => ({ ...sound, custom: null, buffer: null, sourceId: null, job: null }));

  const padName = (pad) => (pad.custom ? baseName(pad.custom.name) : pad.name);

  const renderPads = () => {
    padsEl.innerHTML = pads.map((pad, i) => `<button type="button" class="dj-pad${pad.custom ? ' custom' : ''}" data-i="${i}"
        title="${escape(padName(pad))} (${i + 1}). 누르면 소리가 나고, 녹화 중이면 'DJ 효과음' 트랙에 클립으로 놓입니다. 오디오 파일을 끌어 놓거나 오른쪽 클릭해 소리를 바꿉니다.">
        <kbd class="dj-pad-key">${i + 1}</kbd><span class="dj-pad-name">${escape(padName(pad))}</span>
      </button>`).join('');
  };

  /** 패드 소리(AudioBuffer)를 만든다. 한 번 만든 것은 다시 쓴다. */
  const bufferOf = (pad) => {
    if (pad.buffer) return Promise.resolve(pad.buffer);
    if (!pad.job) {
      const context = engine.ensureContext();
      pad.job = (pad.custom ? context.decodeAudioData(pad.custom.bytes.slice(0)) : pad.make())
        .then((buffer) => {
          pad.buffer = buffer;
          return buffer;
        })
        .finally(() => { pad.job = null; });
    }
    return pad.job;
  };

  /** 녹화를 켜거나 DJ 칸을 열 때 패드 소리를 미리 만들어 둔다. 처음 누를 때 늦게 나지 않게 한다. */
  const preparePads = () => pads.forEach((pad) => bufferOf(pad).catch(() => {}));

  /** 클립으로 놓을 수 있게 패드 소리를 프로젝트 소리 보관함(library)에 넣는다. 저장하면 프로젝트 파일에 함께 들어간다. */
  const sourceOf = async (pad) => {
    if (pad.sourceId && library.get(pad.sourceId)) return library.get(pad.sourceId);
    const buffer = await bufferOf(pad);
    const name = pad.custom ? pad.custom.name : `${pad.name}.wav`;
    const bytes = pad.custom ? pad.custom.bytes : await encodeWav(buffer, 16).arrayBuffer();
    const type = `${pad.custom?.type || 'audio/wav'}; ${PAD_TYPE}`;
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

  /** 누른 패드를 잠깐 파랗게 빛낸다(숫자 키로 눌렀을 때도 보이게) */
  const flash = (i) => {
    const el = padsEl.querySelector(`.dj-pad[data-i="${i}"]`);
    if (!el) return;
    el.classList.add('hit');
    clearTimeout(el.hitTimer);
    el.hitTimer = setTimeout(() => el.classList.remove('hit'), 140);
  };

  /** 패드 i를 누른다. 소리를 바로 내고, 녹화 중이면 누른 자리에 클립을 놓는다. */
  const trigger = async (i) => {
    const pad = pads[i];
    if (!pad) return;
    flash(i);
    const recording = Boolean(take) && engine.isPlaying();
    const at = recording ? engine.position() : null;
    let buffer;
    try {
      buffer = await bufferOf(pad);
    } catch {
      host.toast(`'${padName(pad)}' 소리를 열 수 없습니다. 다른 오디오 파일로 바꿔 주세요.`, 4000);
      return;
    }
    const trackId = recording ? ensurePadTrack() : padTrack()?.id ?? null;
    engine.playOneShot(buffer, trackId);
    if (!recording) return;
    const source = await sourceOf(pad);
    const project = host.getProject();
    if (!take || !project.tracks.some((track) => track.id === trackId)) return;
    const clip = createClip({ trackId, sourceId: source.id, name: padName(pad), start: at, duration: source.duration });
    take.clips += 1;
    host.apply({ ...project, clips: [...project.clips, clip] });
  };

  padsEl.addEventListener('pointerdown', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el || event.button !== 0) return;
    event.preventDefault();   // 누르는 순간 바로 내고, 뒤따르는 click은 무시한다(아래 detail)
    el.focus();
    trigger(Number(el.dataset.i));
  });
  // 키보드(Enter, Space)로 누른 것만 받는다. 마우스는 위 pointerdown이 이미 냈다.
  padsEl.addEventListener('click', (event) => {
    const el = event.target.closest('.dj-pad');
    if (el && event.detail === 0) trigger(Number(el.dataset.i));
  });

  /* ----- 패드 소리 바꾸기 ----- */

  const savePad = async (pad, custom) => {
    pad.custom = custom;
    pad.buffer = null;
    pad.sourceId = null;
    await dbDo('readwrite', (store) => (custom ? store.put(custom, pad.key) : store.delete(pad.key))).catch(() => {});
    renderPads();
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
    bufferOf(pad).catch(() => {});
    host.toast(`${pads.indexOf(pad) + 1}번 패드를 '${baseName(file.name)}' 소리로 바꿨습니다. 이 브라우저에 기억해 둡니다.`);
  };

  let picking = null;   // 파일 고르기 창으로 바꿀 패드
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (picking && file) assignFile(picking, file);
    picking = null;
  });

  padsEl.addEventListener('contextmenu', (event) => {
    const el = event.target.closest('.dj-pad');
    if (!el) return;
    event.preventDefault();
    const pad = pads[Number(el.dataset.i)];
    const item = (act, label, disabled = false) => `<button type="button" role="menuitem" data-act="${act}"${disabled ? ' disabled' : ''}><span>${label}</span></button>`;
    host.menu(
      item('play', '들어 보기') + item('file', '오디오 파일로 바꾸기…') + item('reset', `기본 소리로 되돌리기 (${pad.name})`, !pad.custom),
      event.clientX, event.clientY, `${padName(pad)} 패드`,
      (act) => {
        if (act === 'play') trigger(pads.indexOf(pad));
        if (act === 'file') {
          picking = pad;
          fileInput.click();
        }
        if (act === 'reset') {
          savePad(pad, null);
          host.toast(`${pads.indexOf(pad) + 1}번 패드를 기본 소리(${pad.name})로 되돌렸습니다.`);
        }
      },
    );
  });

  // 오디오 파일이나 샘플 브라우저의 '받은 샘플'을 패드에 끌어 놓으면 그 소리로 바꾼다.
  padsEl.addEventListener('dragover', (event) => {
    const el = event.target.closest('.dj-pad');
    const types = [...(event.dataTransfer?.types || [])];
    if (!el || !(types.includes('Files') || types.includes(SAMPLE_TYPE))) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    padsEl.querySelectorAll('.dj-pad.drop').forEach((p) => p !== el && p.classList.remove('drop'));
    el.classList.add('drop');
  });
  padsEl.addEventListener('dragleave', (event) => {
    event.target.closest?.('.dj-pad')?.classList.remove('drop');
  });
  padsEl.addEventListener('drop', async (event) => {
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
    pad.custom = (await dbDo('readonly', (store) => store.get(pad.key)).catch(() => null)) || null;
  })).then(renderPads);

  /* ---------- 그리기 ---------- */

  const statusText = () => {
    if (take) return `녹화 중: ${big ? '두 덱의 ' : ''}노브${big ? ', 크로스페이더' : ''} 움직임과 패드를 기록합니다. 정지하면 그래프와 클립으로 남습니다.`;
    if (armed) return '녹화 대기: 재생하면 기록을 시작합니다.';
    return `재생하면서 노브${big ? '와 크로스페이더를 움직이고' : '를 돌리고'} 패드를 누릅니다. 남기려면 녹화를 켭니다.`;
  };

  /** 트랙 고르기 칸을 트랙 목록으로 채우고 current 트랙을 고른 것으로 보인다. 이 칸의 '대상'과 두 덱이 함께 쓴다. */
  const fillTracks = (select, current) => {
    const { tracks } = host.getProject();
    select.innerHTML = (current ? '' : '<option value="" selected>트랙 없음</option>')
      + tracks.map((track, i) => `<option value="${track.id}"${track.id === current?.id ? ' selected' : ''}>${
        i + 1}. ${escape(track.name)}</option>`).join('');
    // 효과를 붙잡은 채 대상을 바꾸면 어느 트랙 효과인지 헷갈리므로 재생하는 동안에는 바꾸지 않는다.
    select.disabled = engine.isPlaying() || !tracks.length;
  };

  /** 대상 트랙 목록, 녹화 단추, 노브를 다시 그린다. 프로젝트가 바뀔 때마다 부른다. */
  function render() {
    // 크게 보는 동안 다른 탭의 프로젝트로 바꿨으면 덱 A에 둘 트랙을 다시 정한다.
    if (big && !host.getProject().tracks.some((track) => track.id === pinned)) pinned = target()?.id ?? null;
    fillTracks(trackSelect, target());
    recButton.setAttribute('aria-pressed', String(armed));
    recButton.classList.toggle('live', Boolean(take));
    status.textContent = statusText();
    root.classList.toggle('playing', engine.isPlaying());
    knobs.draw();
    if (big) booth.render();
  }

  renderPads();

  /* ---------- 크게 보기 ---------- */

  // 하나뿐인 것들. 크게 보는 동안 큰 화면의 자리로 옮기고, 닫으면 표시해 둔 원래 자리로 돌려놓는다.
  const moved = [[recButton, 'booth-rec'], [status, 'booth-status'], [padsEl, 'booth-pads']].map(([el, slot]) => {
    const home = document.createComment(slot);
    el.before(home);
    return { el, home, slot };
  });

  /** 덱 두 개와 믹서가 있는 큰 화면을 펴거나 접는다. 소리, 붙잡은 값, 녹화는 건드리지 않는다. 배치는 main.js가 바꾼다. */
  const setBig = (open) => {
    if (open === big) return;
    pinned = open ? target()?.id ?? null : null;
    big = open;
    booth ??= createBooth({ host, deckTrack, setDeck, fillTracks, createKnobs, turn, valueOf });
    booth.show(open);
    moved.forEach(({ el, home, slot }) => (open ? document.getElementById(slot).append(el) : home.after(el)));
    if (open) {
      preparePads();
      engine.ensureContext();   // 레코드판 소리를 내는 처리기를 미리 불러, 정지한 채 처음 돌려도 소리가 나게 한다
    }
    render();
  };

  return {
    render,
    /** 매 화면마다: 녹화 기록과 노브 표시 */
    frame: () => {
      sample();
      if (big) booth.frame();
      else if (host.isVisible()) knobs.draw();
    },
    /** 재생을 시작한 뒤. 녹화를 켜 두었으면 기록을 시작한다. */
    onPlay: () => {
      locked = { a: target()?.id, b: deckB()?.id };
      if (armed) startTake();
      render();
    },
    /** 정지하기 전. 기록한 것을 남긴다. */
    onStop: () => finishTake(),
    /** 정지한 뒤. at은 정지한 자리(초), seconds는 레코드판이 느려지며 서는 시간(소리 없이 바로 섰으면 0)이다. */
    afterStop: (at, seconds) => {
      locked = null;
      if (big) booth.coast(at, seconds);
      render();
    },
    /** 숫자 키 1~8로 패드를 누른다. */
    trigger,
    /** DJ 칸을 열 때 패드 소리를 미리 만든다. */
    prepare: preparePads,
    isRecording: () => Boolean(take),
    setBig,
    isBig: () => big,
  };
};
