// PC 앱(Electron)의 시작점. 빌드된 웹 화면(dist)을 창에 띄운다.

const path = require('node:path');
const { app, BrowserWindow, shell } = require('electron');
const { SCHEME, ENTRY, registerScheme, handleScheme } = require('./serve.cjs');
const { attachSamples } = require('./samples.cjs');

registerScheme();

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth: 360,
    minHeight: 600,
    title: '아카펠라 박자 계산기',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      // 플레이그라운드의 샘플 브라우저가 패널 안에 사이트를 띄울 때 쓴다. 열 수 있는 사이트는 samples.cjs가 정한다.
      webviewTag: true,
    },
  });
  attachSamples(win);

  // 외부 링크는 앱 안이 아니라 기본 브라우저로 연다.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${SCHEME}://`)) event.preventDefault();
  });

  win.loadURL(ENTRY);
};

app.whenReady().then(() => {
  handleScheme();
  createWindow();

  // Mac에서는 창을 모두 닫아도 앱이 남아 있으므로, 독 아이콘을 누르면 창을 다시 연다.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
