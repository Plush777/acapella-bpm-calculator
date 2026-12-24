// 트랙 플러그인 처리기(AudioWorklet): Bass 부스터와 디스토션. 소리를 한 샘플씩 직접 계산한다.
// - plug-bass: 고른 높이의 저음을 키우고, 그 저음에서 만든 배음을 더한다. 소리를 늦추지 않는다.
// - plug-distortion: 소리를 키워 둥글게 누르거나(부드럽게) 잘라서(거칠게) 찌그러뜨린다. 4배 촘촘하게 계산해 원래 없던 지저분한 소리
//   (에일리어싱)를 막는다. 그 계산에 드는 만큼 소리가 늘 같은 샘플 수만큼 늦게 나오고(plugin-fx.js의 latencyOf), 섞는 원래 소리도,
//   꺼 두었을 때의 소리도 똑같이 늦춘다. 그래서 켜고 끄거나 섞는 양을 바꿔도 소리가 앞뒤로 움직이지 않는다.
// - plug-mono: 플러그인을 다 지난 모노 소리의 크기를 팬에 맞춘다. 화면에는 보이지 않는다.
// 노브 값은 AudioParam으로 받아 여기서 부드럽게 옮긴다. 귀로 맞추는 값은 plugin-fx.js의 PLUG에 있고 processorOptions로 받는다.
// 이 파일은 따로 불러오는 모듈이라(audioWorklet.addModule) 다른 파일을 import하지 않는다.

const SMOOTH = 0.02;     // 노브 값과 켜짐, 꺼짐을 옮기는 시간(초). 딱딱 끊기는 소리를 막는다.
const REST = 1;          // 들어오는 소리가 이만큼(초) 없으면 계산을 쉰다.
const BUTTER = Math.SQRT2;             // 2차 버터워스 필터의 k(1/Q). 솟지 않는다.
const BUTTER4 = [1.847759, 0.765367];  // 4차 버터워스를 2차 둘로 나눈 k

let silence = new Float32Array(128);
/** 입력의 왼쪽, 오른쪽. 한 채널이면 둘 다 그 채널이고, 이어진 소리가 없으면 무음이다. */
const stereoOf = (input, frames) => {
  if (silence.length !== frames) silence = new Float32Array(frames);
  if (!input || input.length === 0) return [silence, silence];
  return [input[0], input[1] ?? input[0]];
};

const gainOf = (db) => 10 ** (db / 20);
const param = (name) => ({ name, defaultValue: 0, automationRate: 'k-rate' });

/** 2차 상태 변수 필터(Andrew Simper의 식). 노브를 돌리는 동안 높이를 바꿔도 튀지 않는다. */
class Filter {
  constructor() {
    this.clear();
    this.tune(1000, BUTTER);
  }

  clear() {
    this.s1 = 0;
    this.s2 = 0;
  }

  /** 높이(Hz)와 k(1/Q). lift는 bell에서 키우는 크기(배율의 제곱근)다. */
  tune(hz, k, lift = 1) {
    const g = Math.tan((Math.PI * Math.min(hz, 0.45 * sampleRate)) / sampleRate);
    this.k = k / lift;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    this.up = this.k * (lift * lift - 1);
  }

  run(x) {
    const v3 = x - this.s2;
    this.v1 = this.a1 * this.s1 + this.a2 * v3;
    this.v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * this.v1 - this.s1;
    this.s2 = 2 * this.v2 - this.s2;
  }

  low(x) {
    this.run(x);
    return this.v2;
  }

  high(x) {
    this.run(x);
    return x - this.k * this.v1 - this.v2;
  }

  /** 고른 높이 둘레만 키운다. 키우는 크기가 0dB이면 들어온 소리 그대로다. */
  bell(x) {
    this.run(x);
    return x + this.up * this.v1;
  }
}

/** 줄에서 빼면('dispose' 메시지) 멈추는 처리기. 소리가 끊겨도 여운을 낼 수 있게, 그전까지는 늘 돈다. */
class Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.alive = true;
    this.port.onmessage = ({ data }) => { if (data === 'dispose') this.alive = false; };
  }
}

