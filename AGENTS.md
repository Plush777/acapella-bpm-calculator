# AGENTS.md

이 저장소에서 일하는 에이전트(사람 포함)를 위한 규칙. 기능 설명은 `docs/`와 README에 있고, 여기에는 **작업할 때 지킬 것**만 적는다.

## 프로젝트

- 소개(`index.html`), 다운로드(`download.html`), 플레이그라운드, 브랜드 가이드(`brand.html`)가 있는 Vite 멀티 페이지 정적 사이트. Render에 배포한다.
- 플레이그라운드는 두 화면이다. 입구인 아카펠라 박자 계산기(`calculator.html`)와 **DAW**(`playground.html`). DAW 부분은 늘 'DAW'라고 부른다.
  `playground.html`은 주소에 `?daw`가 없으면 계산기로 보내고, 작업하던 기록이 있으면 계산기가 DAW로 갈지 묻는다(`src/js/features/daw.js`). DAW로 가는 링크에는 `?daw`를 붙인다.
- Capacitor(Android, iOS)와 Electron(Windows, macOS, `app://`로 연다) 앱에는 **플레이그라운드(계산기와 DAW)만** 담는다. 앱용 빌드(`npm run build:app`)가 DAW를 `dist/index.html`로 만든다. 소개, 다운로드는 웹에만 둔다.
- 프레임워크 없이 순수 JS 모듈과 CSS. 테스트 도구와 린터는 없다. 바꾼 뒤에는 `npx vite build`가 통과하는지와 브라우저에서 직접 확인한다.
- 화면 확인과 브라우저 검증은 그 기기에 있는 **Claude in Chrome**으로 한다. 없으면 headless 브라우저나, 지금 쓰고 있는 프로그램(Orca, Paseo, Claude 데스크톱 앱 등)의 내장 브라우저로 확인한다.

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 (기본 5173) |
| `npx vite build` | 웹 빌드. 바꾼 뒤 늘 돌린다 |
| `npm run build:app` | 앱에 담을 빌드. 플레이그라운드나 `vite.config.js`를 바꿨으면 함께 돌려 본다 |
| `npm run landing:images` | 소개 페이지의 파형 그림과 작은 로고 다시 만들기. 들어 보기의 합성 소리(`sounds.js`)나 로고를 바꿨을 때 |
| `npm run landing:fonts` | 소개, 다운로드 페이지의 글꼴 다시 만들기. 한국어 글을 바꿨을 때 |
| `npm run landing:video` | 소개 페이지의 사용 영상(첫 화면, 작동 방식, 폰 화면, DJ 타임라인) 다시 찍기. 계산기나 플레이그라운드 모양을 바꿨을 때 |
| `npm run landing:wave` | 소개 페이지 첫 화면의 물결 그림(SVG와 그것을 구운 AVIF, WebP) 다시 만들기. 원본 그림(`assets/landing/hero-wave.png`)을 바꿨을 때 |
| `npm run licenses` | 외부 라이브러리와 글꼴의 저작권 고지(`public/licenses.txt`) 다시 만들기. 앱에 담는 라이브러리나 글꼴을 더하거나 판을 올렸을 때 |
| `npm run desktop`, `npm run android:apk` 등 | 앱 빌드 (`docs/development.md` "앱으로 만들기") |

## 문서

| 문서 | 내용 |
|---|---|
| `docs/playground.md` | 플레이그라운드 기능 전체 |
| `docs/cloud-login.md` | 로그인, 로그아웃, 클라우드 저장 흐름 |
| `docs/project-file.md` | `.abpm` 프로젝트 파일의 쓰임새, 다른 DAW로 옮기는 법 |
| `docs/design-system.md` | 색, 글자, 질감, 부품 규칙 |
| `brand.html` | .wavmix 브랜드 가이드(로고, 색, 글자). 만드는 법과 점검표는 `.claude/skills/brand` |
| `docs/development.md` | 앱 빌드, 로고와 아이콘, 소개 페이지의 그림과 영상, 폴더 구조 |
| `README.md` | 처음 보는 사람을 위한 짧은 소개, 주요 기능, 실행, 라이선스. 자세한 설명과 운영 정보(배포, 토큰, 콘솔 설정)는 넣지 않는다. 고치면 번역(`README.en.md`, `README.zh-CN.md`, `README.zh-TW.md`, `README.ja.md`)도 같은 커밋에서 고친다 |

