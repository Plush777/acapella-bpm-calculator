---
name: prod-branch
description: main이 아닌 작업 브랜치들을 모두 합친 시험용 prod 브랜치를 만들거나 갱신하고, prod 로컬 서버를 띄울 때 쓴다. "prod에 병합", "prod 갱신", "prod 서버 띄워" 같은 요청.
---

# prod 시험 브랜치

`prod`는 `main`에 아직 들어가지 않은 작업 브랜치(`Plush777/feat`, `Plush777/feat2` …)를 모두 합친 **시험용** 브랜치다.
`main`으로 합치는 PR의 기준이 아니다. `prod`를 `main`에 병합하지 않는다.

## 갱신

1. 작업 브랜치의 변경을 먼저 커밋하고 푸시한다.
2. `prod` 워크트리(없으면 `git worktree add ../prod prod`)에서
   ```sh
   git fetch origin
   git merge --no-ff origin/<작업 브랜치> -m "prod: <작업 브랜치> 병합 (<무엇>)"
   ```
   새 브랜치가 생겼으면 그것도 합친다. 확인: `git branch -r --no-merged origin/prod`.
3. 충돌은 **두 기능을 모두 살리는 쪽**으로 푼다. 자주 나는 곳:
   - `main.js`: 탭 기능(`Plush777/feat`)이 있어 `prod`에서는 열기와 새 프로젝트가 새 탭에 열린다.
     다른 브랜치의 "저장하지 않은 내용이 사라집니다" 확인은 `prod`에서는 필요 없다(HEAD 쪽을 둔다).
     `beforeunload`는 `if (leaving) return;` + `tabs.some(hasUnsaved)`를 함께 둔다.
   - `import` 줄: 두 쪽을 다 둔다.
   - 큰 HTML/CSS 구역이 겹치면 한쪽 구역을 통째로 가져온 뒤 다른 쪽의 작은 변경을 다시 넣는다.
4. `npx vite build`가 통과하는지 보고 `git push`.
5. 병합한 작업 브랜치는 지우지 않는다(`git branch -d`, `git push --delete` 금지). 로컬과 원격에 그대로 둔다.
6. 병합 뒤 한쪽 브랜치에만 있는 코드가 새 규칙을 어기면(예: `window.confirm`이 남음) `prod`에서 바로 고치고, 원래 브랜치에도 알린다.

## 로컬 서버

- `prod` 워크트리에 `.env.local`(Firebase 설정)과 `node_modules`가 있어야 한다(`npm ci`).
- 4173 포트로 띄운다: `npx vite --port 4173`. 5173은 사용자의 `main` 체크아웃이 쓰는 경우가 많으니 끄지 않는다.
- 4173이 `storage-cors.json`의 `origin`과 Firebase 승인된 도메인(localhost)에 들어 있어야 클라우드가 동작한다.
- 메모리가 부족해 서버가 꺼졌으면, 사용자가 다시 띄우라고 할 때만 띄운다.
