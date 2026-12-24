// 강점 구역 폰 틀의 상태 표시줄 시각을 지금 한국 시각(24시간, 예: 21:05)으로 보여 준다.
// 보는 사람이 어느 나라에 있든 한국 시각을 쓰므로 시간대를 Asia/Seoul로 못 박는다.
// 분이 바뀌는 때에 맞춰 고치고, 탭이 숨었다 돌아오면 그사이 멈췄을 수 있는 타이머 대신 바로 다시 맞춘다.

const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const startPhoneClock = () => {
  const el = document.querySelector('[data-phone-clock]');
  if (!el) return;

  let timer;
  const tick = () => {
    const now = new Date();
    el.textContent = format.format(now);
    clearTimeout(timer);
    // 다음 분이 시작되는 때까지 기다린다. 늦게 깨어나도 다음 분 글자가 나오도록 50ms 여유를 둔다.
    timer = setTimeout(tick, 60000 - (now.getTime() % 60000) + 50);
  };

  tick();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
};
