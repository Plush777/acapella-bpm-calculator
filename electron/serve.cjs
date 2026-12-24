// 빌드된 웹 화면(dist)을 앱 전용 주소(app://)로 내보낸다.
// 파일을 직접 열면(file://) ES 모듈이 막히기 때문이다. PC 앱과 스토어 스크린샷 스크립트가 함께 쓴다.

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, net, protocol } = require('electron');

const SCHEME = 'app';
// 앱용 빌드(vite build --mode app)의 index.html은 플레이그라운드다.
const ENTRY = `${SCHEME}://local/index.html`;

// 개발 중에는 ../dist, 설치된 앱에서는 앱 안에 복사된 web 폴더를 쓴다.
const webRoot = app.isPackaged
  ? path.join(__dirname, 'web')
  : path.join(__dirname, '..', 'dist');

/** app:// 주소를 쓸 수 있게 등록한다. app 이 준비되기 전에 불러야 한다. */
const registerScheme = () =>
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);

/** app://local/경로 를 web 폴더 안의 파일로 바꾼다. 폴더 밖으로 나가는 경로는 막는다. */
const serveFile = (request) => {
  const { pathname } = new URL(request.url);
  const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const file = path.normalize(path.join(webRoot, relative));
  if (!file.startsWith(webRoot)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
};

/** 주어진 세션(기본은 앱 기본 세션)에서 app:// 요청을 처리한다. app 이 준비된 뒤에 부른다. */
const handleScheme = (targetProtocol = protocol) => targetProtocol.handle(SCHEME, serveFile);

module.exports = { SCHEME, ENTRY, registerScheme, handleScheme };