/**
 * 플러그인의 바탕. 덩어리(128 샘플)마다 노브 값을 목표 쪽으로 옮기고(from → to), 소리가 없으면 쉰다.
 * 꺼져 있으면(on 0) 계산하지 않고 들어온 소리를 그대로 낸다(dry). 다시 켜면 비운 자리에서 시작해 부드럽게 섞는다.
 */
class PluginProcessor extends Processor {
  constructor(options) {
    super();
    this.o = options.processorOptions;
    this.from = null;    // 이 덩어리를 시작할 때의 값 { 이름: 값 }
    this.to = null;      // 이 덩어리를 마칠 때의 값
    this.quiet = 0;      // 들어오는 소리가 없는 채로 지난 샘플 수
    this.idle = true;    // 계산을 쉬고 있어 기억한 소리를 비워 두었는지
  }

  /** 노브 값을 목표 쪽으로 옮긴다. 처음이거나 소리가 없으면 바로 목표 값에 둔다. */
  glide(parameters, frames, jump) {
    this.from = this.to;
    const step = 1 - Math.exp(-frames / (SMOOTH * sampleRate));
    this.to = {};
    for (const name of Object.keys(parameters)) {
      const target = parameters[name][0];
      const now = this.from?.[name];
      const next = now === undefined || jump ? target : now + (target - now) * step;
      this.to[name] = Math.abs(target - next) < 1e-4 ? target : next;
    }
    if (!this.from || jump) this.from = this.to;
  }

  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const [outL, outR] = outputs[0];
    const frames = outL.length;
    const input = inputs[0];
    const sound = input.some((channel) => channel.some((x) => x !== 0));
    this.quiet = sound ? 0 : this.quiet + frames;
    const resting = this.quiet > REST * sampleRate;
    this.glide(parameters, frames, resting);
    if (resting) {
      if (!this.idle) this.clear();
      this.idle = true;
      return true;   // 출력은 처음부터 무음이다.
    }
    const [inL, inR] = stereoOf(input, frames);
    const { from, to } = this;
    if (from.on || to.on) {
      this.prepare(frames);
      this.render(0, inL, outL, frames);
      this.render(1, inR, outR, frames);
      this.idle = false;
    } else {
      if (!this.idle) this.clear();
      this.idle = true;
      this.bypass(0, inL, outL, frames);
      this.bypass(1, inR, outR, frames);
    }
    return true;
  }
}

/**
 * Bass 부스터. 고른 높이(freq)를 가운데로 저음을 gain(dB)만큼 키운다.
 * 배음(harmonics)은 저음만 걸러 내 그 두 배, 세 배, 네 배 높이의 소리를 만들어 더한 것이다. 귀는 배음을 들으면 빠진 저음을 채워 듣기 때문에,
 * 저음을 내지 못하는 작은 스피커에서도 저음이 느껴진다. 저음 크기로 나눠 -1~1로 맞춘 다음 체비쇼프 다항식에 넣으므로
 * 작은 소리에서도 큰 소리에서도 배음이 저음에 견주어 같은 비율로 생긴다.
 */
class BassProcessor extends PluginProcessor {
  static get parameterDescriptors() { return ['on', 'gain', 'freq', 'harmonics', 'output'].map(param); }

  constructor(options) {
    super(options);
    this.sides = [0, 1].map(() => ({
      bell: new Filter(), band: [new Filter(), new Filter()], cut: new Filter(), top: new Filter(), peak: 0,
    }));
    this.release = Math.exp(-1 / (this.o.release * sampleRate));
  }

  clear() {
    this.sides.forEach((side) => {
      [side.bell, ...side.band, side.cut, side.top].forEach((filter) => filter.clear());
      side.peak = 0;
    });
  }

