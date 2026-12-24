// 플레이스토어용 휴대전화 스크린샷(1080 x 1920)을 만든다.
//   npm run store:screenshots   (프로젝트 맨 바깥에서)
// 화면에 창을 띄우지 않고(offscreen), 폰 화면(360 x 640)을 3배 해상도로 흉내 내서 찍는다.

const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, session } = require('electron');
const { SCHEME, registerScheme, handleScheme } = require('./serve.cjs');

// 계산기 화면을 찍는다. 앱용 빌드에는 계산기가 없으므로 웹 빌드(vite build)에서 찍는다.
const PAGE = `${SCHEME}://local/calculator.html`;

const DEVICE = { width: 360, height: 640, deviceScaleFactor: 3, mobile: true };
const OUT_DIR = path.join(__dirname, '..', 'store', 'screenshots');

// 한 장마다 화면을 어떻게 만들지 적는다. script 는 페이지 안에서 실행된다.
const scrollTo = (selector) => `
  window.scrollTo(0, window.scrollY + document.querySelector('${selector}').getBoundingClientRect().top - 16);`;

const SHOTS = [
  { file: '01-calculator.png', theme: 'light', script: '' },
  { file: '02-metronome.png', theme: 'light', script: scrollTo('.player') },
  { file: '03-settings.png', theme: 'light', script: `document.getElementById('settings').click();` },
  { file: '04-dark.png', theme: 'dark', script: '' },
];

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

registerScheme();

app.whenReady().then(async () => {
  // 저장된 입력값 없이 처음 연 화면을 찍으려고, 디스크에 남지 않는 세션을 쓴다.
  const shotSession = session.fromPartition('store-shots');
  handleScheme(shotSession.protocol);
  await fs.mkdir(OUT_DIR, { recursive: true });

  const win = new BrowserWindow({
    width: 420,
    height: 760,
    show: false,
    webPreferences: { session: shotSession, sandbox: true, contextIsolation: true, offscreen: true },
  });

  // 개발자 도구 명령은 페이지가 하나 열린 뒤에 보내야 응답이 온다.
  await win.loadURL(PAGE);
  const cdp = win.webContents.debugger;
  cdp.attach('1.3');
  await cdp.sendCommand('Emulation.setDeviceMetricsOverride', DEVICE);
  await cdp.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true });

  for (const shot of SHOTS) {
    await cdp.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: shot.theme }],
    });
    await win.webContents.reload();
    await wait(3000); // 다시 불러온 뒤 숫자 애니메이션이 끝날 때까지 기다린다
    // 새로고침해도 스크롤 위치가 남으므로 매번 맨 위에서 시작한다.
    await win.webContents.executeJavaScript(`window.scrollTo(0, 0); ${shot.script}`);
    await wait(800);

    const { data } = await cdp.sendCommand('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(OUT_DIR, shot.file), Buffer.from(data, 'base64'));
    console.log(`만듦: store/screenshots/${shot.file}`);
  }

  app.quit();
});
