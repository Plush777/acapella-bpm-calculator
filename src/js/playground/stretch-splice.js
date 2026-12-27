// 건너뛰어 잇기: 원본을 그대로 틀다가 꼭 필요할 때만, 소리가 똑같이 이어지는 자리로 건너뛰어 길이를 맞추는 늘이기다.
// 솔로, 솔로 베이스, 솔로 보컬, 그루브 방식이 값만 바꿔 함께 쓴다(stretch-modes.js). 순수 함수이며 워커에서 돌린다.
//
// 길게 늘일 때는 조금 뒤로 돌아가 같은 소리를 한 번 더 내고, 줄일 때는 앞으로 건너뛴다. 그 길이가 음의 떨림 한 번(주기)의 배수면
// 파형이 그대로 이어져 티가 나지 않는다. 조각을 쉬지 않고 겹치는 방식은 1초에 쉰 번을 잇지만, 이 방식은 1.1배로 늘일 때 3~5번이면 된다.
//
// 어디서 얼마나 건너뛸지는 '가장 티가 덜 나는 길'을 찾아 정한다. 자리마다, 건너뛸 길이마다 두 소리가 얼마나 닮았는지 재어 두고,
// 닮지 않은 만큼, 박자가 어긋난 만큼, 자음이나 타격음을 두 번 내거나 빠뜨린 만큼을 더해 그 합이 가장 작은 길을 고른다.

import { findOnsets } from './stretch-onsets.js';

const GUIDE_RATE = 7350;        // 닮은 정도는 이쯤으로 줄인 소리로 잰다. 고른 뒤 원래 소리로 다시 맞춘다.
const GRID_SECONDS = 0.004;     // 닮은 정도를 재는 자리의 간격
const STEP_SECONDS = 0.0075;    // 건너뛸지 말지 정하는 간격
const SECTION_SECONDS = 1.2;    // 한 번에 길을 찾는 구간. 이보다 먼저 자음이나 타격음이 나오면 거기서 끊는다.
const UNITS = 96;               // 가장 멀리 건너뛰는 길이를 몇 칸의 눈금으로 나눌지
const QUIET_DB = -45;           // 큰 소리보다 이만큼 작으면 아무 데서나 이어도 들리지 않는 것으로 본다

const JUMP_COST = 0.03;         // 건너뛰는 일 하나의 값. 닮은 정도가 비슷하면 덜 자주, 길게 건너뛰게 한다.
const BREAK_COST = 3;           // 자음이나 타격음을 두 번 내거나 빠뜨리는 값
const LATE_COST = 0.3;          // 자음이나 타격음이 tight만큼 어긋난 값
const DRIFT_COST = 0.004;       // 그 밖의 자리에서 가장 많이 어긋난 채로 STEP_SECONDS를 보내는 값

/** 소리를 by분의 1로 줄인다. 높은 소리가 접혀 들어오지 않게 삼각형으로 고르게 섞는다. */
const shrink = (x, by) => {
  const out = new Float32Array(Math.floor(x.length / by));
  const weights = Float32Array.from({ length: 2 * by - 1 }, (_, i) => (by - Math.abs(i - by + 1)) / (by * by));
  for (let k = 0; k < out.length; k += 1) {
    const from = k * by - (by >> 1);
    let sum = 0;
    for (let i = Math.max(0, -from); i < weights.length && from + i < x.length; i += 1) sum += x[from + i] * weights[i];
    out[k] = sum;
  }
  return out;
};

const energyOf = (list) => list.reduce((sum, value) => sum + value * value, 0);

/** 닮은 정도를 잴 소리들. 스테레오는 가운데와 옆으로 나누고, 옆이 거의 없으면 가운데만 쓴다. */
const guidesOf = (channels, by, emphasis) => {
  let guides = channels.map((channel) => shrink(channel, by));
  if (guides.length === 2) {
    const [left, right] = guides;
    const middle = left.map((value, i) => (value + right[i]) / 2);
    const side = left.map((value, i) => (value - right[i]) / 2);
    guides = energyOf(side) < energyOf(middle) * 0.01 ? [middle] : [middle, side];
  }
  // 낮은 음의 힘에 끌려가지 않고 목소리의 결까지 맞는 자리를 찾게 높은 소리를 조금 키운다.
  return guides.map((list) => list.map((value, i) => value - emphasis * (i ? list[i - 1] : 0)));
};

