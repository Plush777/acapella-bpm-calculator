// 디제잉 효과 처리기 모음(AudioWorklet). 소리를 한 샘플씩 직접 계산한다.
// Web Audio 기본 노드로 만든 효과는 흔드는 빠르기가 곡 템포와 따로 놀거나(플랜저), 잡음으로 만든 울림이라
// 거칠고 밝아서(리버브) rekordbox 같은 DJ 앱과 소리가 달랐다. 그래서 여기서 직접 만든다.
// - dj-flanger, dj-phaser: 트랙마다 끼운다. 두 번째 입력이 노브 값(0~1)이다.
//   템포(bpm)와 재생 위치 기준점(at: 오디오 시각, from: 그때의 재생 위치)에 맞춰 휩쓸어,
//   마디 눈금의 0박에서 시작하고 반복할 때마다 같은 자리에서 같은 소리가 난다.
// - dj-echo, dj-reverb: 모든 트랙이 함께 쓰는 리턴. 들어온 소리의 메아리와 울림만 낸다(원래 소리는 트랙이 그대로 낸다).
// - dj-record: 레코드판. 곡의 토막을 받아 두고 손이 돌리는 빠르기대로 앞뒤로 읽는다(turntable.js가 토막을 보낸다). 트랙마다 출력 하나를 쓴다.
// - dj-deck: 믹스의 덱. 곡 전체를 받아 두고 따로 재생한다. 템포, 반복, 자리 옮기기, 레코드판을 모두 여기서 한다(play-engine.js).
// - dj-tape: 믹스의 녹음. 들어온 소리를 16비트로 바꿔 토막으로 보낸다.
// - master-limiter: 마스터 끝에 끼워 소리가 0dBFS를 넘으려는 순간에만 줄인다.
// 귀로 맞추는 값은 dj-fx.js의 FX에 있고 processorOptions로 받는다.
// 이 파일은 따로 불러오는 모듈이라(audioWorklet.addModule) 다른 파일을 import하지 않는다.

/** 템포와 재생 위치 기준점. 한 덩어리(128 샘플) 동안 같은 값이다. */
const SYNC_PARAMS = [
  { name: 'bpm', defaultValue: 120, minValue: 1, maxValue: 1000, automationRate: 'k-rate' },
  { name: 'at', defaultValue: 0, automationRate: 'k-rate' },
  { name: 'from', defaultValue: 0, automationRate: 'k-rate' },
];

const QUIET = 1e-4;   // 노브 값이 이보다 작으면 꺼진 것으로 본다.

/** 4점 에르미트 보간. 늦춘 소리를 샘플 사이에서 부드럽게 읽어 지지직 소리를 막는다. */
const hermite = (y0, y1, y2, y3, f) => {
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * f + c2) * f + c1) * f + y1;
};

let silence = new Float32Array(128);
/** 입력의 왼쪽, 오른쪽. 한 채널이면 둘 다 그 채널이고, 이어진 소리가 없으면 무음이다. */
const stereoOf = (input, frames) => {
  if (silence.length !== frames) silence = new Float32Array(frames);
  if (!input || input.length === 0) return [silence, silence];
  return [input[0], input[1] ?? input[0]];
};

/** 이 덩어리 내내 노브가 꺼져 있는지 */
const isOff = (control) => {
  if (!control) return true;
  for (let i = 0; i < control.length; i += 1) if (control[i] > QUIET) return false;
  return true;
};

/** 2의 거듭제곱 크기. 고리 버퍼의 자리를 & 한 번으로 돌린다. */
const ringSize = (length) => {
  let size = 1;
  while (size < length) size *= 2;
  return size;
};

/** 한쪽으로 기우는 1차 필터의 계수. y = (1 - a) x + a y. 주파수(Hz) 위를 깎는다. */
const onePole = (hz) => Math.exp((-2 * Math.PI * hz) / sampleRate);

/**
 * 끼우는 효과(플랜저, 페이저)의 바탕. 템포와 재생 위치에서 휩쓸기 위상을 정하고, 노브 값이 바뀔 때만 섞는 양을 다시 정한다.
 * 노브 값에서 원래 소리 크기(dry), 효과음 크기(wet), 되먹임(feedback)을 정하는 방법(mixOf)은 효과마다 따로 둔다.
 */
class InsertProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() { return SYNC_PARAMS; }

  constructor(options) {
    super();
    this.o = options.processorOptions;
    this.knob = NaN;   // mixOf가 마지막으로 계산한 노브 값. 같으면 다시 계산하지 않는다.
    this.alive = true;
    this.port.onmessage = ({ data }) => { if (data === 'dispose') this.alive = false; };
  }

  /** 노브 값이 바뀌었을 때만 섞는 양을 다시 정한다. */
  mix(value) {
    if (value === this.knob) return;
    this.knob = value;
    this.mixOf(value);
  }

  /** 이 덩어리 첫 샘플의 휩쓸기 위상(바퀴 수)과 샘플마다 늘어나는 양. cycleBeats 박에 한 바퀴 돈다. */
  sweepStart(parameters) {
    const perSecond = parameters.bpm[0] / 60 / this.o.cycleBeats;
    const position = parameters.from[0] + (currentFrame / sampleRate - parameters.at[0]);
    this.phase = position * perSecond;
    this.step = perSecond / sampleRate;
  }

  /** 다음 샘플의 휩쓸기 값: 세모 모양으로 0 → 1 → 0. 0박에서 0이다. */
  nextSweep() {
    const p = this.phase - Math.floor(this.phase);
    this.phase += this.step;
    return 1 - Math.abs(2 * p - 1);
  }
}

