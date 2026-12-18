// 소개 페이지의 헤더를 첫 화면 띠(.ld-top)와 이어 보이게 한다.
// 띠 위에 있는 동안은 landing.css가 헤더를 띠와 같은 남색으로 칠하고, 띠가 헤더 아래로 다 지나가면 ld-header-past를 붙여 검정 바탕과 테두리로 돌린다.
// 휴대폰 브라우저의 주소창 색(theme-color)도 헤더 색을 따라 바꿔, 주소창과 헤더 사이에 줄이 생기지 않게 한다.

const HEAD_COLOR = { over: '#11162a', past: '#000000' };   // landing.css의 --ld-top-bg, --ld-bg와 같아야 한다.

export const watchHeader = () => {
  const band = document.querySelector('.ld-top');
  const header = document.querySelector('.ld-header');
  const theme = document.querySelector('meta[name="theme-color"]');
  if (!band || !header) return;

  // 헤더에 가려지는 위쪽을 빼고 본다. 그 아래에 띠가 조금도 남지 않으면 지난 것이다.
  const observer = new IntersectionObserver(([entry]) => {
    const past = !entry.isIntersecting;
    header.classList.toggle('ld-header-past', past);
    theme?.setAttribute('content', past ? HEAD_COLOR.past : HEAD_COLOR.over);
  }, { rootMargin: `-${header.offsetHeight}px 0px 0px 0px` });
  observer.observe(band);
};
