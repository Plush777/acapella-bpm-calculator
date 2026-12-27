// 믹스의 곡 목록. 곡을 더하고, 덱 A나 B에 올린다.
//
// - '이 프로젝트의 소리'는 지금 프로젝트에 놓은 오디오이고, '가져온 곡'은 여기서 더한 파일이다.
// - 가져온 곡은 이 브라우저(IndexedDB)에 기억한다. 곡 정보(songs)와 파일(files)을 따로 두어 목록을 그릴 때 파일까지 읽지 않는다.
// - 템포는 파일 이름에 있으면 그 값을, 없으면 소리를 분석해 어림한다. 틀리면 목록에서 바로 고친다.
// - 덱에 처음 올릴 때 곡의 음량을 재서 곡 정보에 함께 기억한다. 덱이 이 값으로 곡마다 크기를 맞춘다(play-engine.js).
// - 줄을 덱으로 끌거나 A, B 단추를 누르면 올라간다. 더블클릭하면 비었거나 멈춰 있는 덱에 올린다.

import { refineBpm } from './dj-beats.js';
import { clockText, escapeHtml, icon } from './dj-deck.js';
import { createDb } from './idb.js';
import { computePeaks } from './library.js';
import { loudnessOf } from './loudness-job.js';
import { newId } from './project.js';
import { bpmFromName, bpmText, estimateBpm, MAX_BPM, MIN_BPM, sourceTempo } from './tempo.js';

export const SONG_TYPE = 'application/x-pg-song';   // 목록에서 덱으로 끌 때 넘기는 자료 형식
export const AUDIO_FILE = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|webm|aif|aiff)$/i;

const SIDES = ['a', 'b'];
const db = createDb('acapella-playground-songs', ['songs', 'files']);
const baseName = (name) => name.replace(/\.[^.]+$/, '');

/** 이 브라우저에 기억해 둔 곡의 수와, 모두 지우기. 로그아웃할 때 쓴다(main.js). */
export const countSongs = () => db('songs', 'readonly', (songs) => songs.count());
export const clearSongs = () => db(['songs', 'files'], 'readwrite', (songs, files) => {
  songs.clear();
  files.clear();
});

/** 두 파일의 내용이 같은지 */
const sameBytes = (a, b) => {
  const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return false;
  return true;
};

/** 곡의 템포. 파일 이름에 있으면 그대로 믿고, 없으면 어림해 소수점까지 다듬는다. */
const tempoOf = (name, peaks, perPeak) => {
  const named = bpmFromName(name);
  if (named) return named;
  const guess = estimateBpm(peaks, perPeak);
  return guess && refineBpm(peaks, perPeak, guess);
};

/**
 * @param {object} deps root: 목록 칸, host: dj.js가 받은 것, load(side, song): 덱에 올리기, loaded(side): 덱에 올라가 있는 곡,
 *   onTempo(song): 곡의 템포를 고쳤을 때
 */
