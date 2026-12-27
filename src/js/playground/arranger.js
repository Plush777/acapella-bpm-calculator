// 왼쪽 트랙 목록과 오른쪽 클립 화면. 그리기와 마우스 조작을 함께 맡는다.
//
// 클립 조작
//   누르기                       클립 고르기 (끌어서 옮기거나 끝을 자른 클립도 골라진다)
//   더블클릭                     그 클립만 고르고, 인스펙터를 열어 클립 내용을 보인다.
//   Ctrl이나 Shift + 누르기      여러 클립 고르기. 고른 클립을 다시 누르면 뺀다.
//   끌기                         위치 옮기기 (위아래로 끌면 다른 트랙으로). 여러 개를 골랐으면 함께 옮긴다.
//   양쪽 끝 끌기                 앞뒤 자르기
//   위쪽 모서리의 손잡이 끌기    페이드 인(왼쪽), 페이드 아웃(오른쪽). 여러 개를 골랐으면 모두 같은 길이가 된다.
//                                더블클릭하면 지우고, 손잡이나 페이드 선을 오른쪽 클릭하면 곡선을 고른다.
//   Ctrl+Shift + 오른쪽 끝 끌기  고른 클립을 타임 스트레치
//   Alt를 누른 채 클립 누르기    그 자리에서 클립을 둘로 자른다 (커서가 가위로 바뀐다).
//
// 스냅이 켜져 있으면 옮기기, 끝 자르기, 페이드, 가위로 자르기, 재생 위치, 반복 구간이 모두 박에 붙는다.
// 끄면 박과 상관없이 마우스가 가리킨 자리 그대로 쓴다. 켜져 있어도 Alt를 누른 채 끌면 잠시 끈다.
//
// 트랙 헤더나 트랙 줄을 누르면 그 트랙을 고른다. 붙여넣기는 고른 트랙에 한다.
// 트랙 바깥의 빈 곳을 누르면 고른 트랙과 클립을 모두 푼다. 트랙 화면 밖의 빈 바탕(컨트롤 바, 콘솔 등)은 main.js가 맡는다.
//
// 오른쪽 클릭하면 오른쪽 클립 칸에서는 편집 메뉴, 왼쪽 트랙 칸에서는 트랙 메뉴가 그 자리에 뜬다.
// 고르지 않은 클립을 오른쪽 클릭하면 그 클립 하나를 먼저 고른다(고른 클립이면 고른 것을 그대로 둔다).
//
// 소리 크기 (Cakewalk 참고)
//   트랙 헤더의 오토메이션 단추  트랙 아래에 오토메이션 레인(Volume, Pan, DJ 효과)을 펼친다. 레인 왼쪽에 -/+, R(읽기), 초기화, 항목, 값 상자(보기만)가 있다.
//   트랙 헤더 위아래로 끌기       트랙 순서 바꾸기(이름 칸과 단추 밖을 끈다). 트랙 번호는 위에서부터 1, 2, 3 그대로다.
//   레인의 페이더                콘솔 페이더와 같은 값. 더블클릭하면 0dB
//   그래프를 켤 때               레인을 펼치거나 Gain을 고를 때 그래프가 비어 있으면 양 끝에 0dB 점 한 쌍을 넣는다.
//   레인의 선 누르기             그 자리에 점을 하나 만들고 끈다. 점을 끌면 옮기고, 더블클릭하면 지운다.
//   레인의 빈 곳                 누르면 그 자리에 점을 하나 만들고, 좌우로 끌면 시간 구간을 고른다.
//   트랙 헤더의 클립 편집 대상   'Gain'을 고르면 그 트랙 클립마다 빨간 게인 그래프가 보이고, 다루는 법은 레인과 같다.
//                                이때 클립은 이름 줄을 끌어 옮기고, 파형 칸의 빈 곳을 끌면 게인 구간을 고른다.
//   고른 구간                    Ctrl+C 복사, Ctrl+V는 고른 트랙(또는 클립)의 재생선 자리에 붙여넣기, Delete는 구간의 점 지우기
//   그래프 위에 마우스           그 자리의 값(dB, 팬은 L/C/R)을 작은 표로 보인다.
//   그래프 오른쪽 클릭           점 더하기, 값 입력, 점 초기화, 점 지우기, 구간 모양, 모든 점 지우기 메뉴
//
// 템포 (tempo-map.js)
//   눈금자 오른쪽 클릭            그 마디부터 템포를 바꾸거나, 바꾼 것을 고치고 지우는 메뉴
//   눈금자의 템포 표시 누르기      그 구간의 템포 고치기. 표시는 템포를 한 번이라도 바꾼 프로젝트에만 보인다.
//
// 손가락과 펜 (폰과 태블릿, 터치가 되는 노트북. 창의 폭과 상관없다)
//   끌기                          화면을 민다. 고르지 않은 클립 위에서 끌어도 클립은 움직이지 않는다.
//   톡 누르기                     클립이나 트랙 고르기, 빈 곳이면 재생선 옮기기. 폰 화면에서 트랙 머리를 누르면 트랙 편집 줄(phone.js)을 띄운다.
//   고른 클립 끌기, 양 끝 끌기    옮기기, 앞뒤 자르기. 편집 판에서 늘이기를 열어 두었으면 오른쪽 끝은 타임 스트레치다.
//   눈금자                        누르면 재생선, 끌면 반복 구간(마우스와 같다)
//   두 손가락으로 벌리고 오므리기 확대, 축소. 첫 손가락으로 끌던 것(클립, 그래프의 점, 반복 구간)은 없던 일로 한다.
//
// 퍼포먼스에서 누른 효과음은 소리가 나는 동안 'DJ 효과음' 트랙 자리에 클립 모양으로 보인다(아래 '나고 있는 효과음').

import {
  clamp, clipEnd, clipOf, FADE_SHAPES, FADES, fadesOf, formatDb, formatPan, isAudible, isStretched, MIN_CLIP, MIN_DB, PAD_TRACK_NAME, pitchOf,
  pitchText, projectEnd, snapTime, stretchClip, TRACK_COLORS, trimEnd, trimStart, withFade,
} from './project.js';
import { fadeCurve, fadeSvg } from './fade.js';
import { bpmText, clipTempo, TEMPO_FROM } from './tempo.js';
import { nearestBar, tempoSections } from './tempo-map.js';
import { camelotOf, clipKey, KEY_FROM, keyName } from './key.js';
import { drawWaveform } from './waveform.js';
import { elementOf, fill } from './dom.js';
import { drawLevelBar, PEAK_TITLE } from './console.js';
import { SAMPLE_TYPE } from './samples.js';
import { isPhone } from './phone.js';
import {
  AUTO_PARAMS, CLIP_GAIN, dbAt, DJ_PARAMS, envelopeSvg, isDefault, isFlat, isReading, lanesOf, levelAt, levelOfY, paramOf, pointsOf,
  PAN, readPoints, readState, SAME_TIME, segmentAt, SHAPES, VOLUME,
} from './envelope.js';

const WAVE_COLOR = 'rgba(12, 14, 18, 0.62)';
const DRAG_START = 3;      // 이만큼 움직여야 끌기로 본다.
const TAP_SLOP = 10;       // 손가락이 이보다 적게 움직였다 떨어지면(px) 톡 누른 것으로 본다.
const REVEAL = 120;          // 가려진 클립을 보이게 할 때 앞에서부터 보일 폭(px)
const PINCH_MIN = 24;      // 두 손가락 사이를 이보다 좁게는 보지 않는다(px). 아주 가까우면 조금만 움직여도 크게 확대된다.
const TAIL = 60;           // 마지막 클립 뒤로 더 보여 줄 시간(초)
const BEAT_MIN = 8;        // 한 박이 이보다 좁으면(px) 박 선은 빼고 마디 선만 그린다.
const BAR_NO_GAP = 44;     // 마디 번호 사이의 가장 좁은 거리(px)
const AUTO_PAD = 6;        // 오토메이션 레인 그래프의 위아래 여백(px)
const GAIN_PAD = 3;        // 클립 게인 그래프의 위아래 여백(px)
const NODE_HIT = 7;        // 그래프 점을 누른 것으로 보는 거리(px)
const LINE_HIT = 4;        // 클립 게인 선을 누른 것으로 보는 거리(px)
const FADE_HIT = 5;        // 페이드 선을 오른쪽 클릭한 것으로 보는 거리(px)
const FADE_GRIP = 14;      // 페이드 손잡이의 폭(px). playground.css의 .fade-grip과 맞춘다.
const FADE_ROOM = 44;      // 클립이 이보다 좁으면(px) 페이드 손잡이를 숨긴다. 옮기고 자를 자리가 남아야 한다.
const TIP_HIT = 6;         // 오토메이션 선 값을 툴팁으로 보이는 거리(px)
const WHEEL_LINE = 33;     // 휠을 줄 수로 알리는 브라우저(Firefox)에서 한 줄을 몇 px로 볼지. 휠 한 칸이 세 줄이라 다른 브라우저의 100px과 같아진다.
const NEAR = 300;          // 보이는 곳에서 이만큼 떨어진 클립까지 파형을 미리 그린다(px).
const FAR = 3000;          // 이보다 멀어진 클립은 파형을 비운다(px). 크게 확대하면 파형 하나가 4MB까지 되어, 모두 두면 폰에서는 메모리가 모자란다.
const SHOT_LINGER = 900;   // 효과음이 끝난 뒤 그 모양을 더 두는 시간(ms). 0.2초짜리 Clap도 길이를 읽을 수 있게 한다. playground.css의 .shot-clip.done과 맞춘다.

/** 누른 곳이 el의 스크롤바인지. 스크롤바를 눌러도 이벤트는 el 자신을 누른 것으로 들어온다. */
export const onScrollbar = (el, { clientX, clientY }) => {
  const rect = el.getBoundingClientRect();
  return clientX >= rect.left + el.clientLeft + el.clientWidth || clientY >= rect.top + el.clientTop + el.clientHeight;
};

/**
 * 오토메이션 레인 오른쪽 값 상자가 보여 주는 값. 재생선 자리에서 실제로 소리에 쓰이는 값이다.
 *   at(track, time)  볼륨은 페이더 dB + 볼륨 그래프 dB(곱해지므로 dB로는 더한다), 팬은 노브 + 팬 그래프(-1~1에서 멈춘다).
 *                    그 항목의 오토메이션 읽기를 끄면 그래프는 0이라 콘솔 값 그대로다.
 *   toLevel(값)      막대 높이(0~1). 볼륨은 콘솔 페이더와 같은 곡선, 팬은 아래 L100, 가운데 C, 위 R100(팬 그래프와 같다).
 */
const LANE_VALUES = {
  volume: {
    at: (track, time) => {
      const graph = dbAt(readPoints(track, 'volume'), time, VOLUME);
      return track.volume <= MIN_DB || graph <= MIN_DB ? MIN_DB : track.volume + graph;
    },
    toLevel: (db) => VOLUME.toLevel(db),
    text: formatDb,
    name: '볼륨',
  },
  pan: {
    at: (track, time) => clamp((track.pan ?? 0) + dbAt(readPoints(track, 'pan'), time, PAN) / 100, -1, 1),
    toLevel: (pan) => clamp((pan + 1) / 2, 0, 1),
    text: formatPan,
    name: '팬',
  },
  // 디제잉 효과는 콘솔에 따로 정한 값이 없어 그래프 값이 곧 실제 값이다(그래프가 없으면 끔).
  ...Object.fromEntries(DJ_PARAMS.map(({ key, name, scale }) => [key, {
    at: (track, time) => dbAt(readPoints(track, key), time, scale),
    toLevel: (value) => scale.toLevel(value),
    text: scale.text,
    name,
  }])),
};

/** 값 상자 막대를 가운데(0)에서 채우는 항목: 팬과 필터 */
const CENTERED = new Set(['pan', 'filter']);

/** 레인 값 상자의 설명 */
const valueTitle = (key) => {
  if (key === 'pan') return '재생선 자리의 실제 팬: 콘솔 팬 노브 값에 팬 그래프를 더한 값입니다.';
  if (key === 'volume') return '재생선 자리의 실제 볼륨: 콘솔 페이더 값에 볼륨 그래프를 곱한 값(dB로는 더한 값)입니다.';
  return `재생선 자리의 ${paramOf(key).name} 값입니다. 퍼포먼스에서 녹화하거나 그래프를 고쳐 바꿉니다.`;
};

/** 레인의 R을 끄면 어떻게 되는지 */
const readOffText = (key) => {
  if (key === 'pan') return '소리는 팬 노브 값 그대로 냅니다.';
  if (key === 'volume') return '소리는 페이더 값 그대로 냅니다.';
  return `${paramOf(key).name} 효과를 끕니다.`;
};

/** 그래프 상자(높이 height, 여백 pad) 안에서 높이(0~1)의 y */
const yOfLevel = (level, height, pad) => pad + (1 - level) * (height - 2 * pad);

const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="img/studio-icons.svg#${name}"/></svg>`;


export const percentText = (ratio) => `${(ratio * 100).toFixed(2)}%`;

/** 클립 위쪽 모서리의 페이드 손잡이. 자리는 drawFades가 정한다. */
const gripHtml = (side) => `<span class="fade-grip" data-fade="${side}" title="${FADES[side]}
${side === 'fadeIn' ? '오른쪽' : '왼쪽'}으로 끌면 소리가 서서히 ${side === 'fadeIn' ? '커집니다' : '작아집니다'}.
오른쪽 클릭하면 곡선을 고르고, 더블클릭하면 지웁니다."></span>`;

