// DJ 효과음 패드에서 고를 소리를 만든다.
//   npm run dj:sounds -- <WAV 폴더>  ->  src/audio/dj/<패드>/<소리>.mp3
//   npm run dj:sounds -- <WAV 폴더> vox  ->  적은 패드(여기서는 Vox)의 소리만 새로 만들고 나머지는 그대로 둔다
// WAV 폴더에는 아래 SOUNDS에 적은 대로 종류마다 폴더가 있어야 한다(airhorn, siren …). 패드를 적으면 그 패드의 폴더만 있으면 된다.
// 소리를 더하거나 바꿨으면 src/js/playground/dj-sounds.js의 목록(이름, 길이)과 docs/playground.md의 표도 고치고, npm run dj:peaks로 파형도 다시 만든다.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createMp3Encoder } from 'wasm-media-encoders';

const OUT = 'src/audio/dj';
const PEAK = 0.5;         // 가장 큰 소리를 -6dB에 맞춘다. 음악 위에 얹어도 마스터가 넘치지 않게
const TAIL_DB = -60;      // 끝에서 가장 큰 소리보다 이만큼 작은 부분은 들리지 않으므로 잘라 낸다
const FADE = 0.005;       // 소리가 갑자기 끝나는 파일에서 '틱' 소리가 나지 않게 끝을 줄이는 시간(초)
const VBR_QUALITY = 2;    // LAME의 V2(평균 190kbps쯤). 원본과 구별하기 어려우면서 WAV의 1/8쯤이다

// 패드 자리: { 소리 id: 원본 WAV }. 순서는 고르는 창에 보이는 순서이고, 첫 번째가 기본 소리다.
// from은 앞의 빈 소리를 건너뛰는 시간(초)이다. 누르자마자 소리가 나게 한다.
const SOUNDS = {
  horn: {
    classic: 'airhorn/air-horn_97bpm.wav',
    long: { file: 'airhorn/air-horn-sfx.wav', from: 0.135 },
    synth: 'airhorn/airhorn-synth-shot_E.wav',
    alarm: 'airhorn/impact-decay-fx-airhorn-alarm_136bpm.wav',
  },
  siren: {
    military: 'siren/new-military-siren-fx_137bpm.wav',
    basic: 'siren/siren.wav',
    tornado: 'siren/tornado-siren_120bpm_C#_minor.wav',
    trap: 'siren/trap-siren_136bpm_C_major.wav',
  },
  laser: {
    bubble: 'lazer/bubble-lazer-sfx-dropper-riser-downlifter.wav',
    shot: 'lazer/laser-shot-fx_124bpm.wav',
    'zap-hiphop': 'lazer/zap-hiphop-a.wav',
    'zap-toksin': 'lazer/zap-toksin-b-1.wav',
  },
  scratch: {
    strong: 'scratch/dj-scratch-fx-one-shot-strong_130bpm_D_major.wav',
    quirky: 'scratch/dj-scratch-quirky-quirky_125bpm_D_minor.wav',
    vinyl: 'scratch/long-vynil-scratch_117bpm.wav',
    downward: 'scratch/scratch-downward-quick-scratch.wav',
  },
  riser: {
    noise: 'riser/basic-noise-riser.wav',
    hard: 'riser/hard-riser-fx_F.wav',
    long: 'riser/riser-fx_152bpm_G_minor.wav',
    tense: 'riser/thin-tense-riser_128bpm_C_major.wav',
  },
  down: {
    hit: 'downSweep/down-sweep-hit_108bpm_A#_minor.wav',
    futuristic: 'downSweep/futuristic-down-sweep_150bpm.wav',
    granular: 'downSweep/granular-down-sweep-sfx.wav',
    basic: 'downSweep/sweep-down-fx_100bpm_D#.wav',
  },
  impact: {
    clap: 'impact/clap-impact_150bpm_D_minor.wav',
    futuristic: 'impact/futuristic-impact_150bpm.wav',
    kick: 'impact/kick-impact_F_minor.wav',
    glass: 'impact/pre-drop-fill-drum-with-glass-crush.wav',
  },
  clap: {
    808: 'clap/clean-808-trap-clap.wav',
    'slap-house': 'clap/slap-house-clap.wav',
    trap: 'clap/trap-clap.wav',
    snap: 'clap/wet-snap.wav',
  },
  backspin: {
    turntable: 'backspin/backspin-fx-turntable-effect.wav',
    jersey: 'backspin/jersey-style-fx-backspin-scratch_C.wav',
    'jersey-2': 'backspin/jersey-style-fx-backspin-scratch-2_C.wav',
    record: 'backspin/record-backspin-sound-fx.wav',
  },
  vox: {
    'hey-dj': { file: 'vox/hey-dj-vocal-shot_80bpm_F_major.wav', from: 0.125 },
    'yo-dj': 'vox/yo-dj-old-school-vocal_C_minor.wav',
    go: 'vox/vox-go.wav',
    'show-you': 'vox/let-me-show-you-how-we-do-it-pre-drop-vox_130bpm.wav',
    mixtape: { file: 'vox/voice-tag-trap-a-holics-mixtape_118bpm_E_minor.wav', from: 0.045 },
  },
};

