// 클립 안에 파형을 그린다. 늘인 클립은 원본 파형을 같은 비율로 펼쳐 그린다.

const MAX_CANVAS = 8192;   // 캔버스 폭의 한계. 더 넓은 클립은 늘려서 보여 준다.

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ offset, length, ratio }} clip
 * @param {{ peaks: Float32Array, perPeak: number }} source
 */
export const drawWaveform = (canvas, clip, source, color) => {
  const cssWidth = canvas.clientWidth;
  const cssHeight = canvas.clientHeight;
  if (!cssWidth || !cssHeight || !source) return;

  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.min(MAX_CANVAS, Math.round(cssWidth * scale));
  const height = Math.round(cssHeight * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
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
    const h = Math.max(1, max * middle * 0.95);
    ctx.fillRect(x, middle - h, 1, h * 2);
  }
};
