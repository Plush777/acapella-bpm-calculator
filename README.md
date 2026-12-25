<p align="center">
  <img src="src/img/landing/logo.webp" alt=".wavmix" width="320">
</p>

<p align="center">
  <b>한국어</b> |
  <a href="README.en.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  한 노래의 보컬을 다른 노래의 비트에 얹는, 아카펠라 리믹스를 위한 무료 웹 DAW
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="라이선스: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933" alt="Node.js 22.12 이상">
  <img src="https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-lightgrey" alt="플랫폼: 웹, Windows, Android">
</p>

<p align="center">
  <a href="https://acapella-bpm-calculator.onrender.com"><b>웹에서 바로 쓰기</b></a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/releases/latest">앱 받기</a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md">기능 문서</a>
</p>

![.wavmix DAW 화면](src/img/landing/flow-video.webp)

## 소개

반주는 67 BPM인데 아카펠라가 73 BPM이면, 그대로 얹었을 때 박자가 점점 어긋납니다. .wavmix는 아카펠라 길이를 얼마나 조절해야 하는지 계산하고, 설치 없이 브라우저에서 바로 얹어 들어 보고 곡으로 내보낼 수 있게 해 줍니다.

## 주요 기능

- **박자 계산기**: 두 곡의 BPM으로 아카펠라의 길이 비율을 계산하고, 메트로놈과 그래프로 차이를 비교합니다.
- **DAW**: 오디오 파일을 트랙에 얹고 자르고 옮깁니다. 음높이를 지키는 타임 스트레치, 피치 조절, 페이드, 오토메이션을 지원합니다.
- **콘솔과 플러그인**: 트랙마다 EQ, 팬, 볼륨, 미터가 있고 Bass 부스터와 디스토션을 걸 수 있습니다.
- **DJ 모드**: 두 곡을 이어 섞어 녹음합니다. 필터, 에코, 리버브, 플랜저, 페이저와 효과음 패드가 있습니다.
- **내보내기**: WAV와 MP3로 저장합니다.
- **프로젝트 저장**: 브라우저에 저장하고, 웹에서는 Google 계정으로 로그인해 클라우드에도 저장할 수 있습니다.

## 시작하기

[Node.js](https://nodejs.org) 22.12 이상이 필요합니다.

```bash
git clone https://github.com/Plush777/acapella-bpm-calculator.git
cd acapella-bpm-calculator
npm install
npm run dev
```

브라우저에서 `http://localhost:5173`을 엽니다.

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 실행 |
| `npm run build` | 웹 빌드 (`dist`) |
| `npm run preview` | 웹 빌드 미리 보기 |
| `npm run desktop` | 데스크톱 앱 실행 (먼저 `npm install --prefix electron`) |
| `npm run android:apk` | 안드로이드 테스트용 APK 빌드 |

- DJ 패드의 기본 효과음은 저작권 때문에 저장소에 없습니다. 없어도 실행되며, 패드의 기본 소리만 나지 않습니다.
- 클라우드 저장은 선택 사항입니다. 쓰려면 `.env.example`을 `.env.local`로 복사해 본인의 Firebase 웹 앱 설정을 넣고, 보안 규칙(`firestore.rules`, `storage.rules`)도 본인 프로젝트에 배포합니다. 설정을 비워 두면 클라우드 기능만 숨겨집니다.

앱 빌드에 필요한 것과 폴더 구조는 [개발 안내](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)에 있습니다.

## 기술 스택

프레임워크 없이 순수 JavaScript와 CSS로 만들었습니다.

- 빌드: [Vite](https://vite.dev)
- 오디오: Web Audio API, [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)(MP3 변환)
- 앱: [Electron](https://www.electronjs.org), [Capacitor](https://capacitorjs.com)
- 클라우드: [Firebase](https://firebase.google.com)

## 사용한 AI

코딩과 브랜딩 디자인(로고, 이미지, 내용 기획 등)에 AI 도구를 사용했습니다.

- 코딩: [Claude Code](https://claude.com/product/claude-code)(Opus 5.5, Opus 5.6)
- 브랜딩: [Gemini 4](https://deepmind.google/models/gemini/)(Hydrogen, Neon), [Nano Banana 3](https://deepmind.google/models/nano-banana/)

## 레퍼런스

.wavmix를 만들 때 참고한 서비스와 프로그램입니다.

- 디자인 시스템: [Vercel](https://vercel.com/design), Logic Pro
- 메인 페이지 레이아웃: [Suno Studio](https://suno.com/studio-welcome), [BandLab](https://www.bandlab.com/), [네이버 웨일](https://whale.naver.com/ko/)
- DAW: Cakewalk Sonar, Logic Pro, FL Studio, FL Studio Mobile, BandLab 모바일 앱
- DJ 소프트웨어: rekordbox, VirtualDJ, YOU.DJ

## 문서

- [플레이그라운드 기능](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md)
- [프로젝트 파일(.abpm)과 다른 DAW로 옮기기](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/project-file.md)
- [로그인과 클라우드 저장](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/cloud-login.md)
- [디자인 시스템](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/design-system.md)
- [개발 안내](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)

## 기여하기

버그 제보와 제안은 [Issues](https://github.com/Plush777/acapella-bpm-calculator/issues)에 남겨 주세요. 코드를 고칠 때는 [AGENTS.md](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/AGENTS.md)의 규칙을 따라 주세요.

## 라이선스

Copyright (C) 2026 Plush777

코드와 문서는 [GNU Affero General Public License 3.0](LICENSE)(`AGPL-3.0-only`)으로 공개합니다. 고친 것을 나눠 주거나 웹 서비스로 운영하면 그 소스도 같은 라이선스로 공개해야 합니다. MIT License로 공개했던 예전 버전은 그때의 조건 그대로 쓸 수 있습니다.

다음은 AGPL-3.0에 들어가지 않습니다.

- **.wavmix 이름, 로고, 아이콘, 브랜드 그림**: Plush777이 모든 권리를 갖습니다. 고친 버전을 배포할 때는 다른 이름과 로고로 바꿔 주세요. 해당 파일은 [개발 안내](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md#라이선스에서-빠지는-파일)에 있습니다.
- **Splice, Sample Focus 로고**: 각 회사의 상표입니다.
- **DJ 효과음**: 외부에서 받은 샘플이라 저장소에 없으며, 이 프로젝트가 다시 쓰도록 허락하지 않습니다.
- **외부 라이브러리와 글꼴**: 각자의 라이선스를 따릅니다. 고지는 [`public/licenses.txt`](public/licenses.txt)에 있습니다.
