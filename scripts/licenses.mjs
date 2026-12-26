// 웹과 앱에 함께 나가는 외부 라이브러리와 글꼴의 저작권 고지를 한 파일로 모은다.
//   npm run licenses  ->  public/licenses.txt
// public에 두면 빌드할 때 그대로 복사되어 웹, Android, iOS, PC 앱에 모두 들어간다. MIT, Apache, OFL, LGPL은 배포할 때 이 고지를 함께 주라고 한다.
// 목록은 손으로 적지 않는다. 파일을 쓰지 않는 빌드를 한 번 돌려 결과에 실제로 들어간 패키지만 뽑으므로, 개발할 때만 쓰는 것은 빠진다.
// 앱에 담는 라이브러리나 글꼴을 더하거나 판을 올렸으면 다시 돌린다.

import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { EOL } from 'node:os';
import path from 'node:path';
import { build } from 'vite';

const OUT = 'public/licenses.txt';
const TEXTS = 'scripts/licenses';   // 패키지에 라이선스 글이 없을 때 넣을 표준 원문

// 빌드 결과에서 뽑을 수 없는 것: 글꼴은 CSS가 부르고, Capacitor의 앱 쪽 코드는 Android와 iOS 빌드가 넣는다.
const ALSO = [
  '@fontsource-variable/geist', '@fontsource-variable/inter', '@fontsource/space-grotesk', 'pretendard',
  '@capacitor/android', '@capacitor/ios',
];

// npm 패키지가 아니거나, 패키지 안에 따로 든 것
const BUNDLED = [
  {
    title: 'Phosphor Icons 2.1.1 (icons in the DAW and the calculator, public/img/studio-icons.svg)',
    license: 'MIT',
    notes: ['Copyright (c) 2023 Phosphor Icons, https://phosphoricons.com'],
    text: 'MIT',
  },
  {
    title: 'LAME (MP3 encoder, compiled to WebAssembly inside wasm-media-encoders)',
    license: 'LGPL-2.0-or-later',
    notes: [
      'Copyright (c) 1999-2011 The LAME Project',
      'LAME source: https://lame.sourceforge.io',
      'WebAssembly build source: https://github.com/arseneyr/wasm-media-encoders',
      'The complete source and build scripts of this app are at https://github.com/Plush777/acapella-bpm-calculator,',
      'so you can replace the encoder with a modified version and rebuild.',
    ],
    text: 'LGPL-2.0',
  },
  {
    title: 'Vite and Rolldown (small runtime helpers added by the build)',
    license: 'MIT',
    notes: [
      'Copyright (c) 2019-present, VoidZero Inc. and Vite contributors, https://vite.dev',
      'Copyright (c) 2024-present VoidZero Inc. & Contributors, https://rolldown.rs',
    ],
    text: 'MIT',
  },
  {
    title: 'AndroidX and Apache Cordova (Android and iOS apps only)',
    license: 'Apache-2.0',
    notes: [
      'Copyright The Android Open Source Project, https://developer.android.com/jetpack/androidx',
      'Copyright The Apache Software Foundation, https://cordova.apache.org',
    ],
    text: 'Apache-2.0',
  },
  {
    title: 'Electron and Chromium (desktop apps only)',
    license: 'MIT and others',
    notes: [
      'Copyright (c) Electron contributors, Copyright (c) 2013-2020 GitHub Inc.',
      'License: https://github.com/electron/electron/blob/main/LICENSE',
      'Chromium and its components: https://source.chromium.org/chromium/chromium/src/+/main:LICENSE',
      'The Windows app also ships LICENSE.electron.txt and LICENSES.chromium.html in its install folder.',
    ],
  },
];

/** 모듈 주소에서 패키지 폴더를 뽑는다. 겹쳐 깔린 것(a/node_modules/b)은 안쪽 b다. */
const packageDir = (id) => {
  const file = id.replaceAll('\\', '/').replace(/^\0/, '').split('?')[0];
  return file.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
};

/** Firebase 설정값이 없으면 빌드가 그 값을 쓰는 코드(App Check)를 잘라 내 고지에서도 빠진다. 배포할 때와 같은 목록이 나오게 빈 값을 채운다.
 *  결과를 파일로 쓰지 않으므로 이 값은 어디에도 남지 않는다. */
