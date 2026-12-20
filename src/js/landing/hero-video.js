// 첫 화면의 사용 영상(index.html의 #hero-video)을 재생한다. 영상은 scripts/landing-video.mjs가 계산기와 플레이그라운드를 실제로 찍어 만든다.
// 소리가 없고 되풀이한다. 화면에 보일 때만 재생하고, 스크롤해서 벗어나면 멈춰 배터리를 아낀다.
// 움직임 줄이기를 켠 사람에게는 재생하지 않고 그림(poster)만 둔다. 영상 파일도 받지 않는다(preload="metadata"). 설정을 바꾸면 바로 따른다.

export const startHeroVideo = () => {
  const video = document.getElementById('hero-video');
  if (!video) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let seen = false;
  const update = () => {
    // 자동 재생을 막는 브라우저(휴대폰 절전 모드 등)에서는 그림이 그대로 남는다.
    if (seen && !still.matches) video.play().catch(() => {});
    else video.pause();
  };
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    update();
  }).observe(video);
  still.addEventListener('change', update);
};