/**
 * 플랜저: 원래 소리에 아주 짧게 늦춘 소리를 섞고, 늦추는 시간을 박에 맞춰 오르내린다.
 * Virtual DJ Flanger(STR 가운데와 끝)를 녹음해 잰 모양을 따른다. 늦추는 시간은 사인 모양으로(두 끝에서 천천히 돌아서며)
 * 약 0.06ms와 2.7ms 사이를 오간다. 늦춘 소리는 1차 저역 필터로 고음을 조금 깎은 뒤 원래 소리에 섞고, 지연선으로도 되먹인다.
 * 되먹임이 약 0.6이라 늦춘 소리가 몇 번 더 돌며 쇳소리처럼 울린다. 저음까지 함께 휘감는다.
 * 효과음은 원래 소리에 견주어 노브 값의 제곱근만큼 섞는다(50%에서 0.71배, 100%에서 1배). 둘을 더하면 소리가 커지므로
 * 원래 소리를 노브 mixFullAt(50%)까지 dry배로 줄여 간다(그 위로는 효과음만 커진다).
 */
class FlangerProcessor extends InsertProcessor {
  constructor(options) {
    super(options);
    const size = ringSize(Math.ceil(this.o.maxDelay * sampleRate) + 8);
    this.mask = size - 1;
    this.lineL = new Float32Array(size);   // 왼쪽, 오른쪽 지연선
    this.lineR = new Float32Array(size);
    this.write = 0;
    this.tone = 1 - onePole(this.o.toneHz);   // 늦춘 소리의 고음을 깎는 1차 필터가 한 샘플에 따라가는 몫
    this.softL = 0;   // 고음을 깎은 늦춘 소리
    this.softR = 0;
  }

  /** 노브 값으로 원래 소리(dry)와 효과음(wet)의 크기를 정한다. 되먹임은 늘 feedback이다. */
  mixOf(value) {
    const { o } = this;
    const amount = Math.min(1, Math.max(0, value));
    this.dry = 1 - (1 - o.dry) * Math.min(1, amount / o.mixFullAt);
    this.wet = this.dry * Math.sqrt(amount);
  }

  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0];
    const frames = out[0].length;
    const [inL, inR] = stereoOf(inputs[0], frames);
    const control = inputs[1]?.[0];   // 노브 값. 예약한 그래프와 덱의 노브가 여기로 들어온다.
    const { mask, lineL, lineR, o, tone } = this;
    let w = this.write;
    let { softL, softR } = this;

    if (isOff(control)) {
      // 꺼져 있으면 그대로 내보낸다. 켜는 순간 바로 휩쓸 수 있게 지연선에는 계속 적는다.
      for (let i = 0; i < frames; i += 1) {
        lineL[w] = inL[i];
        lineR[w] = inR[i];
        w = (w + 1) & mask;
      }
      out[0].set(inL);
      out[1].set(inR);
      Object.assign(this, { write: w, softL: 0, softR: 0 });
      return true;
    }

    this.sweepStart(parameters);
    const shortest = Math.max(2, o.minDelay * sampleRate);   // 에르미트 보간은 2샘플보다 가까이 읽을 수 없다.
    const span = Math.max(shortest, o.maxDelay * sampleRate) - shortest;
    const { feedback } = o;
    for (let i = 0; i < frames; i += 1) {
      // 세모 값(0 → 1 → 0)을 사인 모양으로 바꿔 두 끝에서 천천히 돌아서게 한다. 샘플 수이고, 0박에서 가장 짧다.
      const delay = shortest + span * (0.5 - 0.5 * Math.cos(Math.PI * this.nextSweep()));
      const whole = Math.floor(delay);
      const frac = delay - whole;
      const r = w - whole;
      this.mix(control[i]);
      const { dry, wet } = this;

      const xl = inL[i];
      softL += tone * (hermite(lineL[(r + 1) & mask], lineL[r & mask], lineL[(r - 1) & mask], lineL[(r - 2) & mask], frac) - softL);
      lineL[w] = xl + softL * feedback;
      out[0][i] = xl * dry + softL * wet;

      const xr = inR[i];
      softR += tone * (hermite(lineR[(r + 1) & mask], lineR[r & mask], lineR[(r - 1) & mask], lineR[(r - 2) & mask], frac) - softR);
      lineR[w] = xr + softR * feedback;
      out[1][i] = xr * dry + softR * wet;

      w = (w + 1) & mask;
    }
    Object.assign(this, { write: w, softL, softR });
    return true;
  }
}

/**
 * 페이저: 모든 높이의 소리를 그대로 통과시키되 늦추는 정도만 높이마다 다르게 하는 1차 올패스 필터를 여러 단 잇고,
 * 그 소리를 원래 소리와 섞어 골(서로 지워지는 높이)을 만든다. 올패스의 높이를 박에 맞춰 오르내려 골이 물결치듯 움직인다.
 * 단 둘마다 골이 하나 생긴다. 마지막 단의 소리를 한 샘플 늦춰 앞으로 되먹여 골 사이를 솟게 한다.
 * 노브 50%는 Virtual DJ Phaser를 녹음해 잰 모양을 따른다: 6단, 높이는 로그 눈금에서 사인처럼 오르내리되 두 끝에 조금 더 머물고,
 * 되먹임은 약 0.5, 원래 소리와 효과음은 거의 같은 크기로 섞는다. 솟은 자리가 저음을 지나면 전체 소리가 커졌다 작아진다.
 * 50% 위로는 되먹임을 키우고 원래 소리를 줄여 골은 더 깊게, 골 사이는 더 뾰족하게 만든다(평균 크기는 거의 같다).
 */
class PhaserProcessor extends InsertProcessor {
  constructor(options) {
    super(options);
    this.stateL = new Float64Array(this.o.stages);   // 단마다 하나씩 기억하는 값
    this.stateR = new Float64Array(this.o.stages);
    this.backL = 0;   // 한 샘플 전 마지막 단의 소리(되먹임)
    this.backR = 0;
    this.edge = Math.tanh(this.o.flatten);
    this.on = false;
  }

