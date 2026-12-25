---
name: brand
description: .wavmix 브랜드를 쓰는 곳(로고, 앱 아이콘, 파비콘, 시작 화면, 스토어 그림, 링크 미리보기 이미지, 브랜드 가이드 페이지 brand.html)을 바꾸거나 새로 만들 때 쓴다. 그림 생성 도구에 브랜드 그림을 맡길 때도 쓴다. 브랜드 색과 로고 규칙, 원본 파일과 만드는 명령, 그림 생성 도구에 줄 영어 요약, 바꾼 뒤 점검표.
---

# .wavmix 브랜드

브랜드 이름은 **Wavmix Neon Audio**, 줄여서 `.wavmix`다. 브랜드 가이드 페이지는 `brand.html`(배포 주소 `/brand.html`)이고,
이 스킬과 같은 내용을 사람이 보기 좋게 담고 있다. **한쪽을 바꾸면 다른 쪽도 같은 커밋에서 고친다.**

## 적용 범위

- 브랜드 가이드를 따르는 곳: 로고, 앱 아이콘, 파비콘, 시작 화면, 스토어 그림(`store/`), 링크 미리보기 이미지(`og-image.png`), 브랜드 가이드 페이지.
- 따르지 않는 곳: 소개 페이지, 계산기, 플레이그라운드의 화면(단추, 글자, 대화상자, 색 변수). 이쪽은 `docs/design-system.md`를 따른다.
  브랜드 색을 화면 부품에 옮겨 칠하지 않는다. 화면 안에서 브랜드가 보이는 곳은 로고 그림(`public/img/logo.png`, 소개 페이지의 풀 로고 `src/img/landing/logo.webp`)과 소개 페이지 첫 화면 띠의 바탕뿐이다.
  첫 화면 띠의 바탕은 격자 빛 그림(`src/img/landing/hero-bg.webp`)과, 글 없는 파형 리본 그림을 옮긴 물결 그림(`src/img/landing/hero-wave.avif`, AVIF를 모르는 브라우저는 `hero-wave.webp`)이다. 둘 다 움직이지 않는다.
  바탕 그림은 `assets/brand`에 원본을 두지 않는다(`npm run brand:images`가 그 폴더의 PNG를 모두 바꾼다). 격자 빛 그림을 바꿀 때는 1344 x 756 WebP(품질 90)로 같은 이름에 덮는다.
  물결 그림의 원본은 `assets/landing/hero-wave.png`(바탕이 투명한 1344 x 756 PNG)이고, 바꿨으면 `npm run landing:wave`로 다시 만든다. 이 명령이 원본을 SVG(`assets/landing/hero-wave.svg`)로 옮기고, 그 SVG를 페이지에 깔 그림으로 굽는다(SVG를 그대로 깔면 그릴 때마다 오래 걸려 페이지가 끊긴다). 물결 리본의 색은 시안에서 마젠타로 가는 브랜드 그라데이션을 따른다.

## 이름

같은 것은 같은 이름으로 부른다. 문서와 화면 글에서 웨이브폼 심볼을 '파형 그림', 풀 로고를 '글자 로고', 설날 미니멀을 '새해', 할로윈을 '핼러윈'처럼 다른 이름으로 부르지 않는다.

| 부르는 이름 | 가이드 원문 이름 | 파일 |
|---|---|---|
| 풀 로고 | Wavmix Full Logo | `assets/brand/service-logo-*.png` |
| 웨이브폼 심볼 | Wavmix Waveform Symbol | `assets/brand/logo-only-*.png` |
| 기본 에디션 | Standard | `*-default.png` |
| 설날 미니멀 | Korean New Year Minimal | `*-newyear.png` |
| 크리스마스 | Christmas | `*-xmas.png` |
| 할로윈 | Halloween | `*-hw.png` |

## 색

