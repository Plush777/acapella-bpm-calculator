// DJ 효과음 패드의 기본 소리. 패드마다 네 가지(Vox는 다섯 가지)가 있고, 'DJ FX 종류 설정' 창(dj-kinds.js)에서 하나를 고른다.
// 파일(src/audio/dj)은 scripts/dj-sounds.mjs가 만든다. 모두 가장 큰 소리를 -6dB에 맞춰 두었고,
// 귀에 들리는 크기는 낼 때 맞춘다(loudness.js의 padGain).
// 고르는 창에 그리는 파형(dj-peaks.js)은 scripts/dj-peaks.mjs가 그 파일에서 만든다.
// Network 탭에서 MP3를 바로 받아 가지 못하게, 브라우저에는 암호화한 것을 보내고 받은 뒤에 푼다(scripts/dj-seal-plugin.mjs, dj-seal.js).

import KEY from 'virtual:dj-key';
import { unpackBars } from './dj-bars.js';
import { DJ_PEAKS } from './dj-peaks.js';
import { unseal } from './dj-seal.js';

const FILES = import.meta.glob('../../audio/dj/*/*.mp3', { eager: true, query: '?sealed', import: 'default' });

/**
 * 패드 열 개. key는 패드 자리를 기억하는 이름, name은 화면과 클립에 보이는 이름이다.
 * name과 kinds의 이름은 DJ 기기의 패드와 샘플 팩처럼 늘 영어로 쓴다. kinds의 이름에는 패드 이름을 되풀이하지 않는다(Air Horn의 Classic).
 * kinds는 고를 수 있는 소리 [id(파일 이름), 화면에 보이는 이름, 길이(초)]이고 첫 번째가 기본이다.
 */
export const PAD_SOUNDS = [
  {
    key: 'horn',
    name: 'Air Horn',
    kinds: [['classic', 'Classic', 2.8], ['long', 'Long Blast', 8.4], ['synth', 'Synth', 2.5], ['alarm', 'Alarm', 6.3]],
  },
  {
    key: 'siren',
    name: 'Siren',
    kinds: [['military', 'Military', 6.9], ['basic', 'Classic', 5.6], ['tornado', 'Tornado', 120.1], ['trap', 'Trap', 5.5]],
  },
  {
    key: 'laser',
    name: 'Laser',
    kinds: [['bubble', 'Bubble', 1.7], ['shot', 'Laser Shot', 8.5], ['zap-hiphop', 'Hip-Hop Zap', 0.2], ['zap-toksin', 'Short Zap', 0.1]],
  },
  {
    key: 'scratch',
    name: 'Scratch',
    kinds: [['strong', 'Hard', 0.3], ['quirky', 'Quirky', 0.8], ['vinyl', 'Long Vinyl', 1.3], ['downward', 'Quick Drop', 0.9]],
  },
  {
    key: 'riser',
    name: 'Riser',
    kinds: [['noise', 'Noise', 3.9], ['hard', 'Hard', 6.9], ['long', 'Long', 7.6], ['tense', 'Tense', 6.9]],
  },
  {
    key: 'down',
    name: 'Down Sweep',
    kinds: [['hit', 'Hit Sweep', 6], ['futuristic', 'Futuristic', 10.1], ['granular', 'Granular', 3.5], ['basic', 'Classic', 7.5]],
  },
  {
    key: 'impact',
    name: 'Impact',
    kinds: [['clap', 'Clap Hit', 10.5], ['futuristic', 'Futuristic', 4], ['kick', 'Kick', 13.8], ['glass', 'Glass Crash', 3]],
  },
  {
    key: 'clap',
    name: 'Clap',
    kinds: [['808', '808', 0.2], ['slap-house', 'Slap House', 0.6], ['trap', 'Trap', 0.1], ['snap', 'Wet Snap', 0.7]],
  },
  {
    key: 'backspin',
    name: 'Backspin',
    kinds: [['turntable', 'Turntable', 3.3], ['jersey', 'Jersey 1', 1.3], ['jersey-2', 'Jersey 2', 2.7], ['record', 'Vinyl', 1.8]],
  },
  {
    key: 'vox',
    name: 'Vox',
    kinds: [['hey-dj', 'Hey DJ', 1.7], ['yo-dj', 'Yo DJ', 1.7], ['go', 'Go', 0.7], ['show-you', 'Let Me Show You', 4], ['mixtape', 'Mixtape Tag', 1.8]],
  },
].map(({ key, name, kinds }) => ({
  key,
  name,
  kinds: kinds.map(([id, label, seconds]) => ({
    id, name: label, seconds, url: FILES[`../../audio/dj/${key}/${id}.mp3`], bars: unpackBars(DJ_PEAKS[`${key}/${id}`] ?? ''),
  })),
}));

const key = Uint8Array.from(atob(KEY), (c) => c.charCodeAt(0));
const loading = new Map();   // 주소 → 암호를 푼 파일 내용(Promise)

/** 소리 파일을 받아 암호를 푼 내용(MP3, ArrayBuffer)을 돌려준다. 한 번 받은 것은 다시 쓰고, 받지 못했으면 다음에 다시 받는다. */
export const loadKind = ({ url }) => {
  if (!loading.has(url)) {
    const job = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`효과음을 받지 못했습니다 (${response.status})`);
      return unseal(await response.arrayBuffer(), key);
    });
    job.catch(() => loading.delete(url));
    loading.set(url, job);
  }
  return loading.get(url);
};
