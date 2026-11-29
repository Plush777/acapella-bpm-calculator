// 플레이스토어용 앱 아이콘(512 x 512)과 그래픽 이미지(1024 x 500)를 만든다.
//   npm run store:graphics

import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const BLUE = '#256ef4';
const NAVY = '#0b50d0';
const PINK = '#ffc2cb';

/** 24x24 기준의 음표. img/icons.svg 의 music 아이콘과 같은 선이다. */
const note = (x, y, size, color) => `
  <g transform="translate(${x} ${y}) scale(${size / 24})"
     fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 17.5V5.5l10-2v12"/>
    <circle cx="6.5" cy="17.5" r="2.5"/>
    <circle cx="16.5" cy="15.5" r="2.5"/>
  </g>`;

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
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${BLUE}"/>
        <stop offset="1" stop-color="${NAVY}"/>
      </linearGradient>
    </defs>
    <rect width="1024" height="500" fill="url(#bg)"/>
    <rect x="96" y="150" width="200" height="200" rx="44" fill="#ffffff"/>
    ${note(126, 180, 140, BLUE)}
    ${beatLanes({ left: 380, right: 928, top: 139 })}
  </svg>`;

const icon = `
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" fill="${BLUE}"/>
    ${note(116, 116, 280, '#ffffff')}
  </svg>`;

await mkdir('store', { recursive: true });
await sharp(Buffer.from(featureGraphic)).png().toFile('store/feature-graphic.png');
await sharp(Buffer.from(icon)).png().toFile('store/icon-512.png');
console.log('만듦: store/feature-graphic.png (1024 x 500)');
console.log('만듦: store/icon-512.png (512 x 512)');