| 이름 | HEX | 역할 | 쓰는 곳 |
|---|---|---|---|
| Obsidian Navy | `#16192B` | 바탕 (Background) | 스튜디오 바탕. 앱 아이콘 바탕(`scripts/logo.mjs`의 `TILE_BG`), 스토어 그림 바탕, 브랜드 가이드 페이지 바탕 |
| Electric Cyan | `#22D3EE` | 주색 (Primary) | 네온 림 라이트, 그라데이션이 시작하는 색 |
| Neon Magenta | `#D946EF` | 보조색 (Secondary) | 네온 림 라이트, 그라데이션이 끝나는 색 |
| Brushed Silver | `#B8C0CC` | 강조색 (Accent) | 금속 질감, 장비 디테일, 워드마크의 `.wav` |

그라데이션은 늘 시안에서 시작해 마젠타로 끝나고, 곁에 은빛 금속 강조를 둔다.

## 글자

- 제목: **Space Grotesk 굵게(700)**. `@fontsource/space-grotesk`를 프로젝트에 넣어 두었다(`src/css/space-grotesk.css`, 700만 불러온다).
  이 글꼴에는 한글이 없어서 한글은 Pretendard로 이어진다.
- 워드마크: `.wav`는 브러시드 실버 3D 금속, `mix`는 시안에서 마젠타로 이어지는 3D 금속 그라데이션.
  입체 그림이라 글자로는 같은 모양을 낼 수 없다. 워드마크가 필요하면 풀 로고 이미지를 쓴다.

## 로고와 아이콘 규칙

- 자리가 넉넉하면 풀 로고, 작은 자리(앱 아이콘, 배지, 파비콘)는 웨이브폼 심볼을 쓴다. 둘레에는 여백을 넉넉히 둔다.
- 웨이브폼 심볼을 상자나 테두리 안에 넣지 않는다. 바탕을 투명하게 둘 수 있는 곳(웹 파비콘, 화면 안 로고, 시작 화면, Windows 앱, 매니페스트 아이콘)은 심볼만 쓴다.
- 운영체제가 바탕을 요구하는 곳(iOS, 안드로이드, 아이폰 홈 화면 `apple-touch-icon.png`, 스토어 아이콘)은 Obsidian Navy를 꽉 채운 정사각형에 심볼을 72% 크기로 얹는다(`fullTile`). 모서리는 운영체제가 깎는다.
- **맥 앱만 예외**로 Apple 규격 둥근 사각형(한 변의 824/1024, 모서리 22.5%)을 직접 그린다(`macTile`, `electron/build/icon-mac.png`).
  맥은 모양이 맞지 않는 아이콘을 회색 틀에 넣어 보여 주기 때문이다.
- 시즌 에디션은 기본 로고를 명절과 계절에 맞게 꾸민 판이다. 지금 앱 아이콘과 화면 로고는 기본 에디션이다. 철마다 자동으로 바꾸는 기능은 없다.

## 파일과 만드는 명령

| 원본 | 명령 | 만들어지는 것 |
|---|---|---|
| `assets/brand/logo-only-default.png` (`scripts/logo.mjs`의 `SOURCE`) | `npm run icons` | `assets/*.png`, 안드로이드와 iOS 아이콘과 시작 화면, `electron/build/icon.png`, `icon-mac.png`, `public/img/logo.png`, `public/` 파비콘들 |
| `assets/brand/*.png` | `npm run brand:images` | `public/img/brand/*.webp` (브랜드 가이드 페이지 그림. 둘레를 잘라 내고 줄인 것) |
| 위 `SOURCE`와 `TILE_BG` | `npm run store:graphics` | `store/icon-512.png`, `store/feature-graphic.png` |
| `assets/brand/og-image.png` | 손으로 복사 | `public/og-image.png` (링크 미리보기, 1344 x 756) |

- 원본을 `assets/logo.png`에 두지 않는다. capacitor-assets가 그 파일로 아이콘을 한 벌 더 만들었다가 덮어써서 시간만 두 배로 든다.
- 다른 에디션으로 아이콘을 만들려면 `SOURCE`만 바꾸고 `npm run icons`, `npm run store:graphics`를 다시 돌린다.
- 남색을 바꾸면 `TILE_BG`와 `package.json`의 `icons` 명령(`--iconBackgroundColor`, `--iconBackgroundColorDark`)을 함께 고친다.

## 그림 생성 도구에 줄 요약

