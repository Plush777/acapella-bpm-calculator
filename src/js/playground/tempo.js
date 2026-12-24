// 오디오 클립의 템포(BPM). 원본 템포를 알면 늘인 비율로 지금 템포를 구한다.
//
//   원본 템포는 1) 사용자가 인스펙터에 넣은 값 2) 파일 이름의 "73bpm" 3) 소리를 분석한 추정값 순으로 쓴다.
//   늘인 클립의 템포 = 원본 템포 / 늘인 비율   (108.96%로 늘인 73 BPM 클립은 67 BPM)

import { bpmAt, MAX_BPM, MIN_BPM } from './tempo-map.js';

export { MAX_BPM, MIN_BPM };

const MATCH_TOLERANCE = 0.05;   // 이만큼 차이 안이면 프로젝트 템포와 같다고 본다.

/** 파일 이름에서 템포를 읽는다. "vocal-73bpm", "Beat 92 BPM", "bpm_120" 같은 꼴 */
export const bpmFromName = (name) => {
  const match = /(\d{2,3}(?:[.,]\d+)?)\s*[-_ ]?\s*bpm/i.exec(name) || /bpm\s*[-_ ]?\s*(\d{2,3}(?:[.,]\d+)?)/i.exec(name);
  if (!match) return null;
  const bpm = parseFloat(match[1].replace(',', '.'));
  return bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : null;
};

/**
 * 파형 요약(칸마다 가장 큰 소리)으로 템포를 어림한다.
 * 소리가 갑자기 커지는 곳(박)을 찾고, 그 간격이 가장 잘 되풀이되는 길이를 고른다.
 * 70~160 BPM 사이를 조금 더 믿는다(두 배, 절반으로 잘못 읽는 것을 줄인다).
 */
export const estimateBpm = (peaks, perPeak) => {
  if (!peaks || peaks.length * perPeak < 4) return null;   // 4초보다 짧으면 어림하지 않는다.

  // 소리가 커지는 정도
  const onset = new Float32Array(peaks.length);
  for (let i = 1; i < peaks.length; i += 1) onset[i] = Math.max(0, peaks[i] - peaks[i - 1]);
  const mean = onset.reduce((sum, v) => sum + v, 0) / onset.length;
  for (let i = 0; i < onset.length; i += 1) onset[i] = Math.max(0, onset[i] - mean);

  const score = (lag) => {
    const whole = Math.floor(lag);
    const frac = lag - whole;
    let sum = 0;
    for (let i = 0; i + whole + 1 < onset.length; i += 1) {
      sum += onset[i] * (onset[i + whole] * (1 - frac) + onset[i + whole + 1] * frac);
    }
    return sum / (onset.length - lag);
  };
  const weight = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2);

  let best = null;
  let bestScore = 0;
  for (let bpm = 50; bpm <= 220; bpm += 0.5) {
    const value = score(60 / bpm / perPeak) * weight(bpm);
    if (value > bestScore) {
      bestScore = value;
      best = bpm;
    }
  }
  if (!best || bestScore <= 0) return null;

  // 찾은 곳 근처를 0.01 BPM씩 다시 찾는다.
  let fine = best;
  let fineScore = 0;
  for (let bpm = best - 0.5; bpm <= best + 0.5; bpm += 0.01) {
    const value = score(60 / bpm / perPeak);
    if (value > fineScore) {
      fineScore = value;
      fine = bpm;
    }
  }
  // 파형 요약의 칸 간격 때문에 소수점까지는 정확하지 않고, 곡은 대부분 정수 템포라서 정수로 맞춘다.
  // 소수점 템포나 두 배/절반으로 잘못 읽은 값은 인스펙터에서 고칠 수 있다.
  return Math.round(fine);
};

/** 클립 원본의 템포와 어디서 왔는지. 모르면 null */
export const sourceTempo = (project, source) => {
  if (!source) return null;
  // project.tempos[원본 id] = { bpm, from }. 직접 넣은 값과 녹음 템포는 프로젝트 파일에 남는다.
  // 녹음 기능은 지금 빠져 있지만, 녹음해 둔 예전 프로젝트의 from: 'record'는 그대로 읽는다.
  const set = project.tempos?.[source.id];
  if (set?.bpm) return { bpm: set.bpm, from: set.from || 'user' };
  if (source.bpm) return { bpm: source.bpm, from: source.bpmFrom };
  return null;
};

/**
 * 늘인 비율까지 따진 클립의 지금 템포. 모르면 null.
 * target은 클립이 시작하는 자리의 프로젝트 템포다. 한 프로젝트 안에서도 구간마다 템포가 다를 수 있다(tempo-map.js).
 */
export const clipTempo = (project, clip, source) => {
  const tempo = sourceTempo(project, source);
  if (!tempo) return null;
  const bpm = tempo.bpm / clip.ratio;
  const target = bpmAt(project, clip.start);
  return { ...tempo, source: tempo.bpm, bpm, target, match: Math.abs(bpm - target) < MATCH_TOLERANCE };
};

/** 67, 66.5, 67.04 처럼 필요한 만큼만 소수점을 붙인다. */
export const bpmText = (bpm) => String(Number(bpm.toFixed(2)));

export const TEMPO_FROM = { user: '직접 입력', name: '파일 이름', detect: '자동 추정', record: '녹음 템포' };
