// 소개 페이지의 시작점: 좁은 화면의 메뉴, 맞춰 보기, 언어 바꾸기, 구역이 나타나는 움직임

import './menu.js';
import { createDemo } from './demo.js';
import { bindLanguage } from './lang.js';
import { startReveal } from './reveal.js';

const demo = createDemo();
bindLanguage({ onChange: demo.render });
startReveal();   // 고른 언어로 글을 바꾼 다음에 시작한다.
