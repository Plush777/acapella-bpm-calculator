// 플레이그라운드 시작점. 프로젝트 상태를 들고, 도구 모음, 트랙 화면, 콘솔, 소리 엔진을 이어 붙인다.

import { hydrate } from '../core/state.js';
import { load } from '../features/storage.js';
import { byId, on } from '../views/dom.js';
import { createArranger, onScrollbar, percentText } from './arranger.js';
import { createConsole, drawLevelBar } from './console.js';
import { createEngine } from './engine.js';
import { createLibrary } from './library.js';
import {
  barsBeats, clamp, clipEnd, clipOf, clock, createClip, createProject, createTrack, FADES, fadesOf, formatDb, formatText, isPlain, isStretched, maxFade,
  MAX_PITCH, MAX_RATIO, MIN_PITCH, MIN_RATIO, newId, pitchOf, pitchText, projectEnd, snapTime, splitClip, stretchClip, trackOf,
  transposeClip, withFade,
} from './project.js';
import { bpmText, clipTempo, MAX_BPM, MIN_BPM, TEMPO_FROM } from './tempo.js';
import { nearestBar, sectionAt, tempoSections, withoutTempo, withTempo } from './tempo-map.js';
import { createRetimer } from './tempo-move.js';
import { createTempoChange } from './tempo-change.js';
import { coherenceOf, modeKey, modeOf, STRETCH_MODES } from './stretch-modes.js';
import {
  clearSaves, deleteSave, download, EXTENSION, getCurrentSave, getSave, listSaves, migrateLegacy, moveSave, packProject, putSave, readProject,
  renameSave, safeName, setCurrentSave, unpackProject,
} from './project-file.js';
import { createMenubar } from './menubar.js';
import { createContextMenu } from './context-menu.js';
import {
  AUTO_PARAMS, CLIP_GAIN, copyRange, dbText, defaultPair, isDefault, joinRanges, lanesOf, paramOf, pasteRange, pointsOf, readMap,
  readState, removeRange,
} from './envelope.js';
import { createSaves, sizeText, timeText } from './saves.js';
import { createTabs } from './tabs.js';
import { createTooltip } from './tooltip.js';
import { createAsk } from './ask.js';
import { createNewProject } from './new-project.js';
import { createTranspose } from './transpose.js';
import { changePlugin, createPlugin, PLUGIN_TYPES, pluginOf, PLUGINS } from './plugins.js';
import { createPluginWindow } from './plugin-window.js';
import { camelotOf, clipKey, KEY_FROM, keyName } from './key.js';
import {
  cloudEnabled, cloudMessage, confirmUser, deleteAccount, deleteCloud, downloadCloud, findCloud, listCloud, prepareSignIn, signIn, signOut, uploadCloud,
  watchUser,
} from './cloud.js';
import {
  forgetAllSynced, isTooBig, markSynced, onlyHere, onlyInCloud, sameName,
} from './cloud-sync.js';
import { createZip } from './zip.js';
import { attachSplitter } from './splitter.js';
import { createPhone, isPhone } from './phone.js';
import { createPhoneSeek } from './phone-seek.js';
import { createInspectorOrder } from './insp-order.js';
import { missingFile } from './missing-file.js';
import { encodeMp3, MP3_KBPS } from './mp3.js';
import { encodeWav } from './wav.js';
import { countFolders, createSamples, forgetFolder } from './samples.js';
import { clearPads, countPads, createDj, playPadOf } from './dj.js';
import { clearSongs, countSongs } from './dj-songs.js';
import { playControlOf } from './dj-play.js';
import { knobKeyOf } from './dj-deck.js';
import { isApp, LATEST_RELEASE, SITE } from './platform.js';
import { createSoloPlay } from '../features/solo-play.js';
import { createHiddenClock } from './hidden-clock.js';

const AUDIO_FILE = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|webm|aif|aiff)$/i;
const HISTORY_LIMIT = 100;
const MIN_PPS = 4;
const MAX_PPS = 800;

/* ---------- 상태 ---------- */

// 계산기에 넣어 둔 반주 BPM을 새 프로젝트의 처음 템포로 쓴다.
const calculator = hydrate(load());

const library = createLibrary({
  onFail: (clip, reason) => toast(`'${clip.name}' 클립${isStretched(clip) ? '을 늘이지' : '의 피치를 조절하지'} 못했습니다. ${reason}`, 6000),
  inUse: () => clipsInUse(),
});
let project = createProject(calculator.bpm.bi);
const view = {
  pps: 60,              // 1초를 몇 픽셀로 그릴지
  selection: [],        // 고른 클립들의 id. Ctrl이나 Shift를 누른 채 누르면 여러 개를 고른다.
  selected: null,       // 그중 마지막에 고른 클립. 하나만 골랐을 때 인스펙터에 보인다.
  track: null,          // 고른 트랙. 붙여넣기는 이 트랙에 한다.
  djTrack: null,        // 퍼포먼스가 효과를 걸 트랙. 위의 고른 트랙과 따로다(dj-timeline.js의 track).
  lanes: [],            // 오토메이션 레인을 펼친 트랙 id들(트랙 헤더의 오토메이션 단추)
  gainEdit: [],         // 클립 편집 대상을 '게인'으로 고른 트랙 id들. 이 트랙의 클립에만 게인 그래프가 보인다.
  clipboard: null,      // 복사한 클립들(배열)
  envSel: null,         // 그래프에서 끌어 고른 구간 { kind: 'auto'(트랙 오토메이션) | 'gain'(클립 게인), id: 트랙이나 클립 id, param?: 'volume' | 'pan' | DJ 효과 항목(auto일 때, 없으면 volume), from, to }
  envClipboard: null,   // 복사한 그래프 구간(envelope.js의 copyRange 값). 다른 트랙, 다른 탭에도 붙여 넣는다.
  copied: null,         // 마지막에 복사한 것: 'clips' 또는 'env'. Ctrl+V는 이것을 붙여 넣는다.
  playhead: 0,          // 재생선 위치(초)
  playFrom: 0,          // 정지하면 돌아갈 위치
  dirty: false,
  saveId: null,         // 저장 목록에서 지금 프로젝트가 들어 있는 칸(처음 저장하는 중이면 들어갈 칸). 아직 저장하지 않았으면 null
  savedAt: null,        // 그 칸에서 이 탭이 마지막으로 열거나 저장한 버전(저장한 시각). 칸에 다른 버전이 들어 있으면 다른 창에서 고친 것이다(writeTab).
  savedName: null,      // 그때 칸의 이름. 저장한 시각은 같고 이름만 다르면 다른 창에서 이름만 바꾼 것이다(followName).
  exporting: null,      // 파일로 내보내는 중인 프로젝트. 탭과 상관없이 한 번에 하나만 내보낸다.
};
const history = { past: [], future: [] };
let mixBase = null;     // 페이더나 노브를 끄는 동안 실행 취소용으로 붙잡아 둔 처음 상태

const getProject = () => project;

const engine = createEngine({ getProject, library });

/* ---------- 알림 ---------- */

// 확인 창. 브라우저 기본 confirm 대신 플레이그라운드 모양으로 묻는다(ask.js).
const asker = createAsk(byId('ask'));
const { ask } = asker;
/** 폰 화면에는 키보드가 없으므로 안내의 단축키를 단추 이름으로 바꿔 적는다. */
const keyless = (text) => (isPhone()
  ? text.replaceAll('Ctrl+Z로', '실행 취소로').replaceAll('Ctrl+V를', '붙여넣기를').replaceAll('단축키나 노브를', '노브를')
  : text);
const confirmAsk = (title, message, options) => asker.confirm(title, keyless(message), options);

// 새 프로젝트 창(new-project.js)
const newProjectDialog = createNewProject(byId('new-project'));

// 요소의 title을 기본 툴팁 대신 DAW 모양의 툴팁으로 보인다(tooltip.js).
createTooltip();

// 피치 조절 창(transpose.js)
const transposeDialog = createTranspose(byId('transpose'));

// 템포 바꾸기 창(tempo-change.js)
const tempoDialog = createTempoChange(byId('tempo-change'));

let toastTimer = 0;
let toastBusy = false;   // '불러오는 중…'처럼 일이 끝날 때까지 길게(20초 이상) 띄운 알림인지

/**
 * 대화상자가 열려 있으면 알림을 그 위에 올린다. 대화상자는 맨 위 층에 뜨므로 z-index로는 넘지 못해, 창이 낮으면 알림이 대화상자 밑에 깔려 보이지 않는다.
 * 툴팁(tooltip.js)처럼 popover로 올린다. popover가 없는 옛 브라우저에서는 그대로 둔다.
 */
const raiseToast = (el) => {
  if (!el.showPopover) return;
  el.removeAttribute('popover');   // 떠 있던 알림은 그 뒤에 연 대화상자보다 아래라서 내렸다가 다시 올린다
  if (!document.querySelector('dialog:modal')) return;
  el.setAttribute('popover', 'manual');
  el.showPopover();
};

const toast = (message, ms = 2600) => {
  const el = byId('toast');
  el.textContent = keyless(message);
  raiseToast(el);
  el.classList.add('show');
  toastBusy = ms >= 20000;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
};

/**
 * 결과가 화면에 그대로 보이는 일의 알림(붙여넣기, 합치기, 열기 등). 폰은 화면이 좁아 알림이 일하던 자리를 가리므로 띄우지 않는다.
 * 그 일이 끝났으니 '불러오는 중…' 알림은 거두고, 화면 읽기 프로그램이 읽도록 글은 넣어 둔다(#toast는 aria-live). 다른 알림이 떠 있으면 건드리지 않는다.
 */
const toastDone = (message, ms) => {
  if (!isPhone()) {
    toast(message, ms);
    return;
  }
  const el = byId('toast');
  if (el.classList.contains('show') && !toastBusy) return;
  clearTimeout(toastTimer);
  el.classList.remove('show');
  el.textContent = keyless(message);
};

/* ---------- 바꾸기 ---------- */

// 지난번 탭들을 다시 여는 동안에는 문서 제목을 바꾸지 않는다. playground.html이 미리 지난번 제목을 넣어 두므로,
// 그 사이 빈 화면이나 다른 탭의 이름으로 잠깐 바뀌었다가 돌아오는 깜빡임을 막는다. 다 열면 맨 아래에서 false로 바꾼다.
let restoringTabs = true;

const renderTitle = () => {
  // 저장하지 않은 내용이 있으면 이름 앞에 *를 붙인다. 탭 줄의 이름과 표시도 함께 바꾼다.
  if (!restoringTabs) {
    let name = '';
    if (isDjMode()) name = '믹스 - ';
    else if (tabs.length) name = `${view.dirty ? '*' : ''}${project.name} - `;
    document.title = `${name}플레이그라운드`;
  }
  renderTabs();
};

// 폰 화면의 단추들을 지금 상태에 맞춘다(phone.js). 실제 내용은 bindMenubar에서 채운다.
let renderPhone = () => {};

const markDirty = () => {
  // 열린 탭이 없는 빈 화면에서 무언가 바뀌면(소리 가져오기 등) 그 프로젝트를 탭으로 연다.
  adoptTab();
  if (!view.dirty) {
    view.dirty = true;
    renderTitle();
  }
};

const remember = (previous, to = history) => {
  to.past.push(previous);
  if (to.past.length > HISTORY_LIMIT) to.past.shift();
  to.future = [];
};

/**
 * 새 프로젝트 상태로 바꾸고 화면과 소리에 반영한다.
 * clips: 클립이 바뀌어 재생 중이면 다시 예약해야 할 때
 */
const commit = (next, { clips = false, record = true } = {}) => {
  if (next === project) return;
  endTurn();
  if (record) remember(project);
  project = next;
  markDirty();
  engine.syncMix();
  if (clips) engine.refresh();
  renderAll();
};

const replaceTrack = (id, change) => ({
  ...project,
  tracks: project.tracks.map((track) => (track.id === id ? { ...track, ...change(track) } : track)),
});

/** 페이더나 노브를 끄는 동안의 값을 넣는다. 소리만 바꾸고, 손을 떼면(final) 실행 취소 기록에 하나로 남긴다. */
const turn = (next, final) => {
  if (!mixBase) mixBase = project;
  project = next;
  markDirty();
  engine.syncMix();
  if (final) endTurn();
};

/** 콘솔에서 바꾸는 값들. 끄는 동안 바뀌지 않는 오토메이션 그래프는 길 수 있어 뺀다. */
const mixText = ({ tracks, master, metronomeBus }) => JSON.stringify([tracks.map(({ automation, ...track }) => track), master, metronomeBus]);

/**
 * 끌던 페이더나 노브의 값을 실행 취소 기록에 남긴다. 끌었다가 처음 자리에 도로 놓았으면 남기지 않는다.
 * 브라우저는 처음 자리에 도로 놓은 페이더를 바뀐 것으로 알리지 않는다(change). 그래서 손을 떼면 늘 부른다(bindSettle).
 */
const endTurn = () => {
  if (!mixBase) return;
  const base = mixBase;
  mixBase = null;
  if (mixText(base) === mixText(project)) project = base;
  else remember(base);
  renderPhone();   // 실행 취소 단추
};

const replaceClip = (clip) => replaceClips([clip]);

/** 여러 클립을 한꺼번에 바꾼다. 함께 옮긴 클립들을 한 번의 실행 취소로 되돌리기 위해 쓴다. */
const replaceClips = (clips) => {
  const changed = new Map(clips.map((clip) => [clip.id, clip]));
  return { ...project, clips: project.clips.map((c) => changed.get(c.id) || c) };
};

/* ---------- 고른 클립들 ---------- */
//
// view.selection에 고른 클립이 모두 들어 있고, view.selected는 그중 마지막에 고른 클립이다.
// 하나만 골랐을 때는 둘이 같은 클립을 가리킨다. 아무것도 고르지 않았으면 []와 null이다.

const setSelection = (ids, primary = ids[ids.length - 1] ?? null) => {
  if (ids.length) view.envSel = null;   // 클립을 고르면 그래프에서 고른 구간은 푼다(둘 중 하나만 고른다).
  view.selection = ids;
  view.selected = ids.includes(primary) ? primary : ids[ids.length - 1] ?? null;
};

const isSelected = (id) => view.selection.includes(id);

/** 고른 클립들을 시간 순서로 */
const selectedClips = () => view.selection
  .map((id) => clipOf(project, id))
  .filter(Boolean)
  .sort((a, b) => a.start - b.start);

/** 실행 취소나 트랙 지우기로 없어진 클립을 고른 목록에서 뺀다. */
const pruneSelection = () => setSelection(view.selection.filter((id) => clipOf(project, id)), view.selected);

const undo = () => {
  endTurn();
  if (!history.past.length) return;
  history.future.push(project);
  project = history.past.pop();
  afterHistory();
};

const redo = () => {
  endTurn();
  if (!history.future.length) return;
  history.past.push(project);
  project = history.future.pop();
  afterHistory();
};

const afterHistory = () => {
  markDirty();
  pruneSelection();
  engine.syncMix();
  // 되돌린 클립의 늘인 소리는 지워졌을 수 있어 미리 다시 만든다(library.js의 dropOld). 만들지 못했던 것은 재생을 누를 때 다시 해 본다.
  project.clips.filter((clip) => !library.failure(clip)).forEach((clip) => library.prepare(clip));
  engine.refresh();
  renderAll();
};

/* ---------- 파일 불러오기 ---------- */
//
// 소리를 푸는 데 몇 초씩 걸리고, 그동안에도 편집하거나 다른 탭으로 갈 수 있다. 그래서 오디오 파일(placeFiles)이든 프로젝트 파일(loadProject)이든
// 소리를 모두 푼 다음, 불러오기를 시작한 탭의 그때 프로젝트에 한 번에 넣는다. 시작할 때의 프로젝트를 붙잡아 두었다가 넣거나
// 끝났을 때 보이는 탭에 넣으면, 그사이 한 편집이나 다른 탭의 프로젝트가 사라진다.

let pressing = false;   // 마우스나 손가락으로 무언가 누르고 있는지
['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach((type) => {
  window.addEventListener(type, ({ buttons }) => { pressing = type !== 'pointercancel' && buttons > 0; }, true);
});

/**
 * 누르고 있는 손을 뗄 때까지 기다린다. 다 불러온 때는 사용자가 고른 때가 아니라서 페이더나 노브를 끄는 중일 수 있다.
 * 그때 프로젝트를 바꾸면 화면을 다시 그리면서 끌던 것이 손에서 떨어지고, 실행 취소 기록도 어긋난다.
 */
const handsOff = async () => {
  while (pressing) await new Promise((resolve) => { setTimeout(resolve, 50); });
};

/* ---------- 누르고 있는 동안 그리기 미루기 ---------- */
//
// 화면을 새로 그리면 누르고 있는 단추나 클립이 새것으로 바뀌어 클릭과 끌기가 사라진다.
// 글자 칸에 치던 값을 다른 곳을 누를 때 넣으면(bindSettle) 바로 이 일이 생기므로, 손을 뗄 때까지 그리기를 미뤄 둔다.

let putOff = null;   // 미뤄 둔 그리기(Set). 미루지 않을 때는 null

/** 화면을 통째로 새로 그리는 함수가 맨 먼저 부른다. 미루는 중이면 적어 두고 true를 돌려준다. */
const waits = (draw) => {
  putOff?.add(draw);
  return Boolean(putOff);
};

/** 미뤄 둔 그리기를 지금 한다. */
const drawNow = () => {
  if (!putOff) return;
  const draws = putOff;
  putOff = null;
  draws.forEach((draw) => draw());
  arranger.freeze(false);
};

const baseName = (name) => name.replace(/\.[^.]+$/, '');

const isDefaultName = (track, index) => track.name === `트랙 ${index + 1}`;

/**
 * 오디오 파일을 트랙에 놓는다. 첫 파일은 trackId 트랙에, 나머지는 그 아래 트랙에 차례로 놓고
 * 트랙이 모자라면 새로 만든다. trackId가 없으면 모두 새 트랙에 놓는다. tab은 파일을 놓은 탭이다.
 */
const importFiles = async (files, trackId, time, tab = activeTab) => {
  const projectFile = files.find((file) => file.name.toLowerCase().endsWith(EXTENSION));
  if (projectFile) {
    openProjectFile(projectFile);
    return;
  }
  // 믹스에서는 트랙 화면이 보이지 않으므로 곡 목록에 넣는다.
  if (isDjMode()) {
    dj.play.addFiles(files);
    return;
  }
  await placeFiles(files, trackId, time, tab);
};

/** 오디오 파일을 트랙에 놓고(importFiles 참고) 놓은 개수를 돌려준다. */
const placeFiles = async (files, trackId, time, tab = activeTab) => {
  const audio = files.filter((file) => file.type.startsWith('audio/') || AUDIO_FILE.test(file.name));
  if (!audio.length) {
    // 샘플 사이트에서 그림 같은 것을 바로 끌어 온 경우가 많으므로, 샘플 브라우저가 열려 있으면 먼저 받으라고 알린다.
    if (samples.isOpen()) warnNotDownloaded();
    else toast('mp3, wav 같은 오디오 파일만 놓을 수 있습니다.');
    return 0;
  }

  toast(`${audio.length}개 파일을 불러오는 중…`, 60000);
  const context = engine.ensureContext();
  const sounds = [];
  const failed = [];
  for (const file of audio) {
    if (tab.closed) break;
    try {
      sounds.push(await library.decode(context, { name: file.name, bytes: await file.arrayBuffer(), type: file.type }));
    } catch {
      failed.push(file.name);
    }
  }
  await handsOff();
  if (tab.closed) {
    toast('불러오는 동안 탭을 닫아서 파일을 놓지 않았습니다.', 4000);
    return 0;
  }

  // 여기부터는 기다리는 곳 없이 한 번에 한다.
  let next = projectOf(tab);
  const dropped = next.tracks.findIndex((track) => track.id === trackId);
  // 놓은 트랙이 없거나 그사이 지웠으면 새 트랙에 놓는다. 아직 아무것도 없는 새 프로젝트라면 비어 있는 첫 트랙부터 쓴다.
  let index = next.clips.length ? next.tracks.length : 0;
  if (dropped >= 0) index = dropped;

  sounds.forEach((source) => {
    library.keep(source);
    const name = baseName(source.name);
    let track = next.tracks[index];
    if (!track) {
      track = createTrack(next.tracks.length, name);
      next = { ...next, tracks: [...next.tracks, track] };
    } else if (isDefaultName(track, index) && !next.clips.some((clip) => clip.trackId === track.id)) {
      const renamed = { ...track, name };
      next = { ...next, tracks: next.tracks.map((t) => (t.id === track.id ? renamed : t)) };
      track = renamed;
    }
    const clip = createClip({ trackId: track.id, sourceId: source.id, name, start: time, duration: source.duration });
    next = { ...next, clips: [...next.clips, clip] };
    index += 1;
  });

  if (sounds.length) commitTo(tab, next, { clips: true });
  const where = tab === activeTab && !isDjMode() ? '' : `'${next.name}' 탭에 `;   // 그 탭이 보이지 않으면(다른 탭이나 믹스를 보고 있으면) 어디에 놓았는지 알린다
  if (failed.length) toast(`${where}${sounds.length}개를 놓았습니다. 열 수 없는 파일: ${failed.join(', ')}`, 5000);
  else if (where) toast(`${where}${sounds.length}개 파일을 놓았습니다.`, 5000);
  else toastDone(`${sounds.length}개 파일을 놓았습니다.`);
  return sounds.length;
};

const warnNotDownloaded = () => {
  toast('받지 않은 샘플은 트랙에 놓을 수 없습니다. 사이트에서 먼저 다운로드하면 \'받은 샘플\' 목록에 올라옵니다.', 5000);
};

/* ---------- 재생 ---------- */
//
// 프로젝트 전체를 낸다. 퍼포먼스의 효과와 녹화도 이 재생에 맞물려 돈다(dj.js). 믹스의 두 덱은 따로 재생한다.

const renderTransport = () => {
  const playing = engine.isPlaying();
  byId('playicon').setAttribute('href', `img/studio-icons.svg#${playing ? 'stop' : 'play'}`);
  byId('play').setAttribute('aria-label', playing ? '정지' : '재생');
  renderPhone();
};

const startPlay = () => {
  view.playFrom = view.playhead;
  arranger.catchUp();
  // 늘이거나 피치를 조절하지 못한 클립은 재생을 누를 때 다시 해 본다. 메모리가 비었거나 인터넷이 다시 이어졌을 수 있다.
  project.clips.filter((clip) => library.failure(clip)).forEach((clip) => library.prepare(clip));
  engine.play(view.playhead);
  dj.onPlay();
  renderTransport();
  solo.claim();
};

/** 재생 중이면 정지하고 재생을 시작한 자리로 돌아간다. */
const stopTransport = () => {
  if (!engine.isPlaying()) return;
  dj.onStopping();
  engine.stop();
  dj.onStopped();
  view.playhead = view.playFrom;
  renderTransport();
  arranger.movePlayhead(view.playhead);
};

// 다른 브라우저 창이나 탭의 계산기, DAW에서 재생을 시작하면 여기서 나던 소리를 모두 멈춘다(features/solo-play.js).
// 프로젝트 재생, 믹스의 두 덱, 패드 소리까지. 멈춘 것이 있을 때만 알린다.
const solo = createSoloPlay({
  onTakenOver: () => {
    const playing = engine.isPlaying() || dj.play.isPlaying();
    stopTransport();
    dj.play.stop();
    dj.hush();
    if (playing) toast('다른 창에서 재생을 시작해서 여기 재생을 멈췄습니다.', 4000);
  },
});

const togglePlay = () => (engine.isPlaying() ? stopTransport() : startPlay());

const seek = (time) => {
  view.playhead = Math.max(0, time);
  arranger.catchUp();
  if (engine.isPlaying()) {
    view.playFrom = view.playhead;
    engine.play(view.playhead);
  }
  arranger.movePlayhead(view.playhead);
};

/** 재생선을 time초로 옮기고, 화면 밖으로 나가면 따라간다. */
const seekInView = (time) => {
  seek(time);
  arranger.extend(view.playhead);
  arranger.follow(view.playhead);
};

/** 재생선을 seconds초만큼 앞뒤로 옮긴다(컨트롤 바의 1초 이전, 1초 다음). */
const nudge = (seconds) => seekInView(view.playhead + seconds);

// 폰의 콘솔에서 재생선을 옮기는 위치 막대. 눈금자를 누를 때처럼 스냅을 켰으면 박자에 맞춘다.
const phoneSeek = createPhoneSeek({
  getEnd: () => projectEnd(project),
  snap: (time) => snapTime(project, time),
  onSeek: seekInView,
});

/* ---------- 트랙 화면과 콘솔에서 오는 조작 ---------- */

const TOGGLES = new Set(['mute', 'solo', 'phase']);

