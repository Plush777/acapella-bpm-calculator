// 브랜드 가이드 페이지(brand.html)에 보여 줄 로고 이미지를 만든다.
//   npm run brand:images  ->  public/img/brand/*.webp
// 원본(assets/brand의 PNG)은 1MB 가까이 되는 것도 있어 페이지에 그대로 걸기에는 무겁다.
// 그래서 둘레의 빈 곳을 잘라 내고, 화면에 보일 크기의 두 배까지만 줄여서 WebP로 바꾼다.
// assets/brand에 새 에디션 PNG를 넣거나 원본을 바꿨으면 이 스크립트를 다시 돌린다.

import { mkdir, readdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { trim } from './logo.mjs';

const SRC = 'assets/brand';
const OUT = 'public/img/brand';

// 파일 이름 앞말별 최대 크기(긴 쪽, 픽셀). 페이지에서 심볼은 280px, 풀 로고는 640px 안팎으로 보인다.
const MAX = {
  'logo-only-': 560,
  'service-logo-': 1280,
};

await mkdir(OUT, { recursive: true });

const files = (await readdir(SRC)).filter((f) => f.endsWith('.png')).sort();
let count = 0;
for (const file of files) {
  const prefix = Object.keys(MAX).find((p) => file.startsWith(p));
  // og-image.png처럼 로고가 아닌 그림은 건너뛴다(링크 미리보기용으로 public에 따로 복사해 둔다).
  if (!prefix) continue;
  const { data } = await trim(`${SRC}/${file}`);
  const out = `${OUT}/${file.replace(/\.png$/, '.webp')}`;
  const { data: webp, info } = await sharp(data)
    .resize(MAX[prefix], MAX[prefix], { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90, alphaQuality: 90, effort: 6 })
    .toBuffer({ resolveWithObject: true });
  await writeFile(out, webp);
  console.log(`${out}  ${info.width} x ${info.height}  ${(webp.length / 1024).toFixed(0)}KB`);
  count++;
}
console.log(`브랜드 이미지 ${count}개를 만들었습니다.`);