/** levelOf(트랙 id): 콘솔이 모은 그 트랙의 지금 소리 크기와 미터 피크. 아직 잰 것이 없으면 undefined */
export const createArranger = ({ root, sheet, getProject, view, library, levelOf, actions }) => {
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
  let dropDrag = () => {};   // 끌던 것(클립, 그래프의 점, 구간, 눈금자, 트랙)을 없던 일로 한다. 끄는 중에 두 번째 손가락이 닿았을 때 부른다.
  let stretchTool = false;   // 폰의 편집 판에서 늘이기를 열어 두었는지. 고른 클립의 오른쪽 끝을 끌면 Ctrl+Shift를 누른 것처럼 늘인다.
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
    const shotEnd = Math.max(0, ...[...ghosts.values()].map(({ shot }) => shot.start + shot.length));
    const content = Math.max(projectEnd(project), project.loop.end, view.playhead, shotEnd) + TAIL;
    return Math.max(root.clientWidth - head(), content * view.pps);
  };

  /**
   * 마디 선(beats: 한 마디의 박 수)이나 박 선(beats: 1)을 그리는 배경들. 템포가 다르면 선 간격도 다르므로 구간마다 하나씩 그 자리에 놓는다.
   * ink는 선의 진하기(0~1), height는 아래에서부터의 선 높이(%)다. min보다 간격이 좁은 구간은 그리지 않는다.
   */
  const gridLines = (project, width, { beats, ink, height = 100, min = 0 }) => tempoSections(project).flatMap(({ start, end, beat }) => {
    const x = px(start);
    const step = px(beat) * beats;
    if (x >= width || step < min) return [];
    return `repeating-linear-gradient(to right, rgb(0 0 0 / ${ink}) 0 1px, transparent 1px ${step}px) ${x}px 100% / ${Math.min(px(end), width) - x}px ${height}% no-repeat`;
  });

  /** 눈금자, 트랙 줄, 오토메이션 레인의 마디 선과 박 선. CSS가 이 배경을 그대로 쓴다. */
  const drawGrid = (project, width) => {
    const bar = { beats: project.beatsPerBar };
    const beat = { beats: 1, min: BEAT_MIN };
    const grids = {
      '--grid-ruler': [{ ...bar, ink: 0.55, height: 55 }, { ...beat, ink: 0.3, height: 22 }],
      '--grid-lane': [{ ...bar, ink: 0.28 }, { ...beat, ink: 0.1 }],
      '--grid-auto': [{ ...bar, ink: 0.25 }],
    };
    Object.entries(grids).forEach(([name, lines]) => {
      sheet.style.setProperty(name, lines.flatMap((line) => gridLines(project, width, line)).join(', '));
    });
  };

  /** 마디 번호. 구간의 첫 마디는 늘 적고, 나머지는 좁으면 2, 4, 8마디마다 적는다. 다음 구간의 첫 번호와 겹치는 것은 뺀다. */
  const barNumbersHtml = (project, width) => tempoSections(project).map(({ bar, start, end, beat }) => {
    const step = px(beat) * project.beatsPerBar;
    const every = [1, 2, 4, 8, 16, 32, 64, 128].find((n) => n * step >= BAR_NO_GAP) || 128;
    const from = px(start);
    const to = Math.min(px(end), width);
    const label = (i, x) => `<span class="bar-no" style="left:${x}px">${i + 1}</span>`;
    const labels = from < width ? [label(bar, from)] : [];
    for (let i = (Math.floor(bar / every) + 1) * every; from + (i - bar) * step < to; i += every) {
      const x = from + (i - bar) * step;
      if ((bar === 0 || x - from >= BAR_NO_GAP / 2) && (to === width || to - x >= BAR_NO_GAP / 2)) labels.push(label(i, x));
    }
    return labels.join('');
  }).join('');

  /** 눈금자 위쪽의 템포 표시. 구간마다 하나씩이고, 구간이 하나뿐이면(LCD의 템포로 충분하다) 보이지 않는다. */
  const tempoMarksHtml = (project) => {
    const sections = tempoSections(project);
    if (sections.length < 2) return '';
    return sections.map(({ bar, bpm, start, end }) => {
      const text = `${bar + 1}마디부터 ${bpmText(bpm)} BPM`;
      return `<button type="button" class="tempo-mark" data-act="tempo" data-bar="${bar}" style="left:${px(start)}px${Number.isFinite(end) ? `;max-width:${px(end - start)}px` : ''}"
        aria-label="${text}. 템포 고치기" title="${text}. 누르면 고치고, 오른쪽 클릭하면 지울 수 있습니다.">${bpmText(bpm)} BPM</button>`;
    }).join('');
  };

  const rulerHtml = (project, width) => {
    const { loop } = project;
    return `<div class="ruler" title="클릭하면 이 위치로 이동하고, 끌면 반복 구간을 정합니다. 오른쪽 클릭하면 그 마디부터 템포를 바꿀 수 있습니다.">
      <div class="loop-range${loop.on ? ' on' : ''}" style="left:${px(loop.start)}px;width:${px(loop.end - loop.start)}px"></div>
      ${barNumbersHtml(project, width)}
      ${tempoMarksHtml(project)}
    </div>`;
  };

  /**
   * 키 표시. BPM처럼 늘 지금 키(피치를 조절했으면 옮긴 뒤의 키)를 '8B C major'로 보인다. 피치를 조절한 클립은 보라(.shifted).
   * 키를 모르면 보이지 않고, 모르는데 피치를 조절했으면 '+3반음'처럼 반음만 보인다.
   */
  const keyTagHtml = (clip) => {
    const semitones = pitchOf(clip);
    const key = clipKey(getProject(), clip, library.get(clip.sourceId), semitones);
    if (!key && !semitones) return '';
    const text = key ? `${camelotOf(key.key)} ${keyName(key.key)}` : `${pitchText(semitones)}반음`;
    const from = key ? `원본 ${camelotOf(key.source)} ${keyName(key.source)}(${KEY_FROM[key.from]})` : '원본 키 모름';
    const title = semitones
      ? `${from}에서 피치를 ${pitchText(semitones)}반음 조절했습니다. 길이는 그대로입니다.`
      : `${from}. 오른쪽 클릭해 '피치 조절…'을 고르면 키를 옮기거나 원본 키를 고칠 수 있습니다.`;
    return `<span class="clip-key${semitones ? ' shifted' : ''}" title="${escape(title)}">${escape(text)}</span>`;
  };

  /** 늘인 비율, 지금 템포, 지금 키 표시. 템포가 클립이 놓인 자리의 프로젝트 템포와 같으면 초록, 다르면 주황. 피치를 조절한 키는 보라 */
  const tagsHtml = (clip) => {
    const project = getProject();
    const stretched = Math.abs(clip.ratio - 1) >= 1e-6;
    const ratio = stretched ? `<span class="clip-ratio">${percentText(clip.ratio)}</span>` : '';
    const tempo = clipTempo(project, clip, library.get(clip.sourceId));
    if (!tempo) return ratio + keyTagHtml(clip);
    const title = [
      `원본 ${bpmText(tempo.source)} BPM(${TEMPO_FROM[tempo.from]})`,
      stretched ? `을 ${percentText(clip.ratio)}로 늘여 ${bpmText(tempo.bpm)} BPM` : '',
      `. ${tempoSections(project).length > 1 ? '이 구간의' : '프로젝트'} 템포 ${bpmText(tempo.target)} BPM과 ${tempo.match ? '같습니다' : '다릅니다'}.`,
    ].join('');
    return `${ratio}<span class="clip-bpm${tempo.match ? ' match' : ''}" title="${escape(title)}">${bpmText(tempo.bpm)} BPM</span>${keyTagHtml(clip)}`;
  };

  /** 클립의 소리를 계산하는 동안, 또는 소리를 열거나 계산하지 못했을 때 보이는 글. 못 한 까닭과 할 일은 툴팁으로 보인다. */
  const busyHtml = (clip) => {
    const [busy, failed] = isStretched(clip) ? ['늘이는 중…', '늘이지 못함'] : ['피치 조절하는 중…', '피치 조절 못 함'];
    const failure = library.failure(clip);
    if (!failure) return `<span class="clip-busy">${busy}</span>`;
    return `<span class="clip-busy" title="${escape(failure)}">${library.isUnread(clip) ? '소리를 열지 못함' : failed}</span>`;
  };

  /** 클립 하나. 자리와 길이, 비율과 템포, 키 표시(.clip-tags)는 seat가 채운다. */
  const clipHtml = (clip) => {
    const classes = ['clip'];
    if (actions.isSelected(clip.id)) classes.push('sel');
    if (library.isPending(clip)) classes.push('pending');
    if (library.failure(clip)) classes.push('failed');
    return `<div class="${classes.join(' ')}" data-clip="${escape(clip.id)}">
      <canvas aria-hidden="true"></canvas>
      <span class="clip-name">${escape(clip.name)}</span>
      <svg class="fade-env" aria-hidden="true"></svg>
      <svg class="gain-env" aria-hidden="true"></svg>
      <span class="clip-tags"></span>
      ${busyHtml(clip)}
      <span class="edge l" data-edge="l"></span><span class="edge r" data-edge="r"></span>
      ${gripHtml('fadeIn')}${gripHtml('fadeOut')}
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

  /** 어느 트랙의 줄인지와 트랙 색. 파일에서 읽은 값이라 글자로만 들어가게 한다(project-check.js도 파일을 열 때 모양을 본다). */
  const ownerOf = (track) => `data-track="${escape(track.id)}" style="--c:${escape(track.color)}"`;

  const headHtml = (track, i) => `<div class="thead${trackClass(track)}" ${ownerOf(track)}>
    <span class="tnum">${i + 1}</span>
    <span class="ticon">${icon('wave')}</span>
    <input class="tname" type="text" value="${escape(track.name)}" data-act="rename" aria-label="트랙 ${i + 1} 이름" spellcheck="false">
    <button type="button" class="ph-more" aria-label="트랙 ${i + 1} 편집 줄"></button>
    <div class="msr-row">
      <button type="button" class="msr m" data-act="mute" ${pressed(track.mute)} title="뮤트">M</button>
      <button type="button" class="msr s" data-act="solo" ${pressed(track.solo)} title="솔로">S</button>
      <button type="button" class="msr auto-read" data-act="auto-read-all" ${pressed(readPressed(track))}
        aria-label="트랙 ${i + 1} 오토메이션 읽기(모든 항목)"
        title="오토메이션 읽기: 이 트랙의 모든 항목을 한 번에 켜고 끕니다. 항목별로는 레인의 R을 누릅니다.">R</button>
      <span class="tmeter-wrap">
        <span class="tmeter" aria-hidden="true"><canvas width="60" height="5"></canvas></span>
        <button type="button" class="tpeak" data-act="clear-peak" aria-label="트랙 ${i + 1} 미터 피크" title="${PEAK_TITLE}">-∞</button>
      </span>
    </div>
    <div class="tauto-row">
      <button type="button" class="tauto${hasAuto(track) ? ' has-auto' : ''}" data-act="lanes"
        ${pressed(lanesOpen(track))} aria-label="트랙 ${i + 1} 오토메이션"
        title="오토메이션: 트랙 아래에 오토메이션 레인(Volume, Pan, DJ 효과 그래프)을 펼칩니다.">${icon('envelope')}</button>
      <select class="tedit${gainEdit(track.id) ? ' gain' : ''}" data-act="clip-edit" aria-label="트랙 ${i + 1} 클립 편집 대상"
        title="클립에서 고칠 것. Gain을 고르면 클립마다 게인 그래프가 보입니다.">
        <option value="clips">Clip</option>
        <optgroup label="Clip Automation"><option value="gain"${gainEdit(track.id) ? ' selected' : ''}>Gain</option></optgroup>
      </select>
    </div>
  </div>`;

  const lanesOpen = (track) => view.lanes.includes(track.id);
  // 레인 가운데 하나라도 처음 한 쌍에서 바뀐 그래프가 있으면 오토메이션 단추를 노랗게
  const hasAuto = (track) => lanesOf(track).some((key) => !isDefault(pointsOf(track, key)));
  const gainEdit = (trackId) => view.gainEdit.includes(trackId);
  // 트랙 헤더의 R: 모두 켜짐 true, 일부만 켜짐 mixed, 모두 꺼짐 false
  const readPressed = (track) => ({ on: 'true', mixed: 'mixed', off: 'false' })[readState(track)];

  /** 값 상자 안의 막대 위치. 볼륨과 효과 양은 아래에서 값까지, 팬과 필터는 가운데(C, 끔)에서 값까지 채운다. */
  const valueBar = (key, level) => (CENTERED.has(key)
    ? `bottom:${(Math.min(level, 0.5) * 100).toFixed(1)}%;height:${(Math.abs(level - 0.5) * 100).toFixed(1)}%`
    : `bottom:0;height:${(level * 100).toFixed(1)}%`);

  /**
   * 레인 왼쪽 칸 오른쪽의 값 상자(Cakewalk의 레인 값 표시). 재생선 자리의 실제 값(콘솔 값 + 그래프)을 보여 주기만 한다.
   * 재생하면 그래프를 따라 움직인다(매 화면 drawLaneValues).
   */
  const valueBoxHtml = (track, key) => {
    const spec = LANE_VALUES[key];
    const value = spec.at(track, view.playhead);
    return `<div class="auto-value" role="img" data-k="${key}" aria-label="${spec.name} ${spec.text(value)}"
        title="${valueTitle(key)} 재생하면 그래프를 따라 움직입니다.${paramOf(key).dj ? '' : ' 값은 콘솔과 그래프에서 바꿉니다.'}">
        ${icon('envelope')}
        <span class="auto-value-track"><span class="auto-value-bar" style="${valueBar(key, spec.toLevel(value))}"></span></span>
        <output class="auto-value-text">${spec.text(value)}</output>
      </div>`;
  };

  /**
   * 트랙 아래 오토메이션 레인 하나(항목 key). Cakewalk의 오토메이션 레인 머리처럼 놓는다.
   * 왼쪽 끝 세로 줄: -(레인 빼기), +(레인 더하기). 가운데 윗줄: R(이 항목의 오토메이션 읽기), 초기화.
   * 가운데 아랫줄: 항목 셀렉트. 오른쪽: 값 상자(보기만). 셀렉트에서는 다른 레인에 이미 있는 항목을 고를 수 없다.
   */
  const laneHtml = (track, key, lanes) => {
    const { label, name, scale } = paramOf(key);
    const full = lanes.length >= AUTO_PARAMS.length;
    const option = (param) => `<option value="${param.key}"${param.key === key ? ' selected' : ''}${
      param.key !== key && lanes.includes(param.key) ? ' disabled' : ''}>${param.label}</option>`;
    // 디제잉 효과 항목은 따로 묶어 보인다.
    const options = AUTO_PARAMS.filter((param) => !param.dj).map(option).join('')
      + `<optgroup label="DJ">${DJ_PARAMS.map(option).join('')}</optgroup>`;
    return `<div class="auto-head" ${ownerOf(track)} data-param="${key}">
      <span class="auto-pm">
        <button type="button" data-act="auto-remove" data-param="${key}" ${lanes.length < 2 ? 'disabled' : ''}
          aria-label="${label} 레인 빼기"
          title="${lanes.length < 2 ? '레인은 하나 이상 있어야 합니다.' : `${name} 레인과 그래프를 뺍니다. Ctrl+Z로 되돌릴 수 있습니다.`}">${icon('minus')}</button>
        <button type="button" data-act="auto-add" data-param="${key}" ${full ? 'disabled' : ''}
          aria-label="오토메이션 레인 더하기"
          title="${full ? '모든 항목의 레인이 이미 있습니다.' : '아래에 아직 없는 항목의 레인을 더합니다.'}">${icon('plus')}</button>
      </span>
      <div class="auto-top">
        <button type="button" class="msr auto-read" data-act="auto-read" data-param="${key}" ${pressed(isReading(track, key))}
          title="오토메이션 읽기(이 항목만). 끄면 그래프는 두고 ${readOffText(key)}">R</button>
        <button type="button" class="auto-clear" data-act="auto-clear" data-param="${key}" ${isDefault(pointsOf(track, key)) ? 'disabled' : ''}
          aria-label="${label} 그래프 초기화"
          title="초기화: 그래프를 처음 켰을 때처럼 양 끝의 ${scale.zeroText} 점 한 쌍으로 되돌립니다.">${icon('refresh')}</button>
      </div>
      <select class="auto-param" aria-label="오토메이션 항목" title="이 레인의 항목. 바꾸면 원래 항목의 그래프는 지워집니다.">${options}</select>
      ${valueBoxHtml(track, key)}
    </div>
    <div class="auto-lane${isReading(track, key) ? '' : ' off'}" ${ownerOf(track)} data-param="${key}"><svg class="env" aria-hidden="true"></svg></div>`;
  };

  /** 트랙 아래 오토메이션 레인들 */
  const autoHtml = (track) => {
    const lanes = lanesOf(track);
    return lanes.map((key) => laneHtml(track, key, lanes)).join('');
  };

  /** 왼쪽 위 칸의 트랙 지우기 단추. 고른 트랙을 지우므로 어느 트랙인지 툴팁에 보이고, 고른 트랙이 없으면 끈다. */
  const showRemove = () => {
    const button = sheet.querySelector('.corner [data-act="remove"]');
    const track = getProject().tracks.find(({ id }) => id === view.track);
    button.disabled = !track;
    button.title = track ? `'${track.name}' 트랙 지우기 (Delete)` : '트랙 지우기\n지울 트랙을 먼저 고르세요.';
  };

  let naming = null;   // 이름을 고치는 중이라 다시 그리지 않고 남겨 둔 트랙 헤더
  let frozen = false;  // 다시 그리기를 미루는 중인지(freeze)

  /* 다시 그릴 때 바뀐 것만 고친다. 클립이 수백 개면 모두 새로 만들어 그리는 데 1초 가까이 걸려, 클립을 하나 고를 때마다 화면이 멈춘다.
     - 클립의 요소: 만든 HTML(looks)이 같으면 전에 만든 것을 그대로 쓴다.
     - 자리, 표시, 파형, 그래프: 무엇으로 그렸는지를 적어 두고(once), 같으면 다시 그리지 않는다.
     - 파형과 그래프는 화면 가까이 있는 클립만 그린다(drawNear). 나머지는 화면을 밀어 가까이 왔을 때 그린다. */

  const looks = new WeakMap();      // 클립 요소 → 그 요소를 만든 HTML
  const drawn = new WeakMap();      // 클립 요소 → { 그린 것의 이름: 그릴 때 쓴 값들 }
  const previews = new Map();       // 끌고 있는 클립의 요소 → 끄는 동안의 클립(아직 프로젝트에 넣지 않은 모습). 다시 그리면 비운다.

  /** el의 kind를 parts로 그린다. 지난번에도 같은 값으로 그렸으면 그대로 둔다. */
  const once = (el, kind, parts, draw) => {
    if (!drawn.has(el)) drawn.set(el, {});
    const past = drawn.get(el);
    if (past[kind]?.every((part, i) => part === parts[i])) return;
    past[kind] = parts;
    draw();
  };

  /** 클립 요소를 clip의 자리와 길이로 놓고, 비율과 템포, 키를 적는다. */
  const seat = (el, clip) => {
    once(el, 'spot', [px(clip.start), px(clip.length)], () => {
      el.style.left = `${px(clip.start)}px`;
      el.style.width = `${px(clip.length)}px`;
    });
    const tags = tagsHtml(clip);
    once(el, 'tags', [tags], () => { el.querySelector('.clip-tags').innerHTML = tags; });
  };

  /** 트랙 id → 그 트랙의 줄에 놓을 클립 요소들 */
  const clipRows = (project) => {
    const before = new Map([...sheet.querySelectorAll('.clip')].map((el) => [el.dataset.clip, el]));
    const rows = new Map(project.tracks.map(({ id }) => [id, []]));
    project.clips.forEach((clip) => {
      const row = rows.get(clip.trackId);
      if (!row) return;
      const html = clipHtml(clip);
      let el = before.get(clip.id);
      if (!el || looks.get(el) !== html) {
        el = elementOf(html);
        looks.set(el, html);
      }
      seat(el, clip);
      row.push(el);
    });
    return rows;
  };

  /**
   * 트랙 화면을 새로 만든 것(html)으로 바꾼다. 트랙의 줄은 전에 만든 것을 그대로 쓰고, 그 안을 rows의 클립들로 채운다.
   * 트랙 이름을 고치는 중이면 그 트랙 헤더도 그대로 둔다. 파일을 다 불러왔을 때처럼 사용자가 고르지 않은 때에도 다시 그리는데,
   * 입력 칸을 새로 만들면 적던 글과 커서가 사라진다.
   */
  const refill = (html, rows) => {
    const fresh = document.createElement('template');
    fresh.innerHTML = html;
    const input = document.activeElement;
    naming = input?.matches('.tname') && sheet.contains(input) ? input.closest('.thead') : null;
    const lanes = new Map(trackLanes().map((lane) => [lane.dataset.track, lane]));
    const nodes = [...fresh.content.children].map((node) => {
      const { track } = node.dataset;
      if (naming && naming.dataset.track === track && node.matches('.thead')) return naming;
      if (!rows.has(track) || !node.matches('.lane')) return node;
      const lane = lanes.get(track) ?? node;
      ['class', 'style'].forEach((name) => {
        const value = node.getAttribute(name);
        if (lane.getAttribute(name) !== value) lane.setAttribute(name, value);
      });
      fill(lane, rows.get(track));
      return lane;
    });
    if (!nodes.includes(naming)) naming = null;
    fill(sheet, nodes);
  };

  /** 화면을 지금 프로젝트에 맞춘다. 파형과 클립의 그래프는 아직 그리지 않는다(drawNear). 미뤄 두었으면 false */
  const rebuild = () => {
    if (dragging || frozen) {
      deferred = true;
      return false;
    }
    deferred = false;
    previews.clear();
    // 이미 끝나 사라지던 효과음은 다시 그리지 않는다. 다른 프로젝트로 옮겨 왔을 때 앞 프로젝트의 것이 남지 않게도 한다.
    ghosts.forEach(({ done }, id) => { if (done) ghosts.delete(id); });
    const project = getProject();
    const width = laneWidth(project);
    sheet.style.setProperty('--lane', `${width}px`);
    drawGrid(project, width);

    const tracks = project.tracks.map((track, i) => {
      const lane = `<div class="lane${trackClass(track)}" ${ownerOf(track)}></div>`;
      return headHtml(track, i) + lane + (lanesOpen(track) ? autoHtml(track) : '');
    }).join('');
    // 오토메이션 레인은 트랙 줄보다 낮으므로 줄마다 높이를 정해 준다. 그 아래(트랙 추가 줄)는 기본 높이다.
    sheet.style.gridTemplateRows = ['var(--ruler)', ...project.tracks.flatMap((track) => (
      lanesOpen(track) ? ['var(--row)', ...lanesOf(track).map(() => 'var(--auto-row)')] : ['var(--row)']
    ))].join(' ');

    const { loop } = project;
    refill(`
      <div class="corner">
        <span class="corner-title">트랙 ${project.tracks.length}</span>
        <button type="button" class="cbtn small" data-act="add" title="트랙 추가" aria-label="트랙 추가">${icon('plus')}</button>
        <button type="button" class="cbtn small" data-act="remove" aria-label="고른 트랙 지우기">${icon('trash')}</button>
      </div>
      ${rulerHtml(project, width)}
      ${tracks}
      <div class="thead add-row"><button type="button" class="add-track" data-act="add" aria-label="트랙 추가">${icon('plus')}<span>트랙 추가</span></button></div>
      <div class="lane drop-lane"></div>
      ${loop.on ? `<div class="loop-shade" style="left:${head() + px(loop.start)}px;width:${px(loop.end - loop.start)}px"></div>` : ''}
      ${tempoSections(project).slice(1).map(({ start }) => `<div class="tempo-line" style="left:${head() + px(start)}px"></div>`).join('')}
      <div class="playhead" id="playhead"></div>
    `, clipRows(project));

    drawAutos();
    showRemove();
    drawShots();
    movePlayhead(view.playhead);
    // 새로 만든 헤더의 미터는 비어 있다. 다음 화면까지 두면 콘솔 높이를 끄는 동안 미터 피크가 -∞로 깜빡이므로 바로 채운다.
    drawMeters();
    if (sheet.querySelector('.cut-line')) showCutLine();   // 자른 클립에 남은 선은 지금 마우스 자리로 옮기거나 지운다
    return true;
  };

  const render = () => { if (rebuild()) drawNear(); };

  /** on이면 다시 그리기를 미루고, 아니면 미뤄 둔 것을 그린다. 누르고 있는 단추나 클립이 새것으로 바뀌면 클릭과 끌기가 사라지기 때문이다. */
  const freeze = (on) => {
    frozen = on;
    if (!on && deferred) render();
  };

  /**
   * 끄는 동안 화면이 밀려도(휠) 손이 가리키는 자리는 바뀌므로 run을 부른다. run은 마지막 손 위치로 다시 맞춘다.
   * 그만 듣는 함수를 돌려준다.
   */
  const whileScrolling = (run) => {
    root.addEventListener('scroll', run);
    return () => root.removeEventListener('scroll', run);
  };

  /** 클립들의 파형, 페이드, 게인 그래프를 그린다. 크기를 모두 읽고 나서 그린다. 번갈아 하면 클립마다 화면 배치를 다시 계산한다. */
  const paint = (els) => {
    const sizes = els.map((el) => {
      const canvas = el.querySelector('canvas');
      return {
        box: { width: el.clientWidth, height: el.clientHeight },
        wave: { width: canvas.clientWidth, height: canvas.clientHeight },
        gain: el.querySelector('.gain-env').getBoundingClientRect(),
      };
    });
    els.forEach((el, i) => {
      const clip = previews.get(el) ?? clipOf(getProject(), el.dataset.clip);
      if (clip) drawClip(el, clip, sizes[i]);
    });
  };

  /** 보이는 곳 가까이에 있는 클립만 그린다. 다시 그린 뒤와 화면을 밀 때 부른다. */
  const drawNear = () => {
    const { left, right, top, bottom } = root.getBoundingClientRect();
    const within = (box, room) => box.right > left - room && box.left < right + room && box.bottom > top - room && box.top < bottom + room;
    const near = [];
    const far = [];
    sheet.querySelectorAll('.clip').forEach((el) => {
      const box = el.getBoundingClientRect();
      if (within(box, NEAR)) near.push(el);
      else if (!within(box, FAR)) far.push(el);
    });
    far.forEach((el) => {
      if (!drawn.get(el)?.wave) return;
      drawn.get(el).wave = null;
      el.querySelector('canvas').width = 0;
    });
    paint(near);
  };
  root.addEventListener('scroll', drawNear);

  const drawClip = (el, clip, { box, wave, gain }) => {
    const source = library.get(clip.sourceId);
    const { fadeIn, fadeOut } = fadesOf(clip);
    const fades = [clip.length, fadeIn.length, fadeIn.shape, fadeOut.length, fadeOut.shape];
    const sound = [source?.peaks, clip.offset, clip.ratio, clip.gain, ...fades];
    once(el, 'wave', [...sound, wave.width, wave.height, window.devicePixelRatio], () => {
      // 색을 채운 클립 위에 어두운 파형을 그린다. 클립 게인과 페이드만큼 파형 높이도 바뀐다.
      const level = isFlat(clip.gain) ? null : (t) => CLIP_GAIN.toParam(levelAt(clip.gain, t, CLIP_GAIN));
      const fade = fadeCurve(clip);
      const gainAt = fade ? (t) => (level ? level(t) : 1) * fade(t - clip.offset) : level;
      drawWaveform(el.querySelector('canvas'), clip, source, WAVE_COLOR, gainAt, wave);
    });
    once(el, 'fades', [...fades, box.width, box.height], () => drawFades(el, clip, box));
    const edit = gainEdit(clip.trackId);
    const [from, to] = (edit && selOf('gain', clip.id)) || [];
    once(el, 'gain', [edit, clip.gain, clip.offset, view.pps, gain.width, gain.height, from, to], () => drawGain(el, clip, gain));
  };

  /** 클립의 페이드 선을 그리고, 손잡이를 페이드가 끝나는(시작하는) 자리에 놓는다. 페이드가 없으면 손잡이는 모서리에 있다. */
  const drawFades = (el, clip, { width, height }) => {
    el.querySelector('.fade-env').innerHTML = fadeSvg(clip, width, height);
    el.classList.toggle('fade-tight', width < FADE_ROOM);
    const fades = fadesOf(clip);
    el.querySelectorAll('.fade-grip').forEach((grip) => {
      const side = grip.dataset.fade;
      const reach = (fades[side].length / clip.length) * width;   // 클립 끝에서 페이드가 닿는 데까지(px)
      grip.style[side === 'fadeIn' ? 'left' : 'right'] = `${Math.max(0, reach - FADE_GRIP)}px`;
    });
  };

  /* ---------- 그래프: 트랙 오토메이션(볼륨, 팬, DJ 효과)과 클립 게인 ---------- */

  /** 오토메이션 레인 요소의 트랙 그래프 점 */
  const autoPoints = (lane) => {
    const track = getProject().tracks.find((t) => t.id === lane.dataset.track);
    return track ? pointsOf(track, lane.dataset.param) : [];
  };
  /** 오토메이션 레인 요소의 항목 이름과 눈금 */
  const laneParam = (lane) => paramOf(lane.dataset.param);
  /** 오토메이션 레인 요소가 가리키는 그래프 { kind, id, param } */
  const laneRef = (lane) => ({ kind: 'auto', id: lane.dataset.track, param: lane.dataset.param });

  // 끌어서 고르는 중인 구간. 손을 떼면 view.envSel이 된다.
  let draftSel = null;
  /** 이 그래프(kind, id, 트랙 오토메이션이면 param)에서 고른 구간 [처음, 끝]. 없으면 null */
  const selOf = (kind, id, param = 'volume') => {
    const sel = draftSel || view.envSel;
    const same = sel && sel.kind === kind && sel.id === id && (kind !== 'auto' || (sel.param || 'volume') === param);
    return same ? [sel.from, sel.to] : null;
  };

  /** 다시 그리지 않고 그래프만 새로 그린다(누르는 순간 고른 구간을 풀 때. 다시 그리면 누른 요소가 사라진다). */
  const redrawGraphs = () => {
    drawAutos();
    drawNear();
  };

  const clearEnvSel = () => {
    if (!view.envSel) return;
    view.envSel = null;
    redrawGraphs();
  };

  const laneSize = (lane) => ({ width: lane.clientWidth, height: lane.clientHeight });

  /** 펼친 오토메이션 레인의 그래프를 모두 그린다. 클립처럼 크기를 모두 읽고 나서 그린다. */
  const drawAutos = () => {
    const lanes = [...sheet.querySelectorAll('.auto-lane')];
    const sizes = lanes.map(laneSize);
    lanes.forEach((lane, i) => drawAuto(lane, autoPoints(lane), sizes[i]));
  };

  /** 오토메이션 레인의 그래프를 그린다. points를 주면(끄는 중) 그 점으로 그린다. */
  const drawAuto = (lane, points = autoPoints(lane), { width, height } = laneSize(lane)) => {
    const svg = lane.querySelector('.env');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.innerHTML = envelopeSvg({
      points, scale: laneParam(lane).scale, toX: px, toT: (x) => x / view.pps, width, height, pad: AUTO_PAD,
      sel: selOf('auto', lane.dataset.track, lane.dataset.param),
    });
  };

  /**
   * 클립 게인 그래프를 클립 위에 그린다. 트랙 헤더의 클립 편집 대상이 '게인'인 트랙만 보이고, 그 밖은 숨긴다.
   * (게인은 숨겨도 파형 높이에는 늘 들어가 있다.)
   */
  const drawGain = (el, clip, { width, height }) => {
    const svg = el.querySelector('.gain-env');
    el.classList.toggle('has-gain', !isFlat(clip.gain));
    if (!gainEdit(clip.trackId)) {
      svg.innerHTML = '';
      return;
    }
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.innerHTML = envelopeSvg({
      points: clip.gain,
      scale: CLIP_GAIN,
      toX: (t) => (t - clip.offset) * view.pps,
      toT: (x) => clip.offset + x / view.pps,
      width,
      height,
      pad: GAIN_PAD,
      sel: selOf('gain', clip.id),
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
   * 클립의 게인 그래프를 눌렀는지. 점을 눌렀으면 { index }, 선을 눌렀으면 { index: null }(새 점), 아니면 null.
   * 클립 편집 대상이 '게인'인 트랙의 클립만 본다.
   */
  const gainHit = (el, clientX, clientY) => {
    const clip = clipOf(getProject(), el.dataset.clip);
    if (!clip || !gainEdit(clip.trackId)) return null;
    const rect = el.querySelector('.gain-env').getBoundingClientRect();
    if (clientY < rect.top || clientY > rect.bottom) return null;
    const toX = (t) => (t - clip.offset) * view.pps;
    const index = nodeAt(clip.gain, CLIP_GAIN, rect, GAIN_PAD, toX, clientX, clientY);
    if (index >= 0) return { index };
    const level = levelAt(clip.gain, clip.offset + (clientX - rect.left) / view.pps, CLIP_GAIN);
    return Math.abs(rect.top + yOfLevel(level, rect.height, GAIN_PAD) - clientY) <= LINE_HIT ? { index: null } : null;
  };

  // 그래프 위에 있거나 점, 페이드를 끄는 동안 그 값을 보여 주는 작은 표. 클립 게인은 빨강(gain), 페이드는 흰색(fade), 트랙 오토메이션은 노랑
  let tip = null;
  const showTip = (clientX, clientY, text, look = '') => {
    if (!tip) {
      tip = document.createElement('div');
      tip.setAttribute('role', 'tooltip');
      document.body.append(tip);
    }
    tip.hidden = false;
    tip.className = `env-tip ${look}`;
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
   * 점은 앞뒤 점을 넘어가지 못한다. 손을 떼면 save로 한 번에 저장하고(실행 취소 한 번), 끊기면 원래 그래프로 되돌린다.
   */
  const dragPoint = (event, spec, index) => {
    const { scale, svg, pad, holder } = spec;
    const points = (spec.points || []).map((p) => ({ ...p }));
    const dbOf = (clientY) => {
      const { top, height } = svg.getBoundingClientRect();   // 끄는 동안 화면이 위아래로 밀릴 수 있어 그때그때 잰다
      return scale.toValue(levelOfY(clientY - top, height, pad));
    };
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
      points[i] = { ...points[i], t: clamp(timeOf(ev), lo, hi), db: dbOf(ev.clientY) };   // 구간 모양은 그대로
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
    const look = scale === CLIP_GAIN ? 'gain' : '';
    showTip(event.clientX, event.clientY, scale.text(points[i].db), look);

    let last = event;
    const onMove = (ev) => {
      last = ev;
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_START) return;
      moved = true;
      place(ev);
      spec.draw(points);
      showTip(ev.clientX, ev.clientY, scale.text(points[i].db), look);
    };
    const stopScroll = whileScrolling(() => { if (moved) onMove(last); });

    const onUp = (ev) => {
      stopScroll();
      holder.removeEventListener('pointermove', onMove);
      holder.removeEventListener('pointerup', onUp);
      holder.removeEventListener('pointercancel', onUp);
      dropDrag = () => {};
      dragging = false;
      hideTip();
      if (ev.type === 'pointercancel') render();
      else if (added || moved) spec.save(points);
      else if (deferred) render();
    };

    holder.addEventListener('pointermove', onMove);
    holder.addEventListener('pointerup', onUp);
    holder.addEventListener('pointercancel', onUp);
    dropDrag = () => onUp({ type: 'pointercancel' });
  };

  const freeKey = (ev) => ev.altKey || held.alt;

  /**
   * 그래프 위를 좌우로 끌어 시간 구간을 고른다(Cakewalk의 구간 고르기). 끌지 않고 떼면 onClick을 부른다.
   * spec: { holder(누른 요소), ref: { kind, id }, toT(clientX), range: [처음, 끝], snapT(t, event), redraw(), onClick() }
   */
  const dragRange = (event, spec) => {
    const { holder } = spec;
    const startX = event.clientX;
    const pick = (ev) => clamp(spec.snapT(spec.toT(ev.clientX), ev), spec.range[0], spec.range[1]);
    const from = pick(event);
    holder.setPointerCapture(event.pointerId);
    dragging = true;
    hideTip();

    let last = event;
    const onMove = (ev) => {
      last = ev;
      if (!draftSel && Math.abs(ev.clientX - startX) < DRAG_START) return;
      const to = pick(ev);
      draftSel = { ...spec.ref, from: Math.min(from, to), to: Math.max(from, to) };
      spec.redraw();
    };
    const stopScroll = whileScrolling(() => { if (draftSel) onMove(last); });

    const onUp = (ev) => {
      stopScroll();
      holder.removeEventListener('pointermove', onMove);
      holder.removeEventListener('pointerup', onUp);
      holder.removeEventListener('pointercancel', onUp);
      dropDrag = () => {};
      dragging = false;
      const sel = draftSel;
      draftSel = null;
      if (ev.type === 'pointercancel') render();
      else if (sel && sel.to - sel.from > SAME_TIME) actions.setEnvSelection(sel);
      else if (sel) {
        spec.redraw();
        if (deferred) render();
      } else spec.onClick();
    };

    holder.addEventListener('pointermove', onMove);
    holder.addEventListener('pointerup', onUp);
    holder.addEventListener('pointercancel', onUp);
    dropDrag = () => onUp({ type: 'pointercancel' });
  };

  /**
   * 오토메이션 레인을 눌렀다. 점이면 끌고, 선 가까이면 새 점을 하나 만들어 끈다.
   * 선에서 먼 빈 곳은 좌우로 끌면 구간을 고르고, 끌지 않고 떼면 그 자리에 점을 하나 만든다.
   */
  const editAutomation = (event, lane) => {
    const trackId = lane.dataset.track;
    const { key, scale } = laneParam(lane);
    const svg = lane.querySelector('.env');
    const points = autoPoints(lane);
    const rect = svg.getBoundingClientRect();
    const index = nodeAt(points, scale, rect, AUTO_PAD, px, event.clientX, event.clientY);
    const snapT = (t, ev) => (freeKey(ev) ? t : snapTime(getProject(), t));
    const lineY = rect.top + yOfLevel(levelAt(points, Math.max(0, timeAt(event.clientX)), scale), rect.height, AUTO_PAD);
    if (index < 0 && Math.abs(lineY - event.clientY) > TIP_HIT) {
      const t = Math.max(0, snapT(timeAt(event.clientX), event));
      const db = scale.toValue(levelOfY(event.clientY - rect.top, rect.height, AUTO_PAD));
      dragRange(event, {
        holder: lane,
        ref: laneRef(lane),
        toT: (clientX) => timeAt(clientX),
        range: [0, Infinity],
        snapT,
        redraw: () => drawAuto(lane),
        onClick: () => {
          if (points.some((p) => Math.abs(p.t - t) < SAME_TIME)) return;
          actions.setAutomation(trackId, [...points, { t, db }].sort((a, b) => a.t - b.t), key);
        },
      });
      return;
    }
    dragPoint(event, {
      points,
      scale,
      svg,
      pad: AUTO_PAD,
      holder: lane,
      toT: (clientX) => timeAt(clientX),
      range: [0, Infinity],
      snapT,
      draw: (next) => drawAuto(lane, next),
      save: (next) => actions.setAutomation(trackId, next, key),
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
      draw: (next) => {   // 끄는 동안 파형도 함께 바뀐다
        previews.set(el, { ...clip, gain: [...next] });   // 끄는 동안 같은 배열을 고쳐 쓰므로, 베껴 두어야 바뀐 것을 안다(once)
        paint([el]);
      },
      save: (next) => actions.setClipGain(clip.id, next),
    }, index);
  };

  /**
   * 게인 그래프를 켠 클립의 파형 칸(이름 줄 아래)에서 선과 점이 아닌 곳을 눌렀다.
   * 좌우로 끌면 게인 구간을 고르고, 끌지 않고 떼면 클립을 고른다. 클립을 옮기려면 이름 줄을 끈다.
   */
  const selectGainRange = (event, el) => {
    const clip = clipOf(getProject(), el.dataset.clip);
    const toClip = (time) => time - clip.start + clip.offset;
    dragRange(event, {
      holder: el,
      ref: { kind: 'gain', id: clip.id },
      toT: (clientX) => toClip(timeAt(clientX)),
      range: [clip.offset, clip.offset + clip.length],
      snapT: (t, ev) => (freeKey(ev) ? t : toClip(snapTime(getProject(), t + clip.start - clip.offset))),
      redraw: () => paint([el]),
      onClick: () => {
        if (view.selected !== clip.id || view.selection.length !== 1) actions.select(clip.id);
        else if (deferred) render();
      },
    });
  };

  /** 게인 그래프를 켠 클립에서 이름 줄 아래(파형 칸)를 눌렀는지 */
  const onGainBody = (el, clientY) => {
    const clip = clipOf(getProject(), el.dataset.clip);
    return Boolean(clip && gainEdit(clip.trackId) && clientY >= el.querySelector('.gain-env').getBoundingClientRect().top);
  };

  /** 그래프 점을 더블클릭하면 지운다. 지웠으면 true */
  const deletePoint = (event) => {
    const lane = event.target.closest('.auto-lane');
    if (lane) {
      const points = autoPoints(lane);
      const { key, scale } = laneParam(lane);
      const i = nodeAt(points, scale, lane.querySelector('.env').getBoundingClientRect(), AUTO_PAD, px, event.clientX, event.clientY);
      if (i >= 0) actions.setAutomation(lane.dataset.track, points.filter((_, k) => k !== i), key);
      return true;
    }
    const el = event.target.closest('.clip');
    const hit = el && gainHit(el, event.clientX, event.clientY);
    if (hit?.index == null) return false;
    const clip = clipOf(getProject(), el.dataset.clip);
    actions.setClipGain(clip.id, clip.gain.filter((_, k) => k !== hit.index));
    return true;
  };

  /* ---------- 레인 값 상자 ---------- */

  /**
   * 값 상자들에 time(재생선) 자리의 실제 값을 보인다(막대, 글, 화면 읽기 이름). 매 화면마다 부르고, 글이 바뀐 상자만 고친다.
   * 콘솔 값을 바꾸거나 그래프를 고쳐도 다음 화면에 따라간다.
   */
  const drawLaneValues = (time) => {
    const project = getProject();
    sheet.querySelectorAll('.auto-head[data-track]').forEach((headEl) => {
      const track = project.tracks.find((t) => t.id === headEl.dataset.track);
      const box = headEl.querySelector('.auto-value');
      if (!track || !box) return;
      const spec = LANE_VALUES[box.dataset.k];
      const value = spec.at(track, time);
      const text = spec.text(value);
      const out = box.querySelector('.auto-value-text');
      if (out.textContent === text && box.dataset.level === String(spec.toLevel(value))) return;
      box.dataset.level = String(spec.toLevel(value));
      box.querySelector('.auto-value-bar').setAttribute('style', valueBar(box.dataset.k, spec.toLevel(value)));
      out.textContent = text;
      box.setAttribute('aria-label', `${spec.name} ${text}`);
    });
  };

  /* ---------- 트랙 순서 바꾸기 ---------- */

  /** 트랙마다 그 줄의 요소(헤더와 트랙 줄, 펼친 오토메이션 레인), 첫 트랙에서 잰 위쪽 끝, 레인까지 더한 높이 */
  const trackBlocks = () => {
    const rows = [...sheet.children].filter((el) => el.dataset.track);
    let top = 0;
    return getProject().tracks.map(({ id }) => {
      const els = rows.filter((el) => el.dataset.track === id);
      const height = els.filter((el) => el.matches('.thead, .auto-head')).reduce((sum, el) => sum + el.offsetHeight, 0);
      const block = { els, top, height };
      top += height;
      return block;
    });
  };

  /**
   * 트랙 헤더를 위아래로 끌어 트랙 순서를 바꾼다. 손을 떼면 옮긴다(실행 취소 한 번).
   * 끄는 동안 트랙들을 놓았을 때의 순서로 미리 보인다. 끄는 트랙은 놓일 자리에 파란 점선으로 들어가 있고, 지나친 트랙은 비켜선다.
   * 손을 따라오는 것은 헤더 바로 오른쪽의 이름표다. 인스펙터 세로 단추 줄(insp-order.js)과 같은 방식이다.
   * 트랙 번호는 자리 번호라 위에서부터 1, 2, 3 그대로이고, 이름, 색, 클립, 오토메이션, 콘솔 칸이 트랙과 함께 옮겨진다.
   */
  const dragTrack = (event, headEl) => {
    const id = headEl.dataset.track;
    const from = getProject().tracks.findIndex((track) => track.id === id);
    const yOf = (clientY) => clientY - sheet.getBoundingClientRect().top;   // 스크롤해도 맞는 시트 안 자리
    const startY = event.clientY;
    const grabbed = yOf(startY);
    let pointerY = startY;
    let blocks = null;   // 끌기 시작할 때의 트랙들
    let slots = [];      // 끄는 트랙을 0, 1, 2…번째에 놓았을 때 그 트랙의 위쪽 끝
    let tag = null;
    let to = from;
    headEl.setPointerCapture(event.pointerId);
    // 누른 때부터 다시 그리기를 미룬다. 트랙 이름을 고치다가 바로 끌면 이름이 바뀌며 다시 그리는데, 그때 잡은 헤더가 사라지면 안 된다.
    dragging = true;

    /** 끄는 트랙을 at번째에 놓았을 때의 모습으로 모든 트랙을 옮겨 보인다. 처음 자리(from)를 주면 원래대로다. */
    const preview = (at) => {
      const order = blocks.filter((block, i) => i !== from);
      order.splice(at, 0, blocks[from]);
      let top = 0;
      order.forEach((block, i) => {
        const shift = top - block.top;
        block.els.forEach((el) => { el.style.transform = shift ? `translateY(${shift}px)` : ''; });
        block.els[0].querySelector('.tnum').textContent = i + 1;
        top += block.height;
      });
    };

    const start = () => {
      blocks = trackBlocks();
      const others = blocks.filter((block, i) => i !== from);
      slots = blocks.map((block, at) => others.slice(0, at).reduce((sum, { height }) => sum + height, 0));
      const { els } = blocks[from];
      els.forEach((el) => el.classList.add('track-dragging'));
      els.slice(-2).forEach((el) => el.classList.add('track-end'));   // 점선 상자의 아래쪽 끝이 되는 줄
      sheet.classList.add('track-moving');
      tag = document.createElement('div');
      tag.className = 'drag-tag';
      tag.setAttribute('aria-hidden', 'true');
      tag.style.setProperty('--c', getProject().tracks[from].color);
      tag.innerHTML = icon('wave');
      tag.append(getProject().tracks[from].name || `트랙 ${from + 1}`);
      sheet.append(tag);
    };

    const update = () => {
      const y = yOf(pointerY);
      // 끄는 트랙을 손이 움직인 만큼 옮겼을 때 가장 가까운 자리
      const far = slots.map((slot) => Math.abs(slot - (blocks[from].top + y - grabbed)));
      const next = far.indexOf(Math.min(...far));
      if (next !== to) preview(next);
      to = next;
      // 이름표는 트랙이 있는 곳과 보이는 곳을 벗어나지 않는다. 가로로 스크롤해도 헤더 옆에 있다.
      const ruler = sheet.querySelector('.corner').offsetHeight;
      const last = blocks[blocks.length - 1];
      const bottom = Math.min(ruler + last.top + last.height, root.scrollTop + root.clientHeight);
      tag.style.top = `${clamp(y - tag.offsetHeight / 2, root.scrollTop + ruler, bottom - tag.offsetHeight)}px`;
      tag.style.left = `${root.scrollLeft + head() + 8}px`;
    };

    const onMove = (ev) => {
      pointerY = ev.clientY;
      if (!tag && Math.abs(pointerY - startY) < DRAG_START) return;
      if (!tag) start();
      update();
    };
    // 끄는 채로 휠을 굴리면 손은 그대로여도 가리키는 트랙이 바뀐다.
    const onScroll = () => { if (tag) update(); };

    const onEnd = (ev) => {
      headEl.removeEventListener('pointermove', onMove);
      headEl.removeEventListener('pointerup', onEnd);
      headEl.removeEventListener('pointercancel', onEnd);
      root.removeEventListener('scroll', onScroll);
      dropDrag = () => {};
      dragging = false;
      if (!tag) {
        if (deferred) render();
        return;
      }
      tag.remove();
      sheet.classList.remove('track-moving');
      blocks[from].els.forEach((el) => el.classList.remove('track-dragging', 'track-end'));
      preview(from);
      if (ev.type === 'pointerup' && to !== from) actions.moveTrack(id, to);   // 끊겼으면(pointercancel) 제자리에 둔다
      else if (deferred) render();
    };

    headEl.addEventListener('pointermove', onMove);
    headEl.addEventListener('pointerup', onEnd);
    headEl.addEventListener('pointercancel', onEnd);
    root.addEventListener('scroll', onScroll);
    dropDrag = () => onEnd({ type: 'pointercancel' });
  };

  /* ---------- 그래프 오른쪽 클릭 메뉴와 값 입력 ---------- */

  /**
   * (clientX, clientY)에 있는 그래프. 오토메이션 레인은 어디든, 클립은 게인 선이나 점 위일 때만.
   * { ref: { kind, id, param? }, label?, points, scale, index(점 번호, 점이 아니면 -1), t(그 자리의 그래프 시간), rect, pad, toX, gain, save(points) }
   */
  const envTarget = (target, clientX, clientY, { body = false } = {}) => {
    const lane = target.closest('.auto-lane');
    if (lane) {
      const trackId = lane.dataset.track;
      const points = autoPoints(lane);
      const { key, label, scale } = laneParam(lane);
      const rect = lane.querySelector('.env').getBoundingClientRect();
      return {
        ref: laneRef(lane), label,
        points, scale, rect, pad: AUTO_PAD, toX: px, gain: false,
        index: nodeAt(points, scale, rect, AUTO_PAD, px, clientX, clientY),
        t: Math.max(0, timeAt(clientX)),
        save: (next) => actions.setAutomation(trackId, next, key),
      };
    }
    const el = target.closest('.clip');
    // body: 게인 그래프를 켠 클립이면 선 밖의 파형 칸도 그래프로 본다(오른쪽 클릭 메뉴).
    // 끝 자르기 손잡이 위에서는 점(처음 한 쌍이 클립 양 끝에 있다)만 그래프로 본다.
    const found = el && gainHit(el, clientX, clientY);
    const hit = target.closest('.edge')
      ? (found?.index != null ? found : null)
      : found || (el && body && onGainBody(el, clientY) && { index: null });
    if (!hit) return null;
    const clip = clipOf(getProject(), el.dataset.clip);
    const rect = el.querySelector('.gain-env').getBoundingClientRect();
    const toX = (t) => (t - clip.offset) * view.pps;
    return {
      ref: { kind: 'gain', id: clip.id },
      points: clip.gain, scale: CLIP_GAIN, rect, pad: GAIN_PAD, toX, gain: true,
      index: hit.index ?? -1,
      t: clip.offset + (clientX - rect.left) / view.pps,
      save: (next) => actions.setClipGain(clip.id, next),
    };
  };

  const menuItem = (act, label, { disabled = false, checked, title } = {}) => {
    const role = checked === undefined ? 'menuitem' : 'menuitemradio';
    return `<button type="button" role="${role}" data-act="${act}"${checked === undefined ? '' : ` aria-checked="${checked}"`}${
      disabled ? ' disabled' : ''}${title ? ` title="${title}"` : ''}><span>${label}</span></button>`;
  };

  /** 그래프를 오른쪽 클릭했을 때 띄우는 메뉴(Cakewalk의 엔벨로프 메뉴 참고) */
  const openEnvMenu = (env, x, y) => {
    const { points, index } = env;
    const onNode = index >= 0;
    // 구간 모양을 바꿀 구간: 점 위면 그 점에서 다음 점까지, 선 위면 그 자리가 든 구간
    const seg = onNode ? (index < points.length - 1 ? index : -1) : segmentAt(points, env.t);
    const shapeTitle = seg < 0 ? '점 두 개 사이에서 고를 수 있습니다.' : '이 구간(앞 점에서 다음 점까지)을 잇는 모양';
    // 이 그래프에서 끌어 고른 구간이 있으면 복사와 지우기를, 복사한 그래프가 있으면 이 자리에 붙여넣기를 쓸 수 있다.
    const picked = Boolean(selOf(env.ref.kind, env.ref.id, env.ref.param));
    const html = [
      menuItem('copy', '고른 구간 복사', { disabled: !picked, title: picked ? '' : '그래프의 빈 곳을 좌우로 끌어 구간을 먼저 고르세요.' }),
      menuItem('paste', '여기에 붙여넣기', { disabled: !view.envClipboard, title: view.envClipboard ? '' : '그래프 구간을 먼저 복사하세요.' }),
      menuItem('delete-range', '고른 구간의 점 지우기', { disabled: !picked }),
      '<hr role="separator">',
      onNode ? '' : menuItem('add', '여기에 점 더하기'),
      onNode ? menuItem('value', '값 입력…') : '',
      onNode ? menuItem('reset', `점 초기화 (${env.scale.zeroText})`) : '',
      onNode ? menuItem('delete', '점 지우기') : '',
      '<hr role="separator">',
      ...Object.entries(SHAPES).map(([key, name]) => menuItem(`shape-${key}`, name, {
        checked: seg >= 0 && (points[seg].shape || 'linear') === key,
        disabled: seg < 0,
        title: shapeTitle,
      })),
      '<hr role="separator">',
      menuItem('clear', '모든 점 지우기', { disabled: !points.length }),
    ].join('');
    const change = (fn) => env.save(points.map((p, i) => (i === (onNode ? index : seg) ? fn({ ...p }) : p)));
    actions.customMenu(html, x, y, env.gain ? '클립 게인 그래프 메뉴' : `${env.label} 오토메이션 메뉴`, (act) => {
      if (act === 'copy') actions.copyEnvelope();
      else if (act === 'paste') actions.pasteEnvelope(env.ref, Math.max(0, env.t));
      else if (act === 'delete-range') actions.deleteEnvSelection();
      else if (act === 'add') {
        if (points.some((p) => Math.abs(p.t - env.t) < SAME_TIME)) return;
        const point = { t: env.t, db: dbAt(points, env.t, env.scale) };
        env.save([...points, point].sort((a, b) => a.t - b.t));
      } else if (act === 'value') editValue(env);
      else if (act === 'reset') change((p) => ({ ...p, db: 0 }));
      else if (act === 'delete') env.save(points.filter((_, i) => i !== index));
      else if (act === 'clear') env.save([]);
      else if (act.startsWith('shape-')) {
        const shape = act.slice(6);
        change((p) => {
          if (shape === 'linear') delete p.shape;
          else p.shape = shape;
          return p;
        });
      }
    });
  };

  /**
   * (clientX, clientY)에 있는 클립의 페이드 { id, side }. 손잡이나 페이드 선 위일 때만이고, 없으면 null.
   * 게인 그래프를 켠 클립의 파형 칸은 그래프 메뉴가 맡으므로 손잡이만 본다.
   */
  const fadeTarget = (target, clientX, clientY) => {
    const el = target.closest('.clip');
    const clip = el && clipOf(getProject(), el.dataset.clip);
    if (!clip) return null;
    const grip = target.closest('.fade-grip');
    if (grip) return { id: clip.id, side: grip.dataset.fade };
    const curve = fadeCurve(clip);
    if (!curve || onGainBody(el, clientY)) return null;
    const rect = el.getBoundingClientRect();
    const t = ((clientX - rect.left) / rect.width) * clip.length;
    const { fadeIn, fadeOut } = fadesOf(clip);
    const side = (t < fadeIn.length && 'fadeIn') || (t > clip.length - fadeOut.length && 'fadeOut');
    if (!side) return null;
    // 선이 가파를수록 위아래로 재면 멀어 보이므로, 좌우로 조금 옮긴 자리의 높이까지 함께 본다.
    const slack = (FADE_HIT / rect.width) * clip.length;
    const ys = [t - slack, t, t + slack].map((time) => rect.top + (1 - curve(clamp(time, 0, clip.length))) * rect.height);
    return clientY >= Math.min(...ys) - FADE_HIT && clientY <= Math.max(...ys) + FADE_HIT ? { id: clip.id, side } : null;
  };

  /** 페이드 손잡이나 선을 오른쪽 클릭했을 때 띄우는 메뉴: 곡선 고르기, 지우기 */
  const openFadeMenu = ({ id, side }, x, y) => {
    const fade = fadesOf(clipOf(getProject(), id))[side];
    const html = [
      ...Object.entries(FADE_SHAPES).map(([key, name]) => menuItem(`shape-${key}`, name, { checked: fade.shape === key })),
      '<hr role="separator">',
      menuItem('remove', `${FADES[side]} 지우기`, { disabled: !fade.length }),
    ].join('');
    actions.customMenu(html, x, y, `${FADES[side]} 메뉴`, (act) => {
      actions.setFade(id, side, act === 'remove' ? { length: 0 } : { shape: act.slice(6) });
    });
  };

  // 점 값을 글로 넣는 작은 입력칸. 점 옆에 띄우고 Enter나 다른 곳을 누르면 넣고, Esc는 그만둔다.
  let valueInput = null;
  const editValue = (env) => {
    const { points, index, scale } = env;
    const point = points[index];
    valueInput?.remove();
    const input = document.createElement('input');
    valueInput = input;
    input.type = 'text';
    input.inputMode = 'decimal';
    input.className = `env-input${env.gain ? ' gain' : ''}`;
    input.setAttribute('aria-label', `점 값. ${scale.hint}`);
    input.title = scale.hint;
    input.value = scale.editText(point.db);
    const x = env.rect.left + env.toX(point.t);
    const y = env.rect.top + yOfLevel(scale.toLevel(point.db), env.rect.height, env.pad);
    input.style.left = `${Math.min(window.innerWidth - 90, x + 10)}px`;
    input.style.top = `${Math.max(4, y - 12)}px`;
    document.body.append(input);
    hideTip();
    let done = false;
    const finish = (apply) => {
      if (done) return;
      const db = scale.parse(input.value);
      if (apply && db === null) {
        input.setAttribute('aria-invalid', 'true');
        input.select();
        return;
      }
      done = true;
      input.remove();
      if (valueInput === input) valueInput = null;
      if (!apply) return;
      const value = scale.fit(db);
      env.save(points.map((p, i) => (i === index ? { ...p, db: value } : p)));
    };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();   // 재생(Space) 같은 전역 단축키로 가지 않게
      if (event.key === 'Enter') finish(true);
      else if (event.key === 'Escape') finish(false);
    });
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
    // 다른 곳을 누르면 넣는다. 읽을 수 없는 글이면 그만둔다.
    input.addEventListener('blur', () => finish(scale.parse(input.value) !== null));
    input.focus();
    input.select();
  };

  const movePlayhead = (time) => {
    const head = sheet.querySelector('#playhead');
    if (head) head.style.transform = `translateX(${px(time)}px)`;
  };

  /** 재생선이 화면 끝에 다가가면 오른쪽을 넓힌다. */
  const extend = (time) => {
    if (px(time) > parseFloat(sheet.style.getPropertyValue('--lane')) - 200) render();
  };

  let seenLeft = 0;     // follow가 마지막으로 본 가로 스크롤 자리. 그사이 달라졌으면 사용자가 화면을 민 것이다.
  let astray = false;   // 사용자가 재생선이 없는 곳으로 화면을 밀어 두고 보는 중인지

  /**
   * 재생선이 화면 밖으로 나가면 따라간다. 매 화면마다 부른다.
   * 사용자가 화면을 밀어 다른 곳을 보고 있으면 재생선이 다시 보일 때까지 따라가지 않는다. 바로 되돌려 놓으면 재생하는 동안 다른 곳을 볼 수 없다.
   * 클립이나 그래프를 끄는 동안에도 따라가지 않는다. 놓을 자리가 손 밑에서 밀려난다.
   */
  const follow = (time) => {
    if (dragging) return;
    const x = px(time);
    const visible = root.clientWidth - head();
    const out = x < root.scrollLeft || x > root.scrollLeft + visible - 40;
    if (!out) astray = false;
    else if (root.scrollLeft !== seenLeft) astray = true;
    else if (!astray) root.scrollLeft = Math.max(0, x - 40);
    seenLeft = root.scrollLeft;
  };

  /** 다른 곳을 보고 있었어도 다음 follow부터 다시 따라가게 한다(재생을 시작하거나 재생선을 옮겼을 때). */
  const catchUp = () => {
    astray = false;
    seenLeft = root.scrollLeft;
  };

  /* ---------- 나고 있는 효과음 (퍼포먼스의 패드) ---------- */

  // 누른 효과음이 어디서부터 얼마나 길게 나는지, 소리가 나는 동안만 클립 모양으로 보인다.
  // 보여 주기만 하는 것이라 프로젝트에 넣지 않는다. 고르거나 끌 수 없고, 저장, 실행 취소, 내보내기에도 들어가지 않는다.
  // 자리는 녹화할 때 클립이 놓이는 'DJ 효과음' 트랙이다. 그 트랙이 아직 없으면 생길 자리(맨 아래)에 줄을 잠깐 둔다.
  // 그 줄이 스크롤에 가려 있으면 소리가 나는 동안 화면 위나 아래 끝에 붙어 보인다(CSS의 .shot-row).

  /** 효과음 id → { shot(setShots가 받은 것), slot(겹친 것끼리 나눈 칸, 위에서부터 0), el, done(끝나서 사라지는 중) } */
  const ghosts = new Map();

  /** 효과음을 그릴 줄. 트랙을 끄는 중이라 아직 다시 그리지 못했으면 null */
  const shotLane = () => {
    const { tracks } = getProject();
    const track = tracks.find(({ djPads }) => djPads);
    if (track) return sheet.querySelector(`.lane[data-track="${track.id}"]`);
    if (!sheet.querySelector('.shot-lane')) {
      sheet.querySelector('.add-row').insertAdjacentHTML('beforebegin', `
        <div class="thead shot-head" style="--c:${TRACK_COLORS[tracks.length % TRACK_COLORS.length]}">
          <span class="tnum">${tracks.length + 1}</span><span class="ticon">${icon('wave')}</span><span class="tname">${PAD_TRACK_NAME}</span>
        </div><div class="lane shot-lane"></div>`);
    }
    return sheet.querySelector('.shot-lane');
  };

  /** 효과음들을 줄에 놓는다. 다시 그릴 때와 효과음이 바뀔 때 부른다. */
  const drawShots = () => {
    if (!ghosts.size) {
      sheet.querySelectorAll('.shot-head, .shot-lane').forEach((el) => el.remove());
      sheet.querySelectorAll('.shot-row').forEach((el) => el.classList.remove('shot-row'));
      return;
    }
    const lane = shotLane();
    if (!lane) return;
    [lane, lane.previousElementSibling].forEach((el) => el.classList.add('shot-row'));
    lane.style.setProperty('--slots', Math.max(...[...ghosts.values()].map(({ slot }) => slot)) + 1);
    ghosts.forEach(({ shot, slot, el }) => {
      if (el.parentElement !== lane) lane.append(el);
      el.style.left = `${px(shot.start)}px`;
      el.style.width = `${px(shot.length)}px`;
      el.style.setProperty('--slot', slot);
      drawWaveform(el.querySelector('canvas'), { offset: 0, length: shot.length, ratio: 1 }, shot.source, WAVE_COLOR, () => shot.gain);
    });
    fillShots();
  };

  /** 난 만큼 왼쪽부터 밝게 채운다. 매 화면마다 부른다. */
  const fillShots = () => ghosts.forEach(({ shot, el, done }) => {
    if (!done) el.style.setProperty('--p', Math.min(1, shot.elapsed() / shot.length).toFixed(4));
  });

  /** 새 효과음이 들어갈 칸. 시간이 겹치는 것이 있으면 줄을 나눠 쓰고, 이미 끝나 사라지는 중인 것은 치운다. */
  const slotFor = ({ start, length }) => {
    const taken = new Set();
    ghosts.forEach(({ shot, slot, el, done }, id) => {
      if (shot.start >= start + length || shot.start + shot.length <= start) return;
      if (done) {
        el.remove();
        ghosts.delete(id);
      } else taken.add(slot);
    });
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    return slot;
  };

  const createShot = ({ name, length, color }) => {
    const el = document.createElement('div');
    el.className = 'shot-clip';
    el.setAttribute('aria-hidden', 'true');   // 무엇이 나는지는 패드가 알린다
    el.style.setProperty('--pc', color);
    el.innerHTML = `<span class="shot-fill"></span><canvas></canvas><span class="shot-name">${escape(name)} <b>${length.toFixed(1)}초</b></span>`;
    return el;
  };

  /**
   * 나고 있는 효과음을 알린다. 목록에서 빠진 것은 잠깐 더 보이다가 사라진다.
   * shots: [{ id, name, start(누른 자리), length(초), color, source({ peaks, perPeak }), gain(배율), elapsed(): 지금까지 난 시간(초) }]
   */
  const setShots = (shots) => {
    ghosts.forEach((ghost, id) => {
      if (ghost.done || shots.some((shot) => shot.id === id)) return;
      fillShots();
      ghost.done = true;
      ghost.el.classList.add('done');
      setTimeout(() => {
        ghosts.delete(id);
        ghost.el.remove();
        drawShots();
      }, SHOT_LINGER);
    });
    const added = shots.filter(({ id }) => !ghosts.has(id));
    added.forEach((shot) => ghosts.set(shot.id, { shot, slot: slotFor(shot), el: createShot(shot), done: false }));
    drawShots();
    added.forEach(({ start, length }) => {
      extend(start + length);
      catchUp();
      follow(start);   // 멈춘 채 다른 곳을 보고 있었으면 누른 자리가 보이게 옮긴다
    });
  };

  /* ---------- 클립 끌기 ---------- */

  const trackLanes = () => [...sheet.querySelectorAll('.lane[data-track]')];

  /** 그 높이에 있는 트랙의 줄. 펼친 오토메이션 레인 위면 그 레인의 트랙이다. */
  const laneAt = (clientY) => {
    const lanes = trackLanes();
    return lanes.filter((lane) => lane.getBoundingClientRect().top <= clientY).pop() ?? lanes[0];
  };

  /** 끄는 동안의 모습을 보인다. pairs: [클립 요소, 끄는 동안의 클립]들 */
  const place = (pairs) => {
    pairs.forEach(([el, clip]) => {
      previews.set(el, clip);
      seat(el, clip);
    });
    paint(pairs.map(([el]) => el));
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

  /**
   * 고른 클립들의 페이드(side)를 함께 바꾼다. 누른 클립의 페이드 끝을 dx초 옮기고, 나머지도 같은 길이로 맞춘다(Cakewalk처럼).
   * 스냅은 페이드 끝을 박에 붙인다. 박보다 클립 끝이 가까우면 클립 끝에 붙어, 끝까지 되돌리면 페이드가 없어진다.
   */
  const fadeGroup = (group, clip, side, dx, snap) => {
    const edge = side === 'fadeIn' ? clip.start : clipEnd(clip);
    const way = side === 'fadeIn' ? 1 : -1;
    const time = edge + way * fadesOf(clip)[side].length + dx;
    const beat = snap(time);
    const length = Math.abs(time - edge) < Math.abs(time - beat) ? 0 : Math.max(0, way * (beat - edge));
    return group.map((c) => ({ clip: withFade(c, side, { length }) }));
  };

  const dragClip = (event, el, mode) => {
    const project = getProject();
    const clip = clipOf(project, el.dataset.clip);
    const source = library.get(clip.sourceId);
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeft = root.scrollLeft;
    // 함께 바꿀 클립들과 그 화면 요소. 옮기기와 페이드는 고른 클립 모두, 끝 자르기와 스트레치는 누른 클립만 바꾼다.
    const fade = Boolean(FADES[mode]);
    const group = mode === 'move' || fade ? actions.dragGroup(clip.id) : [clip];
    const els = new Map(group.map((c) => [c.id, sheet.querySelector(`.clip[data-clip="${c.id}"]`)]));
    let draft = clip;
    let drafts = null;
    let moved = false;

    el.setPointerCapture(event.pointerId);
    dragging = true;
    els.forEach((clipEl) => clipEl.classList.add('dragging', `drag-${mode}`));
    if (mode === 'stretch') root.classList.add('stretching');

    let last = event;
    const onMove = (ev) => {
      last = ev;
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_START) return;
      moved = true;
      const dx = (ev.clientX - startX + root.scrollLeft - startLeft) / view.pps;   // 끄는 동안 화면이 밀린 만큼도 옮긴 것이다
      const snap = (time) => (ev.altKey ? time : snapTime(project, time));

      if (mode === 'move') {
        drafts = moveGroup(group, clip, dx, ev.clientY, snap);
        const rises = drafts.map(({ from, to }) => to.offsetTop - from.offsetTop);   // 여기서도 읽기를 먼저 모두 한다
        drafts.forEach(({ clip: next }, i) => { els.get(next.id).style.transform = `translateY(${rises[i]}px)`; });
        place(drafts.map(({ clip: next }) => [els.get(next.id), next]));
        return;
      }
      if (fade) {
        drafts = fadeGroup(group, clip, mode, dx, snap);
        place(drafts.map(({ clip: next }) => [els.get(next.id), next]));
        const mine = drafts.find((d) => d.clip.id === clip.id).clip;
        showTip(ev.clientX, ev.clientY, `${FADES[mode]} ${fadesOf(mine)[mode].length.toFixed(2)}초`, 'fade');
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
      place([[el, draft]]);
    };
    const stopScroll = whileScrolling(() => { if (moved) onMove(last); });

    const onUp = (ev) => {
      stopScroll();
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      dropDrag = () => {};
      els.forEach((clipEl) => {
        clipEl.classList.remove('dragging', `drag-${mode}`);
        clipEl.style.transform = '';
      });
      root.classList.remove('stretching');
      dragging = false;
      hideTip();
      if (ev.type === 'pointercancel') {   // 끊겼으면 끌기 전 모습으로 되돌린다
        render();
        return;
      }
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
    dropDrag = () => onUp({ type: 'pointercancel' });
  };

  /* ---------- 눈금자 끌기: 재생 위치와 반복 구간 ---------- */

  const dragRuler = (event, ruler) => {
    const project = getProject();
    const startX = event.clientX;
    const from = seekTimeAt(startX, event.altKey);
    const range = ruler.querySelector('.loop-range');
    let loop = null;

    ruler.setPointerCapture(event.pointerId);
    dragging = true;   // 끄는 사이 키 감지나 늘이기가 끝나 다시 그리면, 잡고 있던 눈금자가 사라져 끌던 것이 없어진다.

    let last = event;
    const onMove = (ev) => {
      last = ev;
      if (!loop && Math.abs(ev.clientX - startX) < DRAG_START) return;
      const snap = (time) => (ev.altKey ? time : snapTime(project, time));
      const a = snap(from);
      const b = snap(Math.max(0, timeAt(ev.clientX)));
      loop = { on: true, start: Math.min(a, b), end: Math.max(a, b) };
      range.classList.add('on');
      range.style.left = `${px(loop.start)}px`;
      range.style.width = `${px(loop.end - loop.start)}px`;
    };
    const stopScroll = whileScrolling(() => { if (loop) onMove(last); });

    const onUp = (ev) => {
      stopScroll();
      ruler.removeEventListener('pointermove', onMove);
      ruler.removeEventListener('pointerup', onUp);
      ruler.removeEventListener('pointercancel', onUp);
      dropDrag = () => {};
      dragging = false;
      if (ev.type === 'pointercancel') render();   // 끊겼으면 원래 반복 구간으로 되돌린다
      else if (loop && loop.end - loop.start > 0.05) actions.setLoop(loop);
      else {
        actions.seek(from);
        if (loop || deferred) render();   // 너무 짧게 끌었을 때도 되돌린다
      }
    };

    ruler.addEventListener('pointermove', onMove);
    ruler.addEventListener('pointerup', onUp);
    ruler.addEventListener('pointercancel', onUp);
    dropDrag = () => onUp({ type: 'pointercancel' });
  };

  /* ---------- 트랙 고르기 ---------- */

  /** 고른 트랙을 바꾼다. null이면 푼다. 다시 그리지 않고 표시만 바꾼다. */
  const setTrack = (id) => {
    if (view.track === id) return;
    view.track = id;
    sheet.querySelectorAll('.thead[data-track], .lane[data-track]').forEach((el) => {
      el.classList.toggle('tsel', el.dataset.track === id);
    });
    showRemove();
  };

  /** 트랙을 고른다. 누른 곳이 트랙이 아니면(id 없음) 그대로 둔다. */
  const selectTrack = (id) => { if (id) setTrack(id); };

  /**
   * 트랙 화면 밖(퍼포먼스의 트랙 고르기)에서 트랙을 고른다. 스크롤에 가려져 있으면 보이는 데까지만 위아래로 옮긴다.
   * floor는 트랙 화면 위에 겹쳐 뜬 콘솔의 윗변이다(화면 위에서부터 px). 그 아래는 가려진 것으로 본다.
   */
  const pickTrack = (id, floor = Infinity) => {
    selectTrack(id);
    const head = sheet.querySelector(`.thead[data-track="${id}"]`);
    if (!head) return;
    const row = head.getBoundingClientRect();
    const top = root.getBoundingClientRect().top + root.clientTop;
    const ruler = sheet.querySelector('.ruler').offsetHeight;   // 눈금자는 위에 붙어 있어 그 아래부터 보인다
    const above = row.top - top - ruler;
    const below = row.bottom - Math.min(top + root.clientHeight, floor);
    if (above < 0) root.scrollTop += above;
    else if (below > 0) root.scrollTop += Math.min(below, above);
  };

  /** 클립이 화면 오른쪽 밖으로 가려졌으면 앞부분이 보이게 화면을 민다(눕힌 폰에서 편집 판이 오른쪽에 섰을 때). */
  const revealClip = (id) => {
    const el = sheet.querySelector(`.clip[data-clip="${id}"]`);
    if (!el) return;
    const { left, width } = el.getBoundingClientRect();
    const hidden = left + Math.min(width, REVEAL) - root.getBoundingClientRect().right;
    if (hidden > 0) root.scrollLeft += hidden;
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
    showEnvHover(event);
  });

  /**
   * 그래프 위에 오면 그 자리의 값을 툴팁으로 보이고, 게인 선이나 점 위면 커서를 바꿔 누를 수 있다는 것을 알린다.
   * 점 위면 그 점의 값, 선 위면 선의 값이다.
   */
  const showEnvHover = (event) => {
    sheet.querySelectorAll('.gain-hot, .node-hot').forEach((el) => el.classList.remove('gain-hot', 'node-hot'));
    if (dragging) return;
    const env = !held.alt && envTarget(event.target, event.clientX, event.clientY);
    if (!env) {
      hideTip();
      return;
    }
    const { points, scale, index } = env;
    const onNode = index >= 0;
    if (!onNode && !env.gain) {
      // 오토메이션 레인은 어디를 눌러도 점이 생기므로, 툴팁은 선 가까이에서만 보인다.
      const lineY = env.rect.top + yOfLevel(levelAt(points, env.t, scale), env.rect.height, env.pad);
      if (Math.abs(lineY - event.clientY) > TIP_HIT) {
        hideTip();
        return;
      }
    }
    const holder = env.gain ? event.target.closest('.clip') : event.target.closest('.auto-lane');
    if (onNode) holder.classList.add('node-hot');
    else if (env.gain) holder.classList.add('gain-hot');
    showTip(event.clientX, event.clientY, scale.text(onNode ? points[index].db : dbAt(points, env.t, scale)), env.gain ? 'gain' : '');
  };

  sheet.addEventListener('pointerleave', () => {
    pointer = null;
    showCutLine();
    hideTip();
  });

  /* ---------- 입력 연결 ---------- */

  const deselect = () => {
    if (view.selection.length) actions.select(null);
  };

  /** 트랙 바깥의 빈 곳을 눌렀을 때: 고른 트랙, 클립, 그래프 구간을 모두 푼다. */
  const deselectAll = () => {
    setTrack(null);
    if (view.selection.length || view.envSel) actions.select(null);
  };

  /** 클립 바깥(트랙 줄, 트랙 헤더, 트랙 아래 빈 곳)을 눌렀을 때 */
  const pressEmpty = (event) => {
    // 고른 클립을 놓는다. 트랙 줄이면 그 트랙은 고른 채로 두고, 트랙 바깥(트랙 아래 빈 곳, 맨 위 '트랙 N' 칸)이면 트랙도 푼다.
    if (event.target.closest('[data-track]')) deselect();
    else deselectAll();
    // 트랙 줄뿐 아니라 트랙 아래 빈 곳(시트 바탕)을 눌러도 그 자리로 옮긴다. 왼쪽 헤더 칸 아래는 빼고.
    const onEmpty = event.target === sheet && timeAt(event.clientX) >= 0;
    if (event.target.closest('.lane') || onEmpty) actions.seek(seekTimeAt(event.clientX, event.altKey));
  };

  /* ---------- 손가락과 펜 ---------- */

  // 펜도 손가락처럼 화면을 미는 데 쓴다. 브라우저의 touch-action도 둘을 나누지 않는다.
  const byFinger = (event) => event.pointerType !== 'mouse';

  // 트랙 화면에 닿아 있는 손가락들. 퍼포먼스의 터치 패드처럼 다른 곳을 누르고 있는 손가락은 세지 않는다.
  const fingers = new Set();
  root.addEventListener('pointerdown', ({ pointerType, pointerId, isPrimary }) => {
    if (pointerType !== 'touch') return;
    if (isPrimary) fingers.clear();   // 화면에 처음 닿은 손가락이다. 떼는 것을 놓친 손가락이 남아 있으면 지운다.
    fingers.add(pointerId);
  }, true);
  ['pointerup', 'pointercancel'].forEach((type) => {
    window.addEventListener(type, ({ pointerId }) => fingers.delete(pointerId), true);
  });

  /** 제 할 일이 따로 있는 것. 폰의 트랙 머리를 덮는 단추(.ph-more)는 트랙 머리를 누른 것으로 본다. */
  const CONTROLS = 'button:not(.ph-more), input, select';

  /** 손가락이 거의 움직이지 않고 떨어지면 run을 부른다. 화면을 밀기 시작했거나(pointercancel) 다른 손가락이 닿으면 부르지 않는다. */
  const onTap = ({ pointerId, clientX, clientY }, run) => {
    const types = ['pointerup', 'pointercancel', 'pointerdown'];
    const end = (ev) => {
      const same = ev.pointerId === pointerId;
      if (same === (ev.type === 'pointerdown')) return;   // 이 손가락의 떼기와 끊김, 다른 손가락의 누르기만 본다
      types.forEach((type) => window.removeEventListener(type, end, true));
      if (ev.type === 'pointerup' && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) < TAP_SLOP) run();
    };
    types.forEach((type) => window.addEventListener(type, end, true));
  };

  /** 톡 누른 곳의 트랙과 클립을 고른다. 클립이 아니면 재생선을 옮긴다. */
  const tap = (event) => {
    const { target } = event;
    const again = view.track === target.closest('[data-track]')?.dataset.track;
    selectTrack(target.closest('[data-track]')?.dataset.track);
    if (target.closest(CONTROLS)) return;
    clearEnvSel();
    const el = target.closest('.clip');
    if (el) actions.select(el.dataset.clip);
    else pressEmpty(event);
    if (isPhone()) actions.tapHead(Boolean(target.closest('.thead[data-track]')), again);
  };

  /** 트랙 화면에 닿아 있는 터치들. 다시 그려 사라진 요소를 누르고 있는 것도 여기에 닿은 것이다. */
  const touchesHere = ({ touches }) => [...touches].filter(({ target }) => root.contains(target) || !target.isConnected);

  /** 두 손가락 사이가 벌어진 만큼 확대하고 좁아진 만큼 축소한다. 두 손가락의 가운데에 있던 시간이 제자리에 남는다. */
  const pinch = (touches) => {
    const spread = ([a, b]) => Math.max(PINCH_MIN, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
    const middle = ([a, b]) => (a.clientX + b.clientX) / 2;
    // 확대하면 화면을 다시 그려 손가락 밑의 요소가 사라진다. 사라진 요소의 터치는 위로 올라오지 않으므로, 처음 닿은 요소에 직접 건다.
    const targets = new Set(touches.map(({ target }) => target));
    let before = spread(touches);
    let now = before;
    let at = middle(touches);
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (now !== before) actions.zoom(now / before, at);
      before = now;
    };
    const onMove = (ev) => {
      const moved = touchesHere(ev);
      if (moved.length < 2) return;
      if (ev.cancelable) ev.preventDefault();
      now = spread(moved);
      at = middle(moved);
      if (!frame) frame = requestAnimationFrame(apply);   // 다시 그리기는 화면이 바뀔 때 한 번만
    };
    const listen = (method) => targets.forEach((el) => {
      el[method]('touchmove', onMove, { passive: false });
      el[method]('touchend', onEnd);
      el[method]('touchcancel', onEnd);
    });
    function onEnd() {
      listen('removeEventListener');
      cancelAnimationFrame(frame);
      apply();
    }
    listen('addEventListener');
  };

  root.addEventListener('touchstart', (event) => {
    const touches = touchesHere(event);
    if (touches.length !== 2) return;
    if (event.cancelable) event.preventDefault();
    dropDrag();
    pinch(touches);
  }, { passive: false });

  sheet.addEventListener('pointerdown', (event) => {
    // 두 번째 손가락은 확대하려는 것이라, 누른 것으로 치지 않는다.
    if (event.button !== 0 || fingers.size > 1) return;
    // 손가락은 화면을 밀려고 댄 것일 수 있으므로 뗄 때까지 기다린다. 눈금자, 오토메이션 레인, 이미 고른 클립만 바로 끈다(playground.css의 touch-action과 맞춘다).
    if (byFinger(event) && !event.target.closest('.ruler, .auto-lane, .clip.sel')) {
      onTap(event, () => tap(event));
      return;
    }
    // 트랙 헤더(버튼과 이름 칸 포함)나 트랙 줄, 클립을 누르면 그 트랙을 고른다.
    const again = view.track === event.target.closest('[data-track]')?.dataset.track;
    selectTrack(event.target.closest('[data-track]')?.dataset.track);
    if (event.target.closest(CONTROLS)) return;
    // 좁은 창에서 마우스로 트랙 헤더를 눌러도 편집 줄을 연다. 누른 채 끌면 아래에서 순서를 바꾼다.
    if (isPhone()) {
      const onHead = Boolean(event.target.closest('.thead[data-track]'));
      onTap(event, () => actions.tapHead(onHead, again));
    }
    const ruler = event.target.closest('.ruler');
    if (ruler) {
      // 눈금자로 재생선을 옮겨도 그래프에서 고른 구간은 그대로 둔다(복사한 뒤 붙일 자리를 정할 때).
      dragRuler(event, ruler);
      return;
    }
    // 그 밖을 누르면 그래프에서 고른 구간을 푼다. 새로 끌면 다시 고른다.
    clearEnvSel();
    // 트랙 헤더의 빈 곳(번호, 아이콘, 사이)을 위아래로 끌면 트랙 순서를 바꾼다.
    const trackHead = event.target.closest('.thead[data-track]');
    if (trackHead) {
      deselect();
      // 고른 클립을 놓으면 화면을 다시 그려 누른 헤더가 새것으로 바뀐다. 사라진 헤더로는 끌 수 없으므로 지금 있는 헤더를 넘긴다.
      dragTrack(event, sheet.querySelector(`.thead[data-track="${trackHead.dataset.track}"]`));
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
      const fade = event.target.closest('.fade-grip')?.dataset.fade;
      const selected = actions.isSelected(el.dataset.clip);
      if (cutKey(event)) {
        actions.splitClip(el.dataset.clip, cutTimeAt(el, event.clientX));
        return;
      }
      // 게인 그래프의 처음 한 쌍은 클립 양 끝에 있어 끝 자르기 손잡이와 겹친다. 점을 바로 누르면 점을 끈다.
      const node = edge && !multiKey(event) && !stretchKeys(event) ? gainHit(el, event.clientX, event.clientY) : null;
      if (node && node.index !== null) editGain(event, el, node.index);
      else if (edge === 'r' && (stretchKeys(event) || stretchTool) && selected) dragClip(event, el, 'stretch');
      else if (multiKey(event)) actions.toggleSelect(el.dataset.clip);
      else if (fade) dragClip(event, el, fade);
      else if (edge) dragClip(event, el, edge === 'l' ? 'trim-start' : 'trim-end');
      else {
        // 게인 그래프를 켠 클립: 선이나 점을 누르면 그래프를 고치고, 파형 칸의 빈 곳은 구간 고르기,
        // 이름 줄은 클립 옮기기. 게인 그래프가 꺼진 클립은 어디를 끌어도 옮긴다.
        const hit = gainHit(el, event.clientX, event.clientY);
        if (hit) editGain(event, el, hit.index);
        else if (onGainBody(el, event.clientY)) selectGainRange(event, el);
        else dragClip(event, el, 'move');
      }
      return;
    }
    pressEmpty(event);
  });

  // 트랙이 적어 시트가 화면 아래까지 닿지 않으면 그 밑은 바깥 상자(root)다. 여기를 눌러도 그 자리로 옮긴다.
  // 왼쪽 헤더 칸 아래는 고른 것만 푼다. 스크롤바를 누른 것은 화면을 옮기려는 것이라 고른 것도 그대로 둔다.
  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || fingers.size > 1 || event.target !== root || onScrollbar(root, event)) return;
    const press = () => {
      deselectAll();
      if (timeAt(event.clientX) >= 0) actions.seek(seekTimeAt(event.clientX, event.altKey));
    };
    if (byFinger(event)) onTap(event, press);
    else press();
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
    // 눈금자: 가장 가까운 마디(템포 표시 위면 그 마디)의 템포 메뉴
    if (target.closest('.ruler')) {
      const mark = target.closest('.tempo-mark');
      actions.tempoMenu(mark ? Number(mark.dataset.bar) : nearestBar(getProject(), timeAt(x)), x, y);
      return;
    }
    const trackSide = target.closest('.thead, .corner, .auto-head')
      || (!target.closest('.lane, .auto-lane') && timeAt(x) < 0);
    selectTrack(target.closest('[data-track]')?.dataset.track);
    // 그래프(오토메이션 레인, 클립 게인 선과 점) 위면 그래프 메뉴를 띄운다.
    const env = !trackSide && envTarget(target, x, y, { body: true });
    if (env) {
      hideTip();
      openEnvMenu(env, x, y);
      return;
    }
    const fade = !trackSide && fadeTarget(target, x, y);
    const clip = target.closest('.clip');
    if (clip && !actions.isSelected(clip.dataset.clip)) actions.select(clip.dataset.clip);
    // 페이드 손잡이나 선 위면 곡선을 고르는 메뉴, 클립의 그 밖의 곳이면 편집 메뉴
    if (fade) openFadeMenu(fade, x, y);
    else actions.contextMenu(trackSide ? 'track' : 'edit', x, y);
  });

  sheet.addEventListener('dblclick', (event) => {
    // Alt를 누른 채 빠르게 두 번 자르면 더블클릭이 되는데, 이때 고른 클립이 바뀌지 않게 한다.
    // Ctrl이나 Shift를 누른 채 빠르게 두 번 눌러 여러 개를 고를 때도 고른 것을 그대로 둔다.
    if (event.altKey || multiKey(event)) return;
    // 그래프 점은 지운다. 오토메이션 레인의 빈 곳을 더블클릭한 것도 여기서 끝낸다.
    if (deletePoint(event)) return;
    // 페이드 손잡이를 더블클릭하면 그 페이드를 지운다. 페이드가 없으면 클립을 더블클릭한 것과 같다.
    // 누르는 동안 클립이 마우스를 붙잡아(setPointerCapture) 이벤트가 클립으로 들어오므로, 마우스 자리에 있는 것을 다시 찾는다.
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const fade = under?.closest('.fade-grip') && fadeTarget(under, event.clientX, event.clientY);
    if (fade && fadesOf(clipOf(getProject(), fade.id))[fade.side].length) {
      actions.setFade(fade.id, fade.side, { length: 0 });
      return;
    }
    const el = event.target.closest('.clip');
    if (el) {
      // 클립 하나만 고르고, 인스펙터를 열어 그 클립의 위치, 길이, 늘이기를 보인다.
      actions.select(el.dataset.clip);
      actions.openClipInspector();
    } else if (event.target.closest('.lane')) actions.select(null);
  });

  sheet.addEventListener('click', (event) => {
    // 키보드로 누른 폰의 트랙 머리(detail이 0). 손가락과 마우스는 위의 pointerdown에서 이미 했다.
    const more = event.detail === 0 && event.target.closest('.ph-more');
    if (more) {
      const { track } = more.closest('[data-track]').dataset;
      const again = view.track === track;
      selectTrack(track);
      actions.tapHead(true, again);
      return;
    }
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const trackId = button.closest('[data-track]')?.dataset.track;
    const act = button.dataset.act;
    if (act === 'add') actions.addTrack();
    else if (act === 'tempo') actions.editTempo(Number(button.dataset.bar));
    else if (act === 'remove') actions.removeTrack(view.track);
    else if (act === 'lanes') actions.toggleLanes(trackId);
    else if (act === 'auto-clear') actions.resetAutomation(trackId, button.dataset.param);
    else if (act === 'auto-add') actions.addLane(trackId, button.dataset.param);
    else if (act === 'auto-remove') actions.removeLane(trackId, button.dataset.param);
    else if (act === 'auto-read') actions.toggleAutoRead(trackId, button.dataset.param);
    else if (act === 'auto-read-all') actions.toggleAllAutoRead(trackId);
    else if (act === 'clear-peak') actions.clearPeak(trackId);
    else actions.toggleTrack(trackId, act);
  });

  sheet.addEventListener('change', (event) => {
    if (event.target.matches('.auto-param')) {
      const headEl = event.target.closest('.auto-head');
      actions.changeLaneParam(headEl.dataset.track, headEl.dataset.param, event.target.value);
    }
    if (event.target.dataset.act === 'clip-edit') {
      actions.setClipEdit(event.target.closest('[data-track]').dataset.track, event.target.value);
    }
    if (event.target.dataset.act === 'rename') {
      actions.renameTrack(event.target.closest('.thead').dataset.track, event.target.value);
    }
  });

  sheet.addEventListener('keydown', (event) => {
    if (event.target.dataset.act === 'rename' && event.key === 'Enter') event.target.blur();
  });

  // 이름을 바꾸지 않고 나왔으면 남겨 두었던 헤더를 여기서 다시 그린다(바꿨으면 위 change가 이미 다시 그렸다).
  // 다른 트랙의 이름 칸으로 바로 옮겨 갔으면 이번에는 그 칸을 남기도록, 포커스가 옮겨 간 뒤에 그린다.
  sheet.addEventListener('focusout', () => { if (naming) setTimeout(render); });

  // Ctrl+휠로 확대, 축소한다. 터치패드에서 두 손가락을 벌리고 오므리는 것도 Ctrl을 누른 휠로 들어오는데, 한 번에 조금씩 아주 여러 번 온다.
  // 그래서 굴린 만큼만 바꾸고(마우스 휠 한 칸은 늘 25%), 다시 그리기는 화면이 바뀔 때 한 번만 한다.
  let wheelZoom = 1;
  let wheelAt = 0;
  root.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (dragging) return;   // 끄는 중에 배율이 바뀌면 끌던 자리가 어긋난다
    if (wheelZoom === 1) {
      requestAnimationFrame(() => {
        const factor = wheelZoom;
        wheelZoom = 1;
        actions.zoom(factor, wheelAt);
      });
    }
    const amount = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * WHEEL_LINE;
    wheelZoom *= clamp(Math.exp(-amount / 100), 0.8, 1.25);
    wheelAt = event.clientX;
  }, { passive: false });

  /** 고른 클립의 오른쪽 끝을 스트레치 모양으로 보일지: Ctrl과 Shift를 함께 누르고 있거나, 폰의 편집 판에서 늘이기를 열어 두었을 때 */
  const showStretch = () => root.classList.toggle('stretch-mode', stretchTool || (held.ctrl && held.shift));
  const setStretchTool = (on) => {
    stretchTool = on;
    showStretch();
  };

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
    showStretch();
    root.classList.toggle('cut-mode', held.alt);
    showCutLine();
  };
  window.addEventListener('keydown', trackKeys);
  window.addEventListener('keyup', trackKeys);
  window.addEventListener('blur', () => {
    held.ctrl = false;
    held.shift = false;
    held.alt = false;
    showStretch();
    root.classList.remove('cut-mode');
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
    const ready = rebuild();
    root.scrollLeft = Math.max(0, time * view.pps - offset);
    if (ready) drawNear();   // 자리를 맞춘 뒤에 그린다. 먼저 그리면 맞추기 전에 보이던 클립까지 그린다.
    if (clientX === null) seenLeft = root.scrollLeft;   // 키보드로 확대한 것은 화면을 민 것이 아니므로 재생선을 계속 따라간다
  };

  /** 트랙 헤더의 가로 미터와 미터 피크. 값은 콘솔이 모은 것(levelOf)을 그대로 쓴다. 매 화면마다, 그리고 다시 그린 뒤 바로 부른다. */
  const drawMeters = () => {
    sheet.querySelectorAll('.thead[data-track]').forEach((row) => {
      const state = levelOf(row.dataset.track);
      drawLevelBar(row.querySelector('.tmeter canvas'), state);
      const out = row.querySelector('.tpeak');
      const text = formatDb(state ? state.max : -Infinity);
      if (out.textContent !== text) out.textContent = text;
      out.classList.toggle('over', Boolean(state?.over));
    });
  };

  /** 화면 오른쪽 끝의 시간(초). 트랙 오토메이션 그래프를 켤 때 처음 점 한 쌍의 끝을 정한다. */
  const visibleEnd = () => (root.scrollLeft + root.clientWidth - head()) / view.pps;

  return {
    render, freeze, pickTrack, revealClip, deselectAll, movePlayhead, follow, catchUp, extend, zoomAround, visibleEnd,
    drawMeters, drawLaneValues, setShots, fillShots, setStretchTool,
  };
};