const actions = {
  /** 클립 하나만 고른다. null이면 모두 놓는다. */
  select: (id) => {
    if (!id) view.envSel = null;
    setSelection(id ? [id] : []);
    renderSelection();
  },
  /** Ctrl이나 Shift를 누른 채 누른 클립. 고른 목록에 없으면 더하고, 있으면 뺀다. */
  toggleSelect: (id) => {
    setSelection(isSelected(id) ? view.selection.filter((c) => c !== id) : [...view.selection, id], id);
    renderSelection();
  },
  isSelected,
  /** 폰 화면에서 트랙 화면을 톡 눌렀다. on은 트랙 머리(이름)를 눌렀는지, again은 이미 고른 트랙이었는지다. */
  tapHead: (on, again) => tapHead(on, again),
  /** 클립을 더블클릭하면 인스펙터를 열고 클립 내용을 보인다. 이미 열려 있으면 클립 내용으로만 바꾼다. 폰 화면에서는 클립 편집 줄이 대신한다. */
  openClipInspector: () => { if (!isPhone()) showClipInspector(); },
  /** 트랙 화면의 오른쪽 클릭. 클립 칸은 편집 메뉴, 트랙 칸은 트랙 메뉴 */
  contextMenu: (kind, x, y) => openContextMenu(kind, x, y),
  /** 메뉴 줄에 없는 오른쪽 클릭 메뉴(그래프 점 메뉴). html은 메뉴 항목들, onPick(act)는 고른 항목 */
  customMenu: (html, x, y, label, onPick) => openCustomMenu(html, x, y, label, onPick),
  /** 끌기를 시작할 때 함께 움직일 클립들. 누른 클립이 고른 목록에 있으면 고른 클립 모두, 아니면 그 클립만. */
  dragGroup: (id) => (isSelected(id) && view.selection.length > 1 ? selectedClips() : [clipOf(project, id)]),
  seek,
  setLoop: (loop) => commit({ ...project, loop }, { clips: true }),
  updateClip: (clip, stretched) => {
    if (stretched) library.prepare(clip);
    commit(replaceClip(clip), { clips: true });
  },
  /** 함께 끌어 옮긴 클립들. 한 번에 바꿔서 실행 취소도 한 번에 된다. */
  updateClips: (clips) => commit(replaceClips(clips), { clips: true }),
  /**
   * 트랙의 오토메이션 그래프 하나(key: 'volume', 'pan')를 바꾼다. 재생 중이면 바로 들리게 다시 예약한다.
   * 그 항목의 레인이 없으면(다른 트랙에서 붙여 넣을 때) 레인도 더한다.
   */
  setAutomation: (trackId, points, key = 'volume') => commit(
    replaceTrack(trackId, (track) => {
      const lanes = lanesOf(track);
      return { automation: { ...track.automation, [key]: points, lanes: lanes.includes(key) ? lanes : [...lanes, key] } };
    }),
    { clips: true },
  ),
  /** 클립 게인 그래프를 바꾼다. */
  setClipGain: (clipId, points) => {
    const clip = clipOf(project, clipId);
    if (clip) commit(replaceClip({ ...clip, gain: points }), { clips: true });
  },
  /** 클립의 한쪽 페이드(side: 'fadeIn', 'fadeOut')의 길이나 곡선을 바꾼다. 고른 클립 가운데 하나면 고른 클립 모두를 바꾼다. */
  setFade: (clipId, side, change) => {
    const clips = actions.dragGroup(clipId).map((clip) => withFade(clip, side, change));
    commit(replaceClips(clips), { clips: true });
  },
  /**
   * 트랙 아래의 오토메이션 레인들을 펼치거나 접는다. 펼친 상태는 화면 상태라 실행 취소 기록에 남기지 않는다.
   * 비어 있는 그래프는 Cakewalk처럼 양 끝에 0 점 한 쌍(볼륨 0dB, 팬 C)을 넣어 켠다(이것은 실행 취소할 수 있다).
   */
  toggleLanes: (trackId) => {
    const open = view.lanes.includes(trackId);
    view.lanes = open ? view.lanes.filter((id) => id !== trackId) : [...view.lanes, trackId];
    const track = project.tracks.find((t) => t.id === trackId);
    const empty = open || !track ? [] : lanesOf(track).filter((key) => !pointsOf(track, key).length);
    if (!empty.length) {
      arranger.render();
      return;
    }
    commit(replaceTrack(trackId, (t) => ({
      automation: { ...t.automation, ...Object.fromEntries(empty.map((key) => [key, autoPair()])) },
    })), { clips: true });
  },
  /** 레인의 초기화 단추. 그래프를 처음 켰을 때처럼 0 점 한 쌍으로 되돌린다. */
  resetAutomation: (trackId, key = 'volume') => actions.setAutomation(trackId, autoPair(), key),
  /**
   * 레인의 + 단추. 아직 레인이 없는 첫 항목(Volume, Pan, Filter, Echo, Reverb, Flanger, Phaser 순서)의 레인을 그 레인 바로 아래에 더한다.
   * 같은 항목은 두 번 두지 않는다. 새 그래프는 0 점 한 쌍이라 소리는 바뀌지 않는다.
   */
  addLane: (trackId, afterKey) => {
    const track = project.tracks.find((t) => t.id === trackId);
    const lanes = track ? lanesOf(track) : [];
    const next = AUTO_PARAMS.find(({ key }) => !lanes.includes(key));
    if (!next) return;
    const at = lanes.indexOf(afterKey) + 1 || lanes.length;
    commit(replaceTrack(trackId, (t) => ({
      automation: {
        ...t.automation,
        [next.key]: pointsOf(t, next.key).length ? pointsOf(t, next.key) : autoPair(),
        lanes: [...lanes.slice(0, at), next.key, ...lanes.slice(at)],
      },
    })), { clips: true });
  },
  /**
   * 레인의 - 단추. 그 레인과 그래프를 지운다(그 항목은 다시 노브나 페이더 값 그대로). 실행 취소할 수 있다.
   * 레인은 적어도 하나 남긴다.
   */
  removeLane: (trackId, key) => {
    const track = project.tracks.find((t) => t.id === trackId);
    const lanes = track ? lanesOf(track) : [];
    if (lanes.length < 2 || !lanes.includes(key)) return;
    if (view.envSel?.kind === 'auto' && view.envSel.id === trackId && (view.envSel.param || 'volume') === key) view.envSel = null;
    commit(replaceTrack(trackId, (t) => ({
      automation: { ...t.automation, [key]: [], lanes: lanes.filter((k) => k !== key) },
    })), { clips: true });
  },
  /**
   * 레인의 항목 셀렉트를 바꿨다. 그 레인을 다른 항목의 레인으로 바꾼다. 원래 항목의 그래프는 지우고(- 단추와 같다),
   * 새 항목은 0 점 한 쌍으로 시작한다. 이미 다른 레인에 있는 항목으로는 바꾸지 않는다(셀렉트에서도 고를 수 없다).
   */
  changeLaneParam: (trackId, from, to) => {
    const track = project.tracks.find((t) => t.id === trackId);
    const lanes = track ? lanesOf(track) : [];
    if (from === to || !lanes.includes(from) || lanes.includes(to)) {
      arranger.render();
      return;
    }
    if (view.envSel?.kind === 'auto' && view.envSel.id === trackId && (view.envSel.param || 'volume') === from) view.envSel = null;
    commit(replaceTrack(trackId, (t) => ({
      automation: {
        ...t.automation,
        [from]: [],
        [to]: pointsOf(t, to).length ? pointsOf(t, to) : autoPair(),
        lanes: lanes.map((k) => (k === from ? to : k)),
      },
    })), { clips: true });
  },
  /** 그래프에서 끌어 고른 구간. null이면 푼다. 고른 클립은 놓는다. */
  setEnvSelection: (sel) => {
    if (view.selection.length) setSelection([]);
    view.envSel = sel;
    arranger.render();
    renderInspector();
  },
  copyEnvelope: () => copyEnvelope(),
  /** 그래프 메뉴의 붙여넣기. ref 그래프의 at(그래프 시간) 자리에 붙여 넣는다. */
  pasteEnvelope: (ref, at) => pasteEnvelope({ ref, at }),
  deleteEnvSelection: () => deleteEnvSelection(),
  /** 항목 하나의 오토메이션 읽기(레인의 R)를 켜고 끈다. 끄면 그래프는 남아 있지만 소리는 페이더 값 그대로다. */
  toggleAutoRead: (trackId, key) => commit(
    replaceTrack(trackId, (track) => {
      const read = readMap(track);
      return { automation: { ...track.automation, read: { ...read, [key]: !read[key] } } };
    }),
    { clips: true },
  ),
  /** 트랙 헤더의 R. 모든 항목의 읽기를 한 번에 바꾼다. 모두 켜져 있으면 모두 끄고, 하나라도 꺼져 있으면 모두 켠다. */
  toggleAllAutoRead: (trackId) => commit(
    replaceTrack(trackId, (track) => {
      const on = readState(track) !== 'on';
      return { automation: { ...track.automation, read: Object.fromEntries(AUTO_PARAMS.map(({ key }) => [key, on])) } };
    }),
    { clips: true },
  ),
  // 트랙 헤더의 미터 피크를 누르면 지운다. 값은 콘솔이 갖고 있어 콘솔 숫자도 함께 지워진다.
  clearPeak: (trackId) => mixer.clearPeak(trackId),
  /** 트랙 헤더의 클립 편집 대상. 'gain'이면 그 트랙 클립에 게인 그래프를 보이고 고칠 수 있다. 화면 상태다. */
  setClipEdit: (trackId, target) => {
    const others = view.gainEdit.filter((id) => id !== trackId);
    view.gainEdit = target === 'gain' ? [...others, trackId] : others;
    // 게인 그래프를 켤 때 그래프가 빈 클립에는 클립 양 끝에 0dB 점 한 쌍을 넣는다(Cakewalk의 클립 게인 엔벨로프).
    const empty = target === 'gain' ? project.clips.filter((clip) => clip.trackId === trackId && !clip.gain?.length) : [];
    if (empty.length) commit(replaceClips(empty.map((clip) => ({ ...clip, gain: gainPair(clip) }))), { clips: true });
    else arranger.render();
  },
  /** 클립을 time 위치에서 둘로 자른다. 고른 클립을 잘랐으면 뒤 조각을 고른 채로 둔다. */
  splitClip: (id, time) => {
    const clip = clipOf(project, id);
    const pieces = clip && splitClip(clip, time);
    if (!pieces) return;
    if (isSelected(id)) {
      setSelection(view.selection.map((c) => (c === id ? pieces[1].id : c)), view.selected === id ? pieces[1].id : view.selected);
    }
    commit({
      ...project,
      clips: project.clips.flatMap((c) => (c.id === id ? pieces : [c])),
    }, { clips: true });
  },
  addTrack: () => commit({ ...project, tracks: [...project.tracks, createTrack(project.tracks.length)] }),
  /**
   * 트랙을 to번째 자리(0부터)로 옮긴다(트랙 헤더 끌기, 트랙 메뉴의 위로/아래로 옮기기). 실행 취소할 수 있다.
   * 트랙 번호는 자리 번호라 1, 2, 3 그대로이고, 트랙의 이름, 색, 클립, 오토메이션, 콘솔 칸이 함께 옮겨진다.
   */
  moveTrack: (id, to) => {
    const from = project.tracks.findIndex((t) => t.id === id);
    const target = clamp(to, 0, project.tracks.length - 1);
    if (from < 0 || target === from) return;
    const tracks = [...project.tracks];
    const [track] = tracks.splice(from, 1);
    tracks.splice(target, 0, track);
    commit({ ...project, tracks }, { clips: true });
  },
  /** 트랙 하나를 클립과 함께 지운다(트랙 화면 왼쪽 위의 휴지통 단추, Delete, 트랙 메뉴). 먼저 묻는다. 실행 취소로 되돌릴 수 있다. */
  removeTrack: async (id) => {
    const track = trackOf(project, id);
    if (!track) return;
    const clips = project.clips.filter((clip) => clip.trackId === id).length;
    const what = clips ? `'${track.name}' 트랙과 그 안의 클립 ${clips}개를` : `'${track.name}' 트랙을`;
    if (!(await confirmAsk('트랙 지우기', `${what} 지울까요? Ctrl+Z로 되돌릴 수 있습니다.`, { ok: '지우기', danger: true }))) return;
    setSelection(view.selection.filter((c) => clipOf(project, c)?.trackId !== id), view.selected);
    if (view.track === id) view.track = null;
    commit({
      ...project,
      tracks: project.tracks.filter((t) => t.id !== id),
      clips: project.clips.filter((clip) => clip.trackId !== id),
    }, { clips: true });
    toast(`'${track.name}' 트랙을 지웠습니다. Ctrl+Z로 되돌릴 수 있습니다.`);
  },
  /** 트랙과 클립을 모두 지운다. 한꺼번에 많이 사라지므로 먼저 묻는다. 실행 취소로 되돌릴 수 있다. */
  removeAllTracks: async () => {
    const count = project.tracks.length;
    if (!count) return;
    const clips = project.clips.length;
    const what = clips ? `트랙 ${count}개와 그 안의 클립 ${clips}개를` : `트랙 ${count}개를`;
    if (!(await confirmAsk('모든 트랙 지우기', `${what} 모두 지울까요? Ctrl+Z로 되돌릴 수 있습니다.`, { ok: '모두 지우기', danger: true }))) return;
    setSelection([]);
    view.track = null;
    commit({ ...project, tracks: [], clips: [] }, { clips: true });
    toast('모든 트랙을 지웠습니다. Ctrl+Z로 되돌릴 수 있습니다.');
  },
  toggleTrack: (id, key) => {
    // 메트로놈 칸의 M은 메트로놈을 켜고 끈다(컨트롤 바의 메트로놈 단추와 같다).
    if (id === 'metronome' && key === 'mute') {
      commit({ ...project, metronome: !project.metronome });
      return;
    }
    // 마스터 M·S와 메트로놈 S. 솔로하면 다른 버스가 꺼진다(project.js의 busAudible).
    if (id === 'master' || id === 'metronome') {
      if (key !== 'mute' && key !== 'solo') return;
      const bus = id === 'master' ? 'master' : 'metronomeBus';
      commit({ ...project, [bus]: { ...project[bus], [key]: !project[bus]?.[key] } });
      return;
    }
    if (!TOGGLES.has(key)) return;
    commit(replaceTrack(id, (track) => ({ [key]: !track[key] })));
  },
  renameTrack: (id, name) => {
    const trimmed = name.trim();
    if (trimmed) commit(replaceTrack(id, () => ({ name: trimmed })));
    else renderAll();
  },
  zoom: (factor, clientX) => {
    const old = view.pps;
    view.pps = clamp(old * factor, MIN_PPS, MAX_PPS);
    if (view.pps !== old) arranger.zoomAround(old, clientX);
  },
  /** 눈금자 오른쪽 클릭 메뉴. bar(0부터) 마디부터 템포를 바꾸거나, 이미 바꾼 마디면 고치고 지운다. */
  tempoMenu: (bar, x, y) => {
    const here = tempoSections(project).some((section) => section.bar === bar);
    const item = (act, text) => `<button type="button" role="menuitem" data-act="${act}"><span>${text}</span></button>`;
    const html = item('edit', tempoText(bar))
      + (here && bar > 0 ? `<hr role="separator">${item('remove', `${bar + 1}마디의 템포 바꾸기 지우기`)}` : '');
    openCustomMenu(html, x, y, '템포 메뉴', (act) => (act === 'remove' ? removeTempo(bar) : actions.editTempo(bar)));
  },
  editTempo: (bar) => editTempo(bar),
  dropFiles: importFiles,
  /** 샘플 브라우저의 '받은 샘플' 목록에서 끌어 온 샘플. 목록에 없으면(받은 기록이 없으면) 놓지 않는다. */
  dropSample: async (id, trackId, time) => {
    const tab = activeTab;
    const file = await samples.fileOf(id).catch(() => null);
    if (file) importFiles([file], trackId, time, tab);
    else warnNotDownloaded();
  },
  notDownloaded: () => warnNotDownloaded(),
  /**
   * 샘플 사이트 화면에서 바로 끌어 온 것. 끌어 온 글자(링크, 이름 등)에 받은 샘플의 파일 이름이 들어 있으면
   * 그 샘플을 놓고, 없으면 아직 받지 않은 것으로 보고 경고한다.
   */
  dropFromSite: async (texts, trackId, time) => {
    // 사이트마다 넘기는 형식이 달라서, 맞지 않을 때 무엇이 왔는지 개발자 도구에서 볼 수 있게 남긴다.
    console.info('[샘플 브라우저] 사이트에서 끌어 온 자료', texts);
    const tab = activeTab;
    const id = samples.matchDropped(Object.values(texts));
    const file = id ? await samples.fileOf(id).catch(() => null) : null;
    if (file) importFiles([file], trackId, time, tab);
    else warnNotDownloaded();
  },
  /** 콘솔의 페이더, 팬, EQ. 끄는 동안에는 소리만 바꾸고, 손을 떼면 실행 취소 기록에 남긴다. */
  mix: (id, key, value, final) => {
    if (id === 'master') turn({ ...project, master: { ...project.master, [key]: value } }, final);
    else if (id === 'metronome') turn({ ...project, metronomeBus: { ...project.metronomeBus, [key]: value } }, final);
    else if (key.startsWith('eq.')) turn(replaceTrack(id, (track) => ({ eq: { ...track.eq, [key.slice(3)]: value } })), final);
    else turn(replaceTrack(id, () => ({ [key]: value })), final);
  },

  /* ----- 플러그인 (plugins.js, plugin-window.js) ----- */

  /** 트랙의 플러그인 창을 연다. 아직 넣지 않은 플러그인이면 처음 값으로 넣고 연다. */
  openPlugin: (id, type) => {
    const track = trackOf(project, id);
    if (!track) return;
    if (!pluginOf(track, type)) commit(replaceTrack(id, () => ({ plugins: [...track.plugins, createPlugin(type)] })));
    pluginWindow.open(id, type);
  },
  removePlugin: (id, type) => {
    const track = trackOf(project, id);
    commit(replaceTrack(id, () => ({ plugins: track.plugins.filter((plugin) => plugin.type !== type) })));
    toast(`'${track.name}' 트랙에서 ${PLUGINS[type].label} 플러그인을 뺐습니다. Ctrl+Z로 되돌릴 수 있습니다.`);
  },
  togglePlugin: (id, type) => commit(replaceTrack(id, (track) => ({ plugins: changePlugin(track, type, ({ on }) => ({ on: !on })) }))),
  /** 플러그인을 지나는 순서를 뒤집는다. */
  flipPlugins: (id) => commit(replaceTrack(id, (track) => ({ plugins: [...track.plugins].reverse() }))),
  /** 플러그인 창의 노브와 종류. 콘솔의 페이더처럼 끄는 동안에는 소리만 바꾼다. */
  turnPlugin: (id, type, key, value, final) => turn(replaceTrack(id, (track) => ({
    plugins: changePlugin(track, type, ({ params }) => ({ params: { ...params, [key]: value } })),
  })), final),
  /** 콘솔 플러그인 칸의 메뉴. 빈 칸(type이 null)이면 넣을 플러그인을 고르고, 넣은 칸이면 그 플러그인을 다룬다. */
  pluginMenu: (id, type, x, y) => {
    const track = trackOf(project, id);
    const item = (act, text) => `<button type="button" role="menuitem" data-act="${act}"><span>${text}</span></button>`;
    if (!type) {
      const left = PLUGIN_TYPES.filter((key) => !pluginOf(track, key));
      openCustomMenu(left.map((key) => item(key, PLUGINS[key].label)).join(''), x, y, '넣을 플러그인', (key) => actions.openPlugin(id, key));
      return;
    }
    const picks = { open: actions.openPlugin, power: actions.togglePlugin, remove: actions.removePlugin };
    openCustomMenu(
      `${item('open', '열기')}${item('power', pluginOf(track, type).on ? '끄기' : '켜기')}<hr role="separator">${item('remove', '빼기')}`,
      x, y, PLUGINS[type].label, (act) => picks[act](id, type),
    );
  },
};

const arranger = createArranger({
  root: byId('arranger'),
  sheet: byId('sheet'),
  getProject,
  view,
  library,
  levelOf: (id) => mixer.levelOf(id),   // 콘솔(mixer)은 바로 아래에서 만든다
  actions,
});

const mixer = createConsole({ root: byId('strips'), getProject, actions });

const pluginWindow = createPluginWindow(byId('plugin'), { getProject, actions, slotOf: mixer.slotOf, menubar: byId('menubar') });

/* ---------- 퍼포먼스와 믹스 (dj.js) ---------- */

/**
 * 퍼포먼스의 녹화 한 번을 마친다. 실행 취소 기록에 하나만 남겨, 녹화한 것을 한 번에 되돌린다.
 * 녹화 중에 놓은 효과음 클립은 기록 없이 이미 들어가 있고, 노브 움직임(next)은 여기서 넣는다.
 * without(p)는 프로젝트 p에서 이번 녹화가 놓은 것을 뺀 것이다. 녹화하는 동안 따로 한 편집(이름 바꾸기, 클립 옮기기 등)은 되돌리지 않고 남겨야 하고,
 * 그 편집들의 기록에도 그때까지 놓은 효과음 클립이 함께 찍혀 있어, 거기서도 뺀다. 그러지 않으면 더 되돌렸을 때 효과음이 되살아난다.
 * written은 그래프를 남긴 트랙마다 { trackId, keys(남긴 항목들) }다.
 */
const finishDjTake = (without, next, { written, clips }) => {
  endTurn();
  history.past = history.past.map(without);
  remember(without(project));
  view.lanes = [...new Set([...view.lanes, ...written.map(({ trackId }) => trackId)])];   // 남긴 그래프가 보이게 레인을 편다
  if (next !== project) commit(next, { clips: true, record: false });
  else {
    markDirty();
    renderAll();
  }
  const parts = [];
  if (written.length) {
    const where = written.map(({ trackId, keys }) => (
      `'${project.tracks.find((t) => t.id === trackId)?.name}' 트랙에 ${keys.map((key) => paramOf(key).name).join(', ')}`));
    parts.push(`${where.join(', ')} 움직임을 그래프로 남겼습니다.`);
  }
  if (clips) parts.push(`효과음 클립 ${clips}개를 'DJ 효과음' 트랙에 놓았습니다.`);
  toast(`${parts.join(' ')} Ctrl+Z로 한 번에 되돌릴 수 있습니다.`, 5000);
};

const dj = createDj({
  getProject,
  view,
  engine,
  library,
  // 퍼포먼스를 펴 두면 콘솔이 트랙 화면 위에 겹쳐 뜨므로, 콘솔에 가려진 트랙도 보이는 데까지 옮긴다.
  // 폰 화면에서는 콘솔이 트랙 화면에 겹쳐 뜨지 않는다.
  pickTrack: (id) => arranger.pickTrack(id, byId('console').hidden || isPhone() ? Infinity : byId('console').getBoundingClientRect().top),
  claimSound: () => solo.claim(),   // 덱에서 소리를 낼 때 다른 창의 소리를 멈추게 한다
  toast,
  toastDone,
  confirmAsk: (...args) => confirmAsk(...args),
  menu: (html, x, y, label, onPick) => openCustomMenu(html, x, y, label, onPick),
  showShots: (shots) => arranger.setShots(shots),   // 나고 있는 효과음을 트랙 화면에 클립 모양으로 보인다
  sampleFile: (id) => samples.fileOf(id),
  // 믹스에서 녹음한 소리를 새 트랙의 처음부터 놓는다.
  placeFile: (file) => placeFiles([file], null, 0),
  apply: (next) => commit(next, { record: false }),
  finishTake: finishDjTake,
});

/** 믹스 탭을 보고 있는지. 그동안 지금 프로젝트(activeTab)는 뒤에 가려져 있다. */
const isDjMode = () => dj.mode() === 'play';

/* ---------- 고른 클립 ---------- */

/** 클립 하나만 골랐을 때 그 클립. 여러 개를 골랐거나 고르지 않았으면 null */
const selectedClip = () => (view.selection.length === 1 ? clipOf(project, view.selected) : null);

/** 고른 것이 바뀌었을 때 트랙 화면과 인스펙터를 다시 그린다. */
const renderSelection = () => {
  arranger.render();
  renderInspector();
  renderPhone();
};

/** 모든 클립을 고른다(Ctrl+A). */
const selectAll = () => {
  setSelection(project.clips.map((clip) => clip.id), view.selected);
  renderSelection();
};

const deleteSelected = () => {
  if (view.envSel) {
    deleteEnvSelection();
    return;
  }
  const ids = new Set(selectedClips().map((clip) => clip.id));
  if (!ids.size) return;
  setSelection([]);
  commit({ ...project, clips: project.clips.filter((c) => !ids.has(c.id)) }, { clips: true });
};

/** Delete 키. 고른 클립이나 그래프 구간이 있으면 그것을 지우고, 없으면 고른 트랙을 지울지 묻는다. */
const deleteByKey = () => {
  if (view.envSel || view.selection.length) deleteSelected();
  else actions.removeTrack(view.track);
};

/** 고른 클립들을 복사해 둔다. 붙여넣기 전에 원본 클립을 바꾸거나 지워도 복사한 내용은 그대로다. */
const copySelected = () => {
  if (view.envSel) {
    copyEnvelope();
    return;
  }
  const clips = selectedClips();
  if (!clips.length) {
    toast('복사할 클립을 클릭해 먼저 골라 주세요.');
    return;
  }
  // row: 몇 번째 트랙의 클립인지. 다른 탭에 붙여 넣으면 그 프로젝트에는 이 트랙이 없으므로, 트랙 사이의 간격을 이것으로 안다.
  view.clipboard = clips.map((clip) => ({ ...clip, row: project.tracks.findIndex(({ id }) => id === clip.trackId) }));
  view.copied = 'clips';
  const what = clips.length === 1 ? `'${clips[0].name}' 클립을` : `클립 ${clips.length}개를`;
  toast(`${what} 복사했습니다. 붙여넣을 트랙을 누르고 Ctrl+V를 누르세요.`);
};

/**
 * 복사한 클립들을 고른 트랙의 재생선 위치에 놓는다. 고른 트랙이 없으면 원래 트랙에, 다른 탭에서 복사했으면 첫 트랙부터 놓는다.
 * 여러 개를 복사했으면 서로의 간격과 트랙 차이를 그대로 지킨다. 맨 앞 클립이 재생선에,
 * 가장 위 트랙의 클립이 고른 트랙에 온다. 트랙이 모자라면 새로 만든다.
 */
const pasteClip = () => {
  if (view.copied === 'env' && view.envClipboard) {
    pasteEnvelope();
    return;
  }
  const copied = (view.clipboard || []).filter((clip) => library.get(clip.sourceId));
  if (!copied.length) {
    toast('붙여넣을 클립이 없습니다. 클립을 고르고 Ctrl+C로 먼저 복사해 주세요.');
    return;
  }
  let next = project;
  // 복사한 트랙이 모두 이 프로젝트에 있으면 지금 그 트랙들의 자리를, 하나라도 없으면(다른 탭에서 복사했거나 그사이 지웠으면) 복사할 때의 자리를 쓴다.
  const here = copied.every((clip) => trackOf(project, clip.trackId));
  const rowOf = (clip) => (here ? project.tracks.findIndex((t) => t.id === clip.trackId) : clip.row);
  const top = Math.min(...copied.map(rowOf));
  const target = next.tracks.findIndex((t) => t.id === view.track);
  const base = target >= 0 ? target : (here ? top : 0);
  const first = Math.min(...copied.map((clip) => clip.start));
  const trackAt = (index) => {
    while (next.tracks.length <= index) next = { ...next, tracks: [...next.tracks, createTrack(next.tracks.length)] };
    return next.tracks[index];
  };
  const clips = copied.map(({ row, ...clip }) => ({
    ...clip,
    id: newId('c'),
    trackId: trackAt(base + rowOf({ ...clip, row }) - top).id,
    start: view.playhead + clip.start - first,
  }));
  const track = trackAt(base);
  setSelection(clips.map((clip) => clip.id));
  view.track = track.id;
  clips.forEach((clip) => library.prepare(clip));
  commit({ ...next, clips: [...next.clips, ...clips] }, { clips: true });
  const what = clips.length === 1 ? '' : `클립 ${clips.length}개를 `;
  toastDone(`'${track.name}' 트랙 ${clock(view.playhead)} 위치에 ${what}붙여넣었습니다.`);
};

/* ---------- 그래프 구간: 처음 점 한 쌍, 고르기, 복사, 붙여넣기 (Cakewalk 참고) ---------- */
//
// 오토메이션 레인의 빈 곳이나 게인 그래프를 켠 클립의 파형 칸을 끌면 시간 구간을 고른다(view.envSel).
// Ctrl+C로 그 구간의 그래프를 복사하고, Ctrl+V로 다른 곳(같은 그래프, 다른 트랙, 다른 클립)에 붙여 넣는다.
// 볼륨에서 복사한 것을 클립 게인에, 클립 게인에서 복사한 것을 볼륨에 붙여 넣을 수도 있다.
// 팬 그래프는 값의 뜻이 달라 팬 그래프끼리만 붙여 넣는다.

/** 트랙 오토메이션 그래프를 켤 때 넣는 점 한 쌍. 0초와 마지막 클립 끝(화면에 보이는 끝이 더 멀면 그곳) */
const autoPair = () => defaultPair(0, Math.max(projectEnd(project), arranger.visibleEnd()));

/** 클립 게인 그래프를 켤 때 넣는 점 한 쌍. 클립 처음과 끝(클립 게인 시간은 offset 기준) */
const gainPair = (clip) => defaultPair(clip.offset, clip.offset + clip.length);

