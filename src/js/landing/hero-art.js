// 소개 페이지 첫 화면 띠(.ld-top)의 바탕을 나타나게 한다: 격자 빛 그림(hero-bg.webp)이 먼저 페이드인되고, 0.5초 늦게 오른쪽 물결 그림(hero-wave.avif, 모르는 브라우저는 hero-wave.webp)이 페이드인된다.
// 두 그림은 index.html에 <img>로 들어 있고 움직이지 않는다. 여기서는 그림이 다 온 때를 알려 줄 뿐이고, 페이드인 모양은 landing.css의 '나타나는 움직임'에 있다.

const WAVE_DELAY = 500;   // 물결이 격자 빛 그림보다 늦게 나타나는 시간(ms)
const GIVE_UP = 4000;     // 그림이 오지 않아도 이때는 보이게 한다(바탕이 숨은 채로 남지 않게)

/** 그림이 다 와서 풀린 때. 늦게 온 그림이 반쯤 그려진 채 나타나지 않게 decode까지 기다린다. 그림이 오지 못해도 풀린다. */
const ready = (img) => {
  const loaded = img.complete ? Promise.resolve() : new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  });
  return loaded.then(() => img.decode?.()).catch(() => {});
};
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export const startHeroArt = () => {
  const art = document.querySelector('.ld-top-art');
  if (!art) return;
  const bg = ready(art.querySelector('.ld-top-bg')).then(() => art.classList.add('ld-art-in'));
  // 물결은 격자 빛 그림이 나타나고 0.5초 뒤에, 그때까지 오지 않았으면 온 다음에 나타난다.
  Promise.all([ready(art.querySelector('.ld-top-wave')), bg.then(() => wait(WAVE_DELAY))]).then(() => art.classList.add('ld-wave-in'));
  setTimeout(() => art.classList.add('ld-art-in', 'ld-wave-in'), GIVE_UP);
};
