// 소개 페이지와 다운로드 페이지에 쓰인 글자만 담은 작은 글꼴을 만든다.
//   npm run landing:fonts  ->  src/fonts/landing-latin.woff2, landing-korean.woff2
// 이 글꼴은 geist.css 안에 함께 들어가므로(?inline) 첫 화면을 그릴 때 이미 와 있다. 글꼴이 늦게 와서 글자 모양이 바뀌는 깜빡임이 없다.
// 한국어 글(index.html, download.html, i18n/ko.js)을 고쳤으면 다시 돌린다. 빠진 글자는 원래 글꼴로 나오지만, 그 글자만 늦게 바뀐다.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import subsetFont from 'subset-font';
import ko from '../src/js/landing/i18n/ko.js';

const OUT = 'src/fonts';
const PAGES = ['index.html', 'download.html'];
const WEIGHT = { wght: { min: 400, max: 600 } };   // landing.css가 쓰는 굵기
const FEATURES = ['calt', 'ccmp', 'clig', 'kern', 'liga', 'locl', 'mark', 'mkmk', 'rlig', 'tnum'];   // 기본으로 켜지는 것과 tabular-nums

/** 화면에 보이는 글만 남긴다. 주석과 스크립트, 태그는 뺀다. */
const visible = (html) => html.replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>|<[^>]+>/g, ' ');

const texts = [...await Promise.all(PAGES.map((file) => readFile(file, 'utf8').then(visible))), ...Object.values(ko)].join('');
const hangul = [...new Set(texts.match(/\p{Script=Hangul}/gu))].sort().join('');
// 라틴 문자는 다른 언어와 입력칸에서도 쓰므로 자판에 있는 글자를 모두 담는다.
const latin = `${String.fromCharCode(...Array.from({ length: 95 }, (_, i) => 32 + i))}\u00a0©·×–—‘’“”…`;

const FONTS = [
  ['landing-latin', 'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', latin],
  ['landing-korean', 'node_modules/pretendard/dist/public/variable/PretendardVariable.ttf', hangul],
];

await mkdir(OUT, { recursive: true });
for (const [name, source, characters] of FONTS) {
  const font = await subsetFont(await readFile(source), characters, { targetFormat: 'woff2', variationAxes: WEIGHT, keepFeatures: FEATURES });
  await writeFile(`${OUT}/${name}.woff2`, font);
  console.log(`${OUT}/${name}.woff2  글자 ${[...characters].length}개, ${(font.length / 1024).toFixed(1)}KB`);
}
