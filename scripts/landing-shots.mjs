// 소개 페이지(index.html)에 넣을 그림을 만든다.
//   npm run landing:images  ->  src/img/landing/*.webp, *.svg
// 플레이그라운드를 화면 없는 Chrome으로 열고, 합성한 소리로 만든 프로젝트를 넣어 실제 화면을 찍는다.
// 플레이그라운드 모양을 바꿨으면 이 스크립트를 다시 돌린다. Chrome이 다른 곳에 있으면 CHROME 환경 변수로 알려 준다.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createServer } from 'vite';
import { packProject } from '../src/js/playground/project-file.js';
import { createClip, createProject, createTrack, stretchClip } from '../src/js/playground/project.js';
import { encodeWav } from '../src/js/playground/wav.js';
import { BEATS, peaksOf, renderBass, renderBeat, renderDrums, renderKeys, renderVocal } from '../src/js/landing/sounds.js';

const OUT = 'src/img/landing';
const RATE = 44100;
const BEAT_BPM = 67;
const VOCAL_BPM = 73;

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((file) => file && existsSync(file));
if (!CHROME) throw new Error('Chrome을 찾지 못했습니다. CHROME 환경 변수에 실행 파일 위치를 넣어 주세요.');

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/* ---------- 보여 줄 프로젝트 ---------- */

const wav = (samples) => encodeWav({ numberOfChannels: 1, length: samples.length, sampleRate: RATE, getChannelData: () => samples });

/** 73 BPM 보컬을 67 BPM 비트에 맞춰 늘여 얹은 프로젝트(.abpm) */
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
    .map(([name, color]) => ({ ...createTrack(color, name), id: `shot-${name.toLowerCase()}` }));
  project.tracks[0].automation = {
    lanes: ['volume'],
    read: { volume: true },
    pan: [],
    volume: [[0, -18], [1.6, -2], [13.4, 0], [14.6, -9], [15.6, 0], [28, 0], [31, -14]].map(([t, db]) => ({ t, db })),
  };

  const place = (key, bars) => bars.map((at) => {
    const [name, samples] = sounds[key];
    return createClip({ trackId: `shot-${key}`, sourceId: key, name, start: at * bar, duration: samples.length / RATE });
  });
  project.clips = [
    ...place('vocal', [1, 5]).map((clip) => stretchClip(clip, VOCAL_BPM / BEAT_BPM)),
    ...place('drums', [0, 4, 8]),
    ...place('bass', [1, 5]),
    ...place('keys', [0, 4, 8]),
  ];
  project.tempos = Object.fromEntries(Object.entries(sounds).map(([id, [, , bpm]]) => [id, { bpm, from: 'user' }]));

  const sources = await Promise.all(Object.entries(sounds).map(async ([id, [name, samples]]) => {
    const file = wav(samples);
    return { id, name, type: 'audio/wav', bytes: file instanceof Blob ? await file.arrayBuffer() : file };
  }));
  return Buffer.from(await packProject(project, sources).arrayBuffer());
};

/* ---------- 파형 그림 ---------- */

/** 위아래로 대칭인 파형 하나. 가로로 늘여도 되도록 비율을 지키지 않는 SVG로 만든다. */
const waveSvg = (samples, color) => {
  const count = 420;
  const peaks = peaksOf(samples, count);
  const top = Math.max(...peaks);
  const y = (v) => Math.max(0.6, (v / top) * 46);
  const point = (i, side) => `${i} ${(50 + side * y(peaks[i])).toFixed(1)}`;
  const upper = peaks.map((_, i) => point(i, -1)).join('L');
  const lower = peaks.map((_, i) => point(count - 1 - i, 1)).join('L');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${count - 1} 100" preserveAspectRatio="none"><path fill="${color}" d="M${upper}L${lower}Z"/></svg>\n`;
};

/* ---------- Chrome 조종 (개발자 도구 명령) ---------- */