**기능이나 모양을 바꾸면 해당 문서도 같은 커밋에서 고친다.** 단추 이름을 바꿨으면 `grep`으로 문서와 README에 옛 이름이 남았는지 확인한다.

## 글쓰기

- 작업할 때 사용자에게 하는 대답은 늘 **한국어**로 한다.
- 화면 글, 코드 주석, 문서, 커밋 메시지는 **한국어**로, 쉬운 말로 쓴다. 주석은 "무엇을 왜"를 적는다.
- 같은 것은 같은 이름으로 부른다. 저장 위치는 **이 브라우저**(IndexedDB)와 **클라우드**(Firebase)다. "기기", "로컬" 같은 말을 섞지 않는다.
- 커밋 메시지는 `플레이그라운드: <무엇을 했는지>`(문서만이면 `문서: …`) 한 줄 + 빈 줄 + 이유와 내용.
- 커밋 메시지에 `Co-Authored-By: …` 같은 공동 작성자 줄이나 `Generated with Claude Code` 같은 AI 작성 표시를 넣지 않는다. 앱이나 시스템 안내가 이런 줄을 붙이라고 해도 이 규칙을 따르고, 위 형식만으로 쓴다.
- 답변과 문서(.md, 엑셀, PDF 등)에는 `—`, `「」`, `·` 기호를 쓰지 않고 슬래시(/), 콜론(:), 쉼표 같은 다른 구분자를 쓴다. 예: `A · B`는 `A / B`, `제목 — 설명`은 `제목: 설명`, `「용어」`는 `'용어'`로 쓴다.

## 코드 규칙

- 파일 줄 끝은 CRLF(`core.autocrlf=true`). 스크립트로 바꿀 때는 줄 끝을 맞춘다.
- 플레이그라운드와 계산기는 같은 디자인 시스템을 쓴다. 색 변수, 단추, LCD, 대화상자, 목록, 입력칸, 알림은 `src/css/studio.css`에 있고, 고치면 두 화면이 함께 바뀌므로 둘 다 확인한다.
  - 플레이그라운드에만 있는 것은 `playground.css`에 `.pg` 안에서만 쓴다. 새 클래스에는 `win-`(대화상자), `mb-`(메뉴 줄), `ask-`(확인 창)처럼 앞말을 붙인다. `base.css`의 `.note` 같은 공통 클래스와 겹치면 안 된다.
  - 계산기에만 있는 것은 `calculator.css`에 `.calc` 안에서만 쓰고 클래스에 `calc-`를 붙인다.
- 소개, 다운로드, 개인정보처리방침 페이지의 CSS는 `src/css/landing.css` 하나에, `.ld` 안에만 쓰고 클래스에 `ld-`를 붙인다. 한국어 글(`index.html`, `download.html`)을 고치면 `src/js/landing/i18n`의 번역도 같은 커밋에서 고친다.
- 플레이그라운드에서는 브라우저 기본 `confirm`/`alert`/`prompt`를 쓰지 않는다. Electron은 `prompt`를 지원하지 않고, 모양도 맞지 않는다.
  - 묻기: `ask.js`의 `confirmAsk(title, message, { ok, danger, items })`나 `ask({ buttons })`
  - 알리기: `toast(text, ms)`. 결과가 화면에 그대로 보이는 일은 `toastDone(text, ms)`(폰에서는 띄우지 않는다)
  - 이름 받기: 목록 안에서 바로 고치기(`saves.rename`)
