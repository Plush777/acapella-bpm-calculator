// DJ 패드의 기본 효과음. 오디오 파일 없이 Web Audio로 합성해 만든다(OfflineAudioContext).
// 실제 DJ 기기 소리와 똑같지는 않다. 더 비슷한 소리를 쓰려면 패드에 오디오 파일을 끌어 놓아 바꾼다(dj.js).

const RATE = 44100;
const PEAK = 0.5;   // 가장 큰 소리를 -6dB에 맞춘다. 음악 위에 얹어도 마스터가 넘치지 않게

/** 가장 큰 소리가 PEAK가 되게 크기를 맞춘다. */
const normalize = (buffer) => {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i]));
  }
  if (peak > 0) {
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i += 1) data[i] *= PEAK / peak;
    }
  }
  return buffer;
};

/** 길이 seconds초짜리 빈 무대를 만들고 build(ctx, out)로 소리를 그린 뒤 만든 소리를 돌려준다. */
const render = async (seconds, build) => {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const out = ctx.createGain();
  out.connect(ctx.destination);
  build(ctx, out, seconds);
  return ctx.startRendering();
};

/** 흰 잡음 소리 */
const noiseBuffer = (ctx, seconds) => {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
};

const noise = (ctx, seconds) => {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, seconds);
  return source;
};

/** 소리를 거칠게 찌그러뜨리는 곡선(에어혼, 임팩트) */
const drive = (ctx, amount) => {
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i += 1) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  shaper.curve = curve;
  return shaper;
};

/** 에어혼: 톱니파 여러 개를 화음으로 겹쳐 '빠- 빠 빠아-' 세 번 분다. */
const airHorn = () => render(1.7, (ctx, out) => {
  const shape = drive(ctx, 3);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1400;
  band.Q.value = 0.7;
  const level = ctx.createGain();
  level.gain.value = 0;
  shape.connect(band).connect(level).connect(out);
  [466, 470, 587, 698].forEach((frequency) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(frequency * 0.94, 0);
    osc.frequency.exponentialRampToValueAtTime(frequency, 0.06);
    const gain = ctx.createGain();
    gain.gain.value = 0.22;
    osc.connect(gain).connect(shape);
    osc.start(0);
    osc.stop(1.7);
  });
  [[0, 0.32], [0.42, 0.56], [0.66, 1.55]].forEach(([from, to]) => {
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(0.9, from + 0.02);
    level.gain.setValueAtTime(0.9, to - 0.05);
    level.gain.linearRampToValueAtTime(0, to);
  });
});

/** 사이렌: 높낮이가 오르내리는 덥(dub) 사이렌 */
const siren = () => render(2.4, (ctx, out) => {
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 700;
  const lfo = ctx.createOscillator();
  lfo.type = 'triangle';
  lfo.frequency.value = 2.2;
  const depth = ctx.createGain();
  depth.gain.value = 320;
  lfo.connect(depth).connect(osc.frequency);
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2600;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, 0);
  level.gain.linearRampToValueAtTime(0.35, 0.03);
  level.gain.setValueAtTime(0.35, 2.1);
  level.gain.linearRampToValueAtTime(0, 2.4);
  osc.connect(tone).connect(level).connect(out);
  [osc, lfo].forEach((node) => { node.start(0); node.stop(2.4); });
});

/** 레이저: 높은 음이 순식간에 떨어지는 '퓨웅'을 세 번 */
const laser = () => render(0.9, (ctx, out) => {
  [0, 0.24, 0.48].forEach((at) => {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2400, at);
    osc.frequency.exponentialRampToValueAtTime(140, at + 0.22);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.3, at);
    level.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    osc.connect(level).connect(out);
    osc.start(at);
    osc.stop(at + 0.25);
  });
});

/**
 * 스크래치: 판을 앞뒤로 문지를 때처럼 소리를 읽는 자리를 앞뒤로 흔든다.
 * Web Audio는 거꾸로 재생을 하지 못해, 소리 조각을 직접 계산해 채운다.
 */
const scratch = async () => {
  const seconds = 1.1;
  const length = Math.ceil(seconds * RATE);
  // 문지르는 '판 위 소리': 목소리처럼 들리게 톱니파 화음에 잡음을 조금 섞는다.
  const grain = new Float32Array(RATE);
  for (let i = 0; i < grain.length; i += 1) {
    const t = i / RATE;
    const saw = (f) => 2 * ((t * f) % 1) - 1;
    grain[i] = 0.5 * saw(180) + 0.3 * saw(271) + 0.2 * (Math.random() * 2 - 1);
  }
  const ctx = new OfflineAudioContext(2, length, RATE);
  const buffer = ctx.createBuffer(2, length, RATE);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  // 앞뒤로 네 번 문지르고(빠르게, 빠르게, 길게) 사이마다 잠깐 손을 뗀다.
  const strokes = [[0, 0.16], [0.18, 0.34], [0.4, 0.56], [0.58, 0.95]];
  let smooth = 0;
  for (let i = 0; i < length; i += 1) {
    const t = i / RATE;
    const stroke = strokes.find(([a, b]) => t >= a && t < b);
    let value = 0;
    if (stroke) {
      const [a, b] = stroke;
      const u = (t - a) / (b - a);
      const position = 0.15 + 0.12 * Math.sin(Math.PI * u) ** 2;   // 판 위의 자리(초): 앞으로 갔다가 돌아온다
      const index = position * RATE;
      const k = Math.floor(index);
      const frac = index - k;
      value = grain[k] * (1 - frac) + grain[k + 1] * frac;
      value *= Math.sin(Math.PI * u) ** 0.5;   // 손을 대고 떼는 순간을 부드럽게
    }
    smooth += (value - smooth) * 0.35;   // 바늘이 긁는 거친 맛은 남기고 귀에 거슬리는 높은 소리만 줄인다
    left[i] = smooth * 0.7;
    right[i] = smooth * 0.7;
  }
  return buffer;
};

