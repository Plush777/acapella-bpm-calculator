// 클라우드 저장(Firebase). Google 계정으로 로그인하고, 저장 목록의 프로젝트를 올리고 받는다.
//
// 저장 위치 (uid는 로그인한 사람):
//   Firestore  users/{uid}/projects/{id}       { name, savedAt, clips, tracks, size }
//   Storage    users/{uid}/projects/{id}.abpm  프로젝트 파일 그대로
// id는 이 브라우저 저장 목록의 칸 id와 같다. 같은 프로젝트를 다시 올리면 덮어쓴다.
//
// Firebase 코드는 처음 쓸 때 불러온다. 설정이 없거나 앱(Android, iOS, Windows)에서 열면 켜지 않는다.

import { cloudName } from './cloud-sync.js';
import { isApp } from './platform.js';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/** 클라우드 저장을 쓸 수 있는지. 웹에서, Firebase 설정이 있을 때만. */
export const cloudEnabled = Boolean(config.apiKey && config.projectId && config.storageBucket) && !isApp();

let ready = null;
let dataReady = null;

// 로그인(Auth) 코드. 폰과 Safari에서는 불러오자마자 로그인 창을 준비하려고 Google에 연결한다.
// 로그인하지 않을 방문자까지 연결되지 않게, 로그인해 둔 사람이거나 곧 로그인할 수 있을 때(prepareSignIn)만 불러온다.
const sdk = () => {
  ready ??= (async () => {
    const [{ initializeApp }, auth] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
    ]);
    const app = initializeApp(config);
    return { app, auth, authApp: auth.getAuth(app) };
  })().catch((error) => {
    ready = null;   // 불러오기에 실패했으면 다음에 다시 시도한다
    throw error;
  });
  return ready;
};

// App Check: 이 사이트에서 보낸 요청에만 토큰(reCAPTCHA Enterprise)을 붙인다.
// Firebase 콘솔에서 Firestore, Storage를 시행(Enforce)하면 토큰 없는 요청은 규칙을 보기 전에 막힌다.
// 사이트 키가 없으면 켜지 않는다(시행 전에는 그래도 동작한다).
const appCheck = async (app) => {
  const siteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;
  if (!siteKey) return;
  const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check');
  // 개발 서버(vite)에서는 reCAPTCHA 대신 디버그 토큰을 쓴다. 처음 쓸 때 브라우저 콘솔에 토큰이 찍히고,
  // 그 값을 Firebase 콘솔 → App Check → 앱 → 디버그 토큰 관리에 등록한다.
  if (import.meta.env.DEV) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
};

// 저장소(Firestore, Storage)는 로그인한 사람이 처음 목록을 보거나 올릴 때 불러온다.
// App Check도 이때 켠다. 로그인하지 않은 방문자에게는 reCAPTCHA를 돌리지 않는다.
const data = () => {
  dataReady ??= (async () => {
    const { app } = await sdk();
    await appCheck(app);   // Firestore, Storage를 만들기 전에 켠다
    const [store, storage] = await Promise.all([
      import('firebase/firestore/lite'),   // 실시간 구독이 필요 없어서 가벼운 판을 쓴다
      import('firebase/storage'),
    ]);
    const bucket = storage.getStorage(app);
    // 기본값은 실패해도 10분 동안 다시 시도해서 '받는 중…'에 오래 멈춰 보인다. 그 전에 그만두고 알린다.
    bucket.maxOperationRetryTime = 30 * 1000;
    bucket.maxUploadRetryTime = 2 * 60 * 1000;
    return { store, storage, db: store.getFirestore(app), bucket };
  })().catch((error) => {
    dataReady = null;   // 불러오기에 실패했으면 다음에 다시 시도한다
    throw error;
  });
  return dataReady;
};

// 로그인 창을 사용자가 닫았거나 겹쳐 열어서 그만둔 경우. 알릴 것이 없다.
const CANCELLED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']);

