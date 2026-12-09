// PC 앱(Electron)의 시작점. 빌드된 웹 화면(dist)을 창에 띄운다.

const path = require('node:path');
const { app, BrowserWindow, ipcMain, shell } = require('electron');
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
  watchClose(win);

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

/**
 * 저장하지 않은 프로젝트가 있을 때 창 닫기.
 * 화면이 beforeunload로 닫기를 막으면 Electron은 아무것도 묻지 않고 닫기만 취소해서, 닫기 단추가 먹통처럼 보였다.
 * 창을 닫으려다 막힌 것이면 화면에 알려 플레이그라운드의 저장 묻기 창(웹에서 탭을 닫을 때와 같은 창)을 띄우게 하고,
 * 사용자가 닫아도 된다고 하면 화면이 'app:close'를 보내 다시 닫는다(그때는 화면이 막지 않는다).
 * 새로고침처럼 창을 닫는 것이 아닌데 막힌 것은 예전처럼 그냥 취소한다.
 */
const watchClose = (win) => {
  let closing = false;
  // 'close'는 화면의 beforeunload보다 먼저 온다.
  win.on('close', () => { closing = true; });
  win.webContents.on('will-prevent-unload', () => {
    if (!closing) return;
    closing = false;
    win.webContents.send('app:close-request');
  });
  // 막히지 않고 닫히면 상관없고, 막혔으면 위에서 이미 풀었다. 닫기 없이 다음 탐색이 올 때를 대비해 한 번 더 푼다.
  win.webContents.on('did-start-navigation', () => { closing = false; });
};

ipcMain.on('app:close', (event) => {
  BrowserWindow.fromWebContents(event.sender)?.close();
});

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