  /**
   * 노브가 mixFullAt(50%)에 이를 때까지 원래 소리를 dry로 줄이고 효과음을 wet까지 키운다. 여기까지가 Virtual DJ의 소리다.
   * 그 위로는 100%에서 되먹임이 feedbackMax, 원래 소리가 dryMax, 효과음이 wetMax가 되도록 곧게 옮겨 효과를 더 세게 한다.
   */
  mixOf(value) {
    const { o } = this;
    const amount = Math.min(1, Math.max(0, value));
    const depth = Math.min(1, amount / o.mixFullAt);
    const more = Math.max(0, (amount - o.mixFullAt) / (1 - o.mixFullAt));
    this.dry = 1 - (1 - o.dry) * depth + (o.dryMax - o.dry) * more;
    this.wet = o.wet * depth + (o.wetMax - o.wet) * more;
    this.feedback = o.feedback + (o.feedbackMax - o.feedback) * more;
  }

  /** 한 채널의 한 샘플을 올패스 단에 차례로 통과시킨다. 1차 올패스: y = a v + s, s = v - a y */
  static step(state, stages, a, x) {
    let v = x;
    for (let k = 0; k < stages; k += 1) {
      const y = a * v + state[k];
      state[k] = v - a * y;
      v = y;
    }
    return v;
  }

  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0];
    const frames = out[0].length;
    const [inL, inR] = stereoOf(inputs[0], frames);
    const control = inputs[1]?.[0];
    const { o, stateL, stateR, edge } = this;

    if (isOff(control)) {
      out[0].set(inL);
      out[1].set(inR);
      this.on = false;
      return true;
    }
    if (!this.on) {
      // 다시 켤 때 오래전 값이 섞이지 않게 비운다.
      stateL.fill(0);
      stateR.fill(0);
      this.backL = 0;
      this.backR = 0;
      this.on = true;
    }

    this.sweepStart(parameters);
    const ratio = o.maxHz / o.minHz;
    const top = 0.45 * sampleRate;
    const { stages } = o;
    let { backL, backR } = this;
    let a = 0;
    for (let i = 0; i < frames; i += 1) {
      const sweep = this.nextSweep();
      // 높이는 천천히 움직이므로 계수는 8 샘플마다 구한다.
      if ((i & 7) === 0) {
        // 세모 값(0 → 1 → 0)을 사인 모양(-1 → 1 → -1)으로 바꾸고, 두 끝에 조금 더 머물게 tanh로 누른다. 0박에서 가장 낮다.
        const u = Math.tanh(o.flatten * -Math.cos(Math.PI * sweep)) / edge;
        const hz = Math.min(top, o.minHz * ratio ** (0.5 + 0.5 * u));
        const t = Math.tan((Math.PI * hz) / sampleRate);
        a = (t - 1) / (t + 1);   // 이 높이에서 90도 늦추는 1차 올패스 계수
      }
      this.mix(control[i]);
      const { dry, wet, feedback } = this;
      backL = PhaserProcessor.step(stateL, stages, a, inL[i] + feedback * backL);
      backR = PhaserProcessor.step(stateR, stages, a, inR[i] + feedback * backR);
      out[0][i] = inL[i] * dry + backL * wet;
      out[1][i] = inR[i] * dry + backR * wet;
    }
    Object.assign(this, { backL, backR });
    return true;
  }
}

/**
 * 에코(리턴): 템포에 맞춘 간격으로 메아리를 낸다. 메아리가 되풀이될 때마다 낮은 소리와 높은 소리를 조금씩 깎아
 * 점점 가늘고 어두워지며 원래 소리 뒤로 물러난다. 템포가 바뀌면 간격을 천천히 옮겨 딱 끊기는 소리를 막는다.
 */
class EchoProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [SYNC_PARAMS[0]]; }

  constructor(options) {
    super();
    const o = options.processorOptions;
    this.o = o;
    const size = ringSize(Math.ceil(o.maxSeconds * sampleRate) + 8);
    this.mask = size - 1;
    this.lineL = new Float32Array(size);
    this.lineR = new Float32Array(size);
    this.write = 0;
    this.delay = 0;   // 지금 늦추는 샘플 수. 0이면 아직 정하지 않았다.
    this.glide = 1 - Math.exp(-1 / (o.glideSeconds * sampleRate));
    this.lowA = onePole(o.lowCutHz);
    this.highA = onePole(o.highCutHz);
    this.lowL = 0;    // 깎아 낼 낮은 소리
    this.lowR = 0;
    this.highL = 0;   // 높은 소리를 깎은 소리
    this.highR = 0;
    this.alive = true;
    this.port.onmessage = ({ data }) => { if (data === 'dispose') this.alive = false; };
  }

  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0];
    const frames = out[0].length;
    const [inL, inR] = stereoOf(inputs[0], frames);
    const { o, mask, lineL, lineR, glide, lowA, highA } = this;
    const seconds = Math.min(o.maxSeconds, Math.max(0.01, (60 / parameters.bpm[0]) * o.beats));
    const target = seconds * sampleRate;
    if (!this.delay) this.delay = target;
    let { delay, write: w, lowL, lowR, highL, highR } = this;
    const fb = o.feedback;

    for (let i = 0; i < frames; i += 1) {
      delay += (target - delay) * glide;
      const whole = Math.floor(delay);
      const frac = delay - whole;
      const r = w - whole;

      let d = hermite(lineL[(r + 1) & mask], lineL[r & mask], lineL[(r - 1) & mask], lineL[(r - 2) & mask], frac);
      lowL += (1 - lowA) * (d - lowL);
      d -= lowL;
      highL += (1 - highA) * (d - highL);
      lineL[w] = inL[i] + highL * fb;
      out[0][i] = highL;

      d = hermite(lineR[(r + 1) & mask], lineR[r & mask], lineR[(r - 1) & mask], lineR[(r - 2) & mask], frac);
      lowR += (1 - lowA) * (d - lowR);
      d -= lowR;
      highR += (1 - highA) * (d - highR);
      lineR[w] = inR[i] + highR * fb;
      out[1][i] = highR;

      w = (w + 1) & mask;
    }
    Object.assign(this, { delay, write: w, lowL, lowR, highL, highR });
    return true;
  }
}

