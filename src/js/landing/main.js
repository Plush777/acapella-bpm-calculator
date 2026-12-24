// 소개 페이지의 시작점: 좁은 화면의 메뉴, 맞춰 보기, 언어 바꾸기

import './menu.js';
import { createDemo } from './demo.js';
import { bindLanguage } from './lang.js';

const demo = createDemo();
bindLanguage({ onChange: demo.render });
