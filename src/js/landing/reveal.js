// 소개 페이지의 구역이 화면에 들어올 때 차례로 나타나게 한다. 처음 열었을 때 보이는 곳도 같은 방법으로 나타난다.
// 움직이는 모양은 landing.css의 '나타나는 움직임'에 있고, 여기서는 나타날 때(ld-in)와 차례(--ld-delay)만 정한다.
// 미리 숨기는 것은 index.html의 시작 스크립트가 <html>에 ld-motion을 붙여서 한다. 여기서 숨기면 글이 보였다가 사라지는 브라우저가 있다.

const STEP = 80;       // 함께 들어온 것끼리 두는 간격(ms)
const LAST_STEP = 8;   // 세로로 긴 화면에서 한꺼번에 많이 들어와도 오래 기다리지 않게 한다.
const ABOVE = '100000px';

const show = (entries, observer) => {
  let order = 0;
  entries.filter((entry) => entry.isIntersecting).forEach(({ target, boundingClientRect }) => {
    // 이미 지나친 것은 기다리지 않고 나타난다. 화면에 보이는 것만 차례를 센다.
    const passed = boundingClientRect.bottom < 0;
    target.style.setProperty('--ld-delay', `${passed ? 0 : Math.min(order, LAST_STEP) * STEP}ms`);
    target.classList.add('ld-in');
    observer.unobserve(target);
    if (!passed) order += 1;
  });
};

export const startReveal = () => {
  clearTimeout(window.ldMotionOff);
  if (!document.documentElement.classList.contains('ld-motion')) return;

  // 위쪽 여백을 크게 두어, 페이지 끝으로 바로 뛰어도 건너뛴 구역이 숨은 채로 남지 않게 한다.
  const sections = new IntersectionObserver(show, { rootMargin: `${ABOVE} 0px -10% 0px` });
  // 카드 안의 것은 카드가 보이는데 속이 비어 있지 않게, 화면 끝에 걸쳐도 절반이 보이면 나타난다.
  const inside = new IntersectionObserver(show, { rootMargin: `${ABOVE} 0px 0px 0px`, threshold: 0.5 });
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    (el.parentElement.closest('[data-reveal]') ? inside : sections).observe(el);
  });
};