/** 고리 버퍼. tap(n)은 n 샘플 전에 적은 값, write(v)는 이번 샘플 값을 적는다(tap 다음에 부른다). */
class Ring {
  constructor(length) {
    const size = ringSize(Math.ceil(length) + 4);
    this.buf = new Float32Array(size);
    this.mask = size - 1;
    this.w = 0;
  }

  tap(n) { return this.buf[(this.w - n) & this.mask]; }

  /** 샘플 사이(n이 정수가 아닐 때)는 이웃한 두 값을 곧게 잇는다. */
  tapFrac(n) {
    const i = Math.floor(n);
    const a = this.tap(i);
    return a + (this.tap(i + 1) - a) * (n - i);
  }

  write(v) {
    this.buf[this.w] = v;
    this.w = (this.w + 1) & this.mask;
  }
}

/** 올패스: 모든 높이의 소리를 같은 크기로 통과시키고, 늦추는 정도만 흩뜨린다(울림을 빽빽하게 만든다). */
const allpass = (ring, n, g, x) => {
  const d = ring.tap(n);
  const v = x - g * d;
  ring.write(v);
  return g * v + d;
};

/** 늦추는 길이가 흔들리는 올패스. 울림 꼬리에 쇳소리 같은 줄무늬가 생기지 않게 한다. */
const allpassMod = (ring, n, g, x) => {
  const d = ring.tapFrac(n);
  const v = x - g * d;
  ring.write(v);
  return g * v + d;
};

/**
 * 리버브(리턴): Jon Dattorro의 플레이트 리버브(1997년 논문 'Effect Design Part 1'). 잡음으로 만든 울림 대신 지연선과 올패스를 고리로 이어
 * 빽빽하고 매끄러운 울림을 만든다. 울림에 넣기 전에 낮은 소리를 깎아 먹먹해지지 않게 하고,
 * 고리를 돌 때마다 높은 소리를 조금씩 줄여 꼬리가 점점 어두워지게 한다. 들어온 소리는 모노로 모으고, 울림은 좌우로 퍼진다.
 * 길이와 탭 위치는 논문의 29761Hz 기준 값을 지금 샘플레이트에 맞춰 늘인다.
 */
class ReverbProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions;
    const scale = sampleRate / 29761;
    const n = (length) => Math.max(1, Math.round(length * scale));
    this.gain = o.gain;
    this.decay = o.decay;
    this.diffuse2 = Math.min(0.5, Math.max(0.25, o.decay + 0.15));
    this.preN = Math.max(1, Math.round(o.preDelay * sampleRate));
    this.pre = new Ring(this.preN);
    this.lowA = onePole(o.lowCutHz);
    this.bandA = onePole(o.bandwidthHz);
    this.dampA = onePole(o.dampingHz);
    this.low = 0;
    this.band = 0;
    this.dampL = 0;
    this.dampR = 0;

    // 들어가는 소리를 흩뜨리는 올패스 넷
    this.inN = [142, 107, 379, 277].map(n);
    this.inRing = this.inN.map((length) => new Ring(length));
    this.inG = [0.75, 0.75, 0.625, 0.625];

    // 울림 고리. 왼쪽 절반: 흔들리는 올패스 → 지연 → 높은 소리 줄이기 → 올패스 → 지연, 오른쪽 절반도 같고 서로 엇갈려 이어진다.
    // 흔드는 폭(modMs 밀리초를 샘플 수로 바꾼다). 크게 흔들면 꼬리가 출렁이고, 작게 흔들면 고르게 이어진다.
    this.excursion = (o.modMs / 1000) * sampleRate;
    this.nL = [n(672), n(4453), n(1800), n(3720)];
    this.nR = [n(908), n(4217), n(2656), n(3163)];
    this.ringL = this.nL.map((length, i) => new Ring(i === 0 ? length + this.excursion + 2 : length));
    this.ringR = this.nR.map((length, i) => new Ring(i === 0 ? length + this.excursion + 2 : length));
    // 왼쪽, 오른쪽으로 내보낼 소리를 고리 여러 곳에서 모은다.
    this.tapL = [266, 2974, 1913, 1996, 1990, 187, 1066].map(n);
    this.tapR = [353, 3627, 1228, 2673, 2111, 335, 121].map(n);
    this.lfo = 0;
    this.lfoStep = (2 * Math.PI * 1) / sampleRate;   // 1초에 한 번 흔든다.
    this.alive = true;
    this.port.onmessage = ({ data }) => { if (data === 'dispose') this.alive = false; };
  }

  process(inputs, outputs) {
    if (!this.alive) return false;
    const out = outputs[0];
    const frames = out[0].length;
    const [inL, inR] = stereoOf(inputs[0], frames);
    const { pre, preN, inN, inRing, inG, nL, nR, ringL, ringR, tapL, tapR, decay, diffuse2, excursion } = this;
    const [l1, l2, l3, l4] = ringL;
    const [r1, r2, r3, r4] = ringR;
    let { low, band, dampL, dampR, lfo } = this;

    for (let i = 0; i < frames; i += 1) {
      // 들어온 소리: 모노로 모아 조금 늦추고, 낮은 소리를 깎고, 높은 쪽 한계를 둔다.
      pre.write((inL[i] + inR[i]) * 0.5);
      let s = pre.tap(preN + 1);
      low += (1 - this.lowA) * (s - low);
      s -= low;
      band += (1 - this.bandA) * (s - band);
      s = band;
      for (let k = 0; k < 4; k += 1) s = allpass(inRing[k], inN[k], inG[k], s);

      // 고리: 한 바퀴 전에 두 절반 끝에서 나온 소리를 엇갈려 되먹인다.
      const endL = l4.tap(nL[3]);
      const endR = r4.tap(nR[3]);
      lfo += this.lfoStep;
      if (lfo > 2 * Math.PI) lfo -= 2 * Math.PI;

      let l = s + endR * decay;
      l = allpassMod(l1, nL[0] + excursion * Math.sin(lfo), -0.7, l);
      const l2out = l2.tap(nL[1]);
      l2.write(l);
      dampL += (1 - this.dampA) * (l2out - dampL);
      l = allpass(l3, nL[2], diffuse2, dampL * decay);
      l4.write(l);   // 이 지연의 끝(endL)에서 decay를 한 번 더 곱해 오른쪽으로 넘긴다.

      let r = s + endL * decay;
      r = allpassMod(r1, nR[0] + excursion * Math.cos(lfo), -0.7, r);
      const r2out = r2.tap(nR[1]);
      r2.write(r);
      dampR += (1 - this.dampA) * (r2out - dampR);
      r = allpass(r3, nR[2], diffuse2, dampR * decay);
      r4.write(r);

      // 왼쪽은 주로 오른쪽 절반에서, 오른쪽은 왼쪽 절반에서 모은다.
      const yl = r2.tap(tapL[0]) + r2.tap(tapL[1]) - r3.tap(tapL[2]) + r4.tap(tapL[3])
        - l2.tap(tapL[4]) - l3.tap(tapL[5]) - l4.tap(tapL[6]);
      const yr = l2.tap(tapR[0]) + l2.tap(tapR[1]) - l3.tap(tapR[2]) + l4.tap(tapR[3])
        - r2.tap(tapR[4]) - r3.tap(tapR[5]) - r4.tap(tapR[6]);
      out[0][i] = yl * this.gain;
      out[1][i] = yr * this.gain;
    }
    Object.assign(this, { low, band, dampL, dampR, lfo });
    return true;
  }
}

