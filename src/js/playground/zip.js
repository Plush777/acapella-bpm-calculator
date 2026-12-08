// 압축하지 않는(stored) ZIP 파일을 만든다. 오디오는 압축해도 거의 줄지 않아서 그대로 담는다.
// 파일 이름은 UTF-8로 적고, 그렇다고 표시한다(일반 목적 비트 11).

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

/** ZIP에 적는 MS-DOS 날짜와 시간 */
const dosTime = (date) => ({
  time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
  day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
});

/**
 * @param {{ name: string, data: Uint8Array | string }[]} files
 * @returns {Blob}
 */
export const createZip = (files) => {
  const encoder = new TextEncoder();
  const { time, day } = dosTime(new Date());
  const parts = [];
  const central = [];
  let offset = 0;

  files.forEach(({ name, data }) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    const nameBytes = encoder.encode(name);
    const crc = crc32(bytes);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);       // 로컬 파일 머리
    local.setUint16(4, 20, true);               // 풀 때 필요한 버전
    local.setUint16(6, 0x0800, true);           // 이름이 UTF-8
    local.setUint16(8, 0, true);                // 압축 안 함
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    parts.push(local, nameBytes, bytes);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);       // 중앙 디렉터리 항목
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, day, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, bytes.length, true);
    entry.setUint32(24, bytes.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);          // 로컬 머리 위치
    central.push(entry, nameBytes);

    offset += 30 + nameBytes.length + bytes.length;
  });

  const centralSize = central.reduce((sum, part) => sum + part.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);           // 중앙 디렉터리 끝
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new Blob([...parts, ...central, end], { type: 'application/zip' });
};