const MESSAGES = {
  'auth/popup-blocked': '로그인 창이 막혔습니다. 브라우저 주소창에서 팝업을 허용하고 다시 눌러 주세요.',
  'auth/account-exists-with-different-credential': '이 이메일은 다른 방식으로 가입되어 있습니다.',
  'auth/user-disabled': '사용이 중지된 계정입니다.',
  'auth/too-many-requests': '시도가 너무 많습니다. 잠시 뒤에 다시 해 주세요.',
  'auth/network-request-failed': '인터넷에 연결되어 있지 않습니다.',
  'auth/user-mismatch': '지금 로그인한 것과 다른 계정을 골랐습니다. 같은 계정으로 다시 해 주세요.',
  'storage/unauthorized': '클라우드에 저장할 권한이 없습니다. 다시 로그인해 주세요.',
  'storage/quota-exceeded': '클라우드 저장 공간이 부족합니다.',
  'storage/object-not-found': '클라우드에서 파일을 찾지 못했습니다.',
  'storage/retry-limit-exceeded': '클라우드에서 응답이 없습니다. 인터넷 연결을 확인하고 다시 해 주세요.',
  'permission-denied': '클라우드에 접근할 권한이 없습니다. 다시 로그인해 주세요.',
  unavailable: '인터넷에 연결되어 있지 않습니다.',
  // 아래는 Firebase 설정이 덜 된 경우. 사이트 관리자가 고쳐야 한다.
  'auth/operation-not-allowed': 'Google 로그인이 꺼져 있습니다. (Firebase 콘솔에서 Google 로그인을 켜야 합니다)',
  'auth/configuration-not-found': 'Google 로그인이 꺼져 있습니다. (Firebase 콘솔에서 Google 로그인을 켜야 합니다)',
  'auth/unauthorized-domain': '이 주소에서는 로그인할 수 없습니다. (Firebase 콘솔의 승인된 도메인에 이 주소를 더해야 합니다)',
};

/** Firebase 오류를 화면에 보여 줄 문장으로 바꾼다. */
export const cloudMessage = (error, fallback = '클라우드 작업을 하지 못했습니다.') => {
  if (CANCELLED.has(error?.code)) return '';
  if (String(error?.code).startsWith('auth/api-key-not-valid')) return '클라우드 설정이 올바르지 않습니다. (Firebase API 키를 확인해 주세요)';
  return MESSAGES[error?.code] || error?.userMessage || fallback;
};

const uid = async () => {
  const { authApp } = await sdk();
  const user = authApp.currentUser;
  if (!user) throw Object.assign(new Error('not signed in'), { userMessage: '먼저 로그인해 주세요.' });
  return user.uid;
};

/* ---------- 로그인 ---------- */

// Google 계정으로만 로그인한다. 이메일 확인과 대량 가입 막기는 Google이 맡는다.
// 보안 규칙도 Google로 로그인한 계정만 받는다(firestore.rules, storage.rules).

const SIGNED_KEY = 'acapella-playground-signed-in';   // 이 브라우저에 로그인해 있으면 '1', 로그아웃했으면 '0'
const watchers = new Set();
let watching = null;
let shown;   // 마지막으로 알린 user. 아직 모르면 undefined

/** 로그인 코드를 불러와 로그인 상태가 바뀔 때마다 watchers에 알린다. 여러 번 불러도 한 번만 한다. */
const watch = () => {
  watching ??= (async () => {
    const { auth, authApp } = await sdk();
    auth.onAuthStateChanged(authApp, (user) => {
      try {
        localStorage.setItem(SIGNED_KEY, user ? '1' : '0');
      } catch {
        // 적지 못하는 브라우저에서는 다음에도 로그인 코드를 불러와 확인한다(wasSignedIn).
      }
      shown = user ? { email: user.email, name: user.displayName || user.email, photo: user.photoURL || '' } : null;
      watchers.forEach((cb) => cb(shown));
    });
  })().catch((error) => {
    watching = null;
    throw error;
  });
  return watching;
};

/** 로그인해 둔 브라우저인지. 적어 둔 것이 없으면(적기 전에 로그인했거나 처음 온 사람) Firebase가 로그인 상태를 두는 저장소가 있는지 본다. */
const wasSignedIn = async () => {
  try {
    const noted = localStorage.getItem(SIGNED_KEY);
    if (noted !== null) return noted === '1';
    const stores = await indexedDB.databases();
    return stores.some(({ name }) => name === 'firebaseLocalStorageDb');
  } catch {
    return true;   // 알 수 없으면 확인한다. 그래야 로그인이 이어진다.
  }
};

/** 로그인 상태가 바뀔 때마다 cb(user | null)를 부른다. user는 { email, name, photo }. 부르기 전에는 로그인하지 않은 것이다. */
export const watchUser = async (cb) => {
  watchers.add(cb);
  if (shown !== undefined) cb(shown);
  if (await wasSignedIn()) await watch();
};

/** 로그인 단추가 보이는 메뉴나 창을 열 때 부른다. 단추를 누른 뒤에 불러오면 늦어서 Safari가 로그인 창을 막는다. */
export const prepareSignIn = () => {
  watch().catch(() => {});   // 실패하면 단추를 누를 때 다시 하고 그때 알린다
};

// 다른 창에서 로그인하면 이 창도 로그인한 상태가 되게 한다. 로그아웃은 Firebase가 창마다 알려 준다.
if (cloudEnabled) {
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === SIGNED_KEY && newValue === '1') prepareSignIn();
  });
}