const fillEnv = async () => {
  const names = (await readFile('.env.example', 'utf8')).match(/^VITE_\w+(?==)/gm);
  names.forEach((name) => { process.env[name] ||= 'licenses'; });
};

/** 웹 빌드에 들어간 패키지 폴더. 웹이 앱보다 화면이 많아 앱에 드는 것도 모두 들어 있다. */
const bundledDirs = async () => {
  await fillEnv();
  const dirs = new Set();
  const collect = () => ({
    name: 'collect-packages',
    generateBundle(_, bundle) {
      Object.values(bundle)
        .flatMap((chunk) => (chunk.type === 'chunk' ? chunk.moduleIds : []))
        .forEach((id) => dirs.add(packageDir(id)));
    },
  });
  // 워커(MP3 변환)는 따로 묶이므로 거기에도 끼운다
  await build({ logLevel: 'error', build: { write: false }, plugins: [collect()], worker: { plugins: () => [collect()] } });
  dirs.delete(undefined);
  return [...dirs];
};

const tidy = (text) => text.replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trim();
const standard = async (name) => tidy(await readFile(`${TEXTS}/${name}.txt`, 'utf8'));

/** 패키지 폴더(와 dist)에 있는 라이선스와 고지 글. */
const ownText = async (dir) => {
  const found = [];
  for (const at of [dir, `${dir}/dist`]) {
    if (!existsSync(at)) continue;
    // eslint-disable-next-line no-await-in-loop
    const names = (await readdir(at)).filter((name) => /^(licen[cs]e|copying|notice)(\.(md|txt))?$/i.test(name)).sort();
    // eslint-disable-next-line no-await-in-loop
    for (const name of names) found.push(tidy(await readFile(path.join(at, name), 'utf8')));
  }
  return [...new Set(found)].join('\n\n');
};

const describe = async (dir) => {
  const info = JSON.parse(await readFile(`${dir}/package.json`, 'utf8'));
  const author = typeof info.author === 'string' ? info.author : info.author?.name;
  const link = info.homepage ?? (typeof info.repository === 'string' ? info.repository : info.repository?.url);
  const own = await ownText(dir);
  // 라이선스 글이 없는 패키지는 표준 원문을 넣는다. 원문도 없으면 고지가 빠지므로 멈춘다.
  if (!own && !existsSync(`${TEXTS}/${info.license}.txt`)) throw new Error(`${info.name}(${info.license})에 라이선스 글이 없습니다. ${TEXTS}에 원문을 넣어 주세요.`);
  return {
    title: `${info.name} ${info.version}`,
    license: info.license,
    notes: [!own && author && `Copyright ${author}`, link?.replace(/^git\+/, '')].filter(Boolean),
    text: own || await standard(info.license),
  };
};

const dirs = [...new Set([...await bundledDirs(), ...ALSO.map((name) => path.resolve('node_modules', name).replaceAll('\\', '/'))])];
const entries = [
  ...(await Promise.all(dirs.map(describe))).sort((a, b) => a.title.localeCompare(b.title, 'en')),
  ...await Promise.all(BUNDLED.map(async (entry) => ({ ...entry, text: entry.text ? await standard(entry.text) : '' }))),
];

// 같은 글은 한 번만 싣고, 그 글을 쓰는 것들을 위에 모아 적는다(Firebase 패키지는 모두 Apache-2.0 원문 하나다).
const groups = Map.groupBy(entries, (entry) => entry.text);
const LINE = '='.repeat(80);
const body = [...groups].map(([text, used]) => [
  LINE,
  ...used.map(({ title, license, notes }) => [`${title} (${license})`, ...notes.map((note) => `  ${note}`)].join('\n')),
  ...(text ? ['-'.repeat(80), text] : []),
].join('\n'));

// 글은 영어(ASCII)로 쓴다. 원문이 모두 영어이고, 글자 방식을 알리지 않는 서버에서 열어도 깨지지 않는다.
const HEAD = `.wavmix third-party notices

.wavmix itself is licensed under AGPL-3.0-only: https://github.com/Plush777/acapella-bpm-calculator
The software and fonts below are included in the website or the apps under their own licenses.
This file is generated by "npm run licenses". Do not edit it by hand.`;

await writeFile(OUT, `${[HEAD, ...body].join('\n\n')}\n`.replaceAll('\n', EOL));
console.log(`${OUT}: ${entries.length}개`);
entries.forEach(({ title, license }) => console.log(`  ${title}  ${license}`));
