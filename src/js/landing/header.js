// 소개 페이지의 헤더 바탕을 헤더 바로 아래에 있는 구역의 색으로 칠해, 헤더와 구역이 한 덩어리로 보이게 한다.
// 스크롤할 때마다 헤더 아래 끝 선이 어느 구역 위에 있는지 찾아 헤더의 data-under에 적고, 색은 landing.css가 정한다:
// 첫 화면 띠(.ld-top)는 top, 지그재그 띠(.ld-band)는 band, 마무리 띠(.ld-end)는 end, 그 밖(검은 구역, 바닥글)은 page(검정).
// 띠의 끝은 비스듬하므로(--ld-slant) 선이 비스듬한 곳의 가운데를 지날 때 바꾼다. 그때 선의 절반이 띠 위에 있다.
// 휴대폰 브라우저의 주소창 색(theme-color)도 헤더 색을 따라 바꿔, 주소창과 헤더 사이에 줄이 생기지 않게 한다.
// 페이지 맨 위(첫 화면 띠 위)에서는 헤더를 아예 칠하지 않도록 data-clear도 적는다.
// 첫 화면 띠의 절반을 지나 내려가는 동안에는 헤더를 위로 숨기도록 data-hidden을 적는다. 올리면 지우고, 절반보다 위로 돌아오면 늘 지운다.

const AREAS = [['.ld-top', 'top'], ['.ld-band', 'band'], ['.ld-end', 'end']];

export const watchHeader = () => {
  const header = document.querySelector('.ld-header');
  const theme = document.querySelector('meta[name="theme-color"]');
  const areas = AREAS.flatMap(([selector, kind]) => [...document.querySelectorAll(selector)].map((el) => ({ el, kind })));
  if (!header || !areas.length) return;

  const band = document.querySelector('.ld-top');
  let lastY = scrollY;

  const update = () => {
    // 헤더는 페이지 맨 위에 붙어 있으므로 아래 끝 선은 늘 헤더 높이다. 숨길 때 위로 밀어도(translate) 선은 그대로 둔다.
    const line = header.offsetHeight;
    const half = parseFloat(getComputedStyle(header).getPropertyValue('--ld-slant')) / 2 || 0;
    const area = areas.find(({ el }) => {
      const box = el.getBoundingClientRect();
      // 첫 화면 띠는 위 끝이 곧다(헤더에 붙어 있다). 다른 띠는 위아래 끝이 모두 비스듬하다.
      const top = box.top + (el.matches('.ld-top') ? 0 : half);
      return line >= top && line < box.bottom - half;
    });
    const kind = area?.kind ?? 'page';
    // 페이지 맨 위에서는 헤더를 칠하지 않아, 헤더 뒤까지 이어진 첫 화면 띠의 바탕과 한 장의 그림으로 보이게 한다.
    // 조금이라도 내리면 내용이 헤더 밑으로 지나가므로 유리를 다시 칠한다(landing.css의 .ld-header[data-clear]).
    header.toggleAttribute('data-clear', kind === 'top' && scrollY < 1);
    // 첫 화면 띠의 절반을 지난 뒤로는 내리는 동안 헤더를 위로 숨기고, 올리면 다시 내린다. 절반보다 위에서는 늘 보인다.
    // 움직임과 숨기지 않는 때(펼친 메뉴판, 키보드로 헤더 안을 고를 때)는 landing.css의 .ld-header[data-hidden]에 있다.
    const y = scrollY;
    const box = band?.getBoundingClientRect();
    if (!box || line < box.top + box.height / 2) header.removeAttribute('data-hidden');
    else if (y > lastY) header.setAttribute('data-hidden', '');
    else if (y < lastY) header.removeAttribute('data-hidden');
    lastY = y;
    if (header.dataset.under === kind) return;
    header.dataset.under = kind;
    // 색은 CSS 변수에서 읽어 landing.css와 따로 적지 않는다(사용자 정의 속성은 var()를 푼 값으로 읽힌다).
    theme?.setAttribute('content', getComputedStyle(header).getPropertyValue('--ld-head-bg').trim());
  };

  // 스크롤과 창 크기 바꾸기는 화면을 그리기 전에 한 번만 계산한다.
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
};
