// 레코드판 소리. 판을 손으로 돌리거나(스크래치) 판이 느려지며 설 때, 그 빠르기 그대로 곡을 앞뒤로 읽어 낸다.
//
// 보통 재생은 클립마다 정해진 빠르기로 예약해 두는 방식이라 거꾸로 돌리거나 손을 따라갈 수 없다. 그래서 판을 잡는 동안에는
// 예약한 소리를 멈추고, 여기서 트랙마다 소리를 짧은 토막으로 섞어 처리기(dj-worklet.js의 dj-record)에 보낸다.
// 토막은 트랙 채널의 입력으로 들어가므로 EQ, 페이더, 디제잉 효과가 그대로 걸린다.
// 플레이 모드의 덱(play-engine.js)은 곡 전체를 처리기에 넘겨 두고 돌려서 토막을 쓰지 않는다. 판이 서는 시간과 손을 따라가는 빠르기만 함께 쓴다.

import { CLIP_GAIN, dbAt, isFlat } from './envelope.js';
import { clipEnd, dbToGain } from './project.js';

// YOUDJ에서 나가는 소리를 재서 맞춘 값이다(2026-12-17, 1000Hz 시험음).
export const RECORD = {
  brake: 0.75,    // 정지를 누르고 판이 서기까지(초). 빠르기가 곧은 선으로 줄고 소리 크기도 따라 준다.
  hand: 0.015,    // 판이 손을 따라가는 시간(초). 두 번 거르므로 손보다 두 배쯤 늦고, 잡으면 약 0.06초 만에 선다.
};

const CHUNK = 0.25;     // 처리기에 보내는 토막 하나의 길이(초). 길면 잡는 순간 섞느라 화면이 멈칫한다.
const AHEAD = 8;        // 바늘 앞뒤로 미리 보내 두는 토막 수. 판을 빠르게 튕겨도 소리가 비지 않게 한다.
const KEEP = 24;        // 바늘에서 이보다 먼 토막은 버린다. 곡 전체를 훑어도 메모리가 늘지 않게 한다.
const PAUSE = 0.1;      // 손의 자리가 이보다 뜸하게 오면 멈췄다가 다시 돌린 것으로 본다(초).
const EDGE = 0.004;     // 클립 앞뒤의 짧은 페이드(초). 보통 재생과 같다.
const GAIN_STEP = 64;   // 클립 게인 그래프는 이만큼(샘플)마다 읽고 그 사이는 곧게 잇는다.

// 처리기가 샘플 사이를 네 점으로 이을 때 토막 바깥을 보지 않게, 토막 앞에 1개, 뒤에 2개를 겹쳐 둔다.
const BEFORE = 1;
const AFTER = 2;

/**
 * 손의 자리가 올 때마다 부르면, 그 자리까지 몇 초에 걸쳐 옮겨 갈지 알려 준다. 손의 자리가 오는 간격의 평균에 맞춘다.
 * 두 개가 한꺼번에 오거나 하나가 늦어도 빠르기가 튀지 않게 한다.
 */
export const createHandPace = () => {
  let last = -Infinity;
  let every = 1 / 60;
  return () => {
    const now = performance.now();
    const gap = (now - last) / 1000;
    last = now;
    if (gap < PAUSE) every += (gap - every) * 0.2;
    return every * 1.2;
  };
};

/**
 * 트랙 하나의 소리를 first번째 샘플부터 frames개 섞는다. 채널 수가 1이면 모노 하나, 2면 왼쪽과 오른쪽이다. 소리가 없으면 null.
 * 재생 중인 클립과 같은 소리가 나야 한다(engine.js의 scheduleClip).
 */
const mixChunk = (clips, library, rate, first, frames, channels) => {
  let out = null;
  clips.forEach((clip) => {
    const audio = library.bufferFor(clip);
    const from = Math.max(0, Math.ceil(clip.start * rate) - first);
    const to = Math.min(frames, Math.floor(clipEnd(clip) * rate) - first);
    if (!audio || to <= from) return;
    out ??= Array.from({ length: channels }, () => new Float32Array(frames));
    const { buffer, ready } = audio;
    const step = (ready ? 1 : 1 / clip.ratio) * (buffer.sampleRate / rate);   // 샘플 하나마다 원본에서 나아가는 칸
    const start = (clip.offset - clip.start) * step * rate;                   // 프로젝트 0초가 원본의 몇 번째 칸인지
    const flat = isFlat(clip.gain);
    const gainAt = (i) => (flat ? 1 : dbToGain(dbAt(clip.gain, clip.offset + (first + i) / rate - clip.start, CLIP_GAIN)));
    const edge = EDGE * rate;
    const head = clip.start * rate - first;
    const tail = clipEnd(clip) * rate - first;
    // 모노 클립을 스테레오로 낼 때는 보통 재생에서 팬 노브가 하는 것처럼 양쪽에 나눠 싣는다(가운데 -3dB).
    const spread = buffer.numberOfChannels === 1 && channels === 2 ? Math.SQRT1_2 : 1;
    out.forEach((data, c) => {
      const source = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
      for (let block = from; block < to; block += GAIN_STEP) {
        const end = Math.min(to, block + GAIN_STEP);
        const g0 = gainAt(block) * spread;
        const slope = flat ? 0 : (gainAt(end) * spread - g0) / (end - block);
        const inner = block >= head + edge && end <= tail - edge;   // 앞뒤 페이드가 걸리지 않는 곳
        for (let i = block; i < end; i += 1) {
          const at = start + (first + i) * step;
          const k = Math.floor(at);
          if (k < 0 || k + 1 >= source.length) continue;
          const value = (source[k] + (source[k + 1] - source[k]) * (at - k)) * (g0 + slope * (i - block));
          data[i] += inner ? value : value * Math.min(1, (i - head) / edge, (tail - i) / edge);
        }
      }
    });
  });
  return out;
};

