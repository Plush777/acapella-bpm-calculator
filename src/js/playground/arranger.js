// 왼쪽 트랙 목록과 오른쪽 클립 화면. 그리기와 마우스 조작을 함께 맡는다.
//
// 클립 조작
//   누르기                       클립 고르기 (끌어서 옮기거나 끝을 자른 클립도 골라진다)
//   더블클릭                     그 클립만 고르고, 인스펙터를 열어 클립 내용을 보인다.
//   Ctrl이나 Shift + 누르기      여러 클립 고르기. 고른 클립을 다시 누르면 뺀다.
//   끌기                         위치 옮기기 (위아래로 끌면 다른 트랙으로). 여러 개를 골랐으면 함께 옮긴다.
//   양쪽 끝 끌기                 앞뒤 자르기
//   Ctrl+Shift + 오른쪽 끝 끌기  고른 클립을 타임 스트레치
//   Alt를 누른 채 클립 누르기    그 자리에서 클립을 둘로 자른다 (커서가 가위로 바뀐다).
//
// 스냅이 켜져 있으면 옮기기, 끝 자르기, 가위로 자르기, 재생 위치, 반복 구간이 모두 박에 붙는다.
// 끄면 박과 상관없이 마우스가 가리킨 자리 그대로 쓴다. 켜져 있어도 Alt를 누른 채 끌면 잠시 끈다.
//
// 트랙 헤더나 트랙 줄을 누르면 그 트랙을 고른다. 붙여넣기는 고른 트랙에 한다.
//
// 오른쪽 클릭하면 오른쪽 클립 칸에서는 편집 메뉴, 왼쪽 트랙 칸에서는 트랙 메뉴가 그 자리에 뜬다.
// 고르지 않은 클립을 오른쪽 클릭하면 그 클립 하나를 먼저 고른다(고른 클립이면 고른 것을 그대로 둔다).
//
// 소리 크기
//   트랙 헤더의 볼륨 슬라이더    콘솔 페이더와 같은 값. 더블클릭하면 0dB
//   트랙 헤더의 A 단추           트랙 아래에 볼륨 오토메이션 레인을 펼친다.
//   레인 누르기                  그 자리에 점을 만들고 끈다. 점을 끌면 옮기고, 더블클릭하면 지운다.
//   고른 클립 위의 노란 선       클립 게인 그래프. 선을 누르면 점이 생기고, 점 다루기는 레인과 같다.

import {
  barSeconds, beatSeconds, clamp, clipEnd, clipOf, formatDb, isAudible, MIN_CLIP, projectEnd, snapTime, stretchClip,
  trimEnd, trimStart,
} from './project.js';
import { bpmText, clipTempo, TEMPO_FROM } from './tempo.js';
import { drawWaveform } from './waveform.js';
import { SAMPLE_TYPE } from './samples.js';
import {
  CLIP_GAIN, dbText, envelopeSvg, isFlat, levelAt, levelOfY, SAME_TIME, VOLUME,
} from './envelope.js';

const WAVE_COLOR = 'rgba(12, 14, 18, 0.62)';
const DRAG_START = 3;      // 이만큼 움직여야 끌기로 본다.
const TAIL = 60;           // 마지막 클립 뒤로 더 보여 줄 시간(초)
const AUTO_PAD = 6;        // 오토메이션 레인 그래프의 위아래 여백(px)
const GAIN_PAD = 3;        // 클립 게인 그래프의 위아래 여백(px)
const NODE_HIT = 7;        // 그래프 점을 누른 것으로 보는 거리(px)
const LINE_HIT = 4;        // 클립 게인 선을 누른 것으로 보는 거리(px)

// 트랙 헤더의 볼륨 슬라이더. 콘솔 페이더와 같은 곡선(envelope.js의 VOLUME)을 1000칸으로 나눈다.
const VOL_STEPS = 1000;
const volumeValue = (db) => String(Math.round(VOLUME.toLevel(db) * VOL_STEPS));
const volumeDb = (input) => VOLUME.toDb(Number(input.value) / VOL_STEPS);

/** 그래프 상자(높이 height, 여백 pad) 안에서 높이(0~1)의 y */
const yOfLevel = (level, height, pad) => pad + (1 - level) * (height - 2 * pad);

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/icons.svg#${name}"/></svg>`;

export const percentText = (ratio) => `${(ratio * 100).toFixed(2)}%`;

