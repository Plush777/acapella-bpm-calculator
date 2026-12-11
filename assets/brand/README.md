# 브랜드 이미지 (.wavmix)

받은 로고 묶음(`wavmix-brand.zip`)을 그대로 모아 둔 곳이다. `og-image.png` 말고는 모두 바탕이 투명한 PNG다.
웹 빌드(`public/`)와 앱 아이콘 생성(`npm run icons`)은 이 폴더를 읽지 않는다. 쓰는 그림은 아래처럼 복사해 둔다.

| 파일 | 내용 | 크기 | 쓰는 곳 |
|---|---|---|---|
| `logo-only-default.png` | 로고(파형 그림), 기본 | 1024 x 1024 | `assets/logo.png`로 복사해 아이콘 원본으로 쓴다 |
| `logo-only-xmas.png` | 로고, 크리스마스(산타 모자, 눈송이) | 1024 x 1024 | 아직 안 씀 |
| `logo-only-hw.png` | 로고, 핼러윈(박쥐, 거미줄, 호박) | 1024 x 1024 | 아직 안 씀 |
| `logo-only-newyear.png` | 로고, 새해(전통 무늬) | 1024 x 1024 | 아직 안 씀 |
| `service-logo-default.png` | 글자(.wavmix)를 붙인 로고, 기본 | 1248 x 832 | 아직 안 씀 |
| `service-logo-xmas.png` | 글자를 붙인 로고, 크리스마스 | 1248 x 832 | 아직 안 씀 |
| `service-logo-hw.png` | 글자를 붙인 로고, 핼러윈 | 1248 x 832 | 아직 안 씀 |
| `service-logo-newyear.png` | 글자를 붙인 로고, 새해 | 1248 x 832 | 아직 안 씀 |
| `og-image.png` | 링크 미리보기 이미지(어두운 남색 바탕에 로고와 글자) | 1344 x 756 | `public/og-image.png`로 복사해 세 페이지의 `og:image`로 쓴다 |

다른 로고(예: 크리스마스)로 아이콘을 만들려면 그 파일을 `assets/logo.png`로 복사하고 `npm run icons`를 실행한다.
그림이 놓인 자리는 `scripts/logo.mjs`가 투명도를 읽어 찾으므로, 산타 모자처럼 그림이 차지하는 자리가 달라도 따로 고칠 것이 없다.