/** { kind, id }가 가리키는 그래프. 점, 값 범위, 이름, 저장하기 */
const graphOf = (ref) => {
  if (ref?.kind === 'auto') {
    const track = project.tracks.find((t) => t.id === ref.id);
    const param = paramOf(ref.param || 'volume');
    return track && {
      points: pointsOf(track, param.key), scale: param.scale, name: `'${track.name}' 트랙 ${param.name}`,
      toProject: (t) => t,
      save: (points) => actions.setAutomation(track.id, points, param.key),
    };
  }
  const clip = ref?.kind === 'gain' && clipOf(project, ref.id);
  return clip && {
    points: clip.gain || [], scale: CLIP_GAIN, name: `'${clip.name}' 클립 게인`,
    toProject: (t) => t - clip.offset + clip.start,
    save: (points) => actions.setClipGain(clip.id, points),
  };
};

const copyEnvelope = () => {
  const sel = view.envSel;
  const graph = graphOf(sel);
  if (!graph) return;
  // 트랙 오토메이션은 어느 항목에서 복사했는지도 적어 두어, 같은 항목의 레인에 붙여 넣는다(DJ 효과).
  view.envClipboard = { ...copyRange(graph.points, sel.from, sel.to, graph.scale), param: sel.kind === 'auto' ? sel.param || 'volume' : null };
  view.copied = 'env';
  toast(`${graph.name} 그래프 ${(sel.to - sel.from).toFixed(2)}초 구간을 복사했습니다. 붙여넣을 트랙이나 클립을 고르고 재생선을 옮긴 뒤 Ctrl+V를 누르세요.`, 4500);
};

const deleteEnvSelection = () => {
  const sel = view.envSel;
  const graph = graphOf(sel);
  if (!graph) return;
  graph.save(removeRange(graph.points, sel.from, sel.to));
};

/**
 * Ctrl+V로 붙여 넣을 그래프와 자리(Cakewalk처럼 재생선 위치).
 * 1. 게인 그래프를 켠 트랙의 클립 하나를 골랐으면 그 클립의 게인
 * 2. 고른 트랙(트랙 헤더나 트랙 줄을 누른 트랙)이 게인 그래프를 켰고 재생선 아래에 클립이 있으면 그 클립의 게인,
 *    재생선 아래에 클립이 없지만 그 트랙 클립의 게인 구간을 고르고 있으면 그 클립의 게인
 * 3. 그 밖에는 고른 트랙의 오토메이션(팬 그래프를 복사했으면 Pan, 아니면 Volume)
 * 클립 게인에 붙일 때 재생선이 클립 밖이면 클립 처음에 붙인다.
 */
const pasteTarget = () => {
  const inClip = (clip) => view.playhead >= clip.start && view.playhead < clipEnd(clip);
  const gainOf = (clip) => ({
    ref: { kind: 'gain', id: clip.id },
    at: inClip(clip) ? view.playhead - clip.start + clip.offset : clip.offset,
  });
  const one = selectedClip();
  if (one && view.gainEdit.includes(one.trackId)) return gainOf(one);
  const selClip = view.envSel?.kind === 'gain' ? clipOf(project, view.envSel.id) : null;
  const trackId = view.track ?? (selClip ? selClip.trackId : view.envSel?.id);
  if (!project.tracks.some((t) => t.id === trackId)) return null;
  if (view.gainEdit.includes(trackId)) {
    const under = project.clips.find((clip) => clip.trackId === trackId && inClip(clip));
    if (under) return gainOf(under);
    if (selClip?.trackId === trackId) return gainOf(selClip);
  }
  // 트랙 오토메이션은 복사한 그래프와 같은 종류의 항목에 붙인다(팬은 팬, 볼륨과 클립 게인은 볼륨, DJ 효과는 복사한 항목).
  const copied = view.envClipboard;
  const unit = copied?.unit || 'db';
  const param = unit === 'db' ? 'volume' : copied.param || 'pan';
  return { ref: { kind: 'auto', id: trackId, param }, at: view.playhead };
};

/** 복사한 그래프 구간을 붙여 넣는다. 붙여 넣은 구간을 고른 채로 두어 바로 지우거나 다시 복사할 수 있다. */
const pasteEnvelope = (target = pasteTarget()) => {
  const copied = view.envClipboard;
  if (!copied) return;
  const graph = target && graphOf(target.ref);
  if (!graph) {
    toast('붙여넣을 트랙을 먼저 눌러 고르세요. 클립 게인에 붙이려면 그 트랙의 클립 편집 대상을 Gain으로 고르세요.', 4500);
    return;
  }
  // 값의 뜻이 다른 그래프(dB인 볼륨과 클립 게인, 팬, 필터, 효과 양인 에코와 리버브와 플랜저)끼리는 붙이지 않는다. 예전에 복사한 것은 dB다.
  if ((copied.unit || 'db') !== graph.scale.unit) {
    const kinds = { db: '볼륨이나 클립 게인', pan: '팬', filter: '필터', amount: '에코, 리버브, 플랜저' };
    toast(`${kinds[copied.unit || 'db']} 그래프는 ${kinds[copied.unit || 'db']} 레인에만 붙여넣을 수 있습니다.`, 4000);
    return;
  }
  const { ref, at } = target;
  if (ref.kind === 'auto' && !view.lanes.includes(ref.id)) view.lanes = [...view.lanes, ref.id];   // 붙인 것이 보이게 레인을 편다
  if (view.selection.length) setSelection([]);
  view.envSel = { ...ref, from: at, to: at + copied.length };
  graph.save(pasteRange(graph.points, copied, at, graph.scale));
  toastDone(`${graph.name} 그래프의 ${clock(graph.toProject(at))} 위치에 붙여넣었습니다.`);
};

/* ---------- 템포 (tempo-map.js, tempo-move.js) ---------- */
//
// 한 프로젝트 안에서 마디마다 템포를 다르게 할 수 있다. LCD의 템포는 재생선이 있는 구간의 것이고, 고치면 그 구간만 바뀐다.
// 앞 구간의 템포나 박자를 고쳐 뒤 구간의 마디가 밀리면, 뒤 구간의 클립과 그래프도 함께 옮긴다.

const retime = createRetimer();

/** 템포나 박자(changes)를 바꾼다. message는 알림의 첫 문장이고, 없으면 함께 옮긴 클립이 있을 때만 알린다. */
const applyTempo = (changes, message = '') => {
  const { project: next, moved, playhead } = retime(project, changes, view.playhead);
  view.envSel = null;   // 고른 그래프 구간은 자리가 밀렸을 수 있다.
  if (!engine.isPlaying()) view.playhead = playhead;   // 멈춘 재생선도 있던 마디에 그대로 둔다.
  commit(next, { clips: true });
  const parts = [message, moved && `뒤 구간의 클립 ${moved}개도 마디를 따라 옮겼습니다.`].filter(Boolean);
  if (moved) toast(`${parts.join(' ')} Ctrl+Z로 되돌릴 수 있습니다.`, 4500);
  else if (message) toastDone(`${message} Ctrl+Z로 되돌릴 수 있습니다.`, 3000);
};

/** bar(0부터) 마디의 템포를 바꾸는 메뉴 항목의 글 */
const tempoText = (bar) => (tempoSections(project).some((section) => section.bar === bar)
  ? `${bar + 1}마디 템포 고치기…` : `${bar + 1}마디부터 템포 바꾸기…`);

const removeTempo = (bar) => {
  const before = tempoSections(project).findLast((section) => section.bar < bar);
  applyTempo(withoutTempo(project, bar), `${bar + 1}마디의 템포 바꾸기를 지웠습니다. 앞과 같은 ${bpmText(before.bpm)} BPM입니다.`);
};

/** 템포 바꾸기 창을 열고 bar(0부터) 마디부터의 템포를 바꾼다. */
const editTempo = async (bar) => {
  const result = await tempoDialog.open({ bar, sections: tempoSections(project) });
  if (!result) return;
  if (result.remove) {
    removeTempo(bar);
    return;
  }
  const known = tempoSections(project).find((section) => section.bar === result.bar);
  if (result.bar === bar && known?.bpm === result.bpm) return;   // 그대로다
  // 바꾼 마디를 옮겼으면 원래 자리의 것은 지운다.
  const base = result.bar === bar ? project : { ...project, ...withoutTempo(project, bar) };
  applyTempo({ tempoChanges: base.tempoChanges, ...withTempo(base, result.bar, result.bpm) }, `${result.bar + 1}마디부터 ${bpmText(result.bpm)} BPM으로 바꿨습니다.`);
};

/* ---------- 클립 합치기 ---------- */

const SAME = 1e-3;   // 이보다 작은 차이는 같은 위치로 본다(초).

/**
 * 고른 클립들을 하나로 합칠 수 있는지 보고, 합친 클립을 만든다.
 * 한 클립을 잘라 만든 조각들이 원래 자리 관계를 지키고 있어야 합친다. 그대로 두었거나
 * 함께 옮겼으면 된다. 원본 소리 안의 위치와 트랙 위 위치가 맞아야(start - offset이 같아야) 하고,
 * 같은 트랙, 같은 늘이기 비율과 방식이어야 한다. 사이에 빈 곳이 있으면 원래 소리로 채워진다(gap).
 * 합칠 수 없으면 { reason }을 돌려준다.
 */
const mergePlan = (clips) => {
  if (clips.length < 2) return { reason: 'Ctrl이나 Shift를 누른 채 클립을 두 개 이상 골라 주세요.' };
  const [first] = clips;
  if (clips.some((clip) => clip.sourceId !== first.sourceId)) return { reason: '같은 소리에서 자른 클립만 합칠 수 있습니다.' };
  if (clips.some((clip) => clip.trackId !== first.trackId)) return { reason: '같은 트랙에 있는 클립만 합칠 수 있습니다.' };
  if (clips.some((clip) => Math.abs(clip.ratio - first.ratio) > 1e-6)) return { reason: '늘이기 비율이 같은 클립만 합칠 수 있습니다.' };
  if (clips.some((clip) => pitchOf(clip) !== pitchOf(first))) return { reason: '피치가 같은 클립만 합칠 수 있습니다.' };
  // 원본 그대로인 클립은 방식이 달라도 소리가 같다.
  if (!isPlain(first) && clips.some((clip) => modeKey(clip) !== modeKey(first))) return { reason: '늘이기 방식이 같은 클립만 합칠 수 있습니다.' };
  const anchor = first.start - first.offset;
  if (clips.some((clip) => Math.abs(clip.start - clip.offset - anchor) > SAME)) {
    return { reason: '자른 뒤 따로 옮긴 클립은 합칠 수 없습니다. 자른 그대로 있거나 함께 옮긴 클립만 합칠 수 있습니다.' };
  }
  // clips는 시간 순서다. 앞 클립들의 끝보다 다음 클립이 늦게 시작하면 사이가 빈다.
  let end = clipEnd(first);
  let gap = false;
  clips.slice(1).forEach((clip) => {
    if (clip.start > end + SAME) gap = true;
    end = Math.max(end, clipEnd(clip));
  });
  // 클립 게인 그래프는 조각마다 제 구간의 것을 잇는다. 자른 자리 관계를 지켰으므로 점의 시간 기준(소리 안의 시간)이 모두 같다.
  const gain = joinRanges(clips.map((clip) => ({ points: clip.gain, from: clip.offset, to: clip.offset + clip.length })), CLIP_GAIN);
  // 페이드는 합친 클립의 양 끝에 오는 것만 남는다: 맨 앞 조각의 페이드 인과 맨 뒤 조각의 페이드 아웃
  const last = clips.reduce((a, b) => (clipEnd(b) > clipEnd(a) ? b : a));
  const { fadeIn } = fadesOf(first);
  const { fadeOut } = fadesOf(last);
  return { merged: { ...first, length: end - first.start, gain, fadeIn, fadeOut }, gap };
};

/** 고른 클립들을 하나로 합친다(Ctrl+J). 맨 앞 클립의 이름과 id를 이어 쓴다. */
const mergeSelected = async () => {
  const clips = selectedClips();
  const plan = mergePlan(clips);
  if (plan.reason) {
    toast(plan.reason, 4000);
    return;
  }
  if (plan.gap && !(await confirmAsk('클립 합치기', '클립 사이의 빈 곳에는 잘라 내기 전의 소리가 다시 들어갑니다. 합칠까요?', { ok: '합치기' }))) return;
  const ids = new Set(clips.map((clip) => clip.id));
  const { merged } = plan;
  setSelection([merged.id]);
  library.prepare(merged);
  commit({
    ...project,
    clips: project.clips.flatMap((c) => {
      if (c.id === merged.id) return [merged];
      return ids.has(c.id) ? [] : [c];
    }),
  }, { clips: true });
  toastDone(`클립 ${clips.length}개를 하나로 합쳤습니다. Ctrl+Z로 되돌릴 수 있습니다.`);
};

const setRatio = (ratio) => {
  const clip = selectedClip();
  if (!clip || !Number.isFinite(ratio)) return;
  actions.updateClip(stretchClip(clip, ratio), true);
};

/** 고른 클립들의 늘이기 방식이나 음높이 일관성(change: { stretchMode } 또는 { coherence })을 바꾼다. 실행 취소도 한 번에 된다. */
const setMode = (change) => {
  const clips = selectedClips().map((clip) => ({ ...clip, ...change }));
  clips.forEach((clip) => library.prepare(clip));
  commit(replaceClips(clips), { clips: true });
};

/** 고른 클립을 재생선 자리에서 둘로 자른다(폰 화면의 자르기 단추). 재생선이 클립 밖이면 어떻게 하는지 알린다. */
const cutAtPlayhead = () => {
  const clip = selectedClip();
  if (!clip) return;
  const at = view.playhead;
  if (splitClip(clip, at)) actions.splitClip(clip.id, at);
  else toast('재생선이 고른 클립 위에 있어야 자를 수 있습니다. 위쪽 눈금자를 눌러 자를 자리로 옮기세요.', 4000);
};

/** 고른 클립의 게인 그래프를 통째로 amount dB만큼 옮긴다(폰 화면의 게인 -/+). 소리를 끈 점(-∞)은 그대로 둔다. */
const shiftGain = (amount) => {
  const clip = selectedClip();
  if (!clip) return;
  const points = clip.gain?.length ? clip.gain : gainPair(clip);
  const moved = points.map((p) => (p.db <= CLIP_GAIN.min ? p : { ...p, db: CLIP_GAIN.fit(Math.max(CLIP_GAIN.min + 1, p.db + amount)) }));
  if (moved.some((p, i) => p.db !== points[i].db)) actions.setClipGain(clip.id, moved);
};

/**
 * 폰 화면의 'BPM에 맞추기' 단추. 인스펙터의 맞추기 단추(ins-fit)와 같은 일을 하고, 그 단추가 숨어 있으면 끈다.
 * 원본 템포를 모르면 켜 둔다. 누르면 원본 템포를 넣을 칸을 연다.
 */
const fitState = () => {
  const clip = selectedClip();
  const tempo = clip && clipTempo(project, clip, library.get(clip.sourceId));
  if (!tempo) return { text: 'BPM에 맞추기', disabled: !clip };
  if (tempo.match) return { text: `${bpmText(tempo.target)} BPM`, disabled: true };
  return { text: `${bpmText(tempo.target)} BPM에 맞추기`, disabled: byId('ins-fit').hidden };
};

/** 고른 클립 하나의 피치를 semitones(반음)로 정한다(인스펙터의 피치 칸). */
const setPitch = (semitones) => {
  const clip = selectedClip();
  if (!clip || pitchOf(clip) === semitones) return;
  actions.updateClip(transposeClip(clip, semitones), true);
};

/** 클립의 원본 키와 피치를 조절한 뒤의 키(key.js). 모르면 null */
const keyOfClip = (clip) => clipKey(project, clip, library.get(clip.sourceId), pitchOf(clip));

/**
 * 피치 조절 창을 열고(편집 메뉴, 오른쪽 클릭 메뉴, 여러 개를 골랐을 때 인스펙터 단추), 고른 클립마다 넣은 반음만큼 지금 피치에 더한다.
 * Cakewalk의 Transpose와 같다. +3이면 +2였던 클립은 +5, 0이었던 클립은 +3이 되고, -12 ~ +12를 넘으면 끝 값에서 멈춘다.
 * 창은 마지막에 고른 클립의 지금 값과 키로 열린다. 원본 키를 고쳤으면 그 클립 소리의 원본 키로 함께 남긴다.
 * 피치와 원본 키가 한 번에 바뀌어서 실행 취소도 한 번에 된다.
 */
const transposeSelected = async () => {
  const clips = selectedClips();
  if (!clips.length) return;
  const primary = clipOf(project, view.selected) || clips[0];
  const known = keyOfClip(primary);
  const result = await transposeDialog.open({
    pitch: pitchOf(primary), pitches: clips.map(pitchOf), key: known?.source ?? null, keyFrom: known?.from ?? '',
  });
  if (!result) return;

  // 원본 키를 고쳤으면 project.keys에 남긴다. '모름'을 고르면 직접 고른 값을 지우고 파일 이름이나 추정값으로 돌아간다.
  const keys = { ...project.keys };
  if (result.keyChanged) {
    if (result.key) keys[primary.sourceId] = { ...result.key, from: 'user' };
    else delete keys[primary.sourceId];
  }
  // 창이 열린 사이 프로젝트가 바뀌었을 수도 있으니 같은 클립을 다시 찾는다. 끝 값에 막혀 그대로인 클립은 뺀다.
  const before = pitchOf(clipOf(project, primary.id) || primary);
  const changed = clips.map((clip) => clipOf(project, clip.id))
    .filter(Boolean)
    .map((clip) => transposeClip(clip, pitchOf(clip) + result.amount))
    .filter((clip) => pitchOf(clip) !== pitchOf(clipOf(project, clip.id)));
  if (!changed.length && !result.keyChanged) {
    if (result.amount) toast(`피치는 원본에서 ${MIN_PITCH}부터 +${MAX_PITCH}반음까지라 더 옮길 수 없습니다.`);
    return;
  }
  changed.forEach((clip) => library.prepare(clip));
  commit({ ...replaceClips(changed), keys }, { clips: true });

  // 알림: 몇 반음 올렸는지(내렸는지)와 옮긴 뒤의 키. 클립 하나면 끝 값에 막혀 덜 옮겨졌어도 실제로 옮긴 만큼 적고,
  // 원래 음에서 모두 얼마인지도 적는다.
  const primaryAfter = clipOf(project, primary.id) || primary;
  const after = keyOfClip(primaryAfter);
  const total = pitchOf(primaryAfter);
  const moved = clips.length > 1 ? result.amount : total - before;
  const keyText = after ? `, ${camelotOf(after.key)} ${keyName(after.key)}` : '';
  const totalText = clips.length === 1 && total !== moved ? `(원본에서 ${pitchText(total)}반음)` : '';
  toastDone(changed.length
    ? `${clips.length > 1 ? `클립 ${changed.length}개의 ` : ''}피치를 ${Math.abs(moved)}반음 ${moved > 0 ? '올렸습니다' : '내렸습니다'}${totalText}${keyText}. Ctrl+Z로 되돌릴 수 있습니다.`
    : '원본 키를 바꿨습니다.');
};

/** 여러 클립을 골랐을 때 인스펙터: 개수, 처음부터 끝까지의 범위, 합치기 */
const renderMultiInspector = (clips) => {
  const start = clips[0].start;
  const end = Math.max(...clips.map(clipEnd));
  byId('ins-multi-name').textContent = `클립 ${clips.length}개`;
  byId('ins-multi-start').textContent = `${barsBeats(project, start).split('.').join(' ')}\n${clock(start)}`;
  byId('ins-multi-length').textContent = `${(end - start).toFixed(3)}초`;
  const modes = new Set(clips.map(modeOf));
  byId('ins-multi-mode').value = modes.size > 1 ? '' : modeOf(clips[0]);   // 서로 다르면 '여러 가지'
  const plan = mergePlan(clips);
  byId('ins-merge').disabled = Boolean(plan.reason);
  const note = byId('ins-multi-note');
  note.textContent = plan.reason || (plan.gap ? '사이의 빈 곳은 잘라 내기 전의 소리로 채워집니다.' : '');
  note.hidden = !note.textContent;
  byId('ins-multi-delete-label').textContent = `클립 ${clips.length}개 지우기`;
};

/** 인스펙터의 페이드 길이 칸. 곡선 셀렉트의 id는 뒤에 -shape가 붙는다. */
const FADE_INPUTS = { fadeIn: 'ins-fade-in', fadeOut: 'ins-fade-out' };

const renderInspector = () => {
  const clip = selectedClip();
  const many = view.selection.length > 1 ? selectedClips() : [];
  // 고르기 전과 후의 높이가 같아서, 고를 때 트랙 화면이 밀리지 않는다.
  byId('ins-empty').hidden = Boolean(clip || many.length);
  byId('ins-body').hidden = !clip;
  byId('ins-multi').hidden = !many.length;
  if (many.length) renderMultiInspector(many);
  if (!clip) return;
  byId('ins-name').textContent = clip.name;
  byId('ins-start').textContent = `${barsBeats(project, clip.start).split('.').join(' ')}\n${clock(clip.start)}`;
  byId('ins-length').textContent = `${clip.length.toFixed(3)}초`;
  // 게인: 몇 dB로 정했는지만 한 줄로 보인다. 아무것도 하지 않았거나 그래프 점이 모두 같은 값이면 그 값(0.0 dB),
  // 점마다 값이 다르면 가장 작은 값과 가장 큰 값(-2.0 ~ +0.9 dB). 점 개수는 마우스를 올리면 보인다.
  const gain = clip.gain || [];
  const dbs = gain.length ? gain.map((p) => p.db) : [0];
  const low = dbText(Math.min(...dbs));
  const high = dbText(Math.max(...dbs));
  const gainEl = byId('ins-gain');
  gainEl.textContent = low === high ? low : `${low.replace(/ dB$/, '')} ~ ${high}`;
  gainEl.title = `${gain.length > 1 ? `게인 그래프 점 ${gain.length}개. ` : ''}트랙 헤더의 클립 편집 대상을 'Gain'으로 고르면 클립 위 빨간 선으로 게인을 그립니다.`;
  byId('ins-gain-reset').hidden = isDefault(gain);
  // 페이드: 길이(초)와 곡선. 클립 위쪽 모서리를 끌어 만든 것과 같은 값이다.
  const fades = fadesOf(clip);
  Object.entries(FADE_INPUTS).forEach(([side, id]) => {
    const lengthInput = byId(id);
    if (document.activeElement !== lengthInput) lengthInput.value = fades[side].length.toFixed(2);
    byId(`${id}-shape`).value = fades[side].shape;
  });
  const input = byId('ins-ratio');
  if (document.activeElement !== input) input.value = (clip.ratio * 100).toFixed(2);
  // 늘이기 방식. 어떤 소리에 맞는지는 마우스를 올리면 보이고, 마우스가 없는 폰에서는 칸 아래에 보인다.
  const modeSelect = byId('ins-mode');
  const mode = STRETCH_MODES[modeOf(clip)];
  modeSelect.value = modeOf(clip);
  modeSelect.title = `늘이기 방식: ${mode.label}\n${mode.about}\n지지직거리거나 뭉개져 들리면 소리에 맞는 방식으로 바꿔 보세요. 피치를 조절할 때도 이 방식을 씁니다.`;
  byId('ins-mode-about').textContent = mode.about;
  byId('ins-coherence-row').hidden = !mode.coherence;   // 음높이 일관성은 그 값을 쓰는 방식일 때만 보인다.
  const coherenceInput = byId('ins-coherence');
  if (document.activeElement !== coherenceInput) coherenceInput.value = String(coherenceOf(clip));
  // 피치: 원래 음에서 모두 몇 반음 옮겼는지. 피치 조절 창에서 더한 만큼이 쌓여 보인다.
  const pitch = pitchOf(clip);
  const pitchInput = byId('ins-pitch');
  if (document.activeElement !== pitchInput) pitchInput.value = String(pitch);
  byId('ins-pitch-reset').hidden = !pitch;
  // 키: 피치를 조절한 뒤의 키(카멜롯 이름과 키 이름). 피치를 조절했으면 원본 키도 함께 보인다.
  const key = keyOfClip(clip);
  const keyEl = byId('ins-key');
  keyEl.textContent = key
    ? `${camelotOf(key.key)} ${keyName(key.key)}${pitch ? `\n원본 ${camelotOf(key.source)} ${keyName(key.source)}` : ''}`
    : '모름';
  keyEl.title = key ? `원본 키: ${KEY_FROM[key.from]}. 피치 조절 창에서 고칠 수 있습니다.` : '피치 조절 창에서 원본 키를 고르면 보입니다.';

  // 템포: 원본 템포와 늘인 뒤의 템포, 프로젝트 템포와 같은지
  const tempo = clipTempo(project, clip, library.get(clip.sourceId));
  const bpmInput = byId('ins-bpm');
  if (document.activeElement !== bpmInput) bpmInput.value = tempo ? bpmText(tempo.source) : '';
  // 원본 템포를 어디서 얻었는지(파일 이름, 자동 추정 등)는 칸 아래에 적지 않고 마우스를 올리면 보인다.
  bpmInput.title = tempo
    ? `어디서 얻었는지: ${TEMPO_FROM[tempo.from]}. 값을 고치면 이 소리의 원본 템포로 씁니다.`
    : '원본 템포를 넣으면 늘인 뒤의 템포를 보여 줍니다.';
  const now = byId('ins-tempo');
  const place = tempoSections(project).length > 1 ? '이 구간' : '프로젝트';   // 템포가 여럿이면 클립이 시작하는 구간과 견준다.
  now.textContent = tempo ? `${bpmText(tempo.bpm)} BPM\n${place}${tempo.match ? '과 같음' : '과 다름'}` : '-';
  now.classList.toggle('match', Boolean(tempo?.match));
  now.classList.toggle('off', Boolean(tempo && !tempo.match));
  const fit = byId('ins-fit');
  const fitRatioValue = tempo ? tempo.source / tempo.target : 1;
  fit.hidden = !tempo || tempo.match || fitRatioValue < MIN_RATIO || fitRatioValue > MAX_RATIO;
  fit.textContent = tempo ? `${bpmText(tempo.target)} BPM에 맞추기` : '';
  fit.title = tempo ? `${place} 템포에 맞춥니다. 원본 ${bpmText(tempo.source)} BPM을 ${percentText(fitRatioValue)}로 늘입니다.` : '';
};

/* ---------- 도구 모음 ---------- */

const setPressed = (id, on) => byId(id).setAttribute('aria-pressed', String(on));

/** LCD의 템포: 재생선이 있는 구간의 템포. 고치는 중이면 그대로 둔다. */
const renderTempo = () => {
  const input = byId('bpm');
  const { bar, bpm } = sectionAt(project, view.playhead);
  if (document.activeElement !== input && input.value !== String(bpm)) input.value = String(bpm);
  const title = project.tempoChanges.length ? `재생선이 있는 구간(${bar + 1}마디부터)의 템포. 고치면 이 구간만 바뀝니다.` : '';
  if (input.title !== title) input.title = title;
  // 폰 화면의 시간 줄
  [['ph-bpm', bpmText(bpm)], ['ph-meter', `${project.beatsPerBar}/4`]].forEach(([id, text]) => {
    if (byId(id).textContent !== text) byId(id).textContent = text;
  });
};

const renderBar = () => {
  renderTempo();
  byId('meter').value = String(project.beatsPerBar);
  setPressed('metro', project.metronome);
  setPressed('snap', project.snap);
  setPressed('loop', project.loop.on);
};

const renderAll = () => {
  if (waits(renderAll)) return;
  renderBar();
  renderTitle();
  arranger.render();
  mixer.render();
  pluginWindow.render();
  renderInspector();
  dj.render();
  renderPhone();
};

