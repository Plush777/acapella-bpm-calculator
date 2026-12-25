// 클립 페이드 인과 페이드 아웃(Cakewalk 참고). 클립의 처음에서 소리가 서서히 커지고, 끝에서 서서히 작아진다.
//
// 값은 클립에 둔다: clip.fadeIn, clip.fadeOut = { length: 길이(초), shape: 곡선 } (project.js의 fadesOf, withFade).
// 길이는 클립의 양 끝에서 잰다. 그래서 클립을 옮기거나 끝을 잘라도 페이드는 늘 클립의 끝에 붙어 있다.
// 곡선은 소리 배율(0~1)을 잇는 모양이다. 이름과 뜻은 그래프의 구간 모양(envelope.js)과 같다.
//   linear 직선, slow 느린 곡선(처음에는 천천히, 끝에서 많이 바뀐다), fast 빠른 곡선(처음에 많이 바뀐다)
// 화면에 그린 선, 클립 파형의 높이, 실제로 들리는 소리가 모두 fadeCurve 하나를 따른다.

import { ease } from './envelope.js';
import { clipEnd, fadesOf } from './project.js';

const STEPS = 64;        // 곡선 하나를 이만큼 곧은 선으로 나눠 소리에 예약한다.
const DRAW_STEPS = 32;   // 곡선 하나를 화면에 그릴 때 나누는 수

/** 클립 처음에서 잰 시간(초)의 페이드 배율(0~1)을 주는 함수. 페이드가 없는 클립이면 null */
export const fadeCurve = (clip) => {
  const { fadeIn, fadeOut } = fadesOf(clip);
  if (!fadeIn.length && !fadeOut.length) return null;
  return (t) => {
    const left = clip.length - t;   // 클립 끝까지 남은 시간
    if (t < fadeIn.length) return ease(fadeIn.shape, Math.max(0, t / fadeIn.length));
    if (left < fadeOut.length) return 1 - ease(fadeOut.shape, Math.min(1, 1 - left / fadeOut.length));
    return 1;
  };
};

/**
 * 게인(AudioParam)에 클립의 페이드를 예약한다. 프로젝트 시간 from~to(클립 안)를 오디오 시각 at부터 낸다.
 * 페이드 도중(from이 페이드 안)에서 시작해도 그 자리의 크기부터 이어진다. 페이드가 있는 클립에만 부른다.
 */
export const scheduleFades = (param, clip, { at, from, to }) => {
  const curve = fadeCurve(clip);
  const { fadeIn, fadeOut } = fadesOf(clip);
  const gainAt = (time) => curve(time - clip.start);
  const whenOf = (time) => at + (time - from);
  param.setValueAtTime(gainAt(from), at);
  const ramp = (start, end, shape) => {
    const a = Math.max(start, from);
    const b = Math.min(end, to);
    if (b <= a) return;
    param.setValueAtTime(gainAt(a), whenOf(a));
    const steps = shape === 'linear' ? 1 : STEPS;
    for (let k = 1; k <= steps; k += 1) {
      const time = a + ((b - a) * k) / steps;
      param.linearRampToValueAtTime(gainAt(time), whenOf(time));
    }
  };
  ramp(clip.start, clip.start + fadeIn.length, fadeIn.shape);
  ramp(clipEnd(clip) - fadeOut.length, clipEnd(clip), fadeOut.shape);
};

/**
 * 폭 width, 높이 height인 클립 위에 그릴 페이드를 SVG 안쪽 내용으로 만든다. 페이드마다 선 하나와, 줄어든 만큼을 어둡게 덮는 면이다.
 * 아래가 소리 없음, 위가 원래 크기다. 페이드가 없으면 빈 글이다.
 */
export const fadeSvg = (clip, width, height) => {
  const curve = fadeCurve(clip);
  if (!curve) return '';
  const { fadeIn, fadeOut } = fadesOf(clip);
  const draw = (from, to, shape, corner) => {
    if (to <= from) return '';
    const steps = shape === 'linear' ? 1 : DRAW_STEPS;
    const line = Array.from({ length: steps + 1 }, (_, k) => {
      const t = from + ((to - from) * k) / steps;
      return `${((t / clip.length) * width).toFixed(1)},${((1 - curve(t)) * height).toFixed(1)}`;
    }).join(' ');
    return `<polygon class="fade-shade" points="${corner},0 ${line}"/><polyline class="fade-line" points="${line}"/>`;
  };
  return draw(0, fadeIn.length, fadeIn.shape, 0) + draw(clip.length - fadeOut.length, clip.length, fadeOut.shape, width);
};
