// 이 브라우저에 저장한 것과 클라우드에 있는 것이 어떤 관계인지 가린다.
//
// 같은 프로젝트를 여러 컴퓨터에서 고칠 수 있다. 저장한 시각만 견주면 다른 컴퓨터에서 고친 것을 모르고 덮어쓰므로,
// 클라우드와 마지막으로 맞춘 버전을 칸마다 적어 둔다. 클라우드에 있는 것이 그 버전이 아니면 다른 곳에서 고친 것이다.
// 이름만 바꾸면 저장한 시각은 그대로라서, 버전은 저장한 시각과 이름으로 가린다.
// 저장 칸(IndexedDB)에 함께 두면 올릴 때마다 소리까지 다시 써야 해서 localStorage에 따로 적는다.

const KEY = 'acapella-playground-synced';   // { [칸 id]: 맞춘 버전 { savedAt, name } }

// 클라우드가 받는 한계. 보안 규칙(storage.rules의 크기, firestore.rules의 이름 길이)과 같은 값이라 바꿀 때 함께 바꾼다.
const MAX_SIZE = 200 * 1024 * 1024;   // 파일은 이 크기(바이트)보다 작아야 한다
const MAX_NAME = 200;                 // 목록에 적는 이름의 길이

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
};

const write = (id, version) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: version }));   // undefined면 그 칸이 빠진다
  } catch {
    // 적지 못하면 다음에 다른 버전으로 보고 먼저 물을 뿐이다.
  }
};

/** 칸을 클라우드에 다 올렸거나 클라우드에서 받았을 때 */
export const markSynced = ({ id, savedAt, name }) => write(id, { savedAt, name });

/** 칸을 지웠을 때 */
export const forgetSynced = (id) => write(id, undefined);

/** 칸을 모두 지웠을 때 */
export const forgetAllSynced = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 막힌 저장소에는 적어 둔 것도 없다.
  }
};

/**
 * 칸을 덮어써 저장하거나 이름을 바꿀 때, 적어 둔 것이 없으면 바로 앞 버전(before)을 맞춘 버전으로 적는다.
 * 이 기능이 생기기 전에 올려 둔 프로젝트를 이어서 고칠 때 다른 버전이라고 묻지 않게 한다. 올린 적이 없는 칸은 클라우드에 없으므로 상관없다.
 */
export const keepSynced = (before) => {
  if (read()[before.id] === undefined) markSynced(before);
};

/** 클라우드 목록에 적을 이름. 너무 길면 뒤를 자른다(그림 문자가 반만 남으면 그것도 뺀다). 파일 안의 이름은 그대로다. */
export const cloudName = (name) => name.slice(0, MAX_NAME).replace(/[\uD800-\uDBFF]$/, '');

/** 이름이 같은지. 클라우드에는 자른 이름이 있으므로 자른 것끼리 견준다. */
export const sameName = (a, b) => cloudName(a.name) === cloudName(b.name);

const isSame = (a, b) => a.savedAt === b?.savedAt && sameName(a, b);

/**
 * 이 브라우저의 칸(local)과 클라우드에 있는 것(remote)의 관계
 *   none    클라우드에 없다
 *   same    같은 버전이다
 *   newer   클라우드에 있는 것을 이어서 여기서 더 고쳤다
 *   older   여기 있는 것을 이어서 다른 곳에서 더 고쳤다
 *   differ  두 곳에서 따로 고쳤거나, 이어서 고친 것인지 알 수 없다
 */
export const cloudState = (local, remote) => {
  if (!remote) return 'none';
  if (isSame(local, remote)) return 'same';
  const synced = read()[local.id];
  if (isSame(remote, synced)) return 'newer';
  // 다른 계정에 올려 둔 것을 이어서 고친 것으로 잘못 보지 않게 시각도 본다.
  if (isSame(local, synced) && remote.savedAt >= local.savedAt) return 'older';
  return 'differ';
};

/**
 * 클라우드에 올리기에는 너무 큰 칸인지. 올리기 전에 가린다.
 * 그냥 올리면 규칙이 파일을 다 받은 뒤에야 거절하고, 까닭도 '권한 없음'으로만 알려 준다.
 */
export const isTooBig = ({ size }) => size >= MAX_SIZE;

/** 이 브라우저의 칸에 클라우드에 없는 내용이 있는지. 있으면 지우거나 클라우드 것으로 바꾸기 전에 묻는다. */
export const onlyHere = (local, remote) => ['none', 'newer', 'differ'].includes(cloudState(local, remote));

/** 클라우드에 이 브라우저가 모르는 내용이 있는지. 있으면 올려서 덮어쓰기 전에 묻는다. */
export const onlyInCloud = (local, remote) => ['older', 'differ'].includes(cloudState(local, remote));