/** WAV(16, 24비트)를 채널마다 -1~1 값으로 읽는다. */
const readWav = (bytes) => {
  let format;
  let data;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = bytes.toString('latin1', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'fmt ') format = { channels: bytes.readUInt16LE(at + 10), sampleRate: bytes.readUInt32LE(at + 12), bits: bytes.readUInt16LE(at + 22) };
    if (id === 'data') data = bytes.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  const { channels, sampleRate, bits } = format;
  if (bits !== 16 && bits !== 24) throw new Error(`${bits}비트 WAV는 읽지 못합니다.`);
  const step = bits / 8;
  const frames = Math.floor(data.length / step / channels);
  const samples = Array.from({ length: channels }, (_, c) => Float32Array.from({ length: frames }, (__, i) => (
    data.readIntLE((i * channels + c) * step, step) / 2 ** (bits - 1))));
  return { samples, sampleRate };
};

/** 앞의 빈 소리와 들리지 않는 끝을 자르고, 크기를 맞추고, 끝을 부드럽게 줄인다. */
const trim = ({ samples, sampleRate }, from = 0) => {
  const start = Math.round(from * sampleRate);
  const peak = Math.max(...samples.map((channel) => channel.reduce((max, v) => Math.max(max, Math.abs(v)), 0)));
  const quiet = peak * 10 ** (TAIL_DB / 20);
  const end = Math.max(...samples.map((channel) => channel.findLastIndex((v) => Math.abs(v) > quiet))) + 1;
  const fade = Math.round(FADE * sampleRate);
  return samples.map((channel) => channel.slice(start, end).map((v, i, all) => v * (PEAK / peak) * Math.min(1, (all.length - i) / fade)));
};

/* ---------- MP3 머리 프레임 ----------
   MP3는 변환할 때 앞뒤에 빈 소리가 조금 붙는다. 그대로 두면 패드를 눌러도 0.05초쯤 늦게 난다.
   LAME은 붙은 길이를 첫 프레임(Xing/LAME 태그)에 적어 재생하는 쪽이 잘라 내게 하는데, 웹용 변환기는 이 프레임을 쓰지 않아 직접 만든다. */

const ENCODER_DELAY = 576;   // LAME이 앞에 붙이는 샘플 수

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1;
  return c;
});
const crc16 = (bytes) => bytes.reduce((crc, b) => (crc >>> 8) ^ CRC[(crc ^ b) & 0xff], 0);