/**
 * 자리마다, 건너뛸 길이마다 두 소리가 얼마나 다른지(0이면 똑같다, 1이면 상관없는 소리다)를 셈해 두는 표.
 * @param {object} options guides: 줄인 소리들. back: 뒤로 돌아가는지. grid: 자리의 간격. parts: 견줄 길이가 grid의 몇 배인지.
 *   froms, tos: 눈금마다 거기에 드는 길이(줄인 소리의 샘플 수)의 처음과 끝
 */
const createTable = ({ guides, back, grid, parts, froms, tos }) => {
  const bins = froms.length;
  const span = parts * grid;
  const first = Math.max(1, froms[0] - 1);      // 봉우리의 높이를 어림하느라 양옆으로 하나씩 더 잰다
  const count = tos[bins - 1] + 2;
  const size = guides[0].length;
  const sums = new Float64Array(size + 1);
  guides.forEach((list) => {
    for (let i = 0; i < size; i += 1) sums[i + 1] += list[i] * list[i];
  });
  for (let i = 0; i < size; i += 1) sums[i + 1] += sums[i];
  const energy = (from) => sums[Math.min(size, Math.max(0, from + span))] - sums[Math.min(size, Math.max(0, from))];

  // 조용한 소리로 볼 크기. 1/20초쯤마다 재어 위에서 5% 자리의 값을 큰 소리로 본다.
  const wide = span * 4;
  const levels = Float64Array.from({ length: Math.max(1, Math.floor(size / wide)) }, (_, k) => (sums[Math.min(size, (k + 1) * wide)] - sums[k * wide]) / wide).sort();
  const floor = Math.max(levels[Math.floor((levels.length - 1) * 0.95)] * 10 ** (QUIET_DB / 10), 1e-12) * span;

  // 한 칸(grid)씩 곱해 더한 값을 간직해 두고 이어진 칸을 더해 쓴다. 자리를 옮겨도 겹치는 칸을 다시 곱하지 않는다.
  const pieces = new Map();
  const pieceOf = (cell) => {
    const known = pieces.get(cell);
    if (known) return known;
    const piece = new Float32Array(count);
    const from = Math.max(0, cell * grid);
    const to = Math.min(size, (cell + 1) * grid);
    guides.forEach((list) => {
      for (let lag = first; lag < count; lag += 1) {
        const shift = back ? -lag : lag;
        const end = Math.min(to, size - shift);
        let sum = 0;
        for (let i = Math.max(from, -shift); i < end; i += 1) sum += list[i] * list[i + shift];
        piece[lag] += sum;
      }
    });
    pieces.set(cell, piece);
    return piece;
  };

  const rows = new Map();
  const alike = new Float32Array(count + 1);
  const every = Uint16Array.from({ length: bins }, (_, bin) => bin);

  /** 자리 cell에서 눈금마다 다른 정도(costs)와, 볼 만한 눈금(picks: 둘레보다 닮은 곳과 고르게 고른 몇 곳) */
  const rowOf = (cell) => {
    const known = rows.get(cell);
    if (known) return known;
    alike.fill(0);
    for (let part = 0; part < parts; part += 1) {
      const piece = pieceOf(cell + part);
      for (let lag = first; lag < count; lag += 1) alike[lag] += piece[lag];
    }
    const from = cell * grid;
    const own = energy(from);
    for (let lag = first; lag < count; lag += 1) {
      alike[lag] = (alike[lag] + floor) / Math.sqrt((own + floor) * (energy(back ? from - lag : from + lag) + floor));
    }
    const costs = new Float32Array(bins);
    for (let bin = 0; bin < bins; bin += 1) {
      let best = -1;
      for (let lag = froms[bin]; lag <= tos[bin]; lag += 1) {
        // 눈금 사이에 있는 봉우리의 높이를 옆의 두 값으로 어림한다. 그러지 않으면 떨림의 길이가 눈금과 어긋난 음이 덜 닮은 것으로 보인다.
        let value = alike[lag];
        const low = alike[lag - 1];
        const high = alike[lag + 1];
        const bend = 2 * value - low - high;
        if (value >= low && value >= high && bend > 0) value += (high - low) ** 2 / (8 * bend);
        if (value > best) best = value;
      }
      costs[bin] = Math.max(0, 1 - best);
    }
    // 조용하면 어디로 건너뛰어도 되므로 박자를 정확히 맞출 수 있게 모두 본다.
    const picks = isQuiet(from) ? every
      : every.filter((bin) => bin % 8 === 0 || ((bin === 0 || costs[bin] <= costs[bin - 1]) && (bin === bins - 1 || costs[bin] <= costs[bin + 1])));
    const row = { costs, picks };
    rows.set(cell, row);
    return row;
  };

  /** cell보다 앞자리는 다시 보지 않으므로 버린다. */
  const forget = (cell) => {
    [pieces, rows].forEach((map) => {
      for (const key of map.keys()) {
        if (key >= cell) break;
        map.delete(key);
      }
    });
  };

  /** 자리 from(줄인 소리의 샘플)부터 견줄 길이만큼이 조용한지 */
  const isQuiet = (from) => energy(Math.round(from)) < floor;

  return { rowOf, forget, isQuiet };
};

