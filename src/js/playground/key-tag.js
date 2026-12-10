// 오디오 파일 태그(메타데이터)에 적힌 음악 키를 읽는다. 소리를 분석한 추정값과 달리 누군가 적어 둔 값이다.
// 음원을 만든 사람, 샘플 사이트, DJ 프로그램(Rekordbox, Mixed In Key, Traktor 등)이 이 칸에 키를 적는다.
//
//   MP3, WAV, AIFF   ID3 태그의 TKEY 칸 (WAV, AIFF는 'id3 ' 덩어리 안)
//   FLAC, OGG, Opus  Vorbis comment의 KEY, INITIALKEY 칸
//   M4A, MP4, AAC    iTunes 자유 칸 ----:com.apple.iTunes:initialkey
//
// 태그가 없거나 읽을 수 없으면 null. 망가진 파일이어도 오류를 내지 않고 null을 돌려준다.

import { parseKeyText } from './key.js';

const text = (bytes, from, to, encoding = 'latin1') => {
  try {
    return new TextDecoder(encoding).decode(bytes.subarray(from, to));
  } catch {
    return '';
  }
};

const fourCC = (bytes, at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

const be32 = (bytes, at) => ((bytes[at] << 24) >>> 0) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];
const le32 = (bytes, at) => bytes[at] + (bytes[at + 1] << 8) + (bytes[at + 2] << 16) + ((bytes[at + 3] << 24) >>> 0);
const syncsafe = (bytes, at) => (bytes[at] << 21) | (bytes[at + 1] << 14) | (bytes[at + 2] << 7) | bytes[at + 3];

/* ---------- ID3v2 (MP3, WAV, AIFF) ---------- */

/** ID3 글자 칸: 첫 바이트가 글자 방식(0 latin1, 1 UTF-16 BOM, 2 UTF-16BE, 3 UTF-8)이다. */
const id3Text = (bytes, from, to) => {
  const encoding = ['latin1', 'utf-16', 'utf-16be', 'utf-8'][bytes[from]] || 'latin1';
  return text(bytes, from + 1, to, encoding).replace(/\0.*$/s, '');
};

/** at 자리에서 시작하는 ID3v2 태그에서 TKEY를 읽는다. */
const readId3 = (bytes, at = 0) => {
  if (fourCC(bytes, at).slice(0, 3) !== 'ID3') return null;
  const version = bytes[at + 3];
  const flags = bytes[at + 5];
  const end = Math.min(bytes.length, at + 10 + syncsafe(bytes, at + 6));
  let pos = at + 10;
  if (flags & 0x40) pos += version === 4 ? syncsafe(bytes, pos) : be32(bytes, pos) + 4;   // 확장 머리는 건너뛴다.

  const idLength = version === 2 ? 3 : 4;
  const headLength = version === 2 ? 6 : 10;
  while (pos + headLength <= end) {
    const id = text(bytes, pos, pos + idLength);
    if (!/^[A-Z0-9]+$/.test(id)) break;   // 남은 곳은 빈칸(padding)
    let size;
    if (version === 2) size = (bytes[pos + 3] << 16) + (bytes[pos + 4] << 8) + bytes[pos + 5];
    else if (version === 4) size = syncsafe(bytes, pos + 4);
    else size = be32(bytes, pos + 4);
    const body = pos + headLength;
    if (size <= 0 || body + size > end) break;
    if (id === 'TKEY' || id === 'TKE') return parseKeyText(id3Text(bytes, body, body + size));
    pos = body + size;
  }
  return null;
};

/** WAV(RIFF, 작은 끝)나 AIFF(FORM, 큰 끝)의 덩어리들 가운데 ID3 덩어리를 찾는다. */
const readChunks = (bytes, littleEndian) => {
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const id = fourCC(bytes, pos).toLowerCase();
    const size = littleEndian ? le32(bytes, pos + 4) : be32(bytes, pos + 4);
    if (id === 'id3 ') return readId3(bytes, pos + 8);
    pos += 8 + size + (size % 2);   // 덩어리는 짝수 바이트로 맞춘다.
  }
  return null;
};

/* ---------- Vorbis comment (FLAC, OGG, Opus) ---------- */

const KEY_FIELDS = new Set(['KEY', 'INITIALKEY', 'INITIAL_KEY']);