배너, 스토어 그림, 링크 미리보기 같은 새 그림을 그림 생성 도구에 맡길 때 아래 영어 요약을 그대로 붙인다(브랜드 가이드 원문 6절).

```markdown
* **Visual Direction:** High-tech 3D audio engineering aesthetic with deep obsidian navy studio backgrounds, flowing 3D translucent glass and brushed silver metallic waveform ribbons, crisp specular highlights, and vibrant cyan-to-magenta neon rim lighting.
* **Color Palette:**
  * Background (Obsidian Navy): `#16192B`
  * Primary (Electric Cyan): `#22D3EE`
  * Secondary (Neon Magenta): `#D946EF`
  * Accent (Brushed Silver): `#B8C0CC`
* **Typography:** `Space Grotesk` (Bold / `700`) for headings. Brand wordmark pairs brushed silver 3D metallic `.wav` with cyan-to-magenta gradient 3D metallic `mix`.
* **Logo Usage:** Use either the horizontal `.wavmix` full logo or the box-free standalone 3D waveform symbol. Seasonal variations exist for Korean New Year (Dancheong & lotus engravings), Christmas (metallic Santa hat, frosted ice rim, crystal snowflakes, holly), and Halloween (smoky-glass bats, silver cobweb filigree, neon jack-o'-lantern & crescent moon).
* **Do:**
  * Use deep obsidian navy (`#16192B`) backgrounds with subtle ambient cyan and magenta rim lighting.
  * Render smooth 3D translucent glass and brushed metallic surfaces with crisp specular highlights.
  * Pair `#22D3EE` to `#D946EF` gradients with `#B8C0CC` metallic accents.
* **Don't:**
  * Do not replicate exact reference banner layouts or invent unrequested text.
  * Do not enclose the audio waveform emblem inside boxes or borders.
  * Avoid flat matte colors, warm earth tones, or cluttered daylight backgrounds.
```

## 바꿀 때 점검표

- [ ] **같이 고치기**: 색, 이름, 규칙을 바꿨으면 `brand.html`, 이 스킬, `assets/brand/README.md`, `docs/development.md` "로고와 앱 아이콘"을 함께 고쳤다.
- [ ] **아이콘 다시 만들기**: 원본이나 남색을 바꿨으면 `npm run icons`, `npm run store:graphics`를 돌렸다.
  - `unable to open for write` 오류가 나면 같은 명령을 한 번 더 돌린다(Windows에서 가끔 난다).
  - capacitor-assets가 설정 파일 5개를 다시 써서 변경으로 잡힌다. `git diff`로 내용이 그대로인지 보고 되돌린다:
    `git checkout -- android/app/src/main/AndroidManifest.xml android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json ios/App/App/Assets.xcassets/Splash.imageset/Contents.json`
- [ ] **페이지 그림**: `assets/brand`의 그림을 바꿨으면 `npm run brand:images`를 돌리고, `brand.html`의 `<img>` `width`, `height`를 명령이 찍어 준 크기로 맞췄다.
- [ ] **소개 페이지 로고**: 풀 로고를 바꿨으면 `npm run brand:images` 다음에 `npm run landing:images`를 돌려 `src/img/landing/logo.webp`를 다시 만들었다.
- [ ] **링크 미리보기**: `og-image.png`를 바꿨으면 `public/og-image.png`에 복사하고, 크기가 달라졌으면 여섯 페이지의 `og:image:width`, `og:image:height`를 고쳤다.
- [ ] **남색 확인**: 바탕을 깐 아이콘(`assets/icon-only.png`, `public/apple-touch-icon.png`, `store/icon-512.png`, 맥 아이콘 가운데)의 바탕 픽셀이 `#16192b`인지 sharp로 읽어 확인했다.
- [ ] **빌드와 화면**: `npx vite build`가 통과하고, 브라우저에서 `brand.html`(넓은 화면, 좁은 화면), 소개 페이지 헤더와 푸터 로고, 계산기 머리 로고, 플레이그라운드 메뉴 줄 로고를 확인했다.
  파비콘은 스크린샷에 안 나오니 `curl`로 내려받아 `public/` 파일과 비교한다.
