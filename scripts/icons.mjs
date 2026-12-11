// 앱 아이콘, 시작 화면, 화면 안 로고, 웹 파비콘을 만든다. 원본은 웨이브폼 심볼(scripts/logo.mjs의 SOURCE)이다.
//   npm run icons  ->  assets/*.png, electron/build/icon.png, electron/build/icon-mac.png, public/img/logo.png,
//                      public/favicon.ico 등 파비콘을 만들고 안드로이드와 iOS 아이콘까지 생성한다.
// 심볼은 바탕이 투명한 PNG다. 바탕을 투명하게 둘 수 있는 곳(웹, 화면 안 로고, 시작 화면, Windows 앱)은 심볼만 쓰고,
// 바탕이 있어야 하는 곳(iOS, 안드로이드, 아이폰 홈 화면, 맥 앱)에만 Obsidian Navy 바탕(TILE_BG)을 깐다.

import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { fullTile, macTile, mark, TILE_BG, TILE_FILL } from './logo.mjs';

const LIGHT_BG = '#ffffff';
const DARK_BG = '#131416';

/** 바탕색 가운데에 파형(너비 glyphSize)을 얹은 정사각형. */
const centered = async (size, glyphSize, background) => sharp({
  create: { width: size, height: size, channels: 4, background },
}).composite([{ input: await mark(glyphSize), gravity: 'center' }]);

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
  // iOS, 안드로이드 기본 아이콘: 남색 바탕을 꽉 채운 정사각형 (모서리는 운영체제가 둥글게 자른다)
  ['assets/icon-only.png', await fullTile(1024)],
  // 안드로이드 적응형 아이콘: 앞면(파형)과 뒷면(남색). 둘을 겹치면 icon-only.png와 같다.
  // 앞면의 파형은 운영체제가 동그랗게 잘라도 남는 가운데 안전 영역 안에 들어간다.
  ['assets/icon-foreground.png', sharp(await mark(1024, TILE_FILL))],
  ['assets/icon-background.png', sharp({ create: { width: 1024, height: 1024, channels: 4, background: TILE_BG } })],
  // 시작 화면: 흰 바탕과 어두운 바탕 가운데에 파형
  ['assets/splash.png', await centered(2732, 600, LIGHT_BG)],
  ['assets/splash-dark.png', await centered(2732, 600, DARK_BG)],
  // PC 앱 아이콘. Windows는 바탕 없이 파형만 쓰고, 맥은 둥근 사각형 남색 바탕에 얹는다(electron/package.json의 mac.icon).
  ['electron/build/icon.png', sharp(await mark(1024, 0.9))],
  ['electron/build/icon-mac.png', sharp(await macTile(1024))],
  // 화면 안 로고(계산기 머리, 플레이그라운드 메뉴 줄). 고해상도 화면에서도 또렷하게 크게 만들어 줄여 쓴다.
  ['public/img/logo.png', sharp(await mark(128))],
  // 웹 파비콘. 브라우저 탭에는 작게 보이므로 파형을 꽉 채운다. 아이폰 홈 화면은 투명한 곳을 검게 칠하므로 남색 바탕을 깐다.
  ['public/favicon-16x16.png', sharp(await mark(16))],
  ['public/favicon-32x32.png', sharp(await mark(32))],
  ['public/apple-touch-icon.png', await fullTile(180)],
  // 웹 앱으로 설치할 때 쓰는 아이콘(site.webmanifest). PC 앱 아이콘처럼 둘레를 조금 띄운다.
  ['public/android-chrome-192x192.png', sharp(await mark(192, 0.9))],
  ['public/android-chrome-512x512.png', sharp(await mark(512, 0.9))],
];

await Promise.all(images.map(([file, image]) => image.png().toFile(file)));

const icoSizes = [16, 32, 48];
await writeFile('public/favicon.ico', ico(await Promise.all(icoSizes.map(async (size) => ({ size, data: await mark(size) })))));

[...images.map(([file]) => file), 'public/favicon.ico'].forEach((file) => console.log(`만듦: ${file}`));