/** Vorbis comment 목록(만든 프로그램 이름 + '이름=값' 글들)에서 키 칸을 찾는다. */
const readVorbisComments = (bytes, at) => {
  let pos = at + 4 + le32(bytes, at);   // 만든 프로그램 이름은 건너뛴다.
  const count = le32(bytes, pos);
  pos += 4;
  for (let i = 0; i < count && pos + 4 <= bytes.length; i += 1) {
    const length = le32(bytes, pos);
    const comment = text(bytes, pos + 4, Math.min(bytes.length, pos + 4 + length), 'utf-8');
    const split = comment.indexOf('=');
    if (split > 0 && KEY_FIELDS.has(comment.slice(0, split).toUpperCase())) return parseKeyText(comment.slice(split + 1));
    pos += 4 + length;
  }
  return null;
};

const readFlac = (bytes, at) => {
  let pos = at + 4;
  while (pos + 4 <= bytes.length) {
    const head = bytes[pos];
    const size = (bytes[pos + 1] << 16) + (bytes[pos + 2] << 8) + bytes[pos + 3];
    if ((head & 0x7f) === 4) return readVorbisComments(bytes, pos + 4);
    if (head & 0x80) break;   // 마지막 정보 덩어리
    pos += 4 + size;
  }
  return null;
};

/** OGG는 앞부분에서 주석 묶음('\x03vorbis', 'OpusTags')을 찾아 읽는다. */
const readOgg = (bytes) => {
  const head = text(bytes, 0, Math.min(bytes.length, 256 * 1024));
  const vorbis = head.indexOf('\x03vorbis');
  if (vorbis >= 0) return readVorbisComments(bytes, vorbis + 7);
  const opus = head.indexOf('OpusTags');
  return opus >= 0 ? readVorbisComments(bytes, opus + 8) : null;
};

/* ---------- MP4 (M4A) ---------- */

const CONTAINERS = new Set(['moov', 'udta', 'meta', 'ilst', '----']);

/** 덩어리(atom)를 따라 들어가 ilst 안의 '----' 칸 가운데 이름이 initialkey인 것을 찾는다. */
const readMp4 = (bytes, from = 0, to = bytes.length, depth = 0) => {
  let pos = from;
  let name = '';
  let value = '';
  while (pos + 8 <= to) {
    let size = be32(bytes, pos);
    const type = fourCC(bytes, pos + 4);
    let body = pos + 8;
    if (size === 1) {
      size = be32(bytes, pos + 8) * 2 ** 32 + be32(bytes, pos + 12);
      body += 8;
    } else if (size === 0) size = to - pos;
    if (size < 8 || pos + size > to) break;
    const end = pos + size;

    if (type === 'name') name = text(bytes, body + 4, end, 'utf-8');
    else if (type === 'data') value = text(bytes, body + 8, end, 'utf-8');
    else if (CONTAINERS.has(type) && depth < 8) {
      // meta는 앞에 4바이트(버전, 표시)가 붙어 있는 꼴이 많다.
      const start = type === 'meta' && be32(bytes, body) === 0 ? body + 4 : body;
      const found = readMp4(bytes, start, end, depth + 1);
      if (found) return found;
    }
    pos = end;
  }
  return /^(initialkey|key)$/i.test(name) && value ? parseKeyText(value) : null;
};

/**
 * 파일 내용에서 태그에 적힌 키를 읽는다.
 * @param {ArrayBuffer} buffer 원본 파일 그대로
 * @returns {{ tonic: number, mode: 'major' | 'minor' } | null}
 */
export const keyFromTag = (buffer) => {
  try {
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 12) return null;
    const magic = fourCC(bytes, 0);
    if (magic.startsWith('ID3')) {
      // MP3. FLAC 앞에 ID3가 붙은 파일도 있어서, ID3에 키가 없으면 그 뒤를 본다.
      const found = readId3(bytes, 0);
      if (found) return found;
      const after = 10 + syncsafe(bytes, 6);
      return fourCC(bytes, after) === 'fLaC' ? readFlac(bytes, after) : null;
    }
    if (magic === 'RIFF') return readChunks(bytes, true);
    if (magic === 'FORM') return readChunks(bytes, false);
    if (magic === 'fLaC') return readFlac(bytes, 0);
    if (magic === 'OggS') return readOgg(bytes);
    if (fourCC(bytes, 4) === 'ftyp') return readMp4(bytes);
    return null;
  } catch {
    return null;
  }
};