  prepare() {
    const { o, to } = this;
    this.sides.forEach(({ bell, band, cut, top }) => {
      bell.tune(to.freq, 1 / o.q, Math.sqrt(gainOf(to.gain)));
      band.forEach((filter, i) => filter.tune(to.freq * o.bandTop, BUTTER4[i]));
      cut.tune(to.freq * o.harmonicsFrom, BUTTER);
      top.tune(o.harmonicsTop, BUTTER);
    });
  }

  bypass(side, input, out) { out.set(input); }

  render(which, input, out, frames) {
    const { from, to, release } = this;
    const { second, third, fourth } = this.o;
    const side = this.sides[which];
    const { bell, band: [low1, low2], cut, top } = side;
    let { peak } = side;
    const wet = from.harmonics > 0 || to.harmonics > 0;
    const step = 1 / frames;
    const level = gainOf(from.output);
    const levelStep = (gainOf(to.output) - level) * step;
    for (let i = 0; i < frames; i += 1) {
      const at = i * step;
      const x = input[i];
      let y = bell.bell(x);
      if (wet) {
        const b = low2.low(low1.low(x));
        peak = Math.max(Math.abs(b), peak * release);
        let made = 0;
        if (peak > 1e-6) {
          const u = b / peak;
          const uu = u * u;
          made = peak * (second * (2 * uu - 1) + third * u * (4 * uu - 3) + fourth * (8 * uu * (uu - 1) + 1));
        }
        y += top.low(cut.high(made)) * (from.harmonics + (to.harmonics - from.harmonics) * at);
      }
      const on = from.on + (to.on - from.on) * at;
      out[i] = x + on * (y * (level + levelStep * i) - x);
    }
    side.peak = peak;
  }
}

/* ---------- 디스토션 ---------- */

/** 소리를 2배로 촘촘하게(Up), 다시 원래대로(Down) 바꾸는 반대역 FIR 필터의 한쪽 계수. 카이저 창을 씌운 sinc다. */
const halfband = (taps, beta) => {
  const bessel = (x) => {
    let sum = 1;
    let term = 1;
    for (let k = 1; term > 1e-12 * sum; k += 1) {
      term *= (x / (2 * k)) ** 2;
      sum += term;
    }
    return sum;
  };
  const half = 2 * taps;   // 가운데에서 창의 끝까지
  const side = Float64Array.from({ length: taps }, (_, k) => {
    const n = 2 * k + 1;
    return (Math.sin((Math.PI * n) / 2) / (Math.PI * n)) * (bessel(beta * Math.sqrt(1 - (n / half) ** 2)) / bessel(beta));
  });
  // 한쪽의 합이 1/4이어야 크기가 그대로다(가운데 1/2 + 양쪽 1/4씩).
  const sum = side.reduce((a, b) => a + b, 0);
  return side.map((c) => (c * 0.25) / sum);
};

/** 샘플 사이를 채워 2배로 촘촘하게 만든다. */
class Up {
  constructor(side, frames) {
    this.side = side;
    this.keep = 2 * side.length;
    this.line = new Float64Array(this.keep + frames);
  }

  clear() { this.line.fill(0); }

  run(input, out, frames) {
    const { side, keep, line } = this;
    const taps = side.length;
    line.copyWithin(0, frames, frames + keep);
    for (let i = 0; i < frames; i += 1) line[keep + i] = input[i];
    for (let i = 0; i < frames; i += 1) {
      const right = keep + i - taps + 1;
      let sum = 0;
      for (let k = 0; k < taps; k += 1) sum += side[k] * (line[right - 1 - k] + line[right + k]);
      out[2 * i] = 2 * sum;
      out[2 * i + 1] = line[right];
    }
  }
}

/** 2배로 촘촘한 소리에서 원래 소리가 담지 못하는 높은 소리를 걸러 내고 하나씩 건너 읽는다. shift는 0이나 1(어느 샘플을 읽을지)이다. */
class Down {
  constructor(side, frames, shift) {
    this.side = side;
    this.shift = shift;
    this.keep = 4 * side.length;
    this.line = new Float64Array(this.keep + 2 * frames);
  }

  clear() { this.line.fill(0); }