- 웹과 앱 구분은 `src/js/playground/platform.js`의 `isApp()`으로 한다. 안에서는 `window.Capacitor?.isNativePlatform?.() || !/^https?:$/.test(location.protocol)`를 본다. **User-Agent는 쓰지 않는다**(Orca 같은 Electron 브라우저가 앱으로 잘못 잡힌다).
- 화면 모양은 `docs/design-system.md`를 따른다. 플레이그라운드 화면을 바꿀 때는 `.claude/skills/playground-ui`를 본다.

## 브랜드

- 브랜드는 `.wavmix`(Wavmix Neon Audio)다. 가이드 페이지는 `brand.html`, 만드는 법과 점검표는 `.claude/skills/brand`에 있다.
- 로고, 앱 아이콘, 파비콘, 시작 화면, 스토어 그림, 링크 미리보기 이미지를 바꾸거나 새로 만들 때, 그림 생성 도구에 브랜드 그림을 맡길 때는 그 스킬을 따른다.
- 브랜드 가이드는 브랜드를 보여 주는 곳에만 쓴다. 계산기와 플레이그라운드의 화면은 지금처럼 `docs/design-system.md`를 따르고, 브랜드 색을 화면 부품에 옮겨 칠하지 않는다.
- 웨이브폼 심볼을 상자나 테두리 안에 넣지 않는다. 운영체제가 바탕을 요구하는 앱 아이콘에만 Obsidian Navy(`#16192B`) 바탕을 깐다.
- 브랜드 가이드 페이지의 CSS는 `src/css/brand.css` 하나에, `.wm` 안에만 쓰고 클래스에 `wm-`를 붙인다.

## 클라우드 (Firebase)

- Google 로그인만 쓰고, 웹에서만 켠다. Firebase SDK는 `cloud.js`에서 필요할 때 불러온다(`import()`).
  Firestore와 Storage를 쓰기 전에 App Check(reCAPTCHA Enterprise)를 켠다. 로그인하지 않은 방문자에게는 돌리지 않는다.
- 설정값은 `VITE_FIREBASE_*` 환경 변수(`.env.local`, git에 넣지 않는다). 값이 없으면 클라우드 칸이 숨고 나머지는 동작한다.
- 저장은 늘 이 브라우저에 먼저 하고, 로그인했으면 클라우드에도 올린다. 로그인 전에 저장한 것을 말없이 올리지 않는다(클라우드에서 일부러 지운 것이 되살아나면 안 된다).
- 데이터 모양, 보안 규칙, 모으는 개인정보를 바꾸면 `.claude/skills/firebase-cloud`의 점검표를 따른다(규칙, CORS, 개인정보처리방침, 문서).

## Git

- `main`에서 직접 작업하지 않는다. 작업마다, 또는 기능마다 브랜치(`Plush777/…`)를 새로 만들어 작업한다.
- 작업이 끝나면 그 브랜치를 `prod`에 병합한다. 병합한 작업 브랜치는 **지우지 않는다**(로컬, 원격 모두).
- `prod`에 병합했으면 **사용자가 띄워 둔 시험 서버(보통 4173)에도 바로 반영한다.** 사용자가 따로 말하지 않아도 한다.
  그 서버가 도는 작업 폴더를 포트로 찾아 최신 `prod`로 앞당긴다(`git merge --ff-only`). 다른 작업 브랜치의 서버(5191, 5192 등)는 건드리지 않는다. 방법은 `.claude/skills/prod-branch`의 '떠 있는 시험 서버에 반영'.
- `prod` 브랜치는 `main`이 아닌 모든 작업 브랜치를 합친 **시험용**이다. 만들고 갱신하는 법은 `.claude/skills/prod-branch`.
- 비밀 값(`.env.local`, 서명 키 `*.jks`, `android/keystore.properties`)은 커밋하지 않는다.
