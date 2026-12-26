---
name: playground-ui
description: 플레이그라운드(playground.html) 화면에 대화상자, 단추, 메뉴 항목, 확인 창, 툴팁, 알림을 더하거나 모양을 바꿀 때 쓴다. Logic Pro 계열 디자인 시스템과 키보드·포커스 규칙을 맞추는 순서와 점검표.
---

# 플레이그라운드 화면 바꾸기

색과 크기 값은 `docs/design-system.md`에 있다. 여기에는 **만드는 순서와 빠뜨리기 쉬운 것**을 적는다.

## 어디를 고치나

| 무엇 | 파일 |
|---|---|
| 구조와 문구 | `playground.html` |
| 모양 | `src/css/playground.css` (모두 `.pg` 안. 대화상자는 "대화상자: 저장한 프로젝트 창" 구역) |
| 계산기와 함께 쓰는 모양 | `src/css/studio.css` (색 변수, `.cbtn`, `.ibtn`, `.win-btn`, `.lcd`, `.win-dialog`, 확인 창 `.ask-*`, `.win-list`, `.np-input`, `.toast`). 고치면 `calculator.html`도 확인한다 |
| 메뉴 명령 | `main.js`의 `bindMenubar` 안 `commands` 맵 + HTML의 `data-act` |
| 메뉴 동작 | `menubar.js` (숨긴 항목 `[hidden]`과 꺼진 항목 `[disabled]`은 화살표로 건너뛴다) |
| 폰 화면(폭 900px 이하) | `phone.js`와 `playground.css`의 '폰 화면' 구역. 메뉴 서랍은 메뉴 줄에서 옮겨 오므로 따로 고치지 않는다. 인스펙터에 클립 값을 더하면 그 줄에 `data-tool`을 적어야 폰의 편집 판에도 나온다 |
| 확인 창 | `ask.js` (`confirmAsk`, `ask`). 계산기도 같은 파일과 마크업으로 DAW로 갈지 묻는다(`features/daw.js`) |
| 저장한 프로젝트 창 | `saves.js` |
| 아이콘 | `public/img/studio-icons.svg`에 Phosphor Icons(Bold)의 `<path>`를 `<symbol id>`로 추가 → `<svg class="icon"><use href="img/studio-icons.svg#이름"/></svg>`. 고르는 법은 design-system의 '아이콘' |

## 부품 고르기

- **묻기**: `await confirmAsk('제목', '내용', { ok: '지우기', danger: true, items: [이름…] })`.
  단추가 셋 이상이면 `ask({ title, message, buttons: [{ label, value, kind }], cancelValue })`.
  되돌릴 수 없는 일은 `danger`(빨강, 처음 포커스는 취소). 안전한 기본 선택은 `kind: 'default'`(파랑).
  `window.confirm`/`alert`/`prompt`는 쓰지 않는다.
- **알리기**: `toast(text, ms)`. 오래 걸리는 일은 시작할 때 긴 시간(20초 이상)으로 띄우고 끝나면 다시 띄운다.
  결과가 화면에 그대로 보이는 일은 `toastDone(text, ms)`을 쓴다. 폰에서는 띄우지 않고 '불러오는 중' 알림만 거둔다.
- **단추**: 대화상자 `.win-btn`(+`.default`/`.danger`), 인스펙터 `.ibtn`, 컨트롤 바·트랙 `.cbtn`(켜짐은 `aria-pressed`).
- **툴팁**: 이름이나 짧은 설명은 요소의 `title`에 적기만 하면 된다. `tooltip.js`가 기본 툴팁 대신 DAW 모양(`.pg-tip`)으로 띄운다.
  여러 줄이면 `\n`으로 나누고 첫 줄에 이름을 적는다(굵게 보인다). 아이콘만 있는 단추는 `aria-label`도 함께 적는다.
- **긴 설명**: 단추 글자에 길게 쓰지 말고 옆에 ⓘ 툴팁 단추(`.win-btn-row` > `.win-btn` + `.win-tip` > `.win-tip-btn` + `.win-tip-box[role=tooltip]`).
  두 단추가 `aria-describedby`로 설명 상자를 가리킨다.
- **새 대화상자**: `<dialog class="win-dialog …" aria-labelledby>` + `.win-titlebar`(h2 + `.win-close[data-act=close]`) + 본문.
  `ask`와 `saves` 마크업을 본뜬다.

## 점검표

- [ ] 새 클래스에 앞말(`win-`, `mb-`, `ask-` 등)을 붙였다. `base.css`의 공통 클래스(`.note` 등)와 이름이 겹치지 않는다.
- [ ] 색은 `--tx-*`, `--blue`, `--line`, `--edge-hi` 변수나 design-system의 상태 색 값을 썼다. 면은 그라데이션 + 위쪽 하이라이트 + 어두운 테두리.
- [ ] 대화상자를 열면 포커스가 닫기(X)가 아니라 쓸 곳(목록, 기본 단추)에 간다. `autofocus`는 Chromium이 무시하므로 `focus()`로 준다.
- [ ] `Esc`가 닫기/취소와 같다. 대화상자 안 입력칸의 `Esc`가 창까지 닫지 않게 막았다.
- [ ] 전역 단축키 처리(`main.js`의 `isTyping(…) || byId('help').open || saves.isOpen() || asker.isOpen()`)에 새 대화상자의 열림 여부를 더했다.
- [ ] 목록이 둘 이상이면 고른 칸은 창 전체에 하나, 단추는 자기 목록에 고른 칸이 있을 때만 켜진다.
- [ ] `.pg :focus-visible` 파란 테두리가 선택 색과 겹치면 `.win-dialog …:focus-visible { outline: none }`으로 끈다.
- [ ] 900px 이하 폰 화면에서 깨지지 않는다(`playground.css`의 '폰 화면' 구역. 320, 390, 600, 768, 900px과 눕힌 폰). 바뀌기 바로 전인 901px도 본다. 폰 화면에는 단축키 글자를 두지 않는다.
- [ ] 움직임은 `prefers-reduced-motion: reduce`에서 끈다.
- [ ] 같은 것을 같은 이름으로 불렀다(이 브라우저 / 클라우드).
- [ ] `npx vite build` 통과, 브라우저에서 열어 스크린샷으로 확인했다. 로그인이 필요한 화면은 DOM에 예시 값을 넣어 모양만 본다.
- [ ] `docs/playground.md`(기능)와 `docs/design-system.md`(새 부품이나 색)를 고쳤다.
