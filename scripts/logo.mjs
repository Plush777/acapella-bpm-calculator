// 로고 원본(assets/logo.png)에서 아이콘용 이미지를 잘라 낸다. icons.mjs와 store-graphics.mjs가 함께 쓴다.
// 원본은 512 x 512이고, 어두운 바탕 가운데에 둥근 사각형 로고가 있다.

import sharp from 'sharp';

export const SOURCE = 'assets/logo.png';

// 원본에서 둥근 사각형이 차지하는 자리(512 기준). 바깥의 어두운 바탕과 그림자는 뺀다.
const TILE = { left: 68, top: 68, size: 376, radius: 82 };

/** 둥근 사각형을 꽉 찬 정사각형으로 자른다. 모서리는 운영체제나 스토어가 둥글게 자르는 곳에 쓴다. */
export const fullTile = (size) => sharp(SOURCE)
  .extract({ left: TILE.left, top: TILE.top, width: TILE.size, height: TILE.size })
  .resize(size, size, { kernel: 'lanczos3' });

/** 둥근 사각형만 남기고 바깥은 투명하게 한 로고(PNG 버퍼). */
export const roundTile = async (size) => {
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TILE.size}" height="${TILE.size}">
    <rect width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" fill="#fff"/></svg>`);
  const cut = await sharp(SOURCE)
    .extract({ left: TILE.left, top: TILE.top, width: TILE.size, height: TILE.size })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
  return sharp(cut).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();
};
