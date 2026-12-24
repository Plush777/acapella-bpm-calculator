// DJ 효과음 패드 소리의 파형(막대 높이)을 만든다. 'DJ FX 종류 설정' 창이 줄마다 그린다.
//   npm run dj:peaks  ->  src/js/playground/dj-peaks.js
// src/audio/dj의 MP3를 화면 없는 Chrome으로 풀어 막대로 줄인다(Node에는 MP3를 푸는 도구가 없다).
// npm run dj:sounds로 소리를 바꿨으면 이 스크립트도 다시 돌린다. Chrome이 다른 곳에 있으면 CHROME 환경 변수로 알려 준다.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BARS, barsOf, packBars } from '../src/js/playground/dj-bars.js';

const SOURCE = 'src/audio/dj';
const OUT = 'src/js/playground/dj-peaks.js';

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((file) => file && existsSync(file));
if (!CHROME) throw new Error('Chrome을 찾지 못했습니다. CHROME 환경 변수에 실행 파일 위치를 넣어 주세요.');

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/* ---------- Chrome 조종 (개발자 도구 명령) ---------- */

const profile = await mkdtemp(path.join(tmpdir(), 'dj-peaks-'));
const port = 9300 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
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
const run = (expression) => new Promise((resolve, reject) => {
  id += 1;
  waiting.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
}).then(({ result, exceptionDetails }) => {
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
});

/* ---------- 풀고 줄이기 ---------- */

const peaks = {};
try {
  for (const pad of (await readdir(SOURCE)).sort()) {
    for (const file of (await readdir(path.join(SOURCE, pad))).filter((name) => name.endsWith('.mp3')).sort()) {
      const base64 = (await readFile(path.join(SOURCE, pad, file))).toString('base64');
      // 막대는 Chrome 안에서 줄여 받는다. 풀어 낸 소리를 통째로 받아 오면 2분짜리 소리는 수십 MB가 된다.
      const bars = await run(`(async () => {
        const bytes = Uint8Array.from(atob('${base64}'), (c) => c.charCodeAt(0));
        const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer);
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
        return (${barsOf.toString()})(channels, ${BARS});
      })()`);
      const key = `${pad}/${file.replace(/\.mp3$/, '')}`;
      peaks[key] = packBars(bars);
      console.log(`${key.padEnd(20)} ${peaks[key]}`);
    }
  }
} finally {
  socket.close();
  chrome.kill();
  await wait(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

const lines = Object.entries(peaks).map(([key, text]) => `  '${key}': '${text}',`);
await writeFile(OUT, [
  '// DJ 효과음 패드 소리의 파형. 소리마다 막대 높이를 한 글자씩 적었다(dj-bars.js의 packBars).',
  '// scripts/dj-peaks.mjs가 만든다. 직접 고치지 말고 npm run dj:peaks를 다시 돌린다.',
  '',
  'export const DJ_PEAKS = {',
  ...lines,
  '};',
  '',
].join('\r\n'));
console.log(`${OUT}: 소리 ${lines.length}개`);
