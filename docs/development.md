# 개발 안내

앱을 빌드하고, 그림과 영상을 다시 만들고, 파일이 어디에 있는지 찾을 때 보는 문서다. 처음 실행하는 법은 [README](../README.md)에 있다.

## 앱으로 만들기

같은 웹 코드로 PC 앱, 안드로이드 앱, iOS 앱을 만든다. 앱은 화면 파일을 안에 담고 있어서 인터넷 없이도 동작한다.

앱에는 **플레이그라운드(계산기와 DAW)만** 담는다. 앱 명령은 모두 `npm run build:app`(`vite build --mode app`)으로 먼저 빌드한다.
이때 DAW는 `dist/index.html`이라는 이름으로 들어가고(앱은 늘 `index.html`부터 연다), 주소에 `?daw`가 없으면 계산기로 보내므로 앱을 열면 계산기가 먼저 나온다.
화면이나 계산 코드를 고친 뒤에는 앱마다 다시 빌드해야 반영된다. 웹 빌드를 다시 보려면 `npm run build`를 돌린다.

| 플랫폼 | 도구 | 필요한 것 |
|---|---|---|
| Windows, Mac | [Electron](https://www.electronjs.org) | Mac 앱은 Mac에서 빌드 |
| 안드로이드 | [Capacitor](https://capacitorjs.com) | [Android Studio](https://developer.android.com/studio), Java 21 |
| iOS | [Capacitor](https://capacitorjs.com) | Mac과 Xcode, 아이폰에 설치하려면 Apple 개발자 계정 |

### PC 앱 (Electron)

```bash
npm install --prefix electron   # 처음 한 번만
npm run desktop                 # 앱 실행해 보기
npm run desktop:win             # Windows 설치 파일 만들기
npm run desktop:mac             # Mac 설치 파일 만들기 (Mac에서)
```

설치 파일은 `electron/release` 폴더에 만들어진다. Windows에서는 프로젝트 폴더 경로가 너무 길면 앱이 실행되지 않으니 `C:\dev\acapella-bpm-calculator`처럼 짧은 경로에 둔다.

- 새 버전을 낼 때는 먼저 `electron/package.json`의 `version`을 올린다. 앱의 도움말 메뉴에 이 번호가 `새 버전 확인 (지금 1.0.0)`처럼 보이고, 사용자는 GitHub 릴리스의 번호와 견준다. 앱이 스스로 새 버전을 찾거나 받지는 않는다.
- `electron` 폴더에 파일을 더하면 `package.json`의 `build.files`에도 적는다. 적지 않으면 설치한 앱에 들어가지 않아 앱이 켜지지 않는다.
- `electron/build/installer.nsh`는 Windows 설치 파일에 더해진다. 앱을 지울 때 저장한 프로젝트도 함께 지울지 묻는다.

### 안드로이드 앱 (Capacitor)

Android Studio에 들어 있는 Java가 25 이상이면 빌드 도구가 지원하지 않는다. Java 21(예: [Eclipse Temurin 21](https://adoptium.net/temurin/releases/?version=21))을 설치하고 Android Studio의 **Settings > Build, Execution, Deployment > Build Tools > Gradle > Gradle JDK**를 21로 바꾼다. 명령으로 빌드할 때는 `JAVA_HOME`을 Java 21 폴더로 지정한다.

```bash
npm run android:apk      # 테스트용 APK 만들기
npm run android          # Android Studio로 열기
```

테스트용 APK는 `android/app/build/outputs/apk/debug` 폴더에 만들어진다. 스토어에 올리는 순서는 [store/README.md](../store/README.md)에 있다.

### iOS 앱 (Capacitor, Mac에서)

1. Xcode를 설치한다.
2. `npm install` 다음 `npm run app:sync`를 실행한다.
3. `npm run ios`로 Xcode를 연다.
4. **Signing & Capabilities**에서 Apple 계정(팀)을 고르고 아이폰을 연결해 실행한다.

## 로고와 앱 아이콘

로고, 색, 글자를 쓰는 규칙은 브랜드 가이드 페이지(`brand.html`)에, 로고 묶음의 설명은 [assets/brand/README.md](../assets/brand/README.md)에 있다.

앱 아이콘과 파비콘의 원본은 웨이브폼 심볼 `assets/brand/logo-only-default.png`(1024 x 1024, 바탕이 투명한 PNG)이고, `scripts/logo.mjs`의 `SOURCE`에 적혀 있다. 다른 에디션으로 바꾸려면 `SOURCE`를 바꾼 뒤 아래를 실행한다. 심볼 크기와 바탕색도 이 파일에 있다.

| 명령 | 만드는 것 |
|---|---|
| `npm run icons` | `assets`의 아이콘과 시작 화면, PC 앱 아이콘(`electron/build`), 화면 안 로고(`public/img/logo.png`), 웹 파비콘(`public`), 안드로이드와 iOS의 아이콘과 시작 화면 |
| `npm run store:graphics` | 플레이스토어 아이콘과 그래픽 이미지(`store`) |
| `npm run brand:images` | 브랜드 가이드 페이지의 로고(`public/img/brand/*.webp`) |

- 바탕을 투명하게 둘 수 있는 곳(웹 파비콘, 화면 안 로고, 시작 화면, Windows 앱)은 웨이브폼 심볼만 쓴다. 바탕이 있어야 하는 곳(iOS, 안드로이드, 아이폰 홈 화면, 맥 앱, 스토어)은 Obsidian Navy(`#16192B`) 위에 얹는다.
- `public/site.webmanifest`는 손으로 고친다.
- 여섯 페이지의 `<head>`가 파비콘 파일들과 링크 미리보기 이미지(`public/og-image.png`)를 가리킨다. `og:image`에는 전체 주소를 적어야 메신저와 SNS가 읽으므로, 배포 주소가 바뀌면 함께 고친다.

## 소개 페이지와 다운로드 페이지

### 글과 머리글

- 소개(`index.html`), 다운로드(`download.html`), 개인정보처리방침(`privacy.html`)은 모양(`landing.css`)과 머리글, 바닥글이 같다. 머리글이나 바닥글을 고치면 세 HTML을 함께 고친다.
- 소개 페이지의 머리글만 첫 화면 띠 위에 있는 동안 띠와 같은 남색이 된다(`src/js/landing/header.js`).
- 한국어 글은 HTML에, 다른 언어는 `src/js/landing/i18n`에 있다. 한국어 글을 고치면 같은 `data-i18n` 이름의 번역도 고치고, `npm run landing:fonts`로 쓰인 글자만 담은 글꼴을 다시 만든다. 개인정보처리방침은 한국어로만 있다.
- 앱 단추는 GitHub의 최신 릴리스로 이어진다. 앱을 새로 빌드하면 릴리스에 설치 파일을 올린다.

### 사용 영상

영상 네 개는 실제 계산기와 플레이그라운드를 화면 없는 Chrome으로 조작하며 찍은 것이다. 모두 소리가 없고 `src/img/landing`에 있다. 화면 모양을 바꿨으면 `npm run landing:video`로 다시 찍는다(Chrome이 있어야 하고 1분쯤 걸린다). 하나만 찍으려면 뒤에 이름을 붙인다(예: `npm run landing:video -- hero`).

| 이름 | 파일 | 내용 |
|---|---|---|
| `hero` | `hero-video.mp4` | 첫 화면. 계산기에서 길이 비율을 얻고, DAW에서 아카펠라를 늘여 재생하고, 콘솔에서 EQ를 돌린다. 화면을 감싼 노트북과 카메라 움직임은 찍을 때 더한 연출이다 |
| `flow` | `flow-video.mp4` | **작동 방식**의 DAW 화면. 1920 x 1080 |
| `phone` | `phone-video.mp4` | 강점 구역의 폰 화면. 424 x 848 창을 600 x 1200으로 찍는다 |
| `dj` | `dj-video.mp4` | 강점 구역의 퍼포먼스. 인스펙터를 편 넓은 창을 1.5배로 찍어 퍼포먼스가 있는 윗부분(800 x 792)만 잘라 낸다 |

- 영상 대신 보일 그림(`*-video.webp`)도 함께 만든다. `flow-video.webp`는 마무리 띠의 흐린 바탕과 README에도 쓴다.
- 폰 틀, 상태 표시줄, macOS 창 틀은 CSS로 그리므로 영상에 넣지 않는다.
- `-- --sheet`를 붙이면 0.5초마다 한 장씩 모은 확인용 그림(`*-video-sheet.png`)을 만든다. 커밋하지 않는다.
- Chrome의 화면 중계는 바뀌는 영역의 모양이 달라지면 0.25초 동안 장면을 보내지 않는다. 그래서 녹화하는 동안 눈에 보이지 않는 막을 화면 전체에 깔고 매 장면 조금씩 바꾼다. 영상마다 끝에 나오는 '장면이 끊긴 곳'이 '없음'인지 확인한다.
- 영상을 굳히는 `ffmpeg-static`은 선택 꾸러미(`optionalDependencies`)다. 설치할 때 실행 파일을 받지 못해도 `npm install`이 멈추지 않게 하려는 것이다.

### 그림과 소리

- **들어 보기**의 아카펠라와 비트는 `src/js/landing/sounds.js`가 합성한 소리다. 저작권이 있는 음원을 쓰지 않는다. 파형 그림(`wave-vocal.svg`, `wave-beat.svg`)과 작은 로고(`logo.webp`)는 `npm run landing:images`가 만든다.
- 첫 화면의 물결 그림은 원본(`assets/landing/hero-wave.png`)을 SVG로 옮긴 뒤 두 배 크기로 구운 것이다(`hero-wave.avif`, `hero-wave.webp`). SVG를 그대로 깔면 그릴 때마다 오래 걸려 페이지가 끊긴다. 원본을 바꿨으면 `npm run landing:wave`를 돌린다.
- 첫 화면의 격자 빛 그림(`hero-bg.webp`)은 스크립트로 만들지 않는다. 1344 x 756 그림을 WebP(품질 90)로 같은 이름에 덮는다.
- **핵심 기능** 카드의 무늬(`pattern-*.svg`)는 직접 고친다. 색은 CSS가 칠하므로 모양과 투명도만 뜻이 있다.
- Splice와 Sample Focus 로고(`splice.svg`, `samplefocus.webp`)는 두 회사 사이트에 있는 것을 그대로 가져온 것이고 각 회사의 상표다.

## 폴더 구조

| 위치 | 내용 |
|---|---|
| `index.html`, `download.html`, `privacy.html` | 소개, 다운로드, 개인정보처리방침 페이지. 코드는 `src/js/landing`, `src/css/landing.css`, 그림은 `src/img/landing`, 글꼴은 `src/fonts` |
| `calculator.html`, `src/css/calculator.css` | 박자 계산기 |
| `playground.html`, `src/js/playground`, `src/css/playground.css` | DAW ([playground.md](playground.md)) |
| `brand.html`, `src/css/brand.css` | 브랜드 가이드 페이지 |
| `src/js/main.js`, `src/js/core`, `src/js/views` | 계산기 시작점, 계산과 상태 관리, 화면 그리기 |
| `src/js/features` | 메트로놈, 설정 창, 알림, 저장, DAW로 가는 길(`daw.js`), 여러 창에서 소리가 겹치지 않게 하기(`solo-play.js`) |
| `src/css/studio.css` | 계산기와 플레이그라운드가 함께 쓰는 디자인 시스템 ([design-system.md](design-system.md)) |
| `src/css/base.css`, `src/css/tokens.css`, `src/css/layout.css`, `src/css/fonts.css` | 초기화와 기본 글자, 바탕 변수, 배치, 글꼴 |
| `src/audio/dj` (저장소에 없음) | DJ 패드의 효과음 ([playground.md](playground.md)의 '효과음 종류 설정') |
| `public` | 빌드할 때 그대로 복사하는 파일. 파비콘, 아이콘(플레이그라운드와 계산기는 `img/studio-icons.svg`, 나머지 페이지는 `img/icons.svg`), 저작권 고지(`licenses.txt`) |
| `assets` | 로고, 앱 아이콘, 시작 화면, 물결 그림의 원본 |
| `scripts` | 그림, 영상, 글꼴, 효과음, 고지, 안드로이드 빌드용 스크립트 |
| `electron` | PC 앱. 샘플 브라우저의 사이트 창은 `samples.cjs`, `preload.cjs`, 브라우저 창으로 열기는 `external-browser.cjs`, 마이크나 위치 같은 권한은 `permissions.cjs`, Windows 설치 파일에 더하는 것은 `build/installer.nsh` |
| `android`, `ios`, `capacitor.config.json` | 모바일 앱 프로젝트와 설정 |
| `store` | 플레이스토어 등록 자료 |
| `vite.config.js` | 웹용과 앱용(`--mode app`)에 담을 화면을 나눈다. DAW 페이지에는 실행할 수 있는 스크립트를 정한 규칙(CSP)을 적어 넣는다(`scripts/daw-csp-plugin.mjs`). 다른 사이트의 스크립트를 새로 쓰려면 그 파일에 주소를 더한다 |
| `AGENTS.md`, `CLAUDE.md`, `.claude/skills` | 작업 규칙과 스킬 |

## 라이선스에서 빠지는 파일

코드와 문서는 AGPL-3.0이지만 아래 파일은 들어가지 않는다.

| 대상 | 위치 | 조건 |
|---|---|---|
| .wavmix 이름과 로고, 앱 아이콘, 시작 화면, 브랜드 그림, 스토어 그림 | `assets`, `store`, `public`의 아이콘과 `og-image.png`, `public/img/logo.png`, `public/img/brand`, `src/img/landing`의 `logo.webp`와 `hero-wave.*`, `electron/build`, `android`와 `ios`의 아이콘과 시작 화면 | Plush777이 모든 권리를 갖는다. 고친 버전을 배포할 때는 다른 이름과 로고로 바꾼다 |
| Splice, Sample Focus 로고 | `src/img/landing/splice.svg`, `samplefocus.webp` | 각 회사의 상표다 |
| DJ 효과음 | `src/audio/dj` (저장소에 없음) | 외부에서 받은 샘플이다. 각 출처의 사용 조건을 따르며, 이 프로젝트가 다시 쓰도록 허락하지 않는다 |
| 외부 라이브러리, 글꼴, 아이콘(Phosphor Icons) | `public/licenses.txt`, `public/img/studio-icons.svg`(MIT), `src/fonts`(Geist와 Pretendard를 줄인 것, OFL-1.1) | 각자의 라이선스를 따른다 |

`public/licenses.txt`는 웹과 앱에 함께 나가는 저작권 고지다. 앱에 담는 라이브러리나 글꼴을 더하거나 판을 올렸으면 `npm run licenses`로 다시 만든다.
MP3 변환에는 [LAME](https://lame.sourceforge.io)(LGPL)을 웹용으로 옮긴 [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)(MIT)를 쓴다.
타임 스트레치와 피치 조절의 표준, 믹스, 믹스 고급 방식에는 [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/)(MIT)를 쓴다. 나머지 방식은 이 저장소의 코드다. élastique, Radius 같은 상용 엔진과 GPL이라 앱 스토어에 올리기 까다로운 Rubber Band는 쓰지 않는다.
