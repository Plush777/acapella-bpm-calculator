import { rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { dawCsp } from './scripts/daw-csp-plugin.mjs';
import { djSeal } from './scripts/dj-seal-plugin.mjs';

const page = (file) => resolve(import.meta.dirname, file);

// 웹: 소개(첫 화면), 다운로드, 계산기, 플레이그라운드, 개인정보처리방침, 브랜드 가이드
const WEB = {
  main: page('index.html'),
  download: page('download.html'),
  calculator: page('calculator.html'),
  playground: page('playground.html'),
  privacy: page('privacy.html'),
  brand: page('brand.html'),
};

// 앱(Electron, Capacitor): 플레이그라운드(입구인 계산기와 DAW)만 담는다.
const APP = { calculator: page('calculator.html'), playground: page('playground.html') };

/**
 * 앱은 늘 index.html부터 연다(Capacitor는 이 파일이 없으면 멈춘다). 그래서 DAW(playground.html)를 그 이름으로 바꿔 둔다.
 * DAW는 주소에 ?daw가 없으면 계산기로 보내므로, 앱을 열면 계산기가 먼저 나온다. 계산기는 앱에서 DAW를 index.html로 부른다(features/daw.js).
 */
const playgroundFirst = () => ({
  name: 'playground-first',
  async closeBundle(error) {
    if (!error) await rename(page('dist/playground.html'), page('dist/index.html'));
  },
});

/** 소개와 다운로드 페이지의 모듈에 blocking="render"를 다시 붙인다. 빌드하면 Vite가 스크립트 태그를 새로 만들면서 이 속성을 떨어뜨린다.
 *  고른 언어로 글을 바꾼 다음에 그리려는 것이므로 언어 단추(lang-btn)가 있는 페이지에만 붙인다. 개인정보처리방침은 같은 .ld 모양이지만 한국어만 있어 붙이지 않는다. */
const keepRenderBlocking = () => ({
  name: 'keep-render-blocking',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => (html.includes('<body class="ld"') && html.includes('id="lang-btn"') ? html.replace('<script type="module"', '<script type="module" blocking="render"') : html),
  },
});

// 앱용 빌드는 `vite build --mode app`(npm run build:app)이다. package.json의 앱 명령이 모두 이것을 쓴다.
export default defineConfig(({ mode }) => ({
  // 상대 경로로 빌드해서 어느 주소 아래에 올려도 동작하게 한다.
  base: './',
  plugins: [djSeal(), dawCsp(), mode === 'app' ? playgroundFirst() : keepRenderBlocking()],
  build: {
    outDir: 'dist',
    rollupOptions: { input: mode === 'app' ? APP : WEB },
  },
}));
