// 플레이 모드 맨 위의 박 맞춤 칸. 두 덱의 파형을 위(덱 A)아래(덱 B)로 놓고, 가운데 재생선 둘레를 크게 보인다.
//
// - 가로는 곡의 초가 아니라 실제로 흐르는 시간이다. 그래서 두 덱의 템포가 같으면 흰 박 선의 간격이 같고,
//   박이 맞으면 위아래 박 선이 한 줄로 이어진다. 템포를 바꾸면 그 덱의 파형만 늘거나 줄어든다.
// - 박 선은 SYNC와 같은 계산(dj-beats.js의 beatNear)으로 찾은 박 자리다. 템포를 모르는 곡은 파형만 그린다.
// - 오른쪽 위의 글은 두 덱의 템포와 박이 맞는지 알린다. 박 차이는 두 덱이 함께 돌 때만 센다.
// - 보기만 하는 칸이다. 자리는 덱의 파형이나 레코드판으로 옮긴다.

import { beatNear } from './dj-beats.js';

const SIDES = ['a', 'b'];
const PX_PER_SECOND = 240;  // 1초가 차지하는 폭(px). 칸이 좁으면 적어도 MIN_SECONDS는 보이게 줄인다.
const MIN_SECONDS = 3;
const ANCHOR_BEATS = 8;     // 박 자리를 이만큼(박) 벗어나면 다시 찾는다. 매 화면 찾으면 선이 떨린다.
const SAME_BPM = 0.05;      // 템포가 이만큼 안 차이면 같다고 본다.
const ON_BEAT = 0.015;      // 박 차이가 이만큼(초) 안이면 맞다고 본다.
const DIM = 0.45;           // 재생선 왼쪽(지나온 곳) 파형의 짙기

/** 값을 -size/2부터 size/2 사이로 감는다. */
const wrap = (value, size) => value - Math.round(value / size) * size;

/** 두 템포를 견줄 수 있게 theirs를 두 배나 절반으로 옮긴다(70과 140은 같은 박으로 본다). */
const fold = (mine, theirs) => {
  let value = theirs;
  while (value / mine > Math.SQRT2) value /= 2;
  while (value / mine < Math.SQRT1_2) value *= 2;
  return value;
};

/** 칸의 마크업. 덱 글자 칸은 파형 위 왼쪽에 얹는다. */
export const lanesHtml = () => `<div class="booth-lanes" title="두 덱의 파형을 실제 시간에 맞춰 위아래로 놓았습니다. 템포가 같으면 흰 박 선의 간격이 같고, 박이 맞으면 위아래 박 선이 이어집니다.">
    <canvas aria-hidden="true"></canvas>
    ${SIDES.map((side) => `<span class="deck-letter booth-lane-tag" data-side="${side}" aria-hidden="true">${side.toUpperCase()}</span>`).join('')}
    <output class="booth-lanes-state" aria-live="off"></output>
  </div>`;

/**
 * @param {HTMLElement} el lanesHtml로 그린 칸
 * @param {object} decks play-engine.js의 덱 { a, b }
 * @param {object} colors 덱의 색 { a, b }
 */
