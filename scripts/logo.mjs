// 로고 원본(assets/logo.png)에서 아이콘용 이미지를 잘라 낸다. icons.mjs와 store-graphics.mjs가 함께 쓴다.
// 원본은 1024 x 1024이고, 투명한 바탕 가운데에 둥근 사각형 로고가 있다.
// 바깥 투명한 곳에는 눈에 안 보이는 얼룩(불투명도 3 이하)이 흩어져 있어서 자를 때 지운다.

import sharp from 'sharp';

export const SOURCE = 'assets/logo.png';

// 원본에서 둥근 사각형이 차지하는 자리(1024 기준). 가장자리의 부드러운 경계까지 넣는다.
const TILE = { left: 98, top: 98, size: 828 };

// 로고 바탕의 어두운 남보라색. 둥근 모서리 바깥을 채우거나 안드로이드 아이콘 뒷면에 쓴다.
export const TILE_BG = '#232238';

/** 둥근 사각형만 남기고 바깥은 투명하게 한 로고(PNG 버퍼). 모서리 모양은 원본의 투명도를 그대로 쓴다. */
export const roundTile = async (size) => {
  const { data, info } = await sharp(SOURCE)
    .extract({ left: TILE.left, top: TILE.top, width: TILE.size, height: TILE.size })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // 얼룩 지우기: 거의 투명한 점은 완전히 투명하게 한다.
  for (let i = 3; i < data.length; i += 4) if (data[i] < 8) data[i] = 0;
  return sharp(data, { raw: info }).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();
};

/** 둥근 모서리 바깥을 로고 바탕색으로 채운 꽉 찬 정사각형. 모서리는 운영체제나 스토어가 둥글게 자르는 곳에 쓴다. */
export const fullTile = async (size) => sharp(await roundTile(size)).flatten({ background: TILE_BG });