/** a에서 시작하는 소리와 b에서 시작하는 소리가 얼마나 닮았는지(1이면 똑같다). 모든 채널을 함께 잰다. */
const likeness = (channels, a, b, length) => {
  let dot = 0;
  let one = 1e-9;
  let two = 1e-9;
  channels.forEach((x) => {
    const to = Math.min(length, x.length - a, x.length - b);
    for (let i = Math.max(0, -a, -b); i < to; i += 1) {
      const p = x[a + i];
      const q = x[b + i];
      dot += p * q;
      one += p * p;
      two += q * q;
    }
  });
  return dot / Math.sqrt(one * two);
};

/**
 * 건너뛸 자리를 정한다.
 * @returns {{ jumps: { at: number, from: number, to: number, alike: number }[], outputLength: number, fadeLength: number }}
 *   at: 늘인 소리의 자리, from: 거기서 틀던 원본의 자리, to: 옮겨 갈 원본의 자리, alike: 두 소리가 닮은 정도
 */
const planJumps = (channels, ratio, sampleRate, options) => {
  const { shortest, longest, fade, drift, hold, tight, emphasis = 0.6, onsets: onsetOptions } = options;
  const samples = (seconds) => Math.round(seconds * sampleRate);
  const inputLength = channels[0].length;
  const outputLength = Math.max(1, Math.round(inputLength * ratio));
  const back = ratio > 1;             // 늘일 때는 뒤로 돌아가고 줄일 때는 앞으로 건너뛴다
  const way = back ? -1 : 1;
  const pull = 1 - 1 / ratio;         // 그대로 틀면 한 샘플마다 원본이 제자리에서 벗어나는 만큼

  const by = Math.max(1, Math.round(sampleRate / GUIDE_RATE));
  const step = samples(STEP_SECONDS);
  const fadeLength = samples(fade);
  const holdLength = samples(hold);
  const rest = Math.ceil(fadeLength / step);       // 한 번 건너뛰면 이만큼(칸) 지나야 다시 건너뛸 수 있다
  const pulled = Math.abs(pull) * rest * step;     // 그동안 벗어나는 만큼
  // 많이 늘이거나 줄일 때는 겹치는 동안에도 크게 벗어나므로 더 멀리 건너뛰게 한다.
  const reach = Math.max(samples(longest), 2 * pulled);
  const range = Math.max(samples(drift), 0.6 * reach + pulled);

  // 건너뛸 길이와 벗어난 정도는 unit 샘플을 한 눈금으로 잰다.
  const unit = Math.max(1, Math.round(reach / UNITS));
  const shortestUnits = Math.max(1, Math.round(samples(shortest) / unit));
  const bins = Math.max(1, Math.round(reach / unit) - shortestUnits + 1);
  const units = Int32Array.from({ length: bins }, (_, bin) => shortestUnits + bin);
  const froms = Int32Array.from(units, (value) => Math.max(1, Math.round(((value - 0.5) * unit) / by)));
  const tos = froms.map((from, bin) => Math.max(from, Math.round(((units[bin] + 0.5) * unit) / by) - 1));

  const grid = Math.max(1, Math.round((GRID_SECONDS * sampleRate) / by));
  const table = createTable({ guides: guidesOf(channels, by, emphasis), back, grid, parts: Math.max(1, Math.round(fadeLength / by / grid)), froms, tos });

  // 소리의 처음과 끝도 시작 자리처럼 다룬다. 처음은 온전히 내고 끝은 정확히 맞춘다.
  const onsets = [
    { at: 0, strength: 1 },
    ...findOnsets(channels, sampleRate, onsetOptions).filter(({ at }) => at > holdLength),
    { at: inputLength, strength: 4 },
  ];
  const half = Math.ceil(range / unit);
  const states = 2 * half + 1;

  /**
   * 늘인 소리의 from부터 to까지에서 가장 싼 길을 찾는다. shift는 지금 '트는 원본의 자리 - 늘인 소리의 자리'다.
   * 칸 k의 상태 j는 그 값이 shift + (base[k] + j) * unit인 것이다. 제자리가 늘 한가운데(half) 오게 base를 옮긴다.
   */
  const findPath = ({ from, to, shift, anchor, before }) => {
    const count = Math.max(1, Math.floor((to - from) / step));
    const timeOf = (k) => (k === count ? to : from + k * step);
    const base = Int32Array.from({ length: count + 1 }, (_, k) => Math.round((-pull * timeOf(k) - shift) / unit) - half);
    const errorOf = (k, j) => shift + (base[k] + j) * unit + pull * timeOf(k);   // 제자리에서 벗어난 만큼
    const costs = Array.from({ length: count + 1 }, () => new Float32Array(states).fill(Infinity));
    const came = Array.from({ length: count + 1 }, () => new Uint16Array(states));   // 0이면 그대로 온 것, 아니면 건너뛴 눈금 + 1
    costs[0][Math.min(states - 1, Math.max(0, -base[0]))] = 0;

    for (let k = 0; k < count; k += 1) {
      const now = costs[k];
      const next = costs[k + 1];
      const slide = base[k] - base[k + 1];
      const land = k + rest;
      const landing = land <= count ? costs[land] : null;
      const landSlide = landing ? base[k] - base[land] : 0;
      const time = from + k * step;
      let mark = before;
      for (let j = 0; j < states; j += 1) {
        if (now[j] === Infinity) continue;
        const place = time + shift + (base[k] + j) * unit;
        const stay = now[j] + DRIFT_COST * (errorOf(k, j) / range) ** 2;
        const same = j + slide;
        if (same >= 0 && same < states && stay < next[same]) {
          next[same] = stay;
          came[k + 1][same] = 0;
        }
        if (!landing) continue;

        // 건너뛰는 사이에 시작 자리가 끼면 그 소리가 두 번 나거나 사라진다. 끼지 않는 가장 먼 거리(room)를 찾는다.
        // 원본의 처음보다 앞이나 끝보다 뒤로는(wall) 갈 수 없다.
        const edge = back ? place + fadeLength : place - holdLength;
        while (mark > 0 && onsets[mark].at > edge) mark -= 1;
        while (mark + 1 < onsets.length && onsets[mark + 1].at <= edge) mark += 1;
        const near = back || mark + 1 === onsets.length ? onsets[mark] : onsets[mark + 1];
        const room = back ? place - near.at - holdLength : near.at - place - fadeLength;
        const wall = back ? place : inputLength - fadeLength - place;
        const broken = BREAK_COST * near.strength;

        const { costs: unlike, picks } = table.rowOf(Math.round(place / by / grid));
        for (let i = 0; i < picks.length; i += 1) {
          const bin = picks[i];
          const length = units[bin] * unit;
          if (length > wall) break;
          const target = j + landSlide + way * units[bin];
          if (target < 0 || target >= states) continue;
          const total = stay + JUMP_COST + unlike[bin] + (length > room ? broken : 0);
          if (total < landing[target]) {
            landing[target] = total;
            came[land][target] = bin + 1;
          }
        }
      }
      if (k % 8 === 0) table.forget(Math.floor((time + shift + base[k] * unit) / by / grid) - 1);
    }

    let best = -1;
    let bestCost = Infinity;
    for (let j = 0; j < states; j += 1) {
      const error = errorOf(count, j);
      const total = costs[count][j] + (anchor ? LATE_COST * anchor.strength * (error / samples(tight)) ** 2 : 10 * DRIFT_COST * (error / range) ** 2);
      if (total < bestCost) {
        bestCost = total;
        best = j;
      }
    }
    const path = [];
    for (let k = count, j = best; best >= 0 && k > 0;) {
      const bin = came[k][j] - 1;
      const start = bin < 0 ? k - 1 : k - rest;
      j += base[k] - base[start] - (bin < 0 ? 0 : way * units[bin]);
      if (bin >= 0) path.push({ at: from + start * step, move: way * units[bin] * unit });
      k = start;
    }
    return path.reverse();
  };

  const jumps = [];
  let shift = 0;
  let passed = 0;   // 지금까지 지나온 마지막 시작 자리
  for (let from = 0, to; from < outputLength; from = to) {
    const timeOfOnset = (index) => (index < onsets.length - 1 ? Math.round(onsets[index].at * ratio) : outputLength);
    while (passed + 1 < onsets.length - 1 && timeOfOnset(passed + 1) <= from) passed += 1;
    // 시작 자리가 구간 끝 바로 뒤에 있으면 거기까지 함께 본다. 남은 자리가 너무 짧으면 어긋난 것을 고칠 틈이 없다.
    const anchored = timeOfOnset(passed + 1) <= from + samples(SECTION_SECONDS * 1.25);
    to = anchored ? timeOfOnset(passed + 1) : from + samples(SECTION_SECONDS);
    const path = findPath({ from, to, shift, anchor: anchored ? onsets[passed + 1] : null, before: passed });

    // 고른 길을 원래 소리로 다시 맞춰 확정한다. 눈금 사이의 딱 맞는 자리를 찾으므로 계획과 조금씩 달라진다.
    // 그 차이는 조용한 자리에서 건너뛸 때 되돌리고, 그런 자리가 없으면 다음 구간이 이어받아 고친다.
    let planned = shift;
    path.forEach(({ at, move }, i) => {
      planned += move;
      const place = at + shift;
      const last = to === outputLength && i === path.length - 1;
      const quiet = table.isQuiet(place / by) && table.isQuiet((place + planned - shift) / by);
      let best = move;
      if (last) best = inputLength - outputLength - shift;   // 마지막에는 소리의 끝을 정확히 맞춘다
      else if (quiet) best = planned - shift;
      let alike = likeness(channels, place, place + best, fadeLength);
      if (!last && !quiet) {
        const slack = Math.ceil(unit * 0.6);
        for (let tried = move - slack; tried <= move + slack; tried += 1) {
          const value = likeness(channels, place, place + tried, fadeLength);
          if (value > alike) {
            alike = value;
            best = tried;
          }
        }
      }
      jumps.push({ at, from: place, to: place + best, alike });
      shift += best;
    });
  }
  return { jumps, outputLength, fadeLength };
};

