// 소개 페이지의 시작점: 좁은 화면의 메뉴, 맞춰 보기, 언어 바꾸기

import { createDemo } from './demo.js';
import { bindLanguage } from './lang.js';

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

const demo = createDemo();
bindLanguage({ onChange: demo.render });
