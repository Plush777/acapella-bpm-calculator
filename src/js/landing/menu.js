// 소개, 다운로드, 개인정보처리방침 페이지가 같이 쓰는 머리글 메뉴. 좁은 화면에서 단추로 펼치고 접는다.
// 개인정보처리방침은 이 파일만 불러온다(번역이 없다).

const menuButton = document.getElementById('menu-btn');
const nav = document.getElementById('nav');

const setMenu = (open) => menuButton.setAttribute('aria-expanded', String(open));
const menuOpen = () => menuButton.getAttribute('aria-expanded') === 'true';

menuButton.addEventListener('click', () => setMenu(!menuOpen()));
nav.addEventListener('click', (event) => { if (event.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !menuOpen()) return;
  setMenu(false);
  menuButton.focus();
});
