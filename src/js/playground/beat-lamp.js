// 콘솔 메트로놈 칸의 박자 램프. 메트로놈을 켜고 재생하는 동안 한 마디의 박마다 유리 램프가 하나씩 켜진다.
// 메트로놈을 껐는데 램프만 깜박이면 메트로놈이 켜진 것처럼 보이므로, 메트로놈이 꺼지면 램프도 끈다(console.js의 drawBeat).

const REST = 0.3;   // 박이 끝날 때까지 남는 밝기. 박 머리에서 1로 번쩍인 뒤 여기까지 어두워진다.

const TITLE = [
  '박자 램프',
  '메트로놈을 켜고 재생하면 박마다 하나씩 켜집니다.',
  '첫 박은 빨간색입니다.',
  '',
  '메트로놈을 끄면 램프도 꺼집니다.',
].join('\n');

/** 한 마디의 박 수만큼 램프를 놓는다. 눈으로만 보는 것이라 미터처럼 화면 낭독기에는 숨긴다. */
export const beatLampsHtml = (beatsPerBar) => `<div class="beat-panel" aria-hidden="true" title="${TITLE}">
    <span class="beat-name">BEAT</span>
    <div class="beat-row">${Array.from({ length: beatsPerBar }, (_, i) =>
    `<span class="beat-lamp${i === 0 ? ' first' : ''}"><i class="beat-lens"></i>${i + 1}</span>`).join('')}</div>
  </div>`;

/**
 * 램프 밝기를 바꾼다. 매 화면마다 부른다.
 * 밝기를 재생 위치에서 바로 구하므로, 반복하거나 다른 자리로 건너뛰어도 늘 그 자리의 박이 켜진다.
 * @param {{ inBar: number, phase: number } | null} beat 지금 박(project.js의 beatAt). 멈춰 있거나 메트로놈이 꺼져 있으면 null이고 모두 꺼진다.
 */
export const drawBeatLamps = (panel, beat) => {
  panel.querySelectorAll('.beat-lamp').forEach((lamp, i) => {
    const glow = beat?.inBar === i ? (REST + (1 - REST) * (1 - beat.phase) ** 2).toFixed(2) : '0';
    if (lamp.style.getPropertyValue('--glow') !== glow) lamp.style.setProperty('--glow', glow);
  });
};
