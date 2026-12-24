// 알림(Toast). 확인해 볼 것이 생기면 화면 위에 잠깐 띄운다. 모양은 플레이그라운드와 함께 쓰는 studio.css의 .toast다.

const SETTLE = 700;   // 입력이 이만큼 멈춘 뒤에 띄운다. 숫자를 치는 도중에 깜빡이지 않게 한다.
const STAY = 7000;    // 두 문장을 읽을 시간

/**
 * 알릴 말이 바뀔 때마다 부른다. 같은 말은 다시 띄우지 않고, 빈 글이면 바로 내린다.
 * 설정 창이 열려 있으면 알림이 창 뒤에 가리므로 창을 닫은 다음에 띄운다.
 */
export const createHintToast = (element, dialog) => {
  let current = '';
  let timer = 0;

  const hide = () => element.classList.remove('show');

  const show = () => {
    if (!current) return;
    if (dialog.open) {
      dialog.addEventListener('close', show, { once: true });
      return;
    }
    element.textContent = current;
    element.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(hide, STAY);
  };

  return (message) => {
    if (message === current) return;
    current = message;
    clearTimeout(timer);
    hide();
    if (message) timer = setTimeout(show, SETTLE);
  };
};
