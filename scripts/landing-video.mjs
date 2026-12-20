// 소개 페이지(index.html) 첫 화면의 사용 영상을 만든다.
//   npm run landing:video  ->  src/img/landing/hero-video.mp4, hero-video.webp(영상 대신 보일 그림)
//   npm run landing:video -- --sheet  ->  확인용으로 0.5초마다 한 장씩 모은 그림(hero-video-sheet.png)도 만든다.
// 계산기와 플레이그라운드를 화면 없는 Chrome으로 열어 실제로 조작하고, 그 화면을 개발자 도구의 화면 중계(screencast)로 받아 영상으로 굳힌다.
// 흐름: 계산기에 두 BPM을 넣어 길이 비율(108.96%)을 얻고 -> 플레이그라운드에서 아카펠라 클립을 그 비율로 늘여 비트에 맞추고 -> 재생한다.
// 두 페이지는 CSS로 그린 노트북의 화면 칸(iframe)에 열린다. 노트북을 기울여 위에서 내려다보는 카메라, 손이 가는 곳으로 다가가는 움직임, 마우스 화살표는 찍을 때 더한 연출이다(director 아래).
// 계산기나 플레이그라운드 모양을 바꿨으면 다시 돌린다. 영상으로 굳히는 데는 ffmpeg-static 꾸러미를 쓴다.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { createServer } from 'vite';
import { openChrome, wait } from './chrome.mjs';
import { packProject } from '../src/js/playground/project-file.js';
import { createClip, createProject, createTrack } from '../src/js/playground/project.js';
import { encodeWav } from '../src/js/playground/wav.js';
import { renderBass, renderDrums, renderKeys, renderVocal } from '../src/js/landing/sounds.js';

const OUT = 'src/img/landing';
const W = 1600;
const H = 900;
const FPS = 30;
const RATE = 44100;
const BEAT_BPM = 67;
const VOCAL_BPM = 73;
const STAGE = '#ffffff';   // 노트북 둘레의 바탕(흰색). 소개 페이지의 영상 칸 바탕(.ld-hero-video video)과 같다.

/* ---------- 보여 줄 프로젝트 ---------- */

const wav = (samples) => encodeWav({ numberOfChannels: 1, length: samples.length, sampleRate: RATE, getChannelData: () => samples });

/** 67 BPM 비트(드럼, 베이스, 키) 위에 73 BPM 아카펠라를 늘이지 않은 채 얹은 프로젝트(.abpm). 영상에서 이 아카펠라를 늘인다. */
const makeProject = async () => {
  const beat = 60 / BEAT_BPM;
  const bar = beat * 4;
  const sounds = {
    vocal: ['vocal_73bpm.wav', renderVocal(60 / VOCAL_BPM, RATE), VOCAL_BPM],
    drums: ['beat_drums_67bpm.wav', renderDrums(beat, RATE), BEAT_BPM],
    bass: ['beat_bass_67bpm.wav', renderBass(beat, RATE), BEAT_BPM],
    keys: ['beat_keys_67bpm.wav', renderKeys(beat, RATE), BEAT_BPM],
  };
  const project = { ...createProject(BEAT_BPM), name: '새벽 리믹스', metronome: false };
  project.tracks = [['Vocal', 1], ['Drums', 0], ['Bass', 2], ['Keys', 4]]
    .map(([name, color]) => ({ ...createTrack(color, name), id: `vid-${name.toLowerCase()}` }));
  const place = (key, bars) => bars.map((at) => {
    const [name, samples] = sounds[key];
    return createClip({ trackId: `vid-${key}`, sourceId: key, name, start: at * bar, duration: samples.length / RATE });
  });
  project.clips = [...place('vocal', [1]), ...place('drums', [0, 4, 8]), ...place('bass', [1, 5]), ...place('keys', [0, 4, 8])];
  project.tempos = Object.fromEntries(Object.entries(sounds).map(([id, [, , bpm]]) => [id, { bpm, from: 'user' }]));
  const sources = await Promise.all(Object.entries(sounds).map(async ([id, [name, samples]]) => {
    const file = wav(samples);
    return { id, name, type: 'audio/wav', bytes: file instanceof Blob ? await file.arrayBuffer() : file };
  }));
  return Buffer.from(await packProject(project, sources).arrayBuffer());
};