/**
 * 마스터 리미터: 소리가 ceiling(dBFS)을 넘으려는 순간에만 크기를 줄이고, 넘지 않는 소리는 그대로 내보낸다.
 * 효과나 여러 트랙이 겹쳐 0dB을 넘어도 찌그러지지 않게 한다(DJ 앱의 마스터 리미터와 같다).
 * 소리를 lookahead만큼 늦춰 두고 다가오는 가장 큰 소리를 미리 보아, 그 소리가 나오기 전에 크기를 곧은 선으로 부드럽게 줄인다.
 * 줄인 크기는 release 동안 천천히 되돌린다. 왼쪽과 오른쪽은 같은 크기로 줄여 소리 자리가 흔들리지 않게 한다.
 * 소리는 lookahead초를 샘플 수로 바꾼 만큼(소수점 아래는 버린다) 늦게 나온다(dj-fx.js의 limiterLatency).
 */
class LimiterProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions;
    const size = Math.floor(o.lookahead * sampleRate + 1e-9) + 1;   // 미리 보는 칸 수. 늦춤은 size - 1 샘플이다.
    this.size = size;
    this.ceiling = 10 ** (o.ceilingDb / 20);
    this.back = 1 - Math.exp(-1 / (o.release * sampleRate));   // 한 샘플마다 되돌리는 비율
    this.waitL = new Float32Array(size);   // 늦춰 둔 소리. size - 1 샘플 전 것을 꺼낸다.
    this.waitR = new Float32Array(size);
    this.box = new Float64Array(size).fill(1);   // 크기를 곧은 선으로 옮기려고 size 샘플을 평균 내는 칸
    this.sum = size;
    // 다가오는 size 샘플 안에서 가장 작은 '줄일 크기'를 찾는 줄. 앞에서 뒤로 갈수록 값이 커진다.
    this.lowValue = new Float64Array(size);
    this.lowAt = new Float64Array(size);
    this.head = 0;
    this.count = 0;
    this.pos = 0;
    this.n = 0;      // 지금까지 받은 샘플 수
    this.held = 1;   // 되돌리는 중인 크기
    this.alive = true;
    this.port.onmessage = ({ data }) => { if (data === 'dispose') this.alive = false; };
  }

  process(inputs, outputs) {
    if (!this.alive) return false;
    const out = outputs[0];
    const frames = out[0].length;
    const [inL, inR] = stereoOf(inputs[0], frames);
    const { size, ceiling, back, waitL, waitR, box, lowValue, lowAt } = this;
    let { sum, head, count, pos, n, held } = this;
    for (let i = 0; i < frames; i += 1) {
      const peak = Math.max(Math.abs(inL[i]), Math.abs(inR[i]));
      const need = peak > ceiling ? ceiling / peak : 1;   // 이 샘플이 넘지 않으려면 줄여야 할 크기
      // 창(size 샘플)을 벗어난 맨 앞 값을 버리고, 뒤에서 need보다 크거나 같은 값은 버린다(가장 작은 값이 될 수 없다).
      if (count > 0 && lowAt[head] <= n - size) {
        head = head + 1 === size ? 0 : head + 1;
        count -= 1;
      }
      while (count > 0 && lowValue[(head + count - 1) % size] >= need) count -= 1;
      lowValue[(head + count) % size] = need;
      lowAt[(head + count) % size] = n;
      count += 1;
      // 줄이는 것은 바로, 되돌리는 것은 천천히
      held = Math.min(lowValue[head], held + (1 - held) * back);
      // size 샘플을 평균 내 곧은 선으로 옮긴다. 늦춰 둔 소리가 나올 때는 이미 그 소리에 맞게 줄어 있다.
      sum += held - box[pos];
      box[pos] = held;
      waitL[pos] = inL[i];
      waitR[pos] = inR[i];
      pos = pos + 1 === size ? 0 : pos + 1;
      if (pos === 0) {
        // 더하고 빼며 쌓인 오차를 털어 낸다.
        sum = 0;
        for (let k = 0; k < size; k += 1) sum += box[k];
      }
      const gain = sum / size;
      out[0][i] = waitL[pos] * gain;   // 다음 자리는 size - 1 샘플 전에 넣은 소리다.
      out[1][i] = waitR[pos] * gain;
      n += 1;
    }
    Object.assign(this, { sum, head, count, pos, n, held });
    return true;
  }
}

/* ---------- 레코드판 ---------- */