let lastLcd = '';
const renderLcd = (time) => {
  const text = `${barsBeats(project, time)}|${clock(time)}`;
  if (text === lastLcd) return;
  lastLcd = text;
  // LCD에서는 1.1.000 대신 칸을 띄워 1 1 000으로 보여 준다.
  byId('pos-bars').textContent = barsBeats(project, time).split('.').join(' ');
  byId('pos-time').textContent = clock(time);
  byId('ph-time').textContent = clock(time).slice(0, -2);   // 폰 화면은 좁아 0.1초까지만
  renderTempo();
};

/** 맨 위의 가로 마스터 미터 */
const drawMasterBar = () => {
  const state = mixer.levelOf('master');
  drawLevelBar(byId('master-meter'), state);
  if (!state) return;
  const text = formatDb(state.peak);
  const out = byId('master-db');
  if (out.textContent !== text) out.textContent = text;
  out.classList.toggle('over', state.peak > 0);
};

/* ---------- 저장, 열기, 내보내기 ---------- */

/**
 * 이 브라우저에 쓰지 못한 까닭이 저장 공간인지. 아니면 브라우저가 저장을 받아 주지 않은 것이라, 공간을 비워도 소용이 없다.
 * Safari의 개인정보 보호 창이 그렇다. 소리가 든 프로젝트(Blob)를 IndexedDB에 넣지 못한다(webkit.org/b/156347).
 */
const isFull = (error) => error?.name === 'QuotaExceededError';

/**
 * 저장하려는 칸에 다른 창에서 저장한 버전(other)이 들어 있을 때, 덮어쓸지 둘 다 남길지 묻는다. openedAt은 이 탭이 연 버전이다.
 * @returns {Promise<'keep' | 'over' | 'both'>}
 */
const askOtherWindow = (name, openedAt, other) => askVersions({
  title: '다른 창에서 저장한 버전이 있습니다',
  message: `'${name}' 프로젝트를 브라우저의 다른 탭이나 창에서도 고쳐 저장했습니다. 이 창의 것으로 덮어쓰면 그쪽에서 고친 내용은 사라집니다.`,
  mine: `이 창의 것은 '${name} 사본'`,
  items: [`다른 창에서 저장한 때: ${timeText(other.savedAt)}`, `이 창에서 열거나 저장한 때: ${timeText(openedAt)}`],
  keep: '취소',
});

/** 탭을 저장 목록의 칸에서 떼어 '이름 사본'이라는 아직 저장하지 않은 프로젝트로 돌린다. id는 사본이 들어갈 칸이다. */
const turnToCopy = (tab, id) => {
  Object.assign(stateOf(tab), { saveId: id, savedAt: null, dirty: true });
  nameTabs(id, `${projectOf(tab).name} 사본`);
};

/**
 * 탭의 프로젝트를 제 칸에 쓰고 저장했다고 표시한다. 다른 창에서 고친 버전이 칸에 들어 있으면 덮어쓰기 전에 묻는다.
 * @returns 저장한 칸의 id. 저장하지 못했거나 저장하지 않기로 했으면 null
 */
const writeTab = async (tab) => {
  let saved = projectOf(tab);
  let { saveId: id } = stateOf(tab);
  const { savedAt, savedName } = stateOf(tab);
  let base = savedAt === null ? null : { savedAt, name: savedName };
  let isNew = !id;
  if (isNew) {
    id = newId('p');
    base = null;
    stateOf(tab).saveId = id;
  }
  let entry;
  try {
    for (;;) {
      const result = await putSave(id, saved, packProject(saved, library.all()), { base });
      if (!result.other) {
        entry = result;
        break;
      }
      const { other } = result;
      if (other.savedAt === base?.savedAt) {   // 내용은 그대로이고 이름만 바뀌었다
        followName(tab, other.name);
        saved = projectOf(tab);
        base = { savedAt: other.savedAt, name: other.name };
        continue;
      }
      const choice = await askOtherWindow(saved.name, savedAt, other);
      if (choice === 'keep') return null;
      if (choice === 'over') {
        base = { savedAt: other.savedAt, name: other.name };   // 묻는 사이에 또 바뀌었으면 다시 묻는다
      } else {
        id = newId('p');
        base = null;
        isNew = true;
        turnToCopy(tab, id);
        saved = projectOf(tab);
      }
    }
  } catch (error) {
    if (isNew && stateOf(tab).saveId === id) stateOf(tab).saveId = null;
    toast(isFull(error)
      ? '저장하지 못했습니다. 브라우저 저장 공간이 모자랍니다. 파일 → 저장한 프로젝트에서 안 쓰는 것을 지우거나, 파일 → 파일로 내보내기(.abpm)로 남겨 두세요.'
      : '저장하지 못했습니다. 개인정보 보호 창에서는 저장되지 않을 수 있습니다. 파일 → 파일로 내보내기(.abpm)로 남겨 두세요.', 8000);
    return null;
  }
  // 저장하는 동안 '새 이름으로 저장'을 했거나 목록에서 지웠으면 이 탭은 이제 그 칸의 것이 아니다.
  if (stateOf(tab).saveId === id) {
    Object.assign(stateOf(tab), { savedAt: entry.savedAt, savedName: entry.name });
    if (projectOf(tab) === saved) stateOf(tab).dirty = false;
  }
  renderTitle();
  persistTabs();
  toast(cloudUser
    ? `'${entry.name}' 프로젝트를 저장했습니다. 클라우드에도 올리는 중…`
    : `'${entry.name}' 프로젝트를 저장했습니다. 파일 → 저장한 프로젝트에서 볼 수 있습니다.`);
  saves.refresh();
  uploadSaved(id);
  return id;
};

const saving = new Map();   // 탭 → 저장하는 중인 것 { project, job }

/**
 * 탭을 저장 목록의 제 칸에 저장한다. 처음 저장하면 새 칸을 만든다.
 * 큰 프로젝트는 저장하는 데 시간이 걸려서 그동안 편집하거나 다른 탭으로 갈 수 있다. 그래서 끝났을 때 보이는 탭이 아니라
 * 저장을 시작한 탭에 저장했다고 표시하고, 그사이 고친 것이 있으면 저장하지 않은 상태로 둔다.
 * @returns 저장한 칸의 id. 저장하지 못했으면 null
 */
const saveTab = async (tab) => {
  const running = saving.get(tab);
  if (running) {
    // 저장하는 중에 또 눌렀다. 겹쳐 쓰면 방금 이 창이 저장한 것을 다른 창에서 고친 것으로 잘못 보므로 끝나기를 기다린다.
    const pressed = projectOf(tab);
    const id = await running.job;
    if (pressed === running.project || tab.closed || !stateOf(tab).dirty) return id;   // 그사이 고친 것이 없다
    return saveTab(tab);
  }
  const job = writeTab(tab);
  saving.set(tab, { project: projectOf(tab), job });
  try {
    return await job;
  } finally {
    saving.delete(tab);
  }
};

/** 지금 프로젝트를 저장한다. 열린 탭이 없는 빈 화면에서는 저장할 것이 없다. */
const save = async () => {
  settleTyping();
  return tabs.length ? saveTab(activeTab) : null;
};

/**
 * 저장 목록에 '이름 사본'으로 새 칸을 만들고, 목록 창을 열어 바로 이름을 고칠 수 있게 한다. 원래 칸은 그대로 남는다.
 * 데스크톱 앱(Electron)은 window.prompt를 지원하지 않아서 이름은 목록 창에서 받는다.
 */
const saveCopy = async () => {
  settleTyping();
  Object.assign(view, { saveId: null, savedAt: null, dirty: true });   // 사본은 아직 어디에도 저장하지 않았다
  nameTab(activeTab, `${project.name} 사본`);
  renderTitle();
  const id = await save();
  if (!id) return;
  await saves.open();
  saves.rename(id);
};

const opening = new Set();   // 여는 중인 저장 칸 id

/**
 * 저장 목록의 한 칸을 연다. 이미 탭에 열려 있으면 그 탭으로 가고, 아니면 새 탭에 연다.
 * 열려 있는 탭이라도 그 뒤에 다른 창에서 고쳐 저장했으면 저장된 것으로 바꾼다. 저장하지 않은 내용이 있는 탭은 그대로 둔다.
 */
const openSaved = async (id) => {
  if (opening.has(id)) return;   // 여는 데 오래 걸려 열기를 또 눌렀을 때 두 번 열지 않는다
  opening.add(id);
  let added = null;   // 이 프로젝트를 열려고 만든 탭. 열지 못하면 닫는다.
  try {
    const entry = await getSave(id);
    const opened = tabs.find((tab) => tabInfo(tab).saveId === id);
    if (opened) {
      await selectTab(opened.id);
      const { dirty, savedAt, savedName } = stateOf(opened);
      if (entry?.savedAt === savedAt && entry.name !== savedName) followName(opened, entry.name);
      if (activeTab !== opened || dirty || !entry || entry.savedAt === savedAt) {
        saves.close();
        return;
      }
    }
    if (!entry) {
      toast('저장한 프로젝트를 찾지 못했습니다.');
      saves.refresh();
      return;
    }
    const reused = opened || isPristine();
    const tab = reused ? (await leaveTab()) && activeTab : await addTab();
    if (!tab) return;
    if (!reused) added = tab;
    const loaded = await loadProject(entry.blob, tab, { name: entry.name, saveId: id, savedAt: entry.savedAt });
    if (!loaded) return;
    saves.close();
    tellOpened(`'${entry.name}' 프로젝트를 열었습니다.`, [loaded]);
  } catch (error) {
    if (added && isPristine(added)) await closeTab(added.id, { force: true });
    toast(error?.message || '프로젝트를 열지 못했습니다.', 4000);
  } finally {
    opening.delete(id);
  }
};

/**
 * 탭의 프로젝트 이름을 칸의 이름과 맞춘다. 실행 취소할 수 있는 편집이 아니므로 기록에 있는 프로젝트들의 이름도 함께 바꾼다.
 * 그대로 두면 다른 편집을 실행 취소할 때 옛 이름이 돌아오고, 저장하면 칸의 이름까지 되돌아간다.
 */
const nameTab = (tab, name) => {
  const named = (item) => ({ ...item, name });
  const steps = tab === activeTab ? history : tab.history;
  steps.past = steps.past.map(named);
  steps.future = steps.future.map(named);
  stateOf(tab).savedName = name;
  if (tab === activeTab) {
    project = named(project);
    renderBar();
  } else {
    tab.project = named(tab.project);
  }
};

/** 저장 칸 id를 연 탭들의 이름을 바꾼다. */
const nameTabs = (id, name) => {
  tabs.forEach((tab) => {
    if (stateOf(tab).saveId === id) nameTab(tab, name);
  });
  renderTitle();
};

/** 다른 창에서 이 탭의 칸을 name으로 이름만 바꿨을 때 따라간다. 이 창에서도 이름을 고쳤으면 이 창의 것을 그대로 둔다. */
const followName = (tab, name) => {
  if (projectOf(tab).name === stateOf(tab).savedName) nameTabs(stateOf(tab).saveId, name);
  else stateOf(tab).savedName = name;
};

const renameSaved = async (id, name) => {
  try {
    await renameSave(id, name);
    uploadSaved(id, { quiet: true });   // 클라우드에 있는 것도 새 이름으로 바꾼다.
    nameTabs(id, name);
  } catch {
    toast('이름을 바꾸지 못했습니다.', 4000);
  }
};

const removeSaved = async (id, name) => {
  const note = cloudUser ? ' 클라우드에 저장된 것은 남습니다.' : ' 되돌릴 수 없습니다.';
  if (!(await confirmAsk('프로젝트 지우기', `'${name}' 프로젝트를 이 브라우저의 저장 목록에서 지울까요?${note}`, { ok: '지우기', danger: true }))) return;
  try {
    await deleteSave(id);
    clearFailure(id);
    // 탭에 열려 있는 프로젝트를 지웠으면 탭은 남기고, 저장하지 않은 상태로 둔다.
    if (id === view.saveId) {
      view.saveId = null;
      markDirty();
    }
    tabs.forEach((tab) => {
      if (tab !== activeTab && tab.state.saveId === id) Object.assign(tab.state, { saveId: null, dirty: true });
    });
    renderTabs();
    persistTabs();
    toastDone(`'${name}' 프로젝트를 지웠습니다.`);
  } catch {
    toast('지우지 못했습니다.', 4000);
  }
  saves.refresh();
};

const downloadSaved = async (id) => {
  const entry = await getSave(id).catch(() => null);
  if (entry) download(entry.blob, `${safeName(entry.name)}${EXTENSION}`);
};

/* ---------- 클라우드 ---------- */
//
// 저장은 늘 이 브라우저에 먼저 하고, 로그인해 있으면 그 칸을 클라우드에도 올린다(자동 저장).
// 로그인하기 전에 저장해 둔 칸은 말없이 올리지 않는다. 클라우드에서 일부러 지운 프로젝트가
// 이 브라우저에 남아 있다고 다시 올라가면 안 되기 때문이다. 대신 직접 로그인할 때 올릴지 묻는다(offerSync).
// 로그아웃할 때는 이 브라우저에 남은 것도 지울지 묻는다(공용 컴퓨터).

let cloudUser = null;
const uploads = new Map();        // 칸 id → 올리는 중인 작업
const uploadAgain = new Set();    // 올리는 동안 다시 저장해서, 끝나면 최신 내용으로 한 번 더 올릴 칸
const failedUploads = new Set();  // 올리지 못한 칸. 목록에 '저장 실패'로, 메뉴 줄에 빨간 구름으로 보인다.
const declined = new Map();       // 클라우드 것을 덮어쓰지 않기로 한 칸 id → 그때 클라우드에 있던 버전. 저장할 때마다 같은 것을 또 묻지 않는다.

/**
 * 메뉴 줄 오른쪽 계정 메뉴. 지금 어디에 저장되는지는 툴팁과 펼친 메뉴에서 알린다.
 * 로그인 전: '로그인'. 뒤: 클라우드 상태 아이콘(저장됨/올리는 중/실패), 사진(없으면 첫 글자), 이름.
 */
const renderAccount = () => {
  const avatar = byId('mb-avatar');
  const top = byId('mb-user');
  const icon = byId('mb-cloud-icon');
  let state = 'local';
  if (cloudUser) state = uploads.size ? 'busy' : failedUploads.size ? 'fail' : 'ok';
  top.dataset.state = state;
  icon.querySelector('use').setAttribute('href', `img/studio-icons.svg#${{ ok: 'cloud-check', busy: 'cloud-up', fail: 'alert' }[state] ?? 'cloud-up'}`);
  icon.style.display = cloudUser ? '' : 'none';
  byId('mb-user-name').textContent = cloudUser ? cloudUser.name : '로그인';
  const status = {
    ok: '저장하면 클라우드에도 자동으로 저장됩니다.',
    busy: '클라우드에 올리는 중입니다…',
    fail: '클라우드에 올리지 못한 프로젝트가 있습니다. 저장한 프로젝트 창에서 확인하세요.',
  }[state];
  top.title = cloudUser
    ? `${cloudUser.name} (${cloudUser.email})\n${status}`
    : '지금은 이 브라우저에만 저장됩니다. Google 계정으로 로그인하면 클라우드에도 저장되어 다른 컴퓨터에서 받을 수 있습니다.';
  avatar.replaceChildren();
  if (cloudUser) {
    const initial = document.createTextNode([...cloudUser.name.trim()][0]?.toUpperCase() ?? '?');
    if (cloudUser.photo) {
      // Google 사진 주소는 다른 사이트에서 부를 때 참조 주소를 보내면 막는 경우가 있다.
      const img = Object.assign(document.createElement('img'), { src: cloudUser.photo, alt: '', referrerPolicy: 'no-referrer' });
      img.addEventListener('error', () => avatar.replaceChildren(initial));
      avatar.append(img);
    } else {
      avatar.append(initial);
    }
  }
  byId('mb-user-email').textContent = cloudUser
    ? `${cloudUser.email} · ${status}`
    : '로그인하지 않으면 이 브라우저에만 저장됩니다.';
  byId('mb-account').querySelectorAll('[data-signed-in]').forEach((el) => { el.hidden = !cloudUser; });
  byId('mb-account').querySelector('[data-act="sign-in"]').hidden = Boolean(cloudUser);
};

/** 칸을 클라우드 것으로 바꾸거나 지워서 올릴 것이 없어졌을 때, 올리지 못했다는 표시를 지운다. */
const clearFailure = (id) => {
  if (failedUploads.delete(id)) renderAccount();
};

/** 이 브라우저의 칸(local)들 가운데 클라우드(remote)에 없는 내용이 있는 것 */
const unsyncedOf = (local, remote) => local.filter((item) => onlyHere(item, remote.find(({ id }) => id === item.id)));

/**
 * 직접 로그인했을 때, 클라우드에 없는 내용이 있는 칸이 있으면 올릴지 묻는다. 너무 커서 올릴 수 없는 칸은 묻지 않는다.
 * 새로고침으로 로그인 상태가 이어질 때는 묻지 않는다.
 */
const offerSync = async () => {
  try {
    const pending = unsyncedOf(...await Promise.all([listSaves(), listCloud()])).filter((item) => !isTooBig(item));
    if (!pending.length) return;
    const upload = await confirmAsk(
      '클라우드에 올리기',
      `클라우드에 올리지 않은 내용이 있는 프로젝트가 ${pending.length}개 있습니다. 클라우드에 올릴까요?`,
      { ok: '올리기', cancel: '나중에', items: pending.map((item) => item.name) },
    );
    if (!upload) return;
    toast(`프로젝트 ${pending.length}개를 클라우드에 올리는 중…`, 60000);
    let done = 0;
    for (const item of pending) {
      if (await uploadSaved(item.id, { quiet: true, again: true })) done += 1;
    }
    toast(done === pending.length
      ? `프로젝트 ${done}개를 클라우드에 올렸습니다.`
      : `${pending.length}개 중 ${done}개를 올렸습니다. 나머지는 저장한 프로젝트 창에서 다시 저장해 주세요.`, 4000);
  } catch (error) {
    toast(cloudMessage(error, '클라우드와 맞추지 못했습니다.'), 4000);
  }
};

/** Google로 로그인하고, 이 브라우저에만 있는 프로젝트를 올릴지 묻는다. 실패는 알리고 다시 던진다(창 안 메시지용). */
const signInAndSync = async () => {
  await signIn();
  // 로그인 상태가 바뀌었다는 알림(watchUser)이 이 뒤에 올 수 있어 잠깐 기다린다.
  for (let i = 0; i < 20 && !cloudUser; i += 1) await new Promise((r) => { setTimeout(r, 50); });
  if (cloudUser) await offerSync();
};

const signInFromMenu = async () => {
  try {
    await signInAndSync();
  } catch (error) {
    const message = cloudMessage(error, '로그인하지 못했습니다.');
    if (message) toast(message, 4000);
  }
};

let leaving = false;   // 다 물었거나(계산기로 가기, 창 닫기) 지우고 새로고침할 때는 '저장하지 않은 내용' 경고를 띄우지 않는다.

/**
 * 이 브라우저에 남는 사용자의 것들. 로그아웃할 때 있으면(count) 지울지 묻고, 지우기로 하면 모두 지운다(clear).
 * 사용자가 만들거나 가져온 것을 이 브라우저에 새로 저장하게 되면 여기에도 더한다. 화면 배치 같은 설정은 남긴다.
 */
const BELONGINGS = [
  { count: async () => (await listSaves()).length, clear: clearSaves, text: (n) => `저장한 프로젝트 ${n}개` },
  { count: countSongs, clear: clearSongs, text: (n) => `믹스에 가져온 곡 ${n}개 (이 브라우저에만 있음)` },
  { count: countPads, clear: clearPads, text: (n) => `패드에 넣은 소리 ${n}개 (이 브라우저에만 있음)` },
  { count: countFolders, clear: forgetFolder, text: () => '샘플 폴더 연결 (폴더 안의 파일은 남음)' },
];

/** 올리는 중인 것이 끝나기를 기다린다. 먼저 로그아웃하거나 탈퇴하면 올리다 만다. */
const finishUploads = async () => {
  if (!uploads.size) return;
  toast('클라우드에 올리는 중인 프로젝트가 끝나기를 기다리는 중…', 60000);
  await Promise.allSettled([...uploads.values()]);
};

/**
 * 이 브라우저의 것을 지우기 전에, 지우면 잃는 것을 묻는다. 그만두면 false(로그아웃도 하지 않는다).
 * 저장하지 않은 탭은 저장할지 묻는다. 아직 로그인해 있어서 저장하면 클라우드에도 올라간다.
 */
const confirmWipe = async () => {
  if (!(await confirmLeave())) return false;
  await finishUploads();
  // 클라우드 목록을 못 불러왔으면 모두 클라우드에 없는 것으로 보고 경고한다.
  const unsynced = unsyncedOf(...await Promise.all([listSaves().catch(() => []), listCloud().catch(() => [])]));
  return !unsynced.length || confirmAsk(
    '되돌릴 수 없습니다',
    `이 브라우저의 프로젝트 ${unsynced.length}개에는 클라우드에 올리지 않은 내용이 있습니다. 지우면 그 내용은 되돌릴 수 없습니다. 그래도 지울까요?`,
    { ok: '모두 지우고 로그아웃', danger: true, items: unsynced.map((item) => item.name) },
  );
};

/**
 * 로그아웃한다. 이 브라우저에 사용자의 것이 남아 있으면 함께 지울지 묻는다(공용 컴퓨터). 없으면 묻지 않는다.
 * 지우면 화면에 남은 작업도 보이지 않게 새로고침한다.
 */
const signOutAndAsk = async () => {
  await finishUploads();
  const left = (await Promise.all(BELONGINGS.map(async ({ count, text }) => {
    const n = await count().catch(() => 0);
    return n ? text(n) : null;
  }))).filter(Boolean);
  const choice = left.length ? await ask({
    title: '로그아웃',
    message: '이 브라우저에 아래 것들이 남아 있습니다. 로그아웃하면서 함께 지울까요?\n\n'
      + '내 컴퓨터라면 남겨 두고, 공용 컴퓨터라면 지우세요. 클라우드에 저장된 프로젝트는 어느 쪽이든 남습니다.',
    items: left,
    buttons: [
      { label: '취소', value: 'cancel' },
      { label: '지우고 로그아웃', value: 'wipe', kind: 'danger' },
      { label: '남겨 두고 로그아웃', value: 'keep', kind: 'default' },
    ],
    cancelValue: 'cancel',
  }) : 'keep';
  if (choice === 'cancel') return;
  const wipe = choice === 'wipe';
  if (wipe && !(await confirmWipe())) return;
  try {
    await signOut();
  } catch (error) {
    toast(cloudMessage(error, '로그아웃하지 못했습니다.'), 4000);
    return;
  }
  if (!wipe) {
    toast('로그아웃했습니다. 이제 저장하면 이 브라우저에만 저장됩니다.', 4000);
    return;
  }
  const results = await Promise.allSettled(BELONGINGS.map(({ clear }) => clear()));
  if (results.some(({ status }) => status === 'rejected')) {
    // 남은 것이 있는데 다 지운 줄 알고 자리를 떠나면 안 되므로, 화면을 그대로 두고 알린다.
    toast('로그아웃했지만 이 브라우저에 남은 것을 다 지우지 못했습니다. 브라우저 설정에서 이 사이트의 데이터를 지워 주세요.', 10000);
    return;
  }
  try {
    localStorage.removeItem(TABS_KEY);   // 다음에 다시 열 탭들. 함께 열어 둔 다른 창은 이것이 지워진 것을 보고 새로고침한다.
  } catch {
    // 지우지 못해도 칸이 없으니 열 것이 없다.
  }
  leaving = true;
  window.location.reload();
};

let withdrawing = false;   // 탈퇴하며 지우는 동안. 그사이 저장해도 클라우드에 다시 올리지 않는다(uploadSaved).

/**
 * 회원 탈퇴. 클라우드에 올린 프로젝트와 이 서비스의 계정을 모두 지운다. 이 브라우저에 저장한 것은 그대로 둔다.
 * 클라우드에만 있는 것은 다시 볼 수 없으므로 목록으로 보이고 묻는다.
 */
const withdraw = async () => {
  await finishUploads();
  try {
    const [local, remote] = await Promise.all([listSaves().catch(() => []), listCloud()]);
    const onlyThere = remote.filter((item) => {
      const mine = local.find(({ id }) => id === item.id);
      return !mine || onlyInCloud(mine, item);
    });
    if (!(await confirmAsk(
      '회원 탈퇴',
      `클라우드에 저장한 프로젝트 ${remote.length}개와 계정 정보(이메일, 이름, 프로필 사진 주소)를 모두 지웁니다. 되돌릴 수 없습니다. `
        + 'Google 계정과 이 브라우저에 저장한 것은 그대로 남습니다. 본인인지 확인하려고 Google 로그인 창이 한 번 더 뜹니다.'
        + (onlyThere.length ? '\n\n아래 프로젝트의 내용은 클라우드에만 있어서 다시 볼 수 없게 됩니다. 필요하면 먼저 이 브라우저로 가져오세요.' : ''),
      { ok: '탈퇴하기', danger: true, items: onlyThere.map((item) => item.name) },
    ))) return;
    withdrawing = true;
    await confirmUser();
    await finishUploads();   // 묻는 창이 뜨기 전에 저장했으면 아직 올리는 중일 수 있다. 지운 뒤에 다 올라가면 프로젝트가 남는다.
    toast('클라우드에 있는 것을 지우는 중…', 60000);
    await deleteAccount();
    forgetAllSynced();
    toast('탈퇴했습니다. 클라우드에 있던 것을 모두 지웠습니다. 이제 저장하면 이 브라우저에만 저장됩니다.', 5000);
  } catch (error) {
    const message = cloudMessage(error, '탈퇴하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.');
    if (message) toast(message, 5000);
  } finally {
    withdrawing = false;
    saves.refresh();
  }
};

if (cloudEnabled) {
  byId('mb-account').hidden = false;
  renderAccount();
  // 계정 메뉴를 열면 로그인 단추가 보인다. 폰의 메뉴 서랍에서는 계정 묶음을 펼칠 때다(createPhone의 onGroup).
  byId('mb-account').addEventListener('focusin', () => { if (!cloudUser) prepareSignIn(); });
  watchUser((user) => {
    cloudUser = user;
    if (!user) {
      failedUploads.clear();
      declined.clear();
    }
    renderAccount();
  }).catch(() => {});
  // 다른 창에서 이 브라우저의 것을 지우고 로그아웃했다. 이 창에 열어 둔 것도 남지 않게 새로고침한다. 저장하지 않은 것이 있으면 브라우저가 먼저 묻는다.
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === TABS_KEY && newValue === null) window.location.reload();
  });
}

/**
 * 같은 프로젝트의 다른 버전이 이미 있을 때, 덮어쓸지 둘 다 남길지 묻는다. 둘 다 남기면 mine이 사본이 된다. keep은 그대로 두는 단추의 글이다.
 * @returns {Promise<'keep' | 'over' | 'both'>}
 */
const askVersions = ({ title, message, mine, items, keep }) => ask({
  title,
  message: `${message}\n\n둘 다 남기면 ${mine}이 됩니다.`,
  items,
  buttons: [
    { label: keep, value: 'keep' },
    { label: '덮어쓰기', value: 'over', kind: 'danger' },
    { label: '둘 다 남기기', value: 'both', kind: 'default' },
  ],
  cancelValue: 'keep',
});

