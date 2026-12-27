// 클립 안에 파형을 그린다. 늘인 클립은 원본 파형을 같은 비율로 펼쳐 그린다.
// 클립 게인을 주면 그 배율만큼 파형 높이도 바꿔서, 실제로 나가는 소리 크기를 보여 준다.

const MAX_CANVAS = 8192;   // 캔버스 폭의 한계. 더 넓은 클립은 늘려서 보여 준다.

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ offset, length, ratio }} clip
 * @param {{ peaks: Float32Array, perPeak: number }} source
 * @param {string} color
 * @param {(t: number) => number} [gainAt] 클립 기준 시간(offset과 같은 기준)의 게인 배율. 없으면 1
 * @param {{ width: number, height: number }} [size] 화면에서의 캔버스 크기(px). 여러 개를 한꺼번에 그릴 때는 미리 모두 재어 준다.
 */
export const drawWaveform = (canvas, clip, source, color, gainAt, size) => {
  const { width: cssWidth, height: cssHeight } = size ?? { width: canvas.clientWidth, height: canvas.clientHeight };
  if (!cssWidth || !cssHeight || !source) return;

  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.min(MAX_CANVAS, Math.round(cssWidth * scale));
  const height = Math.round(cssHeight * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  // willReadFrequently: 그림을 그래픽 카드에 따로 두지 않는다. 따로 두면 화면을 그릴 때마다 클립 수만큼 겹쳐야 해서, 클립이 많으면 재생하는 동안 끊긴다.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;

  const { peaks, perPeak } = source;
  const middle = height / 2;
  const secondsPerPixel = clip.length / width;

  for (let x = 0; x < width; x += 1) {
    // 클립 안 위치(늘인 뒤) → 원본 위치 → 요약 칸
    const t0 = (clip.offset + x * secondsPerPixel) / clip.ratio;
    const t1 = (clip.offset + (x + 1) * secondsPerPixel) / clip.ratio;
    const p0 = Math.floor(t0 / perPeak);
    const p1 = Math.max(p0 + 1, Math.ceil(t1 / perPeak));
    let max = 0;
    for (let p = p0; p < p1 && p < peaks.length; p += 1) if (peaks[p] > max) max = peaks[p];
    // 게인을 곱한 높이. 0dBFS(배율 1)를 넘으면 클립 높이에서 멈춘다.
    const gain = gainAt ? gainAt(clip.offset + (x + 0.5) * secondsPerPixel) : 1;
    const h = Math.max(1, Math.min(1, max * gain) * middle * 0.95);
    ctx.fillRect(x, middle - h, 1, h * 2);
  }
};
