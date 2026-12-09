// 앱 아이콘, 시작 화면, 화면 안 로고 이미지를 만든다. 원본은 assets/logo.png다(scripts/logo.mjs).
//   npm run icons  ->  assets/*.png, electron/build/icon.png, public/img/logo.png 를 만들고
//                      안드로이드와 iOS 아이콘까지 생성한다.
// 웹 파비콘(public/favicon.ico 등)은 favicon.io에서 받은 파일을 그대로 쓴다.

import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { fullTile, roundTile } from './logo.mjs';

const LIGHT_BG = '#ffffff';
const DARK_BG = '#131416';
const ICON_BG = '#2a2e33';   // 안드로이드 적응형 아이콘의 뒷면. 원본 로고 바깥 바탕의 가운데 색이다.

/** 바탕(색 또는 투명) 가운데에 둥근 로고를 얹은 정사각형. */
const centered = async (size, logoSize, background = { r: 0, g: 0, b: 0, alpha: 0 }) => sharp({
  create: { width: size, height: size, channels: 4, background },
}).composite([{ input: await roundTile(logoSize), gravity: 'center' }]);

await mkdir('assets', { recursive: true });
await mkdir('electron/build', { recursive: true });
await mkdir('public/img', { recursive: true });

const images = [
  // iOS, 안드로이드 기본 아이콘: 꽉 찬 로고 (모서리는 운영체제가 둥글게 자른다)
  ['assets/icon-only.png', fullTile(1024)],
  // 안드로이드 적응형 아이콘: 앞면(로고)은 가운데 안전 영역(지름의 66%) 안에 둔다.
  ['assets/icon-foreground.png', await centered(1024, 600)],
  ['assets/icon-background.png', sharp({ create: { width: 1024, height: 1024, channels: 4, background: ICON_BG } })],
  // 시작 화면
  ['assets/splash.png', await centered(2732, 560, LIGHT_BG)],
  ['assets/splash-dark.png', await centered(2732, 560, DARK_BG)],
  // PC 앱 아이콘: 바깥이 투명한 둥근 사각형
  ['electron/build/icon.png', await centered(1024, 880)],
  // 화면 안 로고(계산기 머리, 플레이그라운드 메뉴 줄). 고해상도 화면에서도 또렷하게 크게 만들어 줄여 쓴다.
  ['public/img/logo.png', sharp(await roundTile(128))],
];

await Promise.all(images.map(([file, image]) => image.png().toFile(file)));

images.forEach(([file]) => console.log(`만듦: ${file}`));