/** 이 브라우저의 칸(local)과 클라우드에 있는 것(remote)이 다를 때 묻는다. 이름이 다르면 이름도 보인다. */
const askCloudVersions = (local, remote, options) => {
  const label = ({ name, savedAt }) => `${sameName(local, remote) ? '' : `'${name}', `}${timeText(savedAt)}`;
  return askVersions({
    mine: `이 브라우저의 것은 '${local.name} 사본'`,
    items: [`클라우드: ${label(remote)}`, `이 브라우저: ${label(local)}`],
    ...options,
  });
};

/**
 * 이 브라우저의 칸을 '이름 사본'이라는 새 칸으로 옮긴다. 그 칸을 연 탭도 사본을 따라간다. 원래 이름과 id는 클라우드에 있는 것이 쓴다.
 * @returns 새 칸의 id
 */
const moveToCopy = async ({ id, name }) => {
  const copy = { id: newId('p'), name: `${name} 사본` };
  await moveSave(id, copy);
  tabs.forEach((tab) => {
    if (stateOf(tab).saveId === id) stateOf(tab).saveId = copy.id;
  });
  nameTabs(copy.id, copy.name);
  persistTabs();
  return copy.id;
};

/**
 * 칸(entry)을 올려도 되는지. 다른 컴퓨터에서 고친 것이 클라우드에 있으면 덮어쓸지 묻는다.
 * again이 아니면, 덮어쓰지 않기로 했던 것은 다시 묻지 않고 그대로 둔다.
 * @returns {Promise<'keep' | 'over' | 'both'>}
 */
const settleUpload = async (entry, again) => {
  const remote = await findCloud(entry.id);
  if (!onlyInCloud(entry, remote)) return 'over';
  if (!again && declined.get(entry.id) === remote.savedAt) return 'keep';
  const choice = await askCloudVersions(entry, remote, {
    title: '클라우드에 다른 버전이 있습니다',
    message: `'${entry.name}' 프로젝트를 다른 컴퓨터나 브라우저에서도 고쳐 클라우드에 저장했습니다. 이 브라우저의 것으로 덮어쓰면 그쪽에서 고친 내용은 클라우드에서 사라집니다.`,
    keep: '나중에',
  });
  if (choice === 'keep') declined.set(entry.id, remote.savedAt);
  return choice;
};

/**
 * id 칸을 클라우드에 올린다. 로그인하지 않았으면 아무것도 하지 않는다. 다른 컴퓨터에서 고친 것이 클라우드에 있으면 덮어쓰기 전에 묻는다.
 * quiet면 다 올렸다고 알리지 않는다. again이면 덮어쓰지 않기로 했던 것도 다시 묻는다(사용자가 직접 올리라고 했을 때).
 */
const uploadSaved = (id, { quiet = false, again = false } = {}) => {
  if (!cloudUser || withdrawing) return Promise.resolve(false);
  if (uploads.has(id)) {
    uploadAgain.add(id);
    return uploads.get(id);
  }
  const job = (async () => {
    failedUploads.delete(id);
    try {
      let entry;
      do {
        uploadAgain.delete(id);
        entry = await getSave(id);
        if (!entry) return false;   // 그사이 이 브라우저에서 지웠으면 올리지 않는다.
        if (isTooBig(entry)) {
          failedUploads.add(id);
          toast(`'${entry.name}' 프로젝트는 이 브라우저에만 저장되어 있습니다. 클라우드에는 200MB 미만인 프로젝트만 올릴 수 있습니다(지금 ${sizeText(entry.size)}).`, 6000);
          return false;
        }
        const choice = await settleUpload(entry, again);
        if (choice === 'both') return uploadSaved(await moveToCopy(entry), { quiet });
        if (choice === 'keep') {
          failedUploads.add(id);
          toast(`'${entry.name}'은(는) 이 브라우저에만 저장되어 있습니다. 클라우드에 있는 다른 버전은 그대로 두었습니다. 저장한 프로젝트 창에서 다시 정할 수 있습니다.`, 5000);
          return false;
        }
        await uploadCloud(entry);
        markSynced(entry);
      } while (uploadAgain.has(id));
      if (!quiet) toast(`'${entry.name}' 프로젝트를 클라우드에도 저장했습니다.`);
      return true;
    } catch (error) {
      failedUploads.add(id);
      toast(cloudMessage(error, '클라우드에 올리지 못했습니다. 저장한 프로젝트 창에서 다시 시도할 수 있습니다.'), 5000);
      return false;
    } finally {
      uploads.delete(id);
      saves.refresh();
      renderAccount();
    }
  })();
  uploads.set(id, job);
  saves.refresh();
  renderAccount();
  return job;
};

const receiveCloud = async (item) => {
  // 다른 탭에 열려 있으면 그 탭으로 가서 받는다. 그 탭이 옛 내용으로 남아 있다가 저장하면 받은 것을 덮어쓰기 때문이다.
  const opened = tabs.find((tab) => tab !== activeTab && tabInfo(tab).saveId === item.id);
  if (opened) {
    await selectTab(opened.id);
    if (activeTab !== opened) return;
  }
  const local = await getSave(item.id).catch(() => null);
  const choice = local && onlyHere(local, item) ? await askCloudVersions(local, item, {
    title: '이 브라우저에 다른 버전이 있습니다',
    message: `이 브라우저의 '${local.name}' 프로젝트에 클라우드에 올리지 않은 내용이 있습니다. 클라우드에 있는 것으로 덮어쓰면 그 내용은 사라집니다.`,
    keep: '취소',
  }) : 'over';
  if (choice === 'keep') return;
  if (choice === 'over' && item.id === view.saveId && view.dirty && !(await confirmAsk(
    '클라우드에서 받기',
    '지금 연 프로젝트에 저장하지 않은 내용이 있습니다. 클라우드 것으로 바꿀까요?',
    { ok: '바꾸기', danger: true },
  ))) return;
  const before = new Map(tabs.map((tab) => [tab, projectOf(tab)]));   // 받는 동안 고친 것이 있는지 가릴 때 쓴다(loadProject)
  try {
    if (choice === 'both') uploadSaved(await moveToCopy(local), { quiet: true });
    const blob = await downloadCloud(item.id);
    const { other } = await putSave(item.id, { ...await readProject(blob), name: item.name }, blob, {
      savedAt: item.savedAt,
      base: choice === 'both' || !local ? null : { savedAt: local.savedAt },
    }).catch((error) => {
      // 받기는 했지만 이 브라우저에 쓰지 못했다. 클라우드나 인터넷 탓으로 알리지 않는다.
      throw Object.assign(new Error('not stored'), {
        userMessage: isFull(error)
          ? '가져오지 못했습니다. 브라우저 저장 공간이 모자랍니다. 이 브라우저의 저장 목록에서 안 쓰는 것을 지우고 다시 가져와 주세요.'
          : '가져오지 못했습니다. 개인정보 보호 창에서는 저장되지 않을 수 있습니다. 일반 창에서 다시 가져와 주세요.',
      });
    });
    if (other) {
      toast(`가져오는 동안 '${other.name}' 프로젝트를 저장해서, 저장한 것을 그대로 두었습니다. 다시 가져와 주세요.`, 5000);
      return;
    }
    markSynced(item);
    clearFailure(item.id);
    // 탭에 열려 있는 프로젝트를 받았으면 그 탭도 받은 것으로 바꾼다. 받는 동안 새로 연 탭(before에 없다)은 고쳤다고 보고 남긴다.
    const tab = tabs.find((t) => tabInfo(t).saveId === item.id);
    const opened = tab && await loadProject(blob, tab, { name: item.name, saveId: item.id, savedAt: item.savedAt, before: before.get(tab) ?? null });
    tellOpened(`'${item.name}' 프로젝트를 이 브라우저 저장 목록으로 가져왔습니다.`, opened ? [opened] : [], toast);
  } catch (error) {
    toast(cloudMessage(error, '클라우드에서 받지 못했습니다.'), 6000);
  }
};

const removeCloud = async (item) => {
  if (!(await confirmAsk('클라우드에서 지우기', `'${item.name}' 프로젝트를 클라우드에서 지울까요? 이 브라우저의 저장 목록에 있는 것은 남습니다.`, { ok: '지우기', danger: true }))) return;
  try {
    await deleteCloud(item.id);
    toastDone(`'${item.name}' 프로젝트를 클라우드에서 지웠습니다.`);
  } catch (error) {
    toast(cloudMessage(error, '클라우드에서 지우지 못했습니다.'), 4000);
  }
};

const saves = createSaves(byId('saves'), {
  list: listSaves,
  currentId: () => view.saveId,
  openIds: () => new Set(tabs.map((tab) => tabInfo(tab).saveId).filter(Boolean)),
  open: openSaved,
  save,
  rename: renameSaved,
  remove: removeSaved,
  download: downloadSaved,
}, cloudEnabled ? {
  watchUser,
  prepareSignIn,
  signIn: signInAndSync,
  signOut: signOutAndAsk,
  list: listCloud,
  upload: (id) => uploadSaved(id, { again: true }),
  uploading: (id) => uploads.has(id),
  failed: (id) => failedUploads.has(id),
  receive: receiveCloud,
  remove: removeCloud,
  message: cloudMessage,
} : null);

/* ---------- 탭: 여러 프로젝트를 열어 두고 오간다 ---------- */
//
// 지금 탭의 상태는 늘 project, history, view에 있다. 다른 탭으로 바꿀 때 지금 상태를 탭에 넣어 두고(stash),
// 고른 탭의 상태를 꺼낸다(restore). 소리(library)와 복사한 클립은 모든 탭이 함께 쓴다.
// 그래서 한 탭에서 복사한 클립을 다른 탭에 붙여넣을 수 있다.
//
// 믹스는 프로젝트와 상관없는 모드라서 프로젝트 탭 옆에 제 탭을 하나 갖는다. tabs에는 넣지 않고 djTab으로만 기억한다.
// 믹스 탭을 보는 동안에도 activeTab은 마지막에 보던 프로젝트이고, 그 탭을 누르면 돌아온다. 보이고 감추는 일은 showDj가 한다.

const TABS_KEY = 'acapella-playground-tabs';   // 다음에 다시 열 탭들 (저장 목록 칸 id)
const TAB_FIELDS = ['selection', 'selected', 'lanes', 'gainEdit', 'track', 'djTrack', 'playhead', 'playFrom', 'dirty', 'saveId', 'savedAt', 'savedName', 'pps', 'envSel'];

const makeTab = (tabProject = createProject(calculator.bpm.bi)) => ({
  id: newId('tab'),
  project: tabProject,
  history: { past: [], future: [] },
  state: { selection: [], selected: null, lanes: [], gainEdit: [], track: null, djTrack: null, playhead: 0, playFrom: 0, dirty: false, saveId: null, savedAt: null, savedName: null, pps: view.pps, envSel: null, scroll: [0, 0] },
});

// 처음에는 열린 탭이 없는 빈 화면으로 시작한다. 지난번에 열어 둔 탭이 있으면 아래 시작 부분에서 다시 연다.
// activeTab은 탭 줄에 없는 빈 프로젝트다(adoptTab 참고).
const tabs = [];
let activeTab = makeTab(project);

const DJ_TAB = 'dj-mode';   // 탭 줄에서 쓰는 믹스 탭의 id
let djTab = false;          // 믹스 탭이 있는지. 믹스를 열면 생기고, 프로젝트 탭으로 옮겨 가도 닫을 때까지 남는다.

/** 탭의 이름과 상태. 지금 탭은 화면에 쓰는 값을, 다른 탭은 넣어 둔 값을 읽는다. */
const tabInfo = (tab) => (tab === activeTab
  ? { name: project.name, dirty: view.dirty, saveId: view.saveId, clips: project.clips.length }
  : { name: tab.project.name, dirty: tab.state.dirty, saveId: tab.state.saveId, clips: tab.project.clips.length });

/** 닫으면 잃는 내용이 있는지. 이름만 바꿔도 저장하지 않은 내용으로 본다. */
const hasUnsaved = (tab) => tabInfo(tab).dirty;

/** 탭의 지금 프로젝트 */
const projectOf = (tab) => (tab === activeTab ? project : tab.project);

/** 탭의 지금 상태(TAB_FIELDS). 저장하지 않은 내용이 있는지(dirty)와 저장 칸(saveId)도 여기에 있다. */
const stateOf = (tab) => (tab === activeTab ? view : tab.state);

/** 탭의 프로젝트를 바꾼다. 실행 취소할 수 있다. 지금 탭은 화면과 소리에도 반영하고(commit), 다른 탭은 넣어 둔 것을 바꾼다. */
const commitTo = (tab, next, options) => {
  if (tab === activeTab) {
    commit(next, options);
    return;
  }
  adoptTab(tab);
  remember(tab.project, tab.history);
  tab.project = next;
  tab.state.dirty = true;
  renderTabs();
};

const renameTab = (id, name) => {
  const tab = tabs.find((t) => t.id === id);
  if (tab) commitTo(tab, { ...projectOf(tab), name });
};

const pickTab = (id) => (id === DJ_TAB ? showDj(true) : selectTab(id));
const dropTab = (id) => (id === DJ_TAB ? closeDj() : closeTab(id));

const tabStrip = createTabs(byId('tabstrip'), {
  select: pickTab,
  close: dropTab,
  // + 단추와 탭 줄 빈 곳 더블클릭도 메뉴의 '새 프로젝트'처럼 설정 창을 먼저 연다.
  add: () => newProject(),
  rename: renameTab,
  redraw: () => renderTabs(),
});

/** 탭 줄에 그릴 탭들. 폰 화면의 메뉴 서랍도 이 목록을 보인다. */
const tabList = () => {
  const inDj = isDjMode();
  const strip = tabs.map((tab) => {
    const info = tabInfo(tab);
    return { id: tab.id, title: info.name, dirty: info.dirty, active: tab === activeTab && !inDj };
  });
  if (djTab) strip.push({ id: DJ_TAB, title: '믹스', dirty: false, active: inDj, icon: 'dj', fixed: true });
  return strip;
};

const renderTabs = () => {
  if (waits(renderTabs)) return;
  const inDj = isDjMode();
  const strip = tabList();
  tabStrip.render(strip);
  byId('ptab-row').hidden = !strip.length;
  // 프로젝트 탭을 모두 닫으면 작업 화면 대신 빈 화면을 보인다. 믹스는 프로젝트가 없어도 그대로 쓴다.
  const empty = !tabs.length;
  byId('no-project').hidden = !empty || inDj;
  document.body.classList.toggle('no-tabs', empty && !inDj);
  document.body.classList.toggle('dj-only', empty && inDj);
  // 퍼포먼스도 접어, 다음에 연 프로젝트가 느닷없이 그 화면으로 열리지 않게 한다.
  if (empty) closeTimeline();
  renderPhone();
};

/**
 * 탭을 모두 닫으면 activeTab은 탭 줄에 없는 빈 프로젝트가 된다(빈 화면).
 * 그 상태에서 프로젝트를 열거나 무언가 바꾸면 이 함수로 그 프로젝트를 탭 줄에 올린다.
 */
const adoptTab = (tab = activeTab) => {
  if (tabs.includes(tab)) return;
  tabs.push(tab);
  renderTitle();
  persistTabs();
};

/**
 * 저장해 둔 탭들을 기억한다. 다음에 열면 이 탭들을 다시 연다. 저장하지 않은 탭은 기억하지 않는다.
 * title은 다시 열 지금 탭의 문서 제목이다. playground.html이 스크립트를 받기 전에 미리 넣어 둔다.
 */
const persistTabs = () => {
  // 지난번 탭들을 다시 여는 동안에는 기억한 목록을 건드리지 않는다. 소리를 푸는 도중에는 탭이 덜 열렸거나
  // 저장 칸 id가 아직 없어서, 이때 쓰면 목록이 비고 그 사이 새로고침하면 빈 화면으로 나가 버린다. 다 열고 나서 한 번 쓴다.
  if (restoringTabs) return;
  try {
    const ids = tabs.map((tab) => tabInfo(tab).saveId).filter(Boolean);
    const title = view.saveId && ids.includes(view.saveId) ? `${project.name} - 플레이그라운드` : null;
    localStorage.setItem(TABS_KEY, JSON.stringify({ ids, active: view.saveId, title }));
  } catch {
    // 기억하지 못하면 다음에 빈 프로젝트로 시작할 뿐이다.
  }
};

/**
 * 지금 탭의 트랙 화면을 어디까지 밀어 두었는지 적어 두고(keepScroll) 그 자리로 되돌린다(applyScroll).
 * 믹스에서는 트랙 화면이 숨어 있어 재지도 옮기지도 못한다. 그래서 믹스로 갈 때 적어 두고 나올 때 되돌린다(showDj).
 */
const keepScroll = () => {
  if (isDjMode()) return;
  const arrangerEl = byId('arranger');
  activeTab.state.scroll = [arrangerEl.scrollLeft, arrangerEl.scrollTop];
};
const applyScroll = () => {
  if (isDjMode()) return;
  drawNow();   // 트랙 화면의 폭이 이 프로젝트에 맞아야 그 자리까지 밀린다
  const arrangerEl = byId('arranger');
  [arrangerEl.scrollLeft, arrangerEl.scrollTop] = activeTab.state.scroll;
};

/** 지금 탭(activeTab)의 상태를 탭에 넣어 둔다. */
const stash = () => {
  endTurn();
  activeTab.project = project;
  activeTab.history = { past: history.past, future: history.future };
  TAB_FIELDS.forEach((key) => { activeTab.state[key] = view[key]; });
  keepScroll();
};

const restore = (tab) => {
  activeTab = tab;
  project = tab.project;
  history.past = tab.history.past;
  history.future = tab.history.future;
  TAB_FIELDS.forEach((key) => { view[key] = tab.state[key]; });
  mixBase = null;
  engine.syncMix();
  engine.refresh();
  renderAll();
  applyScroll();
  saves.refresh();
  persistTabs();
};

/** 지금 프로젝트의 재생을 멈추고, 그 트랙으로 나던 DJ 패드 소리도 멈춘다. 믹스의 덱은 프로젝트와 상관없어 그대로 둔다. */
const stopProject = () => {
  stopTransport();
  dj.leave();
};

/** 다른 프로젝트를 보이기 전에 부른다. 재생을 멈추고, 믹스를 보고 있으면 나간다. 나가지 않기로 했으면 false */
const leaveTab = async () => {
  if (!(await showDj(false))) return false;
  stopProject();
  return true;
};

/** 지금 프로젝트를 tab의 것으로 바꾼다. 믹스를 보고 있으면 뒤에서만 바뀐다. */
const switchTo = (tab) => {
  if (tab === activeTab) return;
  stopProject();
  stash();
  restore(tab);
};

/** 프로젝트 탭을 보인다. 믹스를 보고 있었으면 나간다(믹스 탭은 남는다). */
const selectTab = async (id) => {
  const tab = tabs.find((t) => t.id === id);
  if (!tab || (tab === activeTab && !isDjMode())) return;
  if (await leaveTab()) switchTo(tab);
};

/**
 * 지금 탭 바로 오른쪽에 새 탭을 열고 그 탭으로 간다.
 * 새 탭은 아직 저장 목록에 없으므로 저장하지 않은 상태(점 표시)로 연다. 파일이나 저장 목록에서 열면 loadProject가 지운다.
 */
const addTab = async (tabProject = createProject(calculator.bpm.bi)) => {
  if (!(await leaveTab())) return null;
  stash();
  const tab = makeTab(tabProject);
  tab.state.dirty = true;
  tabs.splice(tabs.indexOf(activeTab) + 1, 0, tab);
  restore(tab);
  return tab;
};

/** 지금 쓰는 클립들. 소리를 먼저 만들 것부터다: 내보내는 중인 프로젝트, 보이는 탭, 다른 탭들, 복사한 클립 */
const clipsInUse = () => [
  ...(view.exporting?.clips || []), ...project.clips, ...tabs.flatMap((tab) => projectOf(tab).clips), ...(view.clipboard || []),
];

/** 지금 쓰지도 않고 실행 취소 기록에도 없는 소리를 지운다. */
const pruneLibrary = () => {
  const past = tabs.flatMap((tab) => {
    const tabHistory = tab === activeTab ? history : tab.history;
    return [...tabHistory.past, ...tabHistory.future].flatMap(({ clips }) => clips);
  });
  library.prune([...clipsInUse(), ...past]);
};

/**
 * 저장하지 않은 탭을 닫기 전에 저장할지 묻는다. 닫아도 되면 true.
 * 저장을 고르면 그 탭으로 가서(믹스를 보고 있으면 뒤에서) 저장하고, 저장에 실패하면 닫지 않는다.
 * 단추는 저장 안 함 / 저장 둘만 두고, 취소는 제목 줄의 X와 Esc가 맡는다.
 * 제목을 '탭 닫기'로 하면 X를 '탭 닫기 실행'으로 읽을 수 있어서 상황을 제목으로 쓴다.
 */
const askSaveBeforeClose = async (tab) => {
  const choice = await ask({
    title: '저장하지 않은 변경 사항',
    message: `'${tabInfo(tab).name}' 프로젝트를 저장할까요?\n\n저장하지 않으면 바뀐 내용이 사라집니다.`,
    buttons: [
      { label: '저장 안 함', value: 'discard', kind: 'danger' },
      { label: '저장', value: 'save', kind: 'default' },
    ],
    cancelValue: 'cancel',
  });
  if (choice === 'cancel') return false;
  if (choice === 'discard') return true;
  switchTo(tab);
  await save();
  return !hasUnsaved(tab);   // 저장하는 동안 다른 탭으로 갔을 수 있어서 지금 탭(view)이 아니라 닫으려던 탭을 본다
};

/** 퍼포먼스를 녹화하던 중이면 마친다. 녹화한 것은 마칠 때 프로젝트에 들어가므로, 저장할지 묻기 전에 부른다. */
const finishTaking = () => {
  if (dj.isTaking()) stopProject();
};

/** 지금 나가면 잃는 것이 있는지. 저장하지 않은 프로젝트와 녹음, 녹화하는 중인 퍼포먼스, 만드는 중인 파일, 클라우드에 올리는 중인 것 */
const hasUnfinished = () => tabs.some((tab) => hasUnsaved(tab)) || dj.isTaking() || dj.play.hasUnsaved()
  || Boolean(view.exporting) || uploads.size > 0;

/**
 * 플레이그라운드를 떠나기 전에(PC 앱의 창 닫기, 계산기로 가기) 저장하지 않은 프로젝트마다 저장할지 묻고, 녹음과 만드는 중인 파일도 묻는다.
 * 모두 답하면(저장 또는 저장 안 함) true, 하나라도 취소하면 false. 클라우드에 올리는 중인 것은 settleUploads가 맡는다.
 */
const confirmLeave = async () => {
  settleTyping();
  finishTaking();
  for (const tab of tabs.filter((t) => hasUnsaved(t))) {
    // eslint-disable-next-line no-await-in-loop
    if (!(await askSaveBeforeClose(tab))) return false;
  }
  if (dj.play.hasUnsaved() && !(await confirmAsk(
    '저장하지 않은 녹음',
    '믹스에서 녹음한 소리를 파일로 저장하지 않았습니다. 그대로 나가면 사라집니다.',
    { ok: '나가기', danger: true },
  ))) return false;
  return !view.exporting || confirmAsk('내보내는 중', '파일을 만드는 중입니다. 지금 나가면 파일이 만들어지지 않습니다.', { ok: '나가기', danger: true });
};

const UPLOAD_WAIT_MS = 3000;   // 이만큼은 묻지 않고 기다린다. 방금 저장하고 나갈 때는 대개 이 안에 다 올라간다.

/** 클라우드에 올리는 중이면 기다리고, 오래 걸리면 다 올리고 나갈지 묻는다. 지금 나가면 올리다 만다. 나가지 않기로 했으면 false */
const settleUploads = async () => {
  if (!uploads.size) return true;
  await Promise.race([finishUploads(), new Promise((resolve) => { setTimeout(resolve, UPLOAD_WAIT_MS); })]);
  if (!uploads.size) return true;
  const choice = await ask({
    title: '클라우드에 올리는 중',
    message: '아직 다 올리지 못했습니다. 지금 나가면 이 브라우저에는 남지만 클라우드에는 올라가지 않습니다.',
    buttons: [
      { label: '그대로 나가기', value: 'go' },
      { label: '다 올리고 나가기', value: 'wait', kind: 'default' },
    ],
    cancelValue: 'cancel',
  });
  if (choice === 'wait') await finishUploads();
  return choice !== 'cancel';
};

/**
 * 계산기로 간다. 모바일 앱의 화면은 브라우저의 '사이트에서 나가시겠습니까?' 경고를 띄우지 못할 수 있어서,
 * 웹과 앱 모두 저장하지 않은 것이 있으면 먼저 직접 묻는다.
 */
const goCalculator = async () => {
  if (!(await confirmLeave()) || !(await settleUploads())) return;
  leaving = true;
  window.location.href = 'calculator.html';
};

/** 프로젝트 탭을 닫는다. 마지막 탭을 닫으면 열린 프로젝트가 없는 빈 화면이 되고, 믹스 탭이 있으면 그 탭을 보인다. */
const closeTab = async (id, { force = false } = {}) => {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;
  if (!force && tab === activeTab) finishTaking();
  if (!force && hasUnsaved(tab) && !(await askSaveBeforeClose(tab))) return;
  if (tab === activeTab) {
    if (tabs.length === 1 && djTab) await showDj(true);
    stopProject();
  }
  if (tab.closed) return;   // 저장이 오래 걸려 닫기를 또 눌렀으면 먼저 누른 것이 이미 닫았다
  const index = tabs.indexOf(tab);
  tabs.splice(index, 1);
  tab.closed = true;   // 불러오던 파일을 닫은 탭에 놓지 않게 한다(placeFiles, loadProject)
  if (tab === activeTab) {
    // 마지막 탭이었으면 탭 줄에 없는 빈 프로젝트로 바꿔 두고 빈 화면을 보인다(renderTabs).
    restore(tabs.length ? tabs[Math.min(index, tabs.length - 1)] : makeTab());
  } else {
    renderTabs();
    persistTabs();
  }
  pruneLibrary();
};

/**
 * 손대지 않은 빈 탭인지. 프로젝트를 열 때 이런 탭은 새 탭을 만들지 않고 그대로 쓴다.
 * 새 탭은 처음부터 저장하지 않은 상태라 dirty 대신 실행 취소 기록으로 손댔는지 본다.
 */
const isPristine = (tab = activeTab) => {
  const { clips, saveId } = tabInfo(tab);
  return !clips && !saveId && !(tab === activeTab ? history : tab.history).past.length;
};

/** 이 브라우저가 열지 못한 소리의 파일 이름들(library의 keepUnread) */
const unreadNames = (clips) => [...new Set(clips.filter((clip) => library.isUnread(clip)).map((clip) => library.get(clip.sourceId).name))];

/**
 * 프로젝트들(opened)을 열었다고 알린다. 열지 못한 소리가 있으면 한 알림에 함께 적는다.
 * 알림은 한 번에 하나만 보여서, 따로 띄우면 '열었습니다'가 그 말을 바로 덮는다. show는 열지 못한 소리가 없을 때 띄우는 방법이다.
 */
const tellOpened = (message, opened, show = toastDone) => {
  const names = unreadNames(opened.flatMap(({ clips }) => clips));
  if (names.length) toast(`${message} 이 브라우저가 열지 못한 소리 ${names.length}개는 들리지 않지만, 저장해도 사라지지 않습니다: ${names.join(', ')}`, 9000);
  else show(message);
};

