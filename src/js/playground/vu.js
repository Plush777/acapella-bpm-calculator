// 콘솔 마스터 칸의 바늘 VU 미터. 옆의 LED 미터는 순간의 가장 큰 값(피크)을 보이고,
// VU 미터는 귀에 들리는 크기에 가까운 평균을 무거운 바늘로 천천히 따라가며 보인다.

const ZERO_DB = -9;        // 바늘이 0을 가리키는 평균 크기(dB). 가장 큰 사인파가 0dB이다. 낮추면 바늘이 오른쪽으로 더 간다.
const TOP_VU = 3;          // 눈금의 오른쪽 끝
const SWEEP = 40;          // 바늘이 가운데에서 양쪽으로 눕는 각도
const PIN = 1.04;          // 눈금 끝을 조금 지나 바늘이 걸리는 자리

// 바늘의 움직임. 실제 VU 미터의 표준대로 0.3초에 99%까지 가고 1.3%쯤 넘쳤다가 돌아온다.
const SPRING = 13.5;       // 빠르기(rad/s)
const DAMPING = 0.81;      // 멈추는 힘. 1보다 작아야 살짝 넘쳤다가 돌아온다.
const STEP = 0.002;        // 나눠 계산하는 시간(초)
const MAX_GAP = 0.25;      // 탭이 가려졌다 돌아왔을 때 한 번에 따라잡는 가장 긴 시간(초)

const TITLE = [
  'VU 미터(Volume Unit)',
  '귀에 들리는 크기에 가까운 평균 소리 크기입니다.',
  '',
  '바늘이 0 근처에서 움직이면 충분히 큰 소리이고,',
  '빨간 칸에 오래 머물면 볼륨을 조금 내려 봅니다.',
  '',
  '순간의 최대 크기는 아래 LED 미터로 봅니다.',
].join('\n');

/* ---------- 눈금판 ---------- */

// 그림 크기는 84 x 57이고, 바늘의 축은 아래로 조금 벗어난 곳에 있다(playground.css의 .vu-turn과 같아야 한다).
const CX = 42;
const CY = 64;

const toGain = (db) => 10 ** (db / 20);
const angleOf = (ratio) => -SWEEP + ratio * 2 * SWEEP;
/** VU 값을 바늘 각도로. 실제 VU 미터처럼 소리 크기(배율)에 비례해서 0 근처가 넓고 왼쪽 끝이 좁다. */
const vuAngle = (vu) => angleOf(toGain(vu - TOP_VU));

const point = (r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(CX + r * Math.cos(a)).toFixed(2)} ${(CY + r * Math.sin(a)).toFixed(2)}`;
};
const arc = (r, from, to) => `M${point(r, from)}A${r} ${r} 0 0 1 ${point(r, to)}`;
const ticks = (values, r) => values.map((vu) => `M${point(47, vuAngle(vu))}L${point(r, vuAngle(vu))}`).join('');
const label = (vu, text, cls = '') => {
  const [x, y] = point(55.5, vuAngle(vu)).split(' ');
  return `<text class="vu-num ${cls}" x="${x}" y="${y}">${text}</text>`;
};

const NEEDLE = `M${CX} ${CY - 8}V${CY - 50}`;

/** VU 미터. 값은 소리로만 들리는 것이라 다른 미터처럼 화면 낭독기에는 숨긴다. */
export const vuHtml = () => `<div class="vu" aria-hidden="true" title="${TITLE}">
    <svg viewBox="0 0 84 57">
      <path class="vu-arc" d="${arc(47, vuAngle(-20), vuAngle(0))}"/>
      <path class="vu-arc red" d="${arc(48, vuAngle(0), vuAngle(TOP_VU))}"/>
      <path class="vu-tick" d="${ticks([-20, -10, -5, -3], 51)}${ticks([-7, -2, -1], 49.5)}"/>
      <path class="vu-tick red" d="${ticks([0, 3], 51)}${ticks([1, 2], 50.5)}"/>
      ${label(-20, '20')}${label(-10, '10')}${label(-5, '5')}${label(-3, '3')}${label(0, '0')}${label(3, '+3', 'red')}
      <text class="vu-name" x="${CX}" y="35">VU</text>
      <g class="vu-shade"><path class="vu-turn" d="${NEEDLE}"/></g>
      <path class="vu-needle vu-turn" d="${NEEDLE}"/>
      <circle class="vu-hub" cx="${CX}" cy="${CY}" r="13"/>
    </svg>
  </div>`;

/* ---------- 바늘 ---------- */

/**
 * 바늘 하나의 움직임. 콘솔을 다시 그려도 이어지게 화면 밖에서 자리와 빠르기를 기억한다.
 * @returns {(el: Element, average: number) => void} 매 화면마다 부른다. average는 소리의 평균 크기(배율)다.
 */
export const createVu = () => {
  let at = 0;       // 바늘 자리. 0이 왼쪽 끝, 1이 +3이다.
  let speed = 0;
  let last = performance.now();

  const move = (target, seconds) => {
    for (let left = seconds; left > 0; left -= STEP) {
      const dt = Math.min(STEP, left);
      speed += (SPRING * SPRING * (target - at) - 2 * DAMPING * SPRING * speed) * dt;
      at += speed * dt;
      // 양 끝 걸림쇠에 닿으면 멈춘다.
      if (at < 0 || at > PIN) {
        at = Math.max(0, Math.min(PIN, at));
        speed = 0;
      }
    }
    if (target === 0 && at < 0.0005) at = 0;
  };

  return (el, average) => {
    const now = performance.now();
    move(average / toGain(ZERO_DB + TOP_VU), Math.min((now - last) / 1000, MAX_GAP));
    last = now;
    const angle = `${angleOf(at).toFixed(1)}deg`;
    if (el.style.getPropertyValue('--vu') !== angle) el.style.setProperty('--vu', angle);
  };
};
