// 샘플 브라우저(PC 앱 전용). 플레이그라운드 왼쪽 패널 안에 Splice, SampleFocus 사이트를 띄우고,
// 그 안에서 받은 오디오 파일을 앱의 샘플 폴더에 모아 플레이그라운드에 알려 준다.
// 사이트 계정은 사용자 본인 것이고, 로그인 정보는 사이트별로 따로 둔 세션에만 남는다. 플레이그라운드는 보지 않는다.

const fs = require('node:fs/promises');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const { SITE_PERMISSIONS, limitPermissions } = require('./permissions.cjs');
const { createDock, downloadDirOf, findBrowser, openInBrowser, restartBrowser } = require('./external-browser.cjs');

// 플레이그라운드 창마다 브라우저 창 도킹 관리자 하나(webContents id -> dock)
const docks = new Map();

// 패널에 띄울 수 있는 사이트. 키는 화면(samples.js)의 SITES와 같아야 한다.
const SITES = {
  splice: { partition: 'persist:sample-splice', home: 'https://splice.com/sounds' },
  samplefocus: { partition: 'persist:sample-samplefocus', home: 'https://samplefocus.com/' },
};

const AUDIO_FILE = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|webm|aif|aiff)$/i;

// Splice 웹은 "Splice 앱에서 열기"처럼 splice:// 주소로 데스크톱 앱에 넘기기도 한다. 이런 주소만 운영체제에 넘긴다.
const EXTERNAL_SCHEMES = new Set(['splice:']);
const isExternal = (url) => URL.canParse(url) && EXTERNAL_SCHEMES.has(new URL(url).protocol);

const rootDir = () => path.join(app.getPath('userData'), 'samples');

/** User-Agent에서 앱 이름과 Electron 표시를 빼서 같은 버전의 Chrome과 같은 모양으로 만든다. */
const browserUserAgent = (ua) => ua
  .split(' ')
  .filter((token) => !token.startsWith('Electron/') && !token.startsWith(`${app.getName()}/`) && /^[\x20-\x7e]+$/.test(token))
  .join(' ');

/** 화면에서 받은 id(사이트/파일 이름)를 샘플 폴더 안의 경로로 바꾼다. 폴더 밖을 가리키면 null. */
const fileOf = (id) => {
  if (typeof id !== 'string') return null;
  const [site, name, ...rest] = id.split('/');
  if (!SITES[site] || !name || rest.length) return null;
  const root = path.join(rootDir(), site);
  const file = path.normalize(path.join(root, name));
  return path.dirname(file) === root ? file : null;
};