/** Google 로그인 창을 띄운다. 클릭 처리 안에서 불러야 브라우저가 창을 막지 않는다. */
export const signIn = async () => {
  await watch();
  const { auth, authApp } = await sdk();
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });   // 여러 계정이 있으면 고르게 한다.
  await auth.signInWithPopup(authApp, provider);
};

export const signOut = async () => {
  const { auth, authApp } = await sdk();
  await auth.signOut(authApp);
};

/**
 * Google 로그인 창을 다시 띄워 지금 로그인한 본인인지 확인한다. 회원 탈퇴 전에 쓴다. 다른 계정을 고르면 오류가 난다.
 * Firebase는 방금 로그인한 사람만 계정을 지울 수 있게 한다. 다 지우고 나서 막히지 않게 먼저 확인한다. signIn처럼 클릭 처리 안에서 부른다.
 */
export const confirmUser = async () => {
  const { auth, authApp } = await sdk();
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ login_hint: authApp.currentUser.email });
  await auth.reauthenticateWithPopup(authApp.currentUser, provider);
};

/**
 * 클라우드에 올린 것을 모두 지우고 이 서비스의 계정을 지운다. Google 계정은 그대로 있다. 끝나면 로그아웃한 상태가 된다.
 * 도중에 실패하면 계정은 남으므로 다시 하면 된다.
 */
export const deleteAccount = async () => {
  const { auth, authApp } = await sdk();
  const { list } = await paths('_');
  const { store, storage, db, bucket } = await data();
  // 지우는 사이에 다른 창에서 올리던 것이 끝날 수 있어, 남은 것이 없는지 보고 있으면 또 지운다.
  // 계속 올라오면 끝나지 않으므로 다섯 번까지만 한다.
  for (let left = 5; left > 0; left -= 1) {
    // 목록에 없는 파일(올리다 만 것)도 남지 않게 폴더에 있는 것을 모두 지운다.
    const [{ items }, { docs }] = await Promise.all([
      storage.listAll(storage.ref(bucket, list)),
      store.getDocs(store.collection(db, list)),
    ]);
    if (!items.length && !docs.length) break;
    await Promise.all(items.map(removeFile));
    await Promise.all(docs.map((doc) => store.deleteDoc(doc.ref)));
  }
  await auth.deleteUser(authApp.currentUser);
};

/* ---------- 프로젝트 ---------- */

const paths = async (id) => {
  const user = await uid();
  return { doc: `users/${user}/projects/${id}`, file: `users/${user}/projects/${id}.abpm`, list: `users/${user}/projects` };
};

/** 클라우드에 올린 프로젝트 목록. 최근에 올린 것부터. */
export const listCloud = async () => {
  const { list } = await paths('_');
  const { store, db } = await data();
  const snap = await store.getDocs(store.query(store.collection(db, list), store.orderBy('savedAt', 'desc')));
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

/** 클라우드에 있는 프로젝트 하나의 목록 정보. 없으면 null */
export const findCloud = async (id) => {
  const where = await paths(id);
  const { store, db } = await data();
  const snap = await store.getDoc(store.doc(db, where.doc));
  return snap.exists() ? { id, ...snap.data() } : null;
};

/** 이 브라우저 저장 목록의 칸 하나를 올린다. 너무 큰 칸(isTooBig)은 부르기 전에 거른다. entry: { id, name, savedAt, clips, tracks, size, blob } */
export const uploadCloud = async ({ id, name, savedAt, clips, tracks, size, blob }) => {
  const where = await paths(id);
  const { store, storage, db, bucket } = await data();
  await storage.uploadBytes(storage.ref(bucket, where.file), blob, { contentType: 'application/octet-stream' });
  await store.setDoc(store.doc(db, where.doc), { name: cloudName(name), savedAt, clips, tracks, size });
};

/** 클라우드의 프로젝트 파일을 받는다. */
export const downloadCloud = async (id) => {
  const where = await paths(id);
  const { storage, bucket } = await data();
  return storage.getBlob(storage.ref(bucket, where.file));
};

/** 클라우드의 파일 하나를 지운다. 이미 없으면 그대로 끝난다. */
const removeFile = async (file) => {
  const { storage } = await data();
  await storage.deleteObject(file).catch((error) => {
    if (error?.code !== 'storage/object-not-found') throw error;
  });
};

export const deleteCloud = async (id) => {
  const where = await paths(id);
  const { store, storage, db, bucket } = await data();
  await removeFile(storage.ref(bucket, where.file));
  await store.deleteDoc(store.doc(db, where.doc));
};
