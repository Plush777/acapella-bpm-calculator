// 클라우드 저장(Firebase). 이메일로 로그인하고, 저장 목록의 프로젝트를 올리고 받는다.
//
// 저장 위치 (uid는 로그인한 사람):
//   Firestore  users/{uid}/projects/{id}       { name, savedAt, clips, tracks, size }
//   Storage    users/{uid}/projects/{id}.abpm  프로젝트 파일 그대로
// id는 기기 저장 목록의 칸 id와 같다. 같은 프로젝트를 다시 올리면 덮어쓴다.
//
// Firebase 코드는 처음 쓸 때 불러온다. 설정이 없거나 앱(Android, iOS, Windows)에서 열면 켜지 않는다.

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Android, iOS 앱은 Capacitor가 알려 주고, 데스크톱 앱은 app:// 주소로 연다(electron/serve.cjs).
// 사용자 에이전트의 'Electron'으로는 가리지 않는다. Electron으로 만든 다른 브라우저도 있어서다.
const isApp = () => Boolean(window.Capacitor?.isNativePlatform?.()) || !/^https?:$/.test(window.location.protocol);

/** 클라우드 저장을 쓸 수 있는지. 웹에서, Firebase 설정이 있을 때만. */
export const cloudEnabled = Boolean(config.apiKey && config.projectId && config.storageBucket) && !isApp();

let ready = null;

const sdk = () => {
  ready ??= (async () => {
    const [{ initializeApp }, auth, store, storage] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore/lite'),   // 실시간 구독이 필요 없어서 가벼운 판을 쓴다
      import('firebase/storage'),
    ]);
    const app = initializeApp(config);
    const bucket = storage.getStorage(app);
    // 기본값은 실패해도 10분 동안 다시 시도해서 '받는 중…'에 오래 멈춰 보인다. 그 전에 그만두고 알린다.
    bucket.maxOperationRetryTime = 30 * 1000;
    bucket.maxUploadRetryTime = 2 * 60 * 1000;
    return {
      auth, store, storage,
      authApp: auth.getAuth(app),
      db: store.getFirestore(app),
      bucket,
    };
  })();
  return ready;
};

const MESSAGES = {
  'auth/invalid-email': '이메일 주소 모양이 올바르지 않습니다.',
  'auth/missing-password': '비밀번호를 넣어 주세요.',
  'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
  'auth/email-already-in-use': '이미 가입한 이메일입니다. 로그인해 주세요.',
  'auth/invalid-credential': '이메일이나 비밀번호가 맞지 않습니다.',
  'auth/user-not-found': '이메일이나 비밀번호가 맞지 않습니다.',
  'auth/wrong-password': '이메일이나 비밀번호가 맞지 않습니다.',
  'auth/too-many-requests': '시도가 너무 많습니다. 잠시 뒤에 다시 해 주세요.',
  'auth/network-request-failed': '인터넷에 연결되어 있지 않습니다.',
  'storage/unauthorized': '클라우드에 저장할 권한이 없습니다. 다시 로그인해 주세요.',
  'storage/quota-exceeded': '클라우드 저장 공간이 부족합니다.',
  'storage/object-not-found': '클라우드에서 파일을 찾지 못했습니다.',
  'storage/retry-limit-exceeded': '클라우드에서 응답이 없습니다. 인터넷 연결을 확인하고 다시 해 주세요.',
  'permission-denied': '클라우드에 접근할 권한이 없습니다. 다시 로그인해 주세요.',
  unavailable: '인터넷에 연결되어 있지 않습니다.',
  // 아래는 Firebase 설정이 덜 된 경우. 사이트 관리자가 고쳐야 한다.
  'auth/operation-not-allowed': '이메일 로그인이 꺼져 있습니다. (Firebase 콘솔에서 이메일/비밀번호 로그인을 켜야 합니다)',
  'auth/configuration-not-found': '이메일 로그인이 꺼져 있습니다. (Firebase 콘솔에서 이메일/비밀번호 로그인을 켜야 합니다)',
};

/** Firebase 오류를 화면에 보여 줄 문장으로 바꾼다. */
export const cloudMessage = (error, fallback = '클라우드 작업을 하지 못했습니다.') => {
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

/** 로그인 상태가 바뀔 때마다 cb(user | null)를 부른다. user는 { email }. */
export const watchUser = async (cb) => {
  const { auth, authApp } = await sdk();
  return auth.onAuthStateChanged(authApp, (user) => cb(user ? { email: user.email } : null));
};

export const signIn = async (email, password) => {
  const { auth, authApp } = await sdk();
  await auth.signInWithEmailAndPassword(authApp, email, password);
};

export const signUp = async (email, password) => {
  const { auth, authApp } = await sdk();
  await auth.createUserWithEmailAndPassword(authApp, email, password);
};

export const signOut = async () => {
  const { auth, authApp } = await sdk();
  await auth.signOut(authApp);
};

export const resetPassword = async (email) => {
  const { auth, authApp } = await sdk();
  authApp.languageCode = 'ko';
  await auth.sendPasswordResetEmail(authApp, email);
};

/* ---------- 프로젝트 ---------- */

const paths = async (id) => {
  const user = await uid();
  return { doc: `users/${user}/projects/${id}`, file: `users/${user}/projects/${id}.abpm`, list: `users/${user}/projects` };
};

/** 클라우드에 올린 프로젝트 목록. 최근에 올린 것부터. */
export const listCloud = async () => {
  const { store, db } = await sdk();
  const { list } = await paths('_');
  const snap = await store.getDocs(store.query(store.collection(db, list), store.orderBy('savedAt', 'desc')));
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

/** 기기 저장 목록의 칸 하나를 올린다. entry: { id, name, savedAt, clips, tracks, size, blob } */
export const uploadCloud = async ({ id, name, savedAt, clips, tracks, size, blob }) => {
  const { store, storage, db, bucket } = await sdk();
  const where = await paths(id);
  await storage.uploadBytes(storage.ref(bucket, where.file), blob, { contentType: 'application/octet-stream' });
  await store.setDoc(store.doc(db, where.doc), { name, savedAt, clips, tracks, size });
};

/** 클라우드의 프로젝트 파일을 받는다. */
export const downloadCloud = async (id) => {
  const { storage, bucket } = await sdk();
  const where = await paths(id);
  return storage.getBlob(storage.ref(bucket, where.file));
};

export const deleteCloud = async (id) => {
  const { store, storage, db, bucket } = await sdk();
  const where = await paths(id);
  await storage.deleteObject(storage.ref(bucket, where.file)).catch((error) => {
    if (error?.code !== 'storage/object-not-found') throw error;
  });
  await store.deleteDoc(store.doc(db, where.doc));
};
