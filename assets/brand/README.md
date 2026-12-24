# 브랜드 이미지 (.wavmix)

받은 로고 묶음(`wavmix-brand.zip`)을 그대로 모아 둔 곳이다. `og-image.png` 말고는 모두 바탕이 투명한 PNG다.
로고를 쓰는 규칙(색, 이름, 하지 말 것)은 브랜드 가이드 페이지(`brand.html`)와 `.claude/skills/brand`에 있다.

이 폴더를 읽는 것은 둘이다.

- `npm run icons`: `scripts/logo.mjs`의 `SOURCE`(지금은 `logo-only-default.png`)로 앱 아이콘과 파비콘을 만든다.
- `npm run brand:images`: `logo-only-*`, `service-logo-*`를 줄여 브랜드 가이드 페이지 그림(`public/img/brand/*.webp`)을 만든다.

웹 빌드(`public/`)는 이 폴더를 직접 읽지 않는다. `og-image.png`는 `public/og-image.png`로 복사해 둔다.

| 파일 | 내용 | 크기 | 쓰는 곳 |
|---|---|---|---|
| `logo-only-default.png` | 웨이브폼 심볼, 기본 에디션 | 1024 x 1024 | 앱 아이콘과 파비콘 원본(`SOURCE`), 브랜드 가이드 페이지 |
| `logo-only-newyear.png` | 웨이브폼 심볼, 설날 미니멀(단청 무늬, 연꽃잎) | 1024 x 1024 | 브랜드 가이드 페이지 |
| `logo-only-xmas.png` | 웨이브폼 심볼, 크리스마스(산타 모자, 눈송이) | 1024 x 1024 | 브랜드 가이드 페이지 |
| `logo-only-hw.png` | 웨이브폼 심볼, 할로윈(박쥐, 거미줄, 호박 등불) | 1024 x 1024 | 브랜드 가이드 페이지 |
| `service-logo-default.png` | 풀 로고(웨이브폼 심볼과 .wavmix 워드마크), 기본 에디션 | 1248 x 832 | 브랜드 가이드 페이지 |
| `service-logo-newyear.png` | 풀 로고, 설날 미니멀 | 1248 x 832 | 브랜드 가이드 페이지 |
| `service-logo-xmas.png` | 풀 로고, 크리스마스 | 1248 x 832 | 브랜드 가이드 페이지 |
| `service-logo-hw.png` | 풀 로고, 할로윈 | 1248 x 832 | 브랜드 가이드 페이지 |
| `og-image.png` | 링크 미리보기 이미지(남색 바탕에 풀 로고와 소개 글 한 줄, 오른쪽에 유리와 금속 파형 리본) | 1344 x 756 | `public/og-image.png`로 복사해 네 페이지의 `og:image`로 쓴다 |

다른 에디션(예: 크리스마스)으로 아이콘을 만들려면 `scripts/logo.mjs`의 `SOURCE`를 그 파일로 바꾸고 `npm run icons`를 실행한다.
그림이 놓인 자리는 `scripts/logo.mjs`가 투명도를 읽어 찾으므로, 산타 모자처럼 그림이 차지하는 자리가 달라도 따로 고칠 것이 없다.
이 폴더의 그림을 바꾸거나 더했으면 `npm run brand:images`를 다시 돌리고 `brand.html`의 그림 크기(`width`, `height`)를 맞춘다.