/* ---------- 연출: 노트북 무대, 카메라, 마우스 화살표, 흐림 ---------- */

// 노트북 화면 칸(iframe)의 크기. 계산기와 플레이그라운드는 이 크기의 창으로 열린다(노트북에 흔한 16:10).
const SCREEN_W = 1440;
const SCREEN_H = 900;

// 이 함수는 Node에서 돌지 않는다. 글로 바꿔 무대 페이지 안에서 한 번 돌린다(window.director).
// 노트북은 CSS로 그린 평범한 모양이다: 화면 테두리(뚜껑) 안에 iframe이 있고, 뚜껑 아래 끝에 키보드와 트랙패드가 있는 바닥판이 앞으로 눕는다.
// 카메라는 노트북 전체(#rig)에 transform을 걸어 기울이고 다가간다. 화살표, 흐림, 장면 막은 노트북 밖(body 바로 아래)에 두어 기울지 않는다.
const director = ({ stage, screenW, screenH }) => {
  const W = innerWidth;
  const H = innerHeight;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const BEZEL = 16;   // 화면 둘레 검은 테두리
  const CHIN = 30;    // 화면 아래 테두리(조금 더 두껍다)
  const lidW = screenW + BEZEL * 2;
  const lidH = screenH + BEZEL + CHIN;
  const deckW = Math.round(lidW * 1.06);
  const deckD = Math.round(lidH * 0.62);   // 바닥판의 앞뒤 길이

  // 키보드: 줄마다 [자판 글씨, 키 폭(1 = 보통 키)]을 적는다. 모든 줄의 폭 합은 15다. 맨 윗줄은 낮은 기능 키 줄이다.
  // 글자 하나인 키는 가운데에 크게, 낱말인 키(tab, shift 등)는 왼쪽 아래에 작게 적는다(.word).
  const one = (labels) => [...labels].map((label) => [label, 1]);
  const rows = [
    [['esc', 1], ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 1]), ['prt', 1], ['del', 1]],
    [...one('`1234567890-='), ['backspace', 2]],
    [['tab', 1.5], ...one('QWERTYUIOP[]'), ['\\', 1.5]],
    [['caps', 1.8], ...one("ASDFGHJKL;'"), ['enter', 2.2]],
    [['shift', 2.3], ...one('ZXCVBNM,./'), ['shift', 2.7]],
    [['fn', 1], ['ctrl', 1], ['win', 1], ['alt', 1.3], ['', 5.4], ['alt', 1.3], ['ctrl', 1], ['←', 1], ['↑↓', 1], ['→', 1]],
  ];
  const keys = rows.map((row, i) => `<div class="kb-row${i ? '' : ' fn'}">${row
    .map(([label, u]) => `<i class="${[...label].length > 1 && !/^[←→↑↓]+$/.test(label) ? 'word' : ''}" style="flex: ${u}">${label}</i>`)
    .join('')}</div>`).join('');

  document.open();
  document.write(`<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
    body { background: ${stage}; }
    #rig { position: absolute; left: ${(W - lidW) / 2}px; top: ${(H - lidH) / 2}px; width: ${lidW}px; height: ${lidH}px; transform-style: preserve-3d; }
    #lid { position: absolute; inset: 0; box-sizing: border-box; padding: ${BEZEL}px ${BEZEL}px ${CHIN}px; border-radius: 22px 22px 8px 8px;
      background: #0b0c10; box-shadow: 0 0 0 2px #3b3e46, inset 0 0 0 1px rgba(255, 255, 255, 0.05); }
    #lid::before { content: ''; position: absolute; left: 50%; top: ${BEZEL / 2 - 3}px; width: 6px; height: 6px; margin-left: -3px; border-radius: 50%; background: #1d2027; box-shadow: inset 0 0 0 1px #2a2e37; }
    #screen { display: block; width: ${screenW}px; height: ${screenH}px; border: 0; border-radius: 4px; background: #1c1c1e; }
    #deck { position: absolute; left: ${(lidW - deckW) / 2}px; top: 100%; width: ${deckW}px; height: ${deckD}px; transform-origin: 50% 0; transform: rotateX(80deg);
      transform-style: preserve-3d; border-radius: 6px 6px 30px 30px; background: linear-gradient(180deg, #1c1e23 0, #33363d 5%, #2b2d33 100%);
      box-shadow: 0 30px 120px 10px rgba(20, 24, 40, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.06); }
    #deck::after { content: ''; position: absolute; left: 0; right: 0; top: 100%; height: 18px; transform-origin: 50% 0; transform: rotateX(-90deg);
      border-radius: 0 0 14px 14px; background: linear-gradient(180deg, #24262b, #121317); }
    .kb { position: absolute; left: 50%; top: 46px; width: ${Math.round(deckW * 0.76)}px; margin-left: -${Math.round(deckW * 0.38)}px; display: grid; gap: 9px;
      padding: 14px; border-radius: 14px; background: #1a1b20; box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.5); }
    .kb-row { display: flex; gap: 9px; height: 62px; }
    .kb-row.fn { height: 34px; }
    .kb-row i { display: flex; align-items: center; justify-content: center; border-radius: 7px; background: linear-gradient(180deg, #17181c, #0f1013);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 1px 0 rgba(0, 0, 0, 0.6);
      color: rgba(226, 229, 236, 0.78); font: 500 21px/1 'Segoe UI', Arial, sans-serif; font-style: normal; }
    .kb-row i.word { align-items: flex-end; justify-content: flex-start; padding: 0 0 9px 11px; font-size: 13px; }
    .kb-row.fn i { font-size: 12px; }
    .pad { position: absolute; left: 50%; bottom: 34px; width: ${Math.round(deckW * 0.34)}px; height: ${Math.round(deckD * 0.3)}px; margin-left: -${Math.round(deckW * 0.17)}px;
      border-radius: 14px; background: #30333a; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07), inset 0 1px 3px rgba(0, 0, 0, 0.35); }
  </style></head><body>
    <div id="rig"><div id="lid"><iframe id="screen"></iframe></div><div id="deck"><div class="kb">${keys}</div><div class="pad"></div></div></div>
  </body></html>`);
  document.close();

  const { body } = document;
  const rig = document.getElementById('rig');
  const frame = document.getElementById('screen');

  const layer = (css) => {
    const el = document.createElement('div');
    el.style.cssText = `position: fixed; inset: 0; pointer-events: none; ${css}`;
    body.append(el);
    return el;
  };
  // 둘레를 흐리게 해 가운데로 눈이 가게 한다(사진기의 얕은 초점). 가운데는 또렷하다.
  const blur = layer('z-index: 10; mask-image: radial-gradient(ellipse 58% 56% at 50% 48%, transparent 42%, rgba(0, 0, 0, 0.7) 72%, #000 100%);');
  // 장면을 바꿀 때 덮는 막
  const veil = layer(`z-index: 12; background: ${stage}; opacity: 1;`);
  // 마우스 화살표와 누를 때 퍼지는 고리
  const cursor = document.createElement('div');
  cursor.style.cssText = 'position: fixed; left: 0; top: 0; z-index: 11; pointer-events: none; width: 0; height: 0; opacity: 0;';
  cursor.innerHTML = `
    <span style="position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; border-radius: 50%; border: 2px solid #fff; opacity: 0; transform: scale(0.4);"></span>
    <svg width="28" height="28" viewBox="0 0 28 28" style="position: absolute; left: -3px; top: -2px; overflow: visible; transform-origin: 3px 2px; filter: drop-shadow(0 3px 6px rgba(0,0,0,.45));">
      <path d="M3 2 L3 22 L8.6 16.8 L12.4 25.4 L16 23.8 L12.3 15.4 L20 15.4 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>`;
  body.append(cursor);
  const ring = cursor.firstElementChild;
  const arrow = cursor.lastElementChild;

  const cam = { fx: W / 2, fy: H / 2, s: 1, rx: 0, ry: 0, rz: 0 };
  const EDGE_BLUR = 6;   // 늘 있는 가장자리 흐림(px). 장면을 바꿀 때만 더 세게 흐린다.
  const view = { blur: EDGE_BLUR, veil: 1 };
  const mouse = { x: W * 0.62, y: H * 1.1, size: 1, on: false, target: null, dx: 0, dy: 0 };

  // 카메라: 초점(fx, fy)을 화면 가운데로 옮기고, 그 점을 중심으로 기울이고 키운다. rig의 왼쪽 위가 원점이 아니므로 rig 자리를 빼서 쓴다.
  const transformOf = (c) => `translate(${W / 2 - c.fx}px, ${H / 2 - c.fy}px) perspective(1800px) rotateX(${c.rx}deg) rotateY(${c.ry}deg) rotateZ(${c.rz}deg) scale(${c.s})`;
  const origin = () => [cam.fx - rig.offsetLeft, cam.fy - rig.offsetTop];

  // 찾을 것: '@선택자'는 무대의 요소(노트북 부품), '~글'은 그 글이 든 클립, 나머지는 화면 칸(iframe) 안의 요소다.
  const find = (selector) => {
    if (selector.startsWith('@')) return { el: document.querySelector(selector.slice(1)), inside: false };
    const doc = frame.contentDocument;
    const el = selector.startsWith('~')
      ? [...doc.querySelectorAll('.clip')].find((clip) => clip.textContent.includes(selector.slice(1)))
      : doc.querySelector(selector);
    return { el, inside: true };
  };
  /** 요소의 기울이기 전 자리(무대 좌표). 같은 일 안에서 transform을 잠깐 빼고 재므로 화면에는 그려지지 않는다. */
  const flat = (selector) => {
    const { el, inside } = find(selector);
    if (!el) throw new Error(`없는 요소: ${selector}`);
    const keep = rig.style.transform;
    rig.style.transform = 'none';
    const outer = (inside ? frame : el).getBoundingClientRect();
    rig.style.transform = keep;
    if (!inside) return outer;
    const r = el.getBoundingClientRect();   // 화면 칸 안의 좌표는 바깥 transform과 상관없다.
    return { left: outer.left + r.left, top: outer.top + r.top, width: r.width, height: r.height };
  };
  /** 기울이기 전 점(x, y)이 지금 카메라로 화면 어디에 보이는지 */
  const project = (x, y) => {
    const m = new DOMMatrix(getComputedStyle(rig).transform);
    const p = m.transformPoint(new DOMPoint(x - cam.fx, y - cam.fy, 0, 1));
    return [p.x / p.w + cam.fx, p.y / p.w + cam.fy];
  };
  const pointOf = (selector, dx, dy) => {
    const r = flat(selector);
    return project(r.left + r.width * dx, r.top + r.height * dy);
  };

  const draw = () => {
    const [ox, oy] = origin();
    rig.style.transformOrigin = `${ox}px ${oy}px`;
    rig.style.transform = transformOf(cam);
    blur.style.backdropFilter = view.blur > 0.05 ? `blur(${view.blur}px)` : 'none';
    veil.style.opacity = String(view.veil);
    if (mouse.target) {
      try { [mouse.x, mouse.y] = pointOf(mouse.target, mouse.dx, mouse.dy); } catch { mouse.target = null; }
    }
    cursor.style.opacity = mouse.on ? '1' : '0';
    cursor.style.transform = `translate(${mouse.x}px, ${mouse.y}px)`;
    // 화살표도 화면과 함께 조금 커지고 작아져 화면 위에 있는 것처럼 보이게 한다.
    arrow.style.transform = `scale(${mouse.size * (0.7 + 0.3 * cam.s)})`;
  };

  /** 값 묶음(obj)을 ms 동안 to로 옮긴다. 매 장면 다시 그린다. */
  const tween = (obj, to, ms) => new Promise((done) => {
    const from = Object.fromEntries(Object.keys(to).map((k) => [k, obj[k]]));
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = ease(t);
      for (const k of Object.keys(to)) obj[k] = lerp(from[k], to[k], e);
      draw();
      if (t < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });

  // 카메라가 움직이지 않을 때도 화살표가 따라가는 요소의 자리가 바뀔 수 있으므로 늘 다시 그린다.
  const loop = () => { draw(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  /** 카메라. focus는 가운데에 둘 요소, dx와 dy는 그 요소 안의 비율 자리 */
  const camera = ({ focus, dx = 0.5, dy = 0.5, ...rest }, ms) => {
    const to = { ...rest };
    if (focus) {
      const r = flat(focus);
      to.fx = r.left + r.width * dx;
      to.fy = r.top + r.height * dy;
    }
    return tween(cam, to, ms);
  };

  /** 화살표를 요소의 한 점으로 옮기고 그 요소를 따라가게 한다. */
  const moveTo = async (selector, ms, dx = 0.5, dy = 0.5) => {
    mouse.on = true;
    mouse.target = null;
    await tween(mouse, Object.fromEntries(['x', 'y'].map((k, i) => [k, pointOf(selector, dx, dy)[i]])), ms);
    Object.assign(mouse, { target: selector, dx, dy });
    draw();
    return [mouse.x, mouse.y];
  };

  /** 누르는 모양(화살표가 작아졌다 돌아오고 고리가 퍼진다). 실제 누르기는 Node가 개발자 도구로 보낸다. */
  const tap = async () => {
    ring.animate([{ opacity: 0.9, transform: 'scale(0.4)' }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 420, easing: 'ease-out' });
    await tween(mouse, { size: 0.82 }, 90);
    await tween(mouse, { size: 1 }, 140);
  };

  /** 화면 칸에 페이지를 연다. 다 열리면 풀린다. */
  const open = (src) => new Promise((done) => {
    frame.addEventListener('load', () => done(), { once: true });
    frame.src = src;
  });

  const fade = (to, ms) => tween(view, { veil: to }, ms);
  /** 가장자리 흐림의 세기. 값을 주지 않으면 늘 있는 세기로 돌아간다. */
  const focusBlur = (to = EDGE_BLUR, ms = 300) => tween(view, { blur: to }, ms);
  const hide = () => { mouse.on = false; mouse.target = null; draw(); };
  const point = (selector, dx = 0.5, dy = 0.5) => pointOf(selector, dx, dy);

  window.director = { camera, moveTo, tap, fade, focusBlur, hide, open, point };
  draw();
};

/* ---------- 녹화: 화면 중계를 받아 초당 30장으로 고른다 ---------- */

/**
 * Chrome은 화면이 바뀔 때마다 장면을 보낸다(초당 수십 장, 바뀌지 않으면 보내지 않는다).
 * 영상의 칸(1/30초)마다 그 시각에 화면에 있던 마지막 장면을 고른다. 쉬는 동안(pause) 온 장면은 버리고, 영상 시간도 멈춘다.
 * 장면에 붙은 시각(metadata.timestamp)은 실제 시계(초)와 같다.
 */
const recorder = (chrome, dir) => {
  const list = [];   // [파일, 몇 칸] 순서
  let last = null;   // 아직 몇 칸인지 모르는 마지막 장면 { data, t }
  let clock = 0;     // 지금까지 찍은 영상 시간(초)
  let offset = null; // Chrome 시각 - 영상 시간
  let on = false;
  let since = 0;      // 다시 찍기 시작한 시각. 이보다 먼저 그려진 장면은 늦게 도착해도 버린다.
  let slots = 0;     // 지금까지 채운 칸 수
  let saving = Promise.resolve();

  /** 영상 시간 t까지 마지막 장면으로 칸을 채운다. */
  const fill = (t) => {
    if (!last) return;
    const until = Math.floor(t * FPS);
    const count = until - slots;
    if (count <= 0) return;
    const file = path.join(dir, `f${String(list.length).padStart(5, '0')}.jpg`);
    const data = last.data;
    saving = saving.then(() => writeFile(file, Buffer.from(data, 'base64')));
    list.push([file, count]);
    slots = until;
  };

  chrome.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    chrome.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (!on || metadata.timestamp < since) return;
    if (offset === null) offset = metadata.timestamp - clock;
    const t = metadata.timestamp - offset;
    fill(t);
    last = { data, t };
    clock = t;
  });

  return {
    start: () => chrome.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: W, maxHeight: H, everyNthFrame: 1 }),
    /** 영상 시간을 멈춘다. 마지막 장면은 멈춘 때까지 채운다. */
    pause: async () => {
      await wait(60);
      on = false;
      clock += 1 / FPS;
      fill(clock);
    },
    /** 다시 찍는다. 연출을 입히기 전 화면이 늦게 도착하는 일이 있어, 잠깐 기다려 밀린 장면을 흘려보낸 뒤 시작한다. */
    resume: async () => {
      await wait(700);
      on = true;
      offset = null;
      since = Date.now() / 1000;
    },
    stop: async () => {
      on = false;
      await chrome.send('Page.stopScreencast');
      fill(clock + 1 / FPS);
      await saving;
      return list;
    },
  };
};

