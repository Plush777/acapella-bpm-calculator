---
name: firebase-cloud
description: 플레이그라운드의 클라우드 저장(Firebase Auth, Firestore, Storage)을 바꿀 때 쓴다. 저장하는 데이터 모양, 보안 규칙, 로그인 방식, 허용 도메인, 모으는 개인정보를 바꾸거나 새 배포 주소를 더할 때의 점검표.
---

# 클라우드 저장 바꾸기

흐름은 `docs/cloud-login.md`, 설정값의 설명은 `.env.example`에 있다.

## 지금 모양

- Firebase 프로젝트 `abpm-playground`, Blaze 요금제(예산 알림 설정).
- 로그인: Google만. 이메일/비밀번호 등 다른 방식은 꺼 둔다(가짜 이메일로 계정을 무한히 만들 수 있어서 바꿨다).
- Firestore `users/{uid}/projects/{id}` = `{ name, savedAt, clips, tracks, size }`
- Storage `users/{uid}/projects/{id}.abpm` = 프로젝트 파일 (200MB 미만, 이름 `[A-Za-z0-9_-]+[.]abpm`)
- `id`는 이 브라우저 저장 목록의 칸 id와 같다. 다시 올리면 덮어쓴다.
- SDK는 `cloud.js`에서 `import()`로 필요할 때만 불러온다. Firestore는 `firebase/firestore/lite`.
  Auth는 로그인해 둔 브라우저이거나 로그인 단추가 보이는 메뉴나 창을 열 때(`prepareSignIn()`), Firestore, Storage, App Check는 로그인한 사람이 처음 클라우드를 쓸 때(`data()`) 불러온다.
  폰과 Safari에서는 Auth를 불러오는 것만으로 `apis.google.com`에 연결된다. 로그인하지 않은 방문자에게 먼저 불러오지 않는다(개인정보처리방침 2-1에 적은 범위).
- App Check: reCAPTCHA Enterprise 웹 키(`VITE_FIREBASE_APPCHECK_SITE_KEY`, Google Cloud → 보안 → Fraud Defense).
  로그인하지 않은 방문자에게는 돌리지 않는다(개인정보처리방침 2-1에 적은 범위). 개발 서버는 디버그 토큰.
  시행은 서비스 단위라, 앱(Android는 Play Integrity, Electron은 공식 제공자 없음)에서 클라우드를 켜기 전에 토큰 받는 방법부터 정한다.
- Storage `maxOperationRetryTime`은 30초(기본 10분이면 실패해도 오래 '처리 중'으로 멈춰 보인다).
- 웹에서만 켠다. 앱(Capacitor 웹뷰, Electron `app://`)에서는 Google 로그인 창이 열리지 않는다.

## 바꿀 때 점검표

- [ ] **보안 규칙**: `firestore.rules`, `storage.rules` 둘 다. 본인(`request.auth.uid == uid`)이고
      `request.auth.token.firebase.sign_in_provider == 'google.com'`일 때만 허용하는 조건을 유지한다.
      배포: `npx firebase-tools deploy --only firestore:rules,storage --project abpm-playground` (사용자가 직접, 또는 허락받고).
      파일 크기(200MB)나 이름 길이(200자)의 한계를 바꾸면 `cloud-sync.js`의 `MAX_SIZE`, `MAX_NAME`과 '200MB'라고 적은 화면 글, 문서도 바꾼다.
      앱이 먼저 가리지 않으면 파일을 다 보낸 뒤에 '권한이 없습니다'라는 엉뚱한 안내가 나온다.
- [ ] **CORS** (`storage-cors.json`): 새 배포 주소나 개발 서버 포트를 더하면 `origin`에 넣고 Cloud Shell에서
      `gcloud storage buckets update gs://abpm-playground.firebasestorage.app --cors-file=storage-cors.json`.
      빠지면 올리기는 되는데 `이 브라우저로 가져오기`(getBlob)가 막힌다.
- [ ] **허용 도메인**: 새 주소는 Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 더한다.
- [ ] **환경 변수**: 새 값이 필요하면 `.env.example`과 Render 환경 변수(`VITE_FIREBASE_*`)를 함께 고친다. `.env.local`은 커밋하지 않는다.
- [ ] **스크립트 규칙**: Firebase 기능을 더해 다른 주소의 스크립트를 부르게 되면 `scripts/daw-csp-plugin.mjs`의 `OUTSIDE`에 그 주소를 더한다.
      빠지면 브라우저가 막고, 개발자 도구 콘솔에 Content Security Policy 오류가 남는다. App Check(reCAPTCHA)는 개발 서버에서 돌지 않으므로 빌드한 것으로도 본다.
- [ ] **개인정보**: 모으는 정보(지금은 Google 이메일, 이름, 프로필 사진 주소, 프로젝트 파일)가 바뀌면 `privacy.html` 2-1과 시행일을 고치고, 7에 바뀐 내용을 한 줄 적는다.
- [ ] **회원 탈퇴**: 사용자마다 클라우드에 새로 저장하는 것이 생기면 `cloud.js`의 `deleteAccount`가 그것도 지우게 한다.
- [ ] **기존 데이터**: 문서 모양을 바꾸면 이미 올라간 문서도 읽을 수 있게 기본값을 둔다.
- [ ] **말없이 올리지 않기**: 로그인 전 저장분은 로그인할 때 묻고(`offerSync`) 올린다. 자동으로 모두 올리지 않는다.
- [ ] **덮어쓰기 전에 묻기**: 올리거나 가져온 뒤에는 `markSynced`로 맞춘 버전을 적고, 클라우드에 모르는 버전이 있으면 올리기 전에 묻는다(`cloud-sync.js`, `settleUpload`).
- [ ] **로그아웃할 때 지우기**: 사용자가 만들거나 가져온 것을 이 브라우저에 새로 저장하면 `main.js`의 `BELONGINGS`에 더한다. 빠뜨리면 '지우고 로그아웃'해도 공용 컴퓨터에 남는다.
- [ ] **오류 문구**: Firebase 오류는 `cloudMessage(error, 기본문구)`로 바꿔 보인다. 사용자가 창을 닫은 경우(빈 문자열)는 알리지 않는다.
- [ ] `docs/cloud-login.md`를 고쳤다.

## 시험

- Google 로그인은 에이전트가 직접 할 수 없다. 로그인 뒤 화면은 DOM에 예시 값을 넣어 모양만 보고, 실제 흐름은 사용자에게 순서를 적어 확인을 부탁한다.
- 시험용으로 만든 계정이나 데이터는 끝나면 지운다.