/** 같은 이름이 이미 있으면 "이름 (2).wav"처럼 번호를 붙인다. */
const freePath = async (dir, filename) => {
  const safe = filename.replace(/[\\/:*?"<>|]/g, '_') || 'sample.wav';
  const ext = path.extname(safe);
  const base = safe.slice(0, safe.length - ext.length);
  for (let n = 1; ; n += 1) {
    const candidate = path.join(dir, n === 1 ? safe : `${base} (${n})${ext}`);
    try {
      await fs.access(candidate);
    } catch {
      return candidate;
    }
  }
};

const entryOf = async (site, file) => {
  const stat = await fs.stat(file);
  return { id: `${site}/${path.basename(file)}`, site, name: path.basename(file), size: stat.size, time: stat.mtimeMs };
};

/** 샘플 폴더에 모아 둔 파일 목록. 새것이 위로 온다. */
const listSamples = async () => {
  const entries = [];
  for (const site of Object.keys(SITES)) {
    const dir = path.join(rootDir(), site);
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      continue;   // 아직 받은 것이 없으면 폴더도 없다.
    }
    for (const name of names) {
      if (!AUDIO_FILE.test(name)) continue;
      try {
        entries.push(await entryOf(site, path.join(dir, name)));
      } catch {
        // 지우는 중이거나 읽을 수 없는 파일은 건너뛴다.
      }
    }
  }
  return entries.sort((a, b) => b.time - a.time);
};

/** 사이트 세션에서 다운로드가 시작되면 오디오 파일은 묻지 않고 샘플 폴더에 받는다. 다 받으면 화면에 알린다. */
const watchDownloads = (site, notify) => {
  session.fromPartition(SITES[site].partition).on('will-download', (event, item) => {
    const filename = item.getFilename();
    // 샘플 팩 압축 파일 같은 오디오가 아닌 것은 평소처럼 저장할 곳을 묻는다.
    if (!AUDIO_FILE.test(filename)) return;
    const dir = path.join(rootDir(), site);
    // 저장 경로는 이 이벤트 안에서 바로 정해야 한다. 임시 이름으로 받고, 다 받은 뒤 겹치지 않는 이름으로 옮긴다.
    // 임시 이름에는 오디오 확장자가 없어서 받는 도중에는 목록에 나오지 않는다.
    const temp = path.join(dir, `.downloading-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(dir, { recursive: true });
    item.setSavePath(temp);
    notify('samples:progress', { site, name: filename, state: 'started' });
    item.once('done', async (_event, state) => {
      if (state !== 'completed') {
        await fs.rm(temp, { force: true });
        notify('samples:progress', { site, name: filename, state: 'failed' });
        return;
      }
      try {
        const target = await freePath(dir, filename);
        await fs.rename(temp, target);
        notify('samples:added', await entryOf(site, target));
      } catch {
        notify('samples:progress', { site, name: filename, state: 'failed' });
      }
    });
  });
};

/**
 * 브라우저 창(패널 안에 끼워 넣은 Chrome)에서 받은 오디오 파일을 샘플 폴더로 복사해 목록에 올린다.
 * 브라우저가 파일을 받는 폴더를 지켜보다가, 지켜보기 시작한 뒤에 새로 다 받은 오디오 파일만 가져온다.
 * 받는 중인 파일(.crdownload, .tmp)은 이름이 오디오가 아니어서 건너뛰고, 다 받아 이름이 바뀔 때 잡힌다.
 * 원본은 그대로 둔다.
 */
const browserWatchers = new Map();   // 지켜보는 폴더 -> { watcher, sites:Set, since, seen:Set }

const watchBrowserDownloads = (site, browser, notify) => {
  const dir = downloadDirOf(browser);
  const known = browserWatchers.get(dir);
  if (known) {
    known.site = site;
    return;
  }
  const state = { site, since: Date.now() - 2000, seen: new Set(), watcher: null };
  const take = async (name) => {
    if (!name || !AUDIO_FILE.test(name) || name.startsWith('.') || state.seen.has(name)) return;
    const file = path.join(dir, name);
    try {
      // 크기가 멈출 때까지 기다린다. 다 받은 뒤 이름만 바뀌는 것이 보통이라 금방 끝난다.
      let before = -1;
      for (let i = 0; i < 20; i += 1) {
        const { size, mtimeMs, birthtimeMs } = await fs.stat(file);
        if (Math.max(mtimeMs, birthtimeMs) < state.since) return;   // 전부터 있던 파일
        if (size > 0 && size === before) break;
        before = size;
        await new Promise((resolve) => { setTimeout(resolve, 300); });
      }
      if (state.seen.has(name)) return;
      state.seen.add(name);
      const target = path.join(rootDir(), state.site);
      await fs.mkdir(target, { recursive: true });
      const copy = await freePath(target, name);
      await fs.copyFile(file, copy);
      notify('samples:added', await entryOf(state.site, copy));
    } catch {
      // 지워졌거나 아직 쓰는 중인 파일은 다음 알림 때 다시 본다.
    }
  };
  try {
    state.watcher = require('node:fs').watch(dir, (_type, name) => { take(name); });
    browserWatchers.set(dir, state);
  } catch {
    // 폴더를 지켜볼 수 없으면 '받는 폴더 연결…'로 대신한다.
  }
};

const stopBrowserDownloads = () => {
  for (const { watcher } of browserWatchers.values()) watcher?.close();
  browserWatchers.clear();
};

/**
 * 메인 창(win)에 샘플 브라우저를 붙인다. 창의 webPreferences에 webviewTag와 preload가 켜져 있어야 한다.
 * @param {import('electron').BrowserWindow} win
 */
const attachSamples = (win) => {
  const notify = (channel, payload) => {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  };
  const contentsId = win.webContents.id;
  docks.set(contentsId, createDock(win, { onClosed: () => notify('samples:dock-closed', {}) }));
  win.on('closed', () => {
    docks.delete(contentsId);
    stopBrowserDownloads();
  });

  for (const site of Object.keys(SITES)) {
    watchDownloads(site, notify);
    // Electron은 User-Agent에 앱 이름(한글)과 "Electron/버전"을 붙인다. 한글이 섞인 값은 올바른 머리글이 아니고,
    // Cloudflare 보안 확인(SampleFocus)이 끝나지 않거나 Google 로그인이 거부되는 원인이 된다.
    // 샘플 사이트 세션에서만 일반 Chrome과 같은 값으로 보낸다. 사람 확인은 사용자가 직접 한다.
    const ses = session.fromPartition(SITES[site].partition);
    ses.setUserAgent(browserUserAgent(ses.getUserAgent()));
    // 사이트가 마이크, 위치, 알림 같은 것을 물으면 거절한다. 다른 앱을 여는 것(openExternal)은 위에 적은 주소만 된다.
    limitPermissions(ses, (permission, details) => SITE_PERMISSIONS.has(permission)
      || (permission === 'openExternal' && isExternal(details.externalURL)));
  }

  // 화면이 만드는 <webview>는 정해 둔 사이트와 세션으로만 열고, Node나 미리 읽는 스크립트를 넣지 못하게 막는다.
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    const site = Object.entries(SITES).find(([, info]) => info.partition === params.partition)?.[0];
    if (!site || !params.src.startsWith('https://')) {
      event.preventDefault();
      return;
    }
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
  });

  // 패널 안 사이트가 새 창을 열면(구글 로그인 창 등) 같은 세션의 작은 창으로 연다. splice:// 는 Splice 앱에 넘긴다.
  win.webContents.on('did-attach-webview', (_event, guest) => {
    guest.setWindowOpenHandler(({ url }) => {
      const { protocol } = new URL(url);
      if (EXTERNAL_SCHEMES.has(protocol)) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
      if (protocol !== 'https:') return { action: 'deny' };
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          autoHideMenuBar: true,
          parent: win,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
        },
      };
    });
    // 사이트가 첫 화면을 거절(403)하면 화면에 알린다. SampleFocus는 Cloudflare 보안 확인이 앱 안 접속을 이렇게 거절한다.
    // 화면은 이때 패널 위에 안내를 띄우고, 브라우저 창으로 열 길을 보여 준다. 정상으로 열리면 안내를 거둔다.
    const site = Object.keys(SITES)
      .find((key) => session.fromPartition(SITES[key].partition).getStoragePath() === guest.session.getStoragePath());
    guest.on('did-navigate', (_e, _url, code) => {
      if (site) notify('samples:status', { site, blocked: code === 403, code });
    });
    guest.on('will-navigate', (event, url) => {
      const { protocol } = new URL(url);
      if (EXTERNAL_SCHEMES.has(protocol)) {
        event.preventDefault();
        shell.openExternal(url);
      } else if (protocol !== 'https:' && protocol !== 'about:') {
        event.preventDefault();
      }
    });
  });
};

ipcMain.handle('samples:list', () => listSamples());

/** 브라우저 창으로 열 때 쓸 브라우저 이름(Chrome, Edge). 찾지 못하면 null(기본 브라우저 새 탭). */
ipcMain.handle('samples:browser', () => findBrowser()?.name || null);

/** 사이트를 브라우저 앱 모드 창으로 열어 bounds 자리에 붙인다. bounds는 플레이그라운드 창 안의 CSS 픽셀. */
const safeRect = (bounds) => Object.fromEntries(['x', 'y', 'width', 'height']
  .map((key) => [key, Number.isFinite(bounds?.[key]) ? bounds[key] : 0]));

ipcMain.handle('samples:open-browser', async (event, site, bounds) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const dock = docks.get(event.sender.id);
  if (!win || !dock || !SITES[site]) return { browser: null, placed: false };
  const result = await openInBrowser(dock, SITES[site].home, safeRect(bounds));
  // 패널 안에 끼워 넣었으면 그 브라우저가 받는 폴더를 지켜보며 받은 샘플을 목록에 올린다.
  if (result.placed) {
    const notify = (channel, payload) => { if (!event.sender.isDestroyed()) event.sender.send(channel, payload); };
    watchBrowserDownloads(site, findBrowser(), notify);
  }
  return { ...result, watching: result.placed };
});

/** 패널 머리의 뒤로, 새로고침, 처음 화면 단추를 끼워 둔 브라우저 창에 전한다. */
ipcMain.handle('samples:browser-nav', async (event, site, action) => {
  const dock = docks.get(event.sender.id);
  if (!dock?.isDocked() || !SITES[site]) return false;
  if (action === 'home') return (await restartBrowser(dock, SITES[site].home)).placed;
  return dock.navigate(action);
});

/** 앱 화면을 누르면 키보드 초점을 끼워 둔 브라우저 창에서 앱으로 되돌린다. */
ipcMain.on('samples:focus-app', (event) => docks.get(event.sender.id)?.focusApp());

/** 화면이 알려 주는 패널 자리와 보임 여부. 붙여 둔 브라우저 창을 그 자리로 옮기거나 숨긴다. */
ipcMain.on('samples:dock', (event, { visible, bounds }) => {
  docks.get(event.sender.id)?.update({ visible, rect: bounds ? safeRect(bounds) : null });
});

ipcMain.handle('samples:read', async (_event, id) => {
  const file = fileOf(id);
  if (!file) throw new Error('샘플 폴더 밖의 파일입니다.');
  return fs.readFile(file);
});

ipcMain.handle('samples:remove', async (_event, id) => {
  const file = fileOf(id);
  if (!file) throw new Error('샘플 폴더 밖의 파일입니다.');
  await fs.rm(file, { force: true });
});

ipcMain.handle('samples:reveal', async (_event, id) => {
  const file = id ? fileOf(id) : null;
  if (file) shell.showItemInFolder(file);
  else {
    await fs.mkdir(rootDir(), { recursive: true });
    shell.openPath(rootDir());
  }
});

/** 사이트에 남은 로그인 정보와 기록을 지운다. 다른 계정으로 바꿀 때 쓴다. */
ipcMain.handle('samples:sign-out', async (_event, site) => {
  if (!SITES[site]) return;
  await session.fromPartition(SITES[site].partition).clearStorageData();
});

module.exports = { attachSamples, SITES };