/**
 * 판 하나를 올린다. near(초) 둘레의 소리를 먼저 섞어 두고, spin을 불러야 소리가 난다. 섞는 데 걸리는 시간은 트랙 수에 따라
 * 달라서, 다 섞은 뒤에 이어받을 시각을 정하게 나눴다. inputs는 트랙 id마다 소리를 넣을 노드(트랙 채널의 입력)다.
 */
export const createRecord = ({ context, library, project, inputs, near }) => {
  const rate = context.sampleRate;
  const size = Math.round(CHUNK * rate);
  const tracks = project.tracks.filter((track) => inputs.has(track.id)).map((track) => {
    const clips = project.clips.filter((clip) => clip.trackId === track.id);
    // 모노 클립만 있으면 모노로 보낸다. 팬 노브가 모노와 스테레오를 다르게 다루므로 재생할 때와 같게 한다.
    const mono = clips.every((clip) => (library.get(clip.sourceId)?.buffer.numberOfChannels ?? 1) === 1);
    return { id: track.id, clips, channels: mono ? 1 : 2 };
  }).filter(({ clips }) => clips.length);
  if (!tracks.length) return null;

  let node = null;
  const waiting = [];   // 판이 돌기 전에 섞어 둔 토막
  const post = (message, transfer = []) => (node ? node.port.postMessage(message, transfer) : waiting.push([message, transfer]));

  const sent = new Set();
  const send = (index) => {
    if (index < 0 || sent.has(index)) return false;
    sent.add(index);
    const data = tracks.map(({ clips, channels }) => (
      mixChunk(clips, library, rate, index * size - BEFORE, size + BEFORE + AFTER, channels)));
    post({ type: 'audio', index, data }, data.flatMap((list) => list?.map((channel) => channel.buffer) ?? []));
    return true;
  };

  /** 바늘이 at(초)에 있을 때 들을 토막을 가까운 것부터 보낸다. 한 번에 count개까지만 섞어 화면이 끊기지 않게 한다. */
  const feed = (at, count = 2) => {
    const center = Math.floor((at * rate) / size);
    let left = count;
    for (let far = 0; far <= AHEAD && left > 0; far += 1) {
      [center + far, center - far].forEach((index) => { if (left > 0 && send(index)) left -= 1; });
    }
    sent.forEach((index) => {
      if (Math.abs(index - center) <= KEEP) return;
      sent.delete(index);
      post({ type: 'drop', index });
    });
  };
  feed(near);

  /** 오디오 시각 when에 from(초)에서 speed 빠르기로 돌고 있는 것으로 시작한다. */
  const spin = (when, from, speed) => {
    node = new AudioWorkletNode(context, 'dj-record', {
      numberOfInputs: 0,
      numberOfOutputs: tracks.length,
      outputChannelCount: tracks.map(({ channels }) => channels),
      processorOptions: { size, before: BEFORE, when, from: from * rate, speed, hand: RECORD.hand },
    });
    tracks.forEach(({ id }, i) => node.connect(inputs.get(id), i));
    waiting.splice(0).forEach(([message, transfer]) => post(message, transfer));
  };

  const pace = createHandPace();
  return {
    spin,
    feed,
    /** 손이 판을 at(초)으로 옮겼다. 손의 자리가 오는 사이만큼에 걸쳐 옮겨 가게 해서 빠르기가 출렁이지 않게 한다. */
    turn: (at) => post({ type: 'turn', to: at * rate, seconds: pace() }),
    /**
     * 판을 놓아둔 채 멈춘다. at(초)에서 서기 시작한다.
     * 서는 동안에는 화면이 토막을 더 보내지 않으므로(feed는 판을 잡고 있을 때만 부른다), 판이 서기까지 지나갈 만큼을 지금 다 보낸다.
     * 빠르기가 1에서 0으로 곧게 줄어 RECORD.brake의 반만큼 나아간다. 모자라면 다 서기 전에 소리가 뚝 끊긴다.
     */
    brake: (at) => {
      // 서라는 말을 먼저 보낸다. 토막을 섞는 동안 판이 돌기 시작해도 제 빠르기로 내달리지 않고 바로 느려진다.
      post({ type: 'brake', seconds: RECORD.brake });
      const first = Math.floor((at * rate) / size);
      const last = Math.floor(((at + RECORD.brake / 2) * rate) / size) + 1;   // 토막 하나를 더 두어 빠르기가 조금 달라도 남게 한다
      for (let index = first; index <= last; index += 1) send(index);
    },
    /** 오디오 시각 when에 at(초)을 제 빠르기로 지나도록 이어 돌고, 그때 보통 재생에 넘긴다. */
    join: (time, at) => post({ type: 'join', when: time, to: at * rate }),
    /** 손을 뗀 자리에서 조용히 끝낸다. */
    end: () => post({ type: 'end' }),
  };
};
