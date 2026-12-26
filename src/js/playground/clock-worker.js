// 화면이 가려져 있는 동안의 시계(hidden-clock.js). 받은 간격(밀리초)마다 때를 알리고, 0을 받으면 멈춘다.

let timer = 0;

self.onmessage = ({ data: every }) => {
  clearInterval(timer);
  if (every) timer = setInterval(() => self.postMessage(null), every);
};