const openChrome = async (dir) => {
  const port = 9300 + Math.floor(Math.random() * 400);
  const child = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
    '--hide-scrollbars', '--no-first-run', '--autoplay-policy=no-user-gesture-required', 'about:blank',
  ], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i += 1) {
    await wait(250);
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
    target = list.find((item) => item.type === 'page');
  }
  if (!target) throw new Error('Chrome에 연결하지 못했습니다.');

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const entry = waiting.get(message.id);
    if (!entry) return;
    waiting.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const close = async () => { socket.close(); child.kill(); await wait(800); };
  return { send, run, close };
};

/* ---------- 찍기 ---------- */

const work = await mkdtemp(path.join(tmpdir(), 'landing-shots-'));
const projectFile = path.join(work, 'remix.abpm');
await writeFile(projectFile, await makeProject());
await mkdir(OUT, { recursive: true });

await writeFile(`${OUT}/wave-vocal.svg`, waveSvg(renderVocal(60 / BEAT_BPM, 24000), '#ff6166'));
await writeFile(`${OUT}/wave-beat.svg`, waveSvg(renderBeat(60 / BEAT_BPM, 24000), '#52a8ff'));
console.log(`파형 그림 2개 (${BEATS}박)`);

// 머리와 바닥에 쓰는 작은 풀 로고. 브랜드 가이드 페이지 그림(1280px)은 여기에 쓰기에 크다.
await sharp('public/img/brand/service-logo-default.webp').resize({ width: 400 }).webp({ quality: 92 }).toFile(`${OUT}/logo.webp`);