/**
 * 프로젝트 파일을 풀어 tab에 연다. 여는 동안 다른 탭으로 옮겨 갔어도 tab에 들어간다('파일 불러오기' 설명 참고).
 * 여는 동안 tab에서 한 작업이 있으면 그것은 그 탭에 남기고, 연 프로젝트는 바로 옆 새 탭에 넣는다.
 * 이 브라우저가 풀지 못한 소리도 빼지 않고 파일 그대로 보관한다. 빼면 그대로 저장했을 때 원본까지 사라진다. 알리는 일은 부른 쪽이 한다(tellOpened).
 * name은 저장 목록의 이름(없으면 파일에 적힌 이름), saveId와 savedAt은 저장 목록의 칸과 그 버전(파일에서 열었으면 null),
 * before는 열기 시작할 때 tab에 있던 프로젝트다. 다 열었을 때 tab에 있는 것이 이것과 다르면 그사이 작업한 것이다.
 * @returns 연 프로젝트. 여는 동안 탭을 닫았으면 null
 */
const loadProject = async (blob, tab, { name, saveId = null, savedAt = null, before = projectOf(tab) } = {}) => {
  const { project: loaded, sources } = await unpackProject(blob);
  if (!tab.closed) adoptTab(tab);   // 빈 화면에서 열었으면 이 프로젝트를 탭으로 올린다.
  const context = engine.ensureContext();
  const sounds = [];
  const unread = [];
  for (const source of sources) {
    if (tab.closed) break;
    try {
      sounds.push(await library.decode(context, source));
    } catch {
      unread.push(source);
    }
  }
  await handsOff();
  if (tab.closed) return null;

  // 여기부터는 기다리는 곳 없이 한 번에 한다.
  const shown = tab === activeTab;
  if (shown) {
    stopProject();
    stash();
  }
  let target = tab;
  if (tab.project !== before) {
    target = makeTab();
    tabs.splice(tabs.indexOf(tab) + 1, 0, target);
    // 클라우드에서 다시 받은 프로젝트는 두 탭이 같은 저장 칸을 쓰게 되어 서로 덮어쓴다. 고친 쪽을 저장하지 않은 프로젝트로 돌린다.
    if (saveId && tab.state.saveId === saveId) Object.assign(tab.state, { saveId: null, dirty: true });
  }
  // 소리는 모든 탭이 함께 쓰므로 비우지 않는다. 안 쓰는 소리는 탭을 닫을 때 지운다.
  sounds.forEach((source) => library.keep(source));
  unread.forEach((source) => {
    const reach = loaded.clips.filter((clip) => clip.sourceId === source.id).map((clip) => (clip.offset + clip.length) / clip.ratio);
    library.keepUnread(source, Math.max(0, ...reach));
  });
  const opened = { ...loaded, name: name ?? loaded.name, clips: loaded.clips.filter((clip) => library.get(clip.sourceId)) };
  target.project = opened;
  target.history = { past: [], future: [] };
  Object.assign(target.state, {
    selection: [], selected: null, track: null, djTrack: null, playhead: 0, playFrom: 0, dirty: false, saveId, savedAt, savedName: opened.name, gainEdit: [], envSel: null,
    // 오토메이션 그래프가 있는 트랙은 레인을 펼쳐서 연다. 그래프가 있는 것을 바로 알 수 있게
    // 처음 한 쌍 그대로(0dB, 팬은 C)인 그래프는 그래프가 없는 것으로 본다.
    lanes: opened.tracks
      .filter((track) => lanesOf(track).some((key) => !isDefault(pointsOf(track, key))))
      .map((track) => track.id),
  });
  if (shown) restore(target);
  else {
    renderTabs();
    saves.refresh();
    persistTabs();
  }
  opened.clips.forEach((clip) => library.prepare(clip));
  return opened;
};

/** .abpm 파일을 새 탭에 연다. 지금 탭이 손대지 않은 빈 탭이면 그 탭에 연다. */
const openProjectFile = async (file) => {
  const reused = isPristine();
  const tab = reused ? (await leaveTab()) && activeTab : await addTab();
  if (!tab) return;
  try {
    // 파일에서 연 프로젝트는 저장하면 목록에 새 칸으로 들어간다.
    const opened = await loadProject(file, tab);
    if (opened) tellOpened(`'${opened.name}' 프로젝트를 열었습니다.`, [opened]);
  } catch (error) {
    if (!reused && isPristine(tab)) await closeTab(tab.id, { force: true });
    toast(error?.message || '프로젝트를 열지 못했습니다.', 4000);
  }
};

/**
 * 새 프로젝트 창에서 이름, 템포, 박자, 트랙 수를 정해 새 탭에 만든다. 열려 있던 프로젝트는 그대로 남는다.
 * 메뉴, 빈 화면의 '프로젝트 만들기', 탭 줄의 + 단추가 모두 이 함수를 부른다.
 */
const newProject = async () => {
  const options = await newProjectDialog.open({ bpm: calculator.bpm.bi });
  if (!options) return;
  const {
    name, bpm, beatsPerBar, exportFormat, tracks,
  } = options;
  const base = createProject(bpm);
  await addTab({
    ...base,
    name,
    beatsPerBar,
    exportFormat,
    loop: { ...base.loop, end: (60 / bpm) * beatsPerBar * 4 },   // 처음 반복 구간은 4마디
    tracks: Array.from({ length: tracks }, (_, i) => createTrack(i)),
  });
};

/** 지금 프로젝트의 이름, 템포, 박자, 내보내기 형식을 새 프로젝트 창으로 고친다. 실행 취소할 수 있다. */
const editProjectSettings = async () => {
  const options = await newProjectDialog.open({
    edit: true,
    name: project.name,
    bpm: project.bpm,
    beatsPerBar: project.beatsPerBar,
    exportFormat: project.exportFormat,
    tempoNote: project.tempoChanges.length
      ? `처음 구간의 템포입니다. 뒤에서 템포를 바꾼 ${project.tempoChanges.length}곳은 눈금자의 템포 표시를 눌러 고칩니다.` : '',
  });
  if (!options) return;
  const {
    name, bpm, beatsPerBar, exportFormat,
  } = options;
  const same = name === project.name && bpm === project.bpm && beatsPerBar === project.beatsPerBar
    && exportFormat.sampleRate === project.exportFormat.sampleRate && exportFormat.bitDepth === project.exportFormat.bitDepth;
  if (same) return;
  const changes = {
    name, bpm, beatsPerBar, exportFormat,
  };
  if (bpm !== project.bpm || beatsPerBar !== project.beatsPerBar) applyTempo(changes);
  else commit({ ...project, ...changes });
};

/** 섞은 소리를 MP3로 바꾼다. 긴 곡은 몇 초 넘게 걸리므로 다 된 만큼을 10%마다 알린다. */
const mixToMp3 = async (buffer) => {
  let shown = 0;
  const onProgress = (ratio) => {
    const percent = Math.floor(ratio * 10) * 10;
    if (percent <= shown) return;
    shown = percent;
    toast(`MP3 파일을 만드는 중… ${percent}%`, 60000);
  };
  try {
    return await encodeMp3(encodeWav(buffer, 16), { sampleRate: buffer.sampleRate, onProgress }).done;
  } catch (error) {
    throw new Error(error.message ? 'MP3로 바꾸지 못했습니다. WAV로 내보내 주세요.' : missingFile('MP3로 바꾸는', 'WAV로 내보내거나, 저장하고 페이지를 새로 고치세요'));
  }
};

// 파일을 만드는 데 몇 초씩 걸리고, 그동안 편집하거나 다른 탭으로 가거나 그 탭을 닫을 수 있다. 그래서 시작할 때의 프로젝트(exported)로
// 끝까지 만들고, 다 만들 때까지 그 소리를 지우지 않는다(pruneLibrary). 닫은 탭의 소리는 다 만든 뒤에 지운다.

const NOT_SAVED = '파일로 저장하지 않았습니다.';   // PC 앱의 저장 창에서 취소했을 때

/** 프로젝트 전체를 하나로 섞어 내려받는다. ext는 'wav'나 'mp3' */
const exportMix = async (ext) => {
  settleTyping();
  const exported = project;
  if (!exported.clips.length) {
    toast('내보낼 클립이 없습니다.');
    return;
  }
  if (view.exporting) return;
  view.exporting = exported;
  const { name, exportFormat } = exported;
  const type = ext.toUpperCase();
  const format = ext === 'mp3' ? `${MP3_KBPS}kbps` : formatText(exportFormat);
  toast(`${type} 파일을 만드는 중… (${format})`, 60000);
  try {
    const buffer = await engine.renderMix(exported);
    const file = ext === 'mp3' ? await mixToMp3(buffer) : encodeWav(buffer, exportFormat.bitDepth);
    toast(await download(file, `${safeName(name)}.${ext}`) ? `${type} 파일로 내보냈습니다. (${format})` : NOT_SAVED);
  } catch (error) {
    toast(error?.message || '내보내지 못했습니다.', 7000);
  } finally {
    view.exporting = null;
    pruneLibrary();
  }
};

/**
 * 클립이 있는 트랙마다 WAV 하나(스템)를 만들어 ZIP 하나로 내려받는다. 브라우저는 파일 여러 개를 한 번에 받는 것을 막는다.
 * 모든 스템은 0초에서 시작하고 길이가 같아서, 어느 DAW에서든 0초에 놓으면 제자리에 맞는다.
 * 트랙의 플러그인, 볼륨, 팬, EQ, 위상과 마스터 볼륨이 들어가고, 뮤트와 솔로는 따지지 않는다.
 */
const exportStems = async () => {
  settleTyping();
  const exported = project;
  const tracks = exported.tracks.filter((track) => exported.clips.some((clip) => clip.trackId === track.id));
  if (!tracks.length) {
    toast('내보낼 클립이 없습니다.');
    return;
  }
  if (view.exporting) return;
  view.exporting = exported;
  try {
    const digits = String(tracks.length).length;
    const files = [];
    for (const [i, track] of tracks.entries()) {
      toast(`트랙별 WAV를 만드는 중… (${i + 1}/${tracks.length}) ${track.name}`, 60000);
      // eslint-disable-next-line no-await-in-loop
      const wav = encodeWav(await engine.renderMix(exported, track.id), exported.exportFormat.bitDepth);
      // eslint-disable-next-line no-await-in-loop
      const data = new Uint8Array(await wav.arrayBuffer());
      files.push({ name: `${String(i + 1).padStart(digits, '0')} ${safeName(track.name)}.wav`, data });
    }
    // 중간에 템포를 바꿨으면 바뀌는 마디도 적어, 다른 DAW에서 같은 자리에 템포를 넣을 수 있게 한다.
    const tempos = tempoSections(exported).map(({ bar, bpm }) => `${bar + 1}마디부터 ${bpmText(bpm)} BPM`);
    const info = [
      `프로젝트: ${exported.name}`,
      `템포: ${tempos.length > 1 ? tempos.join(', ') : `${bpmText(exported.bpm)} BPM`}`,
      `박자: ${exported.beatsPerBar}/4`,
      `형식: ${formatText(exported.exportFormat)} WAV`,
      '',
      '트랙마다 WAV 파일이 하나씩 들어 있습니다. 모든 파일은 0초에서 시작하고 길이가 같습니다.',
      `DAW에서 프로젝트 템포를 위 값으로 맞추고${tempos.length > 1 ? '(중간에 바뀌는 마디에는 템포 변경을 넣고)' : ''}, 파일을 모두 0초 위치에 놓으면 그대로 맞습니다.`,
      '플러그인, 볼륨, 팬, EQ, 마스터 볼륨이 적용된 소리이고, 뮤트나 솔로와 상관없이 모든 트랙을 담았습니다.',
      '',
      ...files.map((file) => file.name),
    ].join('\r\n');
    // 윈도우 메모장에서 한글이 깨지지 않게 맨 앞에 BOM을 붙인다.
    files.push({ name: '읽어 주세요.txt', data: `\ufeff${info}\r\n` });
    const saved = await download(createZip(files), `${safeName(exported.name)} 스템.zip`);
    toast(saved ? `트랙 ${tracks.length}개를 WAV로 내보냈습니다. ZIP을 풀고 DAW에서 모두 0초 위치에 놓으세요.` : NOT_SAVED, 5000);
  } catch (error) {
    toast(error?.message || '내보내지 못했습니다.', 7000);
  } finally {
    view.exporting = null;
    pruneLibrary();
  }
};

/** 지금 화면의 프로젝트(저장하지 않은 수정 포함)를 .abpm 파일로 내려받는다. 저장 목록과는 따로다. */
const downloadProject = async () => {
  settleTyping();
  const filename = `${safeName(project.name)}${EXTENSION}`;
  const saved = await download(packProject(project, library.all()), filename);
  // PC 앱은 저장할 곳을 사용자가 골랐으므로 다운로드 폴더를 말하지 않는다.
  toast(saved ? `'${filename}' 파일로 내보냈습니다.${window.pgApp ? '' : ' 다운로드 폴더를 확인하세요.'}` : NOT_SAVED, 4000);
};
/** 단축키와 사용법 창. 그냥 열면 브라우저가 창 안의 단추에 포커스를 주며 그리로 스크롤하므로, 목록에 포커스를 두고 늘 맨 위부터 보인다. */
const openHelp = () => {
  if (byId('help').open) return;
  byId('help').showModal();
  byId('help-list').focus({ preventScroll: true });
  byId('help-list').scrollTop = 0;
};

/* ---------- 입력 연결 ---------- */

const bindBar = () => {
  on('play', 'click', togglePlay);
  on('to-start', 'click', () => seek(0));
  on('back', 'click', () => nudge(-1));
  on('forward', 'click', () => nudge(1));
  on('loop', 'click', () => commit({ ...project, loop: { ...project.loop, on: !project.loop.on } }, { clips: true }));
  on('metro', 'click', () => commit({ ...project, metronome: !project.metronome }));
  on('snap', 'click', () => commit({ ...project, snap: !project.snap }));

  // 템포 칸을 누른 순간 재생선이 있던 구간을 고친다. 재생하면서 고치는 동안 재생선이 다음 구간으로 넘어가도 그 구간이다.
  let tempoBar = 0;
  on('bpm', 'focus', () => { tempoBar = sectionAt(project, view.playhead).bar; });
  on('bpm', 'blur', renderTempo);
  on('bpm', 'change', ({ target }) => {
    const bpm = parseFloat(target.value);
    const section = tempoSections(project).find(({ bar }) => bar === tempoBar) ?? sectionAt(project, view.playhead);
    if (bpm >= MIN_BPM && bpm <= MAX_BPM) applyTempo(withTempo(project, section.bar, bpm));
    else {
      target.value = String(section.bpm);
      toast(`BPM은 ${MIN_BPM}부터 ${MAX_BPM}까지 넣을 수 있습니다.`);
    }
  });
  // Enter로 넣으면 칸에서 나온다. 포커스가 남으면 Ctrl+Z가 프로젝트가 아니라 칸의 글자를 되돌리고, Space로 재생할 수 없다. Esc는 고치지 않고 나온다.
  on('bpm', 'keydown', ({ key, target }) => {
    if (key === 'Escape') target.value = String((tempoSections(project).find(({ bar }) => bar === tempoBar) ?? sectionAt(project, view.playhead)).bpm);
    if (key === 'Enter' || key === 'Escape') target.blur();
  });
  on('meter', 'change', ({ target }) => applyTempo({ beatsPerBar: Number(target.value) }));

  on('file-audio', 'change', async ({ target }) => {
    const files = [...target.files];
    target.value = '';
    if (!files.length) return;
    // 열린 프로젝트가 없으면 빈 프로젝트에 놓고 그 프로젝트를 탭으로 올린다(adoptTab).
    importFiles(files, null, view.playhead);
  });
  on('file-project', 'change', ({ target }) => {
    const [file] = target.files;
    target.value = '';
    if (file) openProjectFile(file);
  });

  bindMenubar();

};

/** 콘솔과 경계 손잡이를 함께 보이거나 숨긴다. */
const showConsole = (open) => {
  byId('console').hidden = !open;
  byId('split-console').hidden = !open;
};

/** 콘솔을 보이고 숨긴다. 메뉴(보기 > 콘솔)와 X 키로 쓴다. 믹스에는 콘솔 자리가 없으므로 프로젝트 탭으로 가서 콘솔을 보인다. */
const toggleConsole = async () => {
  if (isPhone()) {
    showPhoneView(phoneView() === 'console' ? 'tracks' : 'console');
    return;
  }
  const open = byId('console').hidden;
  if (!(await toProject())) return;
  showConsole(open);
};

/* ---------- 샘플 브라우저 ---------- */

// 패널을 열고 닫을 때 폭과 경계 손잡이를 맞춘다. 실제 내용은 bindLayout에서 채운다.
let layoutSamples = () => {};

// 인스펙터를 열고 클립 내용을 보인다(클립 더블클릭). 실제 내용은 bindLayout에서 채운다.
let showClipInspector = () => {};

// 믹스 탭을 보이거나(true, 탭이 없으면 만든다) 프로젝트 탭으로 돌아간다(false, 탭은 남는다).
// 바꾸지 못했으면 false로 끝난다. 실제 내용은 bindLayout에서 채운다.
let showDj = async () => true;

/** 믹스를 보고 있으면 프로젝트 탭으로 간다. 열린 프로젝트가 없어 갈 곳이 없거나 나가지 않기로 했으면 false */
const toProject = async () => tabs.length > 0 && showDj(false);

// 퍼포먼스를 펴고 접는다(컨트롤 바의 단추, 보기 메뉴). 실제 내용은 bindLayout에서 채운다.
let toggleTimeline = async () => {};

// 폰 화면은 어레인지, 콘솔, 믹스를 한 번에 하나씩 보인다. 실제 내용은 bindLayout에서 채운다.
let showPhoneView = async () => {};
let phoneConsole = false;   // 폰 화면에서 콘솔을 보고 있는지

// 폰 화면에서 넓은 화면으로 돌아갈 때 배치를 맞춘다(창을 넓히거나 태블릿을 눕혔을 때). 실제 내용은 bindLayout에서 채운다.
let leavePhone = () => {};

/**
 * 폰 화면에 지금 보이는 것: 'tracks'(어레인지), 'dj'(퍼포먼스를 편 어레인지), 'console', 'decks'(믹스)
 * 콘솔을 보다가 창을 넓혀 콘솔을 닫고 다시 좁혔으면, 닫힌 콘솔 대신 어레인지를 보인다.
 */
const phoneView = () => {
  if (isDjMode()) return 'decks';
  if (phoneConsole && !byId('console').hidden) return 'console';
  return dj.mode() === 'timeline' ? 'dj' : 'tracks';
};

// 믹스 탭을 닫는다. 실제 내용은 bindLayout에서 채운다.
let closeDj = async () => {};

// 퍼포먼스를 접는다(프로젝트 탭을 모두 닫았을 때). 실제 내용은 bindLayout에서 채운다.
let closeTimeline = async () => {};

const samples = createSamples({
  toast,
  confirmAsk,
  // 목록에서 Enter나 더블클릭: 고른 클립이 있으면 그 트랙에, 없으면 새 트랙에 재생 위치부터 놓는다.
  place: (file) => importFiles([file], (view.selected && clipOf(project, view.selected)?.trackId) || null, view.playhead),
  onToggle: (open) => layoutSamples(open),
});

/* ---------- 메뉴 줄 ---------- */

// 오른쪽 클릭 메뉴를 연다(kind: 'edit' | 'track'). 실제 내용은 bindMenubar에서 채운다.
let openContextMenu = () => {};
let openCustomMenu = () => {};

// 폰 화면의 메뉴 서랍이 열려 있는지와, 트랙 편집 줄을 여닫는 것. 실제 내용은 bindMenubar에서 채운다.
let isPhoneMenuOpen = () => false;
let tapHead = () => {};

const bindMenubar = () => {
  const zoomBy = (factor) => actions.zoom(factor, null);
  const commands = {
    new: newProject,
    'project-settings': editProjectSettings,
    'close-tab': () => closeTab(activeTab.id),
    open: () => byId('file-project').click(),
    save,
    'save-copy': saveCopy,
    saves: saves.open,
    'sign-in': signInFromMenu,
    'sign-out': signOutAndAsk,
    withdraw,
    'save-as': downloadProject,
    import: () => byId('file-audio').click(),
    'export-wav': () => exportMix('wav'),
    'export-mp3': () => exportMix('mp3'),
    'export-stems': exportStems,
    home: goCalculator,
    // 작업 중인 화면을 떠나지 않게 새 창으로 연다. 앱에는 이 페이지가 없어 웹사이트를 기본 브라우저로 연다.
    privacy: () => window.open(isApp() ? `${SITE}privacy.html` : 'privacy.html', '_blank', 'noopener'),
    // PC 앱에만 보인다. 앱은 스스로 새 버전을 찾지 않으므로(인터넷에 접속하지 않는다), 받는 곳을 브라우저로 열어 번호를 견주게 한다.
    update: () => window.open(LATEST_RELEASE, '_blank', 'noopener'),
    undo,
    redo,
    delete: deleteSelected,
    copy: copySelected,
    paste: pasteClip,
    'select-all': selectAll,
    merge: mergeSelected,
    transpose: transposeSelected,
    tempo: () => editTempo(nearestBar(project, view.playhead)),
    deselect: () => actions.select(null),
    snap: () => byId('snap').click(),
    inspector: () => byId('show-inspector').click(),
    console: toggleConsole,
    samples: samples.toggle,
    'dj-timeline': () => toggleTimeline(),
    'dj-play': () => (isDjMode() ? closeDj() : showDj(true)),
    'dj-kinds': dj.openKinds,
    'zoom-in': () => zoomBy(1.25),
    'zoom-out': () => zoomBy(0.8),
    'add-track': actions.addTrack,
    'remove-track': () => actions.removeTrack(view.track),
    'move-track-up': () => actions.moveTrack(view.track, trackIndex() - 1),
    'move-track-down': () => actions.moveTrack(view.track, trackIndex() + 1),
    'remove-all-tracks': actions.removeAllTracks,
    ...Object.fromEntries(PLUGIN_TYPES.map((type) => [`plugin-${type}`, () => actions.openPlugin(view.track, type)])),
    play: togglePlay,
    rewind: () => seek(0),
    back: () => nudge(-1),
    forward: () => nudge(1),
    loop: () => byId('loop').click(),
    metronome: () => byId('metro').click(),
    help: openHelp,
    // 폰 화면의 클립 편집 줄에만 있는 것
    cut: cutAtPlayhead,
    fit: () => {
      if (!byId('ins-fit').hidden) {
        byId('ins-fit').click();
        return;
      }
      phone.openTool('stretch');
      toast('이 소리의 원본 템포를 모릅니다. 원본 칸에 BPM을 넣으면 맞출 수 있습니다.', 4000);
    },
    // 폰 화면의 트랙 편집 줄에만 있는 것. 넓은 화면에서는 트랙 머리의 단추와 고르기 칸이 한다.
    'track-mute': () => actions.toggleTrack(view.track, 'mute'),
    'track-solo': () => actions.toggleTrack(view.track, 'solo'),
    'track-lanes': () => actions.toggleLanes(view.track),
    'track-read': () => actions.toggleAllAutoRead(view.track),
    'track-gain': () => actions.setClipEdit(view.track, view.gainEdit.includes(view.track) ? 'clips' : 'gain'),
  };
  // 열린 프로젝트가 없어도 쓸 수 있는 명령. 나머지는 보이는 프로젝트가 있어야 하므로 끈다.
  const withoutTabs = new Set(['new', 'open', 'saves', 'sign-in', 'sign-out', 'withdraw', 'import', 'home', 'help', 'update', 'privacy', 'dj-play']);
  const withDj = new Set(['dj-kinds', 'samples']);   // 프로젝트가 없어도 믹스를 보고 있으면 쓸 수 있는 명령
  // 믹스에서는 트랙 화면과 프로젝트 재생이 보이지 않으므로, 보이지 않는 것을 바꾸는 명령은 끈다.
  const notInPlay = ['undo', 'redo', 'copy', 'paste', 'delete', 'merge', 'cut', 'fit', 'transpose', 'select-all', 'deselect', 'tempo', 'snap', 'zoom-in', 'zoom-out',
    'add-track', 'move-track-up', 'move-track-down', 'remove-track', 'remove-all-tracks', ...PLUGIN_TYPES.map((type) => `plugin-${type}`), 'play', 'rewind', 'back', 'forward', 'loop', 'metronome'];

  if (window.pgApp?.version) {
    const update = byId('menubar').querySelector('[data-act="update"]');
    update.hidden = false;
    update.firstElementChild.textContent = `새 버전 확인 (지금 ${window.pgApp.version})`;
  }

  // 로고도 계산기로 가기 전에 저장하지 않은 것을 묻는다. Ctrl, 가운데 단추로 새 탭에 여는 것은 막지 않는다.
  byId('mb-app').addEventListener('click', (event) => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goCalculator();
  });

  // 빈 화면의 단추는 메뉴와 같은 명령을 부른다.
  byId('no-project').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (button) commands[button.dataset.act]?.();
  });

  // 메뉴를 열 때마다 지금 할 수 없는 항목은 끄고, 켜져 있는 기능에는 체크 표시를 한다.
  // 트랙 지우기는 고른 트랙(트랙 헤더나 트랙 줄을 누르거나 오른쪽 클릭한 트랙)을 지운다. 어느 트랙인지 이름을 보여 준다.
  const pickedTrack = () => project.tracks.find((track) => track.id === view.track);
  const trackIndex = () => project.tracks.findIndex((track) => track.id === view.track);
  const pluginLabel = (type) => {
    const track = pickedTrack();
    if (!track) return '';
    return `'${track.name}' 트랙${pluginOf(track, type) ? '의' : '에'} ${PLUGINS[type].label} ${pluginOf(track, type) ? '열기' : '넣기'}`;
  };
  const getState = () => ({
    labels: {
      tempo: tempoText(nearestBar(project, view.playhead)),   // 재생선에서 가장 가까운 마디
      ...Object.fromEntries(PLUGIN_TYPES.map((type) => [`plugin-${type}`, pluginLabel(type)])),
      'remove-track': pickedTrack() ? `'${pickedTrack().name}' 트랙 지우기…` : '',
      'move-track-up': pickedTrack() ? `'${pickedTrack().name}' 트랙 위로 옮기기` : '',
      'move-track-down': pickedTrack() ? `'${pickedTrack().name}' 트랙 아래로 옮기기` : '',
      // 그래프 구간을 골랐거나 복사했으면 같은 명령이 그래프에 듣는다.
      delete: view.envSel ? '고른 그래프 점 지우기' : '',
      copy: view.envSel ? '그래프 구간 복사' : '',
      paste: view.copied === 'env' && view.envClipboard ? '그래프 붙여넣기' : '',
    },
    disabled: new Set([
      ...(tabs.length ? [] : Object.keys(commands).filter((act) => !withoutTabs.has(act) && !(isDjMode() && withDj.has(act)))),
      ...(isDjMode() ? notInPlay : []),
      !history.past.length && 'undo',
      !history.future.length && 'redo',
      !view.selection.length && !view.envSel && 'delete',
      !view.selection.length && !view.envSel && 'copy',
      !(view.copied === 'env' ? view.envClipboard : view.clipboard?.length) && 'paste',
      !project.clips.length && 'select-all',
      Boolean(mergePlan(selectedClips()).reason) && 'merge',
      !view.selection.length && 'transpose',
      !view.selection.length && !view.envSel && 'deselect',
      ...(!project.clips.length || view.exporting ? ['export-wav', 'export-mp3', 'export-stems'] : []),
      view.pps >= MAX_PPS && 'zoom-in',
      view.pps <= MIN_PPS && 'zoom-out',
      !pickedTrack() && 'remove-track',
      ...(pickedTrack() ? [] : PLUGIN_TYPES.map((type) => `plugin-${type}`)),
      trackIndex() <= 0 && 'move-track-up',
      (trackIndex() < 0 || trackIndex() >= project.tracks.length - 1) && 'move-track-down',
      !project.tracks.length && 'remove-all-tracks',
    ].filter(Boolean)),
    checked: {
      snap: project.snap,
      inspector: !byId('inspector').hidden,
      console: !byId('console').hidden,
      samples: samples.isOpen(),
      'dj-timeline': dj.mode() === 'timeline',
      'dj-play': isDjMode(),
      loop: project.loop.on,
      metronome: project.metronome,
    },
  });
  const onAction = (act) => commands[act]?.();
  createMenubar(byId('menubar'), { onAction, getState });
  byId('help').addEventListener('click', (event) => {
    if (event.target.closest('[data-act="close"]')) byId('help').close();
  });

  // 폰 화면(phone.js): 메뉴 줄, 탭 줄, 컨트롤 바 대신 보이는 단추들. 메뉴와 같은 명령을 부른다.
  const phoneState = () => {
    const base = getState();
    const track = pickedTrack();
    return {
      ...base,
      checked: {
        ...base.checked,
        'track-mute': Boolean(track?.mute),
        'track-solo': Boolean(track?.solo),
        'track-lanes': Boolean(track) && view.lanes.includes(track.id),
        'track-read': track && { on: true, mixed: 'mixed', off: false }[readState(track)],
        'track-gain': Boolean(track) && view.gainEdit.includes(track.id),
      },
      view: phoneView(),
      playing: engine.isPlaying(),
      dirty: view.dirty,
      clips: view.selection.length,
      fit: fitState(),
      track,
    };
  };
  const phone = createPhone({
    onAction,
    getState: phoneState,
    renameTrack: (id, name) => actions.renameTrack(id, name),
    showView: (next) => showPhoneView(next),
    getTabs: tabList,
    selectTab: pickTab,
    closeTab: dropTab,
    shiftGain,
    onGroup: (id) => { if (id === 'mb-user' && cloudEnabled && !cloudUser) prepareSignIn(); },
    onTool: (tool) => arranger.setStretchTool(tool === 'stretch'),
    // 줄이나 판이 떠서 트랙 화면이 낮아지거나 좁아지면 고른 클립이나 트랙이 가려질 수 있다. 자리가 바뀐 다음 보이는 데로 옮긴다.
    onRoom: () => requestAnimationFrame(() => {
      const clip = selectedClip();
      const id = clip?.trackId ?? view.track;
      if (id) arranger.pickTrack(id);
      if (clip) arranger.revealClip(clip.id);
    }),
    onChange: () => {
      if (!isPhone()) leavePhone();
      arranger.render();
    },
  });
  renderPhone = phone.render;
  isPhoneMenuOpen = phone.isOpen;
  tapHead = phone.tapHead;

  // 오른쪽 클릭 메뉴: 메뉴 줄의 편집, 트랙 메뉴를 그대로 띄운다(트랙 화면에서 부른다).
  const contextMenu = createContextMenu(document.body, { onAction, getState });
  const sources = { edit: byId('mb-edit'), track: byId('mb-track') };
  openContextMenu = (kind, x, y) => {
    const top = sources[kind];
    if (top) contextMenu.open(top.nextElementSibling, x, y, `${top.textContent} 메뉴`);
  };
  openCustomMenu = (html, x, y, label, onPick) => contextMenu.open(html, x, y, label, onPick);
};

