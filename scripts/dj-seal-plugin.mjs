// DJ 패드 효과음(src/audio/dj)을 암호화해 내보내는 Vite 플러그인. vite.config.js가 쓰고, 푸는 쪽은 src/js/playground/dj-sounds.js다.
//   import url from '…/horn/classic.mp3?sealed'  ->  암호화한 파일의 주소. 빌드하면 assets/sound-<해시>.bin이다.
//   import key from 'virtual:dj-key'             ->  푸는 열쇠(base64)
// 열쇠는 소리 파일의 내용에서 만든다. 공개 저장소에 열쇠를 적지 않아도 되고, 소리가 그대로면 다시 빌드해도 파일 이름이 같아 브라우저가 다시 받지 않는다.

import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { seal } from '../src/js/playground/dj-seal.js';

const SOUNDS = resolve(import.meta.dirname, '../src/audio/dj');
const SEALED = /[\\/]([\w-]+[\\/][\w-]+)\.mp3\?sealed$/;
const KEY = 'virtual:dj-key';
const DEV = '/@dj-sound/';   // 개발 서버에서 암호화한 소리를 받는 주소

const sha256 = (...parts) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest();
const read = (sound) => readFileSync(resolve(SOUNDS, `${sound}.mp3`));

export const djSeal = () => {
  let key;
  let dev = false;

  const sealed = (sound) => {
    const bytes = read(sound);
    return seal(bytes, key, sha256(bytes).subarray(0, 12));   // 논스도 내용에서 만들어, 소리가 다르면 논스도 다르다.
  };

  return {
    name: 'dj-seal',
    enforce: 'pre',   // Vite가 mp3를 그대로 내보내기 전에 먼저 받는다.
    configResolved({ command }) {
      dev = command === 'serve';
      const files = globSync('*/*.mp3', { cwd: SOUNDS }).sort();
      key = sha256('dj-key', ...files.map((file) => sha256(readFileSync(resolve(SOUNDS, file)))));
    },
    configureServer({ middlewares }) {
      middlewares.use(DEV, (request, response, next) => {
        const sound = /^\/([\w-]+\/[\w-]+)$/.exec(request.url)?.[1];
        if (!sound) return next();
        try {
          const body = sealed(sound);
          response.setHeader('Content-Type', 'application/octet-stream');
          return response.end(body);
        } catch {
          response.statusCode = 404;
          return response.end();
        }
      });
    },
    resolveId: (id) => (id === KEY ? `\0${KEY}` : null),
    load(id) {
      if (id === `\0${KEY}`) return `export default '${key.toString('base64')}';`;
      const sound = SEALED.exec(id)?.[1].replace('\\', '/');
      if (!sound) return null;
      if (dev) return `export default '${DEV}${sound}';`;
      const file = this.emitFile({ type: 'asset', name: 'sound.bin', source: sealed(sound) });
      return `export default import.meta.ROLLUP_FILE_URL_${file};`;
    },
  };
};