/* ---------- 영상으로 굳히기 ---------- */

// ffmpeg-static은 설치할 때 실행 파일을 따로 받는다. 받지 못해도 npm install은 이어지도록 선택 꾸러미(optionalDependencies)로 두었다.
if (!ffmpeg || !existsSync(ffmpeg)) throw new Error('ffmpeg를 찾지 못했습니다. npm install ffmpeg-static으로 다시 받아 주세요.');

const ff = (args) => new Promise((resolve, reject) => {
  const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg가 ${code}로 끝났습니다.`))));
});

/** 고른 장면들을 MP4(H.264)로 굳히고, 영상 대신 보일 그림을 남긴다. 15초쯤에 1.5MB 안팎이다. */
const encode = async (list) => {
  const concat = path.join(work, 'frames.txt');
  const lines = list.flatMap(([file, count]) => [`file '${file.replaceAll('\\', '/')}'`, `duration ${(count / FPS).toFixed(6)}`]);
  lines.push(`file '${list.at(-1)[0].replaceAll('\\', '/')}'`);
  await writeFile(concat, `${lines.join('\n')}\n`);
  const input = ['-f', 'concat', '-safe', '0', '-i', concat, '-vf', `fps=${FPS},format=yuv420p`, '-an'];
  const seconds = list.reduce((sum, [, count]) => sum + count, 0) / FPS;
  await ff([...input, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '26', '-tune', 'animation', '-movflags', '+faststart', `${OUT}/hero-video.mp4`]);
  console.log(`${OUT}/hero-video.mp4  ${seconds.toFixed(1)}초`);
  // 영상 대신 보일 그림(poster): 영상을 받기 전과 움직임 줄이기를 켠 사람에게 보인다. 재생 중인 플레이그라운드 전체 화면(끝나기 1초 전)을 쓴다.
  const still = path.join(work, 'poster.png');
  await ff(['-ss', String(seconds - 1), '-i', `${OUT}/hero-video.mp4`, '-frames:v', '1', still]);
  const info = await sharp(still).webp({ quality: 82, effort: 6 }).toFile(`${OUT}/hero-video.webp`);
  console.log(`${OUT}/hero-video.webp  ${info.width} x ${info.height}  ${(info.size / 1024).toFixed(0)}KB`);
  if (process.argv.includes('--sheet')) {
    // 확인용: 0.5초마다 한 장씩 모은 그림
    await ff(['-i', `${OUT}/hero-video.mp4`, '-vf', 'fps=2,scale=400:-1,tile=6x6', '-frames:v', '1', 'hero-video-sheet.png']);
    console.log('hero-video-sheet.png');
  }
};

/* ---------- 찍기 ---------- */

const work = await mkdtemp(path.join(tmpdir(), 'landing-video-'));
const frames = path.join(work, 'frames');
await mkdir(frames);
const projectFile = path.join(work, 'remix.abpm');
await writeFile(projectFile, await makeProject());

const server = await createServer({ server: { port: 5392, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const chrome = await openChrome(path.join(work, 'profile'));
const { send, run } = chrome;
const rec = recorder(chrome, frames);

const remember = (values) => run(`Object.entries(${JSON.stringify(values)}).forEach(([key, value]) => localStorage.setItem(key, value))`);
const d = (call) => run(`window.director.${call}`);
/** 화면 칸(iframe) 안에서 식을 돌린다. 같은 출처라 바로 들어갈 수 있다. */
const inside = (code) => run(`frames[0].eval(${JSON.stringify(code)})`);
const act = (name) => inside(`document.querySelector('.mb-menu [data-act="${name}"]').click()`);

const press = async ([x, y]) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};

/** 화살표를 요소로 옮겨 누른다. 화살표가 닿은 자리에 진짜 마우스 누르기를 보낸다(기울인 화면 칸 안까지 들어간다). */
const click = async (selector, ms = 700, dx = 0.5, dy = 0.5) => {
  const at = await d(`moveTo(${JSON.stringify(selector)}, ${ms}, ${dx}, ${dy})`);
  d('tap()');
  await wait(90);
  await press(at);
  await wait(160);
};

/** 고른 칸의 글을 모두 지우고 한 글자씩 친다. gap이 0이면 한 번에 넣는다. */
const type = async (text, gap = 110) => {
  await inside('document.activeElement.select?.()');
  if (!gap) {
    await send('Input.insertText', { text });
    return;
  }
  for (const char of text) {
    await send('Input.insertText', { text: char });
    await wait(gap);
  }
};
const enter = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};

try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await rec.start();

  // 무대: 같은 출처의 가벼운 페이지를 노트북 무대로 바꾼다. 화면 칸이 계산기와 플레이그라운드를 같은 출처로 열어야 안을 조작할 수 있다.
  await send('Page.navigate', { url: `${base}privacy.html` });
  await wait(1000);
  await run('localStorage.clear()');
  await remember({ 'acapella-bpm-v2': JSON.stringify({ bpm: { bi: '100', bv: '100' } }) });
  await run(`(${director})(${JSON.stringify({ stage: STAGE, screenW: SCREEN_W, screenH: SCREEN_H })})`);

  // 1. 계산기: 반주 67, 아카펠라 73을 넣으면 길이 비율 108.96%가 나온다.
  await d(`open('${base}calculator.html')`);
  await wait(1500);
  await d('camera({ focus: "@#lid", dy: 0.62, s: 0.74, rx: -26, ry: -22, rz: 2 }, 1)');
  await rec.resume();
  d('fade(0, 500)');
  await d('camera({ focus: ".calc-bpms", s: 1.5, rx: -10, ry: -10, rz: 0 }, 1300)');
  await click('#bi', 550, 0.6, 0.55);
  // 한 자리(6, 7)는 계산기가 받지 않는 BPM이라 한 글자씩 치면 빨간 안내가 잠깐 뜬다. 두 자리를 한 번에 넣는다.
  await type('67', 0);
  await click('#bv', 450, 0.6, 0.55);
  await type('73', 0);
  d('camera({ focus: "#result", dx: 0.45, s: 1.85, rx: -7, ry: 8, rz: 0 }, 950)');
  await d('moveTo("#copy", 950, 0.5, 0.5)');
  await click('#copy', 250);
  await wait(400);
  // 장면 바꾸기: 빠르게 물러나며 흐려지고 무대 색으로 덮인다.
  d('focusBlur(14, 380)');
  d('camera({ s: 1.2, ry: 24, rz: -2 }, 420)');
  await d('fade(1, 420)');
  await rec.pause();
  await d('hide()');
  await d('focusBlur(undefined, 1)');

  // 2. 플레이그라운드: 계산기 값(67 BPM)으로 열린 프로젝트에서 아카펠라 클립을 108.96%로 늘여 비트에 맞춘다.
  await run('localStorage.clear()');
  await remember({
    'acapella-bpm-v2': JSON.stringify({ bpm: { bi: '67', bv: '73' } }),
    'acapella-playground-inspector-pane': 'clip',
    'acapella-playground-layout': JSON.stringify({ inspector: 236, head: 220, console: 230, busShare: 0.3, samples: 380, sampleList: 220 }),
    'acapella-playground-welcome': 'off',
  });
  await d(`open('${base}playground.html')`);
  await wait(2000);
  const { result: input } = await send('Runtime.evaluate', { expression: `frames[0].document.getElementById('file-project')` });
  await send('DOM.setFileInputFiles', { files: [projectFile], objectId: input.objectId });
  await wait(6000);
  await act('zoom-out');
  await wait(400);
  // 늘인 소리를 미리 계산해 두고 100%로 돌린다. 같은 비율이면 다시 계산하지 않으므로 영상 안에서는 바로 늘어난다.
  await d('camera({ focus: "@#lid", s: 1, rx: 0, ry: 0, rz: 0 }, 1)');
  await press(await d('point("~vocal", 0.3, 0.6)'));
  await wait(300);
  await inside(`(() => { const el = document.getElementById('ins-ratio'); el.value = '108.96'; el.dispatchEvent(new Event('change')); })()`);
  await wait(5000);
  await inside(`document.getElementById('ins-reset').click()`);
  await wait(800);
  await act('deselect');
  await act('rewind');
  await wait(500);

  await d('camera({ focus: "~vocal", dx: 0.35, dy: 0.9, s: 1.3, rx: -10, ry: 22, rz: -1 }, 1)');
  await rec.resume();
  d('fade(0, 400)');
  await d('camera({ focus: "~vocal", dx: 0.2, dy: 0.9, s: 1.45, rx: -8, ry: -8, rz: 0 }, 1000)');
  await click('~vocal', 600, 0.42, 0.62);
  await wait(150);
  d('camera({ focus: "#ins-ratio", dx: 1.6, s: 1.85, rx: -6, ry: -10 }, 800)');
  await click('#ins-ratio', 700, 0.45, 0.5);
  await type('108.96', 80);
  // 클립 끝으로 먼저 옮겨 간 뒤 Enter를 눌러, 끝이 6마디(베이스가 끝나는 자리)까지 늘어나는 순간을 보여 준다. 글 칸은 고른 채로 둔다.
  d('camera({ focus: "~vocal", dx: 0.85, dy: 0.9, s: 1.6, rx: -8, ry: 12 }, 900)');
  await d('moveTo("~vocal", 900, 0.9, 0.55)');
  await wait(250);
  await enter();
  await wait(900);
  // 재생: 재생 단추를 누르고 노트북 전체가 보이게 물러난다.
  d('camera({ focus: "#play", dy: 3.5, s: 1.5, rx: -8, ry: 4 }, 750)');
  await click('#play', 750);
  d('hide()');
  // 노트북 전체가 보이는 장면에서는 가장자리 흐림을 줄여 키보드 자판 글씨가 은은하게 읽히게 한다.
  d('focusBlur(2.5, 1000)');
  await d('camera({ focus: "@#lid", dy: 0.56, s: 0.76, rx: -22, ry: -16, rz: 1 }, 1400)');
  await wait(1300);
  d('focusBlur(10, 450)');
  await d('fade(1, 450)');
  await encode(await rec.stop());
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await chrome.close();
  await server.close();
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
process.exit();
