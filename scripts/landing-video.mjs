// 소개 페이지(index.html)의 사용 영상 셋을 만든다.
//   npm run landing:video  ->  src/img/landing/hero-video.mp4, flow-video.mp4, phone-video.mp4, dj-video.mp4와 영상 대신 보일 그림(*.webp)
//   npm run landing:video -- hero  ->  첫 화면 영상만 (flow면 작동 방식 영상만, phone이면 강점 구역의 폰 영상만, dj면 강점 구역의 DJ 영상만)
//   npm run landing:video -- --sheet  ->  확인용으로 0.5초마다 한 장씩 모은 그림(*-video-sheet.png)도 만든다.
// 작동 방식 영상(flow)은 노트북 없이 플레이그라운드 화면만 찍는다: 늘인 아카펠라 클립을 고른 채 비트와 함께 재생하는 10초.
// 폰 영상(phone)은 폰 크기 창에서 연 플레이그라운드가 재생되는 10초다. 트랙 화면으로 시작해 콘솔 화면으로 바꾼다. 폰 틀과 상태 표시줄은 소개 페이지의 CSS가 그린다.
// DJ 영상(dj)은 퍼포먼스와 그 아래 트랙 화면을 잘라, 터치 패드와 효과음 패드와 노브를 만지는 10초다.
// 계산기와 플레이그라운드를 화면 없는 Chrome으로 열어 실제로 조작하고, 그 화면을 개발자 도구의 화면 중계(screencast)로 받아 영상으로 굳힌다.
// 흐름: 계산기에 두 BPM을 넣어 길이 비율(108.96%)을 얻고 -> 플레이그라운드에서 아카펠라 클립을 그 비율로 늘여 비트에 맞추고 -> 재생한다.
// 두 페이지는 CSS로 그린 노트북의 화면 칸(iframe)에 열린다. 노트북을 조금 낮은 곳에서 비스듬히 보는 카메라, 손이 가는 곳으로 다가가는 움직임, 마우스 화살표는 찍을 때 더한 연출이다(director 아래).
// 계산기나 플레이그라운드 모양을 바꿨으면 다시 돌린다. 영상으로 굳히는 데는 ffmpeg-static 꾸러미를 쓴다.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { createServer } from 'vite';
import { openChrome, wait } from './chrome.mjs';
import { packProject } from '../src/js/playground/project-file.js';
import { createClip, createProject, createTrack, stretchClip } from '../src/js/playground/project.js';
import { encodeWav } from '../src/js/playground/wav.js';
import { renderBass, renderDrums, renderKeys, renderVocal } from '../src/js/landing/sounds.js';

const OUT = 'src/img/landing';
const W = 1600;
const H = 900;
const FPS = 30;
const RATE = 44100;
const BEAT_BPM = 67;
const VOCAL_BPM = 73;
const STAGE = '#ffffff';   // 노트북 둘레의 바탕(흰색). 소개 페이지의 영상 칸 바탕(.ld-hero-video video)과 같다.

/* ---------- 보여 줄 프로젝트 ---------- */

const wav = (samples) => encodeWav({ numberOfChannels: 1, length: samples.length, sampleRate: RATE, getChannelData: () => samples });

/**
 * 67 BPM 비트(드럼, 베이스, 키) 위에 73 BPM 아카펠라를 얹은 프로젝트(.abpm).
 * 첫 화면 영상은 아카펠라를 늘이지 않은 채 열어 영상 안에서 늘인다. stretched면 처음부터 두 번 늘여 얹고 볼륨 자동화도 넣는다(작동 방식 영상).
 */
const makeProject = async ({ stretched = false } = {}) => {
  const beat = 60 / BEAT_BPM;
  const bar = beat * 4;
  const sounds = {
    vocal: ['vocal_73bpm.wav', renderVocal(60 / VOCAL_BPM, RATE), VOCAL_BPM],
    drums: ['beat_drums_67bpm.wav', renderDrums(beat, RATE), BEAT_BPM],
    bass: ['beat_bass_67bpm.wav', renderBass(beat, RATE), BEAT_BPM],
    keys: ['beat_keys_67bpm.wav', renderKeys(beat, RATE), BEAT_BPM],
  };
  const project = { ...createProject(BEAT_BPM), name: '새벽 리믹스', metronome: false };
  project.tracks = [['Vocal', 1], ['Drums', 0], ['Bass', 2], ['Keys', 4]]
    .map(([name, color]) => ({ ...createTrack(color, name), id: `vid-${name.toLowerCase()}` }));
  const place = (key, bars) => bars.map((at) => {
    const [name, samples] = sounds[key];
    return createClip({ trackId: `vid-${key}`, sourceId: key, name, start: at * bar, duration: samples.length / RATE });
  });
  const vocal = stretched ? place('vocal', [1, 5]).map((clip) => stretchClip(clip, VOCAL_BPM / BEAT_BPM)) : place('vocal', [1]);
  project.clips = [...vocal, ...place('drums', [0, 4, 8]), ...place('bass', [1, 5]), ...place('keys', [0, 4, 8])];
  if (stretched) {
    // 아카펠라가 들어오고 빠지는 자리에서 볼륨이 움직여 콘솔의 페이더도 함께 움직인다.
    project.tracks[0].automation = {
      lanes: ['volume'],
      read: { volume: true },
      pan: [],
      volume: [[0, -18], [1.6, -2], [13.4, 0], [14.6, -9], [15.6, 0], [28, 0], [31, -14]].map(([t, db]) => ({ t, db })),
    };
  }
  project.tempos = Object.fromEntries(Object.entries(sounds).map(([id, [, , bpm]]) => [id, { bpm, from: 'user' }]));
  const sources = await Promise.all(Object.entries(sounds).map(async ([id, [name, samples]]) => {
    const file = wav(samples);
    return { id, name, type: 'audio/wav', bytes: file instanceof Blob ? await file.arrayBuffer() : file };
  }));
  return Buffer.from(await packProject(project, sources).arrayBuffer());
};

/* ---------- 연출: 노트북 무대, 카메라, 마우스 화살표, 흐림 ---------- */

// 노트북 화면 칸(iframe)의 크기. 계산기와 플레이그라운드는 이 크기의 창으로 열린다(노트북에 흔한 16:10).
const SCREEN_W = 1440;
const SCREEN_H = 900;