export const createLanes = (el, decks, colors) => {
  const canvas = el.querySelector('canvas');
  const state = el.querySelector('.booth-lanes-state');
  const anchors = { a: null, b: null };   // 덱마다 찾아 둔 박 자리 { song, bpm, at, beat }
  let drawn = '';

  SIDES.forEach((side) => el.querySelector(`.booth-lane-tag[data-side="${side}"]`).style.setProperty('--c', colors[side]));

  /** 덱의 곡에서 at(곡의 초) 둘레의 박 자리 하나. 템포를 모르면 null */
  const anchorOf = (side, at) => {
    const { song } = decks[side];
    if (!song?.bpm) return null;
    const beat = 60 / song.bpm;
    const now = anchors[side];
    if (now?.song === song && now.bpm === song.bpm && Math.abs(at - now.at) < ANCHOR_BEATS * beat) return now;
    anchors[side] = { song, bpm: song.bpm, at, beat, near: beatNear(song, at) };
    return anchors[side];
  };

  /** 지금 자리에서 가장 가까운 박을 지나고 흐른 실제 시간(초) */
  const sinceBeat = (side, at) => {
    const anchor = anchorOf(side, at);
    const from = anchor.near + Math.round((at - anchor.near) / anchor.beat) * anchor.beat;
    return (at - from) / decks[side].tempo;
  };

  /** 오른쪽 위의 글: 템포 차이, 박이 맞는지 */
  const stateOf = (at) => {
    const [a, b] = [decks.a, decks.b];
    if (!a.song?.bpm || !b.song?.bpm) return ['', ''];
    const mine = a.bpm();
    const theirs = fold(mine, b.bpm());
    const gap = Math.abs(mine - theirs);
    if (gap >= SAME_BPM) return [`템포 차이 ${gap.toFixed(1)} BPM`, 'off'];
    if (!a.isPlaying() || !b.isPlaying()) return ['템포 같음', 'tempo'];
    const off = wrap(sinceBeat('a', at.a) - sinceBeat('b', at.b), Math.min(60 / mine, 60 / theirs));
    if (Math.abs(off) < ON_BEAT) return ['박 맞음', 'on'];
    return [`${off > 0 ? 'A' : 'B'}가 ${Math.round(Math.abs(off) * 200) * 5}ms 앞섬`, 'off'];
  };

  /** 덱 하나를 칸 [top, top + height) 줄에 그린다. 가로 한가운데가 지금 자리 at이다. */
  const paintLane = (ctx, side, at, top, height, pps) => {
    const deck = decks[side];
    const { song } = deck;
    const { width } = canvas;
    const mid = width / 2;
    if (!song) return;
    const { tempo } = deck;
    const songAt = (x) => at + ((x - mid) / pps) * tempo;   // 칸의 x(px)가 곡의 몇 초인지
    const xOf = (t) => mid + ((t - at) / tempo) * pps;

    // 반복 구간
    if (deck.loop) {
      const [x0, x1] = [xOf(deck.loop.start), xOf(deck.loop.end)].map((x) => Math.max(0, Math.min(width, x)));
      if (x1 > x0) {
        ctx.fillStyle = 'rgb(232 197 71 / 0.18)';
        ctx.fillRect(x0, top, x1 - x0, height);
      }
    }

    // 파형: 칸마다 그 시간 안의 가장 큰 소리를 가운데에서 위아래로
    const { peaks, perPeak } = song;
    const center = top + height / 2;
    const reach = (height * 0.9) / 2;
    const past = new Path2D();
    const ahead = new Path2D();
    for (let x = 0; x < width; x += 1) {
      const p0 = Math.floor(songAt(x) / perPeak);
      const p1 = Math.max(p0 + 1, Math.floor(songAt(x + 1) / perPeak));
      if (p1 <= 0 || p0 >= peaks.length) continue;
      let max = 0;
      for (let p = Math.max(0, p0); p < Math.min(peaks.length, p1); p += 1) if (peaks[p] > max) max = peaks[p];
      const half = Math.max(0.5, Math.min(1, max) * reach);
      (x < mid ? past : ahead).rect(x, center - half, 1, half * 2);
    }
    ctx.fillStyle = colors[side];
    ctx.globalAlpha = DIM;
    ctx.fill(past);
    ctx.globalAlpha = 1;
    ctx.fill(ahead);

    // 박 선
    const anchor = anchorOf(side, at);
    if (!anchor) return;
    const line = Math.max(1, Math.round(canvas.height / 60));
    const first = Math.ceil((songAt(0) - anchor.near) / anchor.beat);
    const last = Math.floor((songAt(width) - anchor.near) / anchor.beat);
    ctx.fillStyle = 'rgb(255 255 255 / 0.85)';
    for (let k = first; k <= last; k += 1) {
      const t = anchor.near + k * anchor.beat;
      if (t >= 0 && t <= song.duration) ctx.fillRect(Math.round(xOf(t) - line / 2), top, line, height);
    }
  };

  /** 매 화면마다. at은 덱마다 지금 자리(곡의 초) { a, b } */
  const draw = (at) => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(clientWidth * scale);
    const height = Math.round(clientHeight * scale);

    const [text, kind] = stateOf(at);
    if (state.textContent !== text) state.textContent = text;
    if (state.dataset.state !== kind) state.dataset.state = kind;

    // 그대로면 다시 그리지 않는다(둘 다 멈춰 있을 때).
    const key = [width, height, ...SIDES.flatMap((side) => {
      const { song, tempo, loop } = decks[side];
      return [song?.id, song?.bpm, tempo, at[side].toFixed(4), loop?.start, loop?.end];
    })].join('|');
    if (key === drawn) return;
    drawn = key;

    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    const pps = Math.min(PX_PER_SECOND, clientWidth / MIN_SECONDS) * scale;
    const gap = Math.round(scale);
    const lane = (height - gap) / 2;
    paintLane(ctx, 'a', at.a, 0, lane, pps);
    paintLane(ctx, 'b', at.b, lane + gap, lane, pps);

    // 두 줄 사이의 금과 가운데 재생선
    ctx.fillStyle = '#0a0a0b';
    ctx.fillRect(0, lane, width, gap);
    const line = Math.max(2, Math.round(2 * scale));
    ctx.fillStyle = 'rgb(0 0 0 / 0.6)';
    ctx.fillRect(Math.round(width / 2 - line / 2) - gap, 0, line + gap * 2, height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.round(width / 2 - line / 2), 0, line, height);
  };

  return { draw };
};
