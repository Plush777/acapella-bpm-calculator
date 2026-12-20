// 계산기와 DAW를 브라우저 창이나 탭 여러 곳에 띄워도 소리는 한 곳에서만 나게 한다.
// DAW 한 창 안의 프로젝트 탭끼리는 오디오 엔진이 하나라 겹치지 않지만, 창마다 엔진이 따로 있어 창끼리는 겹친다.
// 계산기의 박자 소리와 DAW의 재생도 서로 다른 창이라 겹친다. 두 화면이 같은 채널을 쓴다.
// 그래서 재생을 시작하는 창이 다른 창에 알리고, 알림을 받은 창은 제 재생을 멈춘다. 나중에 누른 쪽이 이긴다.
// 막지 않는 까닭: 사용자는 지금 보고 있는 창을 들으려고 누른 것이라, 다른 창을 찾아가 멈추게 하면 번거롭다.
//
//   const solo = createSoloPlay({ onTakenOver })
//   solo.claim()   재생을 시작할 때 부른다. 다른 창들의 onTakenOver가 불린다.
//
// BroadcastChannel은 같은 주소(origin)의 창끼리만 닿는다. 보낸 창 자신은 받지 않는다.
// 이 기능이 없는 브라우저에서는 아무 일도 하지 않는다(지금처럼 창마다 따로 난다).

const CHANNEL = 'wavmix-playground-play';

/** @param {{ onTakenOver: () => void }} options */
export const createSoloPlay = ({ onTakenOver }) => {
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  channel?.addEventListener('message', ({ data }) => {
    if (data?.type === 'play') onTakenOver();
  });
  return {
    claim: () => channel?.postMessage({ type: 'play' }),
  };
};