  run(input, out, frames) {
    const { side, keep, line, shift } = this;
    const taps = side.length;
    line.copyWithin(0, 2 * frames, 2 * frames + keep);
    for (let i = 0; i < 2 * frames; i += 1) line[keep + i] = input[i];
    for (let i = 0; i < frames; i += 1) {
      const mid = keep + 2 * i + shift - 2 * taps + 1;
      let sum = 0.5 * line[mid];
      for (let k = 0; k < taps; k += 1) sum += side[k] * (line[mid - 2 * k - 1] + line[mid + 2 * k + 1]);
      out[i] = sum;
    }
  }
}

/*
 * 찌그러뜨리는 곡선 둘. 곡선마다 넓이(적분, area)도 함께 둔다. 샘플의 값을 곡선에서 바로 읽지 않고, 앞 샘플에서 이 샘플까지의
 * 평균(넓이의 차이 / 거리)으로 구하면 곡선이 급하게 꺾일 때 생기는 지저분한 소리(에일리어싱)가 훨씬 줄어든다.
 */

/** 부드럽게: 진공관처럼 둥글게 누른다. 위아래를 조금 다르게 눌러(bias) 짝수 배음도 섞는다. low는 소리가 없을 때의 값(tanh bias)이다. */
const soft = (u, bias, low) => Math.tanh(u + bias) - low;
const softArea = (u, bias, low) => {
  const size = Math.abs(u + bias);
  return size + Math.log1p(Math.exp(-2 * size)) - low * u;
};

/** 거칠게: 끝을 자른다. 1 둘레(knee만큼)에서만 짧게 꺾인다. */
const hard = (u, knee) => {
  const size = Math.abs(u);
  if (size <= 1 - knee) return u;
  if (size >= 1 + knee) return Math.sign(u);
  return Math.sign(u) * (size - (size - 1 + knee) ** 2 / (4 * knee));
};
const hardArea = (u, knee) => {
  const size = Math.abs(u);
  if (size <= 1 - knee) return (size * size) / 2;
  if (size >= 1 + knee) return size - 0.5 - (knee * knee) / 6;
  return (size * size) / 2 - (size - 1 + knee) ** 3 / (12 * knee);
};
const NEAR = 1e-5;   // 이웃한 두 샘플이 이보다 가까우면 평균 대신 가운데 값을 읽는다(0으로 나누지 않게).

/**
 * 디스토션. 순서: 드라이브로 키우기 → 4배 촘촘하게 → 누르거나 자르기 → 원래대로 → 직류 빼기 → 톤(높은 소리 깎기) → 원래 소리와
 * 섞기 → 출력. 드라이브를 올려도 소리 크기가 비슷하게 남도록, 보통 크기(o.reference)의 소리가 그대로인 배율로 줄인다.
 *
 * 거칠게는 자르기 앞뒤로 두 가지를 더 한다.
 * - 저음(o.rumbleHz 아래)을 줄여서 자르고, 자른 뒤에 줄인 만큼 되살린다. 큰 저음이 다른 소리까지 끌고 잘려 벙벙해지는 것을 막으면서
 *   저음은 얇아지지 않는다.
 * - 높은 소리(o.brightHz 위)를 드라이브만큼 키워서 잘라 더 날카롭게 만든다.
 */
class DistortionProcessor extends PluginProcessor {
  static get parameterDescriptors() { return ['on', 'drive', 'hard', 'tone', 'mix', 'output'].map(param); }

  constructor(options) {
    super(options);
    const { taps, latency, beta, bias } = this.o;
    const frames = 128;
    const [first, second] = taps.map((n) => halfband(n, beta));
    this.latency = latency;
    this.low = Math.tanh(bias);
    this.slope = 1 / (1 - this.low ** 2);
    this.sides = [0, 1].map(() => ({
      up1: new Up(first, frames), up2: new Up(second, 2 * frames),
      down2: new Down(second, 2 * frames, 0), down1: new Down(first, frames, 1),
      wait: new Float64Array(latency + frames), tone: new Filter(), rumble: 0, bright: 0, dc: 0, back: 0, last: 0,
    }));
    this.pre = new Float64Array(frames);
    this.x2 = new Float64Array(2 * frames);
    this.x4 = new Float64Array(4 * frames);
    this.wet = new Float64Array(frames);
    const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
    this.poles = { rumble: pole(this.o.rumbleHz), bright: pole(this.o.brightHz), dc: pole(this.o.dcHz) };
  }