const SLOW = 0.25;       // 이보다 느리면 소리를 줄여 판이 서면 조용해지게 한다(빠르기, 1이 제 빠르기).
const FINEST = 8;        // 빠르게 돌릴 때 샘플 하나에 겹쳐 읽는 가장 많은 수
const FADING = 0.84;     // 판이 느려지며 설 때 소리 크기가 빠르기를 따라 주는 정도(빠르기의 거듭제곱). YOUDJ를 재서 맞췄다.
const SWITCH = 0.004;    // 보통 재생과 주고받을 때 겹치는 시간(초). 클립 앞뒤 페이드와 같다.

/**
 * 바늘이 판 위를 지나는 대로 소리를 낸다. 위치는 모두 프로젝트 처음부터 센 샘플 수다.
 * - hand: 손이 준 자리까지 곧게 옮겨 가며(over) 두 번 걸러 따라간다. 화면이 손의 자리를 띄엄띄엄 알려 줘도 빠르기가 고르다.
 * - end: 그 빠르기 그대로 아주 짧게 잦아든다.
 * - join: 정한 시각에 정한 자리를 제 빠르기로 지나게 이어 간 뒤, 그때 시작하는 보통 재생과 겹치며 빠진다.
 */
class RecordProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super();
    this.size = o.size;
    this.before = o.before;
    this.start = Math.round(o.when * sampleRate);
    this.pos = o.from;
    this.speed = o.speed;
    // 이미 돌던 판이면 그 빠르기에서 멈춰 가도록, 손을 조금 앞에 둔 것으로 시작한다.
    this.follow = 1 - Math.exp(-1 / (o.hand * sampleRate));
    this.mid = this.pos + o.speed / this.follow;
    this.to = this.mid + o.speed / this.follow;
    this.goal = this.to;   // 손이 있는 자리. to가 over 샘플에 걸쳐 여기로 간다.
    this.over = 0;
    this.mode = 'hand';
    this.loud = 0;         // 마지막 소리 크기
    this.level = 0;        // 늦게 시작했을 때(토막을 섞느라) 딱 소리가 나지 않게 올리는 크기
    this.began = false;
    this.chunks = new Map();
    this.alive = true;
    this.port.onmessage = ({ data }) => this.take(data);
  }

  take(data) {
    if (data.type === 'audio') this.chunks.set(data.index, data.data);
    else if (data.type === 'drop') this.chunks.delete(data.index);
    else if (data.type === 'turn') {
      this.goal = data.to;
      this.over = Math.max(1, Math.round(data.seconds * sampleRate));
    } else if (data.type === 'join') {
      this.mode = 'join';
      const until = Math.round(data.when * sampleRate);
      // 지금 자리와 빠르기에서, until에 data.to를 빠르기 1로 지나는 부드러운 길(에르미트 곡선)
      this.path = { from: this.pos, speed: this.speed, at: null, until, to: data.to };
    } else if (data.type === 'end') {
      this.mode = 'end';
      this.out = 1;
    }
  }

  /** 샘플 하나만큼 바늘을 옮긴다. frame은 지금 샘플의 시각이다. */
  next(frame) {
    if (this.mode === 'join') {
      const { path } = this;
      if (path.at === null) path.at = Math.min(frame, path.until - 1);
      const length = path.until - path.at;
      const u = (frame + 1 - path.at) / length;
      const at = u >= 1
        ? path.to + (frame + 1 - path.until)
        : ((2 * u - 3) * u * u + 1) * path.from + ((u - 2) * u + 1) * u * length * path.speed
          + (3 - 2 * u) * u * u * path.to + (u - 1) * u * u * length;
      this.speed = at - this.pos;
    } else if (this.mode === 'hand') {
      if (this.over > 0) {
        this.to += (this.goal - this.to) / this.over;
        this.over -= 1;
      }
      this.mid += (this.to - this.mid) * this.follow;
      this.speed = (this.mid - this.pos) * this.follow;
    }
    return this.pos + this.speed;
  }

  /** 지금 빠르기와 하는 일에 맞는 소리 크기. 다 끝났으면 -1 */
  gain(frame) {
    const pace = Math.abs(this.speed);
    const slow = Math.min(1, pace / SLOW);
    if (this.mode === 'join') {
      const left = 1 - (frame - this.path.until) / (SWITCH * sampleRate);
      return left > 0 ? Math.min(1, left) * (left < 1 ? 1 : slow) : -1;
    }
    if (this.mode === 'end') {
      this.out -= 1 / (SWITCH * sampleRate);
      return this.out > 0 ? this.out * this.loud : -1;   // 끝내라고 한 때의 크기에서 잦아든다
    }
    return slow;
  }

  process(_, outputs) {
    if (!this.alive) return false;
    const frames = outputs[0][0].length;
    const { size, before, chunks } = this;
    for (let i = 0; i < frames; i += 1) {
      const frame = currentFrame + i;
      if (frame < this.start) continue;
      if (!this.began) {
        this.began = true;
        this.level = frame > this.start ? 0 : 1;
      }
      const from = this.pos;
      const to = this.next(frame);
      const loud = this.gain(frame);
      if (loud < 0) {
        this.alive = false;
        return false;
      }
      if (this.mode !== 'end') this.loud = loud;
      const gain = loud * this.level;
      this.level = Math.min(1, this.level + 1 / (SWITCH * sampleRate));
      this.pos = to;
      if (!gain) continue;
      // 빠르게 돌리면 지나간 자리를 여러 번 읽어 평균 낸다. 한 점만 읽으면 높은 소리가 거칠게 접힌다.
      const pace = Math.abs(to - from);
      const count = pace < 1.5 ? 1 : Math.min(FINEST, Math.round(pace));
      for (let n = 0; n < count; n += 1) {
        const at = from + ((to - from) * n) / count;
        const index = Math.floor(at / size);
        const chunk = chunks.get(index);
        if (!chunk) continue;   // 곡 앞이거나 아직 토막을 받지 못했다
        const k = Math.floor(at - index * size);
        const f = at - index * size - k;
        const p = k + before;
        for (let t = 0; t < outputs.length; t += 1) {
          const list = chunk[t];
          if (!list) continue;
          for (let c = 0; c < list.length; c += 1) {
            const data = list[c];
            outputs[t][c][i] += (hermite(data[p - 1], data[p], data[p + 1], data[p + 2], f) * gain) / count;
          }
        }
      }
    }
    return true;
  }
}

