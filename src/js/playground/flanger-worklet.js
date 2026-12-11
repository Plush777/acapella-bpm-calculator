// 플랜저 처리기(AudioWorklet). 소리를 한 샘플씩 직접 계산한다.
// Web Audio 기본 노드로 만든 플랜저는 흔드는 빠르기가 곡 템포와 따로 놀고, 원래 소리 위에 효과음을 얹기만 해서
// DJ 앱(rekordbox 같은)의 플랜저와 소리가 달랐다. 여기서는
// - 여러 박에 걸쳐 한 번 오르내리도록 템포에 맞추고, 재생 위치(마디 눈금)에 맞춰 늘 같은 자리에서 시작한다.
// - 늦추는 시간을 로그 눈금으로 휩쓸어, 휘감기는 소리가 높은 쪽과 낮은 쪽을 고르게 지나가게 한다.
// - 원래 소리와 효과음을 바꿔 섞어(크로스페이드) 노브를 올려도 소리가 커지지 않게 한다.
// - 노브 하나로 섞는 양과 되먹임(울림)을 함께 키운다.
// 이 파일은 따로 불러오는 모듈이라(audioWorklet.addModule) 다른 파일을 import하지 않는다.

const CYCLE_BEATS = 16;       // 한 번 오르내리는 데 드는 박 수
const MIN_DELAY = 0.0003;     // 가장 짧게 늦출 때(초)
const MAX_DELAY = 0.008;      // 가장 길게 늦출 때(초)
const MIX_FULL_AT = 0.5;      // 노브가 이 값에 이르면 원래 소리와 효과음을 반씩 섞는다(골이 가장 깊다).
const FEEDBACK_MIN = 0.2;     // 노브를 조금 올렸을 때의 되먹임
const FEEDBACK_MAX = 0.8;     // 노브 끝의 되먹임. 1에 가까울수록 쇳소리처럼 울린다.

/** 4점 에르미트 보간. 늦춘 소리를 샘플 사이에서 부드럽게 읽어 지지직 소리를 막는다. */
const hermite = (y0, y1, y2, y3, f) => {
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * f + c2) * f + c1) * f + y1;
};

class FlangerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    let size = 1;
    while (size < Math.ceil(MAX_DELAY * sampleRate) + 8) size *= 2;
    this.mask = size - 1;
    this.lines = [new Float32Array(size), new Float32Array(size)];   // 왼쪽, 오른쪽 지연선
    this.write = 0;
    this.bpm = 120;
    // 기준점: 오디오 시각 at에 재생 위치가 from(초)이다. 휩쓸기 위상을 재생 위치에 맞추는 데 쓴다.
    this.anchor = { at: 0, from: 0 };
    this.pending = [];   // 아직 오지 않은 기준점(반복 구간이 다시 시작할 때 등), at 순서
    this.alive = true;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'dispose') this.alive = false;
      if (data.bpm) this.bpm = data.bpm;
      if (data.type === 'anchor') {
        this.pending.push({ at: data.at, from: data.from });
        this.pending.sort((a, b) => a.at - b.at);
      }
    };
  }

  process(inputs, outputs) {
    if (!this.alive) return false;
    const input = inputs[0];
    const control = inputs[1]?.[0];   // 노브 값(0~1). 예약한 그래프와 DJ 칸 노브가 여기로 들어온다.
    const output = outputs[0];
    const frames = output[0].length;
    const { mask, lines } = this;
    const ratio = MAX_DELAY / MIN_DELAY;
    const cyclePerSecond = this.bpm / 60 / CYCLE_BEATS;

    for (let i = 0; i < frames; i += 1) {
      const t = (currentFrame + i) / sampleRate;
      while (this.pending.length && this.pending[0].at <= t) this.anchor = this.pending.shift();

      // 휩쓸기: 세모 모양으로 0 → 1 → 0. 마디 눈금의 0박에서 가장 짧게 늦춘다.
      const phase = (this.anchor.from + (t - this.anchor.at)) * cyclePerSecond;
      const p = phase - Math.floor(phase);
      const sweep = 1 - Math.abs(2 * p - 1);
      const delay = MIN_DELAY * ratio ** sweep * sampleRate;   // 샘플 수
      const whole = Math.floor(delay);
      const frac = delay - whole;

      const amount = control ? Math.min(1, Math.max(0, control[i])) : 0;
      // 같은 힘으로 바꿔 섞는다(반씩 섞을 때 둘 다 0.707). 소리 크기가 노브와 상관없이 거의 같다.
      const angle = 0.25 * Math.PI * Math.min(1, amount / MIX_FULL_AT);
      const feedback = amount > 0 ? FEEDBACK_MIN + (FEEDBACK_MAX - FEEDBACK_MIN) * amount : 0;
      const dryGain = Math.cos(angle);
      // 되먹임이 쌓여 커진 효과음을 원래 크기로 되돌린다.
      const wetGain = Math.sin(angle) * Math.sqrt(1 - feedback * feedback);

      for (let c = 0; c < output.length; c += 1) {
        const x = (input[c] ?? input[0])?.[i] ?? 0;
        const line = lines[c] ?? lines[0];
        const r = this.write - whole;
        const d = hermite(
          line[(r + 1) & mask],
          line[r & mask],
          line[(r - 1) & mask],
          line[(r - 2) & mask],
          frac,
        );
        line[this.write & mask] = x + d * feedback;
        output[c][i] = x * dryGain + d * wetGain;
      }
      this.write = (this.write + 1) & mask;
    }
    return true;
  }
}

registerProcessor('dj-flanger', FlangerProcessor);