const server = await createServer({ server: { port: 5391, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const chrome = await openChrome(path.join(work, 'profile'));
const { send, run } = chrome;

const size = (width, height, scale, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });

/** 화면 전체나 한 부분만 찍어 WebP로 저장한다. box는 그 부분의 처음과 끝 요소, below는 아래에 더 남길 높이 */
const shoot = async (file, box, below = 0) => {
  const clip = box && await run(`(() => {
    const rects = ${JSON.stringify(box)}.map((s) => document.querySelector(s).getBoundingClientRect());
    const x = Math.min(...rects.map((r) => r.left)), y = Math.min(...rects.map((r) => r.top));
    return { x, y, width: Math.max(...rects.map((r) => r.right)) - x, height: Math.max(...rects.map((r) => r.bottom)) - y + ${below}, scale: 1 };
  })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip && { clip }) });
  const info = await sharp(Buffer.from(data, 'base64')).webp({ quality: 88, effort: 6 }).toFile(`${OUT}/${file}`);
  console.log(`${OUT}/${file}  ${info.width} x ${info.height}  ${(info.size / 1024).toFixed(0)}KB`);
};

const remember = (values) => run(`Object.entries(${JSON.stringify(values)}).forEach(([key, value]) => localStorage.setItem(key, value))`);

/** 플레이그라운드를 열고 만들어 둔 프로젝트를 연다. pane은 인스펙터에 보일 내용, layout은 패널 크기 */
const openPlayground = async ({ pane, layout }) => {
  await send('Page.navigate', { url: `${base}privacy.html` });   // 같은 출처의 가벼운 페이지에서 화면 배치를 먼저 정해 둔다.
  await wait(1200);
  await run('localStorage.clear()');
  await remember({ 'acapella-playground-inspector-pane': pane, 'acapella-playground-layout': JSON.stringify(layout) });
  await send('Page.navigate', { url: `${base}playground.html` });
  await wait(2500);
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#file-project' });
  await send('DOM.setFileInputFiles', { files: [projectFile], nodeId });
  // 73 BPM 보컬을 늘이는 계산이 끝나고 알림이 사라질 때까지 기다린다.
  await wait(10000);
};

const act = (name) => run(`document.querySelector('.mb-menu [data-act="${name}"]').click()`);

/** 재생을 시작하고 seconds초 기다린다. 재생 중인 화면을 찍을 때 쓴다. */
const playFor = async (seconds) => { await act('play'); await wait(seconds * 1000); };

/** 화면의 한 점을 마우스로 누른다. */
const press = async (selector, dx, dy) => {
  const [x, y] = await run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.left + ${dx}, r.top + ${dy}]; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
};

/** DJ 덱의 효과 노브를 위로 끌어 돌린다. */
const turn = async (index, dy) => {
  const [x, y] = await run(`(() => { const r = document.querySelectorAll('#booth-timeline .dj-knob')[${index}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const mouse = (type, at, buttons) => send('Input.dispatchMouseEvent', { type, x, y: at, button: 'left', buttons, clickCount: 1 });
  await mouse('mousePressed', y, 1);
  for (let i = 1; i <= 8; i += 1) await mouse('mouseMoved', y - (dy * i) / 8, 1);
  await mouse('mouseReleased', y - dy, 0);
};

/** '받은 샘플' 목록에 보일 소리 파일을 브라우저 안 폴더(OPFS)에 만들고, 연결한 폴더로 기억시킨다. */
const fillSamples = () => run(`(async () => {
  const root = await navigator.storage.getDirectory();
  const folder = await root.getDirectoryHandle('Samples', { create: true });
  const files = [['sub_808_long_A.wav', 154], ['riser_noise_4bar.wav', 731], ['vox_chop_ah_C.wav', 96], ['perc_shaker_67bpm.wav', 268], ['vinyl_crackle_67bpm.wav', 412]];
  for (const [name, kb] of files) {
    const stream = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await stream.write(new Uint8Array(kb * 1024));
    await stream.close();
  }
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('acapella-playground-samples', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(folder, 'folder');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
})()`);

const only = process.argv[2];   // 하나만 다시 찍을 때: npm run landing:images -- dj
const want = (name) => !only || only === name;

try {
  await send('Page.enable');
  await send('DOM.enable');

  // 1. 클립을 고르고 재생하는 전체 화면
  if (want('playground')) {
    await size(1440, 810, 2);
    await openPlayground({ pane: 'clip', layout: { inspector: 228, head: 232, console: 286, busShare: 0.3, samples: 380, sampleList: 220 } });
    await act('zoom-out');
    await wait(500);
    await press('.clip', 60, 40);
    await playFor(9.2);
    await shoot('playground.webp');
  }

  // 2. DJ 타임라인. 소개 페이지에서는 작게 보이므로, 부품이 크게 보이도록 좁은 창에서 덱과 패드만 찍는다.
  if (want('dj')) {
    await size(600, 900, 2);
    await openPlayground({ pane: 'clip', layout: { inspector: 228, head: 232, console: 28, busShare: 0.3, samples: 380, sampleList: 220 } });
    await act('dj-timeline');
    await wait(800);
    await playFor(4);   // 연 바로 뒤에는 재생 명령이 덱에 듣는다.
    await turn(0, -26);
    await turn(1, 46);
    await turn(2, 30);
    await run('document.activeElement.blur()');
    await wait(400);
    await shoot('dj.webp', ['#dj-booth']);
  }

  // 3. 샘플 브라우저의 받은 샘플 목록
  if (want('samples')) {
    const layout = { inspector: 228, head: 232, console: 28, busShare: 0.3, samples: 420, sampleList: 400 };
    await size(1200, 760, 3);
    await openPlayground({ pane: 'ext', layout });
    await fillSamples();
    await openPlayground({ pane: 'ext', layout });
    await act('samples');
    await wait(5500);
    await shoot('samples.webp', ['#sb-list-head', '#sb-list li:last-child'], 8);   // 목록 아래 빈 곳은 잘라 낸다.
  }

  // 4. 폰 화면
  if (want('phone')) {
    await size(400, 800, 2, true);
    await openPlayground({ pane: 'clip', layout: { inspector: 228, head: 190, console: 360, busShare: 0.3, samples: 380, sampleList: 220 } });
    await playFor(6);
    await shoot('phone.webp');
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await chrome.close();
  await server.close();
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
process.exit();
