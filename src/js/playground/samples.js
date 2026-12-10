// 샘플 브라우저: 인스펙터 옆에 여는 패널. Splice, SampleFocus에서 사용자가 본인 계정으로 샘플을 찾아 받으면
// '받은 샘플' 목록에 올라오고, 거기서 트랙으로 끌어 놓는다. 받지 않은 샘플은 트랙에 놓을 수 없다.
//
// - PC 앱(Electron): 패널 안에 사이트를 <webview>로 띄운다. 사이트에서 받은 오디오 파일은 앱이 샘플 폴더에 모은다
//   (electron/samples.cjs, preload.cjs의 window.pgSamples).
// - 웹: 사이트가 다른 페이지 안에 뜨는 것을 막아 두어서(X-Frame-Options) 옆 창으로 연다. 대신 사용자가 고른 폴더
//   (보통 다운로드 폴더)를 몇 초마다 살펴 새로 받은 오디오 파일을 목록에 올린다(File System Access API, Chrome과 Edge).
// - 두 경우 모두 폴더를 이어 둘 수 있어서, Splice 데스크톱 앱이 받는 폴더도 연결할 수 있다.

export const SAMPLE_TYPE = 'application/x-pg-sample';   // 목록에서 트랙으로 끌 때 넘기는 자료 형식

export const SITES = {
  splice: { name: 'Splice', home: 'https://splice.com/sounds', partition: 'persist:sample-splice' },
  samplefocus: { name: 'SampleFocus', home: 'https://samplefocus.com/', partition: 'persist:sample-samplefocus' },
};

const AUDIO_FILE = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|webm|aif|aiff)$/i;
const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', wave: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm', aif: 'audio/aiff', aiff: 'audio/aiff' };

const SITE_KEY = 'acapella-playground-sample-site';
const TAB_KEY = 'acapella-playground-sample-tab';   // 받은 샘플 목록에서 마지막에 본 탭(splice, samplefocus, other)
const SCAN_MS = 4000;      // 폴더를 살피는 간격
const SCAN_DEPTH = 5;      // 하위 폴더를 이만큼 깊이까지 본다(Splice 폴더는 sounds/packs/팩/종류/파일)
const SCAN_BUDGET = 8000;  // 한 번에 살피는 파일과 폴더 수. 아주 큰 폴더에서 멈추지 않게 한다.
const LIST_MAX = 300;      // 목록에는 새것부터 이만큼만 보인다.

// 폴더 연결은 이 브라우저(IndexedDB)에 남겨 두어 다음에 열 때 다시 묻지 않게 한다.
const DB_NAME = 'acapella-playground-samples';
const openDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('kv');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const dbDo = async (mode, run) => {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const request = run(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};
const loadFolder = () => dbDo('readonly', (store) => store.get('folder')).catch(() => null);
const saveFolder = (handle) => dbDo('readwrite', (store) => (handle ? store.put(handle, 'folder') : store.delete('folder'))).catch(() => {});
// 연결한 폴더의 파일을 어느 사이트에서 받았는지(폴더 안 경로 -> splice, samplefocus). 파일 자체에는 받은 곳이 적혀 있지 않아서
// 새 파일이 나타난 순간 열려 있던 사이트를 적어 둔다. 폴더를 바꾸거나 끊으면 비운다.
const loadOrigins = () => dbDo('readonly', (store) => store.get('origins')).then((map) => map || {}).catch(() => ({}));
const saveOrigins = (map) => dbDo('readwrite', (store) => store.put(map, 'origins')).catch(() => {});

const typeOf = (name) => MIME[name.split('.').pop().toLowerCase()] || '';

const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`);

const timeText = (ms) => {
  const minutes = Math.floor((Date.now() - ms) / 60000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}시간 전`;
  const date = new Date(ms);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
};

/**
 * @param {object} deps
 * @param {(text: string, ms?: number) => void} deps.toast
 * @param {(title: string, message: string, options?: object) => Promise<boolean>} deps.confirmAsk
 * @param {(file: File) => void} deps.place   목록에서 Enter나 더블클릭으로 고른 샘플을 재생 위치에 놓는다.
 * @param {(open: boolean) => void} deps.onToggle   패널이 열리고 닫힐 때 (폭을 맞추고 경계 손잡이를 보인다)
 */
