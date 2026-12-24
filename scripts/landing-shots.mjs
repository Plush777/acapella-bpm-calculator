// 소개 페이지(index.html)에 넣을 작은 그림을 만든다.
//   npm run landing:images  ->  src/img/landing/wave-vocal.svg, wave-beat.svg, logo.webp
// 들어 보기 구역의 파형 그림 둘은 합성한 소리(sounds.js)에서 그린다. 소리를 바꿨으면 이 스크립트를 다시 돌린다.
// 플레이그라운드 화면(작동 방식, 강점 구역의 폰 화면과 DJ 타임라인)은 그림이 아니라 영상이다. landing-video.mjs가 찍는다.

import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { BEATS, peaksOf, renderBeat, renderVocal } from '../src/js/landing/sounds.js';

const OUT = 'src/img/landing';
const BEAT_BPM = 67;

/* ---------- 파형 그림 ---------- */

/** 위아래로 대칭인 파형 하나. 가로로 늘여도 되도록 비율을 지키지 않는 SVG로 만든다. */
const waveSvg = (samples, color) => {
  const count = 420;
  const peaks = peaksOf(samples, count);
  const top = Math.max(...peaks);
  const y = (v) => Math.max(0.6, (v / top) * 46);
  const point = (i, side) => `${i} ${(50 + side * y(peaks[i])).toFixed(1)}`;
  const upper = peaks.map((_, i) => point(i, -1)).join('L');
  const lower = peaks.map((_, i) => point(count - 1 - i, 1)).join('L');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${count - 1} 100" preserveAspectRatio="none"><path fill="${color}" d="M${upper}L${lower}Z"/></svg>\n`;
};

/* ---------- 만들기 ---------- */

await mkdir(OUT, { recursive: true });

await writeFile(`${OUT}/wave-vocal.svg`, waveSvg(renderVocal(60 / BEAT_BPM, 24000), '#ff6166'));
await writeFile(`${OUT}/wave-beat.svg`, waveSvg(renderBeat(60 / BEAT_BPM, 24000), '#52a8ff'));
console.log(`파형 그림 2개 (${BEATS}박)`);

// 머리와 바닥에 쓰는 작은 풀 로고. 브랜드 가이드 페이지 그림(1280px)은 여기에 쓰기에 크다.
await sharp('public/img/brand/service-logo-default.webp').resize({ width: 400 }).webp({ quality: 92 }).toFile(`${OUT}/logo.webp`);
console.log(`${OUT}/logo.webp`);

// 외부 샘플 구역의 Splice, Sample Focus 로고(splice.svg, samplefocus.webp)는 이 스크립트로 만들지 않는다.
