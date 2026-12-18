// DJ 효과음 패드의 기본 소리. 패드마다 네 가지가 있고, 'DJ FX 종류 설정' 창(dj-kinds.js)에서 하나를 고른다.
// 파일(src/audio/dj)은 scripts/dj-sounds.mjs가 만든다. 모두 가장 큰 소리를 -6dB에 맞춰 두었다.

const FILES = import.meta.glob('../../audio/dj/*/*.mp3', { eager: true, query: '?url', import: 'default' });

/**
 * 패드 아홉 개. key는 패드 자리를 기억하는 이름, name은 화면과 클립에 보이는 이름이다.
 * name은 DJ 기기의 패드처럼 늘 영어로 쓴다(Air Horn, Siren 등).
 * kinds는 고를 수 있는 소리 [id(파일 이름), 화면에 보이는 이름, 길이(초)]이고 첫 번째가 기본이다.
 */
export const PAD_SOUNDS = [
  {
    key: 'horn',
    name: 'Air Horn',
    kinds: [['classic', '기본 에어혼', 2.8], ['long', '길게 울리는', 8.4], ['synth', '신시사이저', 2.5], ['alarm', '알람', 6.3]],
  },
  {
    key: 'siren',
    name: 'Siren',
    kinds: [['military', '군용 사이렌', 6.9], ['basic', '기본 사이렌', 5.6], ['tornado', '토네이도', 120.1], ['trap', '트랩', 5.5]],
  },
  {
    key: 'laser',
    name: 'Laser',
    kinds: [['bubble', '버블', 1.7], ['shot', '레이저 샷', 8.5], ['zap-hiphop', '힙합 잽', 0.2], ['zap-toksin', '톡신 잽', 0.1]],
  },
  {
    key: 'scratch',
    name: 'Scratch',
    kinds: [['strong', '강하게', 0.3], ['quirky', '장난스럽게', 0.8], ['vinyl', '길게 긁기', 1.3], ['downward', '빠른 내림', 0.9]],
  },
  {
    key: 'riser',
    name: 'Riser',
    kinds: [['noise', '기본 노이즈', 3.9], ['hard', '하드', 6.9], ['long', '길게 오르기', 7.6], ['tense', '팽팽하게', 6.9]],
  },
  {
    key: 'down',
    name: 'Downsweep',
    kinds: [['hit', '타격과 스윕', 6], ['futuristic', '미래 느낌', 10.1], ['granular', '거친 알갱이', 3.5], ['basic', '기본 스윕', 7.5]],
  },
  {
    key: 'impact',
    name: 'Impact',
    kinds: [['clap', '박수', 10.5], ['futuristic', '미래 느낌', 4], ['kick', '킥', 13.8], ['glass', '드럼과 유리', 3]],
  },
  {
    key: 'clap',
    name: 'Clap',
    kinds: [['808', '808', 0.2], ['slap-house', '슬랩 하우스', 0.6], ['trap', '트랩', 0.1], ['snap', '울리는 스냅', 0.7]],
  },
  {
    key: 'backspin',
    name: 'Backspin',
    kinds: [['turntable', '턴테이블', 3.3], ['jersey', '저지 1', 1.3], ['jersey-2', '저지 2', 2.7], ['record', '레코드판', 1.8]],
  },
].map(({ key, name, kinds }) => ({
  key,
  name,
  kinds: kinds.map(([id, label, seconds]) => ({ id, name: label, seconds, url: FILES[`../../audio/dj/${key}/${id}.mp3`] })),
}));

const loading = new Map();   // 주소 → 파일 내용(Promise)

/** 소리 파일의 내용(ArrayBuffer)을 받는다. 한 번 받은 것은 다시 쓰고, 받지 못했으면 다음에 다시 받는다. */
export const loadKind = ({ url }) => {
  if (!loading.has(url)) {
    const job = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`효과음을 받지 못했습니다 (${response.status})`);
      return response.arrayBuffer();
    });
    job.catch(() => loading.delete(url));
    loading.set(url, job);
  }
  return loading.get(url);
};