export const createSamples = ({ toast, confirmAsk, place, onToggle }) => {
  const byId = (id) => document.getElementById(id);
  const panel = byId('sample-panel');
  const viewBox = byId('sb-view');
  const listEl = byId('sb-list');
  const emptyEl = byId('sb-empty');
  const webEmpty = byId('sb-empty-web');
  const countEl = byId('sb-count');
  const folderButton = byId('sb-folder');
  const folderName = byId('sb-folder-name');
  const changeButton = byId('sb-folder-change');
  const webFolderButton = byId('sb-web-folder');
  const webFolderLabel = byId('sb-web-folder-label');

  const desktop = window.pgSamples || null;
  const canPickFolder = typeof window.showDirectoryPicker === 'function';
  // 앱(Capacitor) 안에서는 옆 창과 폴더 연결 모두 쓸 수 없다.
  const nativeApp = Boolean(window.Capacitor?.isNativePlatform?.());
  if (!desktop) {
    webEmpty.hidden = false;
    webEmpty.textContent = canPickFolder && !nativeApp
      ? " 사이트는 위의 Splice, SampleFocus 단추를 누르면 옆 창으로 열립니다. 목록 머리의 '폴더 연결…'로 브라우저가 파일을 받는 폴더(보통 다운로드)를 연결해 두세요."
      : ' 사이트는 위의 Splice, SampleFocus 단추를 누르면 옆 창으로 열립니다. 이 브라우저는 폴더 연결을 지원하지 않으니, 받은 파일을 트랙으로 직접 끌어 놓으세요.';
  }

  let site = SITES[localStorage.getItem(SITE_KEY)] ? localStorage.getItem(SITE_KEY) : 'splice';
  const TABS = ['splice', 'samplefocus', 'other'];
  let tab = TABS.includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : site;
  let noticed = new Set();      // 탭에서 이미 본 '방금 받은' 샘플. 다른 탭에 새로 받은 것이 있을 때만 탭에 점을 찍는다.
  let origins = {};             // 연결한 폴더 안 경로 -> 받은 사이트 (loadOrigins)
  // 웹: 이번에 옆 창으로 연 사이트. 연 적이 없으면 폴더에 새로 생긴 파일의 받은 곳을 정하지 않는다('기타').
  let poppedSite = null;
  const webviews = {};          // PC 앱에서 사이트마다 하나씩 만들어 두고 오갈 때 숨긴다(로그인과 보던 화면이 남는다).
  let appEntries = [];          // PC 앱 샘플 폴더의 파일
  let folderEntries = [];       // 연결한 폴더의 파일
  let folder = null;            // 연결한 폴더(FileSystemDirectoryHandle)
  let folderReady = false;      // 읽기 허락을 받았는가
  const fileCache = new Map();  // 폴더 안 경로 -> { file, time }. 바뀐 것만 다시 읽는다.
  let scanTimer = 0;
  let scanning = false;
  let scannedOnce = false;      // 연결한 뒤 처음 살피는 중이면 이미 있던 파일을 '방금 받음'으로 보지 않는다.
  let listKey = '';             // 지난번에 그린 목록. 같으면 다시 그리지 않는다(끄는 중인 줄이 사라지지 않게).
  let fresh = new Set();        // 방금 받은 샘플. 목록에서 눈에 띄게 한다.
  let preview = null;           // 미리 듣는 중인 { id, audio, url }
  const blockedSites = {};      // PC 앱: 패널 안 접속을 거절한(403) 사이트
  let browserName;              // PC 앱: 패널 안에 여는 브라우저(Chrome, Edge). undefined는 아직 찾는 중, null은 없음
  let dockedSite = null;        // PC 앱: 브라우저 창을 패널 자리에 붙여 둔 사이트
  let opening = false;          // PC 앱: 브라우저 창을 여는 중
  const browserFailed = {};     // PC 앱: 브라우저 창으로 열지 못한 사이트. 안내 카드의 단추로 다시 연다
  let dockFrame = 0;

  /* ---------- 목록 ---------- */

  const entries = () => [...appEntries, ...folderEntries].sort((a, b) => b.time - a.time);

  /** 샘플이 들어갈 탭. 받은 사이트를 모르면 '기타'. */
  const tabOf = (entry) => (SITES[entry.site] ? entry.site : 'other');

  const entryOf = (id) => appEntries.find((e) => e.id === id) || folderEntries.find((e) => e.id === id) || null;

  /** 목록의 샘플을 File로 꺼낸다. 받은 기록이 없으면 null. */
  const fileOf = async (id) => {
    const entry = entryOf(id);
    if (!entry) return null;
    if (entry.file) return entry.file;
    const bytes = await desktop.read(entry.appId);
    return new File([bytes], entry.name, { type: typeOf(entry.name), lastModified: entry.time });
  };

  /** "이름 (2).wav"처럼 겹쳐서 붙은 번호와 확장자를 뗀 이름. 사이트가 넘기는 이름과 견줄 때 쓴다. */
  const plainName = (name) => name.replace(/\.[^.]+$/, '').replace(/ \(\d+\)$/, '').toLowerCase();

  /**
   * 사이트에서 끌어 온 글자들 가운데 받은 샘플의 이름이 들어 있으면 그 샘플의 id를 돌려준다.
   * 같은 이름이 여럿이면 가장 최근에 받은 것을 고르고, 짧은 이름이 긴 이름 안에 우연히 들어가지 않도록 긴 이름부터 본다.
   */
  const matchDropped = (texts) => {
    const haystack = texts.map((text) => {
      try {
        return decodeURIComponent(text);
      } catch {
        return text;
      }
    }).join('\n').toLowerCase();
    if (!haystack.trim()) return null;
    const candidates = entries()
      .map((entry) => ({ entry, key: plainName(entry.name) }))
      .filter(({ key }) => key.length >= 6)
      .sort((a, b) => b.key.length - a.key.length || b.entry.time - a.entry.time);
    return candidates.find(({ key }) => haystack.includes(key))?.entry.id || null;
  };

  const stopPreview = () => {
    if (!preview) return;
    preview.audio.pause();
    URL.revokeObjectURL(preview.url);
    preview = null;
    listEl.querySelectorAll('.sb-play[aria-pressed="true"]').forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
      b.querySelector('use').setAttribute('href', 'img/icons.svg#play');
    });
  };

  const togglePreview = async (id, button) => {
    const same = preview?.id === id;
    stopPreview();
    if (same) return;
    try {
      const file = await fileOf(id);
      if (!file) return;
      const url = URL.createObjectURL(file);
      const audio = new Audio(url);
      preview = { id, audio, url };
      audio.addEventListener('ended', stopPreview);
      await audio.play();
      button.setAttribute('aria-pressed', 'true');
      button.querySelector('use').setAttribute('href', 'img/icons.svg#stop');
    } catch {
      stopPreview();
      toast('이 샘플을 미리 들을 수 없습니다.');
    }
  };

  const icon = (name) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `img/icons.svg#${name}`);
    svg.append(use);
    return svg;
  };

  const smallButton = (className, label, iconName) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `cbtn small ${className}`;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.tabIndex = -1;   // 줄에 초점이 있을 때 Space(미리 듣기), Delete(지우기)로 쓴다.
    button.append(icon(iconName));
    return button;
  };

  const tabButtons = [...document.querySelectorAll('#sb-tabs .sb-tab')];

  /** 탭마다 개수와 '방금 받음' 점을 적고, 고른 탭을 표시한다. '기타'는 그런 파일이 있을 때만 보인다. */
  const renderTabs = (all) => {
    const counts = { splice: 0, samplefocus: 0, other: 0 };
    const freshTabs = new Set();
    all.forEach((entry) => {
      const key = tabOf(entry);
      counts[key] += 1;
      if (fresh.has(entry.id) && !noticed.has(entry.id)) freshTabs.add(key);
    });
    // 보던 '기타' 탭이 비면 사이트 탭으로 돌아간다.
    // 연결한 폴더를 아직 처음 살피는 중이면 기다린다.
    if (tab === 'other' && !counts.other && !(folder && folderReady && !scannedOnce)) tab = site;
    tabButtons.forEach((button) => {
      const key = button.dataset.tab;
      const selected = key === tab;
      button.hidden = key === 'other' && !counts.other;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.classList.toggle('fresh', !selected && freshTabs.has(key));
      button.querySelector('.sb-tab-count').textContent = counts[key] ? String(counts[key]) : '';
    });
    listEl.setAttribute('aria-labelledby', `sb-tab-${tab}`);
    byId('sb-empty-site').textContent = SITES[tab]?.name || '이 폴더';
  };

  const renderList = () => {
    const all = entries();
    renderTabs(all);
    const list = all.filter((entry) => tabOf(entry) === tab).slice(0, LIST_MAX);
    list.forEach((entry) => { if (fresh.has(entry.id)) noticed.add(entry.id); });
    const key = [tab, preview?.id, ...fresh, ...all.map((e) => `${e.id}:${e.time}:${e.size}`)].join('|');
    if (key === listKey) return;
    listKey = key;
    const focusedId = document.activeElement?.closest?.('.sb-item')?.dataset.id;
    listEl.replaceChildren(...list.map((entry) => {
      const li = document.createElement('li');
      li.className = 'sb-item';
      li.dataset.id = entry.id;
      li.draggable = true;
      li.tabIndex = -1;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.title = `${entry.name}\n트랙으로 끌어 놓거나 Enter를 누르면 재생 위치에 놓습니다.`;
      if (fresh.has(entry.id)) li.classList.add('fresh');

      const text = document.createElement('span');
      text.className = 'sb-item-text';
      const name = document.createElement('span');
      name.className = 'sb-item-name';
      name.textContent = entry.name;
      const meta = document.createElement('span');
      meta.className = 'sb-item-meta';
      meta.textContent = `${entry.label} / ${sizeText(entry.size)} / ${timeText(entry.time)}`;
      text.append(name, meta);

      const play = smallButton('sb-play', '미리 듣기 (Space)', preview?.id === entry.id ? 'stop' : 'play');
      play.setAttribute('aria-pressed', String(preview?.id === entry.id));
      li.append(text, play);
      if (entry.appId) li.append(smallButton('sb-remove', '샘플 폴더에서 지우기 (Delete)', 'trash'));
      return li;
    }));
    // 초점은 첫 줄(또는 보던 줄)에만 Tab으로 들어오게 한다.
    const items = [...listEl.children];
    const keep = items.find((li) => li.dataset.id === focusedId) || items[0];
    if (keep) keep.tabIndex = 0;
    if (focusedId && keep?.dataset.id === focusedId) keep.focus();

    emptyEl.hidden = list.length > 0;
    countEl.textContent = all.length ? String(all.length) : '';
  };

  /** 받은 샘플 목록의 탭을 바꾼다. 미리 듣던 샘플은 그대로 둔다. */
  const setTab = (key, { focus = false } = {}) => {
    if (!TABS.includes(key)) return;
    tab = key;
    try { localStorage.setItem(TAB_KEY, key); } catch { /* 기억하지 못해도 괜찮다 */ }
    renderList();
    if (focus) tabButtons.find((button) => button.dataset.tab === tab)?.focus();
  };

  byId('sb-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('.sb-tab');
    if (button) setTab(button.dataset.tab);
  });
  // 탭 사이는 왼쪽, 오른쪽 화살표와 Home, End로 옮긴다(옮기면 바로 그 탭을 보인다). 숨은 '기타'는 건너뛴다.
  byId('sb-tabs').addEventListener('keydown', (event) => {
    const shown = tabButtons.filter((button) => !button.hidden);
    const at = shown.findIndex((button) => button.dataset.tab === tab);
    const to = {
      ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: shown.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const next = shown[(to + shown.length) % shown.length];
    setTab(next.dataset.tab, { focus: true });
  });

  /* ---------- PC 앱 샘플 폴더 ---------- */

  const fromApp = (item) => ({
    id: `app:${item.id}`,
    appId: item.id,
    name: item.name,
    size: item.size,
    time: item.time,
    site: item.site,
    label: SITES[item.site]?.name || item.site,
  });

  const loadApp = async () => {
    if (!desktop) return;
    try {
      appEntries = (await desktop.list()).map(fromApp);
    } catch {
      appEntries = [];
    }
    renderList();
  };

  if (desktop) {
    // 끼워 둔 브라우저 창에 키보드 초점이 가 있으면, 앱 화면을 눌렀을 때 앱이 초점을 되찾게 한다.
    document.addEventListener('pointerdown', () => { if (dockedSite) desktop.focusApp(); }, true);
    desktop.browser().then((name) => {
      browserName = name;
    }).catch(() => {
      browserName = null;
    }).finally(() => {
      // 브라우저를 찾는 동안 기다리던 사이트를 이제 연다(브라우저가 없으면 패널 안에 띄운다).
      if (!opening) setBusy(null);
      if (!panel.hidden) showSite();
    });
    desktop.onStatus(({ site: key, blocked }) => {
      if (Boolean(blockedSites[key]) === blocked) return;
      blockedSites[key] = blocked;
      if (key === site) showSite();
    });
    // 끼워 둔 브라우저 창이 스스로 닫히면 다시 열지 않고 안내 카드(다시 열기 단추)를 보인다.
    desktop.onDockClosed(() => {
      if (dockedSite) browserFailed[dockedSite] = true;
      dockedSite = null;
      if (!panel.hidden) showSite();
    });
    desktop.onProgress(({ name, state }) => {
      if (state === 'started') toast(`'${name}' 받는 중…`, 20000);
      else if (state === 'failed') toast(`'${name}'을(를) 받지 못했습니다.`, 4000);
    });
    desktop.onAdded((item) => {
      const entry = fromApp(item);
      appEntries = [entry, ...appEntries.filter((e) => e.id !== entry.id)];
      fresh.add(entry.id);
      // 받은 샘플이 보이도록 그 사이트 탭으로 옮긴다.
      if (SITES[entry.site]) setTab(entry.site);
      renderList();
      toast(`'${item.name}'을(를) 받았습니다. 아래 목록에서 트랙으로 끌어 놓으세요.`, 4000);
    });
  }

  /* ---------- 연결한 폴더 ---------- */

  /**
   * 폴더 연결 상태에 맞춰 단추를 바꾼다.
   * - 연결 전: 목록 머리 '폴더 연결…', 웹 안내 '받는 폴더 연결…'
   * - 연결됨: 목록 머리 '다른 폴더로 변경…' + '연결 끊기', 웹 안내 단추는 '받는 폴더 연결됨'으로 꺼 둔다(다시 누를 일이 없다).
   * - 다시 허락 필요(브라우저를 다시 연 뒤): '다시 연결' + '다른 폴더로 변경…', 웹 안내 단추도 '다시 연결'로 켠다.
   */
  const renderFolder = () => {
    const setLink = (button, text, title) => {
      button.textContent = text;
      button.title = title;
    };
    folderButton.hidden = !canPickFolder;
    changeButton.hidden = !canPickFolder || !folder;
    folderName.hidden = !folder;
    if (!folder) {
      setLink(folderButton, '폴더 연결…', desktop
        ? 'Splice 데스크톱 앱처럼 다른 프로그램이 샘플을 받는 폴더를 연결합니다.'
        : '브라우저가 파일을 받는 폴더(보통 다운로드)를 연결하면, 새로 받은 샘플이 목록에 올라옵니다.');
    } else {
      folderName.textContent = folderReady ? `폴더: ${folder.name}` : `폴더: ${folder.name} (다시 허락 필요)`;
      folderName.title = folderName.textContent;
      folderName.classList.toggle('off', !folderReady);
      if (folderReady) setLink(folderButton, '연결 끊기', '폴더 연결을 끊습니다. 폴더 안의 파일은 그대로입니다.');
      else setLink(folderButton, '다시 연결', '이 폴더를 다시 읽도록 허락합니다.');
      setLink(changeButton, '다른 폴더로 변경…', '연결한 폴더 대신 다른 폴더를 고릅니다.');
    }

    const connected = Boolean(folder && folderReady);
    webFolderButton.disabled = connected;
    webFolderLabel.textContent = connected ? '받는 폴더 연결됨' : folder ? '받는 폴더 다시 연결' : '받는 폴더 연결…';
    webFolderButton.title = connected ? `'${folder.name}' 폴더를 연결했습니다. 바꾸거나 끊으려면 아래 목록 머리의 단추를 쓰세요.` : '';
  };

  /**
   * 연결한 폴더의 파일을 어느 사이트에서 받았는지 정한다.
   * 새 파일이 나타날 때 적어 둔 사이트가 먼저이고, 없으면 폴더나 경로 이름(Splice 데스크톱 앱 폴더 등)으로 짐작한다. 모르면 null('기타').
   */
  const originOf = (path) => {
    if (SITES[origins[path]]) return origins[path];
    const text = `${folder?.name || ''}/${path}`.toLowerCase();
    if (text.includes('samplefocus')) return 'samplefocus';
    if (text.includes('splice')) return 'splice';
    return null;
  };

  /** 지금 사이트에서 받는 중이라고 볼 수 있는 사이트. PC 앱은 패널에 보이는 사이트, 웹은 이번에 옆 창으로 연 사이트. */
  const downloadingSite = () => (desktop ? (panel.hidden ? null : site) : poppedSite);

  /** 폴더 안의 오디오 파일을 찾는다. 바뀌지 않은 파일은 지난번에 읽은 것을 쓴다. */
  const scanFolder = async () => {
    if (!folder || !folderReady || scanning) return;
    scanning = true;
    let budget = SCAN_BUDGET;
    const seen = new Set();
    const found = [];
    let originsChanged = false;
    const walk = async (dir, prefix, depth) => {
      for await (const [name, handle] of dir.entries()) {
        if (--budget <= 0) return;
        if (name.startsWith('.')) continue;
        const path = `${prefix}${name}`;
        if (handle.kind === 'directory') {
          if (depth < SCAN_DEPTH) await walk(handle, `${path}/`, depth + 1);
          continue;
        }
        if (!AUDIO_FILE.test(name)) continue;   // 받는 중인 .crdownload 같은 파일도 여기서 빠진다.
        const file = await handle.getFile();
        seen.add(path);
        const cached = fileCache.get(path);
        if (!cached || cached.time !== file.lastModified || cached.file.size !== file.size) {
          // 연결한 뒤에 새로 생긴 파일만 '방금 받음'으로 표시하고, 그때 열려 있던 사이트를 받은 곳으로 적는다.
          if (scannedOnce && !cached) {
            fresh.add(`folder:${path}`);
            const from = originOf(path) || downloadingSite();
            if (from && origins[path] !== from) {
              origins[path] = from;
              originsChanged = true;
            }
          }
          fileCache.set(path, { file, time: file.lastModified });
        }
        found.push(path);
      }
    };
    try {
      await walk(folder, '', 1);
      scannedOnce = true;
      for (const path of fileCache.keys()) if (!seen.has(path)) fileCache.delete(path);
      // 폴더를 끝까지 살폈을 때만 사라진 파일의 받은 곳 기록을 지운다(살필 수 있는 수를 넘겨 멈췄으면 못 본 파일도 있다).
      if (budget > 0) {
        Object.keys(origins).forEach((path) => {
          if (!seen.has(path)) {
            delete origins[path];
            originsChanged = true;
          }
        });
      }
      if (originsChanged) saveOrigins(origins);
      folderEntries = found.map((path) => {
        const { file } = fileCache.get(path);
        return {
          id: `folder:${path}`, file, name: file.name, size: file.size, time: file.lastModified, site: originOf(path), label: folder.name,
        };
      });
    } catch {
      // 폴더가 지워졌거나 허락이 풀렸다.
      folderReady = false;
      folderEntries = [];
      renderFolder();
    } finally {
      scanning = false;
    }
    renderList();
  };

  const startScan = () => {
    clearInterval(scanTimer);
    if (!folder || !folderReady || panel.hidden) return;
    scanFolder();
    scanTimer = setInterval(() => {
      if (!document.hidden) scanFolder();
    }, SCAN_MS);
  };

  /** 연결한 폴더를 잊는다. 폴더 안의 파일은 건드리지 않는다. */
  const forgetFolder = () => {
    clearInterval(scanTimer);
    folder = null;
    folderReady = false;
    folderEntries = [];
    fileCache.clear();
    scannedOnce = false;
    origins = {};
    saveOrigins(origins);
  };

  /** 폴더를 고른다. 이미 연결한 폴더가 있으면 고른 폴더로 바꾸고, 고르다 그만두면 원래 연결을 그대로 둔다. */
  const pickFolder = async () => {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ id: 'pg-samples', mode: 'read', startIn: folder || 'downloads' });
    } catch (error) {
      if (error?.name !== 'AbortError') toast('이 폴더는 연결할 수 없습니다. 다운로드 폴더 안에 새 폴더를 만들어 연결해 보세요.', 5000);
      return;
    }
    const changed = Boolean(folder);
    forgetFolder();
    folder = handle;
    folderReady = true;
    await saveFolder(handle);
    renderFolder();
    renderList();
    toast(changed
      ? `'${handle.name}' 폴더로 바꿨습니다. 여기에 새로 받은 샘플이 목록에 올라옵니다.`
      : `'${handle.name}' 폴더를 연결했습니다. 여기에 새로 받은 샘플이 목록에 올라옵니다.`, 4000);
    startScan();
  };

  /** 지난번에 연결한 폴더를 다시 읽게 허락받는다. 단추를 누른 순간에만 물을 수 있다. */
  const allowFolder = async () => {
    try {
      folderReady = (await folder.requestPermission({ mode: 'read' })) === 'granted';
    } catch {
      folderReady = false;
    }
    renderFolder();
    startScan();
  };

  const disconnectFolder = async () => {
    forgetFolder();
    await saveFolder(null);
    renderFolder();
    renderList();
    toast('폴더 연결을 끊었습니다. 폴더 안의 파일은 그대로입니다.');
  };

  /** 연결 상태에 따라 하는 일이 바뀌는 단추(목록 머리 첫 단추, 웹 안내 단추). */
  const connectFolder = () => {
    if (!folder) return pickFolder();
    if (!folderReady) return allowFolder();
    return disconnectFolder();
  };

  const restoreFolder = async () => {
    if (!canPickFolder) return;
    const handle = await loadFolder();
    if (!handle) return;
    folder = handle;
    origins = await loadOrigins();
    try {
      folderReady = (await handle.queryPermission({ mode: 'read' })) === 'granted';
    } catch {
      folderReady = false;
    }
    renderFolder();
  };

  folderButton.addEventListener('click', connectFolder);
  changeButton.addEventListener('click', pickFolder);
  // 웹 안내의 단추는 연결하거나 다시 허락받기만 한다. 연결된 동안에는 꺼져 있어 끊기로 쓰이지 않는다.
  webFolderButton.addEventListener('click', () => (folder ? allowFolder() : pickFolder()));

  /* ---------- 사이트 ---------- */

  const webNotice = byId('sb-web');

  /**
   * PC 앱에서 패널 안 화면(webview) 대신 설치된 브라우저를 패널 안에 끼워 여는 사이트.
   * SampleFocus는 Cloudflare 보안 확인이 앱 안 접속을 거절할 때가 많고, 같은 컴퓨터에서 한 곳에만 열 수 있어서
   * 패널 안 화면을 먼저 열어 보지 않고 바로 브라우저로 연다. 브라우저를 찾는 중(undefined)에도 패널 안 화면을 만들지 않는다.
   */
  const BROWSER_SITES = new Set(['samplefocus']);
  const usesBrowser = (key = site) => Boolean(desktop) && BROWSER_SITES.has(key) && browserName !== null;

  /** 사이트를 패널 안 화면(webview) 밖에서 열어야 하는가. 웹은 늘 그렇고, PC 앱은 브라우저로 여는 사이트이거나 사이트가 거절했을 때다. */
  const outside = () => !desktop || usesBrowser() || Boolean(blockedSites[site]);

  /** 패널 밖에서 여는 안내 카드의 글을 고른 사이트와 실행 환경에 맞춘다. 단추 이름은 웹과 PC 앱이 같은 틀을 쓴다. */
  const showWebNotice = () => {
    const info = SITES[site];
    const intro = byId('sb-web-intro');
    const strong = document.createElement('b');
    strong.textContent = info.name;
    if (desktop && usesBrowser()) {
      // 보통은 로딩 표시 뒤 곧바로 브라우저가 덮어서 보이지 않는다. 열지 못했을 때만 보인다.
      intro.replaceChildren(strong, ` 사이트를 ${browserName || '브라우저'}로 패널 안에 열지 못했습니다. 다시 열어 보세요.`);
      byId('sb-web-open').textContent = `${browserName || '브라우저'}로 다시 열기`;
    } else if (desktop) {
      const where = browserName ? `${browserName} 창` : '브라우저';
      intro.replaceChildren(strong, ` 사이트가 앱 안 접속을 막았습니다. ${where}으로 열어 본인 계정으로 로그인하고 샘플을 받으세요.`);
      byId('sb-web-open').textContent = browserName ? `${browserName} 창으로 열기` : '브라우저로 열기';
    } else {
      intro.replaceChildren(strong, ' 사이트는 보안 설정 때문에 이 화면 안에 띄울 수 없어서 옆 창으로 엽니다. 본인 계정으로 로그인해 샘플을 받으세요.');
      byId('sb-web-open').textContent = `${info.name} 옆 창으로 열기`;
    }
    byId('sb-web-retry').hidden = !desktop || usesBrowser();
    byId('sb-web-busy').hidden = site !== 'samplefocus';
    byId('sb-web-folder').hidden = !canPickFolder || nativeApp;
    byId('sb-web-nofolder').hidden = canPickFolder && !nativeApp;
  };

  /**
   * PC 앱: 붙여 둔 브라우저 창이 따라올 수 있게 패널의 사이트 자리를 알린다. 패널을 닫았거나 다른 사이트를 보면 숨기게 한다.
   * 앱 창이 움직이는 것은 앱(main)이 직접 보고, 여기서는 패널 안 배치가 바뀌는 것(폭, 인스펙터, 콘솔, 창 크기)을 알린다.
   */
  const reportDock = () => {
    if (!desktop || !dockedSite) return;
    cancelAnimationFrame(dockFrame);
    dockFrame = requestAnimationFrame(() => {
      const visible = !panel.hidden && site === dockedSite && outside();
      const rect = viewBox.getBoundingClientRect();
      desktop.dock(visible, visible ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height } : null);
    });
  };

  /** PC 앱: Chrome을 열거나 다시 여는 동안 패널에 로딩 표시를 띄운다. text가 없으면 거둔다. */
  const setBusy = (text) => {
    byId('sb-busy').hidden = !text;
    byId('sb-busy-text').textContent = text || '';
    panel.classList.toggle('loading', Boolean(text));
  };

  /** PC 앱: 설치된 Chrome(없으면 Edge)을 앱 모드 창으로 열어 패널의 사이트 자리에 붙인다. */
  const openBrowserWindow = async () => {
    if (opening) return;
    opening = true;
    const key = site;   // 여는 동안 다른 사이트로 바꿔도 연 사이트를 기억한다
    const rect = viewBox.getBoundingClientRect();
    const button = byId('sb-web-open');
    button.disabled = true;
    if (browserName) setBusy(`${browserName}에서 ${SITES[key].name} 여는 중…`);
    try {
      const { browser, placed, watching } = await desktop.openBrowser(key, { x: rect.left, y: rect.top, width: rect.width, height: rect.height });
      browserFailed[key] = !placed;
      if (placed) dockedSite = key;
      const name = SITES[key].name;
      const tail = watching || (folder && folderReady) ? '받은 샘플은 목록에 저절로 올라옵니다.' : '받는 폴더를 연결해 두면 받은 샘플이 목록에 올라옵니다.';
      // 패널 안에 들어가면 Splice처럼 따로 알리지 않는다.
      if (!browser) toast(`${name} 사이트를 기본 브라우저로 열었습니다. ${tail}`, 5000);
      else if (!placed) toast(`${name} 사이트를 ${browser} 창으로 열었습니다. 창을 옆에 놓고 쓰세요. ${tail}`, 5000);
    } catch {
      browserFailed[key] = true;
      toast('브라우저를 열지 못했습니다.', 4000);
    } finally {
      opening = false;
      setBusy(null);
      button.disabled = false;
      showSite();   // 여는 동안 패널을 닫았거나 다른 사이트로 바꿨으면 그에 맞춰 숨긴다
    }
  };

  /** 웹에서는 사이트를 작은 창으로 띄운다. 화면 오른쪽에 자리가 있으면 그쪽에, 없으면 플레이그라운드 창 오른쪽 끝에 겹쳐 연다. */
  const openPopup = () => {
    const info = SITES[site];
    const width = 480;
    const height = Math.min(window.outerHeight, window.screen.availHeight);
    const rightRoom = window.screen.availWidth - (window.screenX + window.outerWidth);
    let left = window.screenX + window.outerWidth - width;
    if (rightRoom >= width) left = window.screenX + window.outerWidth;
    else if (window.screenX >= width) left = window.screenX - width;
    const opened = window.open(info.home, `pg-sample-${site}`, `popup,width=${width},height=${height},left=${Math.round(left)},top=${window.screenY}`);
    if (!opened) {
      toast('팝업이 막혔습니다. 주소창 오른쪽에서 이 사이트의 팝업을 허용해 주세요.', 5000);
      return;
    }
    // 사이트가 이 창을 다룰 수 없게 끊어 둔다.
    try { opened.opener = null; } catch { /* 이미 다른 출처 */ }
    poppedSite = site;   // 이제부터 받는 폴더에 새로 생기는 파일은 이 사이트에서 받은 것으로 본다
  };

  byId('sb-web-open').addEventListener('click', () => {
    if (!desktop) openPopup();
    else {
      browserFailed[site] = false;
      openBrowserWindow();
    }
  });
  // 다른 곳에 열린 SampleFocus를 닫은 뒤처럼, 패널 안에서 다시 열어 본다. 정상으로 열리면 안내가 걷힌다.
  // 패널 안에 끼워 둔 브라우저 창은 숨기고(닫지 않는다), 다시 막히면 그대로 다시 보인다.
  const retryInPanel = () => {
    blockedSites[site] = false;
    showSite();
    webviews[site]?.loadURL(SITES[site].home);
  };
  byId('sb-web-retry').addEventListener('click', retryInPanel);

  const webviewOf = (key) => {
    if (webviews[key]) return webviews[key];
    const info = SITES[key];
    const view = document.createElement('webview');
    view.className = 'sb-webview';
    view.setAttribute('partition', info.partition);
    view.setAttribute('allowpopups', '');
    view.setAttribute('src', info.home);
    view.addEventListener('did-start-loading', () => panel.classList.add('loading'));
    view.addEventListener('did-stop-loading', () => panel.classList.remove('loading'));
    view.addEventListener('did-fail-load', (event) => {
      // -3은 다른 주소로 옮겨 가며 앞 요청을 그만둔 것이라 실패가 아니다.
      if (event.isMainFrame && event.errorCode !== -3) toast(`${info.name}을(를) 열지 못했습니다. 인터넷 연결을 확인해 주세요.`, 4000);
    });
    viewBox.append(view);
    webviews[key] = view;
    return view;
  };

  const showSite = () => {
    panel.querySelectorAll('.sb-site').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.site === site)));
    // 인스펙터의 사이트 단추는 PC 앱에서만 켜고 끄는 단추다. 웹은 누를 때마다 옆 창을 열 뿐이라 눌린 상태가 없다.
    if (desktop) {
      document.querySelectorAll('[data-sample-site]').forEach((button) => {
        button.setAttribute('aria-pressed', String(!panel.hidden && button.dataset.sampleSite === site));
      });
    }
    if (desktop) {
      if (!usesBrowser()) webviewOf(site);
      Object.entries(webviews).forEach(([key, view]) => { view.hidden = key !== site || usesBrowser(); });
    }
    // PC 앱에서 패널 안 화면 밖에서 열어야 하면 안내 카드를 깐다. 브라우저로 여는 사이트는 그 위를 로딩 표시와 브라우저가 덮는다.
    // 웹은 사이트 단추를 누르면 바로 옆 창을 열므로 안내 카드 없이 받은 샘플 목록만 보인다.
    webNotice.hidden = !desktop || !outside();
    if (!webNotice.hidden) showWebNotice();
    reportDock();
    if (!desktop || panel.hidden || !usesBrowser() || dockedSite === site || browserFailed[site]) return;
    // 브라우저로 여는 사이트: 아직 끼워 두지 않았으면 바로 연다. 브라우저를 찾는 중이면 로딩 표시만 띄우고 기다린다.
    if (browserName === undefined) setBusy(`${SITES[site].name} 여는 중…`);
    else openBrowserWindow();
  };

  // 패널 안 배치가 바뀌면(패널 폭, 인스펙터, 콘솔 접기, 창 크기) 붙여 둔 브라우저 창도 따라오게 한다.
  // 인스펙터를 접으면 패널 크기는 그대로 자리만 옮겨지므로 인스펙터와 작업 영역도 함께 지켜본다.
  if (desktop) {
    const observer = new ResizeObserver(reportDock);
    [viewBox, byId('inspector'), panel.parentElement].forEach((el) => el && observer.observe(el));
  }

  const selectSite = (key) => {
    if (!SITES[key]) return;
    site = key;
    try { localStorage.setItem(SITE_KEY, key); } catch { /* 기억하지 못해도 괜찮다 */ }
    setTab(key);   // 받은 샘플 목록도 그 사이트 탭을 보인다
    showSite();
  };

  // 웹은 사이트 단추를 누르면 그 사이트를 옆 창(팝업)으로 바로 연다. 누른 그 순간에 열어야 팝업 차단에 걸리지 않는다.
  panel.querySelectorAll('.sb-site').forEach((button) => button.addEventListener('click', () => {
    selectSite(button.dataset.site);
    if (!desktop) openPopup();
  }));

  // 패널에 브라우저 창을 끼워 두었으면(막힌 SampleFocus) 머리 단추는 그 브라우저에 전한다.
  const inBrowser = () => Boolean(desktop && dockedSite === site);

  byId('sb-back').addEventListener('click', () => {
    if (inBrowser()) {
      desktop.browserNav(site, 'back');
      return;
    }
    const view = webviews[site];
    if (view?.canGoBack()) view.goBack();
  });
  byId('sb-forward').addEventListener('click', () => {
    if (inBrowser()) {
      desktop.browserNav(site, 'forward');
      return;
    }
    const view = webviews[site];
    if (view?.canGoForward()) view.goForward();
  });
  byId('sb-reload').addEventListener('click', () => {
    if (inBrowser()) desktop.browserNav(site, 'reload');
    else if (usesBrowser()) {   // 브라우저로 열지 못했으면 다시 연다
      browserFailed[site] = false;
      openBrowserWindow();
    } else if (desktop && blockedSites[site]) retryInPanel();   // 브라우저 창을 열기 전에는 '패널에서 다시 시도'
    else webviews[site]?.reload();
  });
  byId('sb-home').addEventListener('click', async () => {
    if (!desktop) openPopup();
    else if (inBrowser()) {
      // 주소창이 없는 창이라 닫고 처음 화면으로 다시 연다. 그동안 단추를 막는다.
      const button = byId('sb-home');
      button.disabled = true;
      setBusy(`${SITES[site].name} 처음 화면을 여는 중…`);
      try {
        if (!(await desktop.browserNav(site, 'home'))) dockedSite = null;
      } finally {
        setBusy(null);
        button.disabled = false;
      }
    } else if (usesBrowser() || blockedSites[site]) {
      browserFailed[site] = false;
      openBrowserWindow();
    }
    else webviews[site]?.loadURL(SITES[site].home);
  });
  byId('sb-reveal').addEventListener('click', () => desktop?.reveal(null));

  /* ---------- 열고 닫기 ---------- */

  const setOpen = (open) => {
    panel.hidden = !open;
    if (!open) {
      stopPreview();
      clearInterval(scanTimer);
      fresh = new Set();
      noticed = new Set();
    }
    onToggle(open);
    showSite();
    if (open) {
      loadApp();
      startScan();
    }
  };

  /** 인스펙터의 사이트 단추: 닫혀 있으면 그 사이트로 열고, 이미 그 사이트가 열려 있으면 닫는다. */
  const openSite = (key) => {
    // 웹: 누를 때마다 패널(받은 샘플 목록)을 열어 두고 그 사이트 옆 창을 연다. 패널은 X 단추로 닫는다.
    if (!desktop) {
      selectSite(key);
      if (panel.hidden) setOpen(true);
      openPopup();
      return;
    }
    if (!panel.hidden && site === key) {
      setOpen(false);
      return;
    }
    selectSite(key);
    if (panel.hidden) setOpen(true);
  };

  byId('sb-close').addEventListener('click', () => setOpen(false));
  // 웹은 사이트를 옆 창으로만 열어 패널 머리 줄(사이트 고르기, 이동 단추)이 필요 없다. 닫기는 목록 머리로 옮긴다.
  byId('sb-list-close').hidden = Boolean(desktop);
  byId('sb-list-close').addEventListener('click', () => setOpen(false));
  document.querySelectorAll('[data-sample-site]').forEach((button) => {
    button.addEventListener('click', () => openSite(button.dataset.sampleSite));
    // PC 앱이 아니면 사이트가 새 창으로 열리므로, 누르기 전에 알 수 있게 단추 오른쪽에 새 창 아이콘을 보인다.
    if (!desktop) {
      button.removeAttribute('aria-pressed');
      button.querySelector('.ext-open').removeAttribute('hidden');   // svg에는 .hidden 속성이 없어 속성을 직접 지운다
      button.title = `${SITES[button.dataset.sampleSite].name} 사이트를 새 창으로 엽니다`;
    }
  });

  /* ---------- 목록 다루기 ---------- */

  const placeEntry = async (id) => {
    const file = await fileOf(id).catch(() => null);
    if (file) place(file);
    else toast('이 샘플을 읽지 못했습니다. 목록을 다시 확인해 주세요.');
  };

  const removeEntry = async (id) => {
    const entry = entryOf(id);
    if (!entry?.appId) return;
    const ok = await confirmAsk('샘플 지우기', '샘플 폴더에서 이 파일을 지웁니다. 이미 트랙에 놓은 클립은 그대로 남습니다.', { ok: '지우기', danger: true, items: [entry.name] });
    if (!ok) return;
    if (preview?.id === id) stopPreview();
    try {
      await desktop.remove(entry.appId);
    } catch {
      toast('지우지 못했습니다.');
      return;
    }
    appEntries = appEntries.filter((e) => e.id !== id);
    renderList();
  };

  listEl.addEventListener('dragstart', (event) => {
    const li = event.target.closest?.('.sb-item');
    if (!li) return;
    event.dataTransfer.setData(SAMPLE_TYPE, li.dataset.id);
    event.dataTransfer.effectAllowed = 'copy';
    li.classList.add('dragging');
  });
  listEl.addEventListener('dragend', (event) => event.target.closest?.('.sb-item')?.classList.remove('dragging'));

  const focusItem = (li) => {
    if (!li) return;
    listEl.querySelectorAll('.sb-item').forEach((el) => {
      el.tabIndex = el === li ? 0 : -1;
      el.setAttribute('aria-selected', String(el === li));
    });
    li.focus();
  };

  listEl.addEventListener('click', (event) => {
    const li = event.target.closest('.sb-item');
    if (!li) return;
    if (event.target.closest('.sb-play')) togglePreview(li.dataset.id, event.target.closest('.sb-play'));
    else if (event.target.closest('.sb-remove')) removeEntry(li.dataset.id);
    focusItem(li);
  });
  listEl.addEventListener('dblclick', (event) => {
    const li = event.target.closest('.sb-item');
    if (li && !event.target.closest('button')) placeEntry(li.dataset.id);
  });
  listEl.addEventListener('keydown', (event) => {
    const li = event.target.closest('.sb-item');
    if (!li) return;
    const moves = { ArrowDown: li.nextElementSibling, ArrowUp: li.previousElementSibling, Home: listEl.firstElementChild, End: listEl.lastElementChild };
    let handled = true;
    if (event.key in moves) focusItem(moves[event.key]);
    else if (event.key === 'Enter') placeEntry(li.dataset.id);
    else if (event.key === ' ') togglePreview(li.dataset.id, li.querySelector('.sb-play'));
    else if (event.key === 'Delete' || event.key === 'Backspace') removeEntry(li.dataset.id);
    else handled = false;
    // 재생(Space), 클립 지우기(Delete) 같은 전역 단축키로 넘어가지 않게 한다.
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  /* ---------- 시작 ---------- */

  // 웹에서는 사이트가 옆 창(다른 출처)이라 뒤로, 앞으로, 새로 고침을 전할 수 없다. 홈으로 가기는 옆 창을 처음 주소로 다시 연다.
  byId('sb-back').hidden = !desktop;
  byId('sb-forward').hidden = !desktop;
  byId('sb-reload').hidden = !desktop;
  byId('sb-reveal').hidden = !desktop;
  panel.classList.toggle('desktop', Boolean(desktop));
  renderFolder();
  restoreFolder().then(renderList);
  renderList();

  return {
    isOpen: () => !panel.hidden,
    toggle: () => setOpen(panel.hidden),
    fileOf,
    matchDropped,
  };
};
