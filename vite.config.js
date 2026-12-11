import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // 상대 경로로 빌드해서 어느 주소 아래에 올려도 동작하게 한다.
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      // 계산기 화면, 플레이그라운드, 개인정보처리방침, 브랜드 가이드 페이지
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        playground: resolve(import.meta.dirname, 'playground.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
        brand: resolve(import.meta.dirname, 'brand.html'),
      },
    },
  },
});
