// 화면 없는 Chrome을 띄우고 개발자 도구 명령으로 조종한다.
// 소개 페이지의 화면 그림(landing-shots.mjs)과 첫 화면 영상(landing-video.mjs)이 함께 쓴다.
// Chrome이 다른 곳에 있으면 CHROME 환경 변수로 알려 준다.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

export const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((file) => file && existsSync(file));

export const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Chrome을 띄우고 첫 탭에 붙는다. dir은 이번에만 쓰는 사용자 폴더, args는 더 붙일 실행 옵션이다.
 * send(명령, 값)는 개발자 도구 명령을 보내고, run(식)은 페이지 안에서 식을 돌려 값을 돌려준다.
 * on(이름, 함수)은 Chrome이 보내는 알림(Page.screencastFrame 같은 것)을 받는다.
 */
export const openChrome = async (dir, args = []) => {
  if (!CHROME) throw new Error('Chrome을 찾지 못했습니다. CHROME 환경 변수에 실행 파일 위치를 넣어 주세요.');
  const port = 9300 + Math.floor(Math.random() * 400);
  const child = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
    '--hide-scrollbars', '--no-first-run', '--autoplay-policy=no-user-gesture-required', ...args, 'about:blank',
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
  const listeners = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method) listeners.get(message.method)?.(message.params);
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
  const on = (method, listener) => { listeners.set(method, listener); };
  const close = async () => { socket.close(); child.kill(); await wait(800); };
  return { send, run, on, close };
};
