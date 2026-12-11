// 플레이스토어용 앱 아이콘(512 x 512)과 그래픽 이미지(1024 x 500)를 만든다.
//   npm run store:graphics

import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { fullTile, mark, TILE_BG } from './logo.mjs';

// 바탕은 브랜드 가이드대로 Obsidian Navy(TILE_BG)에 Electric Cyan과 Neon Magenta 빛을 은은하게 비춘다.
const CYAN = '#22d3ee';
const MAGENTA = '#d946ef';
const PINK = '#ffc2cb';

/** 앱의 박자 비교 그래프를 닮은 세 줄. 위는 어긋나는 원본, 가운데는 반주, 아래는 맞춘 아카펠라. */
const beatLanes = ({ left, right, top }) => {
  const bars = 8;
  const step = (right - left) / bars;
  const rawStep = step * (67 / 73);
  const laneHeight = 40;
  const gap = 34;
  const rows = [top, top + laneHeight + gap, top + (laneHeight + gap) * 2];

  const lane = (y) => `<rect x="${left}" y="${y}" width="${right - left}" height="${laneHeight}" rx="6" fill="#ffffff" fill-opacity="0.14"/>`;
  const tick = (x, y, color) => `<line x1="${x}" x2="${x}" y1="${y}" y2="${y + laneHeight}" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`;
  const link = (x1, x2, y1, y2) => `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="#ffffff" stroke-opacity="0.45" stroke-width="2"/>`;

  const marks = Array.from({ length: bars + 1 }, (_, i) => {
    const xi = left + step * i;
    const xr = left + rawStep * i;
    return [
      tick(xr, rows[0], PINK),
      tick(xi, rows[1], '#ffffff'),
      tick(xi, rows[2], PINK),
      link(xr, xi, rows[0] + laneHeight + 4, rows[1] - 4),
      link(xi, xi, rows[1] + laneHeight + 4, rows[2] - 4),
    ].join('');
  });

  return rows.map(lane).join('') + marks.join('');
};

const featureGraphic = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
    <defs>
      <radialGradient id="cyan" cx="196" cy="250" r="380" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="${CYAN}" stop-opacity="0.16"/>
        <stop offset="1" stop-color="${CYAN}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="magenta" cx="920" cy="60" r="460" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="${MAGENTA}" stop-opacity="0.14"/>
        <stop offset="1" stop-color="${MAGENTA}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1024" height="500" fill="${TILE_BG}"/>
    <rect width="1024" height="500" fill="url(#cyan)"/>
    <rect width="1024" height="500" fill="url(#magenta)"/>
    ${beatLanes({ left: 380, right: 928, top: 139 })}
  </svg>`;

await mkdir('store', { recursive: true });
// 왼쪽에 로고(파형)를 얹는다. 가운데가 (196, 250)이다.
await sharp(Buffer.from(featureGraphic))
  .composite([{ input: await mark(232), left: 80, top: 134 }])
  .png()
  .toFile('store/feature-graphic.png');
// 스토어 아이콘은 꽉 찬 정사각형으로 올린다. 모서리는 Google Play가 둥글게 자른다.
(await fullTile(512)).png().toFile('store/icon-512.png');
console.log('만듦: store/feature-graphic.png (1024 x 500)');
console.log('만듦: store/icon-512.png (512 x 512)');