/** 라이저: 잡음과 음이 함께 올라가며 커지는 소리. 마디 끝에서 다음 마디로 넘어갈 때 쓴다. */
const riser = () => render(3, (ctx, out, seconds) => {
  const source = noise(ctx, seconds);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 3;
  band.frequency.setValueAtTime(300, 0);
  band.frequency.exponentialRampToValueAtTime(9000, seconds);
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(110, 0);
  osc.frequency.exponentialRampToValueAtTime(880, seconds);
  const oscLevel = ctx.createGain();
  oscLevel.gain.value = 0.12;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.02, 0);
  level.gain.exponentialRampToValueAtTime(0.7, seconds - 0.05);
  level.gain.linearRampToValueAtTime(0, seconds);
  source.connect(band).connect(level);
  osc.connect(oscLevel).connect(level);
  level.connect(out);
  source.start(0);
  osc.start(0);
  osc.stop(seconds);
});

/** 다운스윕(다운리프터): 잡음이 점점 어두워지며 사라지는 소리. 큰 소리가 터진 뒤에 쓴다. */
const downlifter = () => render(2.5, (ctx, out, seconds) => {
  const source = noise(ctx, seconds);
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.Q.value = 6;
  low.frequency.setValueAtTime(12000, 0);
  low.frequency.exponentialRampToValueAtTime(150, seconds);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.6, 0);
  level.gain.exponentialRampToValueAtTime(0.001, seconds);
  source.connect(low).connect(level).connect(out);
  source.start(0);
});

/** 임팩트: 낮게 쿵 울리는 소리와 짧은 잡음 */
const impact = () => render(2.2, (ctx, out) => {
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(90, 0);
  osc.frequency.exponentialRampToValueAtTime(32, 1.6);
  const body = ctx.createGain();
  body.gain.setValueAtTime(1, 0);
  body.gain.exponentialRampToValueAtTime(0.001, 2.1);
  const shape = drive(ctx, 2);
  osc.connect(body).connect(shape);
  const hit = noise(ctx, 0.3);
  const hitTone = ctx.createBiquadFilter();
  hitTone.type = 'lowpass';
  hitTone.frequency.value = 3000;
  const hitLevel = ctx.createGain();
  hitLevel.gain.setValueAtTime(0.6, 0);
  hitLevel.gain.exponentialRampToValueAtTime(0.001, 0.25);
  hit.connect(hitTone).connect(hitLevel).connect(shape);
  const level = ctx.createGain();
  level.gain.value = 0.8;
  shape.connect(level).connect(out);
  osc.start(0);
  osc.stop(2.2);
  hit.start(0);
});

/** 박수: 잡음을 아주 짧게 세 번 친 뒤 퍼지게 */
const clap = () => render(0.6, (ctx, out) => {
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1300;
  band.Q.value = 1.2;
  const level = ctx.createGain();
  band.connect(level).connect(out);
  const source = noise(ctx, 0.6);
  source.connect(band);
  level.gain.setValueAtTime(0, 0);
  [0, 0.012, 0.024].forEach((at) => {
    level.gain.setValueAtTime(0.9, at);
    level.gain.exponentialRampToValueAtTime(0.1, at + 0.01);
  });
  level.gain.setValueAtTime(0.7, 0.034);
  level.gain.exponentialRampToValueAtTime(0.001, 0.5);
  source.start(0);
});

/**
 * 기본 패드 8개. key는 패드 자리를 기억하는 이름, name은 화면과 클립에 보이는 이름이다.
 * make()는 소리(AudioBuffer)를 만든다.
 */
export const PAD_SOUNDS = [
  { key: 'horn', name: '에어혼', make: airHorn },
  { key: 'siren', name: '사이렌', make: siren },
  { key: 'laser', name: '레이저', make: laser },
  { key: 'scratch', name: '스크래치', make: scratch },
  { key: 'riser', name: '라이저', make: riser },
  { key: 'down', name: '다운스윕', make: downlifter },
  { key: 'impact', name: '임팩트', make: impact },
  { key: 'clap', name: '박수', make: clap },
].map((sound) => ({ ...sound, make: () => sound.make().then(normalize) }));
