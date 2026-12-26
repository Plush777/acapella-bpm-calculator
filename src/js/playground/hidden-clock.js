// 화면이 가려져 있는 동안에도 소리를 잇는 시계.
//
// 다음 반복과 메트로놈은 화면을 그릴 때마다(requestAnimationFrame) 조금씩 앞서 예약한다(main.js의 frame).
// 다른 탭으로 가거나 창을 내리면 브라우저가 그리기를 멈추고 페이지의 타이머도 늦춰서, 그대로 두면 예약해 둔 데까지만 나고 소리가 끊긴다.
// 워커의 타이머는 늦추지 않으므로 그동안은 워커(clock-worker.js)가 때를 알린다.

const EVERY = 100;   // 때를 알리는 간격(밀리초). 메트로놈을 미리 예약해 두는 시간(engine.js의 LOOKAHEAD)보다 넉넉히 짧아야 한다.

/** 화면이 가려져 있고 playing()인 동안 run()을 되풀이해 부른다. */
export const createHiddenClock = ({ run, playing }) => {
  let worker = null;
  let timer = 0;   // 워커를 쓸 수 없을 때 대신 쓰는 페이지의 타이머. 늦어질 수 있지만 없는 것보다 낫다.

  const set = (every) => {
    clearInterval(timer);
    if (worker) worker.postMessage(every);
    else if (every) timer = setInterval(tick, every);
  };
  const sync = () => set(document.hidden && playing() ? EVERY : 0);
  function tick() {
    if (playing()) run();
    else set(0);   // 다른 창에서 재생해 이쪽이 멈췄다(solo-play.js)
  }

  // 미리 만들어 둔다. 가려진 뒤에 만들면 파일을 받는 사이에 소리가 끊길 수 있다.
  try {
    worker = new Worker(new URL('./clock-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = tick;
    worker.onerror = () => {
      worker = null;
      sync();
    };
  } catch {
    worker = null;
  }
  document.addEventListener('visibilitychange', sync);
};
