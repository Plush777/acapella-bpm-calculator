// DJ 효과음(src/audio/dj)이 없으면 비공개 저장소에서 받아 온다. npm run build와 build:app 앞에 저절로 돈다(package.json의 prebuild).
//   npm run dj:fetch  ->  src/audio/dj/<패드>/<소리>.mp3
// 효과음은 받은 샘플이라 이 공개 저장소에 두지 않는다. Render는 이 저장소만 받아 빌드하므로 여기서 채운다.
// 비공개 저장소에는 <패드>/<소리>.mp3가 맨 위에 있고, 그 저장소를 읽기만 하는 토큰을 DJ_SOUNDS_TOKEN 환경 변수로 준다.
// 토큰은 비밀 값이다. 이름에 VITE_를 붙이면 브라우저에 실리므로 붙이지 않는다.

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DJ_PEAKS } from '../src/js/playground/dj-peaks.js';

const REPO = 'Plush777/wavmix-dj-sounds';
const OUT = 'src/audio/dj';
const AT_ONCE = 8;        // 한꺼번에 받는 파일 수
const TIMEOUT = 30_000;   // 파일 하나를 기다리는 시간(ms)

const WHY = {
  401: '토큰이 틀렸거나 기한이 지났습니다.',
  403: '토큰에 Contents 읽기 권한이 없거나 요청이 너무 많습니다.',
  404: '파일이 없거나, 토큰이 이 저장소를 볼 수 없습니다.',
};

const fileOf = (sound) => path.join(OUT, `${sound}.mp3`);
const isMp3 = (bytes) => bytes.subarray(0, 3).toString('latin1') === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);

const download = async (sound, token) => {
  const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${sound}.mp3`, {
    headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`${sound}.mp3을 받지 못했습니다 (${response.status}). ${WHY[response.status] ?? ''}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!isMp3(bytes)) throw new Error(`${sound}.mp3이 MP3 파일이 아닙니다.`);
  return bytes;
};

const run = async () => {
  // 이미 있는 파일은 건드리지 않는다. 새로 만들어 아직 올리지 않은 소리를 덮어쓰면 안 된다.
  const missing = Object.keys(DJ_PEAKS).filter((sound) => !existsSync(fileOf(sound)));
  if (!missing.length) return;

  const token = process.env.DJ_SOUNDS_TOKEN?.trim();
  if (!token) {
    const text = `DJ 효과음 ${missing.length}개가 없고 DJ_SOUNDS_TOKEN도 없습니다. docs/playground.md의 'DJ FX 종류 설정'을 봐 주세요.`;
    // Render에서는 멈춘다. 소리 없는 사이트가 말없이 배포되지 않고, 앞서 배포한 것이 그대로 남는다.
    if (process.env.RENDER) throw new Error(text);
    console.warn(`${text} 이대로 빌드하면 DJ 패드의 기본 소리가 나지 않습니다.`);
    return;
  }

  // 다 받은 뒤에 한꺼번에 쓴다. 하나라도 받지 못하면 아무것도 남기지 않는다.
  const files = [];
  for (let i = 0; i < missing.length; i += AT_ONCE) {
    const part = missing.slice(i, i + AT_ONCE);
    files.push(...await Promise.all(part.map(async (sound) => [fileOf(sound), await download(sound, token)])));
  }
  for (const [file, bytes] of files) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  console.log(`DJ 효과음 ${files.length}개를 ${REPO}에서 받았습니다.`);
};

try {
  await run();
} catch (error) {
  console.error(`DJ 효과음을 준비하지 못했습니다. ${error.message}`);
  process.exitCode = 1;
}