/** MP3 프레임 머리 4바이트에서 프레임 길이를 읽는다. 버전이 1이면 44.1/48kHz, 2면 그 절반(22.05/24kHz)이다. */
const frameOf = (mp3, at) => {
  const mpeg1 = (mp3[at + 1] & 0x18) === 0x18;
  const kbps = (mpeg1
    ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
    : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[mp3[at + 2] >> 4];
  const rate = [44100, 48000, 32000][(mp3[at + 2] >> 2) & 3] / (mpeg1 ? 1 : 2);
  const perFrame = mpeg1 ? 1152 : 576;
  return { mpeg1, perFrame, bytes: Math.floor((perFrame / 8) * kbps * 1000 / rate) + ((mp3[at + 2] >> 1) & 1) };
};

/** 길이(length 샘플)와 앞뒤에 붙은 빈 소리를 적은 머리 프레임을 mp3 앞에 붙인다. */
const withHeader = (mp3, length) => {
  let frames = 0;
  for (let at = 0; at < mp3.length; at += frameOf(mp3, at).bytes) frames += 1;
  const { mpeg1, perFrame } = frameOf(mp3, 0);
  const mono = mp3[3] >> 6 === 3;
  const side = mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17);

  const head = Buffer.from(mp3.subarray(0, 4));
  head[2] = ((mpeg1 ? 9 : 10) << 4) | (head[2] & 0x0c);   // 태그가 들어갈 만한 크기: 버전 1은 128kbps, 2는 96kbps
  const frame = Buffer.alloc(frameOf(head, 0).bytes);
  head.copy(frame);
  let at = 4 + side;
  frame.write('Xing', at, 'latin1');
  frame.writeUInt32BE(0b1111, at + 4);   // 프레임 수, 바이트 수, 자리표, 품질이 있다
  frame.writeUInt32BE(frames, at + 8);
  frame.writeUInt32BE(frame.length + mp3.length, at + 12);
  for (let i = 0; i < 100; i += 1) frame[at + 16 + i] = Math.round((i * 255) / 100);
  frame.writeUInt32BE(100 - VBR_QUALITY * 10, at + 116);
  at += 120;
  frame.write('LAME3.100', at, 'latin1');
  frame[at + 9] = 0x04;   // VBR
  const padding = frames * perFrame - ENCODER_DELAY - length;
  if (padding < 0 || padding > 4095) throw new Error(`뒤에 붙은 빈 소리가 이상합니다: ${padding}`);
  frame.writeUIntBE((ENCODER_DELAY << 12) | padding, at + 21, 3);
  frame.writeUInt32BE(frame.length + mp3.length, at + 28);
  frame.writeUInt16BE(crc16(mp3), at + 32);
  frame.writeUInt16BE(crc16(frame.subarray(0, at + 34)), at + 34);
  return Buffer.concat([frame, mp3]);
};

const [source, ...only] = process.argv.slice(2);
if (!source) throw new Error('WAV가 든 폴더를 적어 주세요: npm run dj:sounds -- <폴더> [패드 …]');
const unknown = only.filter((pad) => !SOUNDS[pad]);
if (unknown.length) throw new Error(`없는 패드입니다: ${unknown.join(', ')} (있는 패드: ${Object.keys(SOUNDS).join(', ')})`);

const encoder = await createMp3Encoder();
// 패드를 적지 않았으면 모두 지우고 새로 만든다. 적었으면 그 패드의 폴더만 새로 만든다(목록에서 뺀 소리가 남지 않게 폴더째 지운다).
const pads = only.length ? only : Object.keys(SOUNDS);
if (!only.length) await rm(OUT, { recursive: true, force: true });
let total = 0;
for (const pad of pads) {
  const kinds = SOUNDS[pad];
  await rm(path.join(OUT, pad), { recursive: true, force: true });
  await mkdir(path.join(OUT, pad), { recursive: true });
  for (const [id, entry] of Object.entries(kinds)) {
    const { file, from } = typeof entry === 'string' ? { file: entry } : entry;
    const wav = readWav(await readFile(path.join(source, file)));
    const samples = trim(wav, from);
    encoder.configure({ channels: samples.length, sampleRate: wav.sampleRate, outputSampleRate: wav.sampleRate, vbrQuality: VBR_QUALITY });
    const mp3 = Buffer.concat([Buffer.from(encoder.encode(samples)), Buffer.from(encoder.finalize())]);   // 돌려받은 것은 변환기가 다시 쓰는 자리라 베낀다
    const out = withHeader(mp3, samples[0].length);
    await writeFile(path.join(OUT, pad, `${id}.mp3`), out);
    total += out.length;
    console.log(`${`${pad}/${id}`.padEnd(20)} ${(samples[0].length / wav.sampleRate).toFixed(1).padStart(6)}초 ${(out.length / 1024).toFixed(0).padStart(5)}KB  ${file}`);
  }
}
console.log(`모두 ${(total / 1024 / 1024).toFixed(1)}MB`);