/* ---------- 패널 크기 ---------- */

const LAYOUT_KEY = 'acapella-playground-layout';
// busShare: 콘솔에서 마스터 칸(마스터, 메트로놈)이 차지하는 폭의 비율. 창 크기가 달라도 같은 자리에 오도록 비율로 둔다.
const LAYOUT_DEFAULT = { inspector: 228, head: 232, console: 497, busShare: 0.52, samples: 380, sampleList: 220 };
const OLD_CONSOLE_FULL = [350, 450];   // 예전 콘솔의 가장 큰 높이들. 이 값으로 기억한 사람은 새 가장 큰 높이로 연다.
const BAR_HEIGHT = 52 + 28 + 34;   // 컨트롤 바, 메뉴 줄, 탭 줄 높이를 더한 값
const MIN_ARRANGER = 160;   // 콘솔을 키워도 트랙 영역은 이만큼 남긴다.
const TIMELINE_ARRANGER = 260;   // 퍼포먼스를 펼 때 트랙 화면이 이보다 낮아지면 콘솔을 접는다.
const CONSOLE_BAR = 28;     // 콘솔을 끝까지 줄였을 때 남는 바 높이. playground.css의 --console-bar와 같다.
const CONSOLE_OPEN = 260;   // 퍼포먼스를 펴 둔 채 접힌 콘솔을 펼칠 때 적어도 이만큼은 연다. 노브와 페이더가 보이는 높이다.
const CONSOLE_SNAP = 120;   // 이보다 낮게 줄이면 바만 남긴다.
const INSPECTOR_MIN = 170;   // 인스펙터를 펼쳐 둘 때 가장 좁은 폭
const INSPECTOR_SNAP = 120;  // 이보다 좁게 줄이고 손을 떼면 인스펙터를 닫는다.
const INSPECTOR_PANE_KEY = 'acapella-playground-inspector-pane';   // 인스펙터에 마지막으로 보인 내용(clip, ext, tips)
const BUS_MIN = 40;          // 마스터 칸을 가장 좁게 줄인 폭(px). 남은 부분은 가로로 스크롤해 본다.
const STRIPS_MIN = 120;      // 마스터 칸을 넓혀도 트랙 스트립 칸은 이만큼 남긴다.
const SAMPLES_MIN = 280;     // 샘플 브라우저의 가장 좁은 폭. 사이트 화면이 이보다 좁으면 쓰기 어렵다.
const SAMPLES_MAX = 900;
const ARRANGER_MIN = 320;    // 샘플 브라우저를 넓혀도 트랙 영역은 이만큼 남긴다.
const PHONE_HEAD = 60;       // 폰의 트랙 헤더 폭. 아이콘과 작은 이름만 두어 클립이 넓게 보인다. M, S는 트랙 편집 줄에 있다.
const SAMPLE_LIST_SNAP = 80; // 받은 샘플 목록을 이보다 낮게 줄이면 머리 줄만 남긴다. 0으로 기억한다.

const loadLayout = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {};
    return Object.fromEntries(Object.entries(LAYOUT_DEFAULT)
      .map(([key, value]) => [key, Number.isFinite(saved[key]) ? saved[key] : value]));
  } catch {
    return { ...LAYOUT_DEFAULT };
  }
};

const layout = loadLayout();
if (OLD_CONSOLE_FULL.includes(layout.console)) layout.console = LAYOUT_DEFAULT.console;

// 퍼포먼스를 펴느라 접어 둔 콘솔의 접기 전 높이. 접어 둔 것이 없으면 null.
// 잠시 접은 것이라 접힌 높이 대신 이 높이를 기억한다. 그래서 새로고침하면 콘솔이 원래대로 열린다.
let consoleWas = null;

const saveLayout = () => {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ ...layout, console: consoleWas ?? layout.console }));
  } catch {
    // 저장하지 못하면 다음에 처음 크기로 열린다.
  }
};

let headFrame = 0;
/** 트랙 헤더를 이 폭으로 그린다. 폰 화면의 폭은 정해져 있어 기억하지 않는다(setHead는 기억할 폭까지 바꾼다). */
const showHead = (width) => {
  view.head = width;
  document.body.style.setProperty('--head', `${width}px`);
  // 끄는 동안 너무 자주 다시 그리지 않도록 화면이 바뀔 때 한 번만 그린다.
  cancelAnimationFrame(headFrame);
  headFrame = requestAnimationFrame(() => arranger.render());
};
const setHead = (width) => {
  layout.head = width;
  showHead(width);
};

/** 폰 화면이면 트랙 헤더를 폰의 폭으로 맞춘다. */
const fitPhoneHead = () => {
  if (isPhone() && view.head !== PHONE_HEAD) showHead(PHONE_HEAD);
};

const bindLayout = () => {
  const inspector = byId('inspector');
  const consolePanel = byId('console');
  const fold = byId('console-fold');
  const splitInspector = byId('split-inspector');
  const inspectorButton = byId('show-inspector');
  const inspectorTablist = byId('insp-bar').querySelector('[role="tablist"]');
  const inspectorOrder = createInspectorOrder(inspectorTablist);   // 단추를 끌어 바꾸는 순서
  const inspectorTabs = inspectorOrder.tabs();
  let inspectorOpen = Math.max(INSPECTOR_MIN, layout.inspector);   // 닫기 전 폭. 다시 열 때 쓴다.
  // 인스펙터에 보이는 내용(clip, ext, tips). 세로 단추 줄에서 고르고, 다음에 열 때도 이어서 보인다.
  // 같은 줄의 믹스 단추는 인스펙터가 아니라 믹스 탭을 연다. 그래서 기억하지 않는다.
  const panes = inspectorTabs.map((tab) => tab.dataset.insp).filter((key) => key !== 'dj');
  let inspectorPane = panes.includes(localStorage.getItem(INSPECTOR_PANE_KEY)) ? localStorage.getItem(INSPECTOR_PANE_KEY) : 'clip';

  /** 세로 단추 줄의 표시를 지금 보이는 것에 맞춘다. 믹스를 보고 있으면 믹스 단추, 아니면 인스펙터가 열려 있을 때 그 내용의 단추다. */
  const renderInspectorBar = () => {
    const open = !inspector.hidden;
    const shown = isDjMode() ? 'dj' : inspectorPane;
    inspectorTabs.forEach((tab) => {
      const { insp } = tab.dataset;
      tab.setAttribute('aria-selected', String((open || isDjMode()) && insp === shown));
      tab.tabIndex = insp === shown ? 0 : -1;
      if (insp !== 'dj') byId(tab.getAttribute('aria-controls')).hidden = insp !== inspectorPane;
    });
    const label = open ? '인스펙터 닫기' : '인스펙터 열기';
    inspectorButton.title = `${label} (I)`;
    inspectorButton.setAttribute('aria-label', label);
    inspectorButton.setAttribute('aria-expanded', String(open));
    inspectorButton.querySelector('.icon').classList.toggle('flip', !open);   // 열림 «, 닫힘 »
  };

  const setInspector = (width) => {
    layout.inspector = width;
    inspector.style.width = `${width}px`;
    // 닫힐 만큼 좁히면 흐리게 보여 손을 떼면 닫힌다는 것을 알린다.
    inspector.classList.toggle('closing', width < INSPECTOR_SNAP);
  };

  /** 인스펙터를 열고 닫는다. 닫아도 폭은 기억해 두었다가 다시 열 때 쓴다. */
  const showInspector = (open) => {
    inspector.hidden = !open;
    splitInspector.hidden = !open;
    inspector.classList.remove('closing');
    layout.inspector = inspectorOpen;
    inspector.style.width = `${inspectorOpen}px`;
    renderInspectorBar();
  };

  /**
   * 세로 단추 줄의 내용 단추. 닫혀 있으면 그 내용으로 열고, 이미 그 내용을 보고 있으면 닫고, 아니면 그 내용으로 바꾼다.
   * 키보드로 옮길 때(toggle: false)는 닫지 않는다.
   * 믹스 단추는 믹스 탭을 열기만 하고, 다시 눌러도 닫지 않는다. 닫기는 탭의 ×, Esc, 보기 메뉴가 맡는다.
   */
  const pickInspectorPane = async (key, { toggle = true } = {}) => {
    if (key === 'dj') {
      await showDj(true);
      if (isDjMode()) byId('dj-booth').focus({ preventScroll: true });   // 보는 중에 또 눌렀으면 포커스가 단추에 남아 믹스의 화살표 단축키가 듣지 않는다
      return;
    }
    const wasDj = isDjMode();
    if (!(await toProject())) return;   // 프로젝트 탭으로 가서 그 내용을 보인다
    const same = key === inspectorPane && !inspector.hidden && !wasDj;
    inspectorPane = key;
    try { localStorage.setItem(INSPECTOR_PANE_KEY, key); } catch { /* 기억하지 못해도 괜찮다 */ }
    if (same && toggle) showInspector(false);
    else if (inspector.hidden) showInspector(true);
    else renderInspectorBar();
  };

  // 닫혀 있으면 열고, 다른 내용(확장, 도움말)을 보고 있으면 어레인지로 바꾼다. 이미 어레인지를 보고 있으면 그대로 둔다.
  showClipInspector = () => pickInspectorPane('clip', { toggle: false });

  // 믹스. 어레인지(트랙 화면)와 다른 모드라서 탭 줄에 제 탭이 생긴다. 프로젝트 탭으로 가도 믹스 탭은 남아 오갈 수 있다.
  // 그 탭을 보는 동안 인스펙터와 콘솔을 접고 트랙 화면 자리에 편다. 접은 것은 프로젝트 탭으로 돌아올 때 그대로 되돌린다.
  // 새로고침한 뒤에는 이어서 열지 않는다. 화면이 크게 바뀌는 일은 늘 사용자가 눌렀을 때만 일어나게 한다.
  let before = null;        // 믹스로 가기 전 배치 { inspector, console }
  let timelineOn = false;   // 퍼포먼스를 켜 두었는지. 믹스에 다녀와도 켜 둔 대로 다시 보인다.
  let foldDue = false;      // 퍼포먼스를 펴고 나서 콘솔을 접을지 아직 재지 않았는지. 폰 화면에서 폈으면 넓은 화면이 될 때까지 미룬다.
  let consoleLent = false;  // 넓은 화면에서 닫아 둔 콘솔을 폰 화면에서 보려고 잠시 열었는지

  /** DJ 화면을 바꾸고 그에 맞춰 배치를 바꾼다. dj-playing은 믹스, dj-timeline-on은 퍼포먼스(콘솔이 화면 아래에 겹쳐 뜬다)다. */
  const setDjMode = async (mode) => {
    const done = await dj.setMode(mode);
    document.body.classList.toggle('dj-playing', isDjMode());
    document.body.classList.toggle('dj-timeline-on', dj.mode() === 'timeline');
    renderPhone();
    return done;
  };

  /** 믹스를 떠나면 두 덱이 멈춘다. 음악이 나가고 있으면 잘못 누른 것일 수 있으니 먼저 묻는다. */
  const leavePlay = () => {
    const taped = dj.play.taped() !== null;
    if (!isDjMode() || !(dj.play.isPlaying() || taped)) return true;
    return confirmAsk(
      '믹스 나가기',
      `${dj.play.isPlaying() ? '두 덱의 재생을 멈추고' : '녹음을 끝내고'} 나갈까요?${taped ? ' 여기까지 녹음한 소리는 지워지지 않고 믹스에 남습니다.' : ''}`,
      { ok: '나가기' },
    );
  };

  showDj = async (open) => {
    if (open === isDjMode()) return true;
    if (!open && !(await leavePlay())) return false;
    if (open === isDjMode()) return true;   // 묻는 동안 다른 길로 이미 바뀌었다
    if (open) {
      stopTransport();   // 프로젝트 재생과 덱이 겹쳐 들리지 않게
      pluginWindow.close();   // 트랙이 보이지 않는 동안 트랙의 플러그인 창만 남지 않게
      before = { inspector: !inspector.hidden, console: !consolePanel.hidden };
      keepScroll();
    }
    const booth = byId('dj-booth');
    const inside = [booth, byId('ptab-rec')].some((el) => el.contains(document.activeElement));
    if (!(await setDjMode(open ? 'play' : timelineOn ? 'timeline' : null))) return false;
    showConsole(!open && before.console);
    showInspector(!open && before.inspector);
    settleTimeline();
    if (open) djTab = true;
    renderTitle();   // 탭 줄과 문서 제목. 빈 화면에서 열었으면 여기서 작업 화면이 보인다
    if (open) {
      booth.scrollTop = 0;
      booth.focus({ preventScroll: true });   // 키보드로도 바로 믹스 안을 옮겨 다닐 수 있게
    } else {
      arranger.render();   // 가려져 있던 트랙 화면을 다시 그린다
      applyScroll();
      if (inside) byId('insp-tab-dj').focus({ preventScroll: true });
    }
    return true;
  };
  closeDj = async () => {
    if (!(await showDj(false))) return;
    djTab = false;
    renderTitle();
  };

  // 퍼포먼스. 트랙 화면 위에 펴고 접는다. 프로젝트 재생, 인스펙터, 콘솔은 그대로 쓴다.
  // 펴 둔 동안 콘솔은 화면 아래에 겹쳐 뜬다(playground.css의 .dj-timeline-on). 콘솔을 끌어 올려도 판과 트랙 화면의 크기가 바뀌지 않는다.
  // 창이 낮아 트랙 화면이 너무 작아지면 콘솔을 바만 남기고 접어 두고, 닫을 때 그 높이로 되돌린다. 그사이 콘솔 높이를 직접 바꿨으면 건드리지 않는다.
  /** 펴진 퍼포먼스를 지금 화면에 맞추고, 펴고 나서 처음 한 번만 콘솔을 접을지 잰다. 다시 재면 직접 편 콘솔을 또 접게 된다. */
  const settleTimeline = () => {
    if (dj.mode() !== 'timeline') return;
    dj.timeline.fitPhone();   // 폰의 배치부터 맞춰야 트랙 화면의 높이를 바로 잰다
    if (!foldDue || isPhone()) return;    // 폰 화면에서는 콘솔이 다른 화면이라 접을 것이 없다
    foldDue = false;
    const seen = byId('arranger').clientHeight - (consoleNow - CONSOLE_BAR);   // 겹쳐 뜬 콘솔이 가리지 않는 트랙 화면의 높이
    if (!consolePanel.hidden && !isFolded() && seen < TIMELINE_ARRANGER) {
      consoleWas = layout.console;
      layout.console = CONSOLE_BAR;
      splitters[2].apply(CONSOLE_BAR);
    }
  };
  const showTimeline = async (open) => {
    timelineOn = open;
    foldDue = open;
    setPressed('djt-toggle', open);
    if (isDjMode()) return;
    await setDjMode(open ? 'timeline' : null);
    if (!open) {
      layout.console = consoleWas ?? layout.console;
      consoleWas = null;
      splitters[2].apply(layout.console);   // 겹쳐 뜬 동안 높이 올렸으면 트랙 화면을 남기는 높이로 줄어든다
      return;
    }
    settleTimeline();
  };
  // 믹스에서 메뉴로 골랐으면 프로젝트 탭으로 가서 편다.
  toggleTimeline = async () => {
    const open = isPhone() ? phoneView() !== 'dj' : dj.mode() !== 'timeline';
    if (!(await toProject())) return;
    if (isPhone()) await showPhoneView('tracks');   // 콘솔을 보고 있었으면 어레인지로 와서 편다
    await showTimeline(open);
  };
  on('djt-toggle', 'click', () => toggleTimeline());

  closeTimeline = () => showTimeline(false);

  // 폰 화면의 화면 바꾸기. 퍼포먼스는 넓은 화면처럼 어레인지 안에서 펴고 접는다(toggleTimeline).
  // 콘솔을 보는 동안에는 편 채 가려져서, 걸어 둔 효과를 들으며 볼륨을 맞출 수 있다. 어레인지로 돌아오면 편 그대로다.
  // 믹스는 넓은 화면처럼 제 탭에 열고, 다른 화면을 누르면 프로젝트 탭으로 돌아온다.
  showPhoneView = async (next) => {
    if (next === 'decks') {
      await showDj(true);
      return;
    }
    if (!(await toProject())) return;
    phoneConsole = next === 'console';
    if (phoneConsole && consolePanel.hidden) {
      showConsole(true);
      consoleLent = true;
    }
    fitPhoneHead();
    renderPhone();
  };

  leavePhone = () => {
    if (consoleLent) {
      phoneConsole = false;
      if (isDjMode()) before.console = false;   // 믹스를 보는 동안에는 돌아갈 배치에만 적는다
      else showConsole(false);
    }
    consoleLent = false;
    settleTimeline();
  };

  // 맨 위 « / » 단추는 인스펙터를 열고 닫는다. 메뉴와 I 키도 이 단추를 누른다.
  // 믹스를 보고 있으면 프로젝트 탭으로 가서 인스펙터를 연다.
  inspectorButton.addEventListener('click', async () => {
    const open = inspector.hidden;
    if (await toProject()) showInspector(open);
  });
  inspectorTabs.forEach((tab) => tab.addEventListener('click', () => pickInspectorPane(tab.dataset.insp)));
  // 내용 단추 사이는 위아래 화살표와 Home, End로 옮긴다. 옮기면 바로 그 내용을 보인다(닫혀 있으면 연다).
  // 믹스는 화면이 크게 바뀌므로 지나가다 열리지 않게 포커스만 옮기고, Enter를 눌러야 연다.
  // Alt와 함께 누른 것은 단추의 순서를 바꾸는 키다(insp-order.js).
  inspectorTablist.addEventListener('keydown', (event) => {
    if (event.altKey) return;
    const shown = inspectorOrder.tabs();
    const at = shown.indexOf(document.activeElement);
    const to = {
      ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: shown.length - 1,
    }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const next = shown[(to + shown.length) % shown.length];
    if (next.dataset.insp === 'dj') next.focus();
    else pickInspectorPane(next.dataset.insp, { toggle: false }).then(() => next.focus());
  });
  renderInspectorBar();

  // 접기 전 높이. 다시 펼 때 쓴다. 접힌 채로 열었으면 처음 높이로 편다.
  let lastOpen = layout.console >= CONSOLE_SNAP ? layout.console : LAYOUT_DEFAULT.console;
  // 지금 보이는 높이. 창이 낮으면 기억한 높이(layout.console)보다 작다. 기억한 높이는 직접 끌거나 접고 펼 때만 바꿔, 창을 다시 키우면 돌아온다.
  let consoleNow = layout.console;
  let raised = null;   // 퍼포먼스를 펴 둔 채 직접 정한 콘솔 높이. 아직 정하지 않았으면 null
  const isFolded = () => consolePanel.classList.contains('folded');

  /**
   * 콘솔을 이 높이로 보인다. 안쪽은 이 창에서 올릴 수 있는 가장 큰 높이에 맞춰 두므로, 끌어서 낮추면 아래가 가려지고 끝까지 올리면 다 보인다.
   * 아주 낮게 줄이려 했을 때(wanted)만 접어 바를 남긴다. 창이 낮아 바란 높이보다 덜 보이는 것(wanted가 height보다 크다)은 접은 것이 아니다.
   */
  const setConsole = (height, wanted) => {
    const folded = wanted < CONSOLE_SNAP && wanted < height + 1;
    const next = folded ? CONSOLE_BAR : height;
    consoleNow = next;
    consolePanel.style.height = `${next}px`;
    consolePanel.style.setProperty('--console-full', `${consoleMax()}px`);   // 낮은 창에서는 페이더를 줄여 단추와 이름까지 보인다
    document.body.style.setProperty('--console-now', `${next}px`);   // 겹쳐 뜬 콘솔의 경계 손잡이가 따라간다
    consolePanel.classList.toggle('folded', folded);
    fold.setAttribute('aria-expanded', String(!folded));
    const label = folded ? '콘솔 펼치기' : '콘솔 접기';
    fold.title = label;
    fold.setAttribute('aria-label', label);
  };

  const strips = byId('strips');
  const showBus = () => {
    const share = Math.min(0.95, Math.max(0, layout.busShare));
    strips.style.setProperty('--bus', `${(share * 100).toFixed(3)}%`);
  };
  /** 끄는 동안 받은 폭(px)을 콘솔 폭에 대한 비율로 바꿔 둔다. 콘솔이 숨어 폭을 잴 수 없으면 그대로 둔다. */
  const setBus = (width) => {
    if (!strips.clientWidth) return;
    layout.busShare = width / strips.clientWidth;
    showBus();
  };

  /**
   * 콘솔의 가장 큰 높이. 처음 높이보다 크게는 늘리지 않고, 트랙 영역을 남긴다.
   * 퍼포먼스를 펴 두었으면 겹쳐 떠서 다른 화면의 자리를 빼앗지 않으므로, 컨트롤 바 바로 아래까지 올릴 수 있다.
   */
  const consoleMax = () => {
    const room = dj.mode() === 'timeline'
      ? document.querySelector('.workspace').offsetHeight + (consolePanel.hidden ? 0 : CONSOLE_BAR)   // 콘솔이 보이면 작업 영역이 바의 높이만큼 비켜 있다
      : window.innerHeight - BAR_HEIGHT - MIN_ARRANGER;
    return Math.max(CONSOLE_BAR, Math.min(LAYOUT_DEFAULT.console, room));
  };

  /** 접힌 콘솔을 펼칠 높이. 퍼포먼스를 펴 두었으면 직접 정한 높이로, 정한 적이 없으면 판을 가리지 않고 트랙 화면도 조금 보이는 높이로 연다. */
  const openHeight = () => {
    if (dj.mode() !== 'timeline') return lastOpen;
    const clear = byId('arranger').offsetHeight + CONSOLE_BAR - MIN_ARRANGER;
    return raised ?? Math.min(lastOpen, Math.max(CONSOLE_OPEN, clear));
  };

  const splitters = [
    attachSplitter(splitInspector, {
      axis: 'x',
      label: '인스펙터 폭',
      initial: LAYOUT_DEFAULT.inspector,
      get: () => layout.inspector,
      set: setInspector,
      min: () => 0,     // 끝까지 줄일 수 있고, 손을 떼면 닫힌다.
      max: () => 480,
      onEnd: () => {
        if (layout.inspector < INSPECTOR_SNAP) {
          showInspector(false);
        } else {
          if (layout.inspector < INSPECTOR_MIN) splitters[0].apply(INSPECTOR_MIN);
          // 끄는 도중의 폭이 아니라 다 끈 뒤의 폭을 기억한다.
          inspectorOpen = layout.inspector;
        }
        saveLayout();
      },
    }),
    attachSplitter(byId('split-head'), {
      axis: 'x',
      label: '트랙 헤더 폭',
      initial: LAYOUT_DEFAULT.head,
      get: () => layout.head,
      set: setHead,
      min: () => 160,
      max: () => Math.max(160, Math.min(520, byId('arranger').clientWidth - 200)),
      onEnd: saveLayout,
    }),
    attachSplitter(byId('split-console'), {
      axis: 'y',
      label: '콘솔 높이',
      initial: LAYOUT_DEFAULT.console,
      invert: true,   // 위로 끌면 콘솔이 커진다.
      get: () => consoleNow,
      set: setConsole,
      min: () => CONSOLE_BAR,
      max: consoleMax,
      // 끄는 도중의 높이가 아니라 다 끈 뒤의 높이를 기억한다.
      onEnd: () => {
        consoleWas = null;
        if (isFolded()) {
          layout.console = CONSOLE_BAR;
        } else {
          // 창이 낮아 더 올릴 수 없는 높이면, 전에 정해 둔 더 큰 높이를 잊지 않는다.
          layout.console = consoleNow < consoleMax() ? consoleNow : Math.max(consoleNow, layout.console);
          if (dj.mode() === 'timeline') raised = layout.console;
          else lastOpen = layout.console;
        }
        saveLayout();
      },
    }),
    // 실제 DAW 콘솔처럼 트랙 스트립과 마스터 칸 사이 경계를 좌우로 끈다. 왼쪽으로 끌면 마스터 칸이 넓어진다.
    attachSplitter(byId('split-bus'), {
      axis: 'x',
      label: '마스터 칸 폭',
      initial: () => LAYOUT_DEFAULT.busShare * strips.clientWidth,
      invert: true,
      get: () => layout.busShare * strips.clientWidth,
      set: setBus,
      min: () => BUS_MIN,
      max: () => Math.max(BUS_MIN, strips.clientWidth - STRIPS_MIN),
      onEnd: saveLayout,
    }),
  ];

  // 샘플 브라우저 폭. 인스펙터와 달리 끝까지 줄여도 닫히지 않고, 닫기는 패널의 X 단추로 한다.
  const samplePanel = byId('sample-panel');
  const splitSample = byId('split-sample');
  const sampleSplitter = attachSplitter(splitSample, {
    axis: 'x',
    label: '샘플 브라우저 폭',
    initial: LAYOUT_DEFAULT.samples,
    get: () => layout.samples,
    set: (width) => {
      layout.samples = width;
      samplePanel.style.width = `${width}px`;
    },
    min: () => SAMPLES_MIN,
    max: () => {
      const used = byId('insp-bar').offsetWidth + (inspector.hidden ? 0 : layout.inspector) + ARRANGER_MIN;
      return Math.max(SAMPLES_MIN, Math.min(SAMPLES_MAX, window.innerWidth - used));
    },
    onEnd: saveLayout,
  });
  // 받은 샘플 목록 높이. 콘솔처럼 위 경계를 끌고, 끝까지 줄이면 머리 줄만 남는다(0으로 기억).
  // 가장 높게는 패널 머리 아래 자리의 절반까지라, 사이트 화면이 목록보다 작아지지 않는다.
  const shelf = byId('sb-shelf');
  const listHead = byId('sb-list-head');
  const isShelfFolded = () => shelf.classList.contains('folded');
  let shelfOpen = layout.sampleList >= SAMPLE_LIST_SNAP ? layout.sampleList : LAYOUT_DEFAULT.sampleList;
  let shelfHeight = layout.sampleList;   // 지금 보이는 높이. 창이 낮아 줄어든 것은 기억하지 않는다.
  const shelfBar = () => listHead.offsetHeight;
  const shelfMax = () => {
    const body = samplePanel.clientHeight - samplePanel.querySelector('.sb-top').offsetHeight - samplePanel.querySelector('.sb-head').offsetHeight;
    return Math.max(shelfBar(), Math.floor(body / 2));
  };
  const shelfSplitter = attachSplitter(byId('split-sample-list'), {
    axis: 'y',
    label: '받은 샘플 목록 높이',
    initial: LAYOUT_DEFAULT.sampleList,
    invert: true,   // 위로 끌면 목록이 커진다.
    get: () => (isShelfFolded() ? shelfBar() : shelfHeight),
    set: (height) => {
      const folded = height < SAMPLE_LIST_SNAP;
      shelfHeight = folded ? 0 : height;
      shelf.classList.toggle('folded', folded);
      shelf.style.height = folded ? '' : `${height}px`;
    },
    min: shelfBar,
    max: shelfMax,
    // 끄는 도중이 아니라 다 끈 뒤의 높이를 펼 때 쓸 높이로 기억한다.
    onEnd: () => {
      layout.sampleList = shelfHeight;
      if (!isShelfFolded()) shelfOpen = shelfHeight;
      saveLayout();
    },
  });
  // 창 크기가 바뀌거나 패널을 열 때 기억한 높이로 맞춘다. 패널이 화면에 없으면(좁은 창) 잴 수 없으니 건너뛴다.
  const fitShelf = () => {
    // 웹은 높이 손잡이가 없고 목록이 패널을 다 쓴다.
    if (samplePanel.offsetHeight && samplePanel.classList.contains('desktop')) shelfSplitter.apply(layout.sampleList);
  };
  // 콘솔 바처럼 머리 줄을 더블클릭하면 접고 편다.
  listHead.addEventListener('dblclick', (event) => {
    if (event.target.closest('button')) return;
    shelfSplitter.apply(isShelfFolded() ? shelfOpen : 0);
    layout.sampleList = shelfHeight;
    saveLayout();
  });

  layoutSamples = (open) => {
    splitSample.hidden = !open;
    if (open) {
      sampleSplitter.apply(layout.samples);
      fitShelf();
    }
  };

  const toggleFold = () => {
    layout.console = isFolded() ? openHeight() : CONSOLE_BAR;
    consoleWas = null;
    splitters[2].apply(layout.console);
    saveLayout();
  };
  fold.addEventListener('click', toggleFold);
  byId('console-bar').addEventListener('dblclick', (event) => {
    if (!event.target.closest('button')) toggleFold();
  });
  const fit = () => {
    if (!inspector.hidden) splitters[0].apply(layout.inspector);
    if (!samplePanel.hidden) {
      sampleSplitter.apply(layout.samples);
      fitShelf();
    }
    fitPhoneHead();
    if (!isPhone()) splitters[1].apply(layout.head);
    splitters[2].apply(layout.console);
  };
  // 마스터 칸 폭은 비율(%)이라 창 크기가 바뀌어도 CSS가 맞춘다.
  showBus();
  fit();
  // 창이 작아지면 콘솔과 헤더가 화면을 넘지 않도록 다시 맞춘다. 콘솔은 창을 다시 키우면 기억한 높이로 돌아온다.
  window.addEventListener('resize', fit);
};