/* ---------- 믹스의 덱 ---------- */

const EASE = 0.01;     // 손에서 떼거나 템포를 바꿨을 때 새 빠르기로 옮겨 가는 시간(초)
const REPORT = 8;      // 지금 자리를 알리는 간격(128 샘플 덩어리 수). 48kHz에서 약 21ms

/** 곡의 at번째 샘플(소수도 된다). 곡 밖은 무음이다. */
const readAt = (data, at) => {
  const k = Math.floor(at);
  if (k < 1 || k + 2 >= data.length) return 0;
  return hermite(data[k - 1], data[k], data[k + 1], data[k + 2], at - k);
};

/**
 * 덱 하나. 곡 전체(왼쪽, 오른쪽)를 갖고 있다가 빠르기(rate)대로 읽어 낸다. 자리는 모두 곡 처음부터 센 샘플 수다.
 * 하는 일(mode): stop(서 있음), play(rate로 감), brake(판이 느려지며 섬), hand(손을 따라감), cut(짧게 잦아들고 섬)
 * 자리를 건너뛸 때(옮기기, 반복)는 떠나는 자리의 소리를 짧게 겹쳐(tail) 딱 소리가 나지 않게 한다.
 */
class DeckProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super();
    this.follow = 1 - Math.exp(-1 / (o.hand * sampleRate));
    this.stopIn = o.brake * sampleRate;   // 판이 서기까지의 샘플 수
    this.ease = 1 - Math.exp(-1 / (EASE * sampleRate));
    this.fade = 1 / (SWITCH * sampleRate);
    this.data = [silence, silence];
    this.length = 0;
    this.pos = 0;
    this.speed = 0;
    this.rate = 1;
    this.mode = 'stop';
    this.playing = false;   // 손을 떼면 이어서 재생할지
    this.wait = 0;          // 이 시각(샘플)까지 기다렸다가 재생한다
    this.loop = null;
    this.loud = 0;          // 지금 소리 크기. 크기가 바뀔 일이 있으면 늘 짧게 이어서 옮긴다.
    this.fresh = 1;         // 새 자리의 소리가 들어오는 정도
    this.tail = null;       // 떠나는 자리 { pos, left(남은 크기) }
    this.serial = 0;        // 마지막으로 받은 명령의 번호. 자리를 알릴 때 함께 보내 옛 자리와 구별하게 한다.
    this.count = 0;
    this.changed = false;
    this.alive = true;
    this.port.onmessage = ({ data }) => this.take(data);
  }

  take(data) {
    this.serial = data.serial ?? this.serial;
    this.changed = true;
    if (data.type === 'load') {
      this.data = [data.channels[0], data.channels[1] ?? data.channels[0]];
      this.length = data.channels[0].length;
      Object.assign(this, { pos: 0, speed: 0, mode: 'stop', playing: false, loop: null, loud: 0, tail: null });
    } else if (data.type === 'play') {
      this.playing = true;
      if (this.mode === 'hand') return;
      if (data.from !== null) this.jump(data.from);
      if (this.mode === 'stop') {
        this.speed = this.rate;
        this.wait = data.when === null ? 0 : Math.round(data.when * sampleRate);
      }
      this.mode = 'play';
    } else if (data.type === 'stop') {
      this.playing = false;
      this.wait = 0;
      if (this.mode !== 'play') return;
      if (this.speed <= 0) {   // 거꾸로 돌리다 막 놓은 판은 곧게 느려질 것이 없어 바로 세운다
        this.mode = 'cut';
        return;
      }
      this.mode = 'brake';
      this.top = this.speed;
      this.slow = this.speed / this.stopIn;
    } else if (data.type === 'cut') {
      this.playing = false;
      if (this.mode !== 'stop') this.mode = 'cut';
    } else if (data.type === 'seek') this.jump(data.to);
    else if (data.type === 'nudge') this.shift(data.by);
    else if (data.type === 'loop') this.loop = data.loop;
    else if (data.type === 'rate') this.rate = data.rate;
    else if (data.type === 'grab') {
      // 이미 돌던 판이면 그 빠르기에서 멈춰 가도록, 손을 조금 앞에 둔 것으로 시작한다.
      this.mode = 'hand';
      this.mid = this.pos + this.speed / this.follow;
      this.to = this.mid + this.speed / this.follow;
      this.goal = this.to;
      this.over = 0;
      this.wait = 0;
    } else if (data.type === 'turn') {
      this.goal = Math.max(0, Math.min(this.length, this.goal + data.by));
      this.over = Math.max(1, Math.round(data.seconds * sampleRate));
    } else if (data.type === 'release') {
      if (this.mode === 'hand') this.mode = this.playing ? 'play' : 'cut';
    } else if (data.type === 'dispose') this.alive = false;
  }

  /** 자리를 건너뛴다. 소리가 나고 있었으면 떠나는 자리를 짧게 겹친다. */
  jump(to) {
    if (this.loud > 0) {
      this.tail = { pos: this.pos, left: this.fresh };
      this.fresh = 0;
    }
    this.pos = to;
  }

  /** 자리를 by만큼 건너뛴다. 손으로 잡고 있으면 손이 있는 자리도 함께 옮긴다. 그대로 두면 판이 손을 따라 되돌아간다. */
  shift(by) {
    this.jump(this.pos + by);
    if (this.mode !== 'hand') return;
    this.mid = Math.max(0, this.mid + by);
    this.to = Math.max(0, this.to + by);
    this.goal = Math.max(0, this.goal + by);
  }

  /** 하는 일에 맞춰 빠르기를 정하고, 그때의 소리 크기를 돌려준다. */
  step() {
    const { mode } = this;
    if (mode === 'hand') {
      if (this.over > 0) {
        this.to += (this.goal - this.to) / this.over;
        this.over -= 1;
      }
      this.mid += (this.to - this.mid) * this.follow;
      this.speed = (this.mid - this.pos) * this.follow;
    } else if (mode === 'play') {
      this.speed += (this.rate - this.speed) * this.ease;
    } else if (mode === 'brake') {
      this.speed = Math.max(0, this.speed - this.slow);
      if (this.speed === 0) this.mode = 'stop';
    }
    if (mode === 'cut' || mode === 'stop') return 0;
    const pace = Math.abs(this.speed);
    const slow = Math.min(1, pace / SLOW);
    return mode === 'brake' ? (pace / this.top) ** FADING * slow : slow;
  }

  process(_, outputs) {
    if (!this.alive) return false;
    const [left, right] = outputs[0];
    const frames = left.length;
    const idle = this.mode === 'stop' && this.loud === 0 && !this.tail;
    for (let i = 0; i < frames && !idle; i += 1) {
      if (currentFrame + i < this.wait) continue;
      const aim = this.step();
      this.loud += Math.max(-this.fade, Math.min(this.fade, aim - this.loud));
      const from = this.pos;
      const to = from + this.speed;
      this.pos = to;

      const gain = this.loud * this.fresh;
      if (gain > 0) {
        // 빠르게 돌리면 지나간 자리를 여러 번 읽어 평균 낸다. 한 점만 읽으면 높은 소리가 거칠게 접힌다.
        const pace = Math.abs(this.speed);
        const count = pace < 1.5 ? 1 : Math.min(FINEST, Math.round(pace));
        for (let n = 0; n < count; n += 1) {
          const at = from + ((to - from) * n) / count;
          left[i] += (readAt(this.data[0], at) * gain) / count;
          right[i] += (readAt(this.data[1], at) * gain) / count;
        }
      }
      if (this.tail) {
        const { tail } = this;
        left[i] += readAt(this.data[0], tail.pos) * this.loud * tail.left;
        right[i] += readAt(this.data[1], tail.pos) * this.loud * tail.left;
        tail.pos += this.speed;
        tail.left -= this.fade;
        if (tail.left <= 0) this.tail = null;
      }
      this.fresh = Math.min(1, this.fresh + this.fade);

      // 반복 끝을 지나면 처음으로 돌아간다. 판이 느려지며 서는 동안이나 손에 잡혀 있는 동안에 지나도 그렇게 한다.
      // 끝을 넘긴 채로 서면 다시 틀었을 때 반복이 풀린다.
      const { loop } = this;
      if (loop && from < loop.end && to >= loop.end) this.shift(loop.start - loop.end);

      if (this.mode === 'play') {
        if (this.pos >= this.length) {
          // 곡이 끝났다. 판을 끝 자리에 세운다.
          Object.assign(this, { pos: this.length, speed: 0, mode: 'stop', playing: false, loud: 0, tail: null });
          this.changed = true;
          break;
        }
      } else if (this.mode === 'cut' && this.loud <= 0) {
        Object.assign(this, { speed: 0, mode: 'stop', loud: 0, tail: null });
        this.changed = true;
      } else if (this.mode === 'stop' && this.loud <= 0) {
        this.changed = true;
        break;
      }
    }
    this.count += 1;
    if (this.changed || (!idle && this.count % REPORT === 0)) {
      this.changed = false;
      this.port.postMessage({
        pos: this.pos, speed: this.speed, mode: this.mode, playing: this.playing, serial: this.serial,
        frame: Math.max(currentFrame + frames, this.wait),
      });
    }
    return true;
  }
}

