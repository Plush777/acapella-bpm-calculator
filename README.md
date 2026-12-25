# .wavmix

한 노래의 보컬을 다른 노래의 비트에 얹어 새로운 곡처럼 만드는, 아카펠라 리믹스를 위한 무료 서비스입니다.

**배포 주소: https://acapella-bpm-calculator.onrender.com**

| 화면 | 주소 | 하는 일 |
|---|---|---|
| 소개 | `/` | 무엇을 하는 서비스인지 알려 주고, 앱 받는 곳과 플레이그라운드로 이어 줍니다. 한국어, 영어, 일본어, 중국어(간체, 번체)로 볼 수 있습니다. |
| 다운로드 | `/download.html` | 데스크톱 앱, 모바일 앱, 웹 가운데 쓰는 환경을 골라 시작합니다. |
| 플레이그라운드: 아카펠라 박자 계산기 | `/calculator.html` | 아카펠라 길이를 몇 퍼센트로 조절해야 반주와 박자가 맞는지 계산합니다. 플레이그라운드의 입구입니다. |
| 플레이그라운드: DAW | `/playground.html?daw` | 오디오 파일을 트랙에 얹어 직접 들어 보고 만듭니다. |

플레이그라운드(`/playground.html`)를 열면 계산기가 먼저 나오고, 계산을 마치면 DAW로 넘어갑니다. 이 브라우저에 저장한 프로젝트나 지난번에 열어 둔 프로젝트 탭이 있으면 DAW로 바로 갈지 묻습니다. 계산기 오른쪽 위의 **DAW로 바로 가기**로 계산을 건너뛸 수도 있습니다.

소개, 다운로드는 웹에만 있습니다. 데스크톱 앱과 모바일 앱에는 플레이그라운드(계산기와 DAW)만 들어 있습니다.

## 이런 때 사용합니다

반주는 67 BPM인데 아카펠라는 73 BPM이라면, 그대로 얹었을 때 아카펠라가 점점 앞서갑니다. 계산기에 두 BPM을 입력하면 아카펠라를 108.96%로 늘려야 한다는 것과, 늘리지 않으면 8마디 뒤에 2.36초가 어긋난다는 것을 알 수 있습니다.

## 기능

| 기능 | 설명 |
|---|---|
| 길이 비율 계산 | 두 BPM으로 아카펠라를 얼마나 늘리거나 줄일지 계산하고, 결과를 복사할 수 있습니다. |
| 박자와 BPM 변경 | 박자(2/4 ~ 7/4)를 고르고, 아카펠라 BPM을 입력한 값의 절반이나 2배로 바꿉니다. 폰에서는 설정 버튼 안에 있습니다. |
| 조절 후 길이 | 아카펠라의 원본 길이를 입력하면 조절한 뒤의 길이를 보여 줍니다. |
| 박자 비교 | 반주와 아카펠라의 박자 차이를 메트로놈 소리로 들려주고, 그래프와 표로 보여 줍니다. |
| 플레이그라운드 | DAW를 설치하지 않고 웹에서 오디오 파일을 트랙에 얹어 들어 봅니다. 클립을 더블클릭해 고른 뒤 <kbd>Ctrl</kbd> <kbd>Shift</kbd>를 누른 채 오른쪽 끝을 끌면 음높이는 그대로 두고 길이만 바꿉니다(타임 스트레치). 반복 구간, 메트로놈, 콘솔(EQ, 팬, 볼륨, 미터), 트랙 플러그인(Bass 부스터, 디스토션), 클립 페이드 인과 페이드 아웃, 클립 게인과 오토메이션 그래프(볼륨, 팬), 디제잉 효과(필터, 에코, 리버브, 플랜저, 페이저)와 효과음 패드 녹화, 두 곡을 이어 섞어 WAV나 MP3로 남기는 DJ 모드, WAV와 MP3 내보내기를 지원합니다. 기능 전체는 [docs/playground.md](docs/playground.md)에 있습니다. |

입력한 값은 사용 중인 브라우저에 저장되어 다음에 열어도 그대로 남아 있습니다.

## 사용 방법

### 1. BPM 입력하기

1. **반주 BPM**과 **아카펠라 BPM**을 입력합니다. 20부터 400까지 입력할 수 있습니다.
2. 4/4박자가 아니라면 **박자**에서 곡에 맞는 박자(2/4 ~ 7/4)를 고릅니다. 폰에서는 BPM 입력 옆의 설정 버튼을 누르면 나옵니다.

BPM 분석 프로그램은 70 BPM인 곡을 140 BPM으로 알려 주기도 합니다. 계산기가 이런 경우를 찾으면 화면 위에 알림이 잠깐 뜹니다. 그때는 **아카펠라 BPM**에서 **절반**이나 **2배**를 고릅니다. 여러 번 눌러도 입력한 값을 기준으로 한 번만 바뀌고, **그대로**를 고르면 원래 값으로 돌아옵니다.

### 2. 아카펠라 길이 조절하기