export const createSongs = ({ root, host, load, loaded, onTempo }) => {
  const { engine, library, toast, toastDone, confirmAsk } = host;
  const listEl = root.querySelector('#songs-list');
  const emptyEl = root.querySelector('#songs-empty');
  const fileInput = root.querySelector('#songs-file');

  let songs = [];               // 가져온 곡 { id, name, size, duration, bpm, peaks, perPeak, addedAt, loudness }. 새로 더한 것이 앞이다.
  const bytes = new Map();      // 이 브라우저에 담지 못한 곡의 파일. 창을 닫으면 사라진다.
  const fromProject = new Map();   // 프로젝트의 소리로 만든 곡(소리 id → 곡). 덱에 올린 곡과 같은 것인지 알 수 있게 다시 쓴다.
  let ready = null;

  /* ---------- 프로젝트의 소리 ---------- */

  const projectSongs = () => {
    const project = host.getProject();
    const ids = [...new Set(project.clips.map((clip) => clip.sourceId))];
    // 이 브라우저가 열지 못한 소리(buffer가 없는 것)는 덱에 올릴 수 없다.
    return ids.map((id) => library.get(id)).filter((source) => source?.buffer && !/dj-pad/.test(source.type)).map((source) => {
      const tempo = sourceTempo(project, source);
      const known = fromProject.get(source.id);
      if (known && known.given === (tempo?.bpm ?? null)) return known;
      // 자동으로 어림한 템포는 정수라서, 박이 어긋나지 않게 소수점까지 다듬는다.
      const bpm = tempo?.from === 'detect' ? refineBpm(source.peaks, source.perPeak, tempo.bpm) : tempo?.bpm ?? null;
      const song = Object.assign(known ?? {}, {
        id: `project:${source.id}`, source: source.id, name: baseName(source.name), duration: source.duration,
        peaks: source.peaks, perPeak: source.perPeak, bpm, given: tempo?.bpm ?? null,
      });
      fromProject.set(source.id, song);
      return song;
    });
  };

  const find = (id) => [...songs, ...projectSongs()].find((song) => song.id === id);

  /* ---------- 곡의 소리 ---------- */

  let fresh = null;   // 방금 더한 곡의 풀어 둔 소리 { id, buffer }. 더하자마자 덱에 올릴 때 두 번 풀지 않는다.

  /** 가져온 곡의 파일. 다른 창에서 목록에서 뺐으면 undefined */
  const fileOf = async (song) => bytes.get(song.id) ?? db('files', 'readonly', (files) => files.get(song.id));

  /** 곡을 목록과 이 브라우저에서 지운다. */
  const drop = async (song) => {
    songs = songs.filter((s) => s.id !== song.id);
    bytes.delete(song.id);
    render();
    await db(['songs', 'files'], 'readwrite', (meta, files) => {
      meta.delete(song.id);
      files.delete(song.id);
    }).catch(() => {});
  };

  /** 곡을 푼 소리. 파일이 없으면 null */
  const bufferOf = async (song) => {
    if (song.source) return library.get(song.source).buffer;
    if (fresh?.id === song.id) return fresh.buffer;
    const file = await fileOf(song);
    return file ? engine.ensureContext().decodeAudioData(file.slice(0)) : null;
  };

  /**
   * 바뀐 곡 정보를 이 브라우저에 다시 적는다. 적어 둔 것이 있을 때만 고친다.
   * 그사이 목록에서 뺐거나(다른 창에서 뺀 것은 여기서 모른다) 파일을 담지 못한 곡을 적으면, 다음에 열리지 않는 곡이 목록에 생긴다.
   */
  const remember = (song) => db('songs', 'readwrite', (meta) => {
    const known = meta.getKey(song.id);
    known.onsuccess = () => { if (known.result !== undefined) meta.put(song, song.id); };
  }).catch(() => {});

  /**
   * 덱에 넘길 곡의 소리(왼쪽, 오른쪽). 처리기로 넘기면 사라지므로 늘 새로 베낀다. 처음이면 곡의 음량(song.loudness)도 잰다.
   * 곡의 파일이 이 브라우저에 없으면(다른 창에서 뺐으면) 목록에서 빼고 null
   */
  const channelsOf = async (song) => {
    const buffer = await bufferOf(song);
    fresh = null;
    if (!buffer) {
      drop(song);
      return null;
    }
    if (song.loudness === undefined) {
      song.loudness = await loudnessOf(buffer);
      if (song.loudness !== undefined) remember(song);
    }
    return Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c).slice());
  };

  /* ---------- 더하기와 빼기 ---------- */

  /** 목록에 이미 있는 같은 파일의 곡. 이름과 크기가 같아도 다른 곡일 수 있어(길이가 같은 WAV는 크기도 같다) 내용까지 견준다. */
  const knownOf = async (file, data) => {
    for (const song of songs.filter((s) => s.file === file.name && s.size === file.size)) {
      // eslint-disable-next-line no-await-in-loop
      const had = await fileOf(song).catch(() => null);
      if (had && sameBytes(had, data)) return song;
    }
    return null;
  };

  /** 파일 하나를 목록에 더한다. 이 브라우저에 담지 못했으면 그 까닭(error)을 함께 돌려준다. */
  const addOne = async (file) => {
    const data = await file.arrayBuffer();
    const known = await knownOf(file, data);
    if (known) return { song: known };
    const buffer = await engine.ensureContext().decodeAudioData(data.slice(0));
    const { peaks, perPeak } = computePeaks(buffer);
    const song = {
      id: newId('song'), name: baseName(file.name), file: file.name, size: file.size, duration: buffer.duration,
      peaks, perPeak, bpm: tempoOf(file.name, peaks, perPeak), addedAt: Date.now(),
    };
    fresh = { id: song.id, buffer };
    songs = [song, ...songs];
    try {
      await db(['songs', 'files'], 'readwrite', (meta, files) => {
        meta.put(song, song.id);
        files.put(data, song.id);
      });
    } catch (error) {
      bytes.set(song.id, data);
      return { song, error };
    }
    return { song };
  };

  /** 오디오 파일들을 목록에 더하고 더한 곡들을 돌려준다. 이미 있는 파일이면 있던 곡을 쓴다. */
  const add = async (files) => {
    const audio = [...files].filter((file) => file && (file.type.startsWith('audio/') || AUDIO_FILE.test(file.name)));
    if (!audio.length) {
      toast('mp3, wav 같은 오디오 파일만 넣을 수 있습니다.');
      return [];
    }
    await ready;
    const added = [];
    const failed = [];    // 열 수 없는 파일의 이름
    const unkept = [];    // 이 브라우저에 담지 못한 곡 { song, error }
    for (const [i, file] of audio.entries()) {
      toast(audio.length > 1 ? `곡을 불러오는 중… (${i + 1}/${audio.length})` : `'${baseName(file.name)}' 곡을 불러오는 중…`, 60000);
      try {
        // eslint-disable-next-line no-await-in-loop
        const one = await addOne(file);
        added.push(one.song);
        if (bytes.has(one.song.id)) unkept.push(one);
      } catch {
        failed.push(file.name);
      }
      render();
    }
    // 알림은 한 번에 하나만 보이므로 잘못된 것을 모아 마지막에 알린다.
    const problems = [];
    if (unkept.length) {
      const what = unkept.length > 1 ? `${unkept.length}곡을` : `'${unkept[0].song.name}' 곡을`;
      const why = unkept.some(({ error }) => error?.name === 'QuotaExceededError') ? '(저장 공간 부족)' : '';
      problems.push(`${what} 이 브라우저에 기억해 두지 못했습니다${why}. 창을 닫기 전까지는 쓸 수 있습니다.`);
    }
    if (failed.length) problems.push(`열 수 없는 파일: ${failed.join(', ')}`);
    if (problems.length) toast(problems.join(' '), 6000);
    else toastDone(audio.length > 1 ? `${added.length}곡을 목록에 넣었습니다.` : `'${added[0].name}' 곡을 목록에 넣었습니다.`);
    return added;
  };

  const remove = async (song) => {
    const ok = await confirmAsk('곡 빼기', `'${song.name}' 곡을 목록에서 뺄까요? 이 브라우저에 기억해 둔 것만 지우고, 원래 파일은 그대로 있습니다.`, { ok: '빼기', danger: true });
    if (ok) await drop(song);
  };

  /* ---------- 그리기 ---------- */

  const rowHtml = (song) => {
    const name = escapeHtml(song.name);
    const on = SIDES.filter((side) => loaded(side)?.id === song.id);
    const bpm = song.bpm ? bpmText(song.bpm) : '';
    return `<li class="songs-row${on.length ? ' on' : ''}" data-id="${escapeHtml(song.id)}" draggable="true">
      <span class="seg-group songs-load" role="group" aria-label="'${name}' 덱에 올리기">${SIDES.map((side) => `<button type="button"
        class="cbtn small" data-side="${side}" aria-pressed="${on.includes(side)}" title="덱 ${side.toUpperCase()}에 올리기" aria-label="덱 ${side.toUpperCase()}에 올리기">${side.toUpperCase()}</button>`).join('')}</span>
      <span class="songs-name" title="${name}">${name}</span>
      ${song.source
    ? `<span class="songs-bpm" title="클립 인스펙터의 템포에서 고칩니다.">${bpm || '-'}</span>`
    : `<input class="songs-bpm" type="text" inputmode="decimal" value="${bpm}" placeholder="-" aria-label="'${name}' 템포(BPM)" title="템포(BPM). 틀리면 눌러서 고칩니다.">`}
      <span class="songs-time">${clockText(song.duration)}</span>
      ${song.source ? '<span></span>' : `<button type="button" class="cbtn small songs-del" title="목록에서 빼기" aria-label="'${name}' 목록에서 빼기">${icon('close')}</button>`}
    </li>`;
  };

  const groupHtml = (title, list) => (list.length
    ? `<li class="songs-group"><h3>${title} <small>${list.length}</small></h3><ul>${list.map(rowHtml).join('')}</ul></li>` : '');

  function render() {
    if (root.hidden) return;
    const inProject = projectSongs();
    listEl.innerHTML = groupHtml('가져온 곡', songs) + groupHtml('이 프로젝트의 소리', inProject);
    emptyEl.hidden = Boolean(songs.length || inProject.length);
  }

  const songOf = (el) => find(el.closest('.songs-row')?.dataset.id);

  listEl.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    const song = button && songOf(button);
    if (!song) return;
    if (button.dataset.side) load(button.dataset.side, song);
    else remove(song);
  });

  listEl.addEventListener('dblclick', (event) => {
    const song = !event.target.closest('button, input') && songOf(event.target);
    if (song) load(null, song);
  });

  // 템포 고치기: Enter나 다른 곳을 누르면 바꾸고, Esc면 그만둔다.
  listEl.addEventListener('change', async ({ target }) => {
    const song = songOf(target);
    const bpm = parseFloat(target.value.replace(',', '.'));
    if (!(bpm >= MIN_BPM && bpm <= MAX_BPM)) {
      target.value = song.bpm ? bpmText(song.bpm) : '';
      toast(`템포는 ${MIN_BPM}부터 ${MAX_BPM}까지 넣을 수 있습니다.`);
      return;
    }
    song.bpm = bpm;
    target.value = bpmText(bpm);
    onTempo(song);
    await remember(song);
  });
  listEl.addEventListener('keydown', (event) => {
    if (!event.target.matches('input')) return;
    if (event.key === 'Enter') event.target.blur();
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.target.value = songOf(event.target).bpm ? bpmText(songOf(event.target).bpm) : '';
      event.target.blur();
    }
  });

  listEl.addEventListener('dragstart', (event) => {
    const song = songOf(event.target);
    if (!song) return;
    event.dataTransfer.setData(SONG_TYPE, song.id);
    event.dataTransfer.effectAllowed = 'copy';
  });

  root.querySelector('#songs-add').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (files.length) add(files);
  });

  /** 이 브라우저에 기억해 둔 곡들. 파일 없이 정보만 남은 것(창을 두 개 열고 쓰면 생기던 것)은 열 수 없으므로 지운다. */
  const savedSongs = async () => {
    const saved = await db('songs', 'readonly', (meta) => meta.getAll());
    const kept = new Set(await db('files', 'readonly', (files) => files.getAllKeys()));
    saved.filter(({ id }) => !kept.has(id)).forEach(drop);
    return saved.filter(({ id }) => kept.has(id)).sort((a, b) => b.addedAt - a.addedAt);
  };

  /** 처음 열 때 기억해 둔 곡들을 불러온다. */
  const open = () => {
    ready ??= savedSongs().catch(() => []).then((saved) => {
      songs = [...songs, ...saved];
      render();
    });
    render();
    return ready;
  };

  return { open, render, add, find, channelsOf };
};