/** 늘이기 방식 셀렉트의 항목. 어떤 소리에 맞는지로 묶는다. */
const MODE_OPTIONS = [...new Set(Object.values(STRETCH_MODES).map(({ group }) => group))].map((group) => {
  const options = Object.entries(STRETCH_MODES).filter(([, mode]) => mode.group === group);
  return `<optgroup label="${group}">${options.map(([id, { label }]) => `<option value="${id}">${label}</option>`).join('')}</optgroup>`;
}).join('');

const bindInspector = () => {
  on('ins-ratio', 'change', ({ target }) => {
    const percent = parseFloat(target.value);
    if (percent >= 25 && percent <= 400) setRatio(percent / 100);
    else toast('늘이기 비율은 25%부터 400%까지 넣을 수 있습니다.');
    renderInspector();
  });
  on('ins-ratio', 'keydown', (event) => {
    if (event.key === 'Enter') event.target.blur();
  });
  byId('ins-mode').innerHTML = MODE_OPTIONS;
  byId('ins-multi-mode').innerHTML = `<option value="" hidden>여러 가지</option>${MODE_OPTIONS}`;
  ['ins-mode', 'ins-multi-mode'].forEach((id) => on(id, 'change', ({ target }) => setMode({ stretchMode: target.value })));
  on('ins-coherence', 'change', ({ target }) => {
    const value = Number(target.value);
    if (target.value.trim() !== '' && value >= 0 && value <= 100) setMode({ coherence: Math.round(value) });
    else toast('음높이 일관성은 0부터 100까지 넣을 수 있습니다.');
    renderInspector();
  });
  on('ins-coherence', 'keydown', (event) => {
    if (event.key === 'Enter') event.target.blur();
  });
  on('ins-fit', 'click', () => {
    const clip = selectedClip();
    const tempo = clip && clipTempo(project, clip, library.get(clip.sourceId));
    if (tempo) setRatio(tempo.source / tempo.target);
  });
  // 원본 템포를 직접 고친다. 비우면 파일 이름이나 자동 추정 값으로 돌아간다.
  on('ins-bpm', 'change', ({ target }) => {
    const clip = selectedClip();
    if (!clip) return;
    const tempos = { ...project.tempos };
    const value = parseFloat(target.value);
    if (target.value.trim() === '') delete tempos[clip.sourceId];
    else if (value >= MIN_BPM && value <= MAX_BPM) tempos[clip.sourceId] = { bpm: value, from: 'user' };
    else {
      toast(`원본 템포는 ${MIN_BPM}부터 ${MAX_BPM} BPM까지 넣을 수 있습니다.`);
      renderInspector();
      return;
    }
    commit({ ...project, tempos });
  });
  on('ins-bpm', 'keydown', (event) => {
    if (event.key === 'Enter') event.target.blur();
  });
  // 피치(원래 음에서 몇 반음). 범위 밖이나 소수는 알리고 되돌린다.
  on('ins-pitch', 'change', ({ target }) => {
    const value = Number(target.value);
    if (target.value.trim() !== '' && Number.isInteger(value) && value >= MIN_PITCH && value <= MAX_PITCH) setPitch(value);
    else toast(`피치는 원본에서 ${MIN_PITCH}부터 +${MAX_PITCH}반음까지 정수로 넣을 수 있습니다.`);
    renderInspector();
  });
  on('ins-pitch', 'keydown', (event) => {
    if (event.key === 'Enter') event.target.blur();
  });
  // 페이드 인, 페이드 아웃. 반대쪽 페이드를 넘는 길이를 넣으면 넣을 수 있는 데까지만 넣고 알린다.
  Object.entries(FADE_INPUTS).forEach(([side, id]) => {
    on(id, 'change', ({ target }) => {
      const clip = selectedClip();
      const value = Number(target.value);
      if (!clip) return;
      if (target.value.trim() === '' || !(value >= 0)) toast(`${FADES[side]} 길이는 0초부터 넣을 수 있습니다.`);
      else {
        const max = maxFade(clip, side);
        if (value > max + 0.005) toast(`이 클립의 ${FADES[side]}은 ${max.toFixed(2)}초까지 넣을 수 있습니다.`);
        actions.setFade(clip.id, side, { length: value });
      }
      renderInspector();
    });
    on(id, 'keydown', (event) => {
      if (event.key === 'Enter') event.target.blur();
    });
    on(`${id}-shape`, 'change', ({ target }) => {
      const clip = selectedClip();
      if (clip) actions.setFade(clip.id, side, { shape: target.value });
    });
  });
  on('ins-pitch-reset', 'click', () => setPitch(0));
  on('ins-multi-transpose', 'click', transposeSelected);
  on('ins-reset', 'click', () => setRatio(1));
  on('ins-gain-reset', 'click', () => {
    const clip = selectedClip();
    if (clip) actions.setClipGain(clip.id, gainPair(clip));
  });
  on('ins-delete', 'click', deleteSelected);
  on('ins-merge', 'click', mergeSelected);
  on('ins-multi-delete', 'click', deleteSelected);
};

const isTyping = (target) =>
  target.matches?.('input:not([type=range]):not([type=checkbox]), select, textarea');

/** 글자 칸에 치던 값(템포, 이름 등)을 프로젝트에 넣는다. 칸은 벗어날 때 값을 넘기므로, 저장하거나 내보내거나 나가기 전에 칸에서 나온다. */
const settleTyping = () => {
  if (isTyping(document.activeElement)) document.activeElement.blur();
};

/** 방향키를 포커스가 있는 페이더, 노브, 탭이 썼거나 쓸 것인지. 그러면 단축키로 쓰지 않는다. */
const arrowTaken = (event) => event.defaultPrevented || Boolean(event.target.closest?.('input, [role="slider"], [role="tab"]'));

/** 믹스의 단축키. 보이지 않는 트랙 화면을 바꾸는 편집 단축키는 듣지 않는다. */
const playKeys = (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const handlers = {
    Space: dj.play.toggle,   // 마지막에 만진 덱
    KeyI: () => byId('show-inspector').click(),
    KeyX: toggleConsole,
    KeyB: samples.toggle,
    Escape: closeDj,
  };
  // 효과음 패드: 덱 A는 숫자 키 1~0, 덱 B는 A S D F G H J K L ;
  const pad = playPadOf(event.code);
  // 효과와 EQ 노브(덱 A는 Q W E R T, Z C V, 덱 B는 Y U O P [, N M ,), 크로스페이더(← →). Shift와 함께 누르면 반대쪽으로 돌린다.
  // 노브는 톡 누르면 한 단계, 꾹 누르면 1%씩이다. 누르고 있는 동안 ← →는 크로스페이더가 아니라 그 노브를 돌린다(dj-knob-keys.js).
  const control = pad ? null : playControlOf(event.code);
  if (control?.cross && arrowTaken(event)) return;
  let handle = handlers[event.code];
  if (pad) handle = () => dj.trigger(pad.i, pad.side);
  else if (control) handle = () => dj.play.press(event.code, control, event.shiftKey ? -1 : 1);
  if (!handle) return;
  event.preventDefault();
  if (!event.repeat) handle();
};

// 트랙 화면 밖에서 아무것도 하지 않는 빈 바탕. 단추, 입력칸, 노브처럼 쓰는 것과 고른 클립을 다루는 인스펙터,
// 치느라 자꾸 누르는 퍼포먼스는 넣지 않는다. 그것을 쓰려고 누를 때 고른 것이 풀리면 안 된다.
const BLANKS = '.menubar, .tabstrip, .bar, .bar-side, .bar-center, .insp-bar, .console-bar, .console-title, .strip-list, .bus-pane';

/** 빈 바탕을 누르면 트랙 화면의 빈 곳을 누른 것처럼 고른 트랙과 클립을 푼다. */
const bindDeselect = () => {
  document.querySelector('.pg-app').addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.target.matches(BLANKS) || onScrollbar(event.target, event)) return;
    if (!isDjMode()) arranger.deselectAll();   // 믹스에서는 트랙 화면이 보이지 않는다
  });
};

/**
 * 고르기(select. 박자, 클립 편집 대상, 페이드 곡선, 퍼포먼스의 트랙과 FX 등)를 마우스로 바꿨으면 포커스를 놓는다.
 * 포커스가 남아 있으면 이어서 누르는 단축키(Space, 효과, 패드)를 고르기가 가져간다. 키보드로 고르는 중이면 이어서 고를 수 있게 그대로 둔다.
 */
const bindSelects = () => {
  const app = document.querySelector('.pg-app');
  let byPointer = false;
  app.addEventListener('pointerdown', () => { byPointer = true; }, true);
  app.addEventListener('keydown', () => { byPointer = false; }, true);
  app.addEventListener('change', ({ target }) => {
    if (byPointer && target.matches('select')) target.blur();
  });
};

const CLICK_WAIT = 100;   // 손을 떼고 클릭이 오기까지(ms). 손가락은 마우스보다 조금 늦게 온다

/**
 * 글자 칸(인스펙터, 템포, 트랙과 프로젝트 이름, 그래프 점의 값)에 치다가 곧바로 다른 곳을 누르면, 누른 일보다 치던 값을 먼저 넣는다.
 * 트랙 화면은 누르기를 스스로 다뤄서 칸이 포커스를 놓지 않는다. 그대로 두면 클립 A에 치던 값이 그다음에 고른 클립 B에 들어가고,
 * 이어서 누른 Space 같은 단축키도 칸이 가져간다. 값을 넣으면 화면을 새로 그리므로 손을 뗄 때까지 미룬다(putOff).
 */
const bindSettle = () => {
  const settle = async ({ target }) => {
    const field = document.activeElement;
    if (!isTyping(field) || field.contains(target) || field.closest('dialog')) return;
    putOff ??= new Set();
    arranger.freeze(true);
    settleTyping();
    do {
      await handsOff();
      await new Promise((resolve) => { setTimeout(resolve, CLICK_WAIT); });
    } while (pressing);
    drawNow();
  };
  // 손가락으로 단추를 누를 때는 뗄 때 넣는다. 닿자마자 칸을 벗어나면 폰의 자판이 내려가며 화면이 밀려, 엉뚱한 단추가 눌린다.
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || byId('arranger').contains(event.target)) settle(event);
  }, true);
  window.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'touch') settle(event);
  }, true);
  // 페이더의 change는 손을 뗀 바로 뒤에 온다. 그 뒤에도 끝나지 않은 것만 마무리한다. 그사이 다른 것을 끌기 시작했으면 그 손을 뗄 때 한다.
  ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, () => {
    setTimeout(() => { if (!pressing) endTurn(); });
  }, true));
};

const bindKeys = () => {
  window.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === 's') {
      event.preventDefault();
      if (!tabs.length || event.repeat) return;   // 빈 화면에서는 저장할 프로젝트가 보이지 않는다.
      if (event.shiftKey) downloadProject();
      else save();
      return;
    }
    if (mod && key === 'o') {
      event.preventDefault();
      if (!event.repeat) byId('file-project').click();
      return;
    }
    if (event.key === 'F1') {
      event.preventDefault();
      openHelp();
      return;
    }
    if (isTyping(event.target) || byId('help').open || saves.isOpen() || asker.isOpen() || newProjectDialog.isOpen()
      || transposeDialog.isOpen() || tempoDialog.isOpen() || dj.isPicking() || isPhoneMenuOpen()) return;
    if (isDjMode()) {
      playKeys(event);
      return;
    }
    if (!tabs.length) return;   // 빈 화면에서는 재생, 편집 단축키를 받지 않는다.

    // 폰 화면에서 콘솔을 보는 동안에는 클립이 보이지 않는다. 모르는 사이에 클립이 바뀌지 않게, 클립을 고치는 단축키를 받지 않는다. 고른 클립이 없으면 Delete는 트랙을 지울지 묻는다.
    const editsClips = (mod && !event.shiftKey && ['v', 'a', 'j'].includes(key))
      || (['Delete', 'Backspace'].includes(event.key) && Boolean(view.envSel || view.selection.length));
    if (editsClips && isPhone() && phoneView() === 'console') {
      event.preventDefault();
      return;
    }

    if (mod && !event.shiftKey && (key === 'c' || key === 'v')) {
      event.preventDefault();
      if (key === 'c') copySelected();
      else pasteClip();
      return;
    }
    if (mod && !event.shiftKey && (key === 'a' || key === 'j')) {
      event.preventDefault();
      if (key === 'a') selectAll();
      else mergeSelected();
      return;
    }
    if (mod && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo();
      else undo();
      return;
    }
    // Ctrl+→ 확대, Ctrl+← 축소. 글자를 고치는 중이면 위에서 이미 빠져서 단어 단위 이동은 그대로 된다.
    if (mod && !event.shiftKey && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      actions.zoom(event.key === 'ArrowRight' ? 1.25 : 0.8, null);
      return;
    }
    if (mod || event.altKey) return;

    // 퍼포먼스를 펴 두었으면 숫자 키 1~0이 효과음 패드다(믹스의 덱 A와 같은 키). 누르고 있어 되풀이되는 입력은 받지 않는다.
    const timeline = dj.mode() === 'timeline';
    const padKey = timeline ? playPadOf(event.code) : null;
    if (padKey?.side === 'a') {
      event.preventDefault();
      if (!event.repeat) dj.trigger(padKey.i);
      return;
    }

    // 퍼포먼스의 효과 노브는 믹스의 덱 A처럼 Q W E R T로 돌린다. 톡 누르면 한 단계, 꾹 누르면 1%씩이고, 누른 채 ← →로 줄이고 키운다(dj-knob-keys.js).
    // 멈춰 있을 때는 세팅값을 맞춘다. Shift와 함께 누르면 반대쪽으로 돌린다. EQ는 콘솔에 있어 단축키가 없다.
    const knob = timeline ? knobKeyOf(event.code) : null;
    if (knob?.side === 'a' && knob.fx) {
      event.preventDefault();
      if (!event.repeat) dj.timeline.press(event.code, knob.fx, event.shiftKey ? -1 : 1);
      return;
    }

    // 퍼포먼스를 펴 두었으면 ↑ ↓로 효과를 걸 트랙을 바꾼다. 한 손은 효과, 한 손은 트랙을 맡는다. 누르고 있으면 이어서 옮긴다.
    const trackDir = timeline ? { ArrowUp: -1, ArrowDown: 1 }[event.code] : null;
    if (trackDir && !arrowTaken(event)) {
      event.preventDefault();
      dj.timeline.moveTrack(trackDir);
      return;
    }

    const handlers = {
      Space: togglePlay,
      KeyL: () => byId('loop').click(),
      KeyM: () => byId('metro').click(),
      KeyI: () => byId('show-inspector').click(),
      KeyX: toggleConsole,
      KeyB: samples.toggle,
      Home: () => seek(0),
      Delete: deleteByKey,
      Backspace: deleteByKey,
      Escape: () => actions.select(null),
    };
    const handle = handlers[event.code];
    if (!handle) return;
    event.preventDefault();
    // 누르고 있어 되풀이되는 입력은 받지 않는다. 재생이 수십 번 새로 시작하고, M과 L은 실행 취소 기록을 다 채워 그 전의 편집을 되돌릴 수 없게 되고,
    // Delete는 클립을 지운 다음 트랙까지 지울지 묻는다.
    if (!event.repeat) handle();
  });

  window.addEventListener('beforeunload', (event) => {
    if (leaving) return;
    settleTyping();
    if (hasUnfinished()) event.preventDefault();
  });
  // 계산기에 갔다가 '뒤로'로 돌아오면 브라우저가 떠날 때의 화면을 그대로 되살린다. leaving이 켜진 채로 남으면 다음에 나갈 때 묻지 않는다.
  window.addEventListener('pageshow', () => { leaving = false; });

  // PC 앱: 저장하지 않은 프로젝트 때문에 창 닫기가 막히면, 탭을 닫을 때와 같은 창으로 프로젝트마다 저장할지 묻는다.
  // 모두 답하면(저장 또는 저장 안 함) 창을 닫고, 하나라도 취소하면 그대로 둔다.
  let askingClose = false;
  window.pgApp?.onCloseRequest(async () => {
    if (askingClose) return;   // 묻는 동안 닫기 단추를 또 누른 때
    askingClose = true;
    try {
      if (!(await confirmLeave())) return;
      leaving = true;
      window.pgApp.close();
    } finally {
      askingClose = false;
    }
  });
};

/* ---------- 매 화면마다 ---------- */

/** 소리를 잇는 일. 화면이 가려져 있는 동안에도 한다(hidden-clock.js). */
const keepSound = () => {
  engine.tick();
  dj.keep();
};

const frame = () => {
  requestAnimationFrame(frame);   // 먼저 예약한다. 끝에서 하면 아래에서 오류가 한 번만 나도 화면이 새로고침할 때까지 멈춘다.
  keepSound();
  const position = engine.position();
  if (position !== null) {
    view.playhead = position;
    arranger.movePlayhead(position);
    arranger.follow(position);
  }
  const shown = phoneSeek.held() ?? view.playhead;   // 위치 막대를 끄는 동안에는 손가락이 가리키는 시간을 보인다
  renderLcd(shown);
  if (phoneConsole && isPhone()) phoneSeek.draw(shown);
  mixer.drawMeters(engine.levels());
  mixer.drawBeat(position);
  drawMasterBar();
  arranger.drawMeters();
  arranger.drawLaneValues(view.playhead);   // 레인 값 상자: 재생선 자리의 실제 값(재생하면 그래프를 따라간다)
  dj.frame();   // 퍼포먼스와 믹스: 레코드판, 효과 노브 표시
  arranger.fillShots();   // 나고 있는 효과음이 얼마나 났는지
};

/* ---------- 시작 ---------- */

// 늘이기 계산이 시작되거나 끝나면 클립 표시를 바꾸고, 재생 중이면 늘인 소리로 바꿔 들려준다.
// 키 감지가 끝났을 때도 불리므로, 속성 칸의 키도 다시 그린다.
library.subscribe(() => {
  arranger.render();
  engine.refresh();
  renderInspector();
});

new ResizeObserver(() => arranger.render()).observe(byId('arranger'));

bindBar();
bindInspector();
bindLayout();
bindKeys();
bindSettle();
bindSelects();
bindDeselect();
renderAll();
byId('boot').remove();
requestAnimationFrame(frame);
createHiddenClock({ run: keepSound, playing: engine.isPlaying });

// 지난번에 열어 둔 탭들을 다시 연다(저장해 둔 프로젝트만). 예전 방식으로 하나만 저장해 둔 것이 있으면 먼저 목록으로 옮긴다.
// 다 열 때까지 화면은 숨겨 둔다(html.loading). 먼저 보이면 빈 화면이나 빈 새 프로젝트가 잠깐 나왔다가 바뀐다.
(async () => {
  let restored = false;
  try {
    await restoreTabs();
    restored = true;
  } finally {
    restoringTabs = false;
    // 끝까지 열었을 때만 지금 탭들을 기억한다. 도중에 실패하면 지난번 목록을 그대로 두어 다음에 다시 열 수 있게 한다.
    if (restored) {
      persistTabs();
      setCurrentSave(null);   // 탭 목록으로 옮겼으니 예전 '마지막 프로젝트' 기억은 지운다.
    }
    await startFromCalculator();
    renderTitle();
    document.documentElement.classList.remove('loading');
  }
})();

/**
 * 계산기의 '이 BPM으로 DAW 시작하기'로 왔으면(주소가 ?daw=new) 계산기에 넣은 반주 BPM으로 새 프로젝트 탭을 만들어 보인다.
 * 박자는 계산기 값이 DAW에도 있는 3/4, 4/4일 때만 따르고, 나머지는 4/4로 한다.
 * 새로고침할 때 또 만들지 않게 주소는 ?daw로 바꿔 둔다.
 */
async function startFromCalculator() {
  if (new URLSearchParams(window.location.search).get('daw') !== 'new') return;
  window.history.replaceState(null, '', '?daw');
  const bpm = calculator.bpm.bi;
  const beatsPerBar = [3, 4].includes(calculator.beatsPerBar) ? calculator.beatsPerBar : 4;
  const base = createProject(bpm);
  await addTab({ ...base, beatsPerBar, loop: { ...base.loop, end: (60 / bpm) * beatsPerBar * 4 } });
}

async function restoreTabs() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(TABS_KEY));
  } catch {
    stored = null;
  }
  let ids = Array.isArray(stored?.ids) ? stored.ids : [];
  let active = stored?.active ?? null;
  // 탭이 생기기 전에는 마지막 프로젝트 하나만 기억했다.
  const previous = getCurrentSave();
  if (!ids.length && previous) {
    ids = [previous];
    active = previous;
  }
  const migrated = await migrateLegacy(newId('p')).catch(() => null);
  if (migrated && !ids.length) {
    ids = [migrated];
    active = migrated;
    setCurrentSave(migrated);   // 다 열기 전에 새로고침해도 옮긴 칸을 다시 열 수 있게
  }

  let opened = 0;
  for (const id of ids) {
    // eslint-disable-next-line no-await-in-loop
    const entry = await getSave(id).catch(() => null);
    if (!entry) continue;
    // eslint-disable-next-line no-await-in-loop
    if (opened > 0 && !(await addTab())) break;
    try {
      // eslint-disable-next-line no-await-in-loop
      await loadProject(entry.blob, activeTab, { name: entry.name, saveId: id, savedAt: entry.savedAt });
      opened += 1;
    } catch {
      // 망가진 저장은 건너뛴다.
      // eslint-disable-next-line no-await-in-loop
      if (opened > 0) await closeTab(activeTab.id, { force: true });
    }
  }
  const target = tabs.find((tab) => tabInfo(tab).saveId === active);
  if (target) await selectTab(target.id);
  if (opened > 1) tellOpened(`지난번에 열어 둔 프로젝트 ${opened}개를 탭으로 다시 엽니다.`, tabs.map(projectOf));
  else if (opened === 1 && project.clips.length) tellOpened(`저장해 둔 '${project.name}' 프로젝트를 이어서 엽니다.`, [project]);
}