**아카펠라 길이 비율**에 나온 값을 사용하는 프로그램에 입력합니다. 값 아래 문장에서 늘려야 하는지 줄여야 하는지 바로 알 수 있습니다. 속도를 바꾸지 않은 원본에 적용해야 합니다.

Cakewalk에서는 다음 순서로 적용합니다.

1. 프로젝트 템포를 반주 BPM으로 맞춥니다.
2. 아카펠라 클립을 선택하고 <kbd>Shift</kbd> <kbd>I</kbd> 키를 함께 누릅니다.
3. AudioSnap 항목의 **Stretch Amount**에 길이 비율을 입력합니다.

길이 대신 속도를 입력하는 프로그램이라면 **재생 속도** 값을 사용합니다.

### 3. 박자 비교하기

**박자 비교**에서 메트로놈으로 듣고, 바로 아래 그래프와 표로 확인합니다.

1. **재생할 아카펠라**를 **길이 조절 후**와 **원본** 중에서 고르고, 확인할 **구간**을 고릅니다.
2. **메트로놈 재생** 버튼을 누릅니다. 왼쪽의 낮은 소리가 반주, 오른쪽의 높은 소리가 아카펠라이고, 그래프에 지금 위치가 표시됩니다. 이어폰으로 들으면 구분하기 쉽습니다.
3. 그래프에서 세 줄의 마디선을 비교합니다. 맨 위가 아카펠라 원본, 가운데가 반주, 맨 아래가 길이를 조절한 아카펠라입니다.
4. 구간별로 어긋나는 시간과 박자는 아래 표에서 확인합니다.

**길이 조절 후**를 고르면 두 소리가 끝까지 겹치고, **원본**을 고르면 점점 벌어집니다. 실제 음원이 아니라 입력한 BPM으로 만든 메트로놈 소리입니다.
계산기나 DAW를 브라우저 창 여러 곳에 띄워 두었다면, 한 곳에서 재생을 누를 때 다른 곳의 소리는 저절로 멈춥니다.

계산을 마쳤으면 **DAW에서 이어서 하기**의 **이 BPM으로 DAW 시작하기**를 누릅니다. 반주 BPM으로 새 프로젝트를 만들어 DAW에서 엽니다. 계산기 화면 맨 아래 **사용 안내**에서도 기능별 설명을 볼 수 있습니다.

## 알아 두면 좋은 점

- 두 곡의 BPM이 처음부터 끝까지 일정하다고 보고 계산합니다.
- 길이를 맞춰도 아카펠라가 들어오는 위치는 직접 들으면서 맞춰야 합니다.
- 짧은 구간은 원본을 그대로 써도 괜찮지만, 긴 구간은 처음과 중간, 끝을 모두 들어 보는 것이 좋습니다.

## 계산 방법

```text
길이 비율(%) = 아카펠라 BPM / 반주 BPM * 100
재생 속도(배) = 반주 BPM / 아카펠라 BPM
구간 시간(초) = 마디 수 * 한 마디의 박 수 * 60 / BPM
```

## 실행 방법

