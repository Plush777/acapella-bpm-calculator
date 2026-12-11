// 웨이브폼 심볼(.wavmix 로고)로 아이콘용 이미지를 만든다. icons.mjs, store-graphics.mjs, brand-images.mjs가 함께 쓴다.
// 심볼은 1024 x 1024이고, 투명한 바탕에 파형만 있다. 둥근 사각형 같은 바탕은 없다.
// 그림이 놓인 자리는 투명도를 읽어 찾는다. 그래서 산타 모자를 얹은 크리스마스 에디션처럼 차지하는 자리가 다른 그림을 넣어도 맞춰 자른다.

import sharp from 'sharp';

// 아이콘 원본. 다른 에디션으로 아이콘을 만들려면 이 경로를 바꾼다(예: logo-only-xmas.png).
// assets 폴더 바로 아래(assets/logo.png)에 두지 않는다. 거기 있으면 capacitor-assets가 그 파일로도
// 안드로이드와 iOS 아이콘을 한 벌 더 만들었다가 icon-only.png로 만든 것으로 다시 덮어써서, 시간만 두 배로 든다.
export const SOURCE = 'assets/brand/logo-only-default.png';

// 바탕을 투명하게 둘 수 없는 아이콘(iOS, 안드로이드, 맥, 스토어)에 까는 브랜드 바탕색 Obsidian Navy.
export const TILE_BG = '#16192b';

// 남색 바탕 아이콘에서 파형이 차지하는 너비(한 변에 대한 비율). 운영체제가 둥글게 자르는 모서리에 닿지 않는다.
export const TILE_FILL = 0.72;

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** 투명한 바탕의 그림 파일을 읽어 바깥의 얼룩을 지우고, 그림이 있는 자리만 잘라 낸다(PNG 버퍼와 크기). */
export const trim = async (file) => {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const a = (y * info.width + x) * 4 + 3;
      // 얼룩 지우기: 바깥에 흩어진 눈에 안 보이는 점(불투명도 8 미만)은 완전히 투명하게 하고, 자리를 잴 때도 뺀다.
      if (data[a] < 8) { data[a] = 0; continue; }
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return sharp(data, { raw: info })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .png()
    .toBuffer({ resolveWithObject: true });
};

// 원본은 한 번만 읽는다.
let glyph;

/** 투명한 정사각형(한 변 size) 가운데에 파형을 놓은 PNG 버퍼. 파형의 긴 쪽이 한 변의 fill만큼 된다. */
export const mark = async (size, fill = 1) => {
  const { data, info } = await (glyph ??= trim(SOURCE));
  const scale = (size * fill) / Math.max(info.width, info.height);
  const width = Math.max(1, Math.round(info.width * scale));
  const height = Math.max(1, Math.round(info.height * scale));
  const resized = await sharp(data).resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: CLEAR } })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();
};

/** 남색 바탕을 꽉 채운 정사각형 아이콘(sharp). 모서리는 운영체제나 스토어가 둥글게 자르는 곳에 쓴다. */
export const fullTile = async (size) => sharp(await mark(size, TILE_FILL)).flatten({ background: TILE_BG });

/**
 * 맥 앱 아이콘(PNG 버퍼). 맥은 앱 아이콘을 둥근 사각형으로 맞추라고 하고, 맞지 않는 아이콘은 회색 틀에 넣어 보여 준다.
 * 그래서 Apple 규격대로 한 변의 824/1024 크기 둥근 사각형에 남색을 깔고 파형을 얹는다. 둘레는 투명하다.
 */
export const macTile = async (size) => {
  const body = Math.round((size * 824) / 1024);
  const plate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${body}" height="${body}">
    <rect width="${body}" height="${body}" rx="${Math.round(body * 0.225)}" fill="${TILE_BG}"/></svg>`);
  return sharp({ create: { width: size, height: size, channels: 4, background: CLEAR } })
    .composite([
      { input: plate, gravity: 'center' },
      { input: await mark(body, TILE_FILL), gravity: 'center' },
    ])
    .png()
    .toBuffer();
};
