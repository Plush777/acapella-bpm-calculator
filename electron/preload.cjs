// 웹 화면에 PC 앱 기능을 조금만 열어 준다. 창과 파일(pgApp, main.cjs), 샘플 브라우저(pgSamples, samples.cjs)다.
// 화면 쪽에서는 window.pgSamples가 있으면 PC 앱으로 보고 패널 안에 사이트를 띄운다.

const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

// 창 닫기: 저장하지 않은 프로젝트가 있어 닫기가 막히면 알려 주고(onCloseRequest), 물은 뒤 닫는다(close).
// 파일 내보내기: 저장 창에서 저장했는지 취소했는지 알려 준다(onDownloadDone).
// 버전 번호(version): 도움말 메뉴의 '새 버전 확인'에 보인다. 창을 만들 때 main.cjs가 넘긴다.
contextBridge.exposeInMainWorld('pgApp', {
  version: process.argv.find((arg) => arg.startsWith('--pg-version='))?.split('=')[1] || '',
  onCloseRequest: listen('app:close-request'),
  close: () => ipcRenderer.send('app:close'),
  onDownloadDone: listen('app:download-done'),
});

contextBridge.exposeInMainWorld('pgSamples', {
  list: () => ipcRenderer.invoke('samples:list'),
  read: (id) => ipcRenderer.invoke('samples:read', id),
  remove: (id) => ipcRenderer.invoke('samples:remove', id),
  reveal: (id) => ipcRenderer.invoke('samples:reveal', id),
  signOut: (site) => ipcRenderer.invoke('samples:sign-out', site),
  browser: () => ipcRenderer.invoke('samples:browser'),
  openBrowser: (site, bounds) => ipcRenderer.invoke('samples:open-browser', site, bounds),
  onStatus: listen('samples:status'),
  dock: (visible, bounds) => ipcRenderer.send('samples:dock', { visible, bounds }),
  onDockClosed: listen('samples:dock-closed'),
  focusApp: () => ipcRenderer.send('samples:focus-app'),
  browserNav: (site, action) => ipcRenderer.invoke('samples:browser-nav', site, action),
  onAdded: listen('samples:added'),
  onProgress: listen('samples:progress'),
});