/** 계획대로 이어 붙인다. 겹치는 동안 두 소리가 닮지 않은 만큼 작아지는 것을 되돌려 크기를 고르게 한다. */
const assemble = (channel, { jumps, outputLength, fadeLength }) => {
  const out = new Float32Array(outputLength);
  let at = 0;
  let from = 0;
  const copyUntil = (end) => {
    if (end > at) out.set(channel.subarray(Math.min(channel.length, from), Math.min(channel.length, from + end - at)), at);
  };
  jumps.forEach((jump) => {
    copyUntil(jump.at);
    const alike = Math.max(0, jump.alike);
    const length = Math.min(fadeLength, outputLength - jump.at);
    for (let i = 0; i < length; i += 1) {
      const next = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / fadeLength);
      const old = 1 - next;
      const gain = 1 / Math.sqrt(old * old + next * next + 2 * old * next * alike);
      out[jump.at + i] = gain * (old * (channel[jump.from + i] ?? 0) + next * (channel[jump.to + i] ?? 0));
    }
    at = jump.at + length;
    from = jump.to + length;
  });
  copyUntil(outputLength);
  return out;
};

/**
 * channels를 ratio배 길이로 만든다.
 * @param {Float32Array[]} channels
 * @param {object} options 시간은 모두 초다.
 *   shortest, longest: 건너뛸 길이. 낮은 음일수록 길어야 떨림 한 번이 들어간다.
 *   fade: 두 소리를 겹치는 길이. drift: 제자리에서 벗어나도 되는 만큼. hold: 시작 자리 뒤로 그대로 둘 길이. tight: 시작 자리가 이만큼 어긋나면 안 된다.
 *   emphasis: 닮은 정도를 잴 때 높은 소리를 키우는 정도(0~1). onsets: 시작 자리를 찾는 값(stretch-onsets.js)
 * @returns {Float32Array[]}
 */
export const spliceStretch = (channels, ratio, sampleRate, options) => {
  const plan = planJumps(channels, ratio, sampleRate, options);
  return channels.map((channel) => assemble(channel, plan));
};