[Vite](https://vite.dev)로 개발하고 빌드합니다. Node.js 22.12 이상이 필요합니다.

```bash
npm install       # 처음 한 번만
npm run dev       # 개발 서버 (http://localhost:5173)
npm run build     # 배포용 파일을 dist 폴더에 만들기
npm run preview   # 만든 배포용 파일 미리 보기
npm run build:app # 앱에 담을 파일을 dist 폴더에 만들기 (플레이그라운드의 계산기와 DAW만)
```

### DJ 효과음 파일

DJ 패드의 효과음(`src/audio/dj`)은 받은 샘플이라 저장소에 올리지 않습니다(`.gitignore`). 저장소를 새로 받거나 작업 폴더(워크트리)를 새로 만들면 이 폴더가 없습니다.
효과음은 비공개 저장소 `Plush777/wavmix-dj-sounds`에 `<패드>/<소리>.mp3`로 따로 둡니다. 내 컴퓨터에서는 효과음이 있는 다른 작업 폴더에서 `src/audio/dj`를 복사하면 됩니다.

`npm run build`와 `npm run build:app`은 먼저 `scripts/dj-fetch.mjs`를 돌려, 없는 효과음만 비공개 저장소에서 받습니다. 이미 있는 파일은 건드리지 않습니다. 받으려면 환경 변수 `DJ_SOUNDS_TOKEN`이 필요합니다.

| 효과음 | `DJ_SOUNDS_TOKEN` | 빌드 |
|---|---|---|
| 모두 있음 | 상관없음 | 그대로 빌드합니다 |
| 없음 | 있음 | 받아서 빌드합니다. 하나라도 받지 못하면 멈춥니다 |
| 없음 | 없음 | 내 컴퓨터에서는 알리고 빌드합니다(DJ 패드의 기본 소리가 나지 않습니다). Render에서는 멈춥니다 |

빌드하면 효과음은 암호화된 파일(`dist/assets/sound-<해시>.bin`)로 나가서, 브라우저 개발자 도구의 Network 탭에서 MP3로 받아 갈 수 없습니다. 따로 설정할 것은 없습니다. 막는 범위는 [docs/playground.md](docs/playground.md)의 '효과음 암호화'에 있습니다.

효과음을 더하거나 바꿨으면 비공개 저장소에도 올려야 배포에 들어갑니다. 이미 있는 파일은 덮어쓰지 않으므로, 다른 작업 폴더에 있는 옛 효과음은 직접 바꿔 넣습니다.

## 배포 설정 (Render)

| 항목 | 값 |
|---|---|
| Build Command | `npm install && npm run build` |
| Publish Directory | `dist` |

`main` 브랜치에 올리면 Render가 자동으로 빌드해서 배포합니다.

DJ 효과음을 받으려면 Render의 **Environment**에 `DJ_SOUNDS_TOKEN`을 넣습니다. 값은 GitHub의 **Settings → Developer settings → Personal access tokens → Fine-grained tokens**에서 만듭니다.

- Repository access: **Only select repositories**에서 `wavmix-dj-sounds`만 고릅니다.
- Permissions: **Contents**를 **Read-only**로 둡니다.
- 기한이 지나면 빌드가 멈추고 앞서 배포한 사이트가 그대로 남습니다. 새 토큰을 만들어 바꿔 넣습니다.

이 토큰은 비밀 값이라 저장소나 `.env.example`에 적지 않습니다. 이름에 `VITE_`를 붙이면 브라우저에 실리므로 붙이지 않습니다.

## 클라우드 저장 (Firebase)

플레이그라운드 메뉴 줄 오른쪽이나 **파일 → 저장한 프로젝트** 창에서 Google 계정으로 로그인하면, 프로젝트를 저장할 때 클라우드에도 자동으로 저장되고 다른 기기에서 받을 수 있습니다. 로그인하기 전에 저장한 프로젝트는 로그인할 때 올릴지 묻고, 목록의 **클라우드에 저장**으로도 올릴 수 있습니다. 로그인·로그아웃할 때 무슨 일이 일어나는지는 [docs/cloud-login.md](docs/cloud-login.md)에 적어 두었습니다. 웹에서만 켜지고, Android·iOS·Windows 앱에서는 보이지 않습니다. Firebase 설정값이 없으면 클라우드 칸이 숨겨지고 나머지는 그대로 동작합니다.

| 무엇 | 어디에 |
|---|---|
| 로그인 | Firebase Authentication (Google 로그인만) |
| 프로젝트 목록 | Firestore `users/{uid}/projects/{id}` |
| 프로젝트 파일 (.abpm) | Cloud Storage `users/{uid}/projects/{id}.abpm` |

처음 설정하는 순서:

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만들고 **Blaze 요금제**로 바꿉니다. Cloud Storage를 쓰려면 Blaze가 필요합니다. 무료 사용량 안에서는 청구되지 않지만 지출 상한이 없으니, Google Cloud 콘솔의 **결제 → 예산 및 알림**에서 예산 알림(예: 월 1달러)을 걸어 둡니다.
2. **Authentication → 로그인 방법**에서 **Google**을 켜고 프로젝트 지원 이메일을 고릅니다. 다른 방식(이메일/비밀번호 등)은 꺼 둡니다. 보안 규칙이 Google로 로그인한 계정만 받기 때문에, 켜 두어도 저장소는 쓸 수 없고 빈 계정만 쌓입니다. **설정 → 승인된 도메인**에 `acapella-bpm-calculator.onrender.com`을 더합니다.
3. **Firestore Database**와 **Storage**를 만듭니다. 위치는 한 번 정하면 못 바꿉니다(예: `asia-northeast3` 서울). 무료 사용량을 쓰려면 Storage는 `us-central1` 같은 미국 리전이어야 합니다.
4. **프로젝트 설정 → 내 앱**에서 웹 앱을 추가하고 `firebaseConfig` 값을 `.env.example`을 복사한 `.env.local`에 넣습니다. Render에는 같은 이름의 환경 변수(`VITE_FIREBASE_...`)를 넣습니다. 빌드할 때 들어가는 값이라, 바꾸면 다시 배포해야 합니다.
5. 보안 규칙을 올립니다. 규칙이 없으면 아무도 읽고 쓸 수 없거나(잠금 모드) 누구나 읽고 쓸 수 있습니다(테스트 모드).

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules,storage --project <프로젝트 ID>
```

규칙(`firestore.rules`, `storage.rules`)은 로그인한 본인 폴더만 읽고 쓰게 하고, 파일 하나를 200MB로 제한합니다.

6. Storage 버킷에 CORS를 설정합니다. 이것이 없으면 올리기는 되지만 **이 브라우저로 가져오기**가 브라우저에서 막힙니다. [Google Cloud 콘솔](https://console.cloud.google.com)의 Cloud Shell에서 `storage-cors.json`을 올리고 실행합니다. 배포 주소나 개발 서버 포트가 바뀌면 파일의 `origin`을 고치고 다시 실행합니다.

```bash
gcloud storage buckets update gs://<프로젝트 ID>.firebasestorage.app --cors-file=storage-cors.json
```

7. App Check를 켭니다. 이 사이트를 거치지 않고 Firestore, Storage에 직접 보내는 요청(스크립트)을 막습니다.
   1. [Google Cloud 콘솔](https://console.cloud.google.com)의 **보안 → Fraud Defense**에서 **웹** 유형 reCAPTCHA 키를 만들고, 도메인에 `acapella-bpm-calculator.onrender.com`을 넣습니다. 도메인 확인은 켜 둡니다. 개발 서버용 `localhost`는 넣지 않습니다(디버그 토큰을 씁니다).
   2. Firebase 콘솔 **App Check → 앱**에서 웹 앱에 **reCAPTCHA Enterprise**를 고르고 키 ID를 넣습니다. 토큰 수명은 기본 1시간이면 됩니다.
   3. 키 ID를 `.env.local`과 Render의 `VITE_FIREBASE_APPCHECK_SITE_KEY`에 넣고 다시 배포합니다.
   4. 개발 서버(`npx vite`)에서는 로그인한 뒤 클라우드를 처음 쓸 때 브라우저 콘솔에 디버그 토큰이 찍힙니다. **App Check → 앱 → ⋮ → 디버그 토큰 관리**에 등록합니다.
   5. 며칠 동안 **App Check → API**에서 Cloud Firestore와 Cloud Storage의 요청이 대부분 "확인됨"인지 본 뒤, 둘 다 **시행**합니다. 시행하면 토큰 없는 요청은 규칙을 보기 전에 막힙니다. App Check는 서비스 단위로 시행되므로, 앱(Android, Windows)에서 클라우드를 켜기 전에 그 앱도 토큰을 받게 해야 합니다.

## 앱으로 만들기

같은 웹 코드로 PC 앱, 안드로이드 앱, iOS 앱을 만듭니다. 앱은 화면 파일을 안에 담고 있어서 인터넷 없이도 동작합니다.

앱에는 **플레이그라운드(계산기와 DAW)만** 담습니다. 아래 앱 명령은 모두 `npm run build:app`(`vite build --mode app`)으로 먼저 빌드하고,
이때 `dist`에는 소개와 다운로드 없이 계산기(`calculator.html`)와 DAW가 들어갑니다. DAW는 `index.html`이라는 이름으로 들어가고(앱은 늘 `index.html`부터 엽니다), 주소에 `?daw`가 없으면 계산기로 보내므로 앱을 열면 계산기가 먼저 나옵니다.
앱을 빌드한 뒤 배포용 파일을 다시 보려면 `npm run build`를 돌립니다.

| 플랫폼 | 도구 | 필요한 것 |
|---|---|---|
| Windows, Mac | [Electron](https://www.electronjs.org) | Mac 앱은 Mac에서 빌드 |
| 안드로이드 | [Capacitor](https://capacitorjs.com) | [Android Studio](https://developer.android.com/studio) |
| iOS | [Capacitor](https://capacitorjs.com) | Mac과 Xcode, 아이폰에 설치하려면 Apple 개발자 계정 |

화면이나 계산 코드를 고친 뒤에는 앱마다 다시 빌드해야 반영됩니다.

### PC 앱 (Electron)

```bash
npm install --prefix electron   # 처음 한 번만
npm run desktop                 # 앱 실행해 보기
npm run desktop:win             # Windows 설치 파일 만들기
npm run desktop:mac             # Mac 설치 파일 만들기 (Mac에서)
```

설치 파일은 `electron/release` 폴더에 만들어집니다. Windows에서는 프로젝트 폴더 경로가 너무 길면 앱이 실행되지 않으니 `C:\dev\acapella-bpm-calculator`처럼 짧은 경로에 두세요.

### 안드로이드 앱 (Capacitor)

Android Studio와 **Java 21**이 필요합니다. Android Studio에 들어 있는 Java가 25 이상이면 빌드 도구가 지원하지 않으니, Java 21(예: [Eclipse Temurin 21](https://adoptium.net/temurin/releases/?version=21))을 설치하고 Android Studio의 **Settings > Build, Execution, Deployment > Build Tools > Gradle > Gradle JDK**를 21로 바꿉니다. 명령으로 빌드할 때는 `JAVA_HOME`을 Java 21 폴더로 지정합니다.

```bash
npm run android:apk      # 테스트용 APK 만들기
npm run android          # Android Studio로 열기
```

테스트용 APK는 `android/app/build/outputs/apk/debug` 폴더에 만들어집니다.

### 플레이스토어용 빌드 (AAB)

플레이스토어에는 서명 키로 서명한 AAB 파일을 올립니다. 앱 버전은 `package.json`의 `version`을 따르며, 스토어에 새로 올릴 때마다 올려야 합니다.

1. 서명 키를 만듭니다. Android Studio의 **Build > Generate Signed App Bundle or APK**에서 새로 만들거나, 아래 명령을 씁니다. 키 파일은 저장소 밖에 두고 따로 백업하세요. 잃어버리면 앱을 업데이트하기 어렵습니다.

   ```bash
   keytool -genkeypair -v -keystore ../acapella-upload-key.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

2. `android/keystore.properties.example`을 `android/keystore.properties`로 복사하고 키 파일 경로와 비밀번호를 채웁니다. 이 파일과 키 파일은 `.gitignore`에 들어 있어 저장소에 올라가지 않습니다.
3. `npm run android:bundle`을 실행합니다. AAB는 `android/app/build/outputs/bundle/release` 폴더에 만들어집니다.

스토어 설명 문구, 이미지, 정책 양식 답변은 [store/README.md](store/README.md)에 정리되어 있습니다.

### iOS 앱 (Capacitor, Mac에서)

1. Xcode를 설치합니다.
2. `npm install` 다음 `npm run app:sync`를 실행합니다.
3. `npm run ios`로 Xcode를 엽니다.
4. **Signing & Capabilities**에서 Apple 계정(팀)을 고르고 아이폰을 연결해 실행합니다.

### 로고와 앱 아이콘

브랜드는 `.wavmix`입니다. 로고, 색, 글자를 쓰는 규칙은 브랜드 가이드 페이지(`brand.html`, 배포 주소의 `/brand.html`)에 있습니다.
받은 로고 묶음(풀 로고, 웨이브폼 심볼, 시즌 에디션, 링크 미리보기 이미지)은 `assets/brand`에 있습니다([assets/brand/README.md](assets/brand/README.md)).

앱 아이콘과 파비콘의 원본은 웨이브폼 심볼 `assets/brand/logo-only-default.png`(1024 x 1024, 바탕이 투명한 PNG)이고,
`scripts/logo.mjs`의 `SOURCE`에 적혀 있습니다. 다른 에디션으로 바꾸려면 `SOURCE`를 바꾼 뒤 아래를 실행합니다.

- `npm run icons`: `scripts/icons.mjs`가 원본에서 파형이 놓인 자리를 찾아 `assets` 폴더의 아이콘과 시작 화면 이미지,
  PC 앱 아이콘(`electron/build/icon.png`, 맥은 `icon-mac.png`), 화면 안 로고(`public/img/logo.png`, 계산기 머리와 플레이그라운드 메뉴 줄),
  웹 파비콘(`public/favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `android-chrome-*.png`)을 만들고,
  그것으로 안드로이드, iOS 앱 아이콘과 시작 화면을 만듭니다.
  바탕을 투명하게 둘 수 있는 곳(웹 파비콘, 화면 안 로고, 시작 화면, Windows 앱)은 웨이브폼 심볼만 쓰고,
  바탕이 있어야 하는 곳(iOS, 안드로이드, 아이폰 홈 화면, 맥 앱, 스토어)은 브랜드 바탕색 Obsidian Navy(`#16192B`) 위에 얹습니다.
  심볼 크기와 바탕색은 `scripts/logo.mjs`에 있습니다.
- `npm run store:graphics`: 플레이스토어 아이콘과 그래픽 이미지(`store/`)를 다시 만듭니다.
- `npm run brand:images`: `assets/brand`의 로고를 브랜드 가이드 페이지에 맞는 크기로 줄여 `public/img/brand/*.webp`로 만듭니다.

`public/site.webmanifest`는 손으로 고칩니다. 여섯 페이지의 `<head>`가 파비콘 파일들과 링크 미리보기 이미지(`public/og-image.png`)를 가리킵니다.
메신저와 SNS는 링크 미리보기 이미지를 전체 주소로 적어야 읽으므로 `og:image`에는 배포 주소를 적습니다. 배포 주소가 바뀌면 함께 고칩니다.

### 소개 페이지와 다운로드 페이지

- 두 페이지는 모양, 번역, 머리글과 바닥글이 같습니다. 머리글이나 바닥글을 고치면 두 HTML을 함께 고칩니다. 소개 페이지의 머리글만 첫 화면 띠 위에 있는 동안 띠와 같은 남색이 됩니다(`src/js/landing/header.js`).
- 개인정보처리방침(`privacy.html`)도 같은 모양(`landing.css`)과 머리글, 바닥글을 씁니다. 한국어로만 있어 언어 단추만 없습니다. 머리글이나 바닥글을 고치면 이 페이지도 함께 고칩니다.
- 한국어 글은 `index.html`과 `download.html`에, 다른 언어는 `src/js/landing/i18n`에 있습니다. 한국어 글을 고치면 같은 `data-i18n` 이름의 번역도 함께 고칩니다. 그다음 `npm run landing:fonts`로 쓰인 글자만 담은 글꼴을 다시 만듭니다.
- **들어 보기**의 아카펠라와 비트는 `src/js/landing/sounds.js`가 합성한 소리입니다. 저작권이 있는 음원을 쓰지 않습니다.
- 첫 화면의 사용 영상(`src/img/landing/hero-video.mp4`, 19초쯤, 소리 없음)은 실제 계산기와 플레이그라운드를 화면 없는 Chrome으로 조작하며 찍은 것입니다. 계산기에 두 BPM(67, 73)을 넣어 길이 비율 108.96%를 얻고, 플레이그라운드에서 73 BPM 아카펠라를 그 비율로 늘여 비트에 맞춘 뒤 재생하고, 콘솔에서 아카펠라 채널의 EQ HI 노브를 돌립니다.
  두 페이지는 흰 바탕 위에 CSS로 그린 평범한 노트북(아래 테두리에 `.wavmix` 로고를 옅게 새긴 화면, 숫자 키패드와 한글 자판, 오른쪽 위 전원 버튼이 있는 15인치 노트북 배열의 키보드, 스페이스 바 아래의 트랙패드, 가운데 손가락 홈이 있는 앞 모서리와 밑판까지 두께가 있는 바닥판. 바닥판은 실제 노트북처럼 뚜껑과 폭과 길이가 같습니다)의 화면 칸에 열립니다. 가장자리는 늘 조금 흐리게 두어(참고 영상의 얕은 초점처럼) 가운데로 눈이 가게 합니다. 넓은 장면은 멀리서 망원으로 조금 낮게 비스듬히 보고, 손이 가는 곳으로는 바짝 다가가는 카메라(콘솔 장면에서는 바닥판 높이까지 내려가 앞 모서리를 보여 줍니다), 마우스 화살표, 둘레의 흐림은 찍을 때 더한 연출입니다. 계산기나 플레이그라운드 모양을 바꿨으면 `npm run landing:video`로 다시 찍습니다(Chrome이 있어야 하고 1분쯤 걸립니다). 영상 대신 보일 그림(`hero-video.webp`)도 함께 만듭니다.
- **작동 방식**의 플레이그라운드 화면도 영상(`src/img/landing/flow-video.mp4`, 10초, 소리 없음)입니다. 노트북 틀 없이, 늘인 아카펠라 클립을 고른 채 비트와 함께 재생하는 화면만 1920 x 1080으로 찍습니다. 같은 `npm run landing:video`가 함께 만들고, 하나만 다시 찍으려면 `-- hero`, `-- flow`, `-- phone`, `-- dj`를 붙입니다. 영상 대신 보일 그림(`flow-video.webp`)은 마무리 띠의 흐린 바탕으로도 씁니다.
- 강점 구역의 폰 화면도 영상(`src/img/landing/phone-video.mp4`, 10초, 소리 없음)입니다. 424 x 848 폰 창에서 연 플레이그라운드가 재생되는 모습을 600 x 1200으로 찍습니다. 트랙 화면을 보이다가 절반쯤에서 콘솔 화면으로 바꿉니다. 아카펠라가 막 들어오는 때부터 찍어 첫 장면부터 클립이 보입니다. 폰 틀과 상태 표시줄(시각, 신호, 와이파이, 배터리)은 CSS로 그리므로 영상에는 넣지 않습니다.
- 강점 구역의 DJ 타임라인도 영상(`src/img/landing/dj-video.mp4`, 12초쯤, 소리 없음)입니다. 800 x 1200 창(768px 이하면 폰 배치가 됩니다)에서 연 DJ 타임라인을 1.5배로 찍고 왼쪽 칸(REC, 트랙, FX, 패드 단추 둘), 효과 노브 줄, 효과음 패드와 터치 패드, 그 아래 트랙 화면 윗부분(1200 x 1188)만 잘라 냅니다. 프로젝트를 재생하는 동안 터치 패드를 문지르고, 효과음 패드 몇 개를 두드리고, 리버브 노브를 올렸다 되돌립니다. 끝날 때 노브와 패드가 처음 모습으로 돌아와 되풀이할 때 튀지 않습니다.
  영상으로 굳히는 데는 `ffmpeg-static` 꾸러미를 씁니다. 설치할 때 GitHub에서 실행 파일을 따로 받는데, 받지 못해도 `npm install`(Render 배포 포함)이 멈추지 않도록 선택 꾸러미(`optionalDependencies`)로 두었습니다. `-- --sheet`를 붙이면 0.5초마다 한 장씩 모은 확인용 그림(`hero-video-sheet.png`, `flow-video-sheet.png`, `phone-video-sheet.png`, `dj-video-sheet.png`)도 만듭니다. 이 그림은 커밋하지 않습니다.
  Chrome의 화면 중계는 화면에서 바뀌는 영역의 모양이 달라지면 0.25초 동안 장면을 보내지 않습니다(페이지는 매끄럽게 그려지는데 영상만 멈칫합니다. 플레이그라운드에서는 마디의 첫 박 램프가 켜질 때). 그래서 녹화하는 동안 화면 전체에 눈에 보이지 않는 막을 깔고 매 장면 아주 조금씩 바꿔 이 건너뛰기를 막습니다. 영상마다 끝에 '장면이 끊긴 곳'(장면이 0.1초 넘게 오지 않은 곳)을 알려 주니, 다시 찍은 뒤 '없음'인지 확인합니다.
- 영상을 감싸는 macOS 창 틀과 폰 틀은 CSS로 그리므로 영상 파일에는 넣지 않습니다. **들어 보기**의 파형 그림(`wave-vocal.svg`, `wave-beat.svg`)과 머리, 바닥의 작은 로고(`logo.webp`)는 `npm run landing:images`가 만듭니다. 합성 소리나 로고를 바꿨을 때 다시 돌립니다.
- **외부 샘플** 구역에는 화면 그림 대신 Splice와 Sample Focus 로고(`src/img/landing/splice.svg`, `samplefocus.webp`)를 둡니다. 두 회사 사이트에 있는 로고를 그대로 가져온 것이고 각 회사의 상표입니다. 스크립트로 만들지 않습니다. 로고 아래에는 샘플은 본인 계정으로 받고 .wavmix는 받은 샘플을 트랙에 불러오는 기능만 제공한다는 작은 글을 함께 둡니다.
- **핵심 기능** 카드의 흐릿한 무늬(`src/img/landing/pattern-wave.svg`, `pattern-faders.svg`, `pattern-clips.svg`)는 작은 SVG 파일이라 직접 고칩니다. 색은 CSS가 칠하므로 그림 안의 색은 상관없고, 모양과 투명도만 뜻이 있습니다.
- 첫 화면 띠의 바탕은 격자 빛 그림(`src/img/landing/hero-bg.webp`)과 그 위의 물결 그림(`src/img/landing/hero-wave.avif`, AVIF를 모르는 브라우저에는 `hero-wave.webp`)입니다. 둘 다 움직이지 않습니다. 격자 빛 그림은 스크립트로 만들지 않으므로 바꿀 때는 1344 x 756 그림을 WebP(품질 90)로 같은 이름에 덮습니다(`sharp`의 `webp({ quality: 90 })`).
  물결 그림은 브랜드 파형 리본 그림(`assets/landing/hero-wave.png`, 바탕이 투명한 1344 x 756 PNG)을 SVG(`assets/landing/hero-wave.svg`)로 옮기고, 그 SVG를 두 배 크기로 구운 것입니다. SVG를 그대로 깔면 브라우저가 그릴 때마다 오래 걸려 페이지의 움직임이 끊기므로 구운 그림을 씁니다. 원본 그림을 바꿨으면 `npm run landing:wave`로 셋을 함께 다시 만듭니다(1분쯤 걸리고, 끝에 파일 크기와 원본과 견준 값을 알려 줍니다).
- 앱 단추는 GitHub의 최신 릴리스로 이어집니다. 앱을 새로 빌드하면 릴리스에 설치 파일을 올립니다.

## 폴더 구조

| 위치 | 내용 |
|---|---|
| `index.html`, `download.html`, `src/js/landing`, `src/css/landing.css`, `src/css/geist.css`, `src/fonts` | 소개 페이지, 다운로드 페이지와 글꼴(Geist, 쓰인 글자만 담은 작은 글꼴) |
| `src/img/landing`, `scripts/landing-shots.mjs` | 소개 페이지의 그림과 영상, 파형 그림과 작은 로고를 만드는 스크립트 (`npm run landing:images`) |
| `scripts/landing-video.mjs`, `scripts/chrome.mjs` | 소개 페이지의 사용 영상(첫 화면, 작동 방식, 폰 화면, DJ 타임라인)을 찍는 스크립트 (`npm run landing:video`)와, 그림과 영상 스크립트가 함께 쓰는 Chrome 조종 |
| `assets/landing`, `scripts/hero-wave.mjs`, `scripts/hero-wave` | 소개 페이지 첫 화면의 물결 그림 원본(PNG와 그것을 옮긴 SVG)과, SVG로 옮겨 페이지에 깔 그림으로 굽는 스크립트 (`npm run landing:wave`) |
| `calculator.html`, `src/css/calculator.css` | 박자 계산기의 화면 구조와 문구, 계산기에만 있는 모양 |
| `privacy.html` | 개인정보처리방침 페이지 (모양은 `src/css/landing.css`의 `.ld-doc`) |
| `brand.html`, `src/css/brand.css`, `src/css/space-grotesk.css` | .wavmix 브랜드 가이드 페이지와 제목 글꼴(Space Grotesk) |
| `vite.config.js` | Vite 설정. 웹용과 앱용(`--mode app`)에 담을 화면을 나눈다 |
| `capacitor.config.json` | 앱 이름과 ID 등 모바일 앱 설정 |
| `android`, `ios` | 모바일 앱 프로젝트 (Capacitor가 만든 것) |
| `electron` | PC 앱 (Electron). 샘플 브라우저의 사이트 창과 다운로드는 `samples.cjs`, `preload.cjs`, 브라우저 창으로 열기는 `external-browser.cjs` |
| `assets`, `scripts/icons.mjs`, `scripts/logo.mjs` | 앱 아이콘과 시작 화면 원본, 만드는 스크립트. 받은 로고 묶음(아이콘 원본 포함)은 `assets/brand` |
| `store` | 플레이스토어 등록 자료 (설명 문구, 아이콘, 그래픽 이미지, 스크린샷) |
| `scripts` | 아이콘, 스토어 이미지, 소개 페이지와 브랜드 가이드 페이지 그림, 안드로이드 빌드용 스크립트 |
| `src/css/studio.css` | 계산기와 플레이그라운드가 함께 쓰는 디자인 시스템 (색, 단추, LCD, 대화상자, 목록, 입력칸, 알림) |
| `src/css/fonts.css`, `src/css/inter.css` | 프로젝트에 포함한 글꼴. Pretendard와 Inter(계산기, 플레이그라운드) |
| `src/css/base.css` | 초기화와 기본 글자 |
| `src/css/tokens.css`, `src/css/layout.css` | 개인정보처리방침의 색상, 글자 크기, 어두운 화면과 배치 |
| `src/js/main.js` | 계산기 시작점 |
| `src/js/core` | 계산과 상태 관리 |
| `src/js/features` | 메트로놈, 설정 창, 알림, 복사, 저장, DAW로 가는 길(`daw.js`: 입구에서 DAW로 갈지 묻기, DAW 주소), 여러 창에서 소리가 겹치지 않게 하기(`solo-play.js`: 계산기와 DAW가 함께 쓴다) |
| `src/js/views` | 화면 그리기 |
| `public/img/icons.svg` | 아이콘 (빌드할 때 그대로 복사) |
| `public/img/brand` | 브랜드 가이드 페이지 그림 (`npm run brand:images`로 만든 것) |
| `playground.html`, `src/js/playground`, `src/css/playground.css` | 플레이그라운드 ([docs/playground.md](docs/playground.md)) |
| `src/audio/dj`(저장소에 없음), `scripts/dj-sounds.mjs` | 플레이그라운드 DJ 패드의 효과음과 만드는 스크립트 (`npm run dj:sounds -- <WAV 폴더>`) |
| `scripts/dj-fetch.mjs` | 빌드하기 전에 없는 효과음을 비공개 저장소에서 받는 스크립트 (`npm run dj:fetch`) |
| `scripts/dj-seal-plugin.mjs` | 빌드할 때 효과음을 암호화해 내보내는 Vite 플러그인 (`vite.config.js`가 쓴다) |
| `scripts/dj-peaks.mjs` | DJ FX 종류 설정 창에 그리는 효과음 파형(`src/js/playground/dj-peaks.js`)을 만드는 스크립트 (`npm run dj:peaks`) |
| `LICENSE`, `public/licenses.txt`, `scripts/licenses.mjs`, `scripts/licenses` | 라이선스 원문, 외부 라이브러리와 글꼴의 저작권 고지, 고지를 만드는 스크립트 (`npm run licenses`)와 표준 라이선스 원문 |
| `AGENTS.md`, `CLAUDE.md`, `.claude/skills` | 에이전트 작업 규칙과 스킬(화면 바꾸기, 클라우드 바꾸기, prod 시험 브랜치, 브랜드) |
| `docs` | 문서: [플레이그라운드 기능](docs/playground.md), [로그인과 클라우드 저장](docs/cloud-login.md), [프로젝트 파일(.abpm)과 다른 DAW로 옮기기](docs/project-file.md), [디자인 시스템](docs/design-system.md) |

## 라이선스

Copyright (C) 2026 Plush777

코드와 문서는 [GNU Affero General Public License 3.0](LICENSE)(`AGPL-3.0-only`)으로 공개합니다. 누구나 쓰고, 고치고, 나눠 줄 수 있으며 상업적으로 써도 됩니다. 대신 프로그램을 나눠 주거나 고친 것을 웹 서비스로 운영하면, 받는 사람과 쓰는 사람에게 그 소스를 같은 라이선스로 공개해야 합니다.
MIT License로 공개했던 예전 버전은 그때의 조건 그대로 쓸 수 있습니다.

다음은 AGPL-3.0에 들어가지 않습니다.

| 대상 | 위치 | 조건 |
|---|---|---|
| .wavmix 이름과 로고, 앱 아이콘, 시작 화면, 브랜드 그림, 스토어 그림 | `assets`, `store`, `public`의 아이콘과 `og-image.png`, `public/img/logo.png`, `public/img/brand`, `src/img/landing`의 `logo.webp`와 `hero-wave.*`, `electron/build`, `android`와 `ios`의 아이콘과 시작 화면 | Plush777이 모든 권리를 갖습니다. 고친 버전을 배포할 때는 다른 이름과 로고로 바꿔 주세요 |
| Splice, Sample Focus 로고 | `src/img/landing/splice.svg`, `samplefocus.webp` | 각 회사의 상표입니다 |
| DJ 효과음 | `src/audio/dj`(저장소에 없음) | Sample Focus와 Native Instruments에서 받은 샘플이라 저장소에 올리지 않습니다. 각 출처의 사용 조건을 따르며, 이 프로젝트가 다시 쓰도록 허락하지 않습니다 |
| 외부 라이브러리와 글꼴 | [`public/licenses.txt`](public/licenses.txt), `src/fonts`(Geist와 Pretendard를 줄인 것, OFL-1.1) | 각자의 라이선스를 따릅니다 |

`public/licenses.txt`는 웹과 앱에 함께 나가는 저작권 고지입니다. 앱에 담는 라이브러리나 글꼴을 더하거나 판을 올렸으면 `npm run licenses`로 다시 만듭니다.

MP3 변환에는 [LAME](https://lame.sourceforge.io)(LGPL)을 웹용으로 옮긴 [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)(MIT)를 씁니다.
