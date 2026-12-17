import { rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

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

// 앱(Electron, Capacitor): 플레이그라운드만 담는다.
const APP = { playground: page('playground.html') };

/** 앱은 늘 index.html부터 연다(Capacitor는 이 파일이 없으면 멈춘다). 그래서 플레이그라운드를 그 이름으로 바꿔 둔다. */
const playgroundFirst = () => ({
  name: 'playground-first',
  async closeBundle(error) {
    if (!error) await rename(page('dist/playground.html'), page('dist/index.html'));
  },
});

// 앱용 빌드는 `vite build --mode app`(npm run build:app)이다. package.json의 앱 명령이 모두 이것을 쓴다.
export default defineConfig(({ mode }) => ({
  // 상대 경로로 빌드해서 어느 주소 아래에 올려도 동작하게 한다.
  base: './',
  plugins: mode === 'app' ? [playgroundFirst()] : [],
  build: {
    outDir: 'dist',
    rollupOptions: { input: mode === 'app' ? APP : WEB },
  },
}));
