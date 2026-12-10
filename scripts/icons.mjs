// 앱 아이콘, 시작 화면, 화면 안 로고, 웹 파비콘을 만든다. 원본은 assets/logo.png다(scripts/logo.mjs).
//   npm run icons  ->  assets/*.png, electron/build/icon.png, public/img/logo.png,
//                      public/favicon.ico 등 파비콘을 만들고 안드로이드와 iOS 아이콘까지 생성한다.

import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { fullTile, roundTile, TILE_BG } from './logo.mjs';

const LIGHT_BG = '#ffffff';
const DARK_BG = '#131416';

/** 바탕(색 또는 투명) 가운데에 둥근 로고를 얹은 정사각형. */
const centered = async (size, logoSize, background = { r: 0, g: 0, b: 0, alpha: 0 }) => sharp({
  create: { width: size, height: size, channels: 4, background },
}).composite([{ input: await roundTile(logoSize), gravity: 'center' }]);

/** 여러 크기의 PNG를 한 .ico 파일로 묶는다. 요즘 브라우저와 Windows는 PNG가 든 .ico를 읽는다. */
const ico = (pngs) => {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);      // 예약
  header.writeUInt16LE(1, 2);      // 1 = 아이콘
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const entries = pngs.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);   // 너비(256은 0으로 적는다)
    e.writeUInt8(size >= 256 ? 0 : size, 1);   // 높이
    e.writeUInt16LE(1, 4);                     // 색 평면
    e.writeUInt16LE(32, 6);                    // 색 깊이
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
};

await mkdir('assets', { recursive: true });
await mkdir('electron/build', { recursive: true });
await mkdir('public/img', { recursive: true });

const images = [
  // iOS, 안드로이드 기본 아이콘: 꽉 찬 로고 (모서리는 운영체제가 둥글게 자른다)
  ['assets/icon-only.png', await fullTile(1024)],
  // 안드로이드 적응형 아이콘: 앞면(로고)은 가운데 안전 영역(지름의 66%) 안에 둔다.
  ['assets/icon-foreground.png', await centered(1024, 600)],
  ['assets/icon-background.png', sharp({ create: { width: 1024, height: 1024, channels: 4, background: TILE_BG } })],
  // 시작 화면
  ['assets/splash.png', await centered(2732, 560, LIGHT_BG)],
  ['assets/splash-dark.png', await centered(2732, 560, DARK_BG)],
  // PC 앱 아이콘: 바깥이 투명한 둥근 사각형
  ['electron/build/icon.png', await centered(1024, 880)],
  // 화면 안 로고(계산기 머리, 플레이그라운드 메뉴 줄). 고해상도 화면에서도 또렷하게 크게 만들어 줄여 쓴다.
  ['public/img/logo.png', sharp(await roundTile(128))],
  // 웹 파비콘. 브라우저 탭과 홈 화면에 쓴다. 아이폰 홈 화면은 투명한 곳을 검게 칠하므로 꽉 찬 로고를 쓴다.
  ['public/favicon-16x16.png', sharp(await roundTile(16))],
  ['public/favicon-32x32.png', sharp(await roundTile(32))],
  ['public/apple-touch-icon.png', await fullTile(180)],
  ['public/android-chrome-192x192.png', sharp(await roundTile(192))],
  ['public/android-chrome-512x512.png', sharp(await roundTile(512))],
];

await Promise.all(images.map(([file, image]) => image.png().toFile(file)));

const icoSizes = [16, 32, 48];
await writeFile('public/favicon.ico', ico(await Promise.all(icoSizes.map(async (size) => ({ size, data: await roundTile(size) })))));

[...images.map(([file]) => file), 'public/favicon.ico'].forEach((file) => console.log(`만듦: ${file}`));
