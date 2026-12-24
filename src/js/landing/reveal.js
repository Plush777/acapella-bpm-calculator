// 소개 페이지의 구역을 차례로 나타나게 한다. 처음 열었을 때 보이는 것은 바로, 나머지는 스크롤해서 화면에 들어올 때 나타난다.
// 움직이는 모양과 빠르기는 landing.css의 '나타나는 움직임'에 있고, 여기서는 나타날 때(ld-in)와 차례(--ld-delay)만 정한다.
// 미리 숨기는 것은 index.html의 시작 스크립트가 <html>에 ld-motion을 붙여서 한다. 여기서 숨기면 글이 보였다가 사라지는 브라우저가 있다.

const STEP = 140;            // 함께 나타나는 것끼리 두는 간격(ms)
const LAST_STEP = 8;         // 세로로 긴 화면에서 한꺼번에 많이 들어와도 오래 기다리지 않게 한다.
const ABOVE = '100000px';    // 위쪽 여백을 크게 두어, 페이지 끝으로 바로 뛰어도 건너뛴 구역이 숨은 채로 남지 않게 한다.

const isInside = (el) => Boolean(el.parentElement.closest('[data-reveal]'));   // 카드 안에서 따로 나타나는 것

const show = (entries) => {
  let order = 0;
  entries.forEach(({ target, boundingClientRect }) => {
    // 이미 지나친 것은 기다리지 않고 나타난다. 화면에 보이는 것만 차례를 센다.
    const passed = boundingClientRect.bottom < 0;
    target.style.setProperty('--ld-delay', `${passed ? 0 : Math.min(order, LAST_STEP) * STEP}ms`);
    target.classList.add('ld-in');
    if (!passed) order += 1;
  });
};

/** 스크롤해서 화면 아래에서 4분의 1쯤 올라왔을 때 나타난다. 너무 일찍 시작하면 눈이 닿기 전에 끝난다. */
const showOnScroll = (items) => {
  const onEnter = (entries, observer) => {
    const entered = entries.filter((entry) => entry.isIntersecting && !entry.target.classList.contains('ld-in'));
    entered.forEach((entry) => observer.unobserve(entry.target));
    show(entered);
  };
  const sections = new IntersectionObserver(onEnter, { rootMargin: `${ABOVE} 0px -25% 0px` });
  // 카드 안의 것은 보이는 카드의 속이 오래 비어 있지 않게 조금 일찍 나타난다.
  const insides = new IntersectionObserver(onEnter, { rootMargin: `${ABOVE} 0px -15% 0px`, threshold: 0.3 });
  items.forEach((el) => (isInside(el) ? insides : sections).observe(el));

  // 세로로 긴 화면에서는 끝까지 내려도 마지막 구역이 4분의 1 위로 올라오지 못한다. 바닥글이 보이면 남은 것을 모두 나타낸다.
  const end = new IntersectionObserver(([footer]) => {
    if (!footer.isIntersecting) return;
    end.disconnect();
    show(items.filter((el) => !el.classList.contains('ld-in')).map((el) => ({ target: el, boundingClientRect: el.getBoundingClientRect() })));
  });
  end.observe(document.querySelector('.ld-footer'));
};

/**
 * 마무리 띠가 펼쳐지는 움직임(landing.css)을 한 번만 보이게 한다. 그 움직임은 스크롤에 묶여 있어 그대로 두면 올릴 때마다 되감긴다.
 * 띠 전체가 화면에 들어오면(움직임이 끝나는 entry 100%) ld-end-done을 붙여 움직임을 뗀다. 띠가 화면보다 크면 띠 위 끝이 화면 위 끝에 닿을 때다.
 * 이미 지나친 자리에서 열었을 때(새로고침)도 처음 계산에서 바로 붙는다.
 */
export const openEndOnce = () => {
  const band = document.querySelector('.ld-end');
  if (!band) return;
  let queued = false;
  const check = () => {
    queued = false;
    const { top, bottom } = band.getBoundingClientRect();
    if (bottom > window.innerHeight && top > 0) return;
    band.classList.add('ld-end-done');
    removeEventListener('scroll', queue);
    removeEventListener('resize', queue);
  };
  // 스크롤할 때마다 화면을 그리기 전에 한 번만 잰다.
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  check();
};

export const startReveal = () => {
  clearTimeout(window.ldMotionOff);
  if (!document.documentElement.classList.contains('ld-motion')) return;

  // 처음 한 번은 모든 구역의 자리가 함께 온다. 첫 화면에 걸친 것은 바로 나타내고 나머지는 스크롤을 기다린다.
  const first = new IntersectionObserver((entries) => {
    first.disconnect();
    const visible = entries.filter(({ target, boundingClientRect: { top, height } }) => (
      isInside(target) ? top + height / 2 < window.innerHeight : top < window.innerHeight * 0.9));
    show(visible);
    showOnScroll(entries.filter((entry) => !visible.includes(entry)).map((entry) => entry.target));
  });
  document.querySelectorAll('[data-reveal]').forEach((el) => first.observe(el));
};
