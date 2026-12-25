// DJ 패드 효과음을 암호화하고 푼다. 개발자 도구의 Network 탭이나 프로젝트 파일(.abpm)에서 MP3를 바로 꺼내 가지 못하게 하려는 것이다.
// 푸는 코드와 열쇠도 브라우저로 가므로, 코드를 읽어 풀려는 사람까지 막지는 못한다.
//
// 방식은 ChaCha20(RFC 8439)이다. 브라우저의 crypto.subtle은 https가 아닌 주소(같은 공유기의 폰에서 시험할 때 등)에서 쓸 수 없어 직접 계산한다.
// 빌드할 때(scripts/dj-seal-plugin.mjs)와 브라우저에서 함께 쓴다.
//
// 암호화한 내용의 모양: 논스(12바이트) + 암호문. 같은 열쇠로 다른 소리를 암호화할 때는 논스가 달라야 한다.

const NONCE = 12;

const words = (bytes) => new Uint32Array(Uint8Array.from(bytes).buffer);

/** 열쇠와 논스에서 만든 숫자열을 bytes에 XOR한 새 배열. 한 번 더 하면 원래대로 돌아온다. */
const chacha20 = (bytes, key, nonce) => {
  const input = new Uint32Array(16);
  input.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);   // 'expand 32-byte k'
  input.set(words(key), 4);
  input.set(words(nonce), 13);
  const s = new Uint32Array(16);
  const stream = new Uint8Array(s.buffer);

  const quarter = (a, b, c, d) => {
    s[a] += s[b]; s[d] ^= s[a]; s[d] = (s[d] << 16) | (s[d] >>> 16);
    s[c] += s[d]; s[b] ^= s[c]; s[b] = (s[b] << 12) | (s[b] >>> 20);
    s[a] += s[b]; s[d] ^= s[a]; s[d] = (s[d] << 8) | (s[d] >>> 24);
    s[c] += s[d]; s[b] ^= s[c]; s[b] = (s[b] << 7) | (s[b] >>> 25);
  };

  const out = new Uint8Array(bytes.length);
  for (let at = 0; at < bytes.length; at += 64) {
    s.set(input);
    for (let round = 0; round < 10; round += 1) {
      quarter(0, 4, 8, 12); quarter(1, 5, 9, 13); quarter(2, 6, 10, 14); quarter(3, 7, 11, 15);
      quarter(0, 5, 10, 15); quarter(1, 6, 11, 12); quarter(2, 7, 8, 13); quarter(3, 4, 9, 14);
    }
    for (let i = 0; i < 16; i += 1) s[i] += input[i];
    const end = Math.min(64, bytes.length - at);
    for (let i = 0; i < end; i += 1) out[at + i] = bytes[at + i] ^ stream[i];
    input[12] += 1;
  }
  return out;
};

/**
 * 암호화한다.
 * @param {ArrayBuffer | Uint8Array} bytes
 * @param {Uint8Array} key 32바이트
 * @param {Uint8Array} [nonce] 12바이트. 주지 않으면 그때그때 새로 뽑는다.
 * @returns {Uint8Array}
 */
export const seal = (bytes, key, nonce = crypto.getRandomValues(new Uint8Array(NONCE))) => {
  const body = chacha20(new Uint8Array(bytes), key, nonce);
  const out = new Uint8Array(NONCE + body.length);
  out.set(nonce);
  out.set(body, NONCE);
  return out;
};

/** 암호화한 것을 푼다. @param {ArrayBuffer} sealed @param {Uint8Array} key @returns {ArrayBuffer} */
export const unseal = (sealed, key) => chacha20(new Uint8Array(sealed, NONCE), key, new Uint8Array(sealed, 0, NONCE)).buffer;
