// PC 앱(Electron)의 시작점. 빌드된 웹 화면(dist)을 창에 띄운다.

const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron');
const { SCHEME, ENTRY, registerScheme, handleScheme } = require('./serve.cjs');
const { APP_PERMISSIONS, limitPermissions } = require('./permissions.cjs');
const { attachSamples } = require('./samples.cjs');

registerScheme();

// 앱은 하나만 띄운다. 저장 공간(IndexedDB)은 먼저 켠 앱이 잡고 있어서, 하나를 더 켜면 거기서는 프로젝트를 저장할 수도 열 수도 없다.
// 하나를 더 켜면 그것은 바로 끝나고, 먼저 켠 앱의 창이 앞으로 나온다(맨 아래 'second-instance').
const isFirst = app.requestSingleInstanceLock();
let mainWindow = null;

// Mac에서 Cmd+Q로 끝낼 때도 창 닫기가 먼저 막히고 저장 묻기가 뜬다. 그때 Electron은 끝내기를 취소하므로,
// 다 물은 뒤에는 창만 닫지 말고 앱도 끝내야 한다(창이 모두 닫혀도 Mac은 앱을 남겨 둔다).
let quitting = false;
app.on('before-quit', () => { quitting = true; });
const quitAfterClose = new Map();   // webContents id -> 닫은 뒤 앱도 끝낼지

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
      additionalArguments: [`--pg-version=${app.getVersion()}`],   // 도움말 메뉴의 '새 버전 확인'에 보일 번호(preload.cjs)
    },
  });
  mainWindow = win;
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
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
  win.webContents.on('will-prevent-unload', (event) => {
    if (closing) {
      closing = false;
      // 앱 끝내기(Mac의 Cmd+Q) 때문에 닫으려던 것이면, 다 물은 뒤 닫을 때 앱도 끝낸다. 취소하면 끝내기도 취소된 것이다.
      quitAfterClose.set(win.webContents.id, quitting);
      quitting = false;
      win.webContents.send('app:close-request');
      return;
    }
    // 창 닫기가 아닌 이동(계산기로 돌아가기)이나 새로고침이 막힌 것. 웹 브라우저처럼 나갈지 묻는다.
    // 묻지 않으면 Electron은 조용히 취소해서 단추가 먹통처럼 보인다. preventDefault는 '막은 것을 무시하고 나간다'는 뜻이다.
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['나가기', '취소'],
      defaultId: 1,
      cancelId: 1,
      title: '저장하지 않은 변경 사항',
      message: '이 화면에서 나갈까요?',
      detail: '저장하지 않은 변경 사항은 사라집니다.',
      noLink: true,
    });
    if (choice === 0) event.preventDefault();
  });
  // 막히지 않고 닫히면 상관없고, 막혔으면 위에서 이미 풀었다. 닫기 없이 다음 탐색이 올 때를 대비해 한 번 더 푼다.
  win.webContents.on('did-start-navigation', () => { closing = false; });
};

ipcMain.on('app:close', (event) => {
  const quit = quitAfterClose.get(event.sender.id);
  BrowserWindow.fromWebContents(event.sender)?.close();
  if (quit) app.quit();
});

/**
 * 플레이그라운드의 파일 내보내기(.abpm, WAV, MP3, 스템 zip)는 웹처럼 <a download>로 받는다.
 * Electron은 저장할 곳을 묻는 창을 띄우는데, 제목에 blob:app://… 주소가 그대로 보여서 알아보기 쉬운 제목을 준다.
 * 그 창에서 취소할 수도 있으므로 끝나면 저장했는지 화면에 알린다. 알리지 않으면 화면은 저장한 줄 알고 '내보냈습니다'라고 한다.
 * 샘플 사이트의 다운로드는 사이트별 세션(samples.cjs)에서 따로 다룬다.
 */
const watchDownloads = () => {
  session.defaultSession.on('will-download', (_event, item, contents) => {
    const url = item.getURL();
    item.setSaveDialogOptions({ title: '파일로 저장' });
    item.once('done', (_done, state) => {
      if (!contents.isDestroyed()) contents.send('app:download-done', { url, saved: state === 'completed' });
    });
  });
};

if (!isFirst) app.quit();
else {
  app.whenReady().then(() => {
    handleScheme();
    limitPermissions(session.defaultSession, (permission) => APP_PERMISSIONS.has(permission));
    watchDownloads();
    createWindow();

    // Mac에서는 창을 모두 닫아도 앱이 남아 있으므로, 독 아이콘을 누르면 창을 다시 연다.
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });

    // 앱을 하나 더 켰을 때. 창이 작업 표시줄에 내려가 있거나 다른 창에 가려 있어도 보이게 한다.
    app.on('second-instance', () => {
      if (!mainWindow) {
        createWindow();
        return;
      }
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