// 이 함수는 Node에서 돌지 않는다. 글로 바꿔 무대 페이지 안에서 한 번 돌린다(window.director).
// 노트북은 CSS로 그린 평범한 모양이다: 화면 테두리(뚜껑) 안에 iframe이 있고, 뚜껑 아래 끝에 키보드와 트랙패드가 있는 바닥판이 앞으로 눕는다.
// 카메라는 노트북 전체(#rig)에 transform을 걸어 기울이고 다가간다. 화살표, 흐림, 장면 막은 노트북 밖(body 바로 아래)에 두어 기울지 않는다.
const director = ({ stage, screenW, screenH }) => {
  const W = innerWidth;
  const H = innerHeight;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const BEZEL = 16;   // 화면 둘레 검은 테두리
  const CHIN = 42;    // 화면 아래 테두리. 노트북 로고가 들어가므로 조금 더 두껍다.
  const lidW = screenW + BEZEL * 2;
  const lidH = screenH + BEZEL + CHIN;
  // 바닥판은 실제 노트북처럼 뚜껑과 폭이 같고, 앞뒤 길이도 뚜껑 높이와 거의 같다(닫으면 둘이 포개지므로).
  const deckW = lidW;
  const deckD = lidH - 20;
  const THICK = 44;    // 바닥판 두께(실제 노트북 비율로 화면 높이의 5% 정도). 앞 모서리(.lip)의 높이이자 밑판(.under)까지의 거리다.
  const OPEN = 72;     // 바닥판이 뚜껑 면에서 꺾인 각도. 90보다 작을수록 뚜껑이 뒤로 젖혀진다(화면과 바닥판 사이 108도).

  // 키보드: 숫자 키패드가 있는 15인치 노트북 배열(한글 자판). 키 하나는 [가로 자리, 줄, 폭, 높이(줄 수), 글씨, 종류]다.
  // 가로는 보통 키 하나를 1로 센다. 글자 부분이 15, 사이 0.3, 키패드가 3.5(키가 조금 좁다)라 모두 18.8이다.
  // 맨 윗줄(기능 키)은 낮고(0.62줄) 키 20개가 폭을 똑같이 나눈다.
  const KB_W = Math.round(deckW * 0.92);
  const KB_PAD = 14;
  const KEY_GAP = 8;
  const UNIT = (KB_W - KB_PAD * 2 + KEY_GAP) / 18.8;   // 키 하나의 간격(px)
  const ROW = UNIT * 0.96;                               // 줄 간격(px)
  const ROW_Y = [0, 0.62, 1.62, 2.62, 3.62, 4.62];
  const KB_H = Math.round(KB_PAD * 2 + ROW * 5.62 - KEY_GAP);
  const KB_TOP = 62;
  const svg = (body, size = 17) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const ICON = {
    power: svg('<path d="M12 3.5v8"/><path d="M6.6 7.2a7.6 7.6 0 1 0 10.8 0"/>'),
    play: svg('<path d="M4 6v12l8-6z" fill="currentColor"/><path d="M16 6v12M20 6v12"/>', 15),
    prev: svg('<path d="M12 6v12l-8-6zM20 6v12l-8-6z" fill="currentColor"/>', 15),
    next: svg('<path d="M4 6v12l8-6zM12 6v12l8-6z" fill="currentColor"/>', 15),
    win: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M3 5l8-1.2v7.7H3zM12 3.6L21 2.3v9.2h-9zM3 12.5h8v7.7L3 19zM12 12.5h9v9.2l-9-1.3z"/></svg>',
  };
  const keyList = [];
  const key = (x, y, w, h, label, kind) => keyList.push({ x, y, w, h, label, kind });
  // 맨 윗줄
  ['esc', ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`), 'PrtSc', 'Insert', 'Delete', 'play', 'prev', 'next', 'power']
    .forEach((label, i) => key(i * 0.94, 0, 0.94, 0.62, label, ICON[label] ? 'icon' : 'fn'));
  // 글자 부분: 한 줄씩 왼쪽부터 폭을 더해 간다.
  const line = (y, items) => {
    let x = 0;
    for (const [label, w = 1, kind = 'pair', h = 1] of items) { key(x, y, w, h, label, kind); x += w; }
  };
  const pairs = (text) => text.split(' ').map((pair) => [pair, 1, 'pair']);
  const letters = (latin, hangul) => [...latin].map((ch, i) => [`${ch}${hangul[i]}`, 1, 'letter']);
  line(1, [...pairs('~` !1 @2 #3 $4 %5 ^6 &7 *8 (9 )0 _- +='), ['Backspace', 2, 'word']]);
  line(2, [['Tab', 1.5, 'word'], ...letters('QWERTYUIOP', 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ'), ...pairs('{[ }]'), ['|\\', 1.5, 'pair']]);
  line(3, [['CapsLk', 1.75, 'word'], ...letters('ASDFGHJKL', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ'), ...pairs(':; "\''), ['Enter', 2.25, 'word']]);
  line(4, [['Shift', 2.25, 'word'], ...letters('ZXCVBNM', 'ㅋㅌㅊㅍㅠㅜㅡ'), ...pairs('<, >. ?/'), ['Shift', 2.75, 'word']]);
  line(5, [['Ctrl', 1, 'word'], ['Fn', 1, 'word'], ['win', 1, 'icon'], ['Alt', 1, 'word'], ['', 5.5, 'word'], ['Alt|한/영', 1, 'two'], ['Ctrl|한자', 1, 'two'], ['←|Home', 1.17, 'arrow']]);
  // 위, 아래 화살표는 한 칸을 반씩 나눠 쓴다.
  key(12.67, 5, 1.17, 0.5, '↑|PgUp', 'half');
  key(12.67, 5.5, 1.17, 0.5, '↓|PgDn', 'half');
  key(13.84, 5, 1.16, 1, '→|End', 'arrow');
  // 숫자 키패드: + 와 Enter는 두 줄, 0은 두 칸을 쓴다.
  const NP = 15.3;
  const NC = 0.875;
  const pad = (col, y, label, w = 1, h = 1, kind = 'num') => key(NP + col * NC, y, NC * w, h, label, kind);
  pad(0, 1, 'Num Lock', 1, 1, 'word'); pad(1, 1, '/'); pad(2, 1, '*'); pad(3, 1, '-');
  pad(0, 2, '7|Home'); pad(1, 2, '8|↑'); pad(2, 2, '9|PgUp'); pad(3, 2, '+', 1, 2);
  pad(0, 3, '4|←'); pad(1, 3, '5'); pad(2, 3, '6|→');
  pad(0, 4, '1|End'); pad(1, 4, '2|↓'); pad(2, 4, '3|PgDn'); pad(3, 4, 'Enter', 1, 2, 'word');
  pad(0, 5, '0|Ins', 2); pad(2, 5, '.|Del');

  // 키 안의 글씨. letter: 영문은 왼쪽에 크게, 한글은 오른쪽 아래에 작게 / pair: 위아래 두 기호 / word: 낱말을 왼쪽 아래에 작게
  const legend = ({ label, kind }) => {
    if (kind === 'icon') return ICON[label];
    if (kind === 'letter') return `<b>${[...label][0]}</b><s>${[...label][1]}</s>`;
    if (kind === 'pair') return `<b>${[...label][0]}</b><b>${[...label].slice(1).join('')}</b>`;
    if (kind === 'num' || kind === 'two' || kind === 'arrow' || kind === 'half') {
      const [main, sub = ''] = label.split('|');
      return `<b>${main}</b><s>${sub}</s>`;
    }
    return label;
  };
  const yOf = (y) => (y < 1 ? y : ROW_Y[Math.floor(y)] + (y % 1)) * ROW;
  const keys = keyList.map((k) => {
    const left = KB_PAD + k.x * UNIT;
    const top = KB_PAD + yOf(k.y);
    const width = k.w * UNIT - KEY_GAP;
    const height = (k.y < 1 ? k.h : k.h) * ROW - (k.kind === 'half' ? KEY_GAP / 2 : KEY_GAP);
    const cls = k.label === 'power' ? 'icon power' : k.kind;
    return `<i class="${cls}" style="left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${width.toFixed(1)}px;height:${height.toFixed(1)}px">${legend(k)}</i>`;
  }).join('');
  // 트랙패드: 첫 번째 줄 글자 부분의 스페이스 바 아래 가운데(키패드 쪽은 비운다)
  const PAD_W = Math.round(KB_W * 0.33);
  const PAD_H = Math.round(PAD_W * 0.68);
  const PAD_X = Math.round((deckW - KB_W) / 2 + KB_PAD + (4 + 5.5 / 2) * UNIT - KEY_GAP / 2 - PAD_W / 2);

  document.open();
  document.write(`<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
    body { background: ${stage}; }
    #rig { position: absolute; left: ${(W - lidW) / 2}px; top: ${(H - lidH) / 2}px; width: ${lidW}px; height: ${lidH}px; transform-style: preserve-3d; }
    #lid { position: absolute; inset: 0; box-sizing: border-box; padding: ${BEZEL}px ${BEZEL}px ${CHIN}px; border-radius: 22px 22px 8px 8px;
      background: #0b0c10; box-shadow: 0 0 0 2px #3b3e46, inset 0 0 0 1px rgba(255, 255, 255, 0.05); }
    /* 화면 아래 테두리 가운데의 노트북 로고(서비스 이름을 새긴 것처럼 옅게) */
    #lid::after { content: '.wavmix'; position: absolute; left: 0; right: 0; bottom: ${CHIN / 2 - 8}px; text-align: center;
      font: 600 16px/16px 'Segoe UI', Arial, sans-serif; letter-spacing: 0.06em; color: #4a4d56; }
    #lid::before { content: ''; position: absolute; left: 50%; top: ${BEZEL / 2 - 3}px; width: 6px; height: 6px; margin-left: -3px; border-radius: 50%; background: #1d2027; box-shadow: inset 0 0 0 1px #2a2e37; }
    #screen { display: block; width: ${screenW}px; height: ${screenH}px; border: 0; border-radius: 4px; background: #1c1c1e; }
    #deck { position: absolute; left: ${(lidW - deckW) / 2}px; top: 100%; width: ${deckW}px; height: ${deckD}px; transform-origin: 50% 0; transform: rotateX(${OPEN}deg);
      transform-style: preserve-3d; border-radius: 6px 6px 30px 30px; background: linear-gradient(180deg, #1c1e23 0, #33363d 5%, #2b2d33 100%);
      box-shadow: 0 30px 120px 10px rgba(20, 24, 40, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.06); }
    /* 위에서만 보이는 윗면(키보드, 트랙패드)과 아래에서만 보이는 밑판. 아래에서 올려다볼 때 키보드가 뒤집혀 비치지 않게 뒷면을 숨긴다. */
    #deck, .kb, .pad { backface-visibility: hidden; }
    /* 앞 모서리: 바닥판 끝에서 밑판까지 세운 띠. 가운데 위에 뚜껑을 여는 손가락 홈이 있다. */
    .lip { position: absolute; left: 0; right: 0; top: calc(100% - 1px); height: ${THICK}px; transform-origin: 50% 0; transform: rotateX(-90deg);
      border-radius: 0 0 14px 14px; background: linear-gradient(180deg, #2c2e34, #131418); }
    .lip::before { content: ''; position: absolute; left: 50%; top: 0; width: 320px; height: 18px; margin-left: -160px; border-radius: 0 0 18px 18px;
      background: linear-gradient(180deg, #55585f, #2c2e34); }
    /* 밑판: 윗면에서 두께만큼 아래에 뒤집어 둔다. 고무발 넷과 작은 인쇄 글씨가 있다. */
    .under { position: absolute; inset: 0; border-radius: 6px 6px 30px 30px; transform: translateZ(-${THICK}px) rotateX(180deg); backface-visibility: hidden;
      background: linear-gradient(0deg, #1b1c21, #111216); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.05); }
    .under i { position: absolute; width: 120px; height: 14px; border-radius: 7px; background: #0a0a0c; }
    .under i:nth-child(1) { left: 90px; top: 60px; } .under i:nth-child(2) { right: 90px; top: 60px; }
    .under i:nth-child(3) { left: 90px; bottom: 60px; } .under i:nth-child(4) { right: 90px; bottom: 60px; }
    .under p { position: absolute; left: 0; right: 0; top: 40px; margin: 0; text-align: center; font: 500 13px/1 'Segoe UI', Arial, sans-serif; letter-spacing: 0.12em; color: #3a3d45; }
    .kb { position: absolute; left: ${(deckW - KB_W) / 2}px; top: ${KB_TOP}px; width: ${KB_W}px; height: ${KB_H}px;
      border-radius: 14px; background: #1a1b20; box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.5); }
    .kb i { position: absolute; box-sizing: border-box; display: flex; border-radius: 7px; background: linear-gradient(180deg, #17181c, #0f1013);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 1px 0 rgba(0, 0, 0, 0.6);
      color: rgba(226, 229, 236, 0.8); font: 500 13px/1 'Segoe UI', 'Malgun Gothic', Arial, sans-serif; font-style: normal; }
    .kb b, .kb s { font-weight: 500; text-decoration: none; }
    /* 영문 글자 키: 영문은 왼쪽 위에 크게, 한글 자모는 오른쪽 아래에 작게 */
    .kb .letter { padding: 9px 10px; justify-content: space-between; }
    .kb .letter b { font-size: 21px; } .kb .letter s { align-self: flex-end; font-size: 15px; opacity: 0.8; }
    /* 기호 키: 위 기호와 아래 기호를 세로로 */
    .kb .pair { flex-direction: column; align-items: center; justify-content: center; gap: 5px; font-size: 16px; }
    /* 낱말 키(Tab, Shift 등): 왼쪽 아래 */
    .kb .word { align-items: flex-end; padding: 0 0 9px 10px; }
    .kb .fn { align-items: center; justify-content: center; font-size: 11px; }
    .kb .icon { align-items: center; justify-content: center; }
    .kb .power { color: rgba(236, 238, 242, 0.95); }
    /* Alt 한/영, Ctrl 한자: 두 줄 */
    .kb .two { flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 12px; }
    /* 화살표와 숫자 키패드: 큰 글씨 아래에 작은 이름 */
    .kb .arrow, .kb .num { flex-direction: column; align-items: center; justify-content: center; gap: 5px; font-size: 18px; }
    .kb .arrow s, .kb .num s { font-size: 10px; opacity: 0.75; }
    .kb .half { align-items: center; justify-content: center; gap: 6px; font-size: 12px; border-radius: 5px; }
    .kb .half s { font-size: 9px; opacity: 0.75; }
    .pad { position: absolute; left: ${PAD_X}px; bottom: 64px; width: ${PAD_W}px; height: ${PAD_H}px;
      border-radius: 16px; background: linear-gradient(180deg, #34373e, #2e3137); box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.1), inset 0 2px 4px rgba(0, 0, 0, 0.3); }
  </style></head><body>
    <div id="rig"><div id="lid"><iframe id="screen"></iframe></div><div id="deck"><div class="kb">${keys}</div><div class="pad"></div><div class="lip"></div><div class="under"><i></i><i></i><i></i><i></i><p>WAVMIX  MODEL WM-16  DESIGNED FOR REMIXING</p></div></div></div>
  </body></html>`);
  document.close();

  const { body } = document;
  const rig = document.getElementById('rig');
  const frame = document.getElementById('screen');

  const layer = (css) => {
    const el = document.createElement('div');
    el.style.cssText = `position: fixed; inset: 0; pointer-events: none; ${css}`;
    body.append(el);
    return el;
  };
  // 둘레를 흐리게 해 가운데로 눈이 가게 한다(사진기의 얕은 초점). 가운데는 또렷하다.
  const blur = layer('z-index: 10; mask-image: radial-gradient(ellipse 58% 56% at 50% 48%, transparent 42%, rgba(0, 0, 0, 0.7) 72%, #000 100%);');
  // 장면을 바꿀 때 덮는 막
  const veil = layer(`z-index: 12; background: ${stage}; opacity: 1;`);
  // 마우스 화살표와 누를 때 퍼지는 고리
  const cursor = document.createElement('div');
  cursor.style.cssText = 'position: fixed; left: 0; top: 0; z-index: 11; pointer-events: none; width: 0; height: 0; opacity: 0;';
  cursor.innerHTML = `
    <span style="position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; border-radius: 50%; border: 2px solid #fff; opacity: 0; transform: scale(0.4);"></span>
    <svg width="28" height="28" viewBox="0 0 28 28" style="position: absolute; left: -3px; top: -2px; overflow: visible; transform-origin: 3px 2px; filter: drop-shadow(0 3px 6px rgba(0,0,0,.45));">
      <path d="M3 2 L3 22 L8.6 16.8 L12.4 25.4 L16 23.8 L12.3 15.4 L20 15.4 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>`;
  body.append(cursor);
  const ring = cursor.firstElementChild;
  const arrow = cursor.lastElementChild;

  const cam = { fx: W / 2, fy: H / 2, oy: 0, s: 1, p: 1800, rx: 0, ry: 0, rz: 0 };
  const EDGE_BLUR = 6;   // 늘 있는 가장자리 흐림(px). 장면을 바꿀 때만 더 세게 흐린다.
  const view = { blur: EDGE_BLUR, veil: 1 };
  const mouse = { x: W * 0.62, y: H * 1.1, size: 1, on: false, target: null, dx: 0, dy: 0 };

  // 카메라: 초점(fx, fy)을 화면 가운데로 옮기고, 그 점을 중심으로 기울이고 키운다. rig의 왼쪽 위가 원점이 아니므로 rig 자리를 빼서 쓴다.
  // p는 렌즈: 눈과 노트북 사이 거리(노트북 크기 기준 px)다. 클수록 멀리서 망원으로 찍은 듯 원근이 약해진다.
  // 눈은 늘 초점 앞에 있다. oy는 눈 높이는 그대로 두고 찍힌 그림만 위아래로 옮긴다(낮은 눈높이로 올려다보면서 화면은 위쪽에 두고 싶을 때).
  const transformOf = (c) => `translate(${W / 2 - c.fx}px, ${H / 2 - c.fy + c.oy}px) scale(${c.s}) perspective(${c.p}px) rotateX(${c.rx}deg) rotateY(${c.ry}deg) rotateZ(${c.rz}deg)`;
  const origin = () => [cam.fx - rig.offsetLeft, cam.fy - rig.offsetTop];

  // 찾을 것: '@선택자'는 무대의 요소(노트북 부품), '~글'은 그 글이 든 클립, 나머지는 화면 칸(iframe) 안의 요소다.
  const find = (selector) => {
    if (selector.startsWith('@')) return { el: document.querySelector(selector.slice(1)), inside: false };
    const doc = frame.contentDocument;
    const el = selector.startsWith('~')
      ? [...doc.querySelectorAll('.clip')].find((clip) => clip.textContent.includes(selector.slice(1)))
      : doc.querySelector(selector);
    return { el, inside: true };
  };
  /** 요소의 기울이기 전 자리(무대 좌표). 같은 일 안에서 transform을 잠깐 빼고 재므로 화면에는 그려지지 않는다. */
  const flat = (selector) => {
    const { el, inside } = find(selector);
    if (!el) throw new Error(`없는 요소: ${selector}`);
    const keep = rig.style.transform;
    rig.style.transform = 'none';
    const outer = (inside ? frame : el).getBoundingClientRect();
    rig.style.transform = keep;
    if (!inside) return outer;
    const r = el.getBoundingClientRect();   // 화면 칸 안의 좌표는 바깥 transform과 상관없다.
    return { left: outer.left + r.left, top: outer.top + r.top, width: r.width, height: r.height };
  };
  /** 기울이기 전 점(x, y)이 지금 카메라로 화면 어디에 보이는지 */
  const project = (x, y) => {
    const m = new DOMMatrix(getComputedStyle(rig).transform);
    const p = m.transformPoint(new DOMPoint(x - cam.fx, y - cam.fy, 0, 1));
    return [p.x / p.w + cam.fx, p.y / p.w + cam.fy];
  };
  const pointOf = (selector, dx, dy) => {
    const r = flat(selector);
    return project(r.left + r.width * dx, r.top + r.height * dy);
  };

  const draw = () => {
    const [ox, oy] = origin();
    rig.style.transformOrigin = `${ox}px ${oy}px`;
    rig.style.transform = transformOf(cam);
    blur.style.backdropFilter = view.blur > 0.05 ? `blur(${view.blur}px)` : 'none';
    veil.style.opacity = String(view.veil);
    if (mouse.target) {
      try { [mouse.x, mouse.y] = pointOf(mouse.target, mouse.dx, mouse.dy); } catch { mouse.target = null; }
    }
    cursor.style.opacity = mouse.on ? '1' : '0';
    cursor.style.transform = `translate(${mouse.x}px, ${mouse.y}px)`;
    // 화살표도 화면과 함께 조금 커지고 작아져 화면 위에 있는 것처럼 보이게 한다.
    arrow.style.transform = `scale(${mouse.size * (0.7 + 0.3 * cam.s)})`;
  };

  // 렌즈(p)는 움직이는 동안 되도록 망원 쪽에 머문다. 다가갈 때는 끝 무렵에야 짧아지고, 물러날 때는 처음부터 바로 길어진다.
  // 렌즈가 일찍 짧아지면 다가가는 도중에 카메라 가까운 키보드가 화면보다 크게 부풀어 보이기 때문이다.
  const lensEase = (e, from, to) => (to < from ? e ** 3 : 1 - (1 - e) ** 3);
  /** 값 묶음(obj)을 ms 동안 to로 옮긴다. 매 장면 다시 그린다. */
  const tween = (obj, to, ms) => new Promise((done) => {
    const from = Object.fromEntries(Object.keys(to).map((k) => [k, obj[k]]));
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = ease(t);
      for (const k of Object.keys(to)) obj[k] = lerp(from[k], to[k], k === 'p' ? lensEase(e, from.p, to.p) : e);
      draw();
      if (t < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });

  // 카메라가 움직이지 않을 때도 화살표가 따라가는 요소의 자리가 바뀔 수 있으므로 늘 다시 그린다.
  const loop = () => { draw(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  /** 카메라. focus는 가운데에 둘 요소, dx와 dy는 그 요소 안의 비율 자리.
   * oy는 새 초점을 잡을 때 주지 않으면 0이다.
   * p를 주지 않으면 1800/s로 둔다: 다가갈수록 원근이 세져 화면에 바짝 붙은 듯 보인다. 넓은 장면은 p를 크게 주어 망원으로 찍는다. */
  const camera = ({ focus, dx = 0.5, dy = 0.5, ...rest }, ms) => {
    const to = { ...rest };
    if (to.p === undefined && to.s !== undefined) to.p = 1800 / to.s;
    if (focus && to.oy === undefined) to.oy = 0;   // 새 초점을 잡을 때는 그림 옮김(oy)을 되돌린다.
    if (focus) {
      const r = flat(focus);
      to.fx = r.left + r.width * dx;
      to.fy = r.top + r.height * dy;
    }
    return tween(cam, to, ms);
  };

  /** 화살표를 요소의 한 점으로 옮기고 그 요소를 따라가게 한다. */
  const moveTo = async (selector, ms, dx = 0.5, dy = 0.5) => {
    mouse.on = true;
    mouse.target = null;
    await tween(mouse, Object.fromEntries(['x', 'y'].map((k, i) => [k, pointOf(selector, dx, dy)[i]])), ms);
    Object.assign(mouse, { target: selector, dx, dy });
    draw();
    return [mouse.x, mouse.y];
  };

  /** 누르는 모양(화살표가 작아졌다 돌아오고 고리가 퍼진다). 실제 누르기는 Node가 개발자 도구로 보낸다. */
  const tap = async () => {
    ring.animate([{ opacity: 0.9, transform: 'scale(0.4)' }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 420, easing: 'ease-out' });
    await tween(mouse, { size: 0.82 }, 90);
    await tween(mouse, { size: 1 }, 140);
  };

  /** 화면 칸에 페이지를 연다. 다 열리면 풀린다. */
  const open = (src) => new Promise((done) => {
    frame.addEventListener('load', () => done(), { once: true });
    frame.src = src;
  });

  const fade = (to, ms) => tween(view, { veil: to }, ms);
  /** 가장자리 흐림의 세기. 값을 주지 않으면 늘 있는 세기로 돌아간다. */
  const focusBlur = (to = EDGE_BLUR, ms = 300) => tween(view, { blur: to }, ms);
  const hide = () => { mouse.on = false; mouse.target = null; draw(); };
  const point = (selector, dx = 0.5, dy = 0.5) => pointOf(selector, dx, dy);
  /** 화살표를 화면 좌표(x, y)에 바로 놓는다. 끌기처럼 Node가 마우스를 조금씩 옮길 때 쓴다. */
  const cursorAt = (x, y) => { Object.assign(mouse, { target: null, x, y, on: true }); draw(); };

  window.director = { camera, moveTo, tap, fade, focusBlur, hide, open, point, cursorAt };
  draw();
};

/* ---------- 녹화: 화면 중계를 받아 초당 30장으로 고른다 ---------- */

/**
 * 화면 중계가 장면을 건너뛰지 않게, 녹화하는 동안 화면 전체를 매 장면 아주 조금씩 바꾼다. 페이지 안에서 돈다.
 * Chrome의 화면 중계는 화면에서 계속 바뀌는 영역을 지켜보며 장면을 고르는데, 바뀌는 영역의 모양이 달라지면
 * 잠깐(정확히 0.25초) 장면을 보내지 않는다. 페이지는 그동안에도 매끄럽게 그려지므로 방문자 화면에는 없는, 녹화에만 생기는 끊김이다.
 * 플레이그라운드에서는 마디의 첫 박 램프가 켜질 때마다 그랬다(폰 영상의 3.6초, 7.2초, 10.8초).
 * 화면 전체를 덮는 거의 투명한 막(알파 0.002)의 색을 매 장면 한 단계씩 바꾸면 늘 화면 전체가 바뀌는 것으로 보여 건너뛰지 않는다.
 * 막은 눈에 보이지 않고 누르기를 가로막지 않는다. 한 페이지에 한 번만 깐다.
 */
const steadyCapture = () => {
  if (document.getElementById('rec-steady')) return;
  const veil = document.createElement('div');
  veil.id = 'rec-steady';
  veil.style.cssText = 'position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; background: rgb(0 0 0 / 0.002);';
  document.documentElement.append(veil);
  let odd = false;
  const step = () => {
    odd = !odd;
    veil.style.background = odd ? 'rgb(1 0 0 / 0.002)' : 'rgb(0 0 0 / 0.002)';
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

/**
 * Chrome은 화면이 바뀔 때마다 장면을 보낸다(초당 수십 장, 바뀌지 않으면 보내지 않는다).
 * 영상의 칸(1/30초)마다 그 시각에 화면에 있던 마지막 장면을 고른다. 쉬는 동안(pause) 온 장면은 버리고, 영상 시간도 멈춘다.
 * 장면에 붙은 시각(metadata.timestamp)은 실제 시계(초)와 같다.
 * 녹화하는 동안은 steadyCapture로 화면이 늘 바뀌므로 장면이 0.1초 넘게 오지 않으면 끊긴 것이다. 끝날 때 그런 곳을 알려 준다.
 */
const recorder = (chrome, dir) => {
  const list = [];   // [파일, 몇 칸] 순서
  let last = null;   // 아직 몇 칸인지 모르는 마지막 장면 { data, t }
  let clock = 0;     // 지금까지 찍은 영상 시간(초)
  let offset = null; // Chrome 시각 - 영상 시간
  let on = false;
  let since = 0;      // 다시 찍기 시작한 시각. 이보다 먼저 그려진 장면은 늦게 도착해도 버린다.
  let slots = 0;     // 지금까지 채운 칸 수
  let saving = Promise.resolve();
  const gaps = [];   // 장면이 0.1초 넘게 오지 않은 곳 [영상 시각, 길이(초)]

  /** 영상 시간 t까지 마지막 장면으로 칸을 채운다. */
  const fill = (t) => {
    if (!last) return;
    const until = Math.floor(t * FPS);
    const count = until - slots;
    if (count <= 0) return;
    const file = path.join(dir, `f${String(list.length).padStart(5, '0')}.jpg`);
    const data = last.data;
    saving = saving.then(() => writeFile(file, Buffer.from(data, 'base64')));
    list.push([file, count]);
    slots = until;
  };

  chrome.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    chrome.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (!on || metadata.timestamp < since) return;
    if (offset === null) offset = metadata.timestamp - clock;
    const t = metadata.timestamp - offset;
    if (last && t - last.t > 0.1) gaps.push([last.t, t - last.t]);
    fill(t);
    last = { data, t };
    clock = t;
  });

  return {
    start: (width = W, height = H) => chrome.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: width, maxHeight: height, everyNthFrame: 1 }),
    /** 영상 시간을 멈춘다. 마지막 장면은 멈춘 때까지 채운다. */
    pause: async () => {
      await wait(60);
      on = false;
      clock += 1 / FPS;
      fill(clock);
    },
    /** 다시 찍는다. 연출을 입히기 전 화면이 늦게 도착하는 일이 있어, 잠깐 기다려 밀린 장면을 흘려보낸 뒤 시작한다. */
    resume: async () => {
      await chrome.run(`(${steadyCapture})()`);
      await wait(700);
      on = true;
      offset = null;
      since = Date.now() / 1000;
    },
    stop: async () => {
      on = false;
      await chrome.send('Page.stopScreencast');
      fill(clock + 1 / FPS);
      await saving;
      console.log(gaps.length
        ? `장면이 끊긴 곳 ${gaps.length}개: ${gaps.map(([t, s]) => `${t.toFixed(2)}초(${Math.round(s * 1000)}ms)`).join(', ')}`
        : '장면이 끊긴 곳 없음');
      return list;
    },
  };
};

/* ---------- 영상으로 굳히기 ---------- */

// ffmpeg-static은 설치할 때 실행 파일을 따로 받는다. 받지 못해도 npm install은 이어지도록 선택 꾸러미(optionalDependencies)로 두었다.
if (!ffmpeg || !existsSync(ffmpeg)) throw new Error('ffmpeg를 찾지 못했습니다. npm install ffmpeg-static으로 다시 받아 주세요.');

/** ffmpeg를 돌린다. feed가 있으면 그 함수로 표준 입력에 자료를 흘려 넣는다. */
const ff = (args, feed) => new Promise((resolve, reject) => {
  const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [feed ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg가 ${code}로 끝났습니다.`))));
  if (feed) feed(child.stdin).then(() => child.stdin.end(), reject);
});

/**
 * 고른 장면들을 MP4(H.264)로 굳히고(name.mp4), 영상 대신 보일 그림(name.webp)을 posterAt초 장면으로 남긴다. 음수면 끝에서 센다.
 * crop({ x, y, w, h }, 화소)을 주면 장면에서 그 부분만 잘라 굳힌다.
 * 장면은 칸 순서대로 ffmpeg에 바로 흘려 넣는다(초당 30칸, 같은 장면이 여러 칸이면 그만큼 되풀이).
 * 그림 목록(concat)으로 넘기면 그림마다 시각이 1/25초 단위로 반올림되어, 30칸으로 다시 나눌 때 여섯 칸에 한 번 장면이 멈췄다가 건너뛰었다.
 */
const encode = async (list, name, posterAt, crop) => {
  const seconds = list.reduce((sum, [, count]) => sum + count, 0) / FPS;
  const filter = [crop && `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`, 'format=yuv420p'].filter(Boolean).join(',');
  await ff(['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', filter, '-an',
    '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '26', '-tune', 'animation', '-movflags', '+faststart', `${OUT}/${name}.mp4`], async (stdin) => {
    for (const [file, count] of list) {
      const jpeg = await readFile(file);
      for (let i = 0; i < count; i += 1) if (!stdin.write(jpeg)) await once(stdin, 'drain');
    }
  });
  console.log(`${OUT}/${name}.mp4  ${seconds.toFixed(1)}초`);
  // 영상 대신 보일 그림(poster): 영상을 받기 전과 움직임 줄이기를 켠 사람에게 보인다.
  const still = path.join(work, `${name}.png`);
  await ff(['-ss', String(posterAt < 0 ? seconds + posterAt : posterAt), '-i', `${OUT}/${name}.mp4`, '-frames:v', '1', still]);
  const info = await sharp(still).webp({ quality: 82, effort: 6 }).toFile(`${OUT}/${name}.webp`);
  console.log(`${OUT}/${name}.webp  ${info.width} x ${info.height}  ${(info.size / 1024).toFixed(0)}KB`);
  if (process.argv.includes('--sheet')) {
    // 확인용: 0.5초마다 한 장씩 모은 그림
    await ff(['-i', `${OUT}/${name}.mp4`, '-vf', 'fps=2,scale=400:-1,tile=6x6', '-frames:v', '1', `${name}-sheet.png`]);
    console.log(`${name}-sheet.png`);
  }
};

/* ---------- 찍기 ---------- */

const work = await mkdtemp(path.join(tmpdir(), 'landing-video-'));
const frames = path.join(work, 'frames');
await mkdir(frames);
const projectFile = path.join(work, 'remix.abpm');
await writeFile(projectFile, await makeProject());
const flowFile = path.join(work, 'flow.abpm');
await writeFile(flowFile, await makeProject({ stretched: true }));
const only = process.argv.slice(2).find((arg) => !arg.startsWith('--'));   // hero, flow, phone, dj 중 하나. 없으면 모두
const want = (name) => !only || only === name;

const server = await createServer({ server: { port: 5392, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
// 영상마다 Chrome을 새로 띄운다. 화면 밀도(한 CSS 픽셀에 몇 화소)는 띄울 때 정해야 화면 중계에도 들어가기 때문이다.
let chrome;
let send;
let run;
const launch = async (name, args = []) => {
  await chrome?.close();
  chrome = await openChrome(path.join(work, `profile-${name}`), args);
  ({ send, run } = chrome);
  await send('Page.enable');
  await send('Page.setBypassCSP', { enabled: true });   // DAW 페이지의 규칙(daw-csp-plugin.mjs)이 화면 칸에서 식을 돌리는 것(inside)을 막는다. 찍는 브라우저에서만 끈다.
};

const remember = (values) => run(`Object.entries(${JSON.stringify(values)}).forEach(([key, value]) => localStorage.setItem(key, value))`);
const d = (call) => run(`window.director.${call}`);
/** 화면 칸(iframe) 안에서 식을 돌린다. 같은 출처라 바로 들어갈 수 있다. */
const inside = (code) => run(`frames[0].eval(${JSON.stringify(code)})`);
const act = (name) => inside(`document.querySelector('.mb-menu [data-act="${name}"]').click()`);

const press = async ([x, y]) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};

/** 화살표를 요소로 옮겨 누른다. 화살표가 닿은 자리에 진짜 마우스 누르기를 보낸다(기울인 화면 칸 안까지 들어간다). */
const click = async (selector, ms = 700, dx = 0.5, dy = 0.5) => {
  const at = await d(`moveTo(${JSON.stringify(selector)}, ${ms}, ${dx}, ${dy})`);
  d('tap()');
  await wait(90);
  await press(at);
  await wait(160);
};

/** 화살표를 요소로 옮겨 누른 채 위로 rise만큼 끌고 놓는다(노브 돌리기). */
const drag = async (selector, rise, ms) => {
  const [x, y] = await d(`moveTo(${JSON.stringify(selector)}, 650)`);
  d('tap()');
  await wait(90);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  const steps = 16;
  let at = y;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    at = y - rise * (1 - (1 - t) ** 2);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: at, button: 'left', buttons: 1 });
    await d(`cursorAt(${x}, ${at})`);
    await wait(ms / steps);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: at, button: 'left', clickCount: 1 });
};

/** 고른 칸의 글을 모두 지우고 한 글자씩 친다. gap이 0이면 한 번에 넣는다. */
const type = async (text, gap = 110) => {
  await inside('document.activeElement.select?.()');
  if (!gap) {
    await send('Input.insertText', { text });
    return;
  }
  for (const char of text) {
    await send('Input.insertText', { text: char });
    await wait(gap);
  }
};
const enter = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};

/** 첫 화면 영상: 노트북 무대에서 계산기 -> 플레이그라운드 */
const heroVideo = async () => {
  await launch('hero');
  const rec = recorder(chrome, path.join(frames, 'hero'));
  await mkdir(path.join(frames, 'hero'));
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await rec.start();

  // 무대: 같은 출처의 가벼운 페이지를 노트북 무대로 바꾼다. 화면 칸이 계산기와 플레이그라운드를 같은 출처로 열어야 안을 조작할 수 있다.
  await send('Page.navigate', { url: `${base}privacy.html` });
  await wait(1000);
  await run('localStorage.clear()');
  await remember({ 'acapella-bpm-v2': JSON.stringify({ bpm: { bi: '100', bv: '100' } }) });
  await run(`(${director})(${JSON.stringify({ stage: STAGE, screenW: SCREEN_W, screenH: SCREEN_H })})`);

  // 1. 계산기: 반주 67, 아카펠라 73을 넣으면 길이 비율 108.96%가 나온다.
  await d(`open('${base}calculator.html')`);
  await wait(1500);
  await d('camera({ focus: "@#lid", dx: 0.42, dy: 0.92, oy: 60, s: 0.52, p: 7000, rx: -10, ry: -26, rz: 1 }, 1)');
  await rec.resume();
  d('fade(0, 500)');
  await d('camera({ focus: ".calc-bpms", s: 1.5, rx: -10, ry: -10, rz: 0 }, 1300)');
  await click('#bi', 550, 0.6, 0.55);
  // 한 자리(6, 7)는 계산기가 받지 않는 BPM이라 한 글자씩 치면 빨간 안내가 잠깐 뜬다. 두 자리를 한 번에 넣는다.
  await type('67', 0);
  await click('#bv', 450, 0.6, 0.55);
  await type('73', 0);
  d('camera({ focus: "#result", dx: 0.45, s: 1.85, rx: -7, ry: 8, rz: 0 }, 950)');
  await d('moveTo("#copy", 950, 0.5, 0.5)');
  await click('#copy', 250);
  await wait(400);
  // 장면 바꾸기: 빠르게 물러나며 흐려지고 무대 색으로 덮인다.
  d('focusBlur(14, 380)');
  d('camera({ s: 1.2, ry: 24, rz: -2 }, 420)');
  await d('fade(1, 420)');
  await rec.pause();
  await d('hide()');
  await d('focusBlur(undefined, 1)');

  // 2. 플레이그라운드: 계산기 값(67 BPM)으로 열린 프로젝트에서 아카펠라 클립을 108.96%로 늘여 비트에 맞춘다.
  await run('localStorage.clear()');
  await remember({
    'acapella-bpm-v2': JSON.stringify({ bpm: { bi: '67', bv: '73' } }),
    'acapella-playground-inspector-pane': 'clip',
    'acapella-playground-layout': JSON.stringify({ inspector: 236, head: 220, console: 347, busShare: 0.3, samples: 380, sampleList: 220 }),
  });
  // ?daw: 플레이그라운드 입구(계산기)를 거치지 않고 DAW를 바로 연다. 아래 다른 장면도 같다.
  await d(`open('${base}playground.html?daw')`);
  await wait(2000);
  const { result: input } = await send('Runtime.evaluate', { expression: `frames[0].document.getElementById('file-project')` });
  await send('DOM.setFileInputFiles', { files: [projectFile], objectId: input.objectId });
  await wait(6000);
  await act('zoom-out');
  await wait(400);
  // 늘인 소리를 미리 계산해 두고 100%로 돌린다. 같은 비율이면 다시 계산하지 않으므로 영상 안에서는 바로 늘어난다.
  await d('camera({ focus: "@#lid", s: 1, rx: 0, ry: 0, rz: 0 }, 1)');
  await press(await d('point("~vocal", 0.3, 0.6)'));
  await wait(300);
  await inside(`(() => { const el = document.getElementById('ins-ratio'); el.value = '108.96'; el.dispatchEvent(new Event('change')); })()`);
  await wait(5000);
  await inside(`document.getElementById('ins-reset').click()`);
  await wait(800);
  await act('deselect');
  await act('rewind');
  await wait(500);

  await d('camera({ focus: "~vocal", dx: 0.35, dy: 0.9, s: 1.3, rx: -10, ry: 22, rz: -1 }, 1)');
  await rec.resume();
  d('fade(0, 400)');
  await d('camera({ focus: "~vocal", dx: 0.2, dy: 0.9, s: 1.45, rx: -8, ry: -8, rz: 0 }, 1000)');
  await click('~vocal', 600, 0.42, 0.62);
  await wait(150);
  d('camera({ focus: "#ins-ratio", dx: 1.6, s: 1.85, rx: -6, ry: -10 }, 800)');
  await click('#ins-ratio', 700, 0.45, 0.5);
  await type('108.96', 80);
  // 클립 끝으로 먼저 옮겨 간 뒤 Enter를 눌러, 끝이 6마디(베이스가 끝나는 자리)까지 늘어나는 순간을 보여 준다. 글 칸은 고른 채로 둔다.
  d('camera({ focus: "~vocal", dx: 0.85, dy: 0.9, s: 1.6, rx: -8, ry: 12 }, 900)');
  await d('moveTo("~vocal", 900, 0.9, 0.55)');
  await wait(250);
  await enter();
  await wait(900);
  // 재생: 재생 단추를 누르고 노트북 전체가 보이게 물러난다.
  d('camera({ focus: "#play", dy: 3.5, s: 1.5, rx: -8, ry: 4 }, 750)');
  await click('#play', 750);
  // 콘솔: 카메라가 바닥판 높이까지 낮게 내려간다. 화면 아래 테두리의 로고, 바닥판 앞 모서리와 손가락 홈이 보인다.
  // 눈은 화면 아래 테두리 높이에 두고(focus), 찍힌 그림만 조금 내려(oy) 콘솔이 화면 가운데쯤 오게 한다.
  // 재생 중이라 미터가 움직이는 가운데 아카펠라 채널의 EQ HI 노브를 위로 끌어 올린다.
  const strip = '.strip[data-id="vid-vocal"]';
  d('focusBlur(3, 900)');
  d('camera({ focus: "@#lid", dx: 0.4, dy: 0.97, oy: 80, s: 1.2, p: 3000, rx: 14, ry: -10, rz: 0 }, 1100)');
  await wait(250);
  await drag(`${strip} .knob[data-k="eq.high"]`, 70, 750);
  await wait(450);
  d('hide()');
  // 노트북 전체가 보이는 장면에서는 가장자리 흐림을 줄여 키보드 자판 글씨가 은은하게 읽히게 한다.
  d('focusBlur(2.5, 1000)');
  await d('camera({ focus: "@#lid", dx: 0.38, dy: 0.95, oy: 70, s: 0.52, p: 7000, rx: -10, ry: -22, rz: 1 }, 1500)');
  await wait(1300);
  d('focusBlur(10, 450)');
  await d('fade(1, 450)');
  // 그림은 재생 중인 노트북 전체 장면(끝나기 1초 전)이다.
  await encode(await rec.stop(), 'hero-video', -1);
};

/**
 * 작동 방식 영상: 노트북 없이 플레이그라운드 화면만. 소개 페이지의 플레이그라운드 그림(landing-shots.mjs의 playground)과 같은 배치다.
 * 1536 x 864 창을 1920 x 1080으로 받는다. 트랙 넷이 다 보이면서 콘솔에서 미터가 움직이는 자리까지 보이는 크기다. 늘인 아카펠라 클립을 고른 채 처음부터 10초 재생한다.
 */
const flowVideo = async () => {
  await launch('flow', [`--force-device-scale-factor=${1920 / 1536}`]);
  const rec = recorder(chrome, path.join(frames, 'flow'));
  await mkdir(path.join(frames, 'flow'));
  await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1920 / 1536, mobile: false });
  await send('Page.navigate', { url: `${base}privacy.html` });
  await wait(1000);
  await run('localStorage.clear()');
  await remember({
    'acapella-playground-inspector-pane': 'clip',
    'acapella-playground-layout': JSON.stringify({ inspector: 228, head: 232, console: 322, busShare: 0.3, samples: 380, sampleList: 220 }),
  });
  await send('Page.navigate', { url: `${base}playground.html?daw` });
  await wait(2500);
  const { result: input } = await send('Runtime.evaluate', { expression: `document.getElementById('file-project')` });
  await send('DOM.setFileInputFiles', { files: [flowFile], objectId: input.objectId });
  // 늘인 아카펠라를 계산하고 알림이 사라질 때까지 기다린다.
  await wait(10000);
  await run(`document.querySelector('.mb-menu [data-act="zoom-out"]').click()`);
  await wait(500);
  const [x, y] = await run(`(() => { const r = document.querySelector('.clip').getBoundingClientRect(); return [r.left + 60, r.top + 40]; })()`);
  await press([x, y]);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await wait(600);
  await rec.start(1920, 1080);
  await rec.resume();
  await wait(300);
  await run(`document.querySelector('.mb-menu [data-act="play"]').click()`);
  await wait(10000);
  // 그림은 첫 장면(재생 전)이라 영상이 시작될 때 튀지 않는다.
  await encode(await rec.stop(), 'flow-video', 0);
};

/**
 * 강점 구역의 폰 영상: 424 x 848 폰 창에서 연 플레이그라운드가 10초 재생된다. 트랙 화면을 보이다가 절반쯤에서 콘솔 화면으로 바꾼다.
 * 카드에서 폰의 아래쪽은 잘리므로 트랙이 위쪽을 채우게 아카펠라의 볼륨 레인을 펴 둔다.
 * 소개 페이지에서는 폭 300px 안팎으로 작게 보이므로 600 x 1200으로 받는다. 상태 표시줄은 영상에 넣지 않는다(폰 틀이 그린다).
 */
const phoneVideo = async () => {
  await launch('phone', [`--force-device-scale-factor=${600 / 424}`]);
  const rec = recorder(chrome, path.join(frames, 'phone'));
  await mkdir(path.join(frames, 'phone'));
  await send('Emulation.setDeviceMetricsOverride', { width: 424, height: 848, deviceScaleFactor: 600 / 424, mobile: true });
  await send('Page.navigate', { url: `${base}privacy.html` });
  await wait(1000);
  await run('localStorage.clear()');
  await remember({
    'acapella-playground-inspector-pane': 'clip',
    'acapella-playground-layout': JSON.stringify({ inspector: 228, head: 190, console: 407, busShare: 0.3, samples: 380, sampleList: 220 }),
  });
  await send('Page.navigate', { url: `${base}playground.html?daw` });
  await wait(2500);
  const { result: input } = await send('Runtime.evaluate', { expression: `document.getElementById('file-project')` });
  await send('DOM.setFileInputFiles', { files: [flowFile], objectId: input.objectId });
  // 늘인 아카펠라를 계산하고 알림이 사라질 때까지 기다린다.
  await wait(9000);
  // 콘솔을 한 번 열었다 닫는다. 처음 그릴 때 걸리는 시간이 영상에서 끊김으로 보이지 않게.
  await run(`document.querySelector('.ph-view[data-view="console"]').click()`);
  await wait(500);
  await run(`document.querySelector('.ph-view[data-view="tracks"]').click()`);
  // 그래프가 있는 트랙의 레인은 프로젝트를 열 때 이미 펴져 있을 수 있다. 접혀 있을 때만 누른다.
  await run(`document.querySelector('.thead [data-act="lanes"][aria-pressed="false"]')?.click()`);
  await wait(500);
  // 아카펠라 클립은 둘째 마디(3.6초쯤)에 들어온다. 재생을 먼저 시작하고 조금 뒤부터 찍어, 영상이 시작되면 곧 아카펠라가 나온다.
  await run(`document.getElementById('ph-play').click()`);
  await wait(2800);
  await rec.start(600, 1200);
  await rec.resume();
  await wait(5500);
  await run(`document.querySelector('.ph-view[data-view="console"]').click()`);
  await wait(4500);
  // 그림은 첫 장면이라 영상이 시작될 때 튀지 않는다.
  await encode(await rec.stop(), 'phone-video', 0);
};

/** DJ 영상에서 마우스를 누른 채 points(화면 좌표)를 차례로 지나 ms 동안 끌고 놓는다. 점 사이는 부드럽게 잇는다. */
const sweep = async (points, ms) => {
  const mouse = (type, [x, y], buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mousePressed', points[0], 1);
  const steps = Math.round(ms / 40);
  const started = Date.now();
  let at = points[0];
  for (let i = 1; i <= steps; i += 1) {
    // 점 사이를 코사인으로 이어 손끝이 꺾이는 곳에서도 속도가 부드럽게 바뀌게 한다.
    const t = (i / steps) * (points.length - 1);
    const n = Math.min(Math.floor(t), points.length - 2);
    const k = (1 - Math.cos((t - n) * Math.PI)) / 2;
    at = [0, 1].map((j) => points[n][j] + (points[n + 1][j] - points[n][j]) * k);
    await mouse('mouseMoved', at, 1);
    // 보내는 데 걸린 시간만큼 덜 기다려 전체 길이가 ms에 맞게 한다.
    await wait(Math.max(0, started + (ms * i) / steps - Date.now()));
  }
  await mouse('mouseReleased', at, 0);
};

/**
 * 강점 구역의 DJ 영상: 트랙 화면 위에 편 퍼포먼스를 찍는다.
 * 창을 1.5배로 받고, 화면 중계 장면에서 퍼포먼스(#dj-timeline) 맨 위부터 트랙 화면까지 800 x 792만 잘라 영상으로 굳힌다.
 * 창의 폭이 900px 이하면 폰 화면이 되어 노브와 패드가 한 번에 보이지 않는다. 그래서 인스펙터를 편 채 퍼포먼스의 폭이 800px이 되게 창을 열고, 왼쪽의 인스펙터는 잘라 낸다.
 * 프로젝트를 재생하는 동안 터치 패드를 문지르고, 효과음 패드 몇 개를 두드리고, 리버브 노브를 올렸다 되돌린다.
 * 영상이 되풀이될 때 튀지 않게, 끝날 때 노브와 패드는 처음 모습으로 돌아온다(터치 패드는 떼면 누르기 전 값으로 돌아간다).
 */
const djVideo = async () => {
  await launch('dj', ['--force-device-scale-factor=1.5']);
  const rec = recorder(chrome, path.join(frames, 'dj'));
  await mkdir(path.join(frames, 'dj'));
  const size = (width) => send('Emulation.setDeviceMetricsOverride', { width, height: 1200, deviceScaleFactor: 1.5, mobile: false });
  await size(1100);
  await send('Page.navigate', { url: `${base}privacy.html` });
  await wait(1000);
  await run('localStorage.clear()');
  await remember({
    'acapella-playground-inspector-pane': 'clip',
    'acapella-playground-layout': JSON.stringify({ inspector: 228, head: 232, console: 28, busShare: 0.3, samples: 380, sampleList: 220 }),
  });
  await send('Page.navigate', { url: `${base}playground.html?daw` });
  await wait(2500);
  const { result: input } = await send('Runtime.evaluate', { expression: `document.getElementById('file-project')` });
  await send('DOM.setFileInputFiles', { files: [flowFile], objectId: input.objectId });
  // 늘인 아카펠라를 계산하고 알림이 사라질 때까지 기다린다.
  await wait(10000);
  await run(`document.querySelector('.mb-menu [data-act="dj-timeline"]').click()`);
  await wait(800);
  const width = 800 + await run(`document.getElementById('dj-timeline').getBoundingClientRect().left`);   // 왼쪽의 세로 단추 줄과 인스펙터를 더한 창의 폭
  await size(width);
  await wait(400);
  // 효과는 첫 트랙(아카펠라)에 걸린다. 아카펠라가 들어오는 둘째 마디(3.6초)를 지나도록 조금 재생한 뒤 노브를 맞춘다.
  await run(`document.querySelector('.mb-menu [data-act="play"]').click()`);
  await wait(2500);

  const centerOf = (selector, index = 0, fx = 0.5, fy = 0.5) => run(`(() => {
    const r = document.querySelectorAll(${JSON.stringify(selector)})[${index}].getBoundingClientRect();
    return [r.left + r.width * ${fx}, r.top + r.height * ${fy}];
  })()`);
  const knob = (index) => centerOf('#djt-panel .dj-knob', index);
  /** 노브를 누른 채 위로 rise만큼(음수면 아래로) ms 동안 끌어 돌린다. */
  const turn = async (index, rise, ms = 320) => {
    const [x, y] = await knob(index);
    await sweep([[x, y], [x, y - rise]], ms);
  };
  // 처음 모습: 필터는 LP 쪽, 에코와 리버브는 조금 건다. 에코가 걸려 있어 터치 패드 위의 단추가 ON이 된다.
  await turn(0, -26);
  await turn(1, 46);
  await turn(2, 30);
  // 패드 소리는 처음 누를 때 받아 풀므로, 영상에서 쓸 패드를 미리 한 번씩 눌러 두고 소리가 끝날 때까지 기다린다.
  const PADS = { horn: 0, laser: 2, scratch: 3, clap: 7, vox: 9 };
  const pad = async (name) => press(await centerOf('#dj-pads .dj-pad', PADS[name]));
  for (const name of Object.keys(PADS)) await pad(name);
  await wait(3500);
  await run('document.activeElement.blur()');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await wait(400);

  // 잘라 낼 칸: 퍼포먼스 맨 위부터 792픽셀(index.html의 영상 크기 1200 x 1188). CSS 픽셀을 1.5배 한 화소로 바꾸고 짝수로 맞춘다(영상 yuv420p는 가로세로가 짝수여야 한다).
  const box = await run(`(() => { const r = document.getElementById('dj-timeline').getBoundingClientRect(); return [r.left, r.top, r.width, 792]; })()`);
  const [x, y, w, h] = box.map((v) => Math.round((v * 1.5) / 2) * 2);
  const crop = { x, y, w, h };

  const touch = (fx, fy) => centerOf('#djt-panel .deck-pad', 0, fx, fy);
  await rec.start(width * 1.5, 1800);
  await rec.resume();
  await wait(600);
  // 터치 패드: 왼쪽 아래에서 위로 쓸어 올렸다가 오른쪽으로 넘기고 내려온다. 노브의 필터와 에코 값이 손끝을 따라 움직인다.
  await sweep(await Promise.all([[0.3, 0.8], [0.18, 0.4], [0.45, 0.15], [0.8, 0.3], [0.65, 0.75]].map(([fx, fy]) => touch(fx, fy))), 2400);
  await wait(400);
  // 효과음 패드: 소리가 나는 동안 패드에 불이 켜진다. 짧은 소리만 골라 영상이 끝나기 전에 모두 꺼지게 한다.
  for (const [name, gap] of [['horn', 650], ['scratch', 450], ['clap', 450], ['vox', 650], ['laser', 550], ['scratch', 450], ['clap', 500]]) {
    await pad(name);
    await wait(gap);
  }
  // 리버브 노브를 올렸다가 같은 만큼 내려 처음 값으로 돌린다.
  await turn(2, 44, 700);
  await wait(300);
  await turn(2, -44, 700);
  await run('document.activeElement.blur()');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await wait(700);
  // 그림은 첫 장면이라 영상이 시작될 때 튀지 않는다.
  await encode(await rec.stop(), 'dj-video', 0, crop);
};

try {
  if (want('hero')) await heroVideo();
  if (want('flow')) await flowVideo();
  if (want('phone')) await phoneVideo();
  if (want('dj')) await djVideo();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await chrome?.close();
  await server.close();
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
process.exit();