/* ---------- 믹스의 녹음 ---------- */

/**
 * 들어온 소리(마스터에서 나가는 소리 그대로)를 16비트로 바꿔 토막(size 샘플)마다 보낸다.
 * last는 소리가 들리는 마지막 샘플까지의 수다. 멈춘 뒤의 긴 무음을 잘라 낼 때 쓴다.
 */
class TapeProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super();
    this.size = o.size;
    this.quiet = o.quiet;
    this.box = new Int16Array(o.size * 2);
    this.at = 0;
    this.frames = 0;
    this.last = 0;
    this.done = false;
    this.port.onmessage = () => { this.done = true; };
  }

  send(done) {
    const data = done ? this.box.slice(0, this.at * 2) : this.box;
    this.port.postMessage({ data: data.buffer, frames: this.frames, last: this.last, done }, [data.buffer]);
    if (!done) this.box = new Int16Array(this.size * 2);
    this.at = 0;
  }

  process(inputs) {
    if (this.done) {
      this.send(true);
      return false;
    }
    const frames = 128;
    const [left, right] = stereoOf(inputs[0], inputs[0][0]?.length ?? frames);
    for (let i = 0; i < left.length; i += 1) {
      const l = Math.max(-1, Math.min(1, left[i]));
      const r = Math.max(-1, Math.min(1, right[i]));
      this.box[this.at * 2] = Math.round(l < 0 ? l * 0x8000 : l * 0x7fff);
      this.box[this.at * 2 + 1] = Math.round(r < 0 ? r * 0x8000 : r * 0x7fff);
      this.at += 1;
      this.frames += 1;
      if (Math.abs(l) > this.quiet || Math.abs(r) > this.quiet) this.last = this.frames;
      if (this.at === this.size) this.send(false);
    }
    return true;
  }
}

registerProcessor('dj-flanger', FlangerProcessor);
registerProcessor('dj-phaser', PhaserProcessor);
registerProcessor('dj-echo', EchoProcessor);
registerProcessor('dj-reverb', ReverbProcessor);
registerProcessor('dj-record', RecordProcessor);
registerProcessor('dj-deck', DeckProcessor);
registerProcessor('dj-tape', TapeProcessor);
registerProcessor('master-limiter', LimiterProcessor);