export const createArranger = ({ root, sheet, getProject, view, library, actions }) => {
  const px = (time) => time * view.pps;
  const HEAD_DEFAULT = 232;
  // 트랙 헤더 폭. 경계를 끌어 바꿀 수 있고, CSS의 --head로도 쓴다.
  const head = () => view.head || HEAD_DEFAULT;
  // Ctrl(맥은 Cmd), Shift, Alt를 누르고 있는지. 이벤트 값과 키 입력을 함께 본다.
  const held = { ctrl: false, shift: false, alt: false };
  const cutKey = (event) => event.altKey || held.alt;
  const stretchKeys = (event) =>
    (event.ctrlKey || event.metaKey || held.ctrl) && (event.shiftKey || held.shift);
  const multiKey = (event) => event.ctrlKey || event.metaKey || event.shiftKey || held.ctrl || held.shift;
  let dragging = false;      // 끄는 동안에는 다시 그리지 않고 미뤄 둔다.
  let deferred = false;
  const timeAt = (clientX) => (clientX - sheet.getBoundingClientRect().left - head()) / view.pps;
  // 맨 앞 몇 픽셀 안을 누르면 0초로 본다. 헤더 경계 바로 옆이라 정확히 누르기 어렵다.
  const START_SNAP = 6;
  const seekTimeAt = (clientX, free = false) => {
    const time = timeAt(clientX);
    if (px(time) < START_SNAP) return 0;
    return free ? Math.max(0, time) : Math.max(0, snapTime(getProject(), time));
  };

  /* ---------- 그리기 ---------- */

  const laneWidth = (project) => {
    const content = Math.max(projectEnd(project), project.loop.end, view.playhead) + TAIL;
    return Math.max(root.clientWidth - head(), content * view.pps);
  };

  const rulerHtml = (project, width) => {
    const bar = px(barSeconds(project));
    const every = [1, 2, 4, 8, 16, 32, 64, 128].find((n) => n * bar >= 44) || 128;
    const labels = [];
    for (let i = 0; i * bar < width; i += every) labels.push(`<span class="bar-no" style="left:${i * bar}px">${i + 1}</span>`);
    const { loop } = project;
    return `<div class="ruler" title="클릭하면 이 위치로 이동하고, 끌면 반복 구간을 정합니다.">
      <div class="loop-range${loop.on ? ' on' : ''}" style="left:${px(loop.start)}px;width:${px(loop.end - loop.start)}px"></div>
      ${labels.join('')}
    </div>`;
  };

  /** 늘인 비율과 지금 템포 표시. 템포가 프로젝트 템포와 같으면 초록, 다르면 주황 */
  const fillTags = (tags, clip) => {
    const project = getProject();
    const ratio = tags.querySelector('.clip-ratio');
    const bpm = tags.querySelector('.clip-bpm');
    ratio.hidden = Math.abs(clip.ratio - 1) < 1e-6;
    ratio.textContent = percentText(clip.ratio);
    const tempo = clipTempo(project, clip, library.get(clip.sourceId));
    bpm.hidden = !tempo;
    if (!tempo) return;
    bpm.textContent = `${bpmText(tempo.bpm)} BPM`;
    bpm.classList.toggle('match', tempo.match);
    bpm.title = [
      `원본 ${bpmText(tempo.source)} BPM(${TEMPO_FROM[tempo.from]})`,
      ratio.hidden ? '' : `을 ${percentText(clip.ratio)}로 늘여 ${bpmText(tempo.bpm)} BPM`,
      tempo.match ? `. 프로젝트 템포 ${bpmText(project.bpm)} BPM과 같습니다.` : `. 프로젝트 템포 ${bpmText(project.bpm)} BPM과 다릅니다.`,
    ].join('');
  };

  const clipHtml = (clip) => {
    const classes = ['clip'];
    if (actions.isSelected(clip.id)) classes.push('sel');
    if (library.isPending(clip)) classes.push('pending');
    return `<div class="${classes.join(' ')}" data-clip="${clip.id}" style="left:${px(clip.start)}px;width:${px(clip.length)}px">
      <canvas aria-hidden="true"></canvas>
      <svg class="gain-env" aria-hidden="true"></svg>
      <span class="clip-name">${escape(clip.name)}</span>
      <span class="clip-tags"><span class="clip-ratio" hidden></span><span class="clip-bpm" hidden></span></span>
      <span class="clip-busy">늘이는 중…</span>
      <span class="edge l" data-edge="l"></span><span class="edge r" data-edge="r"></span>
    </div>`;
  };

  const pressed = (on) => `aria-pressed="${on}"`;

  // 고른 트랙(tsel), 뮤트(muted), 솔로(soloed), 그리고 지금 소리가 안 나는 트랙(silent).
  // 다른 트랙이 솔로라서 안 들리는 트랙도 silent가 되어 흐리게 보인다.
  const trackClass = (track) => {
    const classes = [];
    if (view.track === track.id) classes.push('tsel');
    if (track.mute) classes.push('muted');
    if (track.solo) classes.push('soloed');
    if (!isAudible(getProject(), track)) classes.push('silent');
    return classes.map((name) => ` ${name}`).join('');
  };

  const headHtml = (track, i) => `<div class="thead${trackClass(track)}" data-track="${track.id}" style="--c:${track.color}">
    <span class="tnum">${i + 1}</span>
    <span class="ticon">${icon('wave')}</span>
    <input class="tname" type="text" value="${escape(track.name)}" data-act="rename" aria-label="트랙 ${i + 1} 이름" spellcheck="false">
    <button type="button" class="tdel" data-act="remove" title="트랙 지우기" aria-label="트랙 ${i + 1} 지우기">${icon('trash')}</button>
    <div class="msr-row">
      <button type="button" class="msr m" data-act="mute" ${pressed(track.mute)} title="뮤트">M</button>
      <button type="button" class="msr s" data-act="solo" ${pressed(track.solo)} title="솔로">S</button>
      <button type="button" class="msr r" data-act="arm" ${pressed(track.arm)} title="녹음 대기">R</button>
      <button type="button" class="msr a${track.automation?.volume?.length ? ' has-auto' : ''}" data-act="lanes"
        ${pressed(lanesOpen(track))} title="오토메이션 레인 (볼륨 그래프)">A</button>
    </div>
    <div class="tvol-row">
      <input class="tvol" type="range" min="0" max="${VOL_STEPS}" step="1" value="${volumeValue(track.volume)}"
        aria-label="트랙 ${i + 1} 볼륨" title="볼륨. 더블클릭하면 0dB로 돌아갑니다.">
      <output class="tvol-db">${formatDb(track.volume)}</output>
    </div>
  </div>`;

  const lanesOpen = (track) => view.lanes.includes(track.id);

  /** 트랙 아래 볼륨 오토메이션 레인: 왼쪽 이름 칸과 오른쪽 그래프 칸 */
  const autoHtml = (track) => `<div class="auto-head" data-track="${track.id}" style="--c:${track.color}">
      <span class="auto-name">볼륨</span>
      <button type="button" class="auto-clear" data-act="auto-clear" ${track.automation?.volume?.length ? '' : 'disabled'}
        title="그래프의 점을 모두 지우고 0dB로 되돌립니다.">초기화</button>
    </div>
    <div class="auto-lane" data-track="${track.id}" style="--c:${track.color}"><svg class="env" aria-hidden="true"></svg></div>`;

  const render = () => {
    if (dragging) {
      deferred = true;
      return;
    }
    deferred = false;
    const project = getProject();
    const width = laneWidth(project);
    const beat = px(beatSeconds(project));
    sheet.style.setProperty('--lane', `${width}px`);
    sheet.style.setProperty('--beat', `${beat}px`);
    sheet.style.setProperty('--bar', `${px(barSeconds(project))}px`);
    sheet.classList.toggle('dense', beat < 8);

    const rows = project.tracks.map((track, i) => {
      const clips = project.clips.filter((clip) => clip.trackId === track.id).map(clipHtml).join('');
      const lane = `<div class="lane${trackClass(track)}" data-track="${track.id}" style="--c:${track.color}">${clips}</div>`;
      return headHtml(track, i) + lane + (lanesOpen(track) ? autoHtml(track) : '');
    }).join('');
    // 오토메이션 레인은 트랙 줄보다 낮으므로 줄마다 높이를 정해 준다. 그 아래(트랙 추가 줄)는 기본 높이다.
    sheet.style.gridTemplateRows = ['var(--ruler)', ...project.tracks.flatMap((track) => (
      lanesOpen(track) ? ['var(--row)', 'var(--auto-row)'] : ['var(--row)']
    ))].join(' ');

    const { loop } = project;
    sheet.innerHTML = `
      <div class="corner">
        <span class="corner-title">트랙 ${project.tracks.length}</span>
        <button type="button" class="cbtn small" data-act="add" title="트랙 추가" aria-label="트랙 추가">${icon('plus')}</button>
      </div>
      ${rulerHtml(project, width)}
      ${rows}
      <div class="thead add-row"><button type="button" class="add-track" data-act="add">${icon('plus')}<span>트랙 추가</span></button></div>
      <div class="lane drop-lane"></div>
      ${loop.on ? `<div class="loop-shade" style="left:${head() + px(loop.start)}px;width:${px(loop.end - loop.start)}px"></div>` : ''}
      <div class="playhead" id="playhead"></div>
    `;

    sheet.querySelectorAll('.clip').forEach((el) => {
      fillTags(el.querySelector('.clip-tags'), clipOf(project, el.dataset.clip));
      drawClip(el);
    });
    sheet.querySelectorAll('.auto-lane').forEach((lane) => drawAuto(lane));
    movePlayhead(view.playhead);
  };

  const drawClip = (el, draft) => {
    const project = getProject();
    const clip = draft || clipOf(project, el.dataset.clip);
    // 색을 채운 클립 위에 어두운 파형을 그린다. 클립 게인만큼 파형 높이도 바뀐다.
    const gainAt = isFlat(clip.gain) ? null : (t) => CLIP_GAIN.toGain(levelAt(clip.gain, t, CLIP_GAIN));
    drawWaveform(el.querySelector('canvas'), clip, library.get(clip.sourceId), WAVE_COLOR, gainAt);
    drawGain(el, clip);
  };

  /* ---------- 그래프: 볼륨 오토메이션과 클립 게인 ---------- */

  const autoPoints = (trackId) => getProject().tracks.find((track) => track.id === trackId)?.automation?.volume || [];

  /** 오토메이션 레인의 그래프를 그린다. points를 주면(끄는 중) 그 점으로 그린다. */
  const drawAuto = (lane, points = autoPoints(lane.dataset.track)) => {
    const svg = lane.querySelector('.env');
    const width = lane.clientWidth;
    const height = lane.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.innerHTML = envelopeSvg({ points, scale: VOLUME, toX: px, toT: (x) => x / view.pps, width, height, pad: AUTO_PAD });
  };

  /**
   * 클립 게인 그래프를 클립 위에 그린다. 고른 클립은 점까지 보이고 끌 수 있다.
   * 고르지 않은 클립은 0dB가 아닐 때만 선을 흐리게 보인다.
   */
  const drawGain = (el, clip) => {
    const svg = el.querySelector('.gain-env');
    const flat = isFlat(clip.gain);
    const selected = actions.isSelected(clip.id);
    el.classList.toggle('has-gain', !flat);
    if (flat && !selected) {
      svg.innerHTML = '';
      return;
    }
    const { width, height } = svg.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.innerHTML = envelopeSvg({
      points: clip.gain,
      scale: CLIP_GAIN,
      toX: (t) => (t - clip.offset) * view.pps,
      toT: (x) => clip.offset + x / view.pps,
      width,
      height,
      pad: GAIN_PAD,
      nodes: selected,
    });
  };

  /** (clientX, clientY)에 가장 가까운 점의 번호. 가까운 점이 없으면 -1 */
  const nodeAt = (points, scale, rect, pad, toX, clientX, clientY) => {
    let best = -1;
    let bestDistance = NODE_HIT;
    (points || []).forEach((p, i) => {
      const distance = Math.hypot(rect.left + toX(p.t) - clientX, rect.top + yOfLevel(scale.toLevel(p.db), rect.height, pad) - clientY);
      if (distance <= bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    return best;
  };

  /**
   * 고른 클립의 게인 그래프를 눌렀는지. 점을 눌렀으면 { index }, 선을 눌렀으면 { index: null }(새 점), 아니면 null
   */
  const gainHit = (el, clientX, clientY) => {
    if (!actions.isSelected(el.dataset.clip)) return null;
    const clip = clipOf(getProject(), el.dataset.clip);
    const rect = el.querySelector('.gain-env').getBoundingClientRect();
    if (!clip || clientY < rect.top || clientY > rect.bottom) return null;
    const toX = (t) => (t - clip.offset) * view.pps;
    const index = nodeAt(clip.gain, CLIP_GAIN, rect, GAIN_PAD, toX, clientX, clientY);
    if (index >= 0) return { index };
    const level = levelAt(clip.gain, clip.offset + (clientX - rect.left) / view.pps, CLIP_GAIN);
    return Math.abs(rect.top + yOfLevel(level, rect.height, GAIN_PAD) - clientY) <= LINE_HIT ? { index: null } : null;
  };

  // 끄는 동안 점의 값을 보여 주는 작은 표
  let tip = null;
  const showTip = (clientX, clientY, text) => {
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'env-tip';
      document.body.append(tip);
    }
    tip.hidden = false;
    tip.textContent = text;
    tip.style.left = `${clientX + 12}px`;
    tip.style.top = `${clientY - 26}px`;
  };
  const hideTip = () => {
    if (tip) tip.hidden = true;
  };

  /**
   * 그래프의 점 하나를 끈다. index가 null이면 누른 자리에 새 점을 만들어 끈다.
   * spec: { points, scale, svg(그래프 상자), pad, holder(누른 요소), toT(clientX), range: [처음, 끝],
   *         snapT(t, event), draw(points), save(points) }
   * 점은 앞뒤 점을 넘어가지 못한다. 손을 떼면 save로 한 번에 저장한다(실행 취소 한 번).
   */
  const dragPoint = (event, spec, index) => {
    const { scale, svg, pad, holder } = spec;
    const points = (spec.points || []).map((p) => ({ ...p }));
    const rect = svg.getBoundingClientRect();
    const dbOf = (clientY) => scale.toDb(levelOfY(clientY - rect.top, rect.height, pad));
    const timeOf = (ev) => clamp(spec.snapT(spec.toT(ev.clientX), ev), spec.range[0], spec.range[1]);
    const startX = event.clientX;
    const startY = event.clientY;
    let i = index;
    const added = i === null;
    let moved = false;

    const place = (ev) => {
      const prev = points[i - 1];
      const next = points[i + 1];
      const lo = prev ? prev.t + SAME_TIME : -Infinity;
      const hi = next ? next.t - SAME_TIME : Infinity;
      points[i] = { t: clamp(timeOf(ev), lo, hi), db: dbOf(ev.clientY) };
    };

    if (added) {
      const t = timeOf(event);
      i = points.findIndex((p) => p.t > t);
      if (i < 0) i = points.length;
      points.splice(i, 0, { t, db: dbOf(event.clientY) });
      place(event);
      spec.draw(points);
    }

    holder.setPointerCapture(event.pointerId);
    dragging = true;
    showTip(event.clientX, event.clientY, dbText(points[i].db));

    const onMove = (ev) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_START) return;
      moved = true;
      place(ev);
      spec.draw(points);
      showTip(ev.clientX, ev.clientY, dbText(points[i].db));
    };

    const onUp = () => {
      holder.removeEventListener('pointermove', onMove);
      holder.removeEventListener('pointerup', onUp);
      holder.removeEventListener('pointercancel', onUp);
      dragging = false;
      hideTip();
      if (added || moved) spec.save(points);
      else if (deferred) render();
    };

    holder.addEventListener('pointermove', onMove);
    holder.addEventListener('pointerup', onUp);
    holder.addEventListener('pointercancel', onUp);
  };

  const freeKey = (ev) => ev.altKey || held.alt;

  /** 오토메이션 레인을 눌렀다. 점이면 끌고, 빈 곳이면 새 점을 만든다. */
  const editAutomation = (event, lane) => {
    const trackId = lane.dataset.track;
    const svg = lane.querySelector('.env');
    const points = autoPoints(trackId);
    const index = nodeAt(points, VOLUME, svg.getBoundingClientRect(), AUTO_PAD, px, event.clientX, event.clientY);
    dragPoint(event, {
      points,
      scale: VOLUME,
      svg,
      pad: AUTO_PAD,
      holder: lane,
      toT: (clientX) => timeAt(clientX),
      range: [0, Infinity],
      snapT: (t, ev) => (freeKey(ev) ? t : snapTime(getProject(), t)),
      draw: (next) => drawAuto(lane, next),
      save: (next) => actions.setAutomation(trackId, next),
    }, index >= 0 ? index : null);
  };

  /** 고른 클립의 게인 선이나 점을 눌렀다. 점의 시간은 클립 소리 기준이고, 클립 안에서만 움직인다. */
  const editGain = (event, el, index) => {
    const clip = clipOf(getProject(), el.dataset.clip);
    const svg = el.querySelector('.gain-env');
    // 프로젝트 시간 T와 클립 기준 시간 t는 t = T - clip.start + clip.offset 이다.
    const toClip = (time) => time - clip.start + clip.offset;
    dragPoint(event, {
      points: clip.gain,
      scale: CLIP_GAIN,
      svg,
      pad: GAIN_PAD,
      holder: el,
      toT: (clientX) => toClip(timeAt(clientX)),
      range: [clip.offset, clip.offset + clip.length],
      snapT: (t, ev) => (freeKey(ev) ? t : toClip(snapTime(getProject(), t + clip.start - clip.offset))),
      draw: (next) => drawClip(el, { ...clip, gain: next }),   // 끄는 동안 파형도 함께 바뀐다
      save: (next) => actions.setClipGain(clip.id, next),
    }, index);
  };

  /** 그래프 점을 더블클릭하면 지운다. 지웠으면 true */
  const deletePoint = (event) => {
    const lane = event.target.closest('.auto-lane');
    if (lane) {
      const points = autoPoints(lane.dataset.track);
      const i = nodeAt(points, VOLUME, lane.querySelector('.env').getBoundingClientRect(), AUTO_PAD, px, event.clientX, event.clientY);
      if (i >= 0) actions.setAutomation(lane.dataset.track, points.filter((_, k) => k !== i));
      return true;
    }
    const el = event.target.closest('.clip');
    const hit = el && gainHit(el, event.clientX, event.clientY);
    if (hit?.index == null) return false;
    const clip = clipOf(getProject(), el.dataset.clip);
    actions.setClipGain(clip.id, clip.gain.filter((_, k) => k !== hit.index));
    return true;
  };

  /** 콘솔 페이더에서 바꾼 볼륨을 트랙 헤더의 슬라이더에 옮긴다. 끌고 있는 슬라이더는 건드리지 않는다. */
  const showVolume = (id, db) => {
    const headEl = sheet.querySelector(`.thead[data-track="${id}"]`);
    const input = headEl?.querySelector('.tvol');
    if (!input) return;
    if (input !== document.activeElement) input.value = volumeValue(db);
    headEl.querySelector('.tvol-db').textContent = formatDb(db);
  };

  /** 트랙 헤더의 볼륨 슬라이더를 움직였다. final이면 손을 뗀 것(실행 취소 기록에 남긴다). */
  const changeVolume = (input, final, db = volumeDb(input)) => {
    input.closest('.thead').querySelector('.tvol-db').textContent = formatDb(db);
    actions.mix(input.closest('.thead').dataset.track, 'volume', db, final);
  };

  const movePlayhead = (time) => {
    const head = sheet.querySelector('#playhead');
    if (head) head.style.transform = `translateX(${px(time)}px)`;
  };

  /** 재생 중에 재생선이 화면 밖으로 나가면 따라간다. */
  /** 녹음이 길어져 화면 끝에 다가가면 오른쪽을 넓힌다. */
  const extend = (time) => {
    if (px(time) > parseFloat(sheet.style.getPropertyValue('--lane')) - 200) render();
  };

  const follow = (time) => {
    const x = px(time);
    const visible = root.clientWidth - head();
    if (x < root.scrollLeft || x > root.scrollLeft + visible - 40) root.scrollLeft = Math.max(0, x - 40);
  };

  /** 녹음하는 동안 녹음 대기 트랙에 빨간 띠를 그린다. */
  const showTakes = (trackIds, from, to) => {
    sheet.querySelectorAll('.take').forEach((el) => el.remove());
    if (!trackIds) return;
    trackIds.forEach((id) => {
      const lane = sheet.querySelector(`.lane[data-track="${id}"]`);
      if (!lane) return;
      const take = document.createElement('div');
      take.className = 'take';
      take.style.left = `${px(from)}px`;
      take.style.width = `${px(Math.max(0, to - from))}px`;
      lane.append(take);
    });
  };

  /* ---------- 클립 끌기 ---------- */

  const trackLanes = () => [...sheet.querySelectorAll('.lane[data-track]')];

  const laneAt = (clientY) => {
    const lanes = trackLanes();
    return lanes.find((lane) => {
      const rect = lane.getBoundingClientRect();
      return clientY >= rect.top && clientY < rect.bottom;
    }) || (clientY < lanes[0].getBoundingClientRect().top ? lanes[0] : lanes[lanes.length - 1]);
  };

  const place = (el, clip) => {
    el.style.left = `${px(clip.start)}px`;
    el.style.width = `${px(clip.length)}px`;
    fillTags(el.querySelector('.clip-tags'), clip);
    drawClip(el, clip);
  };

  /**
   * 고른 클립들을 함께 옮긴다. 누른 클립을 스냅에 맞추고 나머지는 같은 만큼 움직여서 서로의 간격이 그대로다.
   * 맨 앞 클립이 0초 앞으로, 맨 위나 맨 아래 클립이 트랙 밖으로 나가지 않게 막는다.
   */
  const moveGroup = (group, clip, dx, clientY, snap) => {
    const lanes = trackLanes();
    const laneIndex = (c) => lanes.findIndex((lane) => lane.dataset.track === c.trackId);
    const earliest = Math.min(...group.map((c) => c.start));
    const shift = Math.max(-earliest, snap(clip.start + dx) - clip.start);
    const indexes = group.map(laneIndex);
    const wanted = lanes.indexOf(laneAt(clientY)) - laneIndex(clip);
    const rows = clamp(wanted, -Math.min(...indexes), lanes.length - 1 - Math.max(...indexes));
    return group.map((c, i) => {
      const from = lanes[indexes[i]];
      const to = lanes[indexes[i] + rows];
      return { clip: { ...c, start: c.start + shift, trackId: to.dataset.track }, from, to };
    });
  };

  const dragClip = (event, el, mode) => {
    const project = getProject();
    const clip = clipOf(project, el.dataset.clip);
    const source = library.get(clip.sourceId);
    const startX = event.clientX;
    const startY = event.clientY;
    // 함께 옮길 클립들과 그 화면 요소. 옮기기가 아니면 누른 클립만 바꾼다.
    const group = mode === 'move' ? actions.dragGroup(clip.id) : [clip];
    const els = new Map(group.map((c) => [c.id, sheet.querySelector(`.clip[data-clip="${c.id}"]`)]));
    let draft = clip;
    let drafts = null;
    let moved = false;

    el.setPointerCapture(event.pointerId);
    dragging = true;
    els.forEach((clipEl) => clipEl.classList.add('dragging', `drag-${mode}`));
    if (mode === 'stretch') root.classList.add('stretching');

    const onMove = (ev) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_START) return;
      moved = true;
      const dx = (ev.clientX - startX) / view.pps;
      const snap = (time) => (ev.altKey ? time : snapTime(project, time));

      if (mode === 'move') {
        drafts = moveGroup(group, clip, dx, ev.clientY, snap);
        drafts.forEach(({ clip: next, from, to }) => {
          const clipEl = els.get(next.id);
          clipEl.style.transform = `translateY(${to.offsetTop - from.offsetTop}px)`;
          place(clipEl, next);
        });
        return;
      }
      if (mode === 'trim-end') {
        draft = trimEnd(clip, snap(clipEnd(clip) + dx) - clip.start, source.duration);
      } else if (mode === 'trim-start') {
        draft = trimStart(clip, snap(clip.start + dx));
      } else {
        const length = Math.max(MIN_CLIP, snap(clipEnd(clip) + dx) - clip.start);
        draft = stretchClip(clip, (clip.ratio * length) / clip.length);
      }
      place(el, draft);
    };

    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      els.forEach((clipEl) => {
        clipEl.classList.remove('dragging', `drag-${mode}`);
        clipEl.style.transform = '';
      });
      root.classList.remove('stretching');
      dragging = false;
      // 누르는 순간 고르면 다시 그리면서 끌고 있는 클립이 사라지므로, 손을 뗀 뒤에 고른다.
      // 여러 개를 고른 채 끌거나 끝을 잘랐으면 고른 것을 그대로 두고, 그냥 눌렀다 떼면 그 클립 하나만 고른다.
      const keep = moved && actions.isSelected(clip.id);
      if (!keep && (view.selected !== clip.id || view.selection.length > 1)) actions.select(clip.id);
      if (drafts) actions.updateClips(drafts.map((d) => d.clip));
      else if (moved && draft !== clip) actions.updateClip(draft, mode === 'stretch');
      else if (deferred) render();
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };

  /* ---------- 눈금자 끌기: 재생 위치와 반복 구간 ---------- */

  const dragRuler = (event, ruler) => {
    const project = getProject();
    const startX = event.clientX;
    const from = seekTimeAt(startX, event.altKey);
    const range = ruler.querySelector('.loop-range');
    let loop = null;

    ruler.setPointerCapture(event.pointerId);

    const onMove = (ev) => {
      if (!loop && Math.abs(ev.clientX - startX) < DRAG_START) return;
      const snap = (time) => (ev.altKey ? time : snapTime(project, time));
      const a = snap(from);
      const b = snap(Math.max(0, timeAt(ev.clientX)));
      loop = { on: true, start: Math.min(a, b), end: Math.max(a, b) };
      range.classList.add('on');
      range.style.left = `${px(loop.start)}px`;
      range.style.width = `${px(loop.end - loop.start)}px`;
    };

    const onUp = () => {
      ruler.removeEventListener('pointermove', onMove);
      ruler.removeEventListener('pointerup', onUp);
      ruler.removeEventListener('pointercancel', onUp);
      if (loop && loop.end - loop.start > 0.05) actions.setLoop(loop);
      else actions.seek(from);
    };

    ruler.addEventListener('pointermove', onMove);
    ruler.addEventListener('pointerup', onUp);
    ruler.addEventListener('pointercancel', onUp);
  };

  /* ---------- 트랙 고르기 ---------- */

  /** 트랙을 고른다. 다시 그리지 않고 표시만 바꾼다. */
  const selectTrack = (id) => {
    if (!id || view.track === id) return;
    view.track = id;
    sheet.querySelectorAll('.thead[data-track], .lane[data-track]').forEach((el) => {
      el.classList.toggle('tsel', el.dataset.track === id);
    });
  };

  /* ---------- 가위: Alt를 누른 채 클립 자르기 ---------- */

  /** 클립 안에서 자를 시간. 스냅이 켜져 있으면 박에 붙이고, 클립 밖으로 나가지 않게 막는다. */
  const cutTimeAt = (el, clientX) => {
    const project = getProject();
    const clip = clipOf(project, el.dataset.clip);
    return Math.min(clipEnd(clip), Math.max(clip.start, snapTime(project, timeAt(clientX))));
  };

  // 마지막 마우스 위치. Alt를 누르는 순간 마우스가 이미 클립 위에 있으면 바로 자를 선을 보여 준다.
  let pointer = null;

  /** Alt를 누르고 클립 위에 있으면 자를 자리에 세로선을 그린다. */
  const showCutLine = () => {
    const target = pointer && held.alt && !dragging ? document.elementFromPoint(pointer.x, pointer.y) : null;
    const el = target?.closest('.clip');
    sheet.querySelectorAll('.cut-line').forEach((line) => {
      if (line.parentElement !== el) line.remove();
    });
    if (!el || !sheet.contains(el)) return;
    let line = el.querySelector('.cut-line');
    if (!line) {
      line = document.createElement('span');
      line.className = 'cut-line';
      el.append(line);
    }
    line.style.left = `${px(cutTimeAt(el, pointer.x) - clipOf(getProject(), el.dataset.clip).start)}px`;
  };

  sheet.addEventListener('pointermove', (event) => {
    pointer = { x: event.clientX, y: event.clientY };
    // 창 밖에서 Alt를 누른 채 들어오면 키 입력이 오지 않으니 마우스 이벤트 값으로 켠다.
    // 끄는 것은 키를 뗄 때(keyup)와 창을 벗어날 때(blur)만 한다. 환경에 따라 Alt를 누르고 있어도
    // 마우스 이벤트의 altKey가 false로 오는 일이 있어서, 이 값으로 끄면 자르기가 풀려 버린다.
    if (event.altKey && !held.alt) {
      held.alt = true;
      root.classList.add('cut-mode');
    }
    showCutLine();
    showGainHover(event);
  });

  /** 고른 클립의 게인 선이나 점, 오토메이션 점 위에 오면 커서를 바꿔 누를 수 있다는 것을 알린다. */
  const showGainHover = (event) => {
    sheet.querySelectorAll('.gain-hot, .node-hot').forEach((el) => el.classList.remove('gain-hot', 'node-hot'));
    if (dragging || held.alt) return;
    const el = event.target.closest('.clip');
    const hit = el && !event.target.closest('.edge') && gainHit(el, event.clientX, event.clientY);
    if (hit) el.classList.add(hit.index === null ? 'gain-hot' : 'node-hot');
    const lane = event.target.closest('.auto-lane');
    if (lane && nodeAt(autoPoints(lane.dataset.track), VOLUME, lane.querySelector('.env').getBoundingClientRect(), AUTO_PAD, px, event.clientX, event.clientY) >= 0) {
      lane.classList.add('node-hot');
    }
  };

  sheet.addEventListener('pointerleave', () => {
    pointer = null;
    showCutLine();
  });

  /* ---------- 입력 연결 ---------- */

  const deselect = () => {
    if (view.selection.length) actions.select(null);
  };

  sheet.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // 트랙 헤더(버튼과 이름 칸 포함)나 트랙 줄, 클립을 누르면 그 트랙을 고른다.
    selectTrack(event.target.closest('[data-track]')?.dataset.track);
    if (event.target.closest('button, input')) return;
    const ruler = event.target.closest('.ruler');
    if (ruler) {
      dragRuler(event, ruler);
      return;
    }
    const autoLane = event.target.closest('.auto-lane');
    if (autoLane) {
      event.preventDefault();
      editAutomation(event, autoLane);
      return;
    }
    const el = event.target.closest('.clip');
    if (el) {
      event.preventDefault();
      const edge = event.target.closest('.edge')?.dataset.edge;
      const selected = actions.isSelected(el.dataset.clip);
      if (cutKey(event)) {
        actions.splitClip(el.dataset.clip, cutTimeAt(el, event.clientX));
        return;
      }
      if (edge === 'r' && stretchKeys(event) && selected) dragClip(event, el, 'stretch');
      else if (multiKey(event)) actions.toggleSelect(el.dataset.clip);
      else if (edge) dragClip(event, el, edge === 'l' ? 'trim-start' : 'trim-end');
      else {
        // 고른 클립의 게인 선이나 점을 누르면 그래프를 고치고, 그 밖은 클립을 옮긴다.
        const hit = gainHit(el, event.clientX, event.clientY);
        if (hit) editGain(event, el, hit.index);
        else dragClip(event, el, 'move');
      }
      return;
    }
    // 클립 바깥(트랙 줄, 트랙 헤더, 빈 곳)을 누르면 고른 클립을 놓는다.
    deselect();
    // 트랙 줄뿐 아니라 트랙 아래 빈 곳(시트 바탕)을 눌러도 그 자리로 옮긴다. 왼쪽 헤더 칸 아래는 빼고.
    const onEmpty = event.target === sheet && timeAt(event.clientX) >= 0;
    if (event.target.closest('.lane') || onEmpty) actions.seek(seekTimeAt(event.clientX, event.altKey));
  });

  // 트랙이 적어 시트가 화면 아래까지 닿지 않으면 그 밑은 바깥 상자(root)다. 여기를 눌러도 그 자리로 옮긴다.
  // 스크롤바를 누른 것은 빼고, 왼쪽 헤더 칸 아래도 뺀다.
  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target !== root) return;
    deselect();
    const rect = root.getBoundingClientRect();
    const onScrollbar = event.clientX >= rect.left + root.clientLeft + root.clientWidth
      || event.clientY >= rect.top + root.clientTop + root.clientHeight;
    if (onScrollbar || timeAt(event.clientX) < 0) return;
    actions.seek(seekTimeAt(event.clientX, event.altKey));
  });

  /* ---------- 오른쪽 클릭 메뉴 ---------- */

  // 맥에서는 Ctrl을 누른 채 누르기(여러 개 고르기, 스트레치)도 오른쪽 클릭으로 들어온다.
  // 바로 앞에 Ctrl+누르기가 있었으면 메뉴를 띄우지 않는다.
  let ctrlPressAt = -Infinity;
  root.addEventListener('pointerdown', (event) => {
    if (event.button === 0 && event.ctrlKey) ctrlPressAt = event.timeStamp;
  }, true);
  const ctrlPress = (event) => event.ctrlKey && (event.button === 0 || event.timeStamp - ctrlPressAt < 500);

  root.addEventListener('contextmenu', (event) => {
    const { target } = event;
    // 트랙 이름을 고치는 중이면 글자 복사, 붙여넣기를 쓸 수 있게 브라우저 메뉴를 둔다.
    if (target.matches('.tname') && target === document.activeElement) return;
    event.preventDefault();
    if (ctrlPress(event)) return;
    // 키보드(Shift+F10, 메뉴 키)로 열면 마우스 자리가 없으니 누른 요소 아래에 띄운다.
    let { clientX: x, clientY: y } = event;
    if (!x && !y) {
      const rect = target.getBoundingClientRect();
      x = rect.left;
      y = rect.bottom;
    }
    const trackSide = target.closest('.thead, .corner, .auto-head')
      || (!target.closest('.lane, .ruler, .auto-lane') && timeAt(x) < 0);
    selectTrack(target.closest('[data-track]')?.dataset.track);
    const clip = target.closest('.clip');
    if (clip && !actions.isSelected(clip.dataset.clip)) actions.select(clip.dataset.clip);
    actions.contextMenu(trackSide ? 'track' : 'edit', x, y);
  });

  sheet.addEventListener('dblclick', (event) => {
    // Alt를 누른 채 빠르게 두 번 자르면 더블클릭이 되는데, 이때 고른 클립이 바뀌지 않게 한다.
    // Ctrl이나 Shift를 누른 채 빠르게 두 번 눌러 여러 개를 고를 때도 고른 것을 그대로 둔다.
    if (event.altKey || multiKey(event)) return;
    // 트랙 헤더의 볼륨 슬라이더는 0dB로 돌린다.
    if (event.target.matches('.tvol')) {
      event.target.value = volumeValue(0);
      changeVolume(event.target, true, 0);
      return;
    }
    // 그래프 점은 지운다. 오토메이션 레인의 빈 곳을 더블클릭한 것도 여기서 끝낸다.
    if (deletePoint(event)) return;
    const el = event.target.closest('.clip');
    if (el) {
      // 클립 하나만 고르고, 인스펙터를 열어 그 클립의 위치, 길이, 늘이기를 보인다.
      actions.select(el.dataset.clip);
      actions.openClipInspector();
    } else if (event.target.closest('.lane')) actions.select(null);
  });

  sheet.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const trackId = button.closest('[data-track]')?.dataset.track;
    const act = button.dataset.act;
    if (act === 'add') actions.addTrack();
    else if (act === 'remove') actions.removeTrack(trackId);
    else if (act === 'lanes') actions.toggleLanes(trackId);
    else if (act === 'auto-clear') actions.setAutomation(trackId, []);
    else actions.toggleTrack(trackId, act);
  });

  sheet.addEventListener('input', (event) => {
    if (event.target.matches('.tvol')) changeVolume(event.target, false);
  });

  sheet.addEventListener('change', (event) => {
    if (event.target.matches('.tvol')) changeVolume(event.target, true);
    if (event.target.dataset.act === 'rename') {
      actions.renameTrack(event.target.closest('.thead').dataset.track, event.target.value);
    }
  });

  sheet.addEventListener('keydown', (event) => {
    if (event.target.dataset.act === 'rename' && event.key === 'Enter') event.target.blur();
  });

  root.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    actions.zoom(event.deltaY < 0 ? 1.25 : 0.8, event.clientX);
  }, { passive: false });

  // Ctrl과 Shift를 함께 누르고 있는 동안 고른 클립의 오른쪽 끝을 스트레치 모양으로 보여 준다.
  const trackKeys = (event) => {
    const down = event.type === 'keydown';
    if (event.key === 'Control' || event.key === 'Meta') held.ctrl = down;
    else if (event.key === 'Shift') held.shift = down;
    else if (event.key === 'Alt') {
      held.alt = down;
      // 윈도우 브라우저가 Alt를 메뉴 열기로 가로채지 않게 한다.
      event.preventDefault();
    } else {
      held.ctrl = event.ctrlKey || event.metaKey;
      held.shift = event.shiftKey;
      held.alt = event.altKey;
    }
    root.classList.toggle('stretch-mode', held.ctrl && held.shift);
    root.classList.toggle('cut-mode', held.alt);
    showCutLine();
  };
  window.addEventListener('keydown', trackKeys);
  window.addEventListener('keyup', trackKeys);
  window.addEventListener('blur', () => {
    held.ctrl = false;
    held.shift = false;
    held.alt = false;
    root.classList.remove('stretch-mode', 'cut-mode');
    showCutLine();
  });

  /* ---------- 파일 끌어 놓기 ---------- */

  const clearDrop = () => sheet.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));

  /**
   * 끌어 온 것이 무엇인지 본다. files: 컴퓨터의 파일, sample: 샘플 브라우저의 받은 샘플,
   * site: 그 밖의 것. 샘플 사이트 화면에서 바로 끌어 온 샘플이 여기에 든다. 사이트마다 넘기는 형식이
   * 달라서(링크, 글자, 사이트만의 형식) 형식을 가리지 않고 받은 뒤, 받은 샘플과 이름이 맞는지 본다.
   */
  const dragKind = (types) => {
    const list = [...types];
    if (list.includes('Files')) return 'files';
    if (list.includes(SAMPLE_TYPE)) return 'sample';
    return list.length ? 'site' : null;
  };

  /** 끌어 온 자료를 형식별 글자로 모은다. 파일은 빼고, 읽을 수 없는 형식은 빈 글자가 된다. */
  const dragTexts = (dataTransfer) => Object.fromEntries([...dataTransfer.types]
    .filter((type) => type !== 'Files')
    .map((type) => [type, dataTransfer.getData(type)]));

  root.addEventListener('dragover', (event) => {
    const kind = dragKind(event.dataTransfer.types);
    if (!kind) return;
    // 받지 않은 샘플도 놓을 수는 있게 두고, 놓으면 경고만 띄운다(놓아도 아무 일이 없으면 왜 안 되는지 모른다).
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (kind === 'site') {
      clearDrop();
      return;
    }
    const lane = event.target.closest('.lane');
    if (lane && !lane.classList.contains('drop-target')) {
      clearDrop();
      lane.classList.add('drop-target');
    }
  });

  root.addEventListener('dragleave', (event) => {
    if (!root.contains(event.relatedTarget)) clearDrop();
  });

  root.addEventListener('drop', (event) => {
    const kind = dragKind(event.dataTransfer.types);
    if (!kind) return;
    event.preventDefault();
    clearDrop();
    const lane = event.target.closest('.lane[data-track], .auto-lane');
    const trackId = lane?.dataset.track || null;
    const time = Math.max(0, snapTime(getProject(), timeAt(event.clientX)));
    if (kind === 'sample') {
      actions.dropSample(event.dataTransfer.getData(SAMPLE_TYPE), trackId, time);
      return;
    }
    if (kind === 'site') {
      actions.dropFromSite(dragTexts(event.dataTransfer), trackId, time);
      return;
    }
    const files = [...event.dataTransfer.files];
    if (!files.length) {
      actions.notDownloaded();
      return;
    }
    actions.dropFiles(files, trackId, time);
  });

  /** 확대한 뒤에도 기준점(clientX)의 시간이 그대로 보이도록 스크롤을 맞춘다. */
  const zoomAround = (oldPps, clientX) => {
    const anchor = clientX ?? root.getBoundingClientRect().left + head() + (root.clientWidth - head()) / 2;
    const offset = anchor - root.getBoundingClientRect().left - head();
    const time = (root.scrollLeft + offset) / oldPps;
    render();
    root.scrollLeft = Math.max(0, time * view.pps - offset);
  };

  return { render, movePlayhead, follow, extend, showTakes, zoomAround, showVolume };
};