  clear() {
    this.sides.forEach((side) => {
      [side.up1, side.up2, side.down2, side.down1, side.tone].forEach((part) => part.clear());
      Object.assign(side, { rumble: 0, bright: 0, dc: 0, back: 0, last: 0 });
    });
  }

  /** 노브 값을 계산에 쓸 배율로. 되돌릴 배율은 종류(hard 0~1)마다 따로 정한다. rumble, bright는 거칠게에서만 쓴다. */
  driveOf({ drive, hard: rough }) {
    const { o } = this;
    const gain = gainOf(o.driveFrom + (o.driveTo - o.driveFrom) * drive);
    const r = o.reference;
    const softBack = r / Math.tanh(gain * r);
    const hardBack = r / hard(gain * r, o.knee);
    return { gain, back: softBack + (hardBack - softBack) * rough, rumble: o.rumble * rough, bright: o.bright * drive * rough };
  }

  prepare() {
    const { from, to } = this;
    this.start = this.driveOf(from);
    this.end = this.driveOf(to);
    this.sides.forEach(({ tone }) => tone.tune(to.tone, BUTTER));
  }

  /** 들어온 소리를 latency만큼 늦춘 줄. 원래 소리와 꺼진 동안의 소리로 쓴다. */
  delayed(which, input, frames) {
    const { wait } = this.sides[which];
    wait.copyWithin(0, frames, frames + this.latency);
    for (let i = 0; i < frames; i += 1) wait[this.latency + i] = input[i];
    return wait;
  }

  bypass(which, input, out, frames) {
    const dry = this.delayed(which, input, frames);
    for (let i = 0; i < frames; i += 1) out[i] = dry[i];
  }

  /** x4를 종류에 맞는 곡선으로 찌그러뜨린다. 종류를 바꾸는 동안은 둘을 섞어 잇는다. */
  shape(side, frames) {
    const { x4, low, slope, from, to } = this;
    const { bias, knee } = this.o;
    const smooth = from.hard < 1 || to.hard < 1;
    const rough = from.hard > 0 || to.hard > 0;
    const step = (to.hard - from.hard) / frames;
    let { last } = side;
    let softLast = smooth ? softArea(last, bias, low) : 0;
    let hardLast = rough ? hardArea(last, knee) : 0;
    for (let i = 0; i < frames; i += 1) {
      const u = x4[i];
      const gap = u - last;
      const near = gap < NEAR && gap > -NEAR;
      const middle = (u + last) / 2;
      let y = 0;
      if (smooth) {
        const area = softArea(u, bias, low);
        y = (near ? soft(middle, bias, low) : (area - softLast) / gap) * slope;
        softLast = area;
      }
      if (rough) {
        const area = hardArea(u, knee);
        const cut = near ? hard(middle, knee) : (area - hardLast) / gap;
        y = smooth ? y + (cut - y) * (from.hard + step * i) : cut;
        hardLast = area;
      }
      x4[i] = y;
      last = u;
    }
    side.last = last;
  }

  render(which, input, out, frames) {
    const { from, to, start, end, pre, x2, x4, wet, poles } = this;
    const side = this.sides[which];
    const step = 1 / frames;
    const gainStep = (end.gain - start.gain) * step;
    const rumbleStep = (end.rumble - start.rumble) * step;
    const brightStep = (end.bright - start.bright) * step;

    let { rumble, bright, dc, back } = side;
    for (let i = 0; i < frames; i += 1) {
      const x = input[i];
      rumble += poles.rumble * (x - rumble);
      bright += poles.bright * (x - bright);
      pre[i] = (x - (start.rumble + rumbleStep * i) * rumble + (start.bright + brightStep * i) * (x - bright)) * (start.gain + gainStep * i);
    }

    side.up1.run(pre, x2, frames);
    side.up2.run(x2, x4, 2 * frames);
    this.shape(side, 4 * frames);
    side.down2.run(x4, x2, 2 * frames);
    side.down1.run(x2, wet, frames);

    const dry = this.delayed(which, input, frames);
    const backStep = (end.back - start.back) * step;
    const level = gainOf(from.output);
    const levelStep = (gainOf(to.output) - level) * step;
    for (let i = 0; i < frames; i += 1) {
      const at = i * step;
      dc += poles.dc * (wet[i] - dc);
      // 줄였던 저음 되살리기: 위에서 뺀 것을 거꾸로 푼 식이라, 자르지 않은 소리는 원래대로 돌아온다.
      const cut = start.rumble + rumbleStep * i;
      const full = (wet[i] - dc + cut * (1 - poles.rumble) * back) / (1 - cut * poles.rumble);
      back += poles.rumble * (full - back);
      const y = side.tone.low(full) * (start.back + backStep * i);
      const on = from.on + (to.on - from.on) * at;
      const mix = from.mix + (to.mix - from.mix) * at;
      const x = dry[i];
      const mixed = (x + mix * (y - x)) * (level + levelStep * i);
      out[i] = x + on * (mixed - x);
    }
    Object.assign(side, { rumble, bright, dc, back });
  }
}

/* ---------- 모노 소리 ---------- */

/**
 * 플러그인을 다 지난 모노 소리의 크기를 팬에 맞춘다. 브라우저의 팬(StereoPannerNode)은 모노와 스테레오를 다르게 셈해서, 양쪽이 똑같은
 * 스테레오 소리를 같은 모노 소리보다 크게 낸다(팬이 가운데면 3dB, 끝이면 6dB). 플러그인은 늘 스테레오로 내보내므로 그대로 두면
 * 모노 트랙은 꺼 둔 플러그인을 넣기만 해도 커진다. 그래서 줄에 들어온 소리가 모노이면 팬이 더 키울 만큼 미리 줄인다.
 *
 * 입력은 둘이다: 플러그인을 다 지난 소리, 줄에 들어온 소리(모노인지만 본다). pan은 트랙의 팬(노브 + 오토메이션)이다.
 */
class MonoProcessor extends Processor {
  static get parameterDescriptors() { return [{ name: 'pan', defaultValue: 0, minValue: -1, maxValue: 1 }]; }

  constructor() {
    super();
    this.mono = null;   // 마지막에 들어온 소리가 모노였으면 1, 스테레오였으면 0. 소리가 끊긴 동안에는 여운을 위해 그대로 둔다.
  }

  process([sound, source], [out], { pan }) {
    if (!this.alive) return false;
    const before = this.mono;
    if (source.length > 1) this.mono = 0;
    else if (source[0]?.some((x) => x !== 0)) this.mono = 1;
    const to = this.mono ?? 0;
    const from = before ?? to;
    if (!from && !to) {
      sound.forEach((channel, c) => out[c].set(channel));
      return true;
    }
    const frames = out[0].length;
    for (let i = 0; i < frames; i += 1) {
      const mono = from + ((to - from) * i) / frames;   // 모노와 스테레오 클립이 섞인 트랙에서는 덩어리 하나 동안 옮겨 간다.
      const side = Math.abs(pan.length > 1 ? pan[i] : pan[0]);
      const level = 1 + mono * (0.5 / Math.cos(((1 - side) * Math.PI) / 4) - 1);
      for (let c = 0; c < sound.length; c += 1) out[c][i] = sound[c][i] * level;
    }
    return true;
  }
}

registerProcessor('plug-bass', BassProcessor);
registerProcessor('plug-distortion', DistortionProcessor);
registerProcessor('plug-mono', MonoProcessor);
